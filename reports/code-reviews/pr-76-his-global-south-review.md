# Code review: PR #76 — billing schemas + orders api-errors phase 2

| Field | Value |
|-------|--------|
| **Repo** | [apeiro-care/his-global-south](https://github.com/apeiro-care/his-global-south) |
| **PR** | [#76](https://github.com/apeiro-care/his-global-south/pull/76) |
| **Base** | `develop-l2` |
| **Head** | `chore/billing-schemas-api-errors-phase2` (chore commit **`51d66b60`**) |
| **Specs** | Hub `specs/chores/his-global-south-billing-invoices-response-schemas.md`, `his-global-south-api-errors-orders-catalog-phase-2.md` |
| **Review date** | 2026-09-24 |

## Verdict: **APPROVE** (chore commit) — with **merge-scope** and **fast-follow** warnings

The **`51d66b60`** diff matches both chore plans: no intentional behavior change, build/tests reported green. **No blocker** in the chore itself.

---

## CRITICAL (process) — not a code bug

### 1. PR #76 is **not** chore-only vs `develop-l2`

Branch was cut from **`feat/consult-estimate-ce-1`** (~**115** commits ahead of `develop-l2`, same stack as PR **#75** + hygiene + this chore).

**Before merge:** decide explicitly — you are merging **consult estimates + payment gating + review fixes + billing/schemas**, not just PR #76’s one commit. Options:

- Merge **#75** first, then cherry-pick **`51d66b60`** onto `develop-l2`, **or**
- Rebase **`chore/billing-schemas-api-errors-phase2`** onto latest `develop-l2` after #75 lands.

---

## Chore scope — done well

| Item | Status |
|------|--------|
| 11 invoice routes → `schema` + `BILLING_API_BASE` | Done |
| Legacy billing errors `{ error: string }` | Unchanged |
| Order workflow errors → `order-workflow-catalog.ts` + `throwOrderCatalogError` | Done |
| `orderServiceError.ts` breaks circular import | Good |
| Unit + integration suites | Reported pass (542 / 106) |

---

## WARNING — fix soon or track

1. **Other billing HTTP still schema-less** — `receipts/receipts.routes.ts` (and any other `/api/billing/*` not in `invoices.routes.ts`) still **no** `schema.response`. Invoice module only half of cashier API surface.

2. **Dead export** — `invoiceListStatusFilterSchema` in `invoices.schema.ts` is **not** wired into `invoiceListQuerySchema.status` (enum / `INVOICE_LIST_FILTER`). Either wire it or remove to avoid drift.

3. **Catalog ↔ constants drift** — `order-workflow-catalog.ts` duplicates `code` strings from `clinical.constants.ts` (comment says sync; no compile-time link). Grep when changing `APPROVAL_ERROR` etc.

4. **One dynamic order throw left** — `orderCatalogGuard.ts` still `new OrderServiceError` for **`CATALOG_NOT_ENROLLED`** (test name in message). OK per plan; only gap in “full catalog” story.

5. **Billing not in `api-errors`** — invoice routes still string errors; no `{ error: { code } }` catalog. Intentional; separate chore if you unify RCM.

6. **No CI on branch** — `gh pr checks 76` → none (same as #75). Run local `build` + `test` + `test:integration` before merge.

7. **Payment body validation** — `recordPaymentBodySchema` may return Fastify **400** (validation) vs service **400** (`{ error: '...' }`). Shapes can differ for bad JSON/`amount: 0`; document or align later.

---

## SUGGESTION

8. **Integration test** — no test asserts billing **404** through declared error schema (mock always returns rows). Optional: queued DB override for “visit not found”.

9. **`invoices.schema.test.ts`** — plan optional; not added. Low priority.

10. **Orders routes** — many clinical order routes still partial OpenAPI (unchanged by this PR). Approval **409** already declared on approve route.

---

## Still open from PR #75 (unchanged by #76)

- Empty / thin PR description on **#75**
- **`shaStatutoryPresets.ts`** / auto-load UX (product, not CE logic)
- Migration **`COMMENT ON`** hygiene
- RCM **claims/eligibility** inline paths vs `*_ROUTES` constants
- **Frontdesk** / other modules not on shared `api-errors` catalog

---

## Security (chore touchpoints)

| Check | OK? |
|-------|-----|
| Org auth unchanged on invoice routes | Yes |
| No new unscoped queries | Yes |
| Error catalog — no PHI in messages | Yes |

---

## Summary

**Merge the chore?** Yes, code is fine. **Merge PR #76 as-is into `develop-l2`?** Only if you **want the whole CE stack**; otherwise fix branch scope first. **What’s still missing after this:** billing **receipts** route schemas, billing error catalog/normalization, optional query enum wiring, CI visibility, and PR #75 product/process items above.
