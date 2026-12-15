// Automatic checks against a running SCRATCH backend. Prints PASS / FAIL per check, exits 1 if any failed.
// Called by ../run.sh (which creates the scratch database, loads the fixtures and starts the backend).
//   DB=<scratch db> PASSWORD=<demo password> [API=http://127.0.0.1:3299] node verify-scratch.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(HERE, '../../../fixtures');   // test-scripts/his-global-south/fixtures
const DB = process.env.DB;
const PASSWORD = process.env.PASSWORD;
const API = process.env.API ?? 'http://127.0.0.1:3299';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:8080';
const ORG1 = '00000000-0000-0000-0000-000000000001';
if (!DB || !DB.startsWith('flowmd_verify_tmp_') || !PASSWORD) {
  console.error('DB (a flowmd_verify_tmp_* database) and PASSWORD are required');
  process.exit(2);
}

let failed = 0;
let passed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const psql = (sql, stdin) =>
  execFileSync('docker', ['exec', ...(stdin ? ['-i'] : []), 'flowmd-postgres', 'psql', '-U', 'flowmd', '-d', DB, '-At', '-F', '|', ...(stdin ? [] : ['-c', sql])], {
    encoding: 'utf8',
    input: stdin,
  }).trim();
const rows = (sql) => psql(sql).split('\n').filter(Boolean).map((l) => l.split('|'));

