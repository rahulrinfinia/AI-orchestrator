# Bug fix plan: Visit claim documents — stale void receipts & inactive drafts

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Type** | Bug (RCM / statutory evidence gating) |
| **Context** | Review on `feat/sha-claim-preauth-documents-seed` — `getVisitClaimDocuments` (~L830, ~L946) |
| **Code root** | `projects/his-global-south/backend/src/modules/rcm/claims/claims.service.ts` |
| **User impact** | Claims UI blocks submit when `missingClaimDocuments` is non-empty (`ClaimsForm.tsx`) |
| **Status** | **Implemented** on `feat/sha-claim-preauth-documents-seed` |

---

## 1. Bug description

**Symptom:** Mandatory SHA statutory document list (`requiredClaimDocuments` / `missingClaimDocuments`) can include requirements from **billing that no longer applies** — voided receipts and abandoned pre-auth / cancelled claim drafts.

**Expected:** Statutory checklist reflects **claimable, current** billing for the visit (same bar as claim line validation).

**Actual:** `getVisitClaimDocuments` unions service/benefit codes from:

- All `claim_drafts` for the visit (no `mode` / `status` filter).
- All `receipt_items` on the visit (no `receipts.status <> void` filter).

---

## 2. Reproduction (manual / test)

1. Visit with **finalized** receipt for a high-documentation benefit (e.g. theatre / surgery code).
2. **Void** that receipt; create a second receipt with a simple consult-only line.
3. Open claim form for that visit → call `GET` visit claim documents API (or load Documents tab).
4. **Bug:** Still shows missing theatre / itemized invoice docs from voided lines → **cannot submit claim**.
5. **Variant:** Leave a **cancelled** `preauth` draft with lines on same visit + active `claim` mode draft → extra statutory requirements from preauth lines.

---

## 3. Root cause

| Location | Issue |
|----------|--------|
| `claims.service.ts` L830–837 | `draftRows` — only `organization_id` + `visit_id`. |
| `claims.service.ts` L924–931 | `claim_lines` — all drafts from above. |
| `claims.service.ts` L938–951 | `receipt_items` ⨝ `receipts` — no void / fulfillment / claimable filters. |

**SSOT already exists** in same module:

- Active claim draft: L141–146 — `CLAIM_DRAFT_MODE.CLAIM` + `status NOT IN CLAIM_DRAFT_INACTIVE_STATUSES`.
- Claimable receipts: `shared/claimLines.ts` L74–83 — `ne(VOID)`, `FULFILLMENT_STATUS.RENDERED`, insurance / claimed amount.

Document aggregation path **did not reuse** those rules (statutory seed work on branch `feat/sha-claim-preauth-documents-seed`).

---

## 4. Fix strategy (minimal scope, no behaviour creep)

### 4.1 Principles

1. **One behaviour change:** statutory code union only from **in-scope** drafts + receipts.
2. **No** change to clinical adapter, PA JSON merge, `isDocSatisfied` heuristics, or API response shape.
3. **Reuse constants** — no raw `'void'` / `'claim'` literals (`RECEIPT_STATUS`, `CLAIM_DRAFT_MODE`, `CLAIM_DRAFT_INACTIVE_STATUSES`, `FULFILLMENT_STATUS`, `PAYER_TYPE` from `rcm.constants.ts`).
4. **Arrow functions only** for any new helpers (`const buildX = () => { ... }`).
5. **DRY without over-engineering:** single file, small private helpers at top of `claims.service.ts` (or `claims/visitClaimDocumentsScope.ts` if helpers exceed ~15 lines — prefer **one** `visitClaimDocumentsScope.ts` only if both filters + tests import it).

### 4.2 Draft filter (L830)

**Apply the same predicates as L141–146** (do not invent a third definition):

```text
eq(organization_id)
eq(visit_id)
mode = CLAIM
status NOT IN (draft, rejected, cancelled)   // CLAIM_DRAFT_INACTIVE_STATUSES
```

**Quality:**

- Add `orderBy(desc(claim_drafts.updated_at))` so `targetDraftId` / `claimDraftIds[0]` is the **latest relevant** draft (fixes arbitrary `draftRows[0]`).
- Steps 2 (uploads) and 4 (claim_lines) automatically use filtered `claimDraftIds` — no separate upload query change unless upload should include only latest draft (accept: same ID set).

**Product note (document in PR):** Inactive list includes `CLAIM_DRAFT_STATUS.DRAFT` — user still **composing** a claim draft (`status = draft`) will **not** contribute lines to statutory list until promoted to `pending`/`submitted`. That matches “visit claim exists” guard; if product wants in-edit draft lines counted, narrow inactive list **only** for this endpoint in a follow-up (out of scope here).

### 4.3 Receipt filter (L946)

**Minimum (review comment):**

```text
ne(receipts.status, RECEIPT_STATUS.VOID)
```

**Recommended (align with claim submit validation):** mirror `validateClaimLinesAgainstVisitReceipts` in `claimLines.ts`:

```text
ne(receipts.status, RECEIPT_STATUS.VOID)
eq(receipt_items.fulfillment_status, FULFILLMENT_STATUS.RENDERED)
or(
  eq(receipt_items.payer_type, PAYER_TYPE.INSURANCE),
  gt(receipt_items.claimed_amount, '0'),
)
```

Use `gt` from `drizzle-orm` (already imported in `claims.service.ts`? — add `gt` to import line if missing).

