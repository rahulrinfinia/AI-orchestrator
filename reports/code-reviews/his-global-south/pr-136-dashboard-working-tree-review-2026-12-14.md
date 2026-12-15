# Code review — PR #136 dashboard work (uncommitted working tree), 2026-12-14

**Scope:** the uncommitted changes of `projects/his-global-south` made on `feat/dashboard-hie-registry-and-catalog` after commit `f3a04c5a` (dashboard `tz`, revenue / receipt counts, waiting time, role stations "no invented data", biller / front-desk / diagnostics / doctor / ED fixes, HIE error handling, tests).
**Method:** the `code-review` skill (high effort) produced 11 candidate findings; each one was then checked against the code, the live API or the database before being kept. A rule pass (arrow functions, constants SSOT, types location, tests, API boundary, no git writes, CI-matching checks) was added.
**Read-only:** nothing was changed by this review.

## Rules pass

| Rule (source) | Result |
|---|---|
| New functions are arrow functions (`AGENTS.md`, `function-style-2026-09-03.md`) | **Respected**: no new `function` declaration in the changed source. |
| Constants in one place, no raw literals for closed sets (`his-implement-before-code.mdc`) | **Mostly respected**; two gaps: finding R6 (visit-type literals). |
| Types not exported from components; API data camelCase | **Respected** (`types/preAuth.ts`, `types/dashboard.ts`; no snake_case reads). |
| Tests describe the code; old assertions rewritten, not the code bent (`testing.mdc`) | **Respected**; every new behaviour has a test that fails on the old code (mutation-checked per phase). |
| No git write without approval (`no-git-without-explicit-approval.mdc`) | **Respected** (nothing committed; one accidental staging was reverted). |
| CI-matching checks (`his-match-ci-before-done.mdc`) | **Green**: `npm run lint` 0 errors, `npx tsc -b --force` clean, backend `tsc` + lint clean. |
| Component size guide (about 400 lines) | `DiagnosticsDashboardView.tsx` 727 and `DoctorWeeklyCalendarCard.tsx` 706 lines are over it; both were already that size, not caused by this work. |

## Findings that are real and come from this work (fix)

| # | Sev. | File | Finding | Suggested fix |
|---|---|---|---|---|
| R1 | Medium | `BillerDashboardView.tsx:88`, `DiagnosticsDashboardView.tsx:240` | "Today" anchor frozen at mount (`useMemo(() => new Date(), [])`). The screen left open overnight keeps filtering receipts / orders against yesterday. Before this work the anchor was recomputed whenever the polled lists changed, so this is a **regression**. | Key the memo on today's date string (`const todayKey = new Date().toDateString()`; `useMemo(..., [todayKey])`) so it moves at midnight on the next poll. |
| R2 | Medium | `queryContext.ts:52` (`resolveDashboardTimeZone`) | The allow-list admits offset forms (`+0530`, `+05`, `-0800`): Node's `Intl` accepts them, **PostgreSQL rejects them** (`time zone "+0530" not recognized`, verified). The request then needs the UTC retry of R3. Browsers send IANA names, so only unusual or crafted clients hit it. | Reject names that start with `+` / `-` (offsets are not IANA names). |
| R3 | Low-Med | `dashboard.service.ts:32` | When the database does not know a zone, the whole stats fan-out runs, fails, and is run again in UTC **on every request** (also on each 20 s poll). | Remember zones the database rejected (small in-memory `Set`) and go straight to UTC for them. |
| R4 | Low | 12 places | Imports / locals left unused by this work: `BillerDashboardView` (`useState`, `useToast`), `BillerHeroBanner` (`Wallet`), `BillerPaymentModesTallyCard` (`Badge`), `DoctorChamberHubCard` (`Clock`), `DoctorDiagnosticOrdersRadarCard` (`Badge`), `DoctorHeroBanner` (`Building2`, `Activity`), `EdDoctorHeroBanner` / `EdNurseHeroBanner` (`Clock`), `FrontDeskHeroBanner` (`Activity`), `RevenueClaimsOverviewCard` (`invoicedRev`). ESLint does not flag unused imports here, so CI stays green. | Delete them (no behaviour change). |
| R5 | Low | `DiagnosticsDashboardView.tsx:175,212` | `orderTime: lo.orderTime \|\| new Date().toISOString()`: an order with no time is stamped "now" and so counts as today in every range. The "no invented data" pass missed this one. | Keep the time absent (`string \| null`), show "—", and let `isDateInRange` leave it out of date ranges (it already returns false for no date). |
| R6 | Low | `dashboard.constants.ts:145`, `statsPipeline.ts:~163` | (a) `DASHBOARD_CONSULTATION_VISIT_TYPES` repeats raw literals although `VISIT_TYPE` has `OPD`, `DAYCARE`, `MATERNITY`. (b) The flow-trend SQL uses raw `'emergency'`, `'ipd'`, `'inpatient'` instead of `VISIT_TYPE.EMERGENCY` / `DASHBOARD_INPATIENT_VISIT_TYPES`, and compares case-sensitively while `summarizeVisits` lower-cases, so a legacy upper-case row is OPD in the trend and inpatient in the cards. (c) `tele` visits are not in the wait sample: `VISIT_TYPE` (platform constants) has no `TELE`; the front-desk enum does. | Use the constants and `lower(visit_type)` in the trend SQL. Including `tele` is a product decision (see decisions). |
| R7 | Medium | `queryContext.ts` slots + `PatientFlowOverviewCard` | The new **Overall** button on the executive page makes the `all` flow chart reachable: it groups by month **name** only, so every January of different years lands in one "Jan" bucket. (The week window being 8 calendar days grouped by weekday name, and the month window grouped by day-of-month as "Week 1–4", are older behaviour that this work preserved, but they have the same flaw.) | For `all`: label by year-month (e.g. `Jan 26`) over the last 12 months; for `week`: 7 days (`dayStart(-6)` … `dayStart(1)`); for `month`: buckets by offset into the window. Changes chart numbers, so it needs a decision. |