const capture = async (email) => {
  const H = { 'content-type': 'application/json', Origin: ORIGIN, Referer: ORIGIN + '/' };
  const si = await fetch(`${API}/api/auth/bauth/sign-in/email`, { method: 'POST', headers: H, body: JSON.stringify({ email, password: PASSWORD, rememberMe: true }) });
  const cookie = (si.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  if (!cookie) throw new Error(`sign-in failed for ${email} (status ${si.status})`);
  const out = {};
  for (const range of ['today', 'week', 'month', 'all']) {
    const r = await fetch(`${API}/api/platform/dashboard/stats?range=${range}`, { headers: { ...H, cookie } });
    out[range] = { status: r.status, body: await r.json() };
  }
  return out;
};

const SLOTS = ['12AM', '2AM', '4AM', '6AM', '8AM', '10AM', '12PM', '2PM', '4PM', '6PM', '8PM', '10PM'];

// ───────────────────────────── A. Dashboard ─────────────────────────────
console.log('\n== A. Dashboard ==');
const dash = await capture('admin@flowmd.ai');
check('A0 all four ranges answer 200', Object.values(dash).every((d) => d.status === 200), Object.values(dash).map((d) => d.status).join(','));

const t = dash.today.body;
const [tri] = rows(`select count(*) filter (where status::text in ('intake_in_progress','intake_complete','triage')), count(*) filter (where status::text='checked_in') from visits where organization_id='${ORG1}' and created_at >= current_date and created_at < current_date+1`);
check('A1 triage of today = visits in intake/triage', Number(t.visit_queue.triage) === Number(tri[0]), `dashboard ${t.visit_queue.triage} · sql ${tri[0]}`);
check('A1 checked_in of today = checked-in visits', Number(t.visit_queue.checked_in) === Number(tri[1]), `dashboard ${t.visit_queue.checked_in} · sql ${tri[1]}`);

const trend = t.flow_overview.hourly_trend;
check('A2 today has the 12 two-hour slots', eq(trend.map((p) => p.time), SLOTS), trend.map((p) => p.time).join(' '));
const sqlSlots = Object.fromEntries(rows(`select (array['12AM','2AM','4AM','6AM','8AM','10AM','12PM','2PM','4PM','6PM','8PM','10PM'])[floor(extract(hour from created_at)/2)::int+1], count(*) from visits where organization_id='${ORG1}' and created_at >= current_date and created_at < current_date+1 and visit_type in ('opd','outpatient','ipd','inpatient','emergency') group by 1`));
const dashSlots = Object.fromEntries(trend.map((p) => [p.time, p.opd + p.ipd + p.emergency]));
check('A2 every slot equals the SQL count (nothing piled in 8AM)', SLOTS.every((s) => (dashSlots[s] ?? 0) === Number(sqlSlots[s] ?? 0)), SLOTS.map((s) => `${s}:${dashSlots[s]}`).join(' '));
check('A3 night slots (12AM..6AM, 8PM, 10PM) are not empty', ['12AM', '2AM', '4AM', '6AM', '8PM', '10PM'].every((s) => dashSlots[s] > 0));
check('A4 week / month / all keep their labelled slots',
  eq(dash.week.body.flow_overview.hourly_trend.map((p) => p.time), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) &&
  eq(dash.month.body.flow_overview.hourly_trend.map((p) => p.time), ['Week 1', 'Week 2', 'Week 3', 'Week 4']) &&
  dash.all.body.flow_overview.hourly_trend.length === 12);

const expected = fs.readFileSync(path.join(FIXTURES, 'dashboard', 'expected-revenue.sql'), 'utf8');
const exp = Object.fromEntries(psql('', expected).split('\n').filter(Boolean).map((l) => { const [r, ...v] = l.split('|'); return [r, v.map(Number)]; }));
for (const range of ['today', 'week', 'month', 'all']) {
  const b = dash[range].body;
  const o = b.revenue_claims_overview;
  const got = [o.cash_revenue_amount, o.insurance_revenue_amount, o.total_revenue_amount, o.invoiced_revenue_amount, o.awaiting_invoice_amount, b.revenue.today_amount];
  check(`A5 revenue ${range}: cash/insurance/total/invoiced/draft/today match the independent SQL`, eq(got, exp[range]), `dashboard ${got.join('/')} · sql ${exp[range].join('/')}`);
  const deptSum = b.department_revenue.reduce((s, d) => s + d.amount, 0);
  check(`A5 revenue ${range}: total = cash + insurance = sum of departments = metrics`, Math.abs(o.total_revenue_amount - (o.cash_revenue_amount + o.insurance_revenue_amount)) < 0.01 && Math.abs(deptSum - o.total_revenue_amount) < 0.01 && b.metrics.total_revenue_amount === o.total_revenue_amount, `dept ${deptSum}`);
}
check('A6 fixture rules (today): cash 1700 = 1000+200 copay+400 pending_auth+100; insurance 2600 = 1800+800; void/waived/pending/old line excluded',
  exp.today[0] >= 1700 && eq(exp.today.slice(0, 3), [1700, 2600, 4300]) && eq([dash.today.body.revenue_claims_overview.cash_revenue_amount, dash.today.body.revenue_claims_overview.insurance_revenue_amount], [1700, 2600]),
  'needs a dev database with no other lines rendered today');
check('A6 a line rendered 10 days ago counts in month, not in today/week', dash.month.body.revenue_claims_overview.cash_revenue_amount - dash.week.body.revenue_claims_overview.cash_revenue_amount === 300);
check('A6 invoiced / draft amounts of today are 3400 / 800', eq([dash.today.body.revenue_claims_overview.invoiced_revenue_amount, dash.today.body.revenue_claims_overview.awaiting_invoice_amount], [3400, 800]));
const spark = t.kpi_trends?.revenue?.sparkline ?? [];
check('A8 revenue sparkline ends with today\'s revenue', spark.length === 7 && spark[6] === t.revenue_claims_overview.total_revenue_amount, spark.join(','));
const [vt] = rows(`select count(*), count(*) filter (where visit_type in ('opd','outpatient')), count(*) filter (where visit_type in ('ipd','inpatient')), count(*) filter (where visit_type='emergency') from visits where organization_id='${ORG1}' and created_at >= current_date and created_at < current_date+1`);
check('A10 visits_today_count and the type split equal the SQL', t.metrics.visits_today_count === Number(vt[0]) && t.flow_overview.distribution.opd === Number(vt[1]) && t.flow_overview.distribution.ipd === Number(vt[2]) && t.flow_overview.distribution.emergency === Number(vt[3]), `dashboard ${t.metrics.visits_today_count}/${t.flow_overview.distribution.opd}/${t.flow_overview.distribution.ipd}/${t.flow_overview.distribution.emergency} · sql ${vt.join('/')}`);
check('A14 doctor_workload is present for week and month', Array.isArray(dash.week.body.doctor_workload) && Array.isArray(dash.month.body.doctor_workload));
const dbg = await capture('debug@flowmd.ai');
check('A15 reception does not get recent_activity / alerts_list', !('recent_activity' in dbg.today.body) && !('alerts_list' in dbg.today.body));
check('A15 admin gets every section', ['revenue', 'revenue_claims_overview', 'payment_methods', 'department_revenue', 'claims_radar', 'recent_activity', 'alerts_list', 'upcoming_schedule', 'doctor_workload'].every((k) => k in t));

// ───────────────────────────── B. Indexes ─────────────────────────────
console.log('\n== B. Indexes and migrations ==');
const idx = rows(`select indexname, coalesce(obj_description(('public.'||indexname)::regclass,'pg_class'),'') from pg_indexes where indexname in ('idx_visits_org_created','idx_encounters_org_created','idx_diagnostic_orders_org_created','idx_visits_attending_provider_created','idx_encounters_attending_provider_created','idx_encounters_provider_created','idx_appointments_provider_start')`);
check('B2 the seven indexes exist and each has a comment', idx.length === 7 && idx.every((r) => r[1].length > 10), `${idx.length} found`);

// ───────────────────────────── C. Notifications ─────────────────────────────
console.log('\n== C. Appointment notifications ==');
const runCapture = (out) => spawnSync(path.join(HERE, 'run-notification-capture.sh'), [DB, out], { encoding: 'utf8' });
psql(`select 1`); // connection check
execFileSync('docker', ['exec', 'flowmd-postgres', 'psql', '-U', 'flowmd', '-d', 'postgres', '-c', `ALTER DATABASE ${DB} SET log_statement='all'`], { stdio: 'ignore' });
const logLines = () => execFileSync('docker', ['logs', 'flowmd-postgres'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).split('\n').length + 0;
const logBlob = () => { const r = spawnSync('docker', ['logs', 'flowmd-postgres'], { encoding: 'utf8', maxBuffer: 1 << 28 }); return (r.stdout + r.stderr).split('\n'); };
const before = logBlob().length;
const run1 = runCapture('/tmp/vs_notif.json');
const slice = logBlob().slice(before);
const n = JSON.parse(fs.readFileSync('/tmp/vs_notif.json', 'utf8'));
check('C1 tick: 5 examined, 4 published, 1 skipped for no contact; 8 messages', eq(n.tick, { examined: 5, published: 4, skippedDuplicate: 0, skippedNoContact: 1 }) && n.messages.length === 8, JSON.stringify(n.tick));
const isFH = (m) => m.org === ORG1;
const withSite = n.messages.filter((m) => m.payload.facilityContextLabel === 'Location');
const noSite = n.messages.filter((m) => m.payload.facilityContextLabel === 'Facility');
check('C2 appointments with a site show the site name + "Location"; without a site the organisation + "Facility"',
  withSite.length === 4 && noSite.length === 4 && noSite.every((m) => ['Flow Health', 'St. Jude Metropolitan Hospital'].includes(m.payload.facilityName)));
check('C3 confirmations with a provider carry providerName; reminders never do', n.messages.filter((m) => m.template === 'appointment_confirmed' && m.payload.providerName).length === 2 && n.messages.filter((m) => m.template === 'appointment_reminder').every((m) => !('providerName' in m.payload)));
const nairobi = rows(`select o.name, to_char(a.scheduled_start at time zone 'Africa/Nairobi','HH24:MI') from appointments a join organizations o on o.id=a.organization_id`).map((r) => r[1]);
check('C4 every label shows Nairobi time (both organisations are jurisdiction KE), also for Flow Health whose time zone column says Dubai',
  n.messages.every((m) => nairobi.some((hm) => m.payload.scheduledStartLabel.endsWith(`at ${hm}`))), n.messages[0]?.payload.scheduledStartLabel);
const orgLookups = slice.filter((l) => l.includes('from "organizations"')).length;
check('C6 no separate organizations lookup per appointment', orgLookups === 0, `${orgLookups} lookups`);

psql(`update organizations set jurisdiction_code='AE' where id='${ORG1}'`);
runCapture('/tmp/vs_notif_ae.json');
psql(`update organizations set jurisdiction_code='KE' where id='${ORG1}'`);
const ae = JSON.parse(fs.readFileSync('/tmp/vs_notif_ae.json', 'utf8'));
const fhKe = n.messages.filter(isFH).map((m) => m.payload.scheduledStartLabel).sort();
const fhAe = ae.messages.filter(isFH).map((m) => m.payload.scheduledStartLabel).sort();
check('C5 an AE organisation gets Dubai time in a 12-hour style (labels differ from the KE ones)', fhAe.length === 4 && fhAe.every((l) => /(AM|PM)$/.test(l)) && !eq(fhKe, fhAe), fhAe[0]);
check('C5 the other organisation is unchanged', eq(n.messages.filter((m) => !isFH(m)).map((m) => m.payload.scheduledStartLabel).sort(), ae.messages.filter((m) => !isFH(m)).map((m) => m.payload.scheduledStartLabel).sort()));

// ───────────────────────────── D. No revenue ─────────────────────────────
console.log('\n== D. No revenue (destroys the revenue fixtures of this scratch database) ==');
psql(`update receipts set status='void' where organization_id='${ORG1}'`);
const zero = await capture('admin@flowmd.ai');
const zo = zero.today.body.revenue_claims_overview;
check('A7 with no revenue the channels show 0% / 0% (not 100% insurance)', zo.total_revenue_amount === 0 && zo.cash_percentage === 0 && zo.insurance_percentage === 0 && zero.all.body.revenue_claims_overview.insurance_percentage === 0, JSON.stringify({ cash: zo.cash_percentage, ins: zo.insurance_percentage }));

console.log(`\n${failed === 0 ? 'ALL GOOD' : 'FAILURES'}: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
