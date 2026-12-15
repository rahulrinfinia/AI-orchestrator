// REAL-BROWSER check of the dashboards: signs in through the login form of the running scratch UI (lib/scratch-ui.sh start),
// opens the dashboard of each role, and checks the text on the screen, the console, and a screenshot per role.
//   PASSWORD=<demo password> [UI=http://localhost:8080] [OUT=/tmp/pr136-shots] node browser-stations.mjs   (run it inside projects/his-global-south)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

// playwright lives in the project's node_modules, not in the hub: resolve it from the folder the script is run in
const { chromium } = createRequire(path.join(process.cwd(), 'package.json'))('playwright');

const UI = process.env.UI ?? 'http://localhost:8080';
const PASSWORD = process.env.PASSWORD;
const OUT = process.env.OUT ?? '/tmp/pr136-shots';
if (!PASSWORD) { console.error('PASSWORD is required'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

// text that must never be on a dashboard (invented facts, always-good claims, decorative "live" phrases)
const BANNED = /NaN|undefined|\[object Object\]|Infinity|Optimal Flow|All systems nominal|Safe Critical Limits|Telemetry Active|Live Shift Active|Live (Floor|Admissions) Telemetry|Live Telemetry|SSOT Telemetry|Active Backlog|Bed Master Live Sync|Active OPD Shift|Live clinical order telemetry|Crash Cart|Critical Value Protocol Active|Door-to-Doctor|processed in-house|have been attended|unblocked for unknown|routed to Critical Care|Trauma Attending|Clinical Decision Unit|Avg\. Triage Wait|Chamber (Suite )?102|Cabin 102|Suite 10\d|Digital X-Ray|Contracted Reference Lab|MRN-Pending|SHA Scheme|Member: Active|General Hospital|Level 4 Acute Care|Charge Nurse|P-XXXXXXXX|Self-Pay Patient|Consultant Physician|Zero Panic Values|Desk #1|Opening Float|Audit Passed|Till Balanced|Close Shift|Counter #1|Drawer/;

const ACCOUNTS = [
  ['admin@flowmd.ai', 'executive', /Hospital Operations Command/i],
  ['biller@flowmd.dev', 'biller', /Billing, Cashier/i],
  ['receptionist@flowmd.dev', 'front desk', /Reception Desk/i],
  ['opd.doctor@flowmd.dev', 'doctor', /Doctor|Chamber/i],
  ['opd.nurse@flowmd.dev', 'nurse', /Nurse Station/i],
  ['ed.doctor@flowmd.dev', 'ED doctor', /Emergency Physician/i],
  ['ed.nurse@flowmd.dev', 'ED nurse', /Emergency & Trauma Command/i],
  ['lab.tech@flowmd.dev', 'diagnostics (lab)', /Laboratory/i],
  ['radiologist@flowmd.dev', 'diagnostics (radiology)', /Radiology/i],
];

let fails = 0;
const check = (name, ok, detail = '') => { if (!ok) fails += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const [email, label, heading] of ACCOUNTS) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' || /validateDOMNesting|Warning:/.test(m.text())) problems.push(`${m.type()}: ${m.text().slice(0, 160)}`); });
    page.on('response', (r) => { if (r.status() >= 500) problems.push(`HTTP ${r.status()} ${r.url().slice(0, 100)}`); });

    await page.goto(`${UI}/auth`);
    await page.getByLabel('Email address').fill(email, { timeout: 60000 });
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/auth'), { timeout: 30000 });
    await page.goto(`${UI}/dashboard`);
    await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1500);

    const text = await page.locator('body').innerText();
    await page.screenshot({ path: `${OUT}/${label.replace(/[^a-z]+/gi, '-')}.png`, fullPage: true });
    fs.writeFileSync(`${OUT}/${label.replace(/[^a-z]+/gi, '-')}.txt`, text);
    check(`${label} (${email}): lands on its own station`, heading.test(text), page.url().replace(UI, ''));
    const banned = text.match(BANNED);
    check(`${label}: no invented / always-good text on screen`, !banned, banned ? `found "${banned[0]}"` : '');
    check(`${label}: no red "could not load" banner`, !/could not be loaded/i.test(text));
    check(`${label}: browser console has no error / React warning / HTTP 5xx`, problems.length === 0, problems.slice(0, 2).join(' | '));

    // ---- numbers and clicks that only a real browser can check
    const has = (re) => re.test(text);
    if (label === 'executive') {
      check('executive: Today revenue 4,300', has(/4,300/));
      await page.getByRole('button', { name: 'Overall', exact: true }).first().click();
      await page.waitForTimeout(2500);
      const overall = await page.locator('body').innerText();
      check('executive: Overall tab gives the all-time revenue 18,998 and no invented text', /18,998/.test(overall) && !BANNED.test(overall));
      await page.getByRole('button', { name: 'This Week', exact: true }).first().click();
      await page.waitForTimeout(2000);
      check('executive: Week tab works (revenue 4,300)', /4,300/.test(await page.locator('body').innerText()));
    }
    if (label === 'biller') {
      check('biller: Today settled revenue 3,400 with 1 settled invoice', has(/KES 3,400/) && has(/1 Settled Invoices/i));
      check('biller: department total adds up (KES 4,300 Total)', has(/KES 4,300 Total/));
      check('biller: pre-auth rows show the real payer / member number', has(/SHIF/) && has(/No member number/));
      await page.getByRole('button', { name: 'Overall', exact: true }).first().click();
      await page.waitForTimeout(2500);
      const overall = await page.locator('body').innerText();
      check('biller: Overall = "Overall Settled Revenue", 14 invoices, KES 18,998 Total', /Overall Settled Revenue/i.test(overall) && /14 Settled Invoices/i.test(overall) && /KES 18,998 Total/.test(overall));
    }
    if (label === 'front desk') {
      check('front desk: 40 arrivals, department split 45% / 30% / 25%', has(/\b40\b/) && has(/45%/) && has(/30%/) && has(/25%/));
      check('front desk: no room invented for the doctor (dash)', has(/\(—\)/) && !/Suite 10/.test(text));
    }
    if (label === 'nurse') {
      check('nurse: a wait time or a dash, never the old fixed 14 mins', !/\b14 mins\b/.test(text));
    }
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(`\n${fails === 0 ? 'ALL BROWSER CHECKS PASSED' : fails + ' BROWSER CHECK(S) FAILED'}  (screenshots in ${OUT})`);
process.exit(fails === 0 ? 0 : 1);
