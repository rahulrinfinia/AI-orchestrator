// DEEP, SCRATCH-ONLY check of the dashboard API: every range x many time zones against an independent SQL, structural
// invariants, no NaN / negative / missing numbers, every role, the empty organisation and the edges of the local day.
// It INSERTS a few visits (day-edge test) so it only runs on a flowmd_verify_tmp_* database.
//   DB=<scratch db> PASSWORD=<demo password> API=http://127.0.0.1:3299 node verify-dashboard-deep.mjs
import { execFileSync } from 'node:child_process';

const DB = process.env.DB, PASSWORD = process.env.PASSWORD, API = process.env.API ?? 'http://127.0.0.1:3299';
if (!DB?.startsWith('flowmd_verify_tmp_') || !PASSWORD) { console.error('DB (scratch) and PASSWORD are required'); process.exit(2); }
const ORG = '00000000-0000-0000-0000-000000000001';
const psql = (sql) => execFileSync('docker', ['exec', 'flowmd-postgres', 'psql', '-U', 'flowmd', '-d', DB, '-At', '-F', '|', '-c', sql], { encoding: 'utf8' }).trim();
const num = (sql) => Number(psql(sql));
const H = { 'content-type': 'application/json', Origin: 'http://localhost:8080', Referer: 'http://localhost:8080/' };

