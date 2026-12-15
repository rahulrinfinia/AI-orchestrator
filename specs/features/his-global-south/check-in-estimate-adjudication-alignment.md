# Check-in estimate ↔ billing adjudication alignment (CE-2)

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Type** | Bug fix / alignment (behavior change — estimates match receipts) |
| **Related** | Registration check-in billing, `PatientCheckInDialog`, OPD prepaid due |
| **Prerequisite context** | CE-1 removed the optimistic “contracted plan ⇒ consult patientDue=0” fallback in `resolveConsultationEstimate` when no `plan_benefits` row exists. **This plan is CE-2 only** — deeper parity with billing. |

## Problem statement

Two code paths still diverge after CE-1:

1. **Estimate** (`consultEstimate.service.ts`) uses a **narrow** benefit lookup (`plan_id` + `service_code` / `service_catalog_id` on `plan_benefits`) and **does not** run enrollment, referral, waiting period, facility network, limits, or self-pay detection.
2. **Billing** (`adjudication.ts` → `assessCoverage` / `resolveBenefitRow`) uses **catalog FK-first** matching, patient `patient_coverage`, and full gate chain before setting `patient_amount` / `claimed_amount`.

Symptoms:

- Registration (plan-only API) can still disagree with post-check-in receipt when benefit is tied by **catalog id** but hospital **service_code** on the receipt line differs from plan benefit `service_code`.
- Check-in dialog (patient-scoped API) can show **cashless copay** while receipt adjudication applies **referral / waiting period / NOT_ENROLLED** and charges full patient pay.
- UI copy keyed off insurer type (SHA/national) rather than adjudication outcome.

## Goals

| # | Goal | Success criterion |
|---|------|-------------------|
| **CE-2a** | When **`patientId`** is known, estimate **patientDue / claimAmount** match what **`assessCoverage(..., context: 'billing')`** would produce for the same org, patient, service code/catalog, and gross (unit price). | Integration test: patient + plan + line → estimate API equals adjudication split ± rounding. |
| **CE-2b** | When only **`insurerPlanId`** is known (pre-registration), benefit resolution uses the **same row-matching rules** as `resolveBenefitRow` (catalog join path, retired code filter, FK columns where applicable) — **without** inventing coverage gates that need a patient. | Unit tests: benefit matched by `service_catalog_id` only; no match when code differs but billing would match via catalog. |

## Non-goals

- Changing adjudication rules themselves (referral policy, NOT_ENROLLED semantics).
- Replacing `lineExpectedDueSql` or prepaid/postpaid payment timing.
- Payer catalog UI or seed data for CBHI (separate ops/data task).
- Full check-in dialog UX redesign (only amounts/flags driven by aligned API).

## Current architecture (reference)

```text
Registration (no patient yet)
  GET …/check-in-estimate?planId=&category=
    → resolveCheckInEstimate(org, planId)
    → getPlanRegFeeEstimate + resolveConsultationEstimate (plan-only)

Check-in dialog (patient selected)
  GET …/patients/:id/consultation-estimate?category=
    → resolveConsultationEstimate(org, patientId)  // plan from coverage

Check-in commit
  checkIn.orchestrator → resolveCheckInEstimate → initializeCheckInReceipt
    → addReceiptItem → adjudicateReceiptLine / assessCoverage (authoritative)
```

**Gap:** Middle and bottom layers should share adjudication semantics when patient exists; top layer should share benefit **resolution** with bottom when only plan is known.

---

## CE-2a — Use `assessCoverage` when `patientId` is present

### Design

Introduce a single internal helper (name TBD), e.g. `estimateLineSplitFromCoverage`, in `backend/src/modules/rcm/shared/consultEstimate/` (or re-export from `adjudication.ts` if circular imports allow):

```text
Input:  organizationId, patientId, serviceCode, serviceCatalogId?, grossAmount, visitId? (optional)
Output: { patientDue, claimAmount, covered, blockReason?, flagged? }
Logic:  assessment = await assessCoverage({ ...params, context: 'billing', grossAmount })
        patientDue  = assessment.patientAmount
        claimAmount = assessment.claimedAmount
```

**Rules:**

- Use **`context: 'billing'`** so estimate matches receipt (not clinical “flagged but show covered”).
- **`visitId`**: pass when check-in estimate runs **after** visit shell exists; omit on check-in **dialog** preview (document known delta: referral gate may differ pre/post visit — see Open questions).
- Do **not** re-run price resolution inside adjudication; pass **`grossAmount`** from existing `resolveConsultationFee` / `resolveCatalogItemPrice` (SSOT remains rate card).

### API / call-site changes

| Call site | Change |
|-----------|--------|
| `resolveConsultationEstimate` | If `input.patientId` → after unit price resolved, call helper instead of inline `plan_benefits` select + `resolveCostSharing`. |
| `getPlanRegFeeEstimate` | Add optional `patientId`; if set, REG-FEE split via same helper. |
| `resolveCheckInEstimate` | Accept optional `patientId`; pass through to reg + consult. |
| `GET /api/frontdesk/patients/:id/consultation-estimate` | Already has patient — ensure handler passes `patientId` (verify today). |
| `GET …/check-in-estimate` | Optional query `patientId` for “complete registration” flow when provisional patient exists (optional slice). |
| `checkIn.orchestrator` | Pass `patientId` into `resolveCheckInEstimate` so receipt shell uses same numbers as UI (optional hardening; receipt still adjudicates on add). |

### Response shape (optional but recommended)

Extend consultation (and reg if needed) estimate DTO with advisory fields for UI:

- `coverageBlockReason` (from `COVERAGE_BLOCK_REASON` when patient pays full tariff)
- `covered: boolean` (mirror reg fee)

