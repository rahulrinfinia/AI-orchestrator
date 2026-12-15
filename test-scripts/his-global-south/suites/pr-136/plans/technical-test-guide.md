# PR #136 — Technical test guide (commands, SQL, API)

**Project:** `projects/his-global-south` · **Branch:** `feat/dashboard-hie-registry-and-catalog` · **PR:** apeiro-care/his-global-south #136
**Covers:** everything changed while working through Hemant's review threads (dashboard, notifications, revenue, indexes, config, auth).
**How the guide was made:** every command and every expected value in sections 1–2 marked **✔ run** was executed on a scratch copy of the dev database while writing this guide. Items marked **○ not run end to end** follow the code and the unit tests but were not clicked through; section 4 lists them.

---

## Fastest way: run the automatic part with one command

```bash
cd test-scripts/his-global-south/suites/pr-136
PASSWORD='<demo password>' QUICK=1 ./run.sh     # ~3 minutes, skips the unit-test suites
PASSWORD='<demo password>'          ./run.sh     # ~8 minutes, runs everything
```
It builds a scratch database, loads the fixtures, starts a scratch backend, checks the dashboard (A0–A8, A10, A14, A15), the indexes (B2), the notifications (C1–C6), the no-revenue case (A7), migration 073 (B1) and the start-up configuration (F1–F4), prints PASS / FAIL for each, and always drops the scratch database at the end. On the day it was written: **QUICK run = 32 + 3 + 5 checks, all PASS**.

Not covered by the runner (do them by hand from section 2): the UI (A16, A17), the payments card with mixed-case methods (A9), diagnostic count (A11), the statement counts (A12), the index at scale (B3), the payment method of a receipt (D1), catalog vs preview (E1), staff invites (G).

---

## 0. Safety rules (read first)

1. **Never run a fixture file on the main `flowmd` database.** Every fixture in `fixtures/` has a guard that refuses to run unless the database name starts with `flowmd_verify_tmp_`. Do not remove the guard.
2. All data-changing tests run on a **scratch copy** of the dev database. `lib/scratch-db.sh create` makes one; `drop <name>` removes that one and `drop --all` removes every scratch copy.
3. The scratch backend runs with **e-mail and SMS switched off** (`SMTP_*` empty) and the notification tests replace the transport, so **nothing is ever sent**.
4. Do not load `fixtures/scale/scale-visits-encounters-orders.sql` before the dashboard tests A1–A4: it adds ~150 more visits dated *today* and the counts in this guide would no longer match. Use it only for section B3.

---

## 1. Set up (once)

### 1.1 What runs where
| Thing | Where |
|---|---|
| Dev stack | `cd projects/his-global-south && docker compose -f docker-compose.dev.yml up -d` |
| API (dev stack) | http://localhost:3001 |
| Frontend (dev stack) | http://localhost:8080 |
| Postgres (dev stack) | container `flowmd-postgres`, host port `5436`, user `flowmd`, db `flowmd` |
| Scratch backend (these tests) | http://127.0.0.1:3199 (started by `lib/scratch-backend.sh`) |

**Demo accounts** (seeded by `backend/src/db/seeds-drizzle/auth-users-seed.ts`):

| Account | Role | Organisation |
|---|---|---|
| `admin@flowmd.ai` | hospital admin | Flow Health (jurisdiction KE, database time zone `Asia/Dubai`) |
| `test@flowmd.dev` | "Dr. Test User" (role from the seed) | Flow Health |
| `debug@flowmd.ai` | reception | Flow Health |
| `platform@flowmd.ai` | platform admin | — |

Password: the dev demo password. The seed default is `DevDemo2026!` (overridden by `DEMO_SEED_PASSWORD`); on the machine this guide was written on, the dev database accepted `FlowMD2026!`. Try the first, then the second.

### 1.2 Create the scratch database and load the fixtures
Run from `AI-orchestrator/test-scripts/his-global-south`:

