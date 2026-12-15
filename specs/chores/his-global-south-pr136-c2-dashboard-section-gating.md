# Chore: PR #136 review finding C-2 — gate dashboard stats by permission

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` (branch `feat/dashboard-hie-registry-and-catalog`, PR #136) |
| **Type** | Security fix (authorization / PHI + financial data exposure) |
| **Source** | `reports/code-reviews/pr-136-his-global-south-review-2026-12-09.md` — finding **C-2** (also covers W-4; reduces W-8) |
| **Status** | **IMPLEMENTED and tested (2026-12-09) — working tree only, not committed or pushed.** See the status tracker in `reports/code-reviews/pr-136-his-global-south-review-2026-12-09.md` |
| **Decisions** | Made by the author on 2026-12-09 — see "Decisions" |

---

## Problem

`GET /api/platform/dashboard/stats` is guarded by `PLATFORM_API_MEMBER`, which `rbac.service.ts:335` grants to **any user who has any role**. The response contains org-wide revenue, payment and department figures, claims counts, staff workload, upcoming appointments (patient name + reason) and an activity feed with patient names/numbers. Role-specific views exist only in the frontend.

**Live proof (2026-12-09, seeded users):** `lab.tech@flowmd.dev` (0 billing permissions) and `opd.nurse@flowmd.dev` both received HTTP 200 with `total_revenue_amount` 9000 AED, cash/insurance split, 4 payment-method rows, 6 department-revenue rows and `recent_activity` containing `Patient #P-71015328 (Rishi Sen)`.

## Decisions (locked)

| # | Decision | Choice |
|---|----------|--------|
| D1 | Receptionist sees finance sections | **Yes** — via `rcm:invoices:read` / `rcm:claims:read` (she holds both) |
| D2 | Executive sections (`recent_activity`, `alerts_list`) | Gate on **`platform:analytics:read`** (hospital_admin, provider_admin, platform_admin only). Not `platform:activity:read` — the baseline `user` role has it |
| D3 | `upcoming_schedule` | **`frontdesk:appointments:read` OR `clinical:consultations:read`** (clinical option, no extra work). Holders: receptionist, admins, doctor, clinician, ed_doctor, nurse_practitioner, physician_assistant, nurse, ed_nurse. **Not** lab/pathology/radiology/pharmacy/phlebotomy |
| D4 | Section the caller may not see | **Omit the key** (not `null`/empty), and don't run its query |
| Defaults | Remove the synthetic `recent_activity` fallback (W-4); counts-only sections stay open to every member |

## Access model

Permissions are read from `request.auth.permissions` (effective set: role grants + per-user overrides). Granular codes are used on purpose: the coarse `RCM_ACCESS_READ` is also granted by `rcm:preauth:read`, which doctors hold.

| Flag | Allowed when caller has | Sections / fields |
|------|------------------------|-------------------|
| `finance` | `rcm:invoices:read` **or** `rcm:claims:read` | `revenue`, `revenue_claims_overview`, `payment_methods`, `department_revenue`, `claims_radar`, `alert`, `metrics.total_revenue_amount`, `kpi_trends.revenue`, `kpi_trends.claims` |
| `executive` | `platform:analytics:read` | `recent_activity`, `alerts_list` |
| `schedule` | `frontdesk:appointments:read` **or** `clinical:consultations:read` | `upcoming_schedule` |
| `staffRoster` | `frontdesk:appointments:read` | `doctor_workload` |
| *(always)* | any member | `range`, `hospital_name`, `facility_tier`, `metrics` counts, `visit_queue`, `capacity`, `investigations`, `flow_overview`, `live_queues`, `kpi_trends.patients/visits` |

Expected result per role (from the live permission tables):

