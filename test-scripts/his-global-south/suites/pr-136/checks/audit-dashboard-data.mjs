// READ-ONLY audit of the data the dashboards show: every number the dashboard API returns, and the lists the role
// stations load, is compared with an independent SQL count on the same scratch database.
//   DB=<scratch db> PASSWORD=<demo password> [API=http://localhost:3199] [TZ_NAME=Asia/Kolkata] node audit-dashboard-data.mjs
// Prints OK (matches the SQL), DIFF (does not match: a finding) and INFO (a fact worth knowing). Exit code 1 if any DIFF.
import { execFileSync } from 'node:child_process';

const DB = process.env.DB;
const PASSWORD = process.env.PASSWORD;
const API = process.env.API ?? 'http://localhost:3199';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:8080';
const TZ_NAME = process.env.TZ_NAME ?? 'Asia/Kolkata'; // the time zone of the browser that opens the stations
const ORG = '00000000-0000-0000-0000-000000000001'; // Flow Health
if (!DB || !DB.startsWith('flowmd_verify_tmp_') || !PASSWORD) {
  console.error('DB (a flowmd_verify_tmp_* database) and PASSWORD are required');
  process.exit(2);
}

let diffs = 0;
const log = (kind, name, detail = '') => console.log(`${kind.padEnd(4)}  ${name}${detail ? '  — ' + detail : ''}`);
const same = (name, got, want, note = '') => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) diffs += 1;
  log(ok ? 'OK' : 'DIFF', name, ok ? `${JSON.stringify(got)}${note ? ' · ' + note : ''}` : `screen/API ${JSON.stringify(got)} · SQL ${JSON.stringify(want)}${note ? ' · ' + note : ''}`);
};
const info = (name, detail) => log('INFO', name, detail);

const psql = (sql) =>
  execFileSync('docker', ['exec', 'flowmd-postgres', 'psql', '-U', 'flowmd', '-d', DB, '-At', '-F', '|', '-c', sql], { encoding: 'utf8' }).trim();
const one = (sql) => Number(psql(sql));
const rows = (sql) => psql(sql).split('\n').filter(Boolean).map((l) => l.split('|'));

const H = { 'content-type': 'application/json', Origin: ORIGIN, Referer: ORIGIN + '/' };
const signIn = async (email) => {
  const si = await fetch(`${API}/api/auth/bauth/sign-in/email`, { method: 'POST', headers: H, body: JSON.stringify({ email, password: PASSWORD, rememberMe: true }) });
  const cookie = (si.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  if (!cookie) throw new Error(`sign-in failed for ${email}: ${si.status}`);
  return async (path) => {
    const r = await fetch(API + path, { headers: { ...H, cookie } });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
};

const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ_NAME }).format(d); // yyyy-mm-dd in the browser zone
const todayLocal = ymd(new Date());
const todayUtc = new Date().toISOString().slice(0, 10);

// ═══════════════════════ 1. The dashboard API (feeds the executive view and the KPI cards) ═══════════════════════
console.log(`\n== 1. Dashboard API, as admin (database day ${todayUtc} UTC, browser day ${todayLocal} ${TZ_NAME}) ==`);
const admin = await signIn('admin@flowmd.ai');
const all = (await admin('/api/platform/dashboard/stats?range=all')).body;
const today = (await admin('/api/platform/dashboard/stats?range=today')).body;                                  // no zone: the UTC day
const todayTz = (await admin(`/api/platform/dashboard/stats?range=today&tz=${encodeURIComponent(TZ_NAME)}`)).body; // the viewer's day, like the stations
const V = `visits where organization_id='${ORG}'`;
const inToday = (col) => `${col} >= current_date and ${col} < current_date + 1`;

