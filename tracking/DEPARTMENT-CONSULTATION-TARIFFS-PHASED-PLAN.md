# Phased Implementation Plan: Pure Platform-Domain Department Consultation Tariffs

**Author:** Rahul Ranjan (Lead Engineer)  
**Target Branch:** `l3-Issues-fix-v2-backup`  
**Location:** FlowMD / HIS Global South  
**Foundation References:**
- `docs/Encounter Claims and Billing/UNFUCK-L2-BILLING-PRICE-PATH-2026-10-10.md` (Section B Bans & SSOT Rate Card)
- `docs/Encounter Claims and Billing/billing-statuses-and-workflow-2026-04-01.md` (Parallel State Machines)
- `docs/Encounter Claims and Billing/VISIT-ENCOUNTER-MODEL-REDESIGN-2026-06-14.md` (Visit vs Intake vs Encounter)
- `docs/Encounter Claims and Billing/PAYER-MODELLING-INTEGRATION-2026-03-27.md` (Payer, Plan & Benefit Separation)
**Status:** PHASED PLAN CREATED (READY FOR STEP-BY-STEP EXECUTION)  
**Date:** November 10, 2026  

---

## 1. Executive Summary & Objective

When front-desk staff registers or checks in a patient, they select the clinical department (**"Dental Clinic"**, **"Eye Clinic"**, or **"General OPD"**) and the payer plan (**Social Health Authority — POMSF** or **Cash/Self-Pay**).

### Statutory Ground Truth (Official POMSF Matrix: `Revised POMSF Benefits Tariffs Matrix 19.03.2026.xlsx`):
| Department / Clinic Line | Catalog Service Code | Statutory Package | POMSF Tariff (Level 4 Flow Health) | Standard Cash Tariff | Patient Due (POMSF) |
|---|---|---|---|---|---|
| **General OPD & Specialties** (Pediatrics, Med, Ortho, ENT) | `CONSULT-NEW` | General Outpatient (`PMF-12-001`) | **KES 2,500.00** | KES 850.00 | **KES 0.00 (Cashless)** |
| **Dental / Oral Health Clinic** | `CONSULT-DENTAL` | SHA-13 Dental (`SHA-11-008`) | **KES 1,000.00** | KES 1,200.00 | **KES 0.00 (Cashless)** |
| **Eye / Optical Clinic** | `CONSULT-EYE` | SHA-05 Eye Health (`SHA-05-035`) | **KES 1,000.00** | KES 1,200.00 | **KES 0.00 (Cashless)** |
| **Follow-up Review** (Any Clinic) | `CONSULT-FOLLOWUP` | Statutory Free Review | **KES 0.00** | KES 0.00 | **KES 0.00 (Cashless)** |

---

## 2. Audited Architecture Invariants & Guardrails

1. **Pure Platform Domain (Zero Inward Integration Leakage):**
   - Core RCM billing engine queries only the **Platform Domain** (`departments`, `items_master`, `service_catalog`, `item_prices`).
   - Core RCM has **zero imports** from external adapter packages (`hieIntegration`).
2. **Dr. Rishi Sen's Section B4 Compliance ("Department is where the visit happens, not a fee"):**
   - Zero fee or money columns on `departments`.
   - General clinics (`PEDS`, `MED`, `ENT`, `SURG`) share `CONSULT-NEW`.
   - Specialized clinics (`DENTAL`, `EYE`) have distinct catalog services in `service_catalog`.
3. **Follow-Up Statutory Guardrail (Section B4):**
   - If `visitCategory === 'followup'`, the engine strictly resolves `CONSULT-FOLLOWUP` (0.00 rate card line). Department specialized clinic tariffs NEVER override a follow-up visit.
4. **Dr. Rishi Sen's Section B11 Compliance ("Estimate reads the same price function as receipt"):**
   - Check-in estimate, check-in receipt initialization, doctor note sign-off receipt, and fallback invoice all pass the exact same arguments (`departmentId`).
5. **PostgreSQL UUID Safety Guard:**
   - Frontend passes department as either UUID or string name/code. A regex guard prevents PostgreSQL fatal error `invalid input syntax for type uuid`.

---

## 3. Phased Implementation Roadmap

### Phase 1: Database Master Data & Canonical Seed
- [x] **1.1** In `departments` table, insert physical master rows for `DENTAL` (Dental Clinic) and `EYE` (Eye Clinic / Ophthalmology) across both facilities (`Flow Health` and `St. Jude`).
- [x] **1.2** In `backend/src/db/seeds/jubilee-shif-phc-clinical-prices.sql`, add `CONSULT-DENTAL` and `CONSULT-EYE` to `_clinical_codes` and `service_catalog`.
- [x] **1.3** In `item_prices`, configure rate cards:
  - `SHA_POMSF`: `CONSULT-DENTAL` = 1,000.00, `CONSULT-EYE` = 1,000.00
  - `STANDARD`: `CONSULT-DENTAL` = 1,200.00, `CONSULT-EYE` = 1,200.00
