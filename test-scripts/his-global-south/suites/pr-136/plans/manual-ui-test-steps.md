# PR #136 — Full manual UI test plan

**PR:** apeiro-care/his-global-south #136 — *dynamic role dashboards, HIE registry verification, SHA matrix / N:1 mapping, staff invites & notifications* (439 files, 187 commits).
Follow this top to bottom in the browser. Tick each box; if something differs, write the step number, what you saw and take a screenshot.

**How reliable each step is:** `✔` = the value or outcome was produced by the real backend and checked while this plan was written (the screen shows that value) · `○` = follows the code, check it by eye (wording or layout may differ slightly).

---

## 0. What this plan covers (and what it cannot)

| PR area | Covered here | Needs something outside this plan |
|---|---|---|
| **1. Role dashboards** (admin, biller, front desk, doctor, nurse, ED doctor, ED nurse, lab / radiology) | Part A: every role lands on the right station, the revenue and flow data, who sees which section | Clinical numbers on the doctor / nurse / ED / diagnostics stations depend on encounters and orders you create (A4 shows how to compare with the server) |
| **2. Kenya HIE registry verification** (facility master, clinical staff) | Part B: the Verify controls, the failure path, saving by hand, the verified state | A **successful** verification needs DHA UAT credentials; none exist locally (covered by the `hieRegistries` unit tests) |
| **3. SHA matrix / N:1 mapping** | Part C: mapping data, plan benefits, the catalog browser | Eligibility and claims against live payer systems |
| **4. Staff invites, e-mail notifications, password reset, security headers** | Part D | Real e-mail delivery (the scratch set-up has no mail server; the stored message is checked instead) |
| **Fixes made during the review** (revenue rules, hourly chart, appointment e-mails, payment method of a receipt, start-up config) | Part E (+ `technical-test-guide.md` for commands and SQL) | — |

Automatic checks that back this plan: `PASSWORD='…' QUICK=1 ./suites/pr-136/run.sh` (see the suite README).

---

## 1. Start the test environment

If it is already running (`./lib/scratch-ui.sh status` shows `200` for 8080 and 3199) **skip the `start` line**.

```bash
cd AI-orchestrator/test-scripts/his-global-south
./lib/scratch-ui.sh start                     # ~1 minute: scratch database + test data + backend (:3199) + UI (:8080)
DB=$(cat /tmp/flowmd-scratch-ui.db)           # the scratch database name, used by the SQL below
./lib/create-staff-invites.sh $DB             # prints 4 invite links for Part D (keep them)
node lib/expected-dashboard-numbers.mjs       # what every screen MUST show, from SQL, for YOUR time zone (keep this open)
```
Everything you click changes the **scratch** database only. The normal dev frontend is stopped meanwhile and comes back with `stop` (last section). Run SQL with  
`docker exec flowmd-postgres psql -U flowmd -d $DB -c "<sql>"`.

**Password** of all accounts below: `FlowMD2026!` on the machine this plan was written on (the seed default is `DevDemo2026!`; try the other if one fails).

**Accounts and the dashboard each one gets** (✔ all 13 signed in):

| Account | Role | Dashboard station |
|---|---|---|
| `admin@flowmd.ai` | hospital admin | **Executive** (default view) |
| `test@flowmd.dev` | physician assistant + provider admin | **Executive** (provider admin counts as admin) |
| `biller@flowmd.dev` | biller | **Biller** |
| `receptionist@flowmd.dev`, `debug@flowmd.ai` | receptionist | **Front desk** |
| `opd.doctor@flowmd.dev` | doctor | **Doctor** |
| `opd.nurse@flowmd.dev` | nurse | **Nurse (OPD)** |
| `ed.doctor@flowmd.dev` | ED doctor | **ED doctor** |
| `ed.nurse@flowmd.dev` | ED nurse | **ED nurse** |
| `lab.tech@flowmd.dev`, `pathologist@flowmd.dev` | lab | **Diagnostics** (laboratory) |
| `radiologist@flowmd.dev`, `radiographer@flowmd.dev` | radiology | **Diagnostics** (radiology) |