same('active patients', all.metrics.active_patients_count, one(`select count(*) from patients where organization_id='${ORG}' and status='active'`));
same('total visits (all time)', all.metrics.total_visits_count, one(`select count(*) from ${V}`));
same('visits today (database day)', today.metrics.visits_today_count, one(`select count(*) from ${V} and ${inToday('created_at')}`));
same('encounters, range all', all.metrics.encounters_count, one(`select count(*) from encounters where organization_id='${ORG}'`));
same('encounters, range today (UTC day)', today.metrics.encounters_count, one(`select count(*) from encounters where organization_id='${ORG}' and ${inToday('created_at')}`), 'follows the range, like the lab and imaging tile next to it');
same('encounters, range today (viewer day)', todayTz.metrics.encounters_count, one(`select count(*) from encounters where organization_id='${ORG}' and (created_at at time zone '${TZ_NAME}')::date = '${todayLocal}'`));
same('no leftover alert field in the response', 'alert' in all, false, 'it was never shown on any screen');

const st = (s) => one(`select count(*) from ${V} and status::text in (${s})`);
same('visit queue: checked in', all.visit_queue.checked_in, st(`'checked_in'`));
same('visit queue: in progress', all.visit_queue.in_progress, st(`'in_progress'`));
same('visit queue: completed', all.visit_queue.completed, st(`'completed'`));
same('visit queue: cancelled', all.visit_queue.cancelled, st(`'cancelled'`));
same('visit queue: triage / intake', all.visit_queue.triage, st(`'intake_in_progress','intake_complete','triage'`));
same('visit queue: total', all.visit_queue.total, one(`select count(*) from ${V}`));
same('visit-type split (all): opd / ipd / emergency',
  [all.flow_overview.distribution.opd, all.flow_overview.distribution.ipd, all.flow_overview.distribution.emergency],
  rows(`select count(*) filter (where visit_type not in ('ipd','inpatient','emergency')), count(*) filter (where visit_type in ('ipd','inpatient')), count(*) filter (where visit_type='emergency') from ${V}`)[0].map(Number));

const cap = rows(`select (select count(*) from beds where organization_id='${ORG}'), (select count(*) from beds where organization_id='${ORG}' and status='occupied'), (select count(*) from beds where organization_id='${ORG}' and status='available'), (select count(*) from beds where organization_id='${ORG}' and bed_type='icu'), (select count(*) from profiles where organization_id='${ORG}' and active), (select count(*) from departments where organization_id='${ORG}' and active)`)[0].map(Number);
same('capacity: beds total / occupied / available / ICU / staff / departments',
  [all.capacity.total_beds, all.capacity.occupied_beds, all.capacity.available_beds, all.capacity.icu_beds, all.capacity.active_staff_count, all.capacity.total_departments], cap);

const D = `diagnostic_orders where organization_id='${ORG}'`;
const LIVE = `status <> 'cancelled'`; // a cancelled order is no workload
const lab = (cond) => one(`select count(*) from ${D} and order_type not in ('radiology','imaging') and ${LIVE} and ${cond}`);
const rad = (cond) => one(`select count(*) from ${D} and order_type in ('radiology','imaging') and ${LIVE} and ${cond}`);
const PENDING = `status in ('pending','ordered')`;
const URGENT = `priority in ('urgent','stat')`;
same('investigations: all orders (cancelled left out)', all.investigations.diagnostic_orders_count, one(`select count(*) from ${D} and ${LIVE}`));
same('lab: total / pending / urgent', [all.investigations.lab_total, all.investigations.lab_pending, all.investigations.lab_urgent], [lab('true'), lab(PENDING), lab(URGENT)]);
same('radiology: total / pending / urgent', [all.investigations.rad_total, all.investigations.rad_pending, all.investigations.rad_urgent], [rad('true'), rad(PENDING), rad(URGENT)]);
const cancelled = one(`select count(*) from ${D} and status='cancelled'`);
info('  cancelled orders (kept out of every number above)', `${cancelled}`);