- [x] **1.4** In `plan_benefits`, cover `CONSULT-DENTAL` and `CONSULT-EYE` under POMSF (`covered = true`).
- [x] **1.5** Execute seed via `node src/db/seeds-drizzle/run.ts --module=clinical-prices-bulk` and verify rows in DB.

### Phase 2: Safe Core RCM Consultation Resolution Engine
- [x] **2.1** In `backend/src/modules/rcm/shared/handlers.ts` (`resolveConsultationFee`), accept `options?: { targetPriceListId?: string | null; departmentId?: string | null }`.
- [x] **2.2** Implement safe UUID regex check (`/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`).
- [x] **2.3** If `isFollowup`, strictly resolve `CONSULT-FOLLOWUP` (bypassing department specialized tariff).
- [x] **2.4** If not follow-up, lookup department code from `departments` and evaluate candidates:
  - Candidate 1: `CONSULT-${deptCode}` (with `DNTL` $\rightarrow$ `CONSULT-DENTAL`, `OPH` $\rightarrow$ `CONSULT-EYE` aliases)
  - Candidate 2: Tier primary code (`CONSULT-NEW`, `CONSULT-SPECIALIST`, `CONSULT-EMERGENCY`)
  - Candidate 3: Fallback `CONSULT-NEW`
- [x] **2.5** Resolve price via `resolveCatalogItemPrice` and return first valid rate card match.

### Phase 3: Plumbing Callers (Check-In Estimate & Receipt Sync)
- [x] **3.1** In `backend/src/modules/rcm/shared/consultEstimate/consultEstimate.service.ts`:
  - Forward `departmentId: input.departmentId` into `resolveConsultationFee`.
  - Set `resolutionSource = CONSULT_ESTIMATE_RESOLUTION.DEPARTMENT_MAP` when department service matches.
- [x] **3.2** In `backend/src/modules/orchestration/checkIn.orchestrator.ts`:
  - In `checkInPatientWorkflow`, extract `departmentId` from visit result or body and forward it to `resolveCheckInEstimate`.
- [x] **3.3** In `backend/src/modules/rcm/shared/handlers.ts` (`handleEncounterSigned`):
  - In `resolveConsultationFeeForVisit`, query `visits.department_id` and pass it to `resolveConsultationFee`.
- [x] **3.4** In `backend/src/modules/rcm/billing/invoices/invoices.service.ts`:
  - Pass `departmentId: (visit['department_id'] as string | null)` to `resolveConsultationFee`.

### Phase 4: Automated Testing & Validation
- [x] **4.1** Run `npm test -- src/modules/rcm/__tests__/resolveConsultationFee.test.ts`.
- [x] **4.2** Run `npm test -- src/modules/orchestration/__tests__/checkIn.orchestrator.test.ts`.
- [x] **4.3** Run `npm run test:sha-adjudication` (must maintain 40/40 test cases passing 100%).
- [x] **4.4** Verify live test cases:
  - POMSF Dental OPD $\rightarrow$ Tariff KES 1,000, Patient Due KES 0.00
  - POMSF Eye OPD $\rightarrow$ Tariff KES 1,000, Patient Due KES 0.00
  - POMSF General OPD $\rightarrow$ Tariff KES 2,500, Patient Due KES 0.00
  - POMSF Follow-up Dental $\rightarrow$ Tariff KES 0.00, Patient Due KES 0.00
  - Cash Dental OPD $\rightarrow$ Tariff KES 1,200, Patient Due KES 1,200.00
- [x] **4.5** Run `npm run build` in `backend/` and `npx tsc -b` in frontend.

---

## 4. Execution Tracking Log

| Date | Phase | Status | Notes |
|---|---|---|---|
| 2026-11-10 | Plan Setup | Completed | Phased plan created in AI-orchestrator tracking folder. |
| 2026-11-10 | Phase 1: Database Seed | Completed | Physical departments (DENTAL, EYE), service catalog, POMSF tariffs (1000.00), Standard tariffs (1200.00), and plan benefits seeded and verified in DB. |
| 2026-11-10 | Phase 2: Safe Core RCM Engine | Completed | Implemented resolveConsultationFee with safe UUID regex, department candidate lookup, follow-up precedence, and verified with unit tests (5/5 passed). |
| 2026-11-10 | Phase 3: Plumbing Callers | Completed | Forwarded departmentId in consultEstimate.service.ts, checkIn.orchestrator.ts, handleEncounterSigned in handlers.ts, and invoices.service.ts for B11 invariance. |
| 2026-11-10 | Phase 4: Validation | Completed | 40/40 SHA adjudication use cases passed 100%, 14/14 RCM test suites passed, live check-in estimate verified, backend and frontend clean build (0 errors). |