Frontend: drive copy from these fields instead of `isNationalScheme` alone (`PatientRegister.tsx`, `PatientCheckInDialog.tsx`).

### Tests

| Layer | Case |
|-------|------|
| Unit | Mock `assessCoverage` → estimate returns same split. |
| Unit | `assessCoverage` returns NOT_ENROLLED → full patient due, zero claim. |
| Integration | Seed patient_coverage + plan benefit + receipt path; compare patient consult estimate endpoint vs adjudicate on same code. |
| Integration | Referral required, no referral → billing full patient; estimate matches when `context: 'billing'`. |

### Files (expected touch)

- `backend/src/modules/rcm/shared/consultEstimate/consultEstimate.service.ts`
- `backend/src/modules/rcm/shared/consultEstimate/consultEstimate.types.ts`
- `backend/src/modules/rcm/shared/adjudication.ts` (export helper or move shared mapper)
- `backend/src/modules/orchestration/checkIn.orchestrator.ts`
- `backend/src/modules/frontdesk/patients/*` (consultation-estimate handler)
- `backend/src/modules/payerCatalog/payerCatalog.controller.ts` (+ schema if new query params)
- `src/pages/patients/PatientRegister.tsx`, `src/components/encounters/PatientCheckInDialog.tsx` (consume flags)
- OpenAPI / frontend service types if DTO extended

---

## CE-2b — Plan-only benefit lookup via `resolveBenefitRow` rules

### Design

Today `resolveConsultationEstimate` / `getPlanRegFeeEstimate` query `plan_benefits` directly. **`resolveBenefitRow` is private** and always loads plan from **patient** coverage.

**Option A (recommended):** Extract **`resolvePlanBenefitForService`** from `adjudication.ts`:

```text
Input:  planId, serviceCode?, serviceCatalogId?, lab/rad/product FKs?
Output: same as resolveBenefitRow benefit half (BenefitRow | null)
```

- Reuse catalog join branch (lines ~199–227 in `adjudication.ts`), FK-first paths, retired-code SQL.
- **`resolveBenefitRow`** becomes: load coverage → planId → call shared resolver.
- **Plan-only estimate:** `planId` from argument + `serviceCode` / `serviceCatalogId` from fee resolver → shared resolver → if benefit && covered → `resolveCostSharing`; else full patient (CE-1 behavior).

**Option B:** Duplicate query logic in consultEstimate (reject — drift risk).

### Self-pay / no patient

Plan-only path **must not** call patient enrollment checks. Only benefit row + cost sharing. Gates (referral, waiting) apply only in CE-2a when `patientId` present.

### Tests

| Case | Expected |
|------|----------|
| Benefit row: `service_catalog_id` = X, `service_code` null; receipt line code `CONSULT-NEW`, catalog X | Plan-only estimate finds benefit (today: miss). |
| Benefit row: code `CBHI-OUT-001` only; hospital line `CONSULT-NEW` | No benefit → full patient (estimate = billing). |
| Benefit `covered: false` | Full patient both paths. |

### Files

- `backend/src/modules/rcm/shared/adjudication.ts` (extract shared resolver)
- `backend/src/modules/rcm/shared/consultEstimate/consultEstimate.service.ts`
- `backend/src/modules/rcm/shared/consultEstimate/__tests__/…` (+ adjudication unit tests if resolver moved)

---

## Suggested implementation slices

| Slice | Scope | PR size |
|-------|--------|---------|
| **CE-2b-1** | Extract `resolvePlanBenefitForService`; wire plan-only estimate; tests for catalog-id match | S |
| **CE-2a-1** | `estimateLineSplitFromCoverage` + patient consult estimate + check-in dialog | M |
| **CE-2a-2** | REG-FEE + full `resolveCheckInEstimate(patientId)` + orchestrator | S |
| **CE-2a-3** | DTO flags + registration/check-in UI copy from API | S |
| **CE-2a-4** (optional) | `check-in-estimate?patientId=` for completion registration | XS |

Implement in order **2b-1 → 2a-1 → 2a-2 → 2a-3** so plan-only registration improves before patient gates.

---

## Validation (before merge)

```bash
# backend
cd projects/his-global-south/backend
npm run build
npm test -- --run src/modules/rcm/shared/consultEstimate
npm test -- --run src/modules/rcm/__tests__/initializeCheckInReceipt.test.ts
# add/run new integration test file when implemented

# frontend
cd projects/his-global-south
npm run lint
npx tsc -b
```

Manual QA:

1. Plan without `REG-FEE` / `CONSULT-NEW` benefits → registration **and** collect show same patient due.
2. Plan with benefits + copay → estimate = receipt after check-in.
3. Patient with referral-required benefit, no referral → estimate (with patientId) shows full patient, not cashless.

---

## Open questions (resolve at approval)

1. **Pre-visit check-in dialog:** Referral gate needs visit/referral context. Show **best-effort** (no visitId) with disclaimer, or hide cashless until visit created?
2. **Clinical vs billing context** on estimate API for flagged cases (e.g. waiting period): always billing for money; optional `?context=clinical` for order UI later?
3. **Performance:** Two adjudication-grade DB round-trips per estimate acceptable, or cache assessCoverage per (patient, code) for 30s on frontend only?

---

## Rollback

Revert CE-2 commits; CE-1 fallback removal stays independent. No migrations.

---

## Approval

**Do not implement until approved.**

| Role | Name | Date | Decision |
|------|------|------|----------|
| Product / owner | | | ☐ Approved ☐ Changes requested |
| Engineering | | | ☐ Approved ☐ Changes requested |

**Approval notes:**

- (constraints, answers to open questions)