**Non-goals:** Do not filter `receipts.status` to finalized-only only; draft receipts with rendered insurance lines may still need documents — leave as claimLines parity.

### 4.4 Shared helper (optional, recommended)

**File:** `backend/src/modules/rcm/claims/visitClaimDocumentsScope.ts` (new, ~40 lines)

| Export | Purpose |
|--------|---------|
| `activeClaimDraftWhere(organizationId, visitId)` | Returns `SQL[]` or spreadable `and(...)` fragment for draft queries |
| `claimableVisitReceiptWhere(organizationId, visitId)` | Same for receipt join |

`claims.service.ts` L141–146 **may** later call `activeClaimDraftWhere` — **out of scope** for this bug (avoid widening diff). Comment in helper: *“Keep aligned with claim_drafts guard ~L141 and claimLines receipt query.”*

If helper is skipped: duplicate predicates inline **with one-line comment** pointing to SSOT line numbers (acceptable for bug-fix size).

### 4.5 Imports

Add to `claims.service.ts` from `rcm.constants.js`:

- `RECEIPT_STATUS`, `FULFILLMENT_STATUS`, `PAYER_TYPE` (if receipt parity applied)

`CLAIM_DRAFT_*` already imported.

---

## 5. Files to touch

| File | Change |
|------|--------|
| `backend/src/modules/rcm/claims/claims.service.ts` | Draft + receipt `where`; optional `orderBy`; use helper or inline SSOT |
| `backend/src/modules/rcm/claims/visitClaimDocumentsScope.ts` | **Optional** — shared `where` builders |
| `backend/src/modules/rcm/claims/__tests__/getVisitClaimDocuments.test.ts` | Regression cases |
| `backend/src/modules/rcm/claims/__tests__/shaDocumentsFunctional.test.ts` | **Only if** existing mocks break; prefer extending `getVisitClaimDocuments.test.ts` |

**Do not change:** `ClaimsForm.tsx`, routes, schemas, `clinicalDocuments.adapter`, submit claim paths.

---

## 6. Testing strategy

### 6.1 Required regression tests (vitest)

Add to `getVisitClaimDocuments.test.ts`:

| Test | Mock setup | Assert |
|------|------------|--------|
| **void receipt excluded** | Two receipt queries in mock chain: void row with `SURG-*` code + active row with consult code; plan_benefits only for surgery needs “Theatre notes” | `requiredClaimDocuments` / `missing` **exclude** surgery requirement; `evidenceReadiness.isComplete` true when consult satisfied |
| **cancelled draft excluded** | `draftRows` returns only drafts matching filter — mock **single** active CLAIM `pending` draft; ensure select `where` not exercised in unit test unless using integration-style DB mock | If unit test cannot assert SQL, use **queued drizzle override** pattern OR assert functional outcome when mock returns filtered draft list only vs unfiltered list |
| **filter smoke** | Snapshot or spy on `where` — **avoid** unless necessary; prefer outcome assertions |

**Practical approach for unit tests:** Mock `selectMock` so call index for **drafts** returns one CLAIM draft; call index for **receipts** returns only non-void rows (simulating DB). Add one test where receipt mock includes void + active codes and assert only active codes affect `requiredClaimDocuments`.

### 6.2 Existing suite

```bash
cd projects/his-global-south/backend
npm run test -- src/modules/rcm/claims/__tests__/getVisitClaimDocuments.test.ts
npm run test -- src/modules/rcm/claims/__tests__/shaDocumentsFunctional.test.ts
```

### 6.3 Manual smoke

1. Docker/local: void receipt scenario from §2.
2. Documents tab → “All Evidence Ready” when only live receipt requires docs (or missing list matches live lines only).

---

## 7. Validation commands (before PR)

```bash
cd projects/his-global-south/backend
npm run lint
npm run build
npm run test -- src/modules/rcm/claims/__tests__
```

Frontend unchanged — `npx tsc -b` optional smoke from repo root.

---

## 8. Risk matrix (functionality & quality)

| Risk | Mitigation |
|------|------------|
| Under-count statutory docs (user submits without required evidence) | Match `claimLines` claimable filters — same bar as submit validation |
| In-edit `draft` status claim not counted | Documented; matches visit-claim-exists semantics; product can follow up |
| Duplicate filter logic drifts from L141 / claimLines | Helper file or explicit SSOT comments + grep in PR description |
| Tests pass but SQL wrong | One outcome test with void + active receipt codes |
| Scope creep (refactor all claim draft queries) | **Only** `getVisitClaimDocuments` path in this bug |

---

## 9. Approval

Plans and PRDs must include this block before implement phase.

- [ ] Product — statutory list should reflect **current bill**, not voided / abandoned work
- [ ] Tech — receipt filter = void only vs full claimLines parity (§4.3 recommended)
- [ ] **Approved by:** ___
- [ ] **Date:** YYYY-MM-DD

**Agent rule:** Do not implement until all boxes are checked and approver name is filled.

---

## 10. Suggested commit message (after implement)

```text
fix(rcm): scope visit claim statutory docs to active drafts and non-void receipts

Align getVisitClaimDocuments billing inputs with claim draft guards and
claimable receipt rules so voided lines and inactive drafts do not block submit.
```

---

## 11. Implement handoff

After Approval: implement on `feat/sha-claim-preauth-documents-seed` (or cherry-pick to base branch). Report: `reports/bugs/his-global-south-visit-claim-documents-stale-billing.md`.