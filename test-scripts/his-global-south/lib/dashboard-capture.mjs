// Saves the dashboard response of a running backend for the four ranges and prints the figures these tests look at.
//   API=http://127.0.0.1:3199 EMAIL=admin@flowmd.ai PASSWORD='<demo password>' node dashboard-capture.mjs out.json
// ORIGIN must be the backend's FRONTEND_URL (default http://localhost:8080).
import fs from 'node:fs';

const API = process.env.API ?? 'http://127.0.0.1:3199';
const ORIGIN = process.env.ORIGIN ?? 'http://localhost:8080';
const EMAIL = process.env.EMAIL ?? 'admin@flowmd.ai';
const PASSWORD = process.env.PASSWORD;
if (!PASSWORD) {
  console.error('set PASSWORD (the dev demo password of the account)');
  process.exit(1);
}
const out = process.argv[2];
const H = { 'content-type': 'application/json', Origin: ORIGIN, Referer: ORIGIN + '/' };

const signIn = await fetch(`${API}/api/auth/bauth/sign-in/email`, {
  method: 'POST',
  headers: H,
  body: JSON.stringify({ email: EMAIL, password: PASSWORD, rememberMe: true }),
});
const cookie = (signIn.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
if (!cookie) {
  console.error('sign-in failed, status', signIn.status);
  process.exit(1);
}

const result = {};
for (const range of ['today', 'week', 'month', 'all']) {
  const t0 = Date.now();
  const res = await fetch(`${API}/api/platform/dashboard/stats?range=${range}`, { headers: { ...H, cookie } });
  const body = await res.json();
  result[range] = { status: res.status, ms: Date.now() - t0, body };
  const o = body.revenue_claims_overview ?? {};
  const trend = body.flow_overview?.hourly_trend ?? [];
  console.log(
    `${range.padEnd(5)} status ${res.status} ${String(Date.now() - t0).padStart(4)}ms | triage ${body.visit_queue?.triage} checked_in ${body.visit_queue?.checked_in}`,
    `| revenue total ${o.total_revenue_amount} cash ${o.cash_revenue_amount} ins ${o.insurance_revenue_amount} (${o.cash_percentage}%/${o.insurance_percentage}%)`,
    `| trend slots ${trend.length}, visits in trend ${trend.reduce((s, x) => s + x.opd + x.ipd + x.emergency, 0)}`,
  );
}
if (out) {
  fs.writeFileSync(out, JSON.stringify(result, null, 1));
  console.log('saved', out);
}