const rc = rows(`select count(distinct rc.id), count(distinct rc.id) filter (where rc.status='invoiced'), count(distinct rc.id) filter (where rc.status='draft') from receipts rc join receipt_items ri on ri.receipt_id=rc.id where rc.organization_id='${ORG}' and rc.status<>'void' and ri.fulfillment_status='rendered'`)[0].map(Number);
same('receipts with a rendered line: all / invoiced / draft (counted like the revenue)', [all.revenue.total_receipts_count, all.revenue.invoiced_count, all.revenue.draft_count], rc);
const pa = (s) => one(`select count(*) from pre_authorizations where organization_id='${ORG}'${s ? ` and status='${s}'` : ''}`);
same('claims radar: claim drafts', all.claims_radar.total_claims_draft, one(`select count(*) from claim_drafts where organization_id='${ORG}'`));
same('claims radar: pre-auths total / submitted / approved / draft',
  [all.claims_radar.preauth_total, all.claims_radar.preauth_submitted, all.claims_radar.preauth_approved, all.claims_radar.preauth_draft], [pa(), pa('submitted'), pa('approved'), pa('draft')]);
same('claims submission rate = (submitted + approved) / total', all.revenue_claims_overview.claims_submission_rate, Math.round(((pa('submitted') + pa('approved')) / Math.max(pa(), 1)) * 100));

const payApi = Object.fromEntries(all.payment_methods.map((m) => [m.method, m.amount]));
const paySql = Object.fromEntries(rows(`select lower(coalesce(payment_method,'cash')), round(sum(amount),2) from payments where organization_id='${ORG}' group by 1`).map(([m, a]) => [m, Number(a)]));
for (const m of Object.keys(paySql)) same(`payment method "${m}" amount`, Number((payApi[m] ?? 0).toFixed(2)), paySql[m]);

const perDay = (table, col) => {
  const m = Object.fromEntries(rows(`select to_char(${col},'YYYY-MM-DD'), count(*) from ${table} where organization_id='${ORG}' and ${col} >= current_date - interval '14 days' group by 1`).map(([d, c]) => [d, Number(c)]));
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() - (6 - i)); return d.toISOString().slice(0, 10); });
  return days.map((d) => m[d] ?? 0);
};
same('sparkline: visits per day (7 days)', all.kpi_trends.visits.sparkline, perDay('visits', 'created_at'));
same('sparkline: new patients per day (7 days)', all.kpi_trends.patients.sparkline, perDay('patients', 'created_at'));
same('sparkline: claim drafts per day (7 days)', all.kpi_trends.claims.sparkline, perDay('claim_drafts', 'created_at'));