```bash
./lib/scratch-db.sh create                     # prints e.g. flowmd_verify_tmp_1797227321_8812 (also saved in /tmp/flowmd_scratch_db)
DB=$(cat /tmp/flowmd_scratch_db)
docker exec -i flowmd-postgres psql -U flowmd -d $DB -v ON_ERROR_STOP=1 -q < fixtures/dashboard/visits-and-receipts.sql
docker exec -i flowmd-postgres psql -U flowmd -d $DB -v ON_ERROR_STOP=1 -q < fixtures/appointments/appointments.sql
./lib/scratch-backend.sh start $DB 3199       # waits until /health answers
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3199/health    # 200
```
✔ run. A few "foreign key" errors while the copy is restored are normal.

What the fixtures add (Flow Health):
* **48 visits created today**, spread over all 24 hours, types `opd` / `emergency` / `ipd`, statuses including `intake_in_progress` and `intake_complete` (random, so use the SQL in the tests for the exact counts).
* **4 receipts / 9 lines** for the revenue rules:

| Receipt | Status | Created | Lines |
|---|---|---|---|
| A | invoiced | 3 days ago | patient consultation **1000** (rendered today) · insurance lab **2000** with copay 200 (rendered today) · waiver **500** (rendered today) · pending_auth radiology **400** (rendered today) · patient lab **700 still pending** |
| B | draft | today | patient procedure **300 rendered 10 days ago** · insurance consultation **800** rendered today |
| C | **void** | today | patient **9999** rendered today |
| D | finalized | today | patient **100** rendered today |

* **5 appointments** (3 for Flow Health, 2 for St. Jude) for the notification tests.

The dashboard capture helper is in `lib/`:
```bash
PASSWORD='<demo password>' node lib/dashboard-capture.mjs /tmp/dash.json     # add EMAIL=... to use another account
```

### 1.3 Automated checks first (5 minutes)
Run these before any manual test. At commit `2cd6abef` the expected results are:

| Command (in `projects/his-global-south`) | Expected |
|---|---|
| `cd backend && npx tsc -b` | no output |
| `cd backend && npm run lint` | no errors |
| `cd backend && npm test` | **232 files passed, 1 skipped · 1987 tests passed, 2 skipped** |
| `npx tsc -b` (frontend, repo root) | no output |
| `npx vitest run src/pages/dashboard` | **12 files · 85 tests passed** |

Note: one frontend test (`executiveDashboard.sections.test.tsx`) timed out once under load and passed on every rerun. If it fails alone, rerun it before worrying.

---

## 2. Test cases

Legend: **Do** = what to run/click · **Expect** = what you must see · *Source* = commit that made the change.

### A. Dashboard (`GET /api/platform/dashboard/stats?range=today|week|month|all`)

#### A1 — Triage count of the range ✔ run
*Source: `acfaa9dd`.* Before the fix, `visit_queue.triage` showed the checked-in count for today/week/month.
* **Do:** `dashboard-capture.mjs` (above), then
  ```bash
  node -e "const t=require('/tmp/dash.json');for(const r of ['today','all'])console.log(r,'triage',t[r].body.visit_queue.triage,'checked_in',t[r].body.visit_queue.checked_in)"
  docker exec flowmd-postgres psql -U flowmd -d $DB -At -F ' | ' -c "select count(*) filter (where status::text in ('intake_in_progress','intake_complete','triage')) as triage, count(*) filter (where status::text='checked_in') as checked_in from visits where organization_id='00000000-0000-0000-0000-000000000001' and created_at >= current_date and created_at < current_date+1"
  ```
* **Expect:** the `today` numbers equal the SQL row (triage and checked_in are **different** numbers). `all` counts all-time visits. `week` and `month` show the same triage as `today` on a fresh fixture (all fixture visits are from today).

#### A2 — Hourly trend, today: every visit lands in its own two-hour slot ✔ run
*Source: `d10db8ad`.* Before: all visits were piled into `8AM`.
* **Do:**
  ```bash
  node -e "const t=require('/tmp/dash.json').today.body.flow_overview.hourly_trend;console.log(t.map(x=>x.time+':'+(x.opd+x.ipd+x.emergency)).join(' '))"
  docker exec flowmd-postgres psql -U flowmd -d $DB -At -c "select string_agg(slot||':'||c, ' ' order by b) from (select floor(extract(hour from created_at)/2)::int b, (array['12AM','2AM','4AM','6AM','8AM','10AM','12PM','2PM','4PM','6PM','8PM','10PM'])[floor(extract(hour from created_at)/2)::int+1] slot, count(*) c from visits where organization_id='00000000-0000-0000-0000-000000000001' and created_at >= current_date and created_at < current_date+1 and visit_type in ('opd','outpatient','ipd','inpatient','emergency') group by 1,2) s"
  ```