**The test data:** about 40–50 visits created today spread over the day, the older demo rows spread over the last 45 days (so Today / Week / Month / All show **different** numbers), 4 receipts with patient / insurance / waived / pending / void lines, 5 cancelled lab / radiology orders, 3 appointments for Flow Health.

**How to read the numbers in this plan:** the visit, encounter and order counts depend on the clock and on your browser's time zone, so this plan does **not** hard-code them. Run `node lib/expected-dashboard-numbers.mjs` (step 1) and compare the screen with that printout; it is calculated by SQL, not by the app. The revenue numbers below do not depend on the clock and are fixed.

---

# Part A — Role dashboards

## A1. Executive dashboard — `admin@flowmd.ai` (revenue and flow)

1. [ ] Sign in at http://localhost:8080 and open **Dashboard**.
2. [ ] The card **"Revenue & Claims Overview"**: the top-left box says **"Total Revenue"** with the badge **"Billed"** ○ (not "Total Inflow" / "Collected").
3. [ ] **Today** tab ✔

   | Box | Value |
   |---|---|
   | Total Revenue | **4,300** |
   | Cash / Direct | **1,700** (**40%**) |
   | Insurance / Payer | **2,600** (**60%**) |
   | Awaiting Invoice | **800** |
4. [ ] **Week** tab ✔ the same four numbers. **Month** tab ✔ Total **4,600**, Cash **2,000** (**43%**), Insurance **2,600** (**57%**), Awaiting Invoice **1,100** (a 300 line rendered 10 days ago only counts in Month).
5. [ ] On every tab **Cash + Insurance = Total Revenue** ✔. The channel bar follows the percentages.
6. [ ] **"Patient Flow Overview"**, **Today** ✔ **12 points** (`12AM 2AM 4AM 6AM 8AM 10AM 12PM 2PM 4PM 6PM 8PM 10PM`), visits spread over the whole day, in total the number of the printout line *Patient flow, today* (slots with no visit are 0) — not one tall bar at `8AM`; that total also equals the **Visits Today** card. **Week** → `Mon…Sun`; **Month** → `Week 1…4`; **Overall** → `Jan…Dec`.
7. [ ] The hero banner shows the organisation name **Flow Health** ○, with no invented hospital name or status badges.
8. [ ] The other executive cards load without a red error banner: doctor workload, live queues, upcoming schedule, department capacity, recent activities, alerts ○.

> Not in the revenue numbers on purpose: a void receipt (9,999), a waived line (500), a line still pending (700), and a line rendered 10 days ago (only in Month).

## A2. The other stations — sign out and in as each account

| Account | You must see these cards ○ |
|---|---|
| `biller@flowmd.dev` | Biller hero banner · KPI cards · **Payment modes** · **Recent receipts** · **Insurance pre-auth** · **Department revenue** |
| `receptionist@flowmd.dev` | Front-desk hero banner · KPI cards · **Admissions** · **Bed census** · **Department distribution** · **Doctor roster** |
| `opd.doctor@flowmd.dev` | Doctor hero banner · KPI cards · **Chamber hub** · **Patient flow curve** · **Diagnostic orders radar** · **Recent consultations** · **Weekly calendar** |
| `opd.nurse@flowmd.dev` | Nurse hero banner · KPI cards · **Active chair** banner · **Throughput** · **Triage acuity** · **Operational SLAs** |
| `ed.doctor@flowmd.dev` | ED-doctor hero banner · KPI cards · **Patient queue** · **Throughput** · **Urgency radar** |
| `ed.nurse@flowmd.dev` | ED-nurse hero banner · KPI cards · **Acuity radar** · **Operational SLAs** · **Trajectory** · **Trauma bays** |
| `lab.tech@flowmd.dev` / `pathologist@flowmd.dev` | Diagnostics hero banner · KPI cards · **Worklist** · **Urgent TAT** · **Sign-off** · **Lab critical alert** · **Send-out tracker** · **Specimen funnel** |
| `radiologist@flowmd.dev` / `radiographer@flowmd.dev` | Diagnostics station for radiology (imaging worklist and sign-off) |

