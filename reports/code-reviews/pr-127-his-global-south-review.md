# Code review — PR #127 (his-global-south)

| Field | Value |
|-------|-------|
| **PR** | [#127](https://github.com/apeiro-care/his-global-south/pull/127) |
| **Title** | feat(rcm+clinical): Kenya SHA Master Matrix Remediation, Facility Tier-Gating, and L3 Access Control Hardening |
| **Base** | `preview` |
| **Head** | `l3-Issues-fix-v2-backup` |
| **Author branch stats** | **181 files**, ~64.7k insertions / ~1.1k deletions (per `git diff origin/preview...HEAD`) |
| **Review depth** | **Targeted** (per `docs/templates/his-pr-review-checklist.md` §0.2 — PR >80 files) |
| **Checklist** | `docs/templates/his-pr-review-checklist.md` |
| **Hub spec Approval** | n/a — multi-theme security + SHA remediation bundle (PR body cites foundation docs, not a single approved slice) |
| **CI on PR branch** | `gh pr checks 127` → **no checks reported** on head branch (re-verify before merge) |

## Verdict

**CONDITIONAL APPROVE** — no security BLOCKER found in targeted review; merge only after **green CI on this branch** and acknowledgment of follow-ups below (especially Hemant permission-engine comment).

---

## Review coverage

| Area | Depth | Notes |
|------|-------|-------|
| SHA seeds (`sha-master-matrix-seed`, `run.ts`, Docker/build JSON) | **Full** | Tier gate SQL, seed order, deploy path |
| RCM claims immutability | **Partial** | `patchClaimDraft`, `replaceClaimDraftLinesForOrg` |
| Encounters coding auth (Hemant thread) | **Full** | `assertCodingMutable` + controller wiring |
| Orders server filtering / BOLA | **Partial** | Service filters + new vitest files |
| Scheduling route permissions | **Full** | Permission granularity change |
| `verify-sha-*` scripts | **Partial** | Plan ID resolution, API inject suite |
| Frontend orders trackers | **Skim** | Lab/radiology send-out mapping only |
| Platform RBAC / middleware / remaining ~120 files | **None** | Documented out of scope for this pass |

---

## What looks good

1. **Deploy seed fix** — `backend/package.json` copies `src/db/seeds-drizzle/data/*.json` into `dist/…`; `backend/Dockerfile` duplicates JSON into staging/production images. Matches root cause of CI `Data file not found … ke-sha-matrix-clean.json`.
2. **SHA seed ordering** — `shaMasterMatrixSeed` registered **before** `vaptOrg2Seed` in `run.ts` (preview base had no SHA module in chain).
3. **Facility tier gating** — `items_master` / `item_prices` enrollment joins `referral_min_facility_level` to org `facility_tier` with explicit L2–L6 ordering (seed SQL).
4. **Claims lifecycle** — Non-draft statuses blocked on patch/replace-lines with **409** + response schema extended on claims routes.
5. **Encounter observation delete** — Dedicated test suite added; controller passes `req.auth.permissions` into coding paths.
6. **Hemant direction (partial)** — `assertCodingMutable` now evaluates `PERMISSION_CODE.CLINICAL_ENCOUNTERS_UPDATE` and `RCM_CLAIMS_UPDATE` before allowing signed-encounter coding edits.
7. **Scheduling** — Appointments use `FRONTDESK_APPOINTMENTS_*` permissions instead of broad `FRONTDESK_ACCESS_READ/WRITE` on read/create/update paths.
8. **Test evidence (author-claimed)** — PR body lists SHA adjudication, remediation vitest, RCM vitest, API verification; scripts added as `test:sha-adjudication` / `test:sha-api`.

---

## Findings

### WARNING — Hemant: ad-hoc role list still present (`encounters.service.ts`)

`CODING_OVERRIDE_ROLES` remains with comment *"Backward-compatible fallback for role-based callers/tests"*. Permission engine is primary, but custom roles **without** those permissions can still pass via hardcoded role names — opposite of RBAC SSOT.

**Recommendation (fast-follow or same PR):** Remove `CODING_OVERRIDE_ROLES` once controller/tests pass `permissions` only; or gate fallback behind `NODE_ENV === 'test'` if needed.

Ref: checklist §6, workspace rule on ad-hoc role strings.

### WARNING — Permission semantics for signed-encounter coding

`RCM_CLAIMS_UPDATE` grants clinical coding override on **signed** encounters. That may be intentional (biller) but broadens clinical mutation to anyone with claims write.

**Recommendation:** Dedicated permission (e.g. `clinical:encounters:code_signed`) or document explicit product decision in PR / ADR.

### WARNING — `verify-sha-adjudication-use-cases.ts` ECCIF lookup

POMSF plan lookup throws if missing; ECCIF uses `eccifPlanRes.rows[0]` without guard → opaque failure if seed incomplete.

**Recommendation:** Mirror POMSF empty-check for ECCIF.

### WARNING — Pre-existing Fastify response schemas on touched route files

Automated scan on **changed** `*.routes.ts` files (file-level) still reports **no `response:`** in:

- `scheduling.routes.ts` (modified in this PR)
- `prescriptions.routes.ts`, `facility.routes.ts`, `planBuilder.routes.ts`, `providerMaster.routes.ts`, `invoices.routes.ts`

This PR mainly adjusts `preHandler` permissions on some of these; it does **not** fully close PR #47 response-schema debt. Not a regression introduced here, but any merge should not be read as “routes compliant.”

### WARNING — Blast radius / reviewability

181 files bundle SHA matrix JSON (~1.3MB), L3 ABAC, RCM, frontdesk, and UI. Hard to bisect on revert.

**Recommendation:** Future splits: seeds/deploy fix vs clinical security vs RCM-only.

### QUESTION — Invoice list auth change

`invoices.routes.ts`: read auth `FRONTDESK_ACCESS_READ` → `RCM_PAYMENTS_RECORD`. Confirm frontdesk/cashier roles still have invoice read where product expects.

### SUGGESTION — Build script maintainability

Inline `node -e "…copyFileSync…"` in `package.json` works but is hard to audit. Prefer `scripts/copy-seed-data.mjs` (arrow entry, no new `function` declarations).

### SUGGESTION — `verify-sha-api-endpoints.ts`

Uses `app.inject` without documenting required env/seed state. Consider noting in PR test plan: must run after full drizzle seed on dev DB.

---

## Security checklist (targeted)

| Check | Status |
|-------|--------|
| Org-scoped SQL in new claim guards | OK |
| Orders list filtering reduces cross-scope leakage | OK (tests added; not full penetration review) |
| No secrets in new scripts (spot-check) | OK |
| Tier gating prevents L5/L6 items on L4 menu (seed + API test claimed) | OK (logic reviewed; rely on `test:sha-api` in CI) |
| PHI in logs in new code | Not fully audited across 181 files |

---

## Spec traceability

PR body maps to foundation markdown specs (billing workflow, visit model, payer modelling, UNFUCK L2 billing). **No single hub slice with Approval** — acceptable for remediation PR if product sign-off is on the PR description itself.

---

## CI evidence

| Gate | Status |
|------|--------|
| `gh pr checks 127` | **Not reported** on head branch |
| Author-reported lint/tsc/build/tests | Claimed in PR body — **not re-run** in this review (local hub clone may differ from CI) |

**Before merge:** run on PR branch per checklist §1 — `npm run lint`, `npx tsc -b`, `cd backend && npm run build`, integration/tests for touched modules.

---

## Recommended GitHub review summary (copy-paste)

> Targeted review per HIS PR checklist (181 files). **Conditional approve.**
>
> Strong: SHA seed JSON deploy fix, seed order, tier-gated enrollment, claim draft immutability 409s, orders server filters + tests, scheduling permission split.
>
> Follow-up: Remove or narrow `CODING_OVERRIDE_ROLES` fallback (Hemant — use permission engine only); validate `RCM_CLAIMS_UPDATE` for signed-encounter coding; ECCIF plan guard in adjudication script; confirm invoice read permission change for frontdesk.
>
> Please attach green CI from this branch before merge.

---

*Reviewed: 2026-11-16 — hub agent, `origin/preview...origin/l3-Issues-fix-v2-backup`.*