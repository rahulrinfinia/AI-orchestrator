# PR #136 — Static / invented data audit of the dashboards

**Date:** 2026-12-14 · **Project:** `his-global-south` · **Branch:** `feat/dashboard-hie-registry-and-catalog`
**Scope:** `src/pages/dashboard/**`, `src/hooks/useDashboardStats.ts`, and the backend dashboard module (`backend/src/modules/platform/dashboard/**`).
**Question asked:** "Is there any static (hard-coded, made-up) data on any dashboard?"
**Answer:** Yes. Numeric fallbacks were already removed in earlier rounds (see section 1); this scan of **text and clinical defaults** found more. Status after the implementation of section 11 (2026-12-14): the A and B items are **Fixed** (see section 13); C and D are done as part of the same phases.

Method: `grep` of every dashboard component for `?? <number>`, `|| <number>`, `|| "<text>"`, numbers inside JSX text, literal arrays, fixed "status" phrases; then each hit was read in context. Backend: no invented values found (alerts, trends and percentages are calculated; a missing baseline now gives `null`, not a made-up percentage).

---

## 1. Already fixed in this PR (kept here so they are not re-reported)

| What was made up | Where | Now |
|---|---|---|
| "+100% census" badge | Analytics `StatsOverview` | real week-over-week trend, or no badge |
| "+10% / +8% / +100% / +5%" trend badges when there was nothing to compare to | backend KPI trends, KPI cards | `percentage = null`, no badge |
| Nurse wait "14 mins", ED-nurse wait "4 mins" | nurse / ED-nurse stations | "—" |
| Front desk department split 75% / 20% / 5% | front desk card | share from the API, "—" when absent |
| Cash / insurance share 26% | revenue card | 0 when the API sends nothing |
| Opening float KES 5,000, "Expected in Drawer", "Till Balanced • 0.00 Discrepancy", "Audit Passed", "Counter #1", "Morning Shift 08:00–16:00", "Drawer Open", "Shift Active", "Close Shift & Handover" | biller station (no cash-drawer or shift data exists in the database) | removed; real receipts moved to `BillerRecentReceiptsCard` |
| Diagnostics / biller showed the latest older day or all-time data when the selected range was empty | diagnostics + biller stations | empty range shows empty |
| Doctor "OPD Volume" showed the queue-list length when the range had 0 | doctor KPI cards | shows 0 |
| "Claims Pending" tile (it was draft receipts) | revenue card | "Awaiting Invoice" |
| Claims card badge "Open" while the number followed the tab | KPI cards | badge names the range |

---

## 2. A — Invented clinical and financial facts (must be removed)

| # | File:line | What is invented | Why it matters | Fix | Status |
|---|---|---|---|---|---|
| A1 | `DoctorChamberHubCard.tsx:115-137` | If the nurse recorded no vitals (or only some of them): BP **120/80** (diastolic default **80**), pulse **76**, temperature **36.8**, SpO₂ **98**. The block is titled "Recorded Nurse Intake Vitals" with a green **Verified** badge (line 106). Real data: of 35 `complete` intakes only 11 have SpO₂, 16 a diastolic BP, 23 a pulse, so the made-up values show up regularly. | A doctor can read made-up vitals as measured ones. Clinical-safety issue. | See 9.3: show only recorded vitals; *Verified* only for a `complete` intake. | Fixed |
| A2 | `DoctorChamberHubCard.tsx:79` | Chief complaint defaults to **"cough"**. | Invented diagnosis context. | "Not recorded". | Fixed |
| A3 | `DoctorHeroBanner.tsx:22` (default `"Chamber Suite 102"`), `DoctorDashboardView.tsx:175` (passes `chamberSuite="Chamber Suite 102"`), `DoctorChamberHubCard.tsx:84` ("Active in **Cabin 102**"), `DoctorWeeklyCalendarCard.tsx:550` ("**Chamber 102**") and `:651` ("• **Suite 102**") | The same invented room "102" is written in **five** places of the doctor station (the first version of this report listed only one; the fifth, `:651`, was found by auditing the plan). | Every doctor is told they sit in room 102. | See 9.3: remove the room text; the doctor station is not sent any room. | Fixed |
| A4 | `EdTraumaBaysCard.tsx:112`, `EdDoctorPatientQueueCard.tsx:90` (and sort at `EdDoctorDashboardView.tsx:108-109`) | Missing triage priority shown as **P1** (trauma bays) or **P3** (queue). | A patient without a priority looks rated with an acuity nobody assigned. | See 9.3: "Priority not set", mapped to no level. | Fixed |
| A5 | `DiagnosticsDashboardView.tsx:325` | Critical-result alert with no value shows "**Critical Value**" as the result. | Looks like a result. | Omit the value / "value not returned". | Fixed |
| A6 | `DiagnosticsDashboardView.tsx:193, 506, 564` | Modality defaults to "**Digital X-Ray**"; the KPI subtitle hard-codes "• Digital X-Ray". | Wrong modality for CT/MRI/US orders. | Show the order's own modality; drop the static subtitle part. | Fixed |
| A7 | `DiagnosticsDashboardView.tsx:381-382` | Send-out defaults: lab "**Contracted Reference Lab**", status "**Sent to Laboratory**" (also `LabSendOutTrackerCard.tsx:46,60`: "Sent to Lab", "Reference Lab"). | Claims a send-out happened to a lab that may not exist. | "Not specified" / the real status. | Fixed |
| A8 | `DiagnosticsDashboardView.tsx:163,200,168,205` | MRN "**MRN-Pending**", ordered-by "**Clinician**", patient "**Patient**". | Placeholder looks like data. | "—". | Fixed |
| A9 | `BillerInsurancePreAuthCard.tsx:69` (+ `BillerDashboardView.tsx:63-69,168-170`) | The card reads `pa.insurer` and `pa.insurerMemberNumber`, but the API sends `payer` and `memberNumber` (verified on the live response). Both are therefore **always empty**, so **every** row shows "SHA Scheme • Member: Active", even for a SHIF pre-auth with no member number. The date filter of the same view reads `createdAt / submittedAt / approvedAt`, which the API does not send either (it sends `submittedDate`, `serviceDate`). | The screen states an insurer and an active membership that nobody supplied, and the real payer / member number are never shown. | See 9.3: read the real fields. | Fixed |
| A10 | `BillerDashboardView.tsx:193`, `FrontDeskDashboardView.tsx:199`, `DiagnosticsDashboardView.tsx:452` | Hospital name falls back to "**General Hospital**" / "**Flow Health Medical Centre**" (the dev organisation). | Wrong name on a real hospital's screen. | See 9.3: no fallback; guard the banner prop. | Fixed |
| A11 | `EdNurseHeroBanner.tsx:41` | "**Level 4 Acute Care**" fixed text. | The facility tier comes from the API (`facilityTier`); this is wrong for any other tier. | Use `facilityTier` or drop it. | Fixed |
| A12 | `EdNurseHeroBanner.tsx:45`, `EdNurseDashboardView.tsx:216` | Every ED nurse is labelled "**Charge Nurse**". | Role title that is not in the data. | "ED nurse". | Fixed |
| A13 | `NurseActiveChairBanner.tsx:20,45` | MRN "**P-XXXXXXXX**", complaint "Under intake evaluation". | Placeholder looks like an MRN. | "—". | Fixed |
| A14 | `FrontDeskDoctorRosterCard.tsx:39` | When a doctor has no chamber room the card shows an invented `Suite 10${idx + 2}` (a number made from the position in the list). | A patient can be sent to a room that does not exist. | Show the real `chamberRoom` (it is already in the type) or "—". | Fixed |