// The same sparkline cut in the viewer's zone: each day is that zone's calendar day
const perDayTz = (table, col) => {
  const m = Object.fromEntries(rows(`select to_char(${col} at time zone '${TZ_NAME}','YYYY-MM-DD'), count(*) from ${table} where organization_id='${ORG}' and ${col} >= now() - interval '16 days' group by 1`).map(([d, c]) => [d, Number(c)]));
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(`${todayLocal}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - (6 - i)); return d.toISOString().slice(0, 10); });
  return days.map((d) => m[d] ?? 0);
};
same(`sparkline: visits per day in ${TZ_NAME}`, todayTz.kpi_trends.visits.sparkline, perDayTz('visits', 'created_at'));
same(`flow trend of today in ${TZ_NAME}: every visit of the day sits in one slot`, (todayTz.flow_overview.hourly_trend ?? []).reduce((a, h) => a + Number(h.opd ?? 0) + Number(h.ipd ?? 0) + Number(h.emergency ?? 0), 0), one(`select count(*) from ${V} and (created_at at time zone '${TZ_NAME}')::date = '${todayLocal}'`));

const q = Object.fromEntries(all.live_queues.queues.map((x) => [x.name, x.count]));
same('live queues: OPD consultation / diagnostics / radiology', [q['OPD Consultation'], q['Diagnostics'], q['Radiology']], [st(`'in_progress'`), lab(PENDING), rad(PENDING)]);

// Average wait = check-in until the doctor's encounter was opened (until now for a visit still checked in), over the
// consultation queues (opd, daycare, maternity) of the last 7 days; independent formula, ±1 minute for the clock moving.
const wait = all.live_queues.avg_waiting_time_minutes;
const waitSqlText = psql(`select round(avg(greatest(0, extract(epoch from (coalesce(e.s, case when v.status::text in ('checked_in','intake_in_progress','intake_complete') then now() end) - v.check_in_time))/60)))
  from visits v left join (select visit_id, min(created_at) s from encounters group by 1) e on e.visit_id = v.id
  where v.organization_id='${ORG}' and v.check_in_time is not null and v.visit_type in ('opd','outpatient','daycare','maternity','tele') and v.created_at >= current_date - 6`);
const waitSql = waitSqlText === '' ? null : Number(waitSqlText);
same('average waiting time (check-in to first encounter; null without a sample)', wait === null ? waitSql === null : waitSql !== null && Math.abs(wait - waitSql) <= 1, true, `screen/API ${wait} · SQL ${waitSql} minutes`);

const appts = one(`select count(*) from (select 1 from appointments where organization_id='${ORG}' and status not in ('cancelled','no_show','completed') limit 30) s`);
same('upcoming schedule (range all, max 30)', all.upcoming_schedule.length, appts);
same('recent activity events', all.recent_activity.length, Math.min(one(`select count(*) from audit_events where organization_id='${ORG}'`), 10), 'shows at most the latest few');
same('hospital name is the facility name', all.hospital_name, psql(`select name from facilities where organization_id='${ORG}' order by created_at, id limit 1`));

// ═══════════════════════ 2. What each station loads, in the browser's time zone ═══════════════════════
console.log(`\n== 2. Station data sources (browser day ${todayLocal}, ${TZ_NAME}) ==`);
const dayLocal = `(created_at at time zone '${TZ_NAME}')::date = '${todayLocal}'`;
const sqlToday = one(`select count(*) from ${V} and ${dayLocal}`);
const NON_TERMINAL = `status::text not in ('completed','cancelled')`;
const openEarlier = (type) => one(`select count(*) from ${V} and ${type} and ${NON_TERMINAL} and (created_at at time zone '${TZ_NAME}')::date < '${todayLocal}'`);
const dayOf = (type) => one(`select count(*) from ${V} and ${type} and ${dayLocal}`);

const rec = await signIn('receptionist@flowmd.dev');
const fd = await rec(`/api/frontdesk/visits?date=${todayLocal}&tz=${encodeURIComponent(TZ_NAME)}`);
same('FRONT DESK: visits listed for the browser day', Array.isArray(fd.body) ? fd.body.length : fd.body, sqlToday, 'only visits created that day (the front desk does not ask for carry-over)');
const fdStats = await rec(`/api/frontdesk/visits/stats?date=${todayLocal}&tz=${encodeURIComponent(TZ_NAME)}`);
info('  front desk stats response', JSON.stringify(fdStats.body).slice(0, 160));
const beds = await rec('/api/platform/bed-summary');
const bedTotals = Array.isArray(beds.body) ? beds.body.reduce((a, w) => a + Number(w.total ?? w.total_beds ?? w.totalBeds ?? 0), 0) : null;
same('FRONT DESK: bed census, total beds of all wards', bedTotals, one(`select count(*) from beds where organization_id='${ORG}'`));

same('EXECUTIVE vs STATIONS "today": the same day gives the same number', todayTz.metrics.visits_today_count, sqlToday, `executive asked with tz=${TZ_NAME}; without a zone it counts the UTC day (${today.metrics.visits_today_count})`);

// The nurse sees the queue of the Outpatient department: visits of that department, plus visits with no department
// (the Outpatient scope also takes unassigned rows), plus ones assigned to the nurse personally.
const nurse = await signIn('opd.nurse@flowmd.dev');
const nurseDept = psql(`select p.department_id from profiles p join users u on u.id = p.user_id where u.email = 'opd.nurse@flowmd.dev'`);
for (const s of ['checked_in', 'intake_in_progress', 'intake_complete']) {
  const r = await nurse(`/api/frontdesk/visits?status=${s}&tz=${encodeURIComponent(TZ_NAME)}`);
  const want = one(`select count(*) from ${V} and status::text = '${s}' and (department_id = '${nurseDept}'::uuid or department_id is null)`);
  same(`NURSE: ${s} visits of the nurse's queue (no date: every day)`, Array.isArray(r.body) ? r.body.length : r.body, want, `${st(`'${s}'`)} in the whole hospital, the rest belong to other departments`);
}

// Doctor and the two ED stations ask for the browser day PLUS still-open visits of earlier days, and ask for their own
// visit type with `visit_type`, and each role only sees its own department's queue.
for (const [label, email, apiType] of [
  ['DOCTOR (opd)', 'opd.doctor@flowmd.dev', 'opd'],
  ['ED DOCTOR (emergency)', 'ed.doctor@flowmd.dev', 'emergency'],
  ['ED NURSE (emergency)', 'ed.nurse@flowmd.dev', 'emergency'],
]) {
  const as = await signIn(email);
  const base = `date=${todayLocal}&include_open=true&tz=${encodeURIComponent(TZ_NAME)}`;
  const sent = (await as(`/api/frontdesk/visits?${base}&visit_type=${apiType}`)).body;   // what the station sends now
  const list = Array.isArray(sent) ? sent : [];
  const wrong = list.filter((v) => (v.visit_type ?? v.visitType) !== apiType).length;
  if (list.length === 0) info(`${label}: rows the station gets`, `0 (this role only sees its own department's queue)`);
  same(`${label}: the list holds only ${apiType} visits`, wrong, 0, `${list.length} rows for this role`);
}

const biller = await signIn('biller@flowmd.dev');
const rl = await biller('/api/billing/receipts-list?limit=150');
const rlRows = Array.isArray(rl.body) ? rl.body : rl.body?.receipts ?? [];
const rlTotal = Array.isArray(rl.body) ? rl.body.length : rl.body?.total ?? rlRows.length;
same('BILLER: receipts list total', rlTotal, one(`select count(*) from receipts where organization_id='${ORG}'`), 'void receipts are listed too');
const pl = await biller('/api/rcm/pre-authorizations');
const plRows = Array.isArray(pl.body) ? pl.body : pl.body?.items ?? pl.body?.pre_authorizations ?? [];
same('BILLER: pre-authorizations listed', plRows.length, pa());

const lt = await (await signIn('lab.tech@flowmd.dev'))('/api/clinical/orders?orderType=laboratory&limit=50&offset=0');
const ltTotal = Array.isArray(lt.body) ? lt.body.length : lt.body?.total ?? (lt.body?.items ?? []).length;
same('DIAGNOSTICS (lab): orders listed', ltTotal, lab('true') + one(`select count(*) from ${D} and order_type not in ('radiology','imaging') and status='cancelled'`), 'the order list also shows cancelled orders, with their status; the dashboard cards leave them out');
const rd = await (await signIn('radiologist@flowmd.dev'))('/api/clinical/orders?orderType=radiology&limit=50&offset=0');
const rdTotal = Array.isArray(rd.body) ? rd.body.length : rd.body?.total ?? (rd.body?.items ?? []).length;
same('DIAGNOSTICS (radiology): orders listed', rdTotal, rad('true') + one(`select count(*) from ${D} and order_type in ('radiology','imaging') and status='cancelled'`), 'the order list also shows cancelled orders, with their status; the dashboard cards leave them out');

console.log(`\n${diffs === 0 ? 'NO DIFFERENCES' : `${diffs} DIFFERENCE(S) FOUND`}`);
process.exit(diffs === 0 ? 0 : 1);
