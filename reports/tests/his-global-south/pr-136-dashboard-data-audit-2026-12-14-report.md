# PR #136 — Dashboard data audit (2026-12-14)

**What was checked:** every number the dashboard API returns, and the lists each role's station loads, compared with an independent SQL count on the same scratch database (the test data of `test-scripts`, Flow Health organisation).
**How:** `suites/pr-136/checks/audit-dashboard-data.mjs` (read-only: GET requests and SELECTs). Result: **41 checks match, 2 real differences, plus facts worth knowing.**
**Not covered:** how the screens look, and the arithmetic the stations do in the browser on top of these lists (e.g. the KPI cards of the doctor and nurse stations); a browser is needed for those.

## Result per source

| Source | What was compared | Result |
|---|---|---|
| Dashboard API (executive + KPI cards) | active patients, visits (all / today), visit queue per status, visit-type split, beds / staff / departments, lab and radiology counts (total / pending / urgent), receipts (not void / invoiced / draft), claim drafts, pre-auths by status, submission rate, payment methods, three 7-day sparklines, live queues, upcoming schedule, recent activity, hospital name | **all match** |
| Revenue | cash / insurance / total / invoiced / draft / today for four ranges | **match** (suite, group A) |
| Front desk | visits listed for the browser day, bed census | **match** |
| Nurse | visits per status in the nurse's own queue | **match** |
| ED doctor, ED nurse | only emergency visits, only their department | **match** |
| Biller | receipts list total, pre-authorisations | **match** |
| Diagnostics | lab and radiology order totals | **match** |

## Differences found (2)

### 1. "Today" is not the same day on the executive dashboard and on the stations — *open time-zone thread*
The executive dashboard counts visits created on the **database day (UTC)**: **48**. The stations (front desk, nurse, doctor, ED) send the **browser's time zone** and count that day: **36** (Asia/Kolkata). The same word "today" gives two numbers; the gap is largest for a browser far from UTC and for visits created near midnight.
This is the time-zone drift Hemant raised (thread "Timezone drift"); it is not fixed in this PR.

### 2. The doctor and ED stations ask for a visit type the API does not understand
`DoctorDashboardView`, `EdDoctorDashboardView` and `EdNurseDashboardView` (all **new in this PR**) call the visits list with `encounter_type=opd|emergency`. The API only reads `visit_type`, so the filter is silently ignored (`encounter_type` was already sent that way on `origin/preview`).
Measured as the doctor: **89 rows** with `encounter_type=opd`, **69** with `visit_type=opd` — 20 emergency / ipd / lab / radiology / pharmacy visits appear in the OPD doctor's lists. The ED stations are saved by the role's department scope (only the Emergency department queue), so there it makes no visible difference on this data.
Fix: send `visit_type` (or make the API accept `encounter_type`).

## Facts worth knowing (not differences)
* **"Clinical sessions" counts every encounter ever** (96), of which 45 are not yet signed or cancelled. The API field is named `active_encounters_count`, which suggests only open ones.
* **Lab and radiology "total" include cancelled orders** (5 cancelled inside 26 + 17).
* **`alert.pending_claims_count` counts submitted pre-authorisations**, not claims.
* **The average waiting time is unreliable when a visit has a check-in time that is far from its creation time** (Hemant's thread "waiting_time"). The first run showed **194,087 minutes (135 days)** — caused by the test data (a cloned visit with a check-in time from March), fixed in the fixture; the formula itself still has no guard (no `GREATEST(0, …)`, no cap).
* **Made-up values in the frontend** (shown when real data is missing or always):
  * Active Patients card: `change: '+100% census'` is **always** shown, whatever the data (`useDashboardStats.ts`).
  * Front desk "department distribution": falls back to **75% OPD / 20% emergency / 5% IPD** when the distribution is missing.
  * Nurse station: waiting time falls back to **14 min**; ED nurse station to **4 min**.
* **Role scoping is by department ID, not name:** a visit shows on the ED stations only if its `department_id` is the Emergency department. The Outpatient scope also shows visits with no department.

## Test data corrected during the audit
The dashboard fixture cloned one visit, so the 48 visits of today had an old check-in time and no department. Now `check_in_time = created_at`, emergency visits belong to the Emergency department and OPD visits to Outpatient (by id), so the average wait is sensible and the ED and doctor stations have visits to show. The fixture file and the running test database were both updated; the suite still passes (32 / 32).
