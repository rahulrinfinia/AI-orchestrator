# Code review — PR #131 (his-global-south)

| Field | Value |
|-------|-------|
| **PR** | [#131](https://github.com/apeiro-care/his-global-south/pull/131) |
| **Title** | feat(hie, emergency, clinical): Emergency SHA intake parity, consultation pre-auth for services, and statutory PHC capitation |
| **Base** | `preview` |
| **Head** | `hie-preauth-implementation` (`9ef55658` at review time) |
| **Files** | **191** (~15.3k / ~3.4k lines) |
| **Review depth** | **Targeted** (per `docs/templates/his-pr-review-checklist.md` §0.2) |
| **Checklist** | PR #47/120 bar — Fastify `response` schemas, domain boundaries, state SSOT, migrations |
| **Hub spec Approval** | n/a — multi-theme bundle (PR body + foundation specs) |
| **CI** | `gh pr checks 131` → **no checks reported** on head branch |

## Verdict

**REQUEST CHANGES** — strong architecture on emergency/HIE boundaries and visit-auth state SSOT, but **two merge blockers** (migration history vs `preview`, PHI in logs) and **one product blocker** (private pre-auth submit) must be resolved before merge.

---

## Review coverage

| Area | Depth | Notes |
|------|-------|-------|
| Orchestration + domain boundaries (`*.public.ts`, emergency split) | **Full** | `emergencyRegistration.orchestrator.ts`, `patientRegistration.public.ts`, `visitAuth.public.ts` |
| HIE visit-auth state machine + migrations 063–064 | **Full** | `HIE_AUTHORIZATION_STATUS`, `063_hie_elective_preauth_and_gating.sql` |
| Changed route files (6) | **Full** | Response schemas on new/changed routes; legacy gaps noted |
| RCM pre-auth submit + refresh schemas | **Partial** | Adapter gate, wire format |
| `hie.client.ts` logging | **Full** | PHI risk |
| Migration renumber / consolidate (`1a018fbc`, tail 055–064) | **Full** | vs `origin/preview` |
| Frontend emergency payer + visit auth UI (~80+ files) | **Skim** | Aligns with prior Part 3/4 GitHub comments |
| Entitlements / claim lines / catalog resolve | **Partial** | Tests claimed in PR body; not re-run locally |

**Out of scope (this pass):** full PHI log audit across 191 files, every legacy `preAuth.routes.ts` route schema, complete OpenAPI sweep.

---

## What looks good

1. **Domain boundaries (hexagonal)** — Orchestration imports frontdesk/HIE only via `patientRegistration.public.ts` and `visitAuth.public.ts`, not deep `claims/*.service` paths. Emergency workflow extracted to `emergencyRegistration.orchestrator.ts` with a clear life-first, best-effort check-in + visit-auth stub.
2. **State machine SSOT** — `HIE_AUTHORIZATION_STATUS` includes `authorized_pending_visit`; migration `063_hie_elective_preauth_and_gating.sql` expands DB `CHECK` to match. Elective pre-auth `auth_type` / nullable `visit_id` documented with `COMMENT ON`.
3. **Emergency intent constants** — `EMERGENCY_REGISTRATION_INTENT` (`emergency_fast` / `emergency_sha`) in `emergencyRegistration.constants.ts` (not ad-hoc route strings).
4. **New HIE surface** — `hieIntegration.routes.ts`, `patients.routes.ts`, `preauths.routes.ts`, and `scenarios.routes.ts` wire **`response:`** on added endpoints; scenario resolver bundles body + `200` in `hieResolveScenarioRouteSchema`.
5. **Clinical visit plan** — Procedure list/create/delete routes gain params/body/**response** schemas (PR #47 alignment on touched endpoints).
6. **Test investment** — Large vitest deltas for `visitAuth`, claim lines, service mapping, eligibility adapters (per PR body).

---

## Findings

### BLOCKER — Migration sequence diverges from `preview` (renumber + dropped file)

`origin/preview` already has `056_seed_hie_department_mappings.sql` as migration **056**.  
On `hie-preauth-implementation`, **056** is `056_visits_emergency_arrival.sql` and **`056_seed_hie_department_mappings.sql` is absent**.

Tail comparison:

| `preview` | PR #131 head |
|-----------|----------------|
| 056 `seed_hie_department_mappings` | 056 `visits_emergency_arrival` |
| 057 `visits_emergency_arrival` | 057 `visits_inbound_referral` |
| … | … |
| (no 060 SHA PHC) | 060 `sha_insurer_phc_plan`, 061 capitation, 062 `visit_procedures_service_catalog_id` |
| ends ~062 | 063 `hie_elective_preauth_and_gating`, 064 `hie_visit_entitlements` |

Any environment that applied **`preview`** migrations by filename/order will have **`_migrations` rows that no longer match file contents** after merge — classic silent schema drift / failed fresh-vs-prod parity.

**Action:** Before merge, document a **single reconciliation playbook**: either (a) never shipped old numbers to prod → squash/rename OK with empty DB only, or (b) add **forward-only** migrations `065+` on top of current `preview` tail **without reusing 056–064 filenames**, and restore missing seed migration as new number. Do not merge renumbered files into shared `preview` without DBA sign-off.

**Cross-branch note:** `feat/dynamic-admin-dashboard` adds `063_staff_invites` / `064_notification_deliveries` — **filename collision** with this PR’s 063/064 HIE files. Those branches cannot both land without renumbering one line.

---

### BLOCKER — PHI in stdout (`hie.client.ts`)

Commit `054b1fac` adds banner `console.log` for outbound/inbound HIE bodies (`hie.client.ts` ~135–223), including up to 4000 chars of response text. Payloads include national IDs, demographics, OTP paths — violates HIPAA-style logging expectations and breaks structured logging.

**Action:** Remove debug `console.log`; use redacted `logger.debug` behind env flag if needed. **Do not merge** with raw body logging enabled.

---

### CRITICAL — Private / non-SHA pre-auth submit rejected (RCM)

`preAuth.service.ts` still returns **422** whenever `submitVisitId` is set and adapter is `PREAUTH_ADAPTER_ID.DEFAULT_OFFLINE` — **without** gating on Kenya SHA payer. Private insurers resolve to default offline adapter → **all visit-linked private pre-auths fail**.

```88:98:backend/src/modules/rcm/preAuth/preAuth.service.ts (hie-preauth-implementation)
  if (submitVisitId && adapter.id === PREAUTH_ADAPTER_ID.DEFAULT_OFFLINE) {
    return {
      ok: false,
      status: 422,
      body: {
        code: RCM_ERROR.PREAUTH_HIE_CONTEXT_INCOMPLETE,
        ...
      },
    };
  }
```

**Action:** Restrict guard with SHA payer detection (as in prior review Part 1). Unchanged on latest head — still blocking.

---

### CRITICAL — Emergency registration response schema vs best-effort orchestrator

`emergencyRegistration.orchestrator.ts` may return `active_visit_id` / `hie_visit_auth_status` **undefined** when check-in or visit-auth stub fails (life-first). Response AJV must allow **null/absent** or integration tests will flake on serialization.

**Action:** `patientsRegistration.schema.ts` — use `type: ['string', 'null']` for both fields (per prior review Part 1).

---

### WARNING — Fastify response schema debt (touched files)

- **`visitPlan.routes.ts`** — Procedures routes improved; **followup/referrals/admissions** routes in same file still **no** `schema.response` (pre-existing; not regressed but still open).
- **`preAuth.routes.ts`** — New submit route has full responses; many **legacy** RCM pre-auth routes still body/params only (pre-existing debt).
- **`scenarios.routes.ts`** — `response` lives inside `hieResolveScenarioRouteSchema` (OK); add **400/502** error schemas for parity with other HIE routes.

---

### WARNING — API wire format (snake_case)

Bulk refresh and single refresh schemas still expose **camelCase** (`polledCount`, `paNumber`, etc.) per `rcm.schema.ts` / `preAuthRefresh.service.ts`. Violates monolith wire rule; forces FE `pa.paNumber ?? pa['pa_number']` defensive code.

**Action:** Standardize on `snake_case` on wire or document explicit exception in ADR.

---

### WARNING — Arrow-function style on new exports

New seed helper `applyDemoPlanBenefitsPatch` uses `export async function` in `demoPlanBenefitsPatch.ts`. Several new FE utilities still use `export function` (per prior GitHub Parts 2–4). Hub rule: **new code = arrow functions** (legacy `visitPlanRoutes` `export async function` is grandfathered).

---

### WARNING — Operational / product (SHA manual approval)

`PreAuthTracker` hides manual approval actions for SHA payers — reasonable for happy path, but **no offline override** during DHA outage (prior Part 4). Product decision needed, not necessarily same PR.

---

### WARNING — Intervention default code fallback (HIE)

`serviceMappings` emergency vs OPD default (`SHA-12-001` vs `SHA-01-001`) — prior review Part 2; verify EMRG path still uses ED package on latest `serviceMappings.service.ts` (not re-audited line-by-line).

---

### WARNING — PR description drift

Body lists migrations `063_sha_insurer_phc_plan.sql` / `064_sha_phc_capitation_benefits.sql` / `065_visit_procedures…` — actual head uses **`060_sha_insurer_phc_plan`**, **`061_sha_phc_capitation_benefits`**, **`062_visit_procedures_service_catalog_id`**, **`063_hie_elective…`**, **`064_hie_visit_entitlements`**. Update PR description before merge for release notes.

---

### SUGGESTION — CI

No GitHub checks on branch. Run before merge (checklist §1): `npm run lint`, `npx tsc -b`, `cd backend && npm run build`, `npm run test` on touched modules + HIE integration tests.

---

## Domain boundary & state machine checklist

| Check | Status |
|-------|--------|
| Orchestration → frontdesk via public facade | OK |
| Orchestration → HIE via `visitAuth.public.ts` | OK |
| Visit auth DB `CHECK` ↔ `HIE_AUTHORIZATION_STATUS` | OK |
| Emergency intent in constants, not scattered literals | OK |
| Client-supplied intervention codes removed (mapped) | OK (per PR + tests) |
| Life-first emergency (non-fatal check-in/auth) | OK — document API nullability |

---

## Security checklist (targeted)

| Check | Status |
|-------|--------|
| HIE routes org-scoped + permission gates | OK (spot-check) |
| PHI in `console.log` | **FAIL** |
| Session invalid → 401 on `/me` | Added (verify `401` on route schema — prior Part 2) |
| National ID in emergency orchestrator logs | `logger.warn(err)` — ensure err objects redacted |

---

## Spec traceability

PR maps to Kenya SHA / emergency parity / consultation pre-auth themes in foundation docs — **no single hub slice with Approval**. Acceptable if product sign-off is on PR description; migration playbook is mandatory given renumber.

---

## Relation to PR #120

PR #120 (merged L3 workflow / ABAC / RCM locks) set the bar: **permission SSOT**, response schemas on touched routes, explicit state guards. This PR **matches** that direction on HIE auth states and procedure routes, but **regresses** logging hygiene and **introduces migration-order risk** beyond what #120 did.

---

## Recommended GitHub review summary (copy-paste)

> Targeted review (191 files) per HIS checklist — **request changes**.
>
> **Good:** Emergency orchestrator split + `*.public.ts` boundaries; `HIE_AUTHORIZATION_STATUS` / migration 063 alignment; HIE + procedure routes with response schemas; entitlement store 064.
>
> **Blockers:** (1) Migration tail renumbered vs `preview` — dropped `056_seed_hie_department_mappings`, 056–064 content shuffle — needs DBA/reconcile plan; conflicts with other branches on 063/064. (2) Remove PHI `console.log` in `hie.client.ts`.
>
> **Critical:** SHA-agnostic 422 on `DEFAULT_OFFLINE` pre-auth submit blocks private payers; nullable `active_visit_id` / `hie_visit_auth_status` in emergency response schema.
>
> **Follow-up:** snake_case on bulk preauth refresh wire; CI on branch; update PR migration list in description.
>
> Prior review Parts 1–4 comments largely **still open** on latest head.

---

*Reviewed: 2026-12-01 — hub agent, `origin/preview...origin/hie-preauth-implementation` (targeted). No code changes in this review.*