**What the test data gives each station** (so an empty card is not a surprise): the **ED doctor / ED nurse** see the **13 emergency visits** (12 of today); the **doctor and nurse** see the Outpatient queue; the **front desk** sees the visits created today in your browser's day (the printout line *Front desk visits today*; it equals **Visits Today** of the executive dashboard). Lab / radiology cards fill from the test orders (cancelled ones are left out).

For **every** account check:
1. [ ] You land on **that** station, not on the executive one, and the banner greets the right person.
2. [ ] **No red "could not load" banner**, and no `NaN` / `undefined` inside a card.
3. [ ] The page still works after a browser refresh.

**Biller only — department revenue, Today** ✔ the card lists **Laboratory 2,000**, **Consultation 1,800**, **Radiology 400**, **General 100** (top four by amount) and they add up to **4,300**, the same as the executive Total Revenue (a fifth category, Procedure, is 0).

## A3. Who sees which section (the access gate) ✔

The server leaves out the sections a role may not see, and the screen hides those cards. What each role gets:

| Account | Revenue / payment / department sections | Recent activity + alerts | Upcoming schedule + doctor workload |
|---|---|---|---|
| `admin@flowmd.ai`, `test@flowmd.dev` | yes | yes | yes |
| `biller@flowmd.dev` | **yes** | no | no |
| `receptionist@flowmd.dev`, `debug@flowmd.ai` | yes | no | yes |
| `opd.doctor@`, `opd.nurse@`, `ed.doctor@`, `ed.nurse@` | **no** | no | schedule only |
| `lab.tech@`, `pathologist@`, `radiologist@`, `radiographer@` | **no** | no | **no** |

1. [ ] Sign in as **`opd.doctor@flowmd.dev`**: nowhere on the dashboard is there a revenue, payment-method or department-revenue figure.
2. [ ] Sign in as **`lab.tech@flowmd.dev`**: the diagnostics station works and shows no finance figure.
3. [ ] Sign in as **`biller@flowmd.dev`**: the finance sections are there; **Recent activity** is not.

## A4. Compare the numbers with the server (optional, any account)

```bash
cd AI-orchestrator/test-scripts/his-global-south
EMAIL=biller@flowmd.dev PASSWORD='FlowMD2026!' API=http://localhost:3199 node lib/dashboard-capture.mjs /tmp/dash.json
```
It prints, for today / week / month / all, the triage, checked-in, revenue and number of trend slots of that account. A station figure that comes from `/api/platform/dashboard/stats` must equal these.

## A5. What was fixed in this round (check each in the browser)
Keep the printout of `node lib/expected-dashboard-numbers.mjs` next to the screen.

