# Bug fix plan: Visit claim documents — statutory `plan_benefits` not scoped by plan

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Type** | Bug (RCM / statutory evidence gating) |
| **Context** | PR review on `feat/sha-claim-preauth-documents-seed` — `getVisitClaimDocuments` (~L952–970) |
| **Related** | `specs/bugs/his-global-south-visit-claim-documents-stale-billing.md` (void/draft scope — **implemented**) |
| **Code root** | `projects/his-global-south/backend/src/modules/rcm/claims/claims.service.ts` |
| **SSOT** | `backend/src/modules/rcm/shared/benefitResolution.ts` |
| **User impact** | Wrong or inflated `requiredClaimDocuments` / `missingClaimDocuments` → false blocks or wrong SHA checklist on Claims UI |
| **Status** | **Implemented** on `feat/sha-claim-preauth-documents-seed` |

---

## 1. Bug description

**Symptom:** Statutory document requirements (`required_claim_documents` on `plan_benefits`) can be pulled from **the wrong insurer plan** (or from **all plans** that share a `service_code`), not from the plan that actually billed the visit.

**Expected:** Statutory checklist for a visit reflects **the same plan resolution as billing/adjudication** — active patient coverages, COB priority, `plan_id`-scoped benefit rows.

**Actual:** After collecting `lineCodes` and `benefitIds` from claim lines and claimable receipt lines, the service loads `plan_benefits` with:

```text
WHERE active AND (
  id IN (benefitIds)
  OR UPPER(TRIM(service_code)) IN (lineCodes)   -- no plan_id filter
)
```

The **`OR` on `service_code` without `plan_id`** matches **every active** `plan_benefits` row for that code (e.g. SHIF vs ECCIF vs private plan seeds), even on **cash/self-pay** visits or visits where only one plan applied.

---

## 2. Reproduction

### 2.1 Manual (conceptual)

**Preconditions:** Demo DB with two SHA (or two insurer) plans that share the same `service_code` (e.g. `SHA-08-006`) but different `required_claim_documents` (surgery-heavy vs light).

1. Patient with **active coverage on plan A only** (not plan B).
2. Visit with **claimable insurance receipt line** for that code, adjudicated under **plan A** (`plan_benefit_id` set to A’s benefit row, or code-only if legacy).
3. Open Claims → Documents / `GET` visit claim documents.
4. **Bug:** `requiredClaimDocuments` includes documents from **plan B’s** benefit row (e.g. extra theatre / birth notification) because the SQL matched B via global `service_code`.
5. **Variant — cash visit:** Only patient-pay lines; no active insurance. **Bug:** SHA statutory list still appears from global code match.

### 2.2 Automated (target)

Vitest with mocked `plan_benefits` / `benefitResolution`:

- Two benefits, same `service_code`, different `required_claim_documents`; patient coverages only on plan A → assert only A’s docs in response.
- No active insurance coverages → code-only lines do **not** add statutory docs via global SQL (empty or benefit-id-only path).

---

## 3. Root cause

| Location | Issue |
|----------|--------|
| `claims.service.ts` L920–950 | Codes and benefit IDs aggregated into flat `Set`s — **per-line plan context lost** for the code path. |
| `claims.service.ts` L952–970 | `or(inArray(id, …), inArray(service_code, …))` — code branch is **global across all plans**. |
| Missing | No `patient_id` / `getActivePatientCoverages` / `resolvePlanBenefitForService` / `resolveBenefitRow` use in this path (unlike POS and check-in estimate). |

**Note:** `plan_benefit_id IN (benefitIds)` is **already plan-scoped** per row (UUID is unique). The defect is almost entirely the **bare `service_code` branch** and **unioning codes across lines** then doing one global query.

---

## 4. Fix strategy

### 4.1 Principles

1. **One behavioural change:** statutory requirements come only from benefits **resolved the same way as billing** (or from explicit `plan_benefit_id` on the line).
2. **Reuse** `benefitResolution.ts` — do **not** reimplement COB / self-pay rules in claims.
3. **No** API response shape change (`requiredClaimDocuments`, `missingClaimDocuments`, `evidenceReadiness` unchanged).
4. **Arrow functions only** for new helpers; **no new raw domain string literals** — use existing constants/types.
5. **Minimal new surface:** prefer a small claims helper file over growing `claims.service.ts` further.
6. **Depends on** void/draft scope (already on branch via `visitClaimDocumentsScope.ts`) — this plan only changes **step 4 statutory resolution** (~L920–982).

### 4.2 Target algorithm

**A. Resolve visit patient (once)**

```text
SELECT patient_id FROM visits
WHERE organization_id = ? AND id = ?
```

If no row → treat as no insurance context (statutory from codes only via empty coverages → skip code path).

**B. Active plans (once)**

```text
coverages = await getActivePatientCoverages(patientId, organizationId)
allowedPlanIds = coverages.map(c => c.insurerPlanId)
```