## 3. B — Status claims that are always "good" (no check behind them)

| # | File:line | Text | Problem | Fix | Status |
|---|---|---|---|---|---|
| B1 | `NurseOperationalSlasCard.tsx:50` | "**Optimal Flow**" badge | Always shown, whatever the queue. | Remove, or derive from the wait time against its target. | Fixed |
| B2 | `AlertsAndNotificationsCard.tsx:91` | "**All systems nominal**" | Shown whenever the alert list is empty; no system is checked. | "No alerts". | Fixed |
| B3 | `LabCriticalAlertBanner.tsx:27` | "**Safe Critical Limits:** all active specimens are within standard non-critical thresholds" | Only looks at the (up to 50) loaded orders and asserts safety. | "No critical results in the loaded orders". | Fixed |
| B4 | `DoctorHeroBanner.tsx:100`, `EdDoctorHeroBanner.tsx:49`, `EdNurseHeroBanner.tsx:49`, `FrontDeskHeroBanner.tsx:54`, `NurseHeroBanner.tsx:39`, `AdminHeroBanner.tsx:38`, `DoctorDiagnosticOrdersRadarCard.tsx:28`, `DoctorWorkloadCard.tsx:147`, `LiveQueuesCard.tsx:99` | "Live Shift Active", "Real-Time … Telemetry Active", "Live … Telemetry", "SSOT Telemetry", badge "Active" | Decorative text that says something is live/active; nothing is checked. | Remove (or show the real "last updated" time). | Fixed |

## 4. C — Invented display labels for missing values (lower risk)

`BillerRecentReceiptsCard.tsx:62` "Self-Pay Patient" (also states a payment type) · `DoctorRecentConsultationsCard.tsx:79`, `DoctorChamberHubCard.tsx:238`, `DoctorWeeklyCalendarCard.tsx:649` "Routine Review" · `DoctorWeeklyCalendarCard.tsx:550` "OPD Consult" · `EdDoctorPatientQueueCard.tsx:114` "Emergency Assessment" · `DoctorWorkloadCard.tsx:96` "General Consultation" · `FrontDeskDoctorRosterCard.tsx:58` "Consultant" · `FrontDeskBedCensusCard.tsx:89` "Inpatient Ward" · `DoctorWorkloadCard.tsx:17` initials "DR".
**Fix:** "—" / "Not recorded". Status: Open.

## 5. D — Reference targets (constants, not data; may stay)

SATS wait limits (`< 10m`, `< 60m`, "Immediate (0m)") in `EdNurseAcuityRadarCard.tsx`, `EdNurseKpiCards.tsx`, `NurseTriageAcuityCard.tsx`; "Target: < 30 Mins TAT" in `DiagnosticsUrgentTatCard.tsx` and `DiagnosticsDashboardView.tsx:577`; "Triage Protocol Target < 5 mins / patient" and "P1 Resuscitation Target" in the SLA cards.
These are clinical protocol targets, not measurements. Recommendation: keep, but define them once as named constants (and later make them configurable per hospital).

## 6. E — Looks static but is fine

Zero-filled placeholder chart points (`8AM … 6PM` with value 0) used only for an empty chart axis · the calendar's 8 AM–6 PM grid (`SCHEDULE_HOURS`) · tab and range names · `?? 0` for counts that the API always sends.

---

## 7. How to re-run this scan

```bash
cd projects/his-global-south/src/pages/dashboard
# text fallbacks that invent a value
grep -rnE "(\|\||\?\?) *[\"'][^\"']+[\"']" components/*.tsx index.tsx | grep -vE "\?\? *\"\"|\|\| *\"\"|\"—\"|\"-\""
# numeric fallbacks
grep -rnE "(\?\?|\|\|) *[0-9]+" components/*.tsx index.tsx | grep -vE "\?\? 0\b|\|\| 0\b"
# always-on status phrases
grep -rnE "Optimal|nominal|Telemetry|Active|Safe Critical|Level [0-9]|Chamber [0-9]" components/*.tsx
```

## 8. Suggested order of fixing

1. **A1–A5** (clinical safety: vitals, triage, critical value, chamber, complaint).
2. **A6–A13** (invented facts: modality, send-out, member status, hospital name, tier, role title, MRN placeholders).
3. **B1–B4** (always-good status claims).
4. **C** (labels) and **D** (move constants).

Each fix needs a test of the form "value not recorded → the screen shows *Not recorded*, never a number or a name" (frontend only; no backend change needed).

---

## 9. Solution — how to fix each item with the patterns and rules this repo already has

Nothing new is invented here: every fix below reuses a component, constant or rule that already exists in `his-global-south`. **Frontend only; no backend, API, schema or migration change.**

### 9.1 Rules that apply (and where they come from)

| Rule | Source | What it means for these fixes |
|---|---|---|
| Arrow functions for new/changed code | `AGENTS.md` (hub), `docs/conventions/react-frontend.md`, `docs/conventions/function-style-2026-09-03.md` | Any new helper is `const fn = (...) => {}`. |
| One source for literals; no raw strings for closed sets | `.cursor/rules/his-implement-before-code.mdc`, `dev-standards.mdc` ("Constants — single source of truth") | The words shown for a missing value ("Not recorded", "Untriaged") are defined **once** in `src/constants/dashboard.ts` (the dashboard constants file that already exists) and imported; not typed again in 15 components. |
| Types in `src/types/`, never exported from a component | `his-implement-before-code.mdc` | The few new prop types go to `src/types/dashboard.ts`. |
| Files are `camelCase`; small helper files sit next to the components | `dev-standards.mdc`; pattern: `billerPaymentBadge.ts`, `dashboardLoadError.ts`, `dashboardTimeRanges.ts` | The one helper file is `components/dashboardDisplay.ts`. |
| Compute / derive on the backend, not in the component | `.cursor/rules/no-frontend-heavy-lifting.mdc` | A "status" (B1–B3) must come from data the API already sends; the frontend does not invent a rule to judge it. Where there is no such data, the claim is **removed**, not re-created in React. |
| Tests describe what the code does | `.cursor/rules/testing.mdc` (Rule 1) | New tests state the new behaviour; the old tests that asserted the invented text are rewritten, the code is not bent to them. |
| Loading / error states handled in data components | `docs/conventions/react-frontend.md` | Unchanged; a missing *value* is not a *loading* state. |
| Pull-request lessons | `.cursor/rules/his-pr-review-lessons.mdc` | No response-schema change is involved, so nothing to add there. |