1. [ ] **Same "today" everywhere.** Executive dashboard (`admin@flowmd.ai`) card **Visits Today** = front desk (`receptionist@flowmd.dev`) visits today = printout *today* row, first number. (Before: 48 vs 36.)
2. [ ] **Ranges differ.** The executive dashboard has **Today / This Week / This Month / Overall** tabs (inside the *Patient Flow Overview* card; every card of the page follows them). Click each: the visit total, the **Encounters** tile (Department capacity), the lab / imaging orders tile and the revenue card follow the printout rows `today`, `week`, `month`, `all`. Each range must be at least as big as the one before. **Overall** (all-time): Total Revenue **18,998** (Cash 15,238 / Insurance 3,760), Awaiting Invoice **1,100**, flow chart `Jan…Dec`, the donut label says **Visits Overall**.
3. [ ] **Patient flow chart** (Today): the dots add up to **Visits Today** (also the non-OPD visit types are in it; before, laboratory / pharmacy / daycare visits were missing from the chart).
4. [ ] **Doctor station** (`opd.doctor@flowmd.dev`): the list holds **OPD visits only**. Open **Encounters** (sidebar) and set the type filter to **Emergency**: only emergency visits are listed (before: every type). `ed.doctor@` / `ed.nurse@` list only emergency visits.
5. [ ] **Average wait** (`opd.nurse@flowmd.dev`, cards *Avg Wait* and *Average Lobby Wait Time*; also on the executive *Live queues*): about the printout *Average waiting time* (±2 minutes, it grows while patients wait). Before it was a made-up 14 minutes when empty, or the length of whole visits.
6. [ ] **Nothing made up while loading or on a failed load:** stop the backend (`./lib/scratch-backend.sh stop 3199`), refresh the nurse / ED-nurse / front-desk station: a red "could not load" banner and **—** in place of numbers, never "14 mins", "4 mins" or 75% / 20% / 5%. Start it again afterwards: `BETTER_AUTH_URL=http://localhost:3199 ./lib/scratch-backend.sh start $DB 3199`.
7. [ ] **Awaiting Invoice** (executive, revenue card; before "Claims Pending"): **800** today; it is the rendered amount of receipts that are still draft. The little line under it says "Receipts still in draft"; there is no sparkline in that box any more.
8. [ ] **Cancelled orders are gone** (`lab.tech@flowmd.dev`): the worklist and every count leave out cancelled orders (printout *Cancelled lab/radiology orders* = how many are kept out). The executive lab / radiology totals equal the printout (cancelled not included).
9. [ ] **Diagnostics shows today only.** On a day without orders the worklist is empty, it does not show the latest older day.
10. [ ] **Doctor station OPD Volume** for a range without OPD visits shows **0**, not the number of rows of the queue list.
11. [ ] **Analytics page** (`/analytics`, admin): the **Active Patients** tile shows a real trend such as "+12% vs last week" or no badge, never "+100% census".
12. [ ] **Time zone, the hard way** (optional): change your computer's time zone to another one (e.g. Pacific/Auckland), reload, run `TZ_NAME=Pacific/Auckland node lib/expected-dashboard-numbers.mjs`; **Visits Today** on the executive dashboard and the front desk must again equal that printout.
13. [ ] **No console warnings:** open the browser console on the doctor, nurse and ED stations: no "validateDOMNesting" warning while the cards load.
14. [ ] **Biller station** (`biller@flowmd.dev`), **Today**: Settled Revenue **KES 3,400** with **1 Settled Invoices (Today)** (before: 0), Draft Exposure **KES 800** with "1 Encounters Awaiting Payment", **Revenue by Department** badge **KES 4,300 Total** and the five rows (Laboratory 2,000 · Consultation 1,800 · Radiology 400 · General 100 · Procedure 0) add up to it. The card **Recent Receipts (Amount Paid)** is empty today (no receipt of today), it does not show receipts of other days.
15. [ ] **Biller station, Overall**: label **"Overall Settled Revenue"** (not "Overall's"), **KES 17,798** with **14 Settled Invoices (Overall)** (receipts that have a rendered service, counted like the revenue; before 37, which also counted receipts without any service), Draft Exposure **KES 1,100**, department badge **KES 18,998 Total** = 7,680 + 7,000 + 2,300 + 1,618 + 400 (all **five** rows are listed, before the fifth was hidden). Payment Modes: Cash **13,818**, M-Pesa **10,300**, Insurance **400**.
16. [ ] The amounts on **Recent Receipts (Amount Paid)** are what was **paid** on that receipt (the demo receipts have no payment, so KES 0 is right), not the receipt total.
17. [ ] **No invented till** on the biller screen: no *Counter #1* badge, no *Drawer Open*, no *Opening Float / Expected in Drawer*, no green *Audit Passed* / *Till Balanced*, no *Close Shift & Handover* button, no *Shift Active* badge (the hospital has no cash-drawer or shift data, so none of those could be real). The cash method is simply called **Cash**; the payment card is titled **Payment Modes**.
18. [ ] **Doctor station** (`opd.doctor@flowmd.dev`): no room number anywhere ("Chamber Suite 102", "Cabin 102", "Chamber 102", "Suite 102" are gone); the banner badge says **Doctor** (not "Consultant Physician") and shows your department only if your profile has one; no "Live Shift Active".
19. [ ] **Vitals card** ("Currently Inside Chamber", a patient in the chair): only vitals the nurse recorded are shown; a vital that was not recorded shows **—** (never 120/80, 76 bpm, 36.8 °C, 98 %); a half-recorded blood pressure shows e.g. **140/—**; the green **Verified** badge appears only when the nurse's intake is **complete**; without any intake the card says "No nurse intake recorded for this visit yet."; a missing chief complaint says **Not recorded** (never "cough").
20. [ ] **ED stations** (`ed.doctor@`, `ed.nurse@`): a patient without a triage priority shows **Priority not set** (dash in the pill) and is listed **first**, never P1 / P3; the ED-nurse banner shows the **facility level of your hospital** (the same text as on the admin banner) or nothing, and says "ED Nurse:" not "Charge Nurse"; no "Real-Time … Telemetry Active" line, no "Trauma Attending" / "Clinical Decision Unit" on the ED-doctor banner; the ED-nurse SLA card has **no** "Average Door-to-Doctor", no "Crash Cart & Defib Active" and no "Ambulance drop-offs routed…" lines (it keeps only "P1 Resuscitation Target: Immediate (0m)"); the acuity card shows "< 10m" and "< 60m", the P1 card "Immediate (0m)" (they come from the triage constants).
21. [ ] **Diagnostics** (`lab.tech@`, `radiologist@`): an order with no modality / MRN / ordered-by shows **—**; send-outs without a lab or status say **Not recorded**; a critical alert without a value says "Critical result"; with no critical result the banner reads **"No critical results in the orders loaded."**; the desk badge says "LIS Desk" (no "#1"); the KPI subtitle says "N Urgent" only (no "Digital X-Ray & US"); the urgent card says "Target: < 30 Mins TAT".
22. [ ] **Biller pre-authorizations** (`biller@flowmd.dev`, card "Insurance Pre-Authorizations & SHA Pipeline"): each row shows the real payer and member number from the data, e.g. **SHIF • No member number** for Grace Wanjiku (before: every row said "SHA Scheme • Member: Active"). Stop the backend and reload: the red "could not load" banner appears (the pre-auth request is part of it now).
23. [ ] **Front desk** (`receptionist@flowmd.dev`): no hospital name badge when the name is not loaded; the doctor roster shows **Chamber N** only for a doctor that has a room, otherwise **(—)**; no "Suite 10x"; no "Live Admissions Telemetry".
24. [ ] **Nurse / alerts / banners**: the OPD nurse SLA card has no "Optimal Flow" badge and says "< 5 mins / patient"; the executive Alerts card with no alert says **"No alerts"** (not "All systems nominal"); the admin and nurse banners have no "Live Telemetry" pill; **Live Queues** has no "Active Backlog" pill; the doctor-workload card has no "SSOT Telemetry" and a doctor without a specialty shows "—".
25. [ ] **No average wait without a sample**: the executive *Live Queues* footer shows **—** (not "0 min") when no visit qualifies for the average; a real wait shows minutes. (To see it: sign in as `j.njoroge@stjude-hospital.org`, the organisation without data.)
26. [ ] **Front desk, "Active Visits Registry"**: every visit carries its real status badge — a cancelled visit says **Cancelled**, a no-show **No Show**, a booked-but-not-arrived one **Scheduled**; only a *checked-in* visit says **Lobby Waiting**. A missing patient name / department / time shows **—** (never "Walk-in Patient", "General OPD" or "Today").
27. [ ] The range buttons describe **Today** as "Since midnight" (not "Live Shift"); the ED-doctor queue subtitle says a patient without a priority comes first.
28. [ ] **Week and Month are what their labels say** (run `node lib/expected-dashboard-numbers.mjs` first; its rows `week` and `month` use the same windows): *This Week* = the last **7** calendar days with today, *This Month* = the last **30** (before: 8 and 31 days). The executive **Patient Flow** chart for *This Week* shows each weekday once (Mon…Sun); for *This Month* four parts "Week 1…Week 4" counted from the first day of the 30; for *Overall* it shows the **last 12 months** with labels such as **Jan 26** and the line "Chart: last 12 months (older visits are in the totals)"; the donut and the cards still count all time. The station charts say "Overall (Last 12 months)" in their subtitle.
29. [ ] **A screen left open overnight moves on by itself** (biller and diagnostics): after midnight, within a minute, "Today" no longer lists the previous day's receipts / orders, without a reload. An order or receipt without a date never shows under Today / Week / Month.
30. [ ] **Waiting time**: patients still in intake (nurse taking vitals / vitals done) and tele patients count in the average, together with checked-in ones; each waits until the doctor's encounter is opened (or until now).