If `allowedPlanIds.length === 0` → **do not** resolve statutory docs by **service code alone** (cash/self-pay). Still honour **`plan_benefit_id`** on lines when present (adjudication may have stamped a row before coverage lapsed — product edge; optional guard: require `plan_benefits.plan_id IN allowedPlanIds` when coverages non-empty).

**C. Billing lines (structured, not flat Sets)**

Extend existing selects:

| Source | Fields needed |
|--------|----------------|
| `claim_lines` | `plan_benefit_id`, `payer_benefit_code`, `service_id` (as `serviceCatalogId` if maps to catalog) |
| `receipt_items` | `plan_benefit_id`, `service_code`, `service_catalog_id` |

Build `BillingLineRef[]`: `{ planBenefitId?, serviceCode?, serviceCatalogId? }`.

**D. Per-line / deduplicated resolution**

Maintain `canonicalDocsMap` (same dedupe as today).

| Line shape | Resolution |
|------------|------------|
| `planBenefitId` set | Single query: `plan_benefits` where `id = ? AND active` → merge `required_claim_documents` (implicitly correct plan). Optionally assert `plan_id ∈ allowedPlanIds` when coverages exist. |
| Code / catalog only, **and** `allowedPlanIds` non-empty | For each **unique** resolution key (`serviceCatalogId` or normalized `serviceCode`), call billing-equivalent resolver **once**: `resolveBenefitRow({ organizationId, patientId, serviceCode, serviceCatalogId })` OR internal loop over **pre-fetched** `coverages` + `resolvePlanBenefitForService` (preferred — see §4.3). Merge docs from `benefit.required_claim_documents`. |
| Code only, **no** coverages | **Skip** (no statutory from global code grep). |

**E. Remove** the bulk query:

```text
or(inArray(id, benefitIds), inArray(UPPER(service_code), lineCodes))
```

Replace with (D). Batch benefit-ID fetches: `WHERE id IN (...) AND active` (one query).

### 4.3 Performance / SSOT detail

`resolveBenefitRow` calls `getActivePatientCoverages` on **every** invocation. A visit may have many lines but few unique codes.

**Recommended:**

- Add **`resolveBenefitRowFromCoverages`** in `benefitResolution.ts` (or `resolveBenefitForServiceWithCoverages`):

  ```text
  inputs: coverages: ActivePatientCoverageRow[], params: Omit<ResolveBenefitRowParams, 'patientId'>
  behaviour: same for-loop as resolveBenefitRow today, no DB read for coverages
  ```

- `resolveBenefitRow` becomes: `getActivePatientCoverages` → delegate (thin wrapper — **no behaviour change** for existing callers).

- Statutory helper calls `getActivePatientCoverages` **once**, then `resolveBenefitRowFromCoverages` per unique code/catalog key.

**Out of scope:** Caching coverages beyond this request; FK columns on claim lines for lab/radiology unless already present on rows (use `service_id` / `service_catalog_id` when available; code-only fallback is acceptable and matches today).

### 4.4 Self-pay / cash visits

| Scenario | Statutory list |
|----------|----------------|
| No active insurance coverages | No docs from **code** resolution; IDs on lines still allowed if product requires (document in PR: rare legacy lines). **Recommended strict:** if no coverages, statutory list **empty** unless `plan_benefit_id` present. |
| Claimable insurance lines only | Resolver returns covered benefit → docs match adjudication. |

Align strictness with reviewer intent: **“billing jaisa”** → no SHA statutory list when billing treated visit as self-pay.

### 4.5 File layout

| File | Action |
|------|--------|
| `claims/visitClaimStatutoryDocuments.ts` | **New** (~80–120 lines): `collectRequiredClaimDocumentsForVisit`, types `VisitBillingLineRef`, dedupe map builder |
| `shared/benefitResolution.ts` | **Small add:** `resolveBenefitRowFromCoverages` extracted from existing loop |
| `claims/claims.service.ts` | Replace L920–982 block: visit `patient_id`, widen line selects, call new helper |
| `claims/visitClaimDocumentsScope.ts` | **No change** (billing filters only) |

---

## 5. Files to touch

| File | Change |
|------|--------|
| `backend/src/modules/rcm/shared/benefitResolution.ts` | Extract `resolveBenefitRowFromCoverages`; wire `resolveBenefitRow` |
| `backend/src/modules/rcm/claims/visitClaimStatutoryDocuments.ts` | New — statutory collection |
| `backend/src/modules/rcm/claims/claims.service.ts` | Step 4 statutory block |
| `backend/src/modules/rcm/claims/__tests__/visitClaimStatutoryDocuments.test.ts` | **New** — unit tests for helper |
| `backend/src/modules/rcm/claims/__tests__/getVisitClaimDocuments.test.ts` | Regression + **reindex `selectMock` call order** (new visit `patient_id` query) |
| `backend/src/modules/rcm/shared/__tests__/benefitResolution.test.ts` | **Only if** exists; else one test that wrapper + from-coverages agree |

