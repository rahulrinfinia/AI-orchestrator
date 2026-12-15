# Code review (re-review #3): PR #75 — Feat/consult estimate ce 1

| Field | Value |
|-------|--------|
| **Repo** | [apeiro-care/his-global-south](https://github.com/apeiro-care/his-global-south) |
| **PR** | [#75](https://github.com/apeiro-care/his-global-south/pull/75) |
| **Base** | `develop-l2` |
| **Head** | `feat/consult-estimate-ce-1` (through **`27a30779`**) |
| **Spec / report** | [dept-payer-consult-estimates.md](../features/his-global-south/dept-payer-consult-estimates.md) |
| **Review date** | 2026-09-23 |
| **Local validation** | BE `build` OK, BE unit **541** passed, FE `tsc -b` + **1317** passed (prior run), integration **106** passed (prior run) |

## Verdict: **APPROVE** (no blocking code issues)

First-review **REQUEST CHANGES** items and follow-up hygiene commits (**`1351d597`**, **`27a30779`**) address the main Fastify/SSOT/test gaps. **No new blocker or critical defect** found on this pass. Remaining items are **process**, **product/data honesty**, or **fast follow** — not “don’t merge” if your team accepts manual QA + local test gate.

---

## Fixed since original review

| Topic | Status |
|-------|--------|
| Duplicate `consultEstimate` files at `shared/` root | Fixed |
| Pre-auth `schema.response` | Fixed |
| Frontdesk estimate paths (`PATIENTS_ROUTES`) | Fixed |
| Doctor override string hack | Fixed |
| Order routes **402/403** response schemas + inject test | Fixed (`27a30779`) |
| Dead `ORDER_PAYMENT_ERROR` duplicate | Removed |
| Misnamed `checkin-billing` integration test | Rehomed to unit suite + `test:all` |
| Invoice list `'all'` / `'outstanding'` literals | `INVOICE_LIST_FILTER` SSOT |
| `orderPaymentGuards` naming | Renamed → `orderWorkflowGuards` |

---

## Issues still open (what you should care about)

### WARNING — fix or accept before/after merge

1. **Empty PR description**  
   Body is still blank. Add CE-1–6 summary, migrations, manual QA (check-in estimate, lab 402, PA 403), and note large billing surface.

2. **No GitHub CI checks on PR**  
   `gh pr checks 75` → none on this branch (workflows target `develop`, not `develop-l2`). Don’t merge blind — rely on local `build` + `test` + `test:integration` or run them on the runner you trust.

3. **`shaStatutoryPresets.ts` + “Load SHA Level 2” + auto-load on national contracts**  
   **Not a CE bug**, but **product risk**: presets are **frontend code**, not DB/official SHA; partly **unverified** tariffs; auto-load can push unreviewed values toward Save. Estimates API does **not** use this file; **saved contract tariffs do**. Consider remove auto-load / rename UI (separate chore — you deferred).

4. **Migrations without `COMMENT ON`** (035–036, 042–045, etc.)  
   Hub hygiene only; no runtime break.

5. **Partial OpenAPI on some routes**  
   Diagnostic **order** payment/pre-auth routes improved; many **billing** `invoices.routes.ts` handlers still have **no** `schema.response` (pre-existing pattern on that module). Fast follow if you enforce sweep on all RCM HTTP.

6. **Central `api-errors` incomplete**  
   Payment/PA gates use catalog; many other `OrderServiceError` throws still ad hoc (~40+). Optional phase-6 expansion.

### SUGGESTION

7. **RCM claims/eligibility** — inline API paths not on `*_ROUTES` constants (unchanged fast follow).

8. **`PUT /api/clinical/orders/:id`** — only **403** declared; success body still undeclared (low risk if handler always 200/404 today).

---

## Security (spot check)

| Check | OK? |
|-------|-----|
| Org auth on estimate + gated order routes | Yes |
| Payment before lab/rad ops (402) | Yes |
| Pre-auth gates (403) | Yes |
| SQL injection | Drizzle — OK |

---

## Scope vs CE PR

Consult estimate CE-1–6, payment gating, and review hygiene fit the branch. **`shaStatutoryPresets`** and broad OPD billing UI are co-delivered surface — not blockers for CE if tariffs are configured correctly in DB.

---

## Manual test plan (before merge)

- [ ] Insured/cash/dept consultation estimate + check-in receipt parity  
- [ ] Lab/rad with pending payment → **402** `PAYMENT_REQUIRED`  
- [ ] Pending PA → **403** `PRE_AUTH_PENDING`  
- [ ] Payer tariffs: if using SHA presets, confirm **Save** reflects what you expect in DB (not “official SHA API”)

---

## Summary for author

**Code side:** merge-ready from review perspective after **`27a30779`**.  
**Issues to track:** PR description, CI visibility, SHA preset honesty (product), migration comments, broader RCM route schemas / api-errors catalog later.