---

# Part B — Kenya HIE registry verification

The organisations here are jurisdiction **KE**, so the Verify controls are shown.

## B1. Facility master — the Verify control
1. [ ] As `admin@flowmd.ai` open **Facility master** (`/facilityMaster`) and start **Add facility**.
2. [ ] The dialog has a section **"Verify with HIE (Kenya)"** with an **Identifier type** dropdown, an **Identifier** field (placeholder like `FID-47-108521-3`) and a **Verify** button ○.
3. [ ] The identifier types offered are those the server accepts: facility id, FR code, registration number ○.

## B2. Verify with no credentials (the failure path)
1. [ ] Choose *registration number*, type `GK-011575`, press **Verify**.
2. [ ] Nothing is marked verified and an **error** is shown ○. (✔ In this environment the server answers **503**, *"Kenya HIE credentials could not be read. Ask an administrator to check the integration settings."*, because no DHA credentials exist locally. The message must **not** mention `INTEGRATION_ENCRYPTION_KEY` or any other setting name; the cause is only in the backend log, `grep "Could not read Kenya HIE credentials" /tmp/flowmd-scratch-backend-3199.log`.)
3. [ ] The form is still usable: fill the facility by hand and **save**. ✔ It is saved as not verified:
   ```sql
   select name, hie_verified, hie_verified_at from facilities order by created_at desc limit 1;     -- hie_verified = f
   ```