**Do not change:** routes, response schemas, `ClaimsForm.tsx`, `isDocSatisfied` heuristics, clinical adapter.

---

## 6. Testing strategy

### 6.1 `visitClaimStatutoryDocuments.test.ts` (required)

| Test | Setup | Assert |
|------|--------|--------|
| **Benefit id path** | Lines with `planBenefitId` | Docs from that row only; no `resolveBenefitRow` call |
| **Code path — single plan** | Mock coverages [plan A]; `resolvePlanBenefitForService` returns docs for A | Docs from A only |
| **Code path — same code two plans** | Coverages only A; DB has A+B benefits for code | B’s docs **not** merged |
| **No coverages** | `[]` coverages; line with code only | Empty statutory (strict mode) |
| **Dedupe** | Multiple lines same code | Resolver called once per unique key |

Mock `benefitResolution` and `db` at helper boundary.

### 6.2 `getVisitClaimDocuments.test.ts` (required updates)

1. Insert mock step for **visit → `patient_id`** before claim drafts (shifts call indices — update **all** tests).
2. New case: mock `getActivePatientCoverages` / resolver so global `plan_benefits` OR query would return extra docs but API returns **plan-scoped** list.
3. Re-run existing statutory tests — behaviour should match when mocks only return one plan’s rows; fix expectations if tests accidentally relied on global OR.

### 6.3 Existing suite

```bash
cd projects/his-global-south/backend
npm run test -- src/modules/rcm/claims/__tests__
npm run test -- src/modules/rcm/shared/__tests__/benefitResolution
```

### 6.4 Manual smoke

1. Patient on **one** SHA plan; surgical code on receipt → theatre docs required.
2. Same code in seed on **another** plan patient does **not** use → open visit for patient 1 only.
3. Cash visit (no coverage) with consult only → **no** SHA surgery statutory noise.

---

## 7. Validation commands (before PR)

```bash
cd projects/his-global-south/backend
npm run lint
npm run build
npm run test -- src/modules/rcm/claims/__tests__
npm run test -- src/modules/rcm/shared
```

Reply on PR thread (Hemant #2): point to tests + “uses `getActivePatientCoverages` / `resolveBenefitRowFromCoverages` — same as adjudication”.

---

## 8. Risk matrix

| Risk | Mitigation |
|------|------------|
| Under-require docs (allow bad submit) | Use same resolver as adjudication; keep `plan_benefit_id` path |
| Over-require (false block) | Removes cross-plan leak — primary fix |
| N+1 DB calls | One coverage fetch; batched `id IN` for benefit IDs; dedupe code keys |
| Test drift (call index) | Document + update every `getVisitClaimDocuments` mock chain |
| Legacy lines code-only, no coverage | Document strict empty statutory; product can relax in follow-up |
| `resolveBenefitRow` regression | Extract-only refactor; existing tests on `resolveBenefitRow` unchanged behaviour |

---

## 9. Implementation steps (ordered)

1. Add `resolveBenefitRowFromCoverages` + tests in `benefitResolution.ts`.
2. Add `visitClaimStatutoryDocuments.ts` with `collectRequiredClaimDocumentsForVisit`.
3. In `getVisitClaimDocuments`: load `patient_id`; widen line selects; replace bulk `plan_benefits` OR query with helper.
4. Add helper unit tests + fix `getVisitClaimDocuments` mock call order and new regression case.
5. `npm run lint`, `build`, claims tests.
6. Commit **after** void/draft fix (separate commit): `fix(rcm): scope visit statutory docs to active plan benefits`.

---

## 10. Suggested PR / commit message

```text
fix(rcm): scope visit claim statutory docs to active plan benefits

Resolve required_claim_documents via patient coverages and per-plan
benefit lookup instead of a global plan_benefits service_code OR query.
```

---

## 11. Approval

- [ ] Product — statutory checklist follows **active insurance plan(s)** for the visit; no cross-plan leakage; cash visits without coverage should not show SHA lists from global codes
- [ ] Tech — `resolveBenefitRowFromCoverages` extraction OK; strict **no coverages → no code-based statutory** acceptable
- [ ] **Approved by:** ___
- [ ] **Date:** YYYY-MM-DD

**Agent rule:** Do not implement until all boxes are checked and approver name is filled.

---

## 12. Implement handoff

- **Branch:** `feat/sha-claim-preauth-documents-seed` (stack on void/draft scope commit if not yet pushed).
- **Convention-loader:** files from §5 before coding.
- **Report after implement:** `reports/bugs/his-global-south-visit-claim-documents-plan-benefit-scope.md`.
- **GitHub:** Resolve Hemant plan_id thread with test names + billing SSOT reference.