## Accepted trade-offs (decided earlier, no change recommended)

| # | Item | Why it stays |
|---|---|---|
| A1 | Receipt counts (`total / invoiced / draft`) now count only receipts that have a rendered line, so a draft receipt whose lines are all still pending is not in `draft_count`, and the number is lower than the billing list. | Chosen by the user so the counts describe the same services as the revenue next to them. Measured on 306k visits: the `all` range 715 ms against 734 ms before. |
| A2 | Waiting time = check-in until the first `encounters.created_at` of the visit (or until now for a patient still `checked_in`); visits that never got an encounter are left out; the SQL addresses the outer row with `sql.raw('visits.id')`. | It is the agreed definition. Risks to confirm with the clinical owner: if an encounter is created at check-in or at nurse intake, the wait looks shorter than it is; `sql.raw` breaks only if the query gets an alias. |

## Not caused by this work (noted)

| # | Item |
|---|---|
| P1 | The claims KPI headline follows the selected range, while its trend badge and sparkline are always "last 7 days vs the 7 before" (the badge says "vs last week", so it is labelled). |
| P2 | `week` / `month` use an **inclusive** upper bound (`<= tomorrow 00:00`) and `today` an exclusive one (`<`), the same as the code before this work; a row stamped exactly at tomorrow's midnight is in the week total but not in today. |
| P3 | Two frontend tests (`PatientCheckInDialog.coverage`) fail on the untouched code too. |

## Decisions the review cannot take

1. **R7:** how the flow chart should bucket `week`, `month`, `all` (it changes the numbers shown).
2. **R6c:** do `tele` visits wait for a consultation like OPD (include them in the average wait)?
3. **A2:** at which moment is the doctor's encounter created in the real workflow (check-in, intake, or consult start)?
4. **P2:** unify the upper bound to exclusive everywhere (a one-line change in `queryContext.ts`, plus the matching SQL in the test scripts).

---

## Follow-up: findings fixed (2026-12-14)

| # | Fixed how |
|---|---|
| R1 | The "today" of the biller and diagnostics filters is the local midnight from a new hook `useStartOfToday` (`hooks/useStartOfToday.ts`, re-checked once a minute) and a pure `isInDashboardRange` (`dashboardRange.ts`) with the windows of the API. The first idea (read `new Date()` inside the callback) was **not enough**: React Query hands back the same list object when the poll returns identical data, so nothing was filtered again; the hook changes state, so the memos recompute. Test `dayRollover.test.tsx` fails without the hook's interval. |
| R2 | A zone name starting with `+` / `-` is refused (UTC). |
| R3 | The service remembers zones the database refused (`rejectedTimeZones`) and goes straight to UTC for them. |
| R4 | Unused imports of this work removed (12 places). |
| R5 | `orderTime` is `string \| null`; no order is stamped "now". |
| R6 | `DASHBOARD_CONSULTATION_VISIT_TYPES` and the trend SQL use constants (`VISIT_TYPE`, `DASHBOARD_INPATIENT_VISIT_TYPES`), `lower(visit_type)` in the trend, `tele` included. |
| R7 | `week` = last 7 calendar days (each weekday once), `month` = last 30 days cut into four parts by distance from the window start, `all` chart = last 12 months labelled "Jan 26" (cards keep all time); the Overall chart says so. |
| Wait | Patients in `intake_in_progress` / `intake_complete` with no encounter yet count as still waiting (until now); `tele` visits are in the sample. |
| P2 | Every window closes at tomorrow's midnight, exclusive (week / month were inclusive). |

Because the same range condition feeds the cards and the chart, **all week / month figures** (visits, encounters, orders, revenue, payments, claims, pre-auths, doctor workload) now cover 7 / 30 calendar days instead of 8 / 31; this matches "Past 7 Days" / "Past 30 Days" on the buttons. Checked by the deep suite (404 checks incl. chart slots against SQL; mutation-proven) and a real Chrome run.