## B3. How a verified facility looks
A successful verification cannot be produced locally, so mark one by hand and look at it:
```sql
update facilities set hie_verified = true, hie_verified_at = now(),
  hie_verified_identifier = 'GK-011575', hie_verified_identifier_type = 'registration-number', registration_number = 'GK-011575'
where id = (select id from facilities where organization_id = '00000000-0000-0000-0000-000000000001' order by created_at limit 1);
```
1. [ ] Open that facility in **Facility master**: the **verified** state is shown (teal hint) with the registration number `GK-011575` ○.
2. [ ] A facility that is not verified shows no such hint ○.

## B4. Clinical staff — the professional Verify control
1. [ ] Open **Clinical staff** (`/clinicalStaff`) and press **Add clinical staff**.
2. [ ] The credentials part has the Kenya **professional** verify control and the licence fields (licence number, licence status) ○.
3. [ ] **Verify** with any national id ends in an error for the same reason as B2 ✔, and the member can still be saved by hand.
4. [ ] After saving ✔ `select license_number, license_status, hie_verified from practitioner_qualifications order by created_at desc limit 1;` shows the licence you typed and `hie_verified = f`.

## B5. A non-Kenyan organisation
Not testable here (all organisations are KE). The Verify control is hidden outside Kenya; covered by the `RegistryVerifySlot` component tests.

---

# Part C — SHA matrix and N:1 service mapping

## C1. The data behind it ✔ (SQL)
```sql
select count(*) as mappings, count(distinct service_code) as hospital_codes from hie_service_mappings;        -- 1635 | 1470
select name, active from insurers where name ilike '%Social Health%' order by name;                          -- "Social Health Insurance Fund" is NOT active
select service_code, hie_intervention_code, sub_benefit_code from hie_service_mappings where service_code = 'LAB-URINALYSIS' order by 2;
                                                                                                             -- PMF-12-002 | PMF-12-SC-01  and  SHA-12-002 | SHA-12-SC-01
```
1. [ ] The results are as written: the legacy SHIF insurer is deactivated, and one hospital lab code maps to **two** payer codes (SHA `SHA-12-002`, Public Officer scheme `PMF-12-002`).

## C2. A hospital code resolves to the right plan benefit ✔ (SQL)
```sql
select ip.name, pb.service_code, pb.active
from plan_benefits pb join insurer_plans ip on ip.id = pb.plan_id
where pb.service_code in (select hie_intervention_code from hie_service_mappings where service_code = 'LAB-URINALYSIS');
```
1. [ ] Exactly two rows: **Primary Health Care → `SHA-12-002`** and **Public Officer Medical Scheme Fund → `PMF-12-002`**, both active.