| Role | finance | executive | schedule | staffRoster | Own dashboard still complete? |
|------|:--:|:--:|:--:|:--:|---|
| hospital_admin / provider_admin / platform_admin | ✔ | ✔ | ✔ | ✔ | yes (executive view) |
| biller | ✔ | – | – | – | yes (uses revenue, payment methods, department revenue, claims radar) |
| receptionist | ✔ | – | ✔ | ✔ | yes (front desk: doctor roster, schedule, capacity) |
| doctor, clinician, ed_doctor, NP, PA | – | – | ✔ | – | yes (uses schedule, investigations, flow) |
| nurse, ed_nurse | – | – | ✔ | – | yes (queues/flow only; receives schedule but UI doesn't render it) |
| lab_tech, pathologist, radiology, pharmacist, phlebotomist | – | – | – | – | yes (investigations only) |

Consumer check (frontend grep): `recentActivity`, `alertsList`, `revenueClaimsOverview`, `kpiTrends` → executive view only (`index.tsx`); `paymentMethods`, `departmentRevenue`, `claimsRadar`, `revenue` → biller + executive; `doctorWorkload` → front desk + executive; `upcomingSchedule` → front desk + doctor + executive. `KpiSparklineCards` is used only by the executive view. `alert` is not read by any page.

## Rules and specs applied

- `backend-coding-rules.md` §2.1–2.3 (controller thin, service holds logic, org-scoped), §3.3 (response schemas), §5 (arrow functions, constants in `*.constants.ts`, no raw strings), §1.5 (types in `*.types.ts`).
- `his-implement-before-code.mdc`: constants for permission codes (`PERMISSION_CODE.*` already exist: `RCM_INVOICES_READ`, `RCM_CLAIMS_READ`, `FRONTDESK_APPOINTMENTS_READ`, `CLINICAL_CONSULTATIONS_READ`, `PLATFORM_ANALYTICS_READ`).
- Foundation specs gate: **no table, column, status, price or payer logic changes**; revenue figures are only hidden or shown, never recalculated, so UNFUCK / billing-status specs are not affected.
- No migration, no new permission, no seed change.

## Implementation steps

**Backend (`backend/src/modules/platform/dashboard/`)**
1. `dashboard.constants.ts` — `DASHBOARD_ACCESS_PERMISSIONS` map (flag → permission codes, any-of) using `PERMISSION_CODE`.
2. `dashboard.types.ts` — `DashboardAccess` type; make gated response fields optional (`metrics.total_revenue_amount`, `revenue`, `claims_radar`, `revenue_claims_overview`, `payment_methods`, `department_revenue`, `alert`, `recent_activity`, `alerts_list`, `upcoming_schedule`, `doctor_workload`, `kpi_trends.revenue/claims`).
3. `helpers/access.ts` (new) — pure arrow functions: `buildDashboardAccess(permissions)` and `applyDashboardAccess(stats, access)` (strips keys; final safety net).
4. `dashboard.controller.ts` — read `request.auth.permissions`, build access, pass to service; replace `console.error` with the shared `logger` (W-5), log once.
5. `dashboard.service.ts` / `helpers/statsPipeline.ts` — accept `access`; for denied groups skip the corresponding queries (finance queries, audit feed + patient join, upcoming appointments + patient join, doctor workload) by substituting typed empty results; then call `applyDashboardAccess`. If any query turns out not to be null-safe, keep the query and rely on step 3 only (documented in the PR).
6. `statsPipeline.ts` — delete the synthetic domain-enrichment fallback for `recent_activity` (W-4); real audit rows only.
7. `dashboard.schema.ts` — relax the `required` lists for the gated fields so omitted keys serialise (response schema stays for success + 4xx/5xx).

**Frontend**
8. `src/types/dashboard.ts` — mirror the optional fields; fix TS errors by `?.` / safe defaults in the executive, biller, front desk and doctor views (no UI change).

**Tests**
9. Unit (`access.test.ts`): table-driven `buildDashboardAccess` for every role in the matrix above using the real permission sets; `applyDashboardAccess` removes exactly the listed keys and keeps the rest.
10. Controller/service test: permissions from `request.auth` reach the pipeline; no `console.*`.
11. Integration (`platform-org-rbac.integration.test.ts`, dashboard block): per-role responses have exactly the expected key sets (biller has revenue but no `recent_activity`; nurse has neither; admin has all).
12. Pipeline test: for a denied caller, patient-joined queries (audit feed, upcoming appointments) are not executed (spy on `db.select`).
13. Frontend: existing station tests keep passing; add a fixture with only the sections each role receives to prove each view renders.

**Verification (same bar as C-1)**
14. `npm run build`, `npx tsc -b`, `npm run lint`, full backend + frontend suites; mutation check (revert gating → new tests fail).
15. Live on the Docker stack with the seeded users: `lab.tech`, `opd.nurse`, `doctor` (`opd.doctor@flowmd.dev`), `receptionist` (`debug@flowmd.ai`), `biller@flowmd.dev`, `admin@flowmd.ai` — assert the key matrix above and that `lab.tech` / `opd.nurse` no longer receive revenue figures or patient names.
16. Update the review report: C-2 status with evidence.

## Out of scope

Dashboard result caching (W-8 remainder), typing `recent_activity.details` (W-6), splitting into per-station endpoints, masking patient names to initials for clinical (non-front-desk) viewers, a dedicated finance permission.

## Risks / notes

- **Contract change:** gated sections are omitted. The endpoint is introduced in this same PR, so there are no existing consumers.
- **D3 exposure:** nurses and ED nurses (and all doctors) receive `upcoming_schedule` with patient name + appointment reason although the nurse view does not render it. Follow-up option: mask to initials unless `frontdesk:appointments:read`.
- Per-user permission overrides are honoured because `request.auth.permissions` is the effective set; deny overrides therefore also hide sections.
- The receptionist seeing revenue totals is a deliberate D1 choice; revisit if product wants tighter rules.

## Files expected to change

Backend: `dashboard.constants.ts`, `dashboard.types.ts`, `dashboard.controller.ts`, `dashboard.service.ts`, `dashboard.schema.ts`, `helpers/statsPipeline.ts`, new `helpers/access.ts`, tests under `dashboard/__tests__/` and `__tests__/integration/platform-org-rbac.integration.test.ts`.
Frontend: `src/types/dashboard.ts` and the dashboard views that read gated fields.

## Approval

**Status: APPROVED by the author on 2026-12-09 and implemented** (decisions D1–D7 as recommended).