* **Expect:** exactly **12 slots** (`12AM 2AM 4AM 6AM 8AM 10AM 12PM 2PM 4PM 6PM 8PM 10PM`); the two lines are **identical**; the sum is 48 (the fixture's visits); `8AM` is **not** carrying everything.

#### A3 — Night visits are visible ✔ run
* **Expect:** the slots `12AM`, `2AM`, `4AM`, `6AM`, `8PM`, `10PM` each show at least 1 (the fixture puts a visit in every hour). Before the fix there was no slot for them at all.

#### A4 — Other ranges keep their labelled slots ✔ run
* **Expect:** `week` → `Mon…Sun` (7 slots), `month` → `Week 1…Week 4` (4), `all` → `Jan…Dec` (12). Their numbers are unchanged by the fix (the visits in these slots are all the visits of the range).

#### A5 — Revenue is one definition, and it adds up ✔ run
*Source: `60d54cf6`.* Revenue = the **rendered** lines of **non-void** receipts: patient share (`patient_amount`, copays included) = *cash*, payer share (`claimed_amount`) = *insurance*; waived lines are not revenue.
* **Do:**
  ```bash
  docker exec -i flowmd-postgres psql -U flowmd -d $DB -At -F ' | ' < fixtures/dashboard/expected-revenue.sql        # independent calculation
  node -e "const t=require('/tmp/dash.json');for(const r of ['today','week','month','all']){const o=t[r].body.revenue_claims_overview,v=t[r].body.revenue;console.log(r,'|',o.cash_revenue_amount,'|',o.insurance_revenue_amount,'|',o.total_revenue_amount,'|',o.invoiced_revenue_amount,'|',o.awaiting_invoice_amount,'|',v.today_amount,'| dept sum',t[r].body.department_revenue.reduce((s,d)=>s+d.amount,0),'| metrics',t[r].body.metrics.total_revenue_amount)}"
  ```
* **Expect:** per range, the six numbers match the SQL (`cash | insurance | total | invoiced | draft | today`), `dept sum` equals `total`, and `metrics.total_revenue_amount` equals `total`. On the original dev data plus the fixtures:

| range | cash | insurance | total | invoiced | draft |
|---|---|---|---|---|---|
| today | 1700 | 2600 | 4300 | 3400 | 800 |
| week | 1700 | 2600 | 4300 | 3400 | 800 |
| month | 2000 | 2600 | 4600 | 3400 | 1100 |
| all | 15238 | 3760 | 18998 | 17798 | 1100 |

  (`all` also contains the dev database's own old rendered lines, so on your machine it may differ; the SQL is the authority.)

#### A6 — Each revenue rule, one by one ✔ run
Using today's figures (cash 1700, insurance 2600):
| Rule | How to see it | Expect |
|---|---|---|
| Pending lines don't count | receipt A has a patient lab line of 700, pending | not in cash (cash would be 2400 otherwise) |
| Void receipts don't count | receipt C, 9999 | not anywhere |
| Waived lines are written off | receipt A, waiver 500 | not in cash or insurance |
| Co-pay is the patient's | insurance lab 2000, copay 200 | 200 in cash, 1800 in insurance |
| `pending_auth` is the patient's | receipt A, radiology 400 | in cash |
| Date = day the line was **rendered** | receipt A (3 days old) rendered today; receipt B's procedure 300 rendered 10 days ago | A counts in *today*; B's 300 is **not** in today/week but **is** in *month* (month cash 2000) |
| Invoiced / draft amounts | receipt A invoiced, B draft, D finalized | invoiced 3400 (A), draft 800 (B), D in neither |

#### A7 — No revenue shows 0% / 0%, not a full insurance bar ✔ run
* **Do (scratch DB only):** `docker exec flowmd-postgres psql -U flowmd -d $DB -c "update receipts set status='void' where organization_id='00000000-0000-0000-0000-000000000001'"`, rerun the capture.
* **Expect:** every range: total 0, cash 0, insurance 0, **cash_percentage 0 and insurance_percentage 0** (before the fix: 100% insurance). Recreate the scratch DB afterwards (this test destroys the revenue fixtures).

#### A8 — Revenue sparkline ✔ run
* **Expect:** `kpi_trends.revenue.sparkline` is 7 numbers, the **last one equals today's revenue** (4300 on the fixture); earlier days follow the same rendered-line rule (receipt B's 300, rendered 10 days ago, sits in the previous week and is the reason the percentage is large).

#### A9 — Payments card (money *collected*) is unchanged ○ not run end to end
*Source: `6520fd65`.* The "payment methods" card comes from `payments`, not from receipts.
* **Do (scratch):**
  ```sql
  insert into payments (organization_id, visit_id, patient_id, amount, payment_method)
  select organization_id, visit_id, patient_id, 10, 'Cash' from receipts where receipt_number='FXR-A';
  insert into payments (organization_id, visit_id, patient_id, amount, payment_method)
  select organization_id, visit_id, patient_id, 20, 'cash' from receipts where receipt_number='FXR-A';
  ```
  rerun the capture and look at `payment_methods`.
* **Expect:** one `cash` row (not two) whose amount includes both payments; methods shown in lower case; a `bank_transfer` payment (if you add one) is labelled "Bank Transfer / EFT".

#### A10 — Visits figures: queue, type split, today's count ✔ run
*Source: `a27f5fd2`.*
* **Do:**
  ```bash
  node -e "const b=require('/tmp/dash.json').today.body;console.log('visits_today_count',b.metrics.visits_today_count,'| queue total',b.visit_queue.total,'| distribution',JSON.stringify(b.flow_overview.distribution))"
  docker exec flowmd-postgres psql -U flowmd -d $DB -At -F ' | ' -c "select count(*) as today, count(*) filter (where visit_type in ('opd','outpatient')) as opd, count(*) filter (where visit_type in ('ipd','inpatient')) as ipd, count(*) filter (where visit_type='emergency') as emergency from visits where organization_id='00000000-0000-0000-0000-000000000001' and created_at >= current_date and created_at < current_date+1"
  ```
* **Expect:** `visits_today_count` = SQL `today` = `visit_queue.total`; `distribution.opd/ipd/emergency` equal the SQL counts (a legacy `inpatient` / `outpatient` visit type is counted with `ipd` / `opd`).

#### A11 — Diagnostic orders count ○ not run end to end
*Source: `1e1fa4c3`.* `investigations.diagnostic_orders_count` is now the sum of the type/status/priority groups.
* **Expect (range `all`):** equals `select count(*) from diagnostic_orders where organization_id='…0001'`.

#### A12 — Each request reads `payments` and `diagnostic_orders` once ✔ run
*Source: `6520fd65`, `1e1fa4c3`.*
* **Do (scratch):** `docker exec flowmd-postgres psql -U flowmd -d postgres -c "ALTER DATABASE $DB SET log_statement='all'"`, restart the scratch backend, note `L0=$(docker logs flowmd-postgres 2>&1 | wc -l)`, do **one** `range=week` request (dashboard-capture does four, so use curl with a cookie, or count and divide by 4), then
  `docker logs flowmd-postgres 2>&1 | tail -n +$((L0+1)) | grep -c 'from "payments"'`
* **Expect (per request):** `from "payments"` = **1**, `from "diagnostic_orders"` = **1**, and no statement `group by "receipt_items"."payer_type"` (the unused query is gone).

#### A13 — Date range is anchored at today ✔ run
*Source: `25ff5faf`.* Before, the range was anchored at the latest visit in the database.
* **Do:** on a scratch DB **without** the dashboard fixtures (the dev data is from March–June 2026), capture the dashboard.
* **Expect:** `today`: 0 visits, 0 triage, empty trend (all slots 0) — not "the latest day that had visits".

#### A14 — Clinician workload works for week and month ✔ run
*Source: `22a2168b`.*
* **Expect:** `range=week` and `range=month` return **200** and contain `doctor_workload` (before: the query failed for those ranges).

#### A15 — Who sees what ✔ run
| Account | Sections absent |
|---|---|
| `admin@flowmd.ai` | none |
| `test@flowmd.dev` | none |
| `debug@flowmd.ai` (reception) | `recent_activity`, `alerts_list` |

The demo **role accounts** make the gate testable. Sign in as each and capture the dashboard (`EMAIL=<account> PASSWORD=… node lib/dashboard-capture.mjs`); sections present out of the nine above (✔ run):

| Account | Sections | Absent |
|---|---|---|
| `admin@flowmd.ai`, `test@flowmd.dev` | 9/9 | — |
| `biller@flowmd.dev` | 5/9 | `recent_activity`, `alerts_list`, `upcoming_schedule`, `doctor_workload` |
| `receptionist@flowmd.dev`, `debug@flowmd.ai` | 7/9 | `recent_activity`, `alerts_list` |
| `opd.doctor@`, `opd.nurse@`, `ed.doctor@`, `ed.nurse@` (`@flowmd.dev`) | 1/9 | everything except `upcoming_schedule` (no revenue, payments, departments, claims radar) |
| `lab.tech@`, `pathologist@`, `radiologist@`, `radiographer@` (`@flowmd.dev`) | 0/9 | all nine |

Also covered by `dashboard.access.test.ts` and `dashboard.pipeline.access.test.ts` (20+ cases).

#### A16 — UI: labels and the hero banner (dev stack, http://localhost:8080) ○ not run end to end
*Source: `2cd6abef`, `28084edc`, `895b7d95`, `c4ee1b6f`.*
* **Do:** sign in as `admin@flowmd.ai`, open `/dashboard`.
* **Expect:**
  * the revenue card says **"Total Revenue"** with the badge **"Billed"** (not "Total Inflow" / "Collected");
  * the banner shows the organisation's name from the database (`Flow Health`) and no tier text when the facility has no tier; no invented status badges;
  * on the *Today* tab the patient-flow chart shows **12 two-hour points**; create a patient visit now and check the dot appears in the slot of the **current** two-hour window (the slot is by database time, so check `select now()` in the database if it looks an hour off — see section 4).

#### A17 — Upcoming schedule shows real times ○ not run end to end
*Source: `1cd83ee4`, `d6f1df81`.* Each item's time is the appointment's own time; there is no invented "09:00 AM". If the appointments query fails, the dashboard returns an error instead of an empty schedule (covered by `dashboard.service.test.ts`).

---

### B. Indexes and migrations

#### B1 — Migration 073 applies once and is safe to repeat ✔ run
*Source: `663307c8`.* The dev database on the machine this guide was written on already had migrations 070–073 applied (they were applied together by `db:migrate`), so on the scratch copy 073 is "already applied". Undo it there first:
```bash
PGPW=$(docker exec flowmd-postgres printenv POSTGRES_PASSWORD)
docker exec flowmd-postgres psql -U flowmd -d $DB -c "drop index idx_visits_org_created; drop index idx_encounters_org_created; drop index idx_diagnostic_orders_org_created; delete from _migrations where filename='073_dashboard_range_indexes.sql'"
cd ../../projects/his-global-south/backend
for i in 1 2; do env FRONTEND_URL=http://localhost:8080 BETTER_AUTH_URL=http://127.0.0.1:3199 BETTER_AUTH_SECRET=x REDIS_URL= DATABASE_URL="postgresql://flowmd:${PGPW}@127.0.0.1:5436/${DB}" node ./node_modules/tsx/dist/cli.mjs src/db/migrate.ts 2>&1 | grep -E "073|All migrations|failed"; done
```
* **Expect:** run 1 prints `apply 073_dashboard_range_indexes.sql`, run 2 prints `skip  073_dashboard_range_indexes.sql`; both end with `All migrations applied`.

#### B2 — The seven indexes exist and are described ✔ run
```sql
select indexname, obj_description(('public.'||indexname)::regclass,'pg_class') from pg_indexes
where indexname in ('idx_visits_org_created','idx_encounters_org_created','idx_diagnostic_orders_org_created',
 'idx_visits_attending_provider_created','idx_encounters_attending_provider_created','idx_encounters_provider_created','idx_appointments_provider_start');
```
* **Expect:** 7 rows, each with a non-empty comment.

#### B3 — The planner uses the new index at scale ✔ run
* **Do (scratch):** `docker exec -i flowmd-postgres psql -U flowmd -d $DB -v ON_ERROR_STOP=1 -q < fixtures/scale/scale-visits-encounters-orders.sql` (about a minute; ~300k visits), then
  ```sql
  explain select to_char(created_at,'HH24'),count(*) from visits where organization_id='00000000-0000-0000-0000-000000000001' and created_at >= current_date and created_at < current_date+1 group by 1;
  explain select count(*) from visits where organization_id='00000000-0000-0000-0000-000000000001' and created_at::date = current_date;
  ```
* **Expect:** the first plan: **Index Only Scan using idx_visits_org_created**; the second (the old `::date` form) does a parallel sequential scan. On the small dev database both plans are sequential scans — that is correct for a tiny table, so do not run this check without the scale fixture.

---

### C. Appointment notifications (reminder + booking confirmation)
These run the **real** code on the scratch database with a recording transport (`suites/pr-136/checks/run-notification-capture.sh`), so you see exactly what would be sent. Needs the appointment fixtures from 1.2.

```bash
./suites/pr-136/checks/run-notification-capture.sh $DB /tmp/notif.json
node -e "const r=require('/tmp/notif.json');for(const m of r.messages)console.log(m.template.padEnd(22),(m.org.endsWith('1')?'Flow Health':'St. Jude    '),'|',m.payload.scheduledStartLabel,'|',m.payload.facilityName,'|',m.payload.facilityContextLabel,m.payload.providerName?'| provider '+m.payload.providerName:'')"
```

#### C1 — What the tick does ✔ run
* **Expect:** `tick {"examined":5,"published":4,"skippedDuplicate":0,"skippedNoContact":1} | messages 8` — 4 reminders + 4 confirmations. The 5th appointment's patient has no e-mail and no phone: no reminder, no confirmation.

#### C2 — Letterhead: site name, or the organisation when there is no site ✔ run
*Source: `ddf899e6`.*
* **Expect:** appointments **with** a site → the site name (e.g. "Flow Health Medical Centre", "St. Jude Main Campus") and label **Location**; appointments **without** a site → the **organisation** name ("Flow Health", "St. Jude Metropolitan Hospital") and label **Facility**.

#### C3 — The confirmation names the provider ✔ run
* **Expect:** confirmations for the appointments that have a provider carry `provider …` (in the run above "Billing" and "Lucy Wanjiru"); reminders do not carry a provider.

#### C4 — Start time is in the time zone of the organisation's jurisdiction ✔ run
*Source: `fad55479`.* Before: always Nairobi.
* **Do:** compare the labels with
  `docker exec flowmd-postgres psql -U flowmd -d $DB -At -F ' | ' -c "select o.name, to_char(a.scheduled_start at time zone 'Africa/Nairobi','HH24:MI') from appointments a join organizations o on o.id=a.organization_id order by a.scheduled_start"`
* **Expect:** both organisations are jurisdiction **KE**, so both show **Nairobi** time in the 24-hour style `…at 09:48` — **including Flow Health, whose database time zone column says Dubai** (the label follows the jurisdiction profile, not that column).

#### C5 — Another jurisdiction gets its own time ✔ run
* **Do:** `docker exec flowmd-postgres psql -U flowmd -d $DB -c "update organizations set jurisdiction_code='AE' where id='00000000-0000-0000-0000-000000000001'"`, rerun the capture, then set it back to `KE`.
* **Expect:** Flow Health's labels are **one hour later** (Dubai) and in the locale's **12-hour style** (`…at 10:48 AM` where KE showed `09:48`); St. Jude's messages are unchanged.

#### C6 — No per-appointment `organizations` lookups ✔ run
*Source: `bbe50334`.*
* **Do:** `ALTER DATABASE $DB SET log_statement='all'` (once), note `L0=$(docker logs flowmd-postgres 2>&1 | wc -l)`, run the capture, then
  `docker logs flowmd-postgres 2>&1 | sed -n "$((L0+1)),\$p" | grep -c 'from "organizations"'`
* **Expect:** **0** (it was 4 before the change: one per appointment without a site). The appointments themselves are read with 1 query per reminder offset (2) + 1 per confirmation (5) = 7.

#### C7 — Nothing is sent ✔ run
* **Expect:** SMTP is empty and the transport is a recorder, so no mail leaves the machine; the only trace is the rows in `notification_deliveries` of the scratch database.
* **Optional, not run:** to see duplicates skipped, comment out the `DELETE FROM notification_deliveries` line in `notification-capture.mts` and run the capture twice; the second tick should report `skippedDuplicate` for the reminders (idempotency key).

---

### D. Receipts list: the visit's payment method (earlier work)
*Source: `93c60b62`, `dda9c6d1`, `a506a7d7`, `4c60feaf`.* A receipt's payment method is now the **visit's** method: the one method used, `mixed` when several were used, none when nothing was paid — never "the latest payment".
#### D1 — ○ not run end to end in this guide (verified when it was built)
* **Do (scratch):** the receipts of the fixture visit all share one visit. Insert payments and read `GET /api/billing/receipts-list` (the UI: `/billing`):
  ```sql
  -- none: payment_method is null
  insert into payments (organization_id, visit_id, patient_id, amount, payment_method)
    select organization_id, visit_id, patient_id, 50, 'cash' from receipts where receipt_number='FXR-A';   -- one method -> 'cash'
  insert into payments (organization_id, visit_id, patient_id, amount, payment_method)
    select organization_id, visit_id, patient_id, 25, 'mpesa' from receipts where receipt_number='FXR-A';  -- two methods -> 'mixed'
  ```
* **Expect:** none → `null`; cash only → `cash`; cash + mpesa → `mixed`. The biller dashboard's shift-reconciliation card shows **Mixed** and **Waiver** badges instead of guessing a method.

---

### E. HIE service mapping / catalog (earlier work)
*Source: `4395e5fa`, `9029c0dd`, `ca365e15`, `dd76b4df`.* Plan benefits are matched by id through the hospital-code mapping; results must not change, only get faster.
#### E1 — Same results as `origin/preview`, and fast ○ not run end to end
* **Do:** open `/catalogBrowser` on the dev stack with the browser dev tools → Network; copy the request to `/api/platform/service-catalog/browse?...` and time it (`time curl -b cookie '<same url>'`). To compare with the base branch, run a worktree of `origin/preview` against the same scratch DB:
  ```bash
  cd projects/his-global-south && git worktree add /tmp/preview-wt origin/preview && ln -s $PWD/backend/node_modules /tmp/preview-wt/backend/node_modules
  (cd AI-orchestrator/test-scripts/his-global-south && BACKEND_DIR=/tmp/preview-wt/backend ./lib/scratch-backend.sh start $DB 3198)
  ```
  and fetch the same URL from `:3198` (preview) and `:3199` (this branch).
* **Expect:** identical JSON (`diff`), and a response time well under a second on the dev data (it was ~3.9 s → ~0.35 s). Remove the worktree afterwards: `git worktree remove --force /tmp/preview-wt`.

---

### F. Start-up configuration check (earlier work)
*Source: `cb3fccf8`, `bcb4f60d`, `f2359a1b`.* A mistyped `FRONTEND_URL` or `BETTER_AUTH_URL` now stops the server at start-up.
#### F1–F5 ✔ run
```bash
NO_WAIT=1 FRONTEND_URL=nope ./lib/scratch-backend.sh start $DB 3197; sleep 14
ps -p $(cat /tmp/flowmd-scratch-backend-3197.pid) || echo EXITED
grep "must be an absolute" /tmp/flowmd-scratch-backend-3197.log | head -1
./lib/scratch-backend.sh stop 3197             # between runs
```
| # | Setting | Expect |
|---|---|---|
| F1 | `FRONTEND_URL=nope` | **exits**; log: `FRONTEND_URL must be an absolute http(s) URL such as https://app.example.com, got "nope"` |
| F2 | `FRONTEND_URL=ftp://example.com` | **exits**, same message |
| F3 | `FRONTEND_URL="   "` (blank) | **starts** (blank = unset, the default is used) |
| F4 | `FRONTEND_URL=http://localhost:8080/review` | **starts** (a sub-path is allowed) |
| F5 | `BETTER_AUTH_URL=not-a-url` | **exits**, same message with `BETTER_AUTH_URL` |

Not run end to end: with `NODE_ENV=production` and the variable unset, a warning `FRONTEND_URL is not set in production; falling back to the development default` is printed (unit tests: `npx vitest run src/config`).

---

### G. Staff invitations (earlier work) — ○ not run end to end
*Source: `111c4339`, `72d987fa`, `3f8ed22c`, `0db636be`.* Needs the invite link, which is e-mailed; without SMTP take it from the notification log of the dev stack (`docker logs flowmd-api | grep -i invite`) — if it is not there, rely on `npx vitest run src/modules/platform/org` (staffInvite and completeStaffSetup tests).
* **G1** Invite a staff member from `/org-setup`, open the link `/auth/staff-invite?token=…`, set a password → account created, role assigned.
* **G2** Open a link with a made-up token → **"Setup link is invalid or expired"** (404), also if the hospital is suspended (the token is checked first).
* **G3** Suspend the hospital (`update organizations set active=false` on a scratch DB) and open a valid link → refused with the "hospital suspended" message (403), and no account is created.
* **G4** Invite an **existing** member of the hospital with no department/specialty → after accepting, the member's profile department and specialty are **cleared** (not left as before).

---

### H. Notification delivery claim (earlier work)
*Source: `ff8a1693`, `74209754`, `2a277199`, `dc54961e`.* All channels of one notification are claimed with a **single** INSERT, and a failed claim logs only `dbCode`, `dbConstraint`, `dbMessage` — never the recipient or the payload.
* **Manual check is not possible in the local set-up** (SMS is off, so no message has two channels): `INSERT statements into notification_deliveries during the run` equals the number of messages (8), one each. The batching and the log redaction are covered by `npx vitest run src/modules/notifications` (`deliveries.service` and `publishNotification.claimFailure` tests).

---

## 3. Result sheet

| ID | Pass / Fail | Notes |
|---|---|---|
| 1.3 automated checks | | |
| A1 triage | | |
| A2 hourly slots | | |
| A3 night visits | | |
| A4 other ranges | | |
| A5 revenue adds up | | |
| A6 revenue rules | | |
| A7 zero revenue | | |
| A8 sparkline | | |
| A9 payments card | | |
| A10 visits figures | | |
| A11 diagnostic count | | |
| A12 one read per table | | |
| A13 anchored at today | | |
| A14 workload week/month | | |
| A15 access | | |
| A16 UI labels / banner | | |
| A17 schedule times | | |
| B1 migration | | |
| B2 indexes | | |
| B3 index used at scale | | |
| C1–C7 notifications | | |
| D1 payment method | | |
| E1 catalog vs preview | | |
| F1–F5 config | | |
| G1–G4 staff invites | | |
| H1 delivery claim | | |

## 4. Cleanup and known limits

```bash
cd test-scripts/his-global-south
./lib/scratch-backend.sh stop 3199        # the scratch backend of this guide
./lib/scratch-db.sh drop --all            # prints "left: 0"
docker start flowmd-frontend              # only if you stopped it for a UI test (lib/scratch-ui.sh stop does this for you)
```

**Known limits (not bugs in these tests):**
* The headline revenue is **lower than before** on purpose: lines that have not been delivered no longer count (dev data: 74,698 → about 14,398 all time).
* The revenue card tile is now called "Awaiting Invoice": the rendered amount on draft receipts (it was "Claims Pending", which it is not).
* "Today", the hourly slots and the sparkline days follow the `tz` the client sends (the browser's zone, like the stations); without `tz` they follow UTC. A hospital-wide zone (jurisdiction profile) is not used yet.
* The finance gate (A15) and the staff-invite flows (G) need a custom role / outgoing mail; they are covered by automated tests only.
* The AE label uses a 12-hour clock because it follows the locale of the profile, not the profile's `time_format`.

**Open threads on the PR** (not part of this guide): Rule 1.4 dashboard reads, the `payments` correlated subquery in `receipts.service.ts`, and the cache of the dashboard response.