## C3. The catalog browser (`/catalogBrowser`)
1. [ ] Open **Catalog browser** → the **service catalog**, pick the plan **Primary Health Care**, search **urinalysis** ○.
2. [ ] `LAB-URINALYSIS` is shown as covered by that plan (the benefit from C2). With **Public Officer Medical Scheme Fund** it is covered through `PMF-12-002` ○.
3. [ ] With a plan the lab is not mapped to, the lab is not shown as covered ○.
4. [ ] Search and paging answer in about a second or less, and the list is the same after every reload ○.

## C4. Plans and insurers
1. [ ] **Accepted plans** (`/accepted-plans`) loads, and the deactivated **Social Health Insurance Fund** is not offered as an active plan ○.

---

# Part D — Staff invites, e-mail notifications, password reset, security headers

Use the 4 links printed by `./lib/create-staff-invites.sh` (they are built for the scratch backend).

## D1. Invite a staff member from the UI
1. [ ] As `admin@flowmd.ai` open **Clinical staff** (`/clinicalStaff`) → **Add clinical staff** → tab **Invite by email**. Enter `new.person@example.test`, a first name, role **nurse**, and send ○. (The same tab exists under **Personnel → Add personnel**.)
2. [ ] The dialog changes to **"Send setup link"** ○. Check ✔:
   ```sql
   select email, role, accepted_at is not null as accepted, expires_at > now() as valid from staff_invites where email = 'new.person@example.test';   -- nurse | f | t
   select template_id, status, recipient_email from notification_deliveries where template_id = 'staff_invite' order by created_at desc limit 1;
                                                                       -- staff_invite | skipped_not_configured | new.person@example.test
   ```
   `skipped_not_configured` is correct: the scratch backend has no mail server, so nothing is sent. The link inside the stored message is hidden (`token=[redacted]`) on purpose.

## D2. Accepting an invite — the links
Open each in a **private window** (so you are signed out).

| # | Link (from the helper) | Do | Expect |
|---|---|---|---|
| 1 | `…valid-nurse-invite-0123456789` | open it | ✔ the page shows hospital **Flow Health**, e-mail `nia.nurse@example.test`, role **nurse** |
| | | set a password (`Welcome-Nia-2026!`) and submit | ✔ "Password saved"; you can sign in as `nia.nurse@example.test`, you land on the **nurse** dashboard, role `nurse` |
| | | open the same link again | ✔ **"Setup link is invalid or expired"** (a link works once) |
| 2 | `…expired-invite-0123456789` | open it | ✔ **"Setup link is invalid or expired"** |
| 3 | a made-up token, `…/auth/staff-invite?token=this-token-does-not-exist-123456` | open it | ✔ the same message |
| 4 | `…st-jude-invite-0123456789` | first suspend the hospital: `update organizations set active = false where id = '00000000-0000-0000-0000-000000000002';` then open the link and set a password | ✔ refused with **"This hospital is suspended"**, no account is created (`select count(*) from users where email='new.stjude@example.test'` → 0). Restore with `update organizations set active = true where id = '00000000-0000-0000-0000-000000000002';` and the same link works |
| 5 | `…existing-member-invite-0123456789` (its e-mail already has an account) | set a password | ✔ refused: **"User already exists. Use another email."** |

## D3. Forgot / reset password
1. [ ] Open `/auth/forgot-password`, enter `nobody@example.test`, submit ✔ the message is **"If this email exists in our system, check your email for the reset link"**.
2. [ ] Do the same with `biller@flowmd.dev` ✔ **the same message** (the page does not reveal which e-mails exist).
3. [ ] ✔ A delivery is recorded and not sent:
   ```sql
   select template_id, status, recipient_email from notification_deliveries order by created_at desc limit 1;   -- auth_password_reset | skipped_not_configured | biller@flowmd.dev
   ```
4. [ ] Get the reset link (the e-mailed one is redacted, so take the token from the database):
   ```sql
   select 'http://localhost:8080/auth/reset-password?token=' || substr(identifier, length('reset-password:') + 1)
   from verifications where identifier like 'reset-password:%' order by created_at desc limit 1;
   ```
