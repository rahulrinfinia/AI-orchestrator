// Prints what the dashboards MUST show, calculated straight from the scratch database (SQL only, not the app's code),
// for the time zone of THIS computer (= your browser). Compare the screen with this printout.
//   node lib/expected-dashboard-numbers.mjs            (uses the database that ./lib/scratch-ui.sh start created)
//   TZ_NAME=Asia/Kolkata node lib/expected-dashboard-numbers.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const DB = process.env.DB ?? fs.readFileSync('/tmp/flowmd-scratch-ui.db', 'utf8').trim();
if (!DB.startsWith('flowmd_verify_tmp_')) { console.error('not a scratch database: ' + DB); process.exit(2); }
const TZ = process.env.TZ_NAME ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
const ORG = '00000000-0000-0000-0000-000000000001';
const psql = (sql) => execFileSync('docker', ['exec', 'flowmd-postgres', 'psql', '-U', 'flowmd', '-d', DB, '-At', '-F', '|', '-c', sql], { encoding: 'utf8' }).trim();
const rows = (sql) => psql(sql).split('\n').filter(Boolean).map((l) => l.split('|'));
const L = `(now() at time zone '${TZ}')::date`;
const start = (n) => `((${L} + ${n})::timestamp at time zone '${TZ}')`;
const win = (col, r) => ({ today: `(${col} >= ${start(0)} and ${col} < ${start(1)})`, week: `(${col} >= ${start(-6)} and ${col} < ${start(1)})`, month: `(${col} >= ${start(-29)} and ${col} < ${start(1)})`, all: 'true' }[r]);
const LAB = `order_type not in ('radiology','imaging')`;

console.log(`Database ${DB}\nYour time zone: ${TZ}   (today = ${psql(`select ${L}`)})\n`);
console.log('range | visits (opd/ipd/emerg) | encounters | lab orders (urgent) | radiology orders (urgent) | cash | insurance | total | awaiting invoice | payments');
for (const r of ['today', 'week', 'month', 'all']) {
  const v = rows(`select count(*), count(*) filter (where visit_type not in ('ipd','inpatient','emergency')), count(*) filter (where visit_type in ('ipd','inpatient')), count(*) filter (where visit_type='emergency') from visits where organization_id='${ORG}' and ${win('created_at', r)}`)[0];
  const e = psql(`select count(*) from encounters where organization_id='${ORG}' and ${win('created_at', r)}`);
  const o = (cond) => rows(`select count(*), count(*) filter (where priority in ('urgent','stat')) from diagnostic_orders where organization_id='${ORG}' and status<>'cancelled' and ${cond} and ${win('created_at', r)}`)[0];
  const lab = o(LAB), rad = o(`order_type in ('radiology','imaging')`);
  const m = rows(`select coalesce(sum(ri.patient_amount),0)::numeric(14,0), coalesce(sum(ri.claimed_amount),0)::numeric(14,0), coalesce(sum(ri.patient_amount+ri.claimed_amount),0)::numeric(14,0), coalesce(sum(ri.patient_amount+ri.claimed_amount) filter (where rc.status='draft'),0)::numeric(14,0) from receipt_items ri join receipts rc on rc.id=ri.receipt_id where rc.organization_id='${ORG}' and rc.status<>'void' and ri.fulfillment_status='rendered' and ${win('coalesce(ri.rendered_at, rc.created_at)', r)}`)[0];
  const p = psql(`select coalesce(sum(amount),0)::numeric(14,0) from payments where organization_id='${ORG}' and ${win('created_at', r)}`);
  console.log(`${r.padEnd(5)} | ${v[0]} (${v[1]}/${v[2]}/${v[3]}) | ${e} | ${lab[0]} (${lab[1]}) | ${rad[0]} (${rad[1]}) | ${m[0]} | ${m[1]} | ${m[2]} | ${m[3]} | ${p}`);
}
const wait = psql(`select coalesce(round(avg(greatest(0, extract(epoch from (coalesce(e.s, case when v.status::text in ('checked_in','intake_in_progress','intake_complete') then now() end) - v.check_in_time))/60))),0) from visits v left join (select visit_id, min(created_at) s from encounters group by 1) e on e.visit_id=v.id where v.organization_id='${ORG}' and v.check_in_time is not null and v.visit_type in ('opd','outpatient','daycare','maternity','tele') and v.created_at >= ${start(-6)}`);
console.log(`\nAverage waiting time (check-in to first encounter, last 7 days): about ${wait} minutes (it grows by a minute every minute for patients still waiting)`);
const slots = rows(`select lpad((floor(extract(hour from created_at at time zone '${TZ}')/2)*2)::int::text,2,'0'), count(*) from visits where organization_id='${ORG}' and ${win('created_at', 'today')} group by 1 order by 1`);
console.log(`\nPatient flow, today, visits per two-hour slot (starting hour: count): ${slots.map(([h, c]) => `${h}:${c}`).join('  ')}`);
console.log(`Front desk "visits today": ${psql(`select count(*) from visits where organization_id='${ORG}' and ${win('created_at', 'today')}`)} (must equal the executive "Visits Today")`);
console.log(`Emergency visits (ED stations list these, all days still open): ${psql(`select count(*) from visits where organization_id='${ORG}' and visit_type='emergency'`)}   OPD visits: ${psql(`select count(*) from visits where organization_id='${ORG}' and visit_type='opd'`)}`);
console.log(`Cancelled lab/radiology orders (must NOT appear anywhere on Diagnostics): ${psql(`select count(*) from diagnostic_orders where organization_id='${ORG}' and status='cancelled'`)}`);
