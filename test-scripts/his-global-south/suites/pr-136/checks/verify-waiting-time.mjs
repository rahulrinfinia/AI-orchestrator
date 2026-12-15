// Needs the waiting-time fixture on the scratch database (it leaves exactly five visits in the sample: waits of 30, 10, 0,
// 20 (still in intake, no encounter yet) and 40 (a tele visit) minutes, plus three that must not count). Expected average = (30 + 10 + 0 + 20 + 40) / 5 = 20, so 20 to 22 as the clock moves on (the open waits grow).
//   DB=<scratch db> PASSWORD=<demo password> API=http://127.0.0.1:3299 node verify-waiting-time.mjs
const API = process.env.API ?? 'http://127.0.0.1:3299';
const PASSWORD = process.env.PASSWORD;
if (!(process.env.DB ?? '').startsWith('flowmd_verify_tmp_') || !PASSWORD) { console.error('DB (scratch) and PASSWORD are required'); process.exit(2); }
const H = { 'content-type': 'application/json', Origin: 'http://localhost:8080', Referer: 'http://localhost:8080/' };
const si = await fetch(`${API}/api/auth/bauth/sign-in/email`, { method: 'POST', headers: H, body: JSON.stringify({ email: 'admin@flowmd.ai', password: PASSWORD, rememberMe: true }) });
const cookie = (si.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
const stats = await (await fetch(`${API}/api/platform/dashboard/stats?range=today`, { headers: { ...H, cookie } })).json();
const wait = stats.live_queues.avg_waiting_time_minutes;
const ok = wait >= 20 && wait <= 22;
console.log(`${ok ? 'PASS' : 'FAIL'}  average waiting time counts check-in to first encounter only (30 + 10 + 0 + 20 + 40)/5  — got ${wait} minutes, expected 20..22 (the old formula gave ~435 on this data)`);
process.exit(ok ? 0 : 1);