5. [ ] Open that link, choose a new password (`Reset-Biller-2026!`), submit ✔ success. Sign in as `biller@flowmd.dev` with the **new** password ✔ works; with the old one (`FlowMD2026!`) ✔ **refused**.
6. [ ] Open the same link again and submit ✔ refused (**"Invalid token"**). A reset page opened without a token says **"This reset link is missing a token."** ○.

## D4. Security headers ✔
```bash
curl -s -D - -o /dev/null http://localhost:3199/health | grep -iE "x-content-type|x-frame|referrer-policy|cross-origin|x-dns|x-download|x-permitted"
```
1. [ ] You see: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: cross-origin`, `X-DNS-Prefetch-Control: off`, `X-Download-Options: noopen`, `X-Permitted-Cross-Domain-Policies: none`.

---

# Part E — Fixes made while the PR was reviewed

## E1. Revenue, channels and the hourly chart
Done in A1 (steps 2–6). The revenue sparkline ends with today's revenue ✔ (4,300).

## E2. Appointment reminder and booking confirmation e-mails ○
1. [ ] As `receptionist@flowmd.dev` open **Appointments** (`/appointments`): the **3 Flow Health** test appointments are listed ✔ (you only see your own hospital's). Book a **new** appointment for a patient that has an e-mail.
2. [ ] Look at what was queued:
   ```sql
   select template_id, status, recipient_email, rendered_text from notification_deliveries
   where template_id = 'appointment_confirmed' order by created_at desc limit 1;
   ```
   Expect `skipped_not_configured`, and a text that names **the site** (or the hospital when the appointment has no site), the **provider** and the start in **Nairobi time** for a Kenyan hospital.
3. The reminder (24 h / 1 h) is run by the automatic suite (`run.sh`, group C), not by hand.

## E3. Payment method of a receipt ○
A receipt shows the **visit's** payment method: the one method used, **"mixed"** when several were used, nothing when nothing was paid.
1. [ ] **Billing** (`/billing`): the receipts `FXR-A … FXR-D` exist ✔; with no payments they show **no** method.
2. [ ] Add a payment and reload:
   ```sql
   insert into payments (organization_id, visit_id, patient_id, amount, payment_method)
   select organization_id, visit_id, patient_id, 50, 'cash' from receipts where receipt_number = 'FXR-A';
   ```
   → the receipts of that visit show **cash**.
3. [ ] Add a second method (`'mpesa'`, 25) and reload → they show **mixed** (not "mpesa", the latest one).
4. [ ] As `biller@flowmd.dev` the **Recent Receipts** card shows **Mixed** / **Waiver** badges instead of guessing a method.

## E4. Start-up configuration (no UI)
A wrong `FRONTEND_URL` / `BETTER_AUTH_URL` stops the backend at start: see `technical-test-guide.md` section F, or the automatic suite (group 5) ✔.

---

# Result sheet

| Step | Pass / Fail | What I saw (if different) |
|---|---|---|
| A1 revenue card (steps 2–5) | | |
| A1 patient flow chart (step 6) | | |
| A2 each station (list the ones you checked) | | |
| A3 access gate | | |
| B1–B2 Verify control + failure path | | |
| B3 verified look | | |
| B4 clinical staff verify | | |
| C1–C2 mapping data | | |
| C3 catalog browser | | |
| D1 invite from the UI | | |
| D2 the five invite cases | | |
| D3 forgot / reset password | | |
| D4 security headers | | |
| E2 appointment e-mail text | | |
| E3 payment method | | |

Save the filled sheet as `reports/tests/his-global-south/pr-136-<date>-report.md`.

---

# When you are done (do not skip)

```bash
cd AI-orchestrator/test-scripts/his-global-south
./lib/scratch-ui.sh stop
```
Stops the test UI and backend, starts the **normal dev frontend again** on port 8080 and deletes the scratch database.

### Known limits
* A **successful** HIE verification, real e-mail delivery and live payer eligibility cannot be tested locally; the failure and storage paths can.
* The clinical stations (doctor, nurses, ED, diagnostics) fill with the encounters and orders you create; the plan checks that they load and are role-correct, not their clinical numbers.
* "Today" and the hourly slots follow the **time zone your browser sends** (`tz`); a client that sends none gets the UTC day.
