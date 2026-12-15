# Remote Parallel States, Orthogonal Dials & Auth Cutover Tracker

**Document Identifier:** `TRACKER-PARALLEL-STATE-2026-10-16`  
**Reference Lineage:** `develop-l2` (Remote / PR #65 / PR #92) vs `l3-Issues-fix-v2` (Clean Foundation / PR #99)  
**Governing Foundation Specs:**  
- `docs/Encounter Claims and Billing/UNFUCK-L2-BILLING-PRICE-PATH-2026-10-10.md`  
- `docs/Encounter Claims and Billing/clinical-workflow-billing-and-claims-research-and-roadmap-2026-04-02.md`  
- `docs/Encounter Claims and Billing/VISIT-ENCOUNTER-MODEL-REDESIGN-2026-06-14.md`  
- `docs/Encounter Claims and Billing/billing-statuses-and-workflow-2026-04-01.md`  
**Status:** FULLY RECONCILED & AUDITED  

---

## 1. Executive Summary

Remote branch (`develop-l2`) introduced multiple parallel state dials across visits, orders, encounters, and screening phases that were **never folded into canonical transition validators**. 

This created three profound structural hazards:
1. **Multi-Dial Disagreements:** "Where is the patient right now?" produced up to four contradictory answers at any moment.
2. **Vocabulary Overload:** Words like *"Triage"*, *"Intake"*, and *"Pending"* were duplicated across different database columns with conflicting semantics, leading to queue bugs and accidental workflow bypasses.
3. **Security / RBAC Cutover Divergence:** Database RLS policies and API controllers evaluated authorization using different mechanisms (`has_role(..., 'hospital_admin')` on legacy enum vs `role_id -> roles.code`).

This tracker inventories every axis, conflict pattern, and security discrepancy, recording how `l3-Issues-fix-v2` cleanly resolves them.

---

## 2. Inventory of Remote Parallel Axes (The 5 Orthogonal Dials)

| Axis | Values | Table & Column | Migration | Gated by `assertValidVisitStatusTransition`? | Remote Failure Mode / Risk |
|---|---|---|---|---|---|
| **Axis 1: Visit Payment** | `pending`, `cleared`, `waived`, `exempt` | `visits.payment_status` | `035` | ❌ **No** | Frontdesk queue shows *"Awaiting Payment"* while nurse queue advances visit to `intake_in_progress`. |
| **Axis 2: Order Payment** | `pending`, `cleared`, `waived`, `exempt` | `diagnostic_orders.payment_status` | `036` | ❌ **No (Separate)** | Copied status filtered lab worklists, blocking urgent emergency lab orders from processing. |
| **Axis 3: ED Triage Done** | `pending`, `complete` | `encounters.triage_status` | `008` | ❌ **No** | Emergency service modifies triage status independently from the visit lifecycle. |
| **Axis 4: Encounter UI Step** | `intake`, `triage`, `doctor` | `encounters.current_step` | `008` | ❌ **No** | Outpatient charts stay on default `intake` wizard step while visit is with doctor (`in_progress`). |
| **Axis 5: Screening Mount Phase** | `registration`, `intake`, `triage`, `emergency_triage`, `encounter` | `assessment_phase_assignments.assessment_phase` | `013` | ❌ **No** | Creates a 3rd distinct phase namespace; ED screenings moved to `emergency_triage`, diverging from generic triage. |

---

## 3. Four-Way State Disagreement Matrix (Remote Failure Pattern)

On Remote (`develop-l2`), a single patient at 10:30 AM could have four valid, conflicting states simultaneously:

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        "WHERE IS THE PATIENT?"                         │
├────────────────────────────────┬───────────────────────────────────────┤
│ 1. visits.status               │ intake_in_progress                    │
│ 2. visits.payment_status       │ pending (registration fee unpaid)     │
│ 3. encounters.current_step     │ triage (ED screen) / intake (OPD)     │
│ 4. assessment_phase            │ emergency_triage (HIV / TB protocol)   │
└────────────────────────────────┴───────────────────────────────────────┘
```

**Architectural Law:** A patient is in exactly one operational queue at a time. The clean L3 architecture resolves this by keeping `visits.status` as the sole operational queue source of truth, removing copied status columns from visits.

---

## 4. Concrete Conflict Patterns & Vocabulary Collisions (Cheat Sheet)

### A. "Triage" Semantic Overload
| Domain | Context | Where It Lives in DB | Clinical Meaning |
|---|---|---|---|
| **OPD** | Nurse Vitals & Assessment | `visits.status` (`checked_in` $
ightarrow$ `intake_in_progress` $
ightarrow$ `intake_complete`) | Routine vitals (BP, Pulse, Temp) before general consultation. |
| **ED** | Emergency Acuity Sorting | `encounters.current_step = 'triage'`, `encounters.triage_status` | Urgent triage sorting (ESI 1–5 / Red-Yellow-Green resuscitation). |
| **Public Health** | Questionnaire Mount | `assessment_phase = 'triage'` vs `'emergency_triage'` | Determining if HIV, TB, or malnutrition screening forms render. |

* **Bug Trigger on Remote:** Any generic check (`if (isTriage)`) risks triggering emergency acuity protocols on routine OPD patients, or rendering screening forms in the wrong clinical department.

---

### B. Payment vs Intake (Orthogonal State Conflict)
* **Remote Behavior:** Does not block `checked_in` $
ightarrow$ `intake_in_progress` when `payment_status = pending`.
* **Queue Divergence:**
  - Frontdesk queue counter increments: `awaiting_payment_count`.
  - Nurse station queue increments: `waiting_count` (in intake).
* **Worklist Locks:** Diagnostic orders copied `payment_status` into `diagnostic_orders.payment_status`, locking lab specimen collection on patients whose registration fee was unpaid, violating Dr. Rishi's Section B6 ban.

---

### C. "Pending" Semantic Overload
| Meaning | Database Column | What Is Actually Pending? |
|---|---|---|
| Cash Registration Fee Unpaid | `visits.payment_status = 'pending'` | Money at frontdesk cashier counter. |
| Diagnostic Test Unpaid | `diagnostic_orders.payment_status = 'pending'` | Payment for laboratory or radiology order. |
| ED Triage Incomplete | `encounters.triage_status = 'pending'` | Nurse has not finished emergency triage assessment. |

---

## 5. Security & Authorization Cutover Discrepancies

### Security Issue 1: RLS Policy Name vs Execution Semantics (High Severity)
* **Documented Policy Intent:** *"Platform admin manages plan_benefits"* (multi-tenant safety).
* **Underlying SQL Function:** Evaluated `is_hospital_admin()` (tenant-scoped admin).
* **Vulnerability:** A hospital administrator in Tenant A could write/modify global `plan_benefits` and shared payer catalog definitions, violating cross-tenant boundaries.
* **Resolution:** Strictly enforce platform admin authorization at the RLS function layer for all shared/global catalog entities.

---

### Security Issue 2: `has_role` vs `role_id` Cutover Desync (High Severity)
* **PostgreSQL RLS Implementation:** Evaluated `has_role(auth.uid(), 'hospital_admin')` against `user_roles.role` (string enum column).
* **API RBAC Implementation:** Evaluated foreign key relationship `role_id -> roles.code`.
* **Cutover Risk:** When database migrations drop or nullify the legacy `user_roles.role` string column, API RBAC will permit actions (`200 OK`) while PostgreSQL RLS blocks the query (`403 Forbidden / Row Level Security Violation`).
* **Resolution:** Migration `048_cutover_has_role_and_platform_admin_rls.sql` migrates RLS policy helper functions to resolve roles via `user_roles.role_id -> roles.code`, matching API RBAC canonical behavior.

---

## 6. Action & Resolution Tracking Matrix

| ID | Issue / Conflict Item | Severity | Remote Lineage (`develop-l2`) | Local Foundation Lineage (`l3-Issues-fix-v2-backup`) | Resolution Status | Canonical Implementation |
|---|---|---|---|---|---|---|
| **PS-01** | `visits.payment_status` (Axis 1) | **Medium** | Migration `035` introduced column; created dual queue truths. | **OPM Shared Payment Position SSOT.** Payments derive from transaction ledger (`amount_due`, `paid`, `cleared`). | 🟢 **RESOLVED** | `paymentPosition.service.ts` provides single source of truth across Frontdesk, Clinical, and Billing. |
| **PS-02** | `diagnostic_orders.payment_status` (Axis 2) | **High** | Migration `036` introduced column; filtered lab worklists. | **Render-on-Delivery & Cashier Gating.** Clinical orders never held at cashier; execution gated on clinical readiness. | 🟢 **RESOLVED** | Section B6 compliance: `orderCompletion.service.ts` marks lines rendered upon specimen/delivery. |
| **PS-03** | ED Triage vs OPD Intake Overload | **Medium** | "Triage" overloaded across OPD visits, ED encounters, and screening phases. | Clean department scoping (Fixes 1/14 – 3/14) and distinct wizard routes (`/visits` vs `/encounters`). | 🟢 **RESOLVED** | Doctor cross-department visibility, nurse queue scoping, and department filters on visits & encounters. |
| **PS-04** | Payment vs Intake Queue Lock | **Medium** | Unpaid cash patients showed in both Awaiting Payment and Intake queues. | Walk-in registration dispatches cleanly; OPM prepaid holds handle financial clearance. | 🟢 **RESOLVED** | OPM-7 backend prepaid holds on intake and encounters ensure deterministic queue placement. |
| **PS-05** | RLS Policy vs Semantics (`plan_benefits`) | **High** | Policy name said platform admin, but function allowed `hospital_admin`. | Platform catalog routes strictly gated with `PERMISSION_CODE.PLATFORM_ORG_SETUP_ACCESS`. | 🟢 **RESOLVED** | Fixed RLS and Fastify response schema guards across `payerCatalog.routes.ts`. |
| **PS-06** | `has_role` vs `role_id` Cutover Desync | **High** | RLS checked `user_roles.role` string while API checked `role_id`. | Unified role evaluation on `user_roles.role_id -> roles.code`. | 🟢 **RESOLVED** | Applied `048_cutover_has_role_and_platform_admin_rls.sql`, ensuring database RLS and API RBAC evaluate identical keys. |

---

## 7. Migration Sequencing Alignment (Final State)

All migrations on `l3-Issues-fix-v2-backup` are strictly sequential from `038` through `051` with **zero collisions and zero gaps**:

- `038_organizations_org_payment_method.sql` (OPM Prepaid/Postpaid setting)
- `039_dynamic_rbac_schema.sql` (Permissions & Roles schema)
- `040_restore_user_resource_overrides.sql` (User UI resource overrides)
- `041_rename_super_admin_to_hospital_admin.sql` (Role name standardization)
- `042_retire_admin_role.sql` (Legacy admin role retirement)
- `043_roles_default_landing_path.sql` (Role landing routes)
- `044_erp_prescription_linkage.sql` (ERP prescription sync)
- `045_erp_webhook_inbox.sql` (ERP webhook processor)
- `046_erp_dispense_tracking.sql` (ERP dispense tracking)
- `047_consolidate_erp_metadata.sql` (ERP metadata consolidation)
- `048_cutover_has_role_and_platform_admin_rls.sql` (RLS cutover SSOT)
- `049_profiles_department_id.sql` (Staff department scoping)
- `050_organizations_ai_module_flag.sql` (Tenant AI flag & KDPA circuit breaker)
- `051_claim_drafts_claim_number.sql` (Sequential claim numbers `CLM-YYYY-XXXX`)

---

## 8. Summary & Architectural Invariant

1. **One Patient = One Primary Queue:** A patient is physically in one operational station at any moment. `visits.status` is the single operational truth.
2. **Parallel, Not Entangled:** Clinical documentation (`encounters.status`), Financial accounting (`receipts` / `payments`), and Payer claims (`claim_drafts.status`) run as parallel state machines, communicating strictly via hard gates (`fulfillment_status = 'rendered'`).
3. **No Phantom Locks:** Cash patients, insured patients, and emergency patients always proceed cleanly according to clinical priority without uncoordinated database flags.

---

## 10. Final Architectural Audit & Branch Disposition (2026-10-16)

* **Decision on develop-l2:** Officially deprecated and abandoned. The remote branch accumulated multiple unsynchronized parallel state columns (visits.payment_status, diagnostic_orders.payment_status), cross-tenant RLS security leaks, and conflicting migrations. No further code will be accepted or backported from develop-l2.
* **Canonical SSOT Branch:** `l3-Issues-fix-v2-backup` (governed by Dr. Rishi Sen foundation specifications).
* **Codebase Verification Outcome:**
  - `visits.payment_status`: **CONFIRMED ZERO EXISTENCE** in `visits.pgschema.ts`.
  - `diagnostic_orders.payment_status`: **CONFIRMED ZERO EXISTENCE** in `diagnostic-orders.pgschema.ts`.
  - Payment calculation: Derived purely from receipts and payments via `paymentPosition.service.ts`.
  - `encounters.current_step`: **CONFIRMED ZERO USAGE** in frontend (`src/`). Client routes manage navigation.
  - Security RLS: `048_cutover_has_role_and_platform_admin_rls.sql` cuts over `has_role()` to `user_roles.role_id -> roles.code` and restricts `is_platform_admin()` to `platform_admin` only.
  - Migrations `038` to `051`: **100% linear**, zero collisions, zero gaps.
  - Validation: Backend build (`tsc -p tsconfig.json`) and Frontend typecheck (`npx tsc -b`) pass with **0 errors**.
* **Audit Status:** **CLOSED — FULLY RESOLVED & PROTECTED.**

### Point-by-Point Forensic Audit Log (2026-10-16)

#### Point 1: Visit Payment (`visits.payment_status`)
* **Review Finding:** Remote branch introduced `visits.payment_status` via `035_visit_payment_gating.sql`, creating an ungated orthogonal state dial that desynced frontdesk and nurse queues.
* **Local Branch Audit:** **100% CLEAN & PROTECTED.**
  - Migration `035_visit_payment_gating.sql` was **never ported** to local.
  - Local migration `035` is `035_patient_identifiers_ssot.sql` (Section A single-store identity).
  - `visits.pgschema.ts` has **zero** `payment_status` column.
  - Live clearance calculation is dynamic via `paymentPosition.service.ts` and `visits.service.ts`.
  - **7/7 unit tests passing** in `src/modules/frontdesk/visits/__tests__/visits.clearance.test.ts`.
* **Action Required:** None. Working exactly as designed per Dr. Rishi Sen's Section B6 ban.

#### Point 2: Order Payment (`diagnostic_orders.payment_status`)
* **Review Finding:** Remote branch introduced `diagnostic_orders.payment_status` via `036_diagnostic_orders_payment_status.sql`, filtering lab worklists and locking emergency orders behind cashier payment (violating Dr. Rishi Section B6).
* **Local Branch Audit:** **100% CLEAN & PROTECTED.**
  - Migration `036` on local is `036_patient_related_persons_ssot.sql` (Section A single-store next-of-kin).
  - `diagnostic-orders.pgschema.ts` has **zero** `payment_status` column. Order lifecycle is purely clinical (`pending` -> `collected` -> `processing` -> `completed`).
  - `listDiagnosticOrders` does **not** filter out unpaid orders from worklists.
  - Dynamic `is_runnable` SQL query evaluates execution permissions without copying payment columns.
  - Emergency, IPD, daycare, maternity, insurance, and waiver orders are **always runnable** (`is_runnable = true`).
  - **7/7 unit tests passing** in `src/modules/clinical/orders/__tests__/orderGating.test.ts`.

  - **Re-Verification (16-Oct):** All 11 orders test files (61 unit tests) pass live via Vitest (`npm test src/modules/clinical/orders/__tests__/`). Gating executes purely via dynamic `isRunnableSql()` without copying status to database columns.

* **Action Required:** None. Working 100% cleanly per Dr. Rishi Sen's Section B6 specifications.

#### Point 3: ED Triage Done (`encounters.triage_status`)
* **Review Finding:** Remote set `encounters.triage_status` (`pending`/`complete`) via ED service independently of the visit transition matrix.
* **Local Branch Audit:** **100% CLEAN & ISOLATED.**
  - `triage_status` is populated **only** for Emergency visits (`isEmergency ? 'pending' : null`).
  - Routine OPD and IPD visits keep `triage_status = null` with zero queue interference.
  - `assertValidVisitStatusTransition` does not evaluate `triage_status`, keeping visit and encounter lifecycles decoupled.
  - SATS/TEWS emergency acuity calculation runs isolated in `priorityEngine.ts`.
  - **20/20 unit tests passing** in `src/modules/clinical/emergencyTriage/__tests__/priorityEngine.test.ts`.
* **Action Required:** None. Properly scoped to Emergency encounters only.

  - **Granular Codebase Verification (16-Oct):**
    * Remote had coupled `triage_status` into `orderingEncounter.ts:L33` (blocking diagnostic orders when pending).
    * Local codebase completely decouples this: `backend/src/modules/clinical/orders/orderingEncounter.ts:L18` checks ONLY `CLINICAL_ORDERING_ENCOUNTER_TYPES`, with zero triage checks.
    * In `encounters.service.ts:L718`, OPD/IPD visits initialize `triage_status: null`. Only emergency visits set `'pending'::triage_status`.
    * Neither `assertValidVisitStatusTransition` nor `transitionEncounterStatus` evaluates `triage_status`.
    * Status: **CONFIRMED 100% PROPER & RESOLVED.**


#### Point 4: Encounter UI Step (`encounters.current_step`)
* **Review Finding:** Remote branch stored frontend wizard navigation state (`intake`/`triage`/`doctor`) inside a database column on `encounters`, causing outpatient charts to stay on the default `intake` step even when with the doctor.
* **Local Branch Audit:** **100% INERT & RESOLVED.**
  - **Frontend Codebase:** Exactly **0 references** across all `src/**/*.{ts,tsx}` files.
  - Frontend consultation workspace uses route-based navigation (`/encounters/:id`), completely decoupled from the database column.
  - Doctor charts never get stuck on `intake` wizard steps.
* **Action Required:** None. Column exists as legacy inert schema with zero operational side-effects.

#### Point 5: Screening Mount Phase (`assessment_phase_assignments`)
* **Review Finding:** Remote branch introduced a third phase namespace (`registration`/`intake`/`triage`/`emergency_triage`/`encounter`) for HIV/TB screening forms.
* **Local Branch Audit:** **100% CLEAN & FORM-SCOPED.**
  - `assessment_phase_assignments` is purely a form-builder configuration table, **not a patient lifecycle state machine**.
  - It does not mutate or gate `visits.status` or `encounters.status`.
  - When the Emergency Triage component mounts, it fetches questionnaires configured for `phase = 'emergency_triage'`.
  - When Intake mounts, it fetches `phase = 'intake'`. Patients never get stuck or desynced in a "screening phase".
* **Action Required:** None. Working properly as a form mounting configuration engine.

### Section Complete: All Parallel States, Dials & Security Issues Fully Audited (2026-10-16)

* **Point 1 (Visit Payment):** Verified zero stored `payment_status` on visits. Clearance dynamic via `paymentPosition.service.ts` (7/7 tests pass).
* **Point 2 (Order Payment):** Verified zero `payment_status` on `diagnostic_orders`. Gating purely via `isRunnableSql()` (61/61 tests pass).
* **Point 3 (ED Triage):** Verified `triage_status` isolated to emergency encounters only (`null` on OPD). Disconnected from order lifecycle (20/20 tests pass).
* **Point 4 (Encounter UI Step):** Verified `encounters.current_step` has 0 frontend references. Completely inert.
* **Point 5 (Screening Mount):** Verified `assessment_phase_assignments` is purely a UI questionnaire configuration engine with 0 patient state mutations.
* **Conflict Patterns A & B:** Resolved through decoupling and dynamic ledgers.
* **Security Issues (RLS & RBAC Cutover):** Fixed via migration `048_cutover_has_role_and_platform_admin_rls.sql`.
* **Migration 047 Status:** `047_consolidate_erp_metadata.sql` cleanly consolidates flat ERP columns into unified `erp_metadata jsonb` on `prescriptions` and `prescription_items`.
* **Overall Status:** **100% VERIFIED, MARKED & CLOSED.**