let fails = 0, passes = 0;
const check = (name, ok, detail = '') => { ok ? passes++ : fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

const signIn = async (email) => {
  const si = await fetch(`${API}/api/auth/bauth/sign-in/email`, { method: 'POST', headers: H, body: JSON.stringify({ email, password: PASSWORD, rememberMe: true }) });
  const cookie = (si.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  if (!cookie) return null;
  return async (path) => { const r = await fetch(API + path, { headers: { ...H, cookie } }); return { status: r.status, body: await r.json().catch(() => null) }; };
};

// independent window in SQL: local calendar day of `tz`, day edges read in `tz`
const L = (tz) => `(now() at time zone '${tz}')::date`;
const start = (tz, n) => `((${L(tz)} + ${n})::timestamp at time zone '${tz}')`;
const win = (col, range, tz) => ({
  today: `(${col} >= ${start(tz, 0)} and ${col} < ${start(tz, 1)})`,
  week: `(${col} >= ${start(tz, -6)} and ${col} < ${start(tz, 1)})`,
  month: `(${col} >= ${start(tz, -29)} and ${col} < ${start(tz, 1)})`,
  all: 'true',
}[range]);

// every number in a response must be finite and (apart from sparklines / trends) not negative
const badNumbers = (node, path = '') => {
  const bad = [];
  const walk = (v, p) => {
    if (typeof v === 'number') { if (!Number.isFinite(v)) bad.push(`${p}=NaN/Infinity`); else if (v < 0 && !/sparkline|trend/i.test(p)) bad.push(`${p}=${v}`); }
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${p}[${i}]`));
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, `${p}.${k}`));
  };
  walk(node, path); return bad;
};

const ZONES = ['UTC', 'Asia/Kolkata', 'Asia/Kathmandu', 'Australia/Lord_Howe', 'Pacific/Chatham', 'America/St_Johns', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Africa/Nairobi'];
const RANGES = ['today', 'week', 'month', 'all'];

const admin = await signIn('admin@flowmd.ai');
console.log('== 1. Every range x time zone against independent SQL (admin) ==');
for (const tz of ZONES) {
  const bodies = {};
  for (const range of RANGES) {
    const r = await admin(`/api/platform/dashboard/stats?range=${range}&tz=${encodeURIComponent(tz)}`);
    bodies[range] = r.body;
    const b = r.body, id = `${tz} ${range}`;
    if (r.status !== 200) { check(`${id}: answers 200`, false, String(r.status)); continue; }
    const bad = badNumbers(b);
    const visitsSql = num(`select count(*) from visits where organization_id='${ORG}' and ${win('created_at', range, tz)}`);
    const encSql = num(`select count(*) from encounters where organization_id='${ORG}' and ${win('created_at', range, tz)}`);
    const ordSql = num(`select count(*) from diagnostic_orders where organization_id='${ORG}' and status<>'cancelled' and ${win('created_at', range, tz)}`);
    const revSql = psql(`select coalesce(sum(ri.patient_amount),0)::numeric(14,2), coalesce(sum(ri.claimed_amount),0)::numeric(14,2) from receipt_items ri join receipts r on r.id=ri.receipt_id where r.organization_id='${ORG}' and r.status<>'void' and ri.fulfillment_status='rendered' and ${win('coalesce(ri.rendered_at, r.created_at)', range, tz)}`).split('|').map(Number);
    const o = b.revenue_claims_overview;
    const distTotal = b.flow_overview.distribution.total;
    const dist = b.flow_overview.distribution;
    const payApi = (b.payment_methods ?? []).reduce((a, m) => a + m.amount, 0);
    const paySql = num(`select coalesce(sum(amount),0) from payments where organization_id='${ORG}' and ${win('created_at', range, tz)}`);
    const got = [b.visit_queue.total, b.metrics.encounters_count, b.investigations.diagnostic_orders_count, o.cash_revenue_amount, o.insurance_revenue_amount, Math.round(payApi * 100) / 100];
    const want = [visitsSql, encSql, ordSql, revSql[0], revSql[1], Math.round(paySql * 100) / 100];
    check(`${id}: visits / encounters / orders / cash / insurance / payments = SQL`, JSON.stringify(got) === JSON.stringify(want), `api ${got.join('/')} · sql ${want.join('/')}`);
    // receipts counted the way the revenue is: receipts that have a rendered line in the range, once each
    const rcSql = psql(`select count(distinct rc.id), count(distinct rc.id) filter (where rc.status='invoiced'), count(distinct rc.id) filter (where rc.status='draft') from receipt_items ri join receipts rc on rc.id=ri.receipt_id where rc.organization_id='${ORG}' and rc.status<>'void' and ri.fulfillment_status='rendered' and ${win('coalesce(ri.rendered_at, rc.created_at)', range, tz)}`).split('|').map(Number);
    check(`${id}: receipts / invoiced / draft counts = receipts with a rendered line in the range`, JSON.stringify([b.revenue.total_receipts_count, b.revenue.invoiced_count, b.revenue.draft_count]) === JSON.stringify(rcSql), `api ${b.revenue.total_receipts_count}/${b.revenue.invoiced_count}/${b.revenue.draft_count} · sql ${rcSql.join('/')}`);
    check(`${id}: no NaN / negative / infinite number`, bad.length === 0, bad.slice(0, 3).join(', '));
    check(`${id}: opd + ipd + emergency = distribution total = visits`, dist.opd + dist.ipd + dist.emergency === distTotal && distTotal === visitsSql, `${dist.opd}+${dist.ipd}+${dist.emergency} vs ${distTotal} vs ${visitsSql}`);
    const deptSum = (b.department_revenue ?? []).reduce((a, d) => a + d.amount, 0);
    check(`${id}: total = cash + insurance = sum of departments`, Math.abs(o.total_revenue_amount - (o.cash_revenue_amount + o.insurance_revenue_amount)) < 0.01 && Math.abs(deptSum - o.total_revenue_amount) < 0.01, `${o.total_revenue_amount} / ${deptSum}`);
    const pct = o.cash_percentage + o.insurance_percentage;
    check(`${id}: channel shares add to 100 (or 0 with no revenue)`, o.total_revenue_amount === 0 ? pct === 0 : Math.abs(pct - 100) <= 1, String(pct));
    // flow chart of the other ranges: the slots hold exactly the visits of the window, cut the way the screen says
    if (range !== 'today') {
      const slots = b.flow_overview.hourly_trend;
      const bySlot = Object.fromEntries(slots.map((h) => [h.time, (h.opd ?? 0) + (h.ipd ?? 0) + (h.emergency ?? 0)]));
      const local = `(created_at at time zone '${tz}')`;
      const monthsBack = (todayStr, n) => { const [y, m] = todayStr.split('-').map(Number); return Array.from({ length: n }, (_, i) => { const o = n - 1 - i; const mi = (((m - 1 - o) % 12) + 12) % 12; const yy = y + Math.floor((m - 1 - o) / 12); return `${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][mi]} ${String(yy % 100).padStart(2, '0')}`; }); };
      const today = psql(`select ${L(tz)}`);
      let expected;
      if (range === 'week') {
        expected = Object.fromEntries(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((d) => [d, 0]));
        for (const [k, c] of psql(`select to_char(${local},'Dy'), count(*) from visits where organization_id='${ORG}' and ${win('created_at', 'week', tz)} group by 1`).split('\n').filter(Boolean).map((l) => l.split('|'))) expected[k] = Number(c);
      } else if (range === 'month') {
        expected = { 'Week 1': 0, 'Week 2': 0, 'Week 3': 0, 'Week 4': 0 };
        for (const [k, c] of psql(`select 'Week ' || (1 + least(3, (${local}::date - ${L(tz)} + 29) * 4 / 30)), count(*) from visits where organization_id='${ORG}' and ${win('created_at', 'month', tz)} group by 1`).split('\n').filter(Boolean).map((l) => l.split('|'))) expected[k] = Number(c);
      } else {
        expected = Object.fromEntries(monthsBack(today, 12).map((m) => [m, 0]));
        for (const [k, c] of psql(`select to_char(${local},'Mon YY'), count(*) from visits where organization_id='${ORG}' and created_at >= ((date_trunc('month', ${L(tz)}::timestamp) - interval '11 months') at time zone '${tz}') group by 1`).split('\n').filter(Boolean).map((l) => l.split('|'))) expected[k] = Number(c);
      }
      check(`${id}: flow chart slots (${Object.keys(expected).length}) hold exactly the visits of their part of the window`, JSON.stringify(slots.map((h) => h.time)) === JSON.stringify(Object.keys(expected)) && JSON.stringify(Object.values(bySlot)) === JSON.stringify(Object.values(expected)), `api ${JSON.stringify(bySlot)} · sql ${JSON.stringify(expected)}`.slice(0, 220));
      if (range !== 'all') check(`${id}: the flow chart adds up to the visits of the range`, Object.values(bySlot).reduce((x, y) => x + y, 0) === visitsSql, `${Object.values(bySlot).reduce((x, y) => x + y, 0)} vs ${visitsSql}`);
    }
    if (range === 'today') {
      const slots = b.flow_overview.hourly_trend;
      const slotSum = slots.reduce((a, h) => a + (h.opd ?? 0) + (h.ipd ?? 0) + (h.emergency ?? 0), 0);
      check(`${id}: 12 two-hour slots holding every visit of the day`, slots.length === 12 && slotSum === visitsSql, `${slots.length} slots, ${slotSum} visits, sql ${visitsSql}`);
    }
  }
  const t = bodies.today, w = bodies.week, m = bodies.month, a = bodies.all;
  const sizes = [t, w, m, a].map((x) => x?.visit_queue?.total);
  check(`${tz}: today <= week <= month <= all (visits)`, sizes[0] <= sizes[1] && sizes[1] <= sizes[2] && sizes[2] <= sizes[3], sizes.join(' <= '));
  const e = [t, w, m, a].map((x) => x?.metrics?.encounters_count);
  check(`${tz}: today <= week <= month <= all (encounters)`, e[0] <= e[1] && e[1] <= e[2] && e[2] <= e[3], e.join(' <= '));
  check(`${tz}: all-time numbers do not depend on the zone`, a.visit_queue.total === num(`select count(*) from visits where organization_id='${ORG}'`));
  // each sparkline is "rows per calendar day of the zone" for the last 7 days
  const perDay = (table) => {
    const m = Object.fromEntries(psql(`select to_char(created_at at time zone '${tz}','YYYY-MM-DD'), count(*) from ${table} where organization_id='${ORG}' group by 1`).split('\n').filter(Boolean).map((l) => l.split('|')).map(([d, c]) => [d, Number(c)]));
    const todayStr = psql(`select ${L(tz)}`);
    return Array.from({ length: 7 }, (_, i) => { const d = new Date(`${todayStr}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - (6 - i)); return m[d.toISOString().slice(0, 10)] ?? 0; });
  };
  for (const [name, table, get] of [['visits', 'visits', (x) => x.kpi_trends.visits.sparkline], ['patients', 'patients', (x) => x.kpi_trends.patients.sparkline], ['claims', 'claim_drafts', (x) => x.kpi_trends.claims.sparkline]]) {
    check(`${tz}: ${name} sparkline = rows per local day`, JSON.stringify(get(t)) === JSON.stringify(perDay(table)), `${get(t).join(',')} vs ${perDay(table).join(',')}`);
  }
  // trend badge: change of the last 7 days against the 7 before (visits: today against yesterday); no baseline -> null, never invented
  const daysN = (table, n) => {
    const m = Object.fromEntries(psql(`select to_char(created_at at time zone '${tz}','YYYY-MM-DD'), count(*) from ${table} where organization_id='${ORG}' group by 1`).split('\n').filter(Boolean).map((l) => l.split('|')).map(([d, c]) => [d, Number(c)]));
    const todayStr = psql(`select ${L(tz)}`);
    return Array.from({ length: n }, (_, i) => { const d = new Date(`${todayStr}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - (n - 1 - i)); return m[d.toISOString().slice(0, 10)] ?? 0; });
  };
  const days14 = (table) => daysN(table, 14);
  const pctOf = (cur, prev) => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const wantTrend = (table) => { const d = days14(table); return pctOf(sum(d.slice(7)), sum(d.slice(0, 7))); };
  const vDays = days14('visits');
  // the claims badge follows the selected range: that range against the one before it (today: yesterday; all: none)
  const claimDays = daysN('claim_drafts', 60);
  const claimsWant = { today: pctOf(claimDays[59], claimDays[58]), week: pctOf(sum(claimDays.slice(53)), sum(claimDays.slice(46, 53))), month: pctOf(sum(claimDays.slice(30)), sum(claimDays.slice(0, 30))), all: null };
  const gotTrend = (k, b = t) => (b.kpi_trends[k].percentage === null ? null : (b.kpi_trends[k].is_positive ? 1 : -1) * b.kpi_trends[k].percentage);
  check(`${tz}: patients / claims (today vs yesterday) / visits trend badges = independent calculation, null without baseline`,
    JSON.stringify([gotTrend('patients'), gotTrend('claims'), gotTrend('visits')]) === JSON.stringify([wantTrend('patients'), claimsWant.today, pctOf(vDays[13], vDays[12])]),
    `api ${gotTrend('patients')}/${gotTrend('claims')}/${gotTrend('visits')} · sql ${wantTrend('patients')}/${claimsWant.today}/${pctOf(vDays[13], vDays[12])}`);
  const claimsGot = Object.fromEntries([['today', t], ['week', w], ['month', m], ['all', a]].map(([r, b]) => [r, gotTrend('claims', b)]));
  check(`${tz}: claims badge follows the range (today / week / month / all) = independent calculation`,
    JSON.stringify(claimsGot) === JSON.stringify(claimsWant), `api ${JSON.stringify(claimsGot)} · sql ${JSON.stringify(claimsWant)}`);
  check(`${tz}: sparkline has 7 days and the last one equals visits of the local day`, t.kpi_trends.visits.sparkline.length === 7 && t.kpi_trends.visits.sparkline[6] === t.visit_queue.total, `${t.kpi_trends.visits.sparkline.join(',')}`);
}

console.log('\n== 2. Edges of the local day (inserts visits on the scratch database) ==');
for (const tz of ['Asia/Kolkata', 'Pacific/Chatham', 'America/St_Johns', 'Pacific/Kiritimati']) {
  const before = (await admin(`/api/platform/dashboard/stats?range=today&tz=${encodeURIComponent(tz)}`)).body.visit_queue.total;
  const day = `(${start(tz, 0)})`;
  // one second before today starts (yesterday), the first instant of today, the last millisecond of today, the first instant of tomorrow
  psql(`do $$ declare tpl visits%rowtype; begin select * into tpl from visits where organization_id='${ORG}' limit 1;
    for i in 1..4 loop tpl.id := gen_random_uuid(); tpl.visit_number := 'EDGE-' || substr(md5(random()::text),1,12);
      tpl.created_at := case i when 1 then ${day} - interval '1 second' when 2 then ${day} when 3 then ${start(tz, 1)} - interval '1 millisecond' else ${start(tz, 1)} end;
      insert into visits select tpl.*; end loop; end $$`);
  const after = (await admin(`/api/platform/dashboard/stats?range=today&tz=${encodeURIComponent(tz)}`)).body.visit_queue.total;
  check(`${tz}: of 4 visits at the day edges exactly the 2 inside today are counted`, after - before === 2, `before ${before}, after ${after}`);
}

console.log('\n== 3. Bad or hostile time zones fall back to UTC and never break the response ==');
const utc = (await admin('/api/platform/dashboard/stats?range=today&tz=UTC')).body.visit_queue.total;
for (const bad of ['+0530', '-0800', 'Not/AZone', "UTC';drop table visits;--", '', '%00', 'A'.repeat(300), '../../etc/passwd']) {
  const r = await admin(`/api/platform/dashboard/stats?range=today&tz=${encodeURIComponent(bad)}`);
  check(`tz "${bad.slice(0, 24)}": ${r.status}${r.status === 200 ? ' and the UTC numbers' : ' (rejected cleanly)'}`, (r.status === 200 && r.body.visit_queue.total === utc) || r.status === 400, `status ${r.status}`);
}
check('the visits table is still there', num(`select count(*) from visits`) > 0);
const noTz = (await admin('/api/platform/dashboard/stats?range=today')).body.visit_queue.total;
check('no tz = the UTC day', noTz === utc, `${noTz} vs ${utc}`);
const badRange = await admin('/api/platform/dashboard/stats?range=forever');
check('an unknown range is rejected with 400', badRange.status === 400, String(badRange.status));

console.log('\n== 4. Every demo role: 200, finite numbers, shared numbers equal admin\'s, gated sections stay gated ==');
const adminToday = (await admin('/api/platform/dashboard/stats?range=today&tz=Asia/Kolkata')).body;
const GATED = ['revenue', 'revenue_claims_overview', 'payment_methods', 'department_revenue', 'claims_radar', 'recent_activity', 'alerts_list', 'upcoming_schedule', 'doctor_workload'];
const accounts = ['admin@flowmd.ai', 'test@flowmd.ai', 'debug@flowmd.ai', 'biller@flowmd.dev', 'receptionist@flowmd.dev', 'opd.doctor@flowmd.dev', 'opd.nurse@flowmd.dev', 'ed.doctor@flowmd.dev', 'ed.nurse@flowmd.dev', 'lab.tech@flowmd.dev', 'pathologist@flowmd.dev', 'radiologist@flowmd.dev', 'radiographer@flowmd.dev'];
for (const email of accounts) {
  const as = await signIn(email);
  if (!as) { console.log(`SKIP  ${email}: cannot sign in with this password`); continue; }
  const r = await as('/api/platform/dashboard/stats?range=today&tz=Asia/Kolkata');
  const b = r.body;
  const present = GATED.filter((k) => k in (b ?? {}));
  check(`${email}: 200, ${present.length}/9 gated sections`, r.status === 200 && badNumbers(b).length === 0, `${badNumbers(b).slice(0, 2).join(',')}`);
  const sameCore = b.visit_queue.total === adminToday.visit_queue.total && b.metrics.encounters_count === adminToday.metrics.encounters_count && b.investigations.lab_total === adminToday.investigations.lab_total && b.metrics.active_patients_count === adminToday.metrics.active_patients_count;
  check(`${email}: shared numbers equal the admin's`, sameCore);
  if (!/admin@|test@/.test(email)) check(`${email}: leaks no more sections than its role allows (never more than admin)`, present.every((k) => k in adminToday));
}
const biller = await signIn('biller@flowmd.dev');
if (biller) { const b = (await biller('/api/platform/dashboard/stats?range=today')).body; check('biller sees finance sections but not the executive feed', 'revenue' in b && !('recent_activity' in b) && !('alerts_list' in b)); }
const doc = await signIn('opd.doctor@flowmd.dev');
if (doc) { const b = (await doc('/api/platform/dashboard/stats?range=today')).body; check('a doctor sees no finance numbers at all', !GATED.slice(0, 5).some((k) => k in b) && b.metrics.total_revenue_amount === undefined); }

console.log('\n== 5. An organisation with no data at all ==');
let empty = null;
for (const email of ['j.njoroge@stjude-hospital.org', 'd.mwangi@stjude-hospital.org', 'p.kinuthia@stjude-hospital.org']) { empty = await signIn(email); if (empty) break; }
if (!empty) console.log('SKIP  no St. Jude account signs in with this password (the empty-organisation case is covered by the unit tests only)');
else for (const range of RANGES) {
  const r = await empty(`/api/platform/dashboard/stats?range=${range}&tz=Asia/Kolkata`);
  const b = r.body;
  check(`empty organisation, ${range}: ${r.status}, no NaN, zero visits/encounters/orders`, r.status === 200 && badNumbers(b).length === 0 && b.visit_queue.total === 0 && b.metrics.encounters_count === 0 && b.investigations.diagnostic_orders_count === 0, badNumbers(b).slice(0, 3).join(', '));
  check(`empty organisation, ${range}: no waiting-time sample gives null (not 0 minutes), no invented split`, b.live_queues.avg_waiting_time_minutes === null && b.flow_overview.distribution.total === 0 && (b.revenue_claims_overview === undefined || (b.revenue_claims_overview.cash_percentage === 0 && b.revenue_claims_overview.insurance_percentage === 0)), `wait ${b.live_queues.avg_waiting_time_minutes}`);
}

console.log('\n== 6. 40 requests at once (mixed ranges and zones) give the same answers as one at a time ==');
const mix = Array.from({ length: 40 }, (_, i) => ({ range: RANGES[i % 4], tz: ZONES[i % ZONES.length] }));
const alone = {};
for (const m of mix) { const k = `${m.range}|${m.tz}`; if (!alone[k]) alone[k] = JSON.stringify((await admin(`/api/platform/dashboard/stats?range=${m.range}&tz=${encodeURIComponent(m.tz)}`)).body.visit_queue); }
const t0 = performance.now();
const together = await Promise.all(mix.map((m) => admin(`/api/platform/dashboard/stats?range=${m.range}&tz=${encodeURIComponent(m.tz)}`)));
const ms = Math.round(performance.now() - t0);
check('all 40 parallel requests answer 200', together.every((r) => r.status === 200), together.map((r) => r.status).filter((x) => x !== 200).join(','));
check('every parallel answer equals the sequential one (no mix-up between zones or ranges)', together.every((r, i) => JSON.stringify(r.body.visit_queue) === alone[`${mix[i].range}|${mix[i].tz}`]), `${ms} ms for all 40`);

console.log(`\n${fails === 0 ? 'ALL DEEP CHECKS PASSED' : fails + ' DEEP CHECK(S) FAILED'}  (${passes} passed, ${fails} failed)`);
process.exit(fails === 0 ? 0 : 1);