### 9.2 The one shared piece

1. **Constants** — add to `src/constants/dashboard.ts` (it already holds `DASHBOARD_TIME_RANGE`, `DASHBOARD_STATUS_FILTER`):
   - `DASHBOARD_EMPTY_VALUE = '—'` (the dash is already the repo's choice: `Personnel.tsx`, `ClinicalStaff.tsx`, `PatientHeaderCard.tsx` use `"—"`),
   - `DASHBOARD_NOT_RECORDED = 'Not recorded'`,
   - `DASHBOARD_PRIORITY_NOT_SET = 'Priority not set'` (corrected by the audit: the ED doctor queue only holds triage-complete rows, so "Untriaged" would contradict the filter; see A4).
2. **Helper** `components/dashboardDisplay.ts` (arrow functions, pure, unit-tested): `valueOrDash(value)` returns the value, or the dash for `null` / `undefined` / empty string. It does **not** convert `0` (a real `0` stays `0`).
3. Components import these two; they stop writing `|| "Routine Review"`, `|| 80` and similar.

### 9.3 A — invented clinical and financial facts

| # | Fix (uses the existing pattern named in brackets) | Test to add |
|---|---|---|
| A1 | `DoctorChamberHubCard`: show each vital **only if it is recorded**, with the same per-vital rule `IntakeVitalsSummary` uses (`value != null ? value : "—"`). Remove `\|\| 80`, `"120/80"`, `\|\| 76`, `"36.8"`, `\|\| 98` and the `"cough"` default. The **Verified** badge is shown only when the intake record is **complete** (`intake.status === 'complete'`; the real values are `complete` / `in_progress`), not merely because an intake row exists. A constant for that status is needed on the frontend (none exists for this table; `src/constants/` has only the unrelated `patientRegistrationConstants` one). *Not* a swap for the whole `IntakeVitalsSummary` (see 10.2). | Partly recorded intake (only pulse) → pulse shown, the rest "—"; `in_progress` intake → no *Verified*; `complete` intake → *Verified*; no intake → "No nurse intake recorded for this visit yet." (same wording as `IntakeVitalsSummary`). |
| A2 | Remove the `"cough"` default; chief complaint missing → `DASHBOARD_NOT_RECORDED`. | Complaint missing → "Not recorded", never "cough". |
| A3 | **Remove** the room text in all five places (hero banner prop and its default, hub card line, the two calendar lines). The doctor station has **no source for a real room**: the room comes from `doctor_workload.chamber_room`, and that section is only sent to callers with the staff-roster permission (`FRONTDESK_APPOINTMENTS_READ`), which doctors and nurses do not have (`access.ts`). So "use `chamberRoom`" (first version of this solution) is not possible here; it works only on the front desk (A14). Delete the `chamberSuite` prop of `DoctorHeroBanner` and its default. | Doctor station renders without any "102"; `doctorDashboard.test.tsx` no longer passes / asserts `chamberSuite`. |
| A4 | The ED doctor queue is already filtered to `triageStatus === "complete"` (`EdDoctorDashboardView.tsx:96-98`), so every row there should have a priority; the `\|\| "P3"` only fires on an inconsistent row. Therefore the label must **not** be "Untriaged" (it contradicts the filter): show "Priority not set" (`DASHBOARD_NOT_RECORDED`-style constant) and map it to **no** level. `EdTraumaBaysCard`: same, no `\|\| "P1"`. `isTriageOverdue` already ignores a missing priority (verified in `emergencyTriage.ts`), so no change there. **How such a row is sorted is a clinical decision** that is not defined anywhere in the repo (see 10.2). Until it is decided, keep the rule for rated rows unchanged and list a row without priority first, so a person sets the priority. | Row without priority shows "Priority not set", never "P3"/"P1"; P1 row still shows P1. |
| A5 | `resultValue` missing → leave the value out of the alert (the alert still names patient, test and order). | Critical test without a value → no "Critical Value" text. |
| A6 | Modality missing → `DASHBOARD_EMPTY_VALUE`. Delete the static "• Digital X-Ray" from the KPI subtitles (lines 506, 564): the subtitle becomes just "N Urgent". | Order without modality → "—"; subtitle has no modality word. |
| A7 | Send-out lab / status missing → `DASHBOARD_NOT_RECORDED`; no "Contracted Reference Lab" / "Sent to Laboratory" / "Sent to Lab" / "Reference Lab". | Send-out without lab → "Not recorded". |
| A8 | `MRN-Pending`, `Clinician`, `Patient` → `DASHBOARD_EMPTY_VALUE`. | Order without MRN → "—". |
| A9 | **Read the real fields.** The only other consumer of this endpoint, `PreAuthTracker`, already uses `preAuthService.listPreAuthRows<T>()` with the real row (`payer`, `memberNumber`, `submittedDate`). The biller view should use the same method with a row type placed in `src/types/` (the type in `PreAuthTracker.tsx` lives in a component file, which `his-implement-before-code.mdc` forbids; moving it to `src/types/` is part of this fix). Then: payer missing → "—"; member number missing → "No member number". Also remove the dead `createdAt / submittedAt / approvedAt` date filter in `BillerDashboardView` (the counts already come from the API, which is range-aware) or point it at `submittedDate`; decision in 10.2. Just replacing the defaults by "—" (first version) would leave the card **permanently blank**, because the fields it reads never arrive. | Pre-auth with payer SHIF and no member number → "SHIF • No member number"; no row ever shows "SHA Scheme" or "Active" as a default. |
| A10 | The API always sends `hospitalName` (`hospital_name` is in the response schema's `required` list; the backend falls back to the organisation name), so the three frontend fallbacks are dead. Remove them. **Only `AdminHeroBanner` hides an empty name**; the Biller, Front-desk and Diagnostics banners render `{hospitalName}` unguarded and declare it a required `string`. Make the prop optional and guard it exactly like `AdminHeroBanner` (`{hospitalName && …}`). | Name missing → no "General Hospital" / "Flow Health Medical Centre" and no empty badge. |
| A11 | `EdNurseHeroBanner`: replace the text with `facilityTier` from the API and render it **only when present** — the same pattern `AdminHeroBanner` uses (`{facilityTier && <>{facilityTier} • </>}`). Pass the prop from `EdNurseDashboardView` (the data is already loaded there). | With tier "Level 5" → shows "Level 5"; without → nothing. |
| A12 | "Charge Nurse" → "ED nurse" (role title is not in the data). `EdNurseDashboardView.tsx:216` fallback name `ED Charge Nurse` → `ED Nurse`. | Banner text has no "Charge". |
| A13 | `P-XXXXXXXX` → `DASHBOARD_EMPTY_VALUE`; "Under intake evaluation" → `DASHBOARD_NOT_RECORDED`. | Chair patient without MRN → "—". |
| A14 | `FrontDeskDoctorRosterCard`: `chamberRoom ? \`Chamber ${…}\` : valueOrDash(null)`; delete the `Suite 10${idx+2}` expression. | Two doctors without a room → no "Suite 10…". |

### 9.4 B — status claims

| # | Fix | Why this way |
|---|---|---|
| B1 | Remove the "Optimal Flow" badge. | A real status would need a rule (what is "optimal"?) and the rule belongs on the backend (`no-frontend-heavy-lifting`); none exists, so the claim goes. The real figure (average wait) is already on the same card. |
| B2 | "All systems nominal" → "No alerts". | Same wording style as the existing empty states "No recent activity recorded", "No appointments scheduled for today". |
| B3 | "Safe Critical Limits: all specimens within thresholds" → "No critical results in the orders loaded". | It states only what was checked (the loaded orders), nothing about patients' safety. |
| B4 | Remove the decorative phrases: "Live Shift Active", "Real-Time … Telemetry Active", "Live Admissions Telemetry", "Live Floor Telemetry", "Live Telemetry", "SSOT Telemetry", `LiveQueuesCard` badge "Active". | Nothing is checked behind them. The stations already refetch on an interval; a real "updated at" time can be added later if wanted (not part of this fix). |

### 9.5 C — invented labels

Replace each fallback by `valueOrDash` / `DASHBOARD_NOT_RECORDED` (list in section 4). "Self-Pay Patient" becomes "—" because it also states a payment type that is not in the data. Initials `"DR"` → no avatar text.

### 9.6 D — reference targets

They already exist as constants: `TRIAGE_TARGET_MINUTES` (P1 0, P2 10, P3 60, P4 240) and `TRIAGE_PRIORITY_URGENCY` in `src/constants/emergencyTriage.ts`. Only **two** cards type these numbers and should read the constants instead: `EdNurseAcuityRadarCard` (`< 10m`, `< 60m`) and `EdNurseKpiCards` (`Immediate (0m)`). (`NurseTriageAcuityCard`, listed in the first version, has no target text and is not touched.) The two non-triage targets ("< 30 Mins TAT" in `DiagnosticsUrgentTatCard` and `DiagnosticsDashboardView`; "< 5 mins" triage protocol in `NurseOperationalSlasCard`) move into `src/constants/dashboard.ts` as `DASHBOARD_URGENT_TAT_TARGET_MINUTES = 30` and `DASHBOARD_TRIAGE_PROTOCOL_TARGET_MINUTES = 5`; the text is built from them. Note: the TAT card does **not** compute anything against its 30-minute target today (it is only a label), so this stays a label change. No change in what the user sees.

### 9.7 How to deliver it (the repo's own workflow)

- Work on the same branch and prepare the changes in these **groups** (one group = one future commit): (1) shared constants + helper, (2) A1–A3 doctor station, (3) A4 + A11–A12 ED stations, (4) A5–A8 diagnostics, (5) A9 + A10 biller / front desk / hero names, (6) A13–A14 + C, (7) B1–B4, (8) D constants. **Nothing is committed or pushed until the user says so** (`.cursor/rules/no-git-without-explicit-approval.mdc`: after implementing, report what changed and where, then stop).
- Before coding run `convention-loader` for the touched files (hub rule, `AGENTS.md`). The foundation-spec gate (`billing-foundation-specs-2026-10-14.md`) is not affected: the biller changes only touch labels and a response-row type, not prices, receipts or payer state.
- Validation before "done" (`.cursor/rules/his-match-ci-before-done.mdc`): `npm run lint`, then `npx tsc -b` (what CI runs; Vitest or the running app is **not** a substitute), then `npx vitest run src/pages/dashboard`. No backend run is needed because no backend file changes.
- Tests: one new test per row, written as "value not recorded → the screen shows the dash / *Not recorded* and none of the old invented text"; each new test must **fail** on the current code. The existing tests that assert the old text are **rewritten, not the code bent to them** (`testing.mdc` Rule 1) — list in 10.3.
- After implementing: `pre-review` (hub rule), then update the status column of this report and `plans/manual-ui-test-steps.md` (A5) in the same change.

### 9.8 What is deliberately not done

- No backend, API or database change; no new endpoint for "status" or "chamber".
- No new design-system component and no new i18n layer (the dashboard has none today).
- No cash-drawer / shift feature (already removed; a real one needs its own design with the clinic owner).
- No change to the reference targets themselves (only where they are typed).

---

## 10. Audit of the solution (section 9) against the code, the patterns and the rules

Method: every claim of section 9 was checked in the repository (files read, live API response, database counts, tests searched). Result: the direction is right and **needs no backend change**, but **five claims were wrong or incomplete**; they are corrected in section 9 (and the findings table of section 2) and listed here.

### 10.1 Verdict per claim

| Claim in the solution | Verdict | Evidence |
|---|---|---|
| New literals go to `src/constants/dashboard.ts` | **Confirmed** | The file is the documented dashboard SSOT and already holds frontend-only constants (`DASHBOARD_FRONT_DESK_ROLE_ALIASES`, `DASHBOARD_BILLER_ROLE_ALIASES`); `his-implement-before-code.mdc` says UI-only values are still constants. |
| One helper file `components/dashboardDisplay.ts`, camelCase, next to the components | **Confirmed** | Same pattern as `billerPaymentBadge.ts`, `dashboardLoadError.ts`, `dashboardTimeRanges.ts`; `dev-standards.mdc` file naming. |
| "—" as the missing-value mark | **Confirmed** | Already used in `Personnel.tsx`, `ClinicalStaff.tsx`, `PatientHeaderCard.tsx`. |
| Empty-state wording "No alerts" matches existing style | **Confirmed** | Existing: "No recent activity recorded", "No appointments scheduled for today". |
| Status claims cannot be re-created in React | **Confirmed** | `no-frontend-heavy-lifting.mdc`; no backend field exists for "optimal flow". |
| `isTriageOverdue` already ignores a missing priority | **Confirmed** | `constants/emergencyTriage.ts`: `if (!triagedAt \|\| !priority) return false`. |
| `TRIAGE_TARGET_MINUTES` / `TRIAGE_PRIORITY_URGENCY` exist for the D items | **Confirmed**, list **narrowed** | Only `EdNurseAcuityRadarCard` and `EdNurseKpiCards` type the numbers; `NurseTriageAcuityCard` has none (removed from 9.6). The TAT card computes nothing against its 30-minute label. |
| API always sends `hospitalName` (A10) | **Confirmed** | `hospital_name` is in the response schema `required` list. |
| "Hero banners already hide an empty name" | **Wrong** (corrected in A10) | Only `AdminHeroBanner` guards it; Biller / Front-desk / Diagnostics banners render it unguarded and type it as required. |
| A3: "use the doctor's real room (`chamberRoom`)" | **Not feasible** (corrected in A3) | `doctor_workload` is removed for callers without `FRONTDESK_APPOINTMENTS_READ` (`access.ts`); doctors / nurses do not have it. Works only on the front desk (A14). |
| A3 covers the calendar line only | **Incomplete** (extended) | Five places write "102": hero banner default + prop, hub card "Cabin 102", calendar "Chamber 102" and "Suite 102". |
| A9: "insurer missing → '—'" | **Wrong** (corrected in A9) | The fields the card reads (`insurer`, `insurerMemberNumber`) are never sent; the API sends `payer`, `memberNumber`. Defaulting to "—" would blank the card for good. Root cause is a response type (`PreAuthSummary`) that does not match the wire. |
| A1: reuse `IntakeVitalsSummary` as is | **Not recommended** (changed) | It also renders NEWS2, allergies, medications and notes and is built for the consultation workspace; dropping it into a compact 4-tile card changes the layout and size. Reuse its **rule** (`!= null`, same empty-state text) instead. |
| A1: *Verified* only when an intake exists | **Too weak** (changed) | Real data: 35 `complete` and 4 `in_progress` intakes; of the complete ones only 11 have SpO₂, 16 diastolic BP, 23 pulse. Partial vitals are the normal case, so the made-up defaults show up regularly, and *Verified* must follow `status === 'complete'`. |
| A4: label "Untriaged", sort first | **Wrong label** (changed) | The ED doctor queue is filtered to `triageStatus === "complete"`; a row without priority is an inconsistency, not "untriaged". Sorting is a clinical decision (10.2). |
| 9.7 "one commit per group" | **Conflicts with a rule** (reworded) | `no-git-without-explicit-approval.mdc`: no commit / push until the user asks. Groups are prepared, not committed. |
| 9.7 validation list | **Confirmed, rule cited** | `his-match-ci-before-done.mdc`: `npm run lint` then `npx tsc -b` are mandatory; Vitest is extra. |
| No backend / API / schema change needed | **Confirmed** | Every fix reads fields the API already sends, or removes a claim. |

### 10.2 Decisions (all four answered by the user on 2026-12-14: the proposal is accepted)

| # | Decision | Taken |
|---|---|---|
| 1 | **A4 — position of a queue row without priority.** Not defined anywhere in the repo. | **Accepted:** list it **first** (and label it "Priority not set") until the clinical owner decides otherwise. |
| 2 | **A9 — the pre-auth list in the biller station.** | **Accepted:** delete the dead date filter and leave the list unfiltered by date; the counts above it are range-aware from the API (its rule is "created **or updated** in the range", which the list cannot reproduce). |
| 3 | **A1 — where the intake status constant lives.** | **Accepted:** `src/constants/dashboard.ts` (next to the other dashboard constants); the value `complete` is never typed inside a component. |
| 4 | **A9 — where the new row type lives.** | **Accepted:** `src/types/` (not in `PreAuthTracker.tsx`); `PreAuthTracker` imports it from there in the same change so the type is not duplicated. |

### 10.3 Existing tests that assert the old behaviour (rewrite them; do not bend the code — `testing.mdc` Rule 1)

| Test | Asserts today | After the fix |
|---|---|---|
| `pages/dashboard/__tests__/diagnosticsDashboard.test.tsx:180,211` | text "Safe Critical Limits:" | "No critical results in the orders loaded" |
| `pages/dashboard/__tests__/executiveDashboard.sections.test.tsx:123,136` | text "All systems nominal" | "No alerts" |
| `pages/dashboard/__tests__/doctorDashboard.test.tsx:19,30` | passes and finds `chamberSuite="Chamber Suite 102"` | no room prop; the banner has no room text |

No test renders `BillerInsurancePreAuthCard` today (searched `SHA Scheme`, `insurerMemberNumber`, the component name), which is why the always-default bug was never caught; the A9 fix adds the first test for it.

Other tests that merely contain the words (`vitalsResolve.test.ts`, `checkInPayerDispatcher.test.tsx`, `SymptomIntake.test.tsx`, `ancPrefill.util.test.ts`, `adminHeroBanner.test.tsx`) are unrelated or assert the *absence* of the name; they stay as they are.

### 10.4 Overall result

| Area | Status after the audit |
|---|---|
| Rules respected (arrow functions, constants SSOT, types location, file naming, no heavy lifting on the frontend, Rule 1 for tests, no git without approval, CI-matching validation) | Yes, once the five corrections above are applied (they are already written into section 9). |
| Backend impact | None. |
| New risks found | A9 (wrong response type, would have been missed), A3 (no data source on the doctor station), the "Verified" semantics (A1). |
| Ready to implement | **Yes** — the four decisions in 10.2 are taken; the plan is in section 11. |

---

## 11. Final fix plan

**Scope:** frontend only (`projects/his-global-south/src`). About **40 source files and about 10 test files**, no backend, API, schema or migration change.
**Rule for the whole plan:** write the code, run the checks, report what changed and where, then **stop; no commit or push until the user asks** (`no-git-without-explicit-approval.mdc`).

### 11.1 Phases (each phase = one future commit)

| Phase | Items | Files touched (all under `src/`) | Tests (new = must fail on the current code; rewrite = old assertion) |
|---|---|---|---|
| **0. Shared piece** | constants + helper | `constants/dashboard.ts` (add `DASHBOARD_EMPTY_VALUE`, `DASHBOARD_NOT_RECORDED`, `DASHBOARD_PRIORITY_NOT_SET`, the intake `complete` status, `DASHBOARD_URGENT_TAT_TARGET_MINUTES = 30`, `DASHBOARD_TRIAGE_PROTOCOL_TARGET_MINUTES = 5`); new `pages/dashboard/components/dashboardDisplay.ts` (`valueOrDash`, arrow function, `0` stays `0`) | new `dashboardDisplay.test.ts` |
| **1. Doctor station** | A1, A2, A3 (five places), C (doctor labels) | `DoctorChamberHubCard`, `DoctorHeroBanner` (remove `chamberSuite` prop + default **and** its "Live Shift Active" phrase), `DoctorDashboardView` (stop passing it), `DoctorWeeklyCalendarCard` (**both** "102" lines: 550 and 651), `DoctorRecentConsultationsCard` | new: partly-recorded vitals, no intake, `in_progress` vs `complete` (*Verified*), no "cough", no "102"; rewrite `doctorDashboard.test.tsx` (`chamberSuite`) |
| **2. ED stations** | A4, A11, A12, D (triage targets) | `EdTraumaBaysCard`, `EdDoctorPatientQueueCard`, `EdDoctorDashboardView` (sort: row without priority first), `EdNurseHeroBanner` (+ `facilityTier` prop, rendered only when present; **also its "Real-Time Trauma Telemetry Active" phrase**), `EdDoctorHeroBanner` (phrase), `EdNurseDashboardView` (pass tier; "ED Nurse" fallback), `EdNurseAcuityRadarCard`, `EdNurseKpiCards` (read `TRIAGE_TARGET_MINUTES`) | new: "Priority not set" instead of P1/P3, sort order, tier shown / hidden, no "Charge Nurse", targets text equals the constants |
| **3. Diagnostics** | A5, A6, A7, A8, B3, D (30 min), A10 (name) | `DiagnosticsDashboardView`, `LabSendOutTrackerCard`, `LabCriticalAlertBanner`, `DiagnosticsUrgentTatCard`, `DiagnosticsHeroBanner` | new: order without modality / MRN / lab / status / critical value shows "—" or "Not recorded" and none of the old words; rewrite `diagnosticsDashboard.test.tsx:180,211` |
| **4. Biller + front desk** | A9, A10 (names), A14, C (biller / front-desk labels) | new `types/preAuth.ts` for the pre-auth list row (the fields of the live response: `payer`, `memberNumber`, `submittedDate`, …; `types/` uses short camelCase names such as `dashboard.ts`, `patients.ts`); `components/preauth/PreAuthTracker.tsx` (import that type, no behaviour change); `BillerDashboardView` (use `preAuthService.listPreAuthRows`, remove the dead date filter, optional name); `BillerInsurancePreAuthCard`; `BillerHeroBanner`, `FrontDeskHeroBanner` (optional `hospitalName`, guarded like `AdminHeroBanner`; **FrontDeskHeroBanner's "Live Admissions Telemetry" phrase goes in this phase, not in phase 5**); `FrontDeskDashboardView`; `FrontDeskDoctorRosterCard`; `BillerRecentReceiptsCard`; `FrontDeskBedCensusCard` | **first test ever for `BillerInsurancePreAuthCard`**: payer / member number shown from the real fields, no "SHA Scheme" / "Active"; no "Suite 10…"; no hospital-name fallback; **update both tests that mock `preAuthService.listPreAuths`** (`dashboardViewsLoadErrors.test.tsx:27,47,101` and `billerDashboard.view.test.tsx:13,19,79`) to mock `listPreAuthRows`; new test: a failing pre-auth request shows the biller error banner |
| **5. Status claims + remaining labels** | A13, B1, B2, B4, D (5 min), C (rest) | `NurseActiveChairBanner`, `NurseOperationalSlasCard`, `AlertsAndNotificationsCard`, `LiveQueuesCard`, `DoctorWorkloadCard`, `AdminHeroBanner`, `NurseHeroBanner`, `DoctorDiagnosticOrdersRadarCard` (decorative phrases of the files **not** touched in phases 1–4) | rewrite `executiveDashboard.sections.test.tsx:123,136`; new: no "Optimal Flow", no "Telemetry Active" |
| **6. Close-out** | docs | this report (status column Open → Fixed), `test-scripts/.../plans/manual-ui-test-steps.md` (A5: new steps), `AI-orchestrator` hub only | — |

Order: 0 → 1 → 2 (clinical safety first, as in section 8) → 3 → 4 → 5 → 6. Phase 0 must be first because every other phase imports from it.

### 11.2 Checks after **every** phase (stop at the first failure)

0. **Before coding the phase:** run `convention-loader` with the phase's files (hub rule in `AGENTS.md`: "Before implement: run convention-loader with files from the plan").
1. `npm run lint`, then `npx tsc -b` (CI's checks; `his-match-ci-before-done.mdc`).
2. `npx vitest run src/pages/dashboard` and the tests of any other touched folder (`src/components/preauth`, `src/constants`).
3. **Mutation check:** put the old file of the phase back (`git show HEAD:<file>`) and confirm the new tests fail; restore.
4. **Static scan with a zero-hit target** (the section 7 commands are too noisy to be an acceptance test: 44 and 118 hits today, most of them legitimate). From `src/pages/dashboard`, tests excluded:

```bash
# invented facts, always-good status claims, decorative phrases: must print NOTHING when the work is done
grep -rnE 'Optimal Flow|All systems nominal|Safe Critical Limits|Telemetry Active|Telemetry &amp; SATS Priority Active|Live Shift Active|Live (Floor|Admissions) Telemetry|Live Telemetry|SSOT Telemetry|Chamber (Suite )?102|Cabin 102|Suite 10|"cough"|"120/80"|"36\.8"|\|\| (80|76|98)\b|Digital X-Ray|"Critical Value"|Contracted Reference Lab|Sent to Lab|MRN-Pending|SHA Scheme|General Hospital|Flow Health Medical Centre|Level 4 Acute Care|Charge Nurse|P-XXXXXXXX|Self-Pay Patient|Routine Review|triagePriority \|\| "P|badge: "Active"|Crash Cart|Critical Value Protocol Active|Door-to-Doctor|processed in-house|have been attended|unblocked for unknown|routed to Critical Care|Trauma Attending|Clinical Decision Unit|Avg\\. Triage Wait|Bed Master Live Sync|Active OPD Shift|Live clinical order telemetry|Walk-in Patient|General OPD|Available for Outpatient Consultations|Ready for inbound triage|Emergency Attending Physician|Live Shift' components/*.tsx index.tsx
# invented labels for a missing value (group C): must print NOTHING when the work is done
grep -rnE '\|\| "(Patient|Clinician|Reference Lab|Sent to Laboratory|Inpatient Ward|Consultant|General Consultation|Emergency Assessment|OPD Consult|DR)"|Under intake evaluation' components/*.tsx
```

   Counted on 2026-12-14 the first command prints **49 lines** and the second **15**; after a phase the numbers must fall by exactly the items that phase covers.

### 11.3 Checks at the end (all phases)

1. Full frontend suite `npx vitest run` — only the two known, unrelated `PatientCheckInDialog.coverage` failures may remain.
2. Real-data render: start the scratch UI (`./lib/scratch-ui.sh start`), capture the API response of each role and render every station with it (the contract test used earlier); no "NaN", "undefined" or invented text on screen.
3. Manual pass in the browser with the updated A5 steps, per role: doctor (no vitals invented, no room), ED doctor / ED nurse (priority, tier), lab (no placeholder modality / lab), biller (pre-auth shows payer and member number), front desk (no "Suite 10x"), nurse (no "Optimal Flow").
4. `pre-review` (hub skill) before any PR.

### 11.4 Acceptance — "done" means

- No screen shows a value that is not in the data: a missing value is "—", "Not recorded", "Priority not set" or simply absent.
- No always-on status claim (no "Optimal Flow", "All systems nominal", "Safe Critical Limits", "… Telemetry Active").
- The pre-auth card shows the real payer and member number.
- The doctor station shows no room; the front desk shows a room only when the data has one.
- The two scan commands of 11.2 (step 4) print **nothing** (49 and 15 lines today).
- Every item of sections 2–4 has a test that failed before the fix, and every test that asserted old text was rewritten (not the code bent to it).

### 11.5 Not in this plan

Backend changes; a real room / cash-drawer / shift feature; a configurable per-hospital targets screen; a sort rule for unrated ED rows other than "first" (the clinical owner can change it later in one line); anything outside `src/pages/dashboard`, `src/constants/dashboard.ts`, the new pre-auth row type and the one-line import in `PreAuthTracker`.

---

## 12. Audit of the plan (section 11) against the code, the patterns and the rules

Method as in section 10: every file, prop, type and test named in the plan was checked in the repository, and the acceptance commands were run on the current code.

### 12.1 Verdict

| Check | Result |
|---|---|
| All component files named in the phases exist | **Confirmed** (none missing); `components/preauth/PreAuthTracker.tsx` exists too. |
| Every finding A1–A14, B1–B4, C, D has an owner phase | **Confirmed after the fixes below** (the banner phrases of B4 had no owner for banners edited in other phases). |
| `Encounter.intake.status` can be compared to `complete` | **Confirmed**: typed `string \| null` in `encounters.service.ts`; real values are `complete` / `in_progress`. |
| A new `src/types/` file is needed for the pre-auth row | **Confirmed**: `src/types/` has no pre-auth file; names are short camelCase (`dashboard.ts`, `patients.ts`) → `preAuth.ts`. |
| "Every phase ends with the section 7 scan; only allowed hits remain" | **Wrong, not verifiable**: 44 and 118 hits today, mostly legitimate. Replaced by two zero-hit commands (11.2 step 4, 11.4). Counted with the exact commands of the report: **49** and **15** hits today. |
| A3 is "four places" | **Wrong, five**: `DoctorWeeklyCalendarCard.tsx:651` ("• Suite 102") was missed; the new scan found it. Fixed in A3, 9.3, 10.1, 11.1. |
| Banner phrases (B4) all belong to phase 5 | **Wrong**: `DoctorHeroBanner` (phase 1), `EdNurseHeroBanner` and `EdDoctorHeroBanner` (phase 2), `FrontDeskHeroBanner` (phase 4) are edited earlier; leaving the phrase for phase 5 would change one file in two commits. Rule now: a phrase is removed in the phase that already touches that file; phase 5 keeps only the untouched files. |
| "Biller view test updated" for A9 | **Incomplete**: two tests mock `preAuthService.listPreAuths` and break once the view calls `listPreAuthRows` (`dashboardViewsLoadErrors.test.tsx`, `billerDashboard.view.test.tsx`). Both are listed now. |
| Switching the biller to `listPreAuthRows` changes nothing else | **Wrong, one behaviour change**: `listPreAuths` swallows errors and returns `[]`; `listPreAuthRows` throws. The biller's error banner (`firstDashboardError(statsError, receiptsError, preAuthsError)`) will now appear when the pre-auth request fails (before: silently empty). It matches the error-banner work of the other stations; it is stated in the plan and gets its own test. |
| `convention-loader` before each phase | **Missing** from section 11 (only in 9.7): added as step 0 of 11.2. |
| Constant names consistent | **Wrong in 9.2**: it still said `DASHBOARD_UNTRIAGED_LABEL = 'Untriaged'` after A4 changed the label to "Priority not set": now `DASHBOARD_PRIORITY_NOT_SET`. |
| "About 35 files" | **Corrected**: about 40 source files and about 10 test files. |
| No backend change, no git write, lint then `tsc -b` then vitest, Rule 1 for tests, constants SSOT, types outside components | **Confirmed** (already respected by the plan). |
| Out-of-scope guard (11.5) | **Confirmed**: outside `pages/dashboard` and `constants/dashboard.ts` only the new `types/preAuth.ts` and the type import in `PreAuthTracker.tsx` change. `services/preauth.service.ts` and its test stay (`listPreAuths` remains exported; its mismatched `PreAuthSummary` type then has no dashboard user left and is left for a separate clean-up). |

### 12.2 Remaining risks and how the plan contains them

| Risk | Containment |
|---|---|
| Phase 4 is the largest and touches a file outside the dashboard (`PreAuthTracker.tsx`) | Only its type import changes; the tests of `src/components/preauth` run in the phase checks (11.2 step 2). |
| "Row without priority first" is a placeholder for a clinical rule | One comparison in `EdDoctorDashboardView`; changeable in one line (11.5). |
| Removing hero phrases changes text that manual testers know | `manual-ui-test-steps.md` is updated in phase 6 in the same change. |
| The scan regexes can miss a new invented phrase | They are a floor, not a proof; the real-data render and the manual pass (11.3) cover the rest. |

### 12.3 Result

The plan is **correct in structure and order**; it had **seven defects** (unverifiable acceptance test, a fifth "102" missed, banner phrases without an owner, two tests not listed, one behaviour change not stated, missing `convention-loader`, one stale constant name). All seven are corrected in sections 2, 9, 10 and 11. Ready to implement from phase 0.

---

## 13. Implementation result (section 11, done phase by phase on 2026-12-14)

Nothing was committed or pushed (`no-git-without-explicit-approval.mdc`); the changes are in the working tree of `projects/his-global-south`.

### 13.1 What was done per phase

| Phase | Done | Tests (each new test fails on the old code: mutation checked) |
|---|---|---|
| 0 Shared piece | `constants/dashboard.ts` (+ `DASHBOARD_EMPTY_VALUE`, `_NOT_RECORDED`, `_PRIORITY_NOT_SET`, `_NO_MEMBER_NUMBER`, `_INTAKE_STATUS_COMPLETE`, `_URGENT_TAT_TARGET_MINUTES`, `_TRIAGE_PROTOCOL_TARGET_MINUTES`); `components/dashboardDisplay.ts` (`valueOrDash`, `textOrLabel`, `formatBloodPressure`) | `dashboardDisplay.test.ts` (6 + 1) |
| 1 Doctor station | A1 (vitals only when recorded, *Verified* only for a `complete` intake), A2, A3 (all five "102"), B4 phrase, C labels, hero default department / "Consultant Physician" | `doctorDashboard.test.tsx` rewritten + 4 new: 4 fail on old code |
| 2 ED stations | A4 ("Priority not set", unrated row first), A11 (tier from the API, shown only when present), A12, B4 phrases, D (targets read `TRIAGE_TARGET_MINUTES`) | `edStations.noInvention.test.tsx` (9): 7 fail on old code (the 2 target tests are regression guards, the output text is unchanged) |
| 3 Diagnostics | A5, A6, A7, A8, B3, D (30 min), A10 name, hero "Desk #1", invented specimen / test / procedure defaults | `diagnostics.noInvention.test.tsx` + `diagnosticsDashboard.test.tsx` rewritten: 6 fail on old code |
| 4 Biller + front desk | A9 (real `payer` / `memberNumber` via `listPreAuthRows`; new `types/preAuth.ts`, `PreAuthTracker` imports it), A10 names, A14, C labels, dead pre-auth date filter removed | `biller.noInvention.test.tsx` (6, first test of `BillerInsurancePreAuthCard`): 6 fail on old code; two mocks moved to `listPreAuthRows` |
| 5 Status claims | A13, B1, B2, B4 rest, D (5 min), C rest | `statusClaims.noInvention.test.tsx` (8) + `executiveDashboard.sections.test.tsx` rewritten: 8 fail on old code |

### 13.2 Found while implementing (same kind of finding; fixed in the phase that touched the file)

| Where | What was invented | Fix |
|---|---|---|
| `DoctorHeroBanner` / `DoctorDashboardView` | department defaulted to "General Outpatient Clinic"; every doctor titled "Consultant Physician"; unnamed doctor "Outpatient Physician" | department shown only when the profile has one; title "Doctor"; fallback "Doctor" |
| `DiagnosticsDashboardView` | specimen "Blood / Specimen", tests "Laboratory Investigation", procedure "Radiology Imaging" | "—" / "Not recorded" |
| `DiagnosticsHeroBanner` | fixed desk number "LIS Desk #1" / "LIS/RIS Desk #1" | "LIS Desk" / "LIS/RIS Desk" |
| `LabCriticalAlertBanner` | "Zero Panic Values" tag next to the safe message | removed |
| `LiveQueuesCard` | "Active Backlog" pill with a pulsing dot | removed |
| `NurseActiveChairBanner` | patient name defaulted to "Patient" | "—" |

### 13.2b Found by the real-browser run (screenshots and the full text of every station were read; the first scans had missed these)

| Where | What was invented | Fix |
|---|---|---|
| `EdNurseOperationalSlasCard` | "**Crash Cart & Defib Active**" green badge under "Emergency Unit Readiness" (equipment status nobody checks) | row removed |
| same card | "Average Door-to-Doctor **60 mins**": the number is the OPD wait (`liveQueues.avgWaitingTimeMinutes` leaves emergency visits out), shown under an ED label; the backend has no door-to-doctor figure | row and prop removed (a real figure needs a new backend metric: future work) |
| same card | "P1 Resuscitation Target: Immediate (**< 1 min**)" while the KPI card says "Immediate (0m)" | reads `TRIAGE_TARGET_MINUTES.P1` |
| same card | "Provisional intake unblocked for unknown arrivals" / "Ambulance drop-offs routed to Critical Care Bays" with green ticks (workflow statements, not data) | removed |
| `DiagnosticsUrgentTatCard` | "Critical Value Protocol Active"; empty state "All Urgent & Critical Orders **Cleared**" | removed; "No urgent or critical orders" |
| `LabSendOutTrackerCard` | "All scheduled investigations are being processed in-house." | removed |
| `EdDoctorPatientQueueCard` | "All triaged emergency patients have been attended." | "No triaged patient is waiting for a doctor." |
| `EdDoctorHeroBanner` | title "Trauma Attending" for every ED doctor; unit badge "Clinical Decision Unit" | "ED Doctor"; badge removed |
| `DoctorDiagnosticOrdersRadarCard` | footer "Live clinical order telemetry — Active OPD Shift" | removed |
| `EdTraumaBaysCard` | badge "Bed Master Live Sync" | "Configured care units" (what the condition really tests) |
| `LiveQueuesCard` | footer "Avg. **Triage** Wait (7d)" (the figure is check-in until the first encounter) | "Avg. Wait to Consult (7d)" |
| `EdDoctorUrgencyRadarCard`, `DiagnosticsDashboardView` | targets typed as "(0m)", "(< 10m)", "TAT < 30m" | read from `TRIAGE_TARGET_MINUTES` / `DASHBOARD_URGENT_TAT_TARGET_MINUTES` |

### 13.2c Last round (the leftovers named in the final review)

| Where | Problem | Fix |
|---|---|---|
| backend `statsPipeline` + `LiveQueuesCard` | no sampled visit gave `avg_waiting_time_minutes = 0`, shown as "0 min" | the API sends **null** (new pure helper `helpers/waitingTime.ts`, schema and DTO nullable); the card shows "—"; a real 0 stays "0 min"; the empty organisation returns null on the live API |
| `FrontDeskAdmissionsCard` | "Lobby Waiting" was the catch-all label, so a **cancelled**, **no-show**, **scheduled** or **on-leave** visit was shown as "Lobby Waiting"; also "Walk-in Patient", "General OPD", check-in time "Today" as invented defaults; avatar letter "P" | one status map from the `VISIT_STATUS` constants (`visitStatusDisplay`); dashes for the missing fields |
| `DoctorWeeklyCalendarCard` | "Available for Outpatient Consultations" on any other day | removed |
| `DoctorWorkloadCard` | "Live Status" badge when nobody is listed | dash |
| `EdTraumaBaysCard` | "Ready for inbound triage" (a readiness claim) | "Zero active patients" |
| `EdDoctorDashboardView` | unnamed ED doctor called "Emergency Attending Physician" | "ED Doctor" |
| `EdDoctorPatientQueueCard` | subtitle said "Sorted P1 → P4" while a row without priority is first | says so |
| `dashboardTimeRanges` | Today described as "Live Shift" | "Since midnight" |

### 13.3 Checks (all run on 2026-12-14)

| Check | Result |
|---|---|
| `npm run lint` | 0 errors, 30 warnings (the same 30 as before the work) |
| `npx tsc -b --force` | clean |
| Full `npx vitest run` | 227 files pass; only the 2 known, unrelated `PatientCheckInDialog.coverage` tests fail (they fail on the untouched code too) |
| Scan 1 / scan 2 of 11.2 | **0 / 0 hits** (were 49 / 15) |
| **Real Chrome** against the running scratch UI (`checks/browser-stations.mjs`: login form, 9 accounts, Overall / Week / Today clicks, banned-text scan, console / HTTP 5xx watch, screenshots) | all pass; the screenshots and the full text of every station were then read by hand, which found the items of 13.2b |
| Real-data render (API response of 8 accounts x 3 ranges through the whole dashboard, temporary test, removed afterwards) | 24 of 24 render without NaN / undefined / invented text; the biller shows "SHIF" / "No member number" instead of "SHA Scheme • Member: Active" |
| Git | nothing staged, nothing committed |

### 13.4 Left for the user

1. The browser pass with the updated steps A5 (18–24) of `manual-ui-test-steps.md`.
2. `pre-review` (hub skill) before a PR, then commits when the user asks (the groups of 11.1 are the proposed commit split).
3. Decision still open (10.2 item 1): the position of an ED row without a priority is "first" until the clinical owner decides.

