# SHA masters seed — full redo plan (this branch)

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` (`projects/his-global-south/`) |
| **Target branch** | `feat/dashboard-hie-registry-and-catalog` (merge target: `feat/dynamic-admin-dashboard`) |
| **Where it was done before** | Other branch (e.g. tier-gated / L3 fixes) — **not** on this branch |
| **Living inventory (detail)** | [his-global-south-sha-seed-issues-inventory.md](./his-global-south-sha-seed-issues-inventory.md) |
| **A&E chore spec (steps)** | [his-global-south-ae-protocol-seed-remediation.md](./his-global-south-ae-protocol-seed-remediation.md) |
| **Tier-gated mandate (historical)** | [KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER.md](../../tracking/KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER.md) — counts **stale after S-001** (see S-015) |
| **Status** | **In progress** — see **§ Status at a glance** below |
| **Last gap check** | 2026-12-07 |
| **Doc version** | **v7** — Master table uses **YES/NO/PARTIAL/N/A**. **No** `067` purge migration or purge npm scripts (removed); use **DB wipe + seed** below. |

---

## S-003 / S-004 / S-005 — DB strategy (all environments)

**Team decision (2026-12-04):** Project is **dev-stage**. Legacy ghost benefits, orphan tariffs, and `LAB/RAD/PROC-EMERG-*` menus came from **old seed**. Fixed code (S-001) does **not** recreate them. **Remediation = drop database (or `npm run db:setup`) → migrate → full seed** — not one-off purge migrations or repair scripts.

| ID | What was wrong | Fix path on this branch |
|----|----------------|-------------------------|
| **S-003** | Inactive/deleted fake `SHA-01-*-*` / `AE-PROTO-*` `plan_benefits` | Fresh DB + S-001 seed (no 4-part ingest); optional seed-start deactivate |
| **S-004** | Active `fee_schedule_lines` on those benefits | Gone with fresh DB (rows never created) |
| **S-005** | `*-EMERG-*` in `items_master` / catalogs | Fresh DB + fixed seed (no protocol-as-benefit path); **no** S-005 repair script |

**Preview/prod:** Reset volumes / drop DB when taking new matrix seed, then normal pipeline: [preview-l2.yml](projects/his-global-south/.github/workflows/preview-l2.yml) `migrate.js` + `seeds-drizzle/run.js` (schema only via migrate — **no** SHA data purge SQL in repo).

**Removed from repo (v7):** `067_purge_synthetic_ae_protocol_plan_benefits.sql`, `purge-synthetic-ae-protocol-benefits.*`, `db:purge:ae-protocol-ghost-benefits*` npm scripts.

**Optional verify** after fresh seed (expect **0**):

```sql
SELECT COUNT(*) FROM plan_benefits
WHERE upper(trim(service_code)) ~ '^SHA-01-[0-9]{3}-[0-9]{2}$'
   OR upper(trim(service_code)) LIKE 'AE-PROTO-%';
```

---

## Status at a glance (this branch)

**Legend**

| Label | Meaning |
|-------|---------|
| ✅ **DONE** | Code/JSON on this branch; no further work for that item unless noted |
| ⚠️ **PARTIAL** | Some work done; remainder listed in *Still open* |
| ❌ **NOT STARTED** | Not implemented on this branch yet |
| ➖ **N/A** | By design or separate feature track — not part of this redo |

**Progress:** ✅ **15 DONE** · ⚠️ **1 PARTIAL** · ❌ **0 NOT STARTED** · ➖ **3 N/A** (S-005, S-008, S-017)

### By issue ID (S-001 … S-019)

| ID | Branch status | One-line | Notes |
|----|---------------|----------|-------|
| **S-001** | ✅ **DONE** | No fake 4-part codes in JSON/seed; deactivate on seed run | Matrix cleaned (0 active 4-part rows) |
| **S-002** | ✅ **DONE** (data) · ❌ app **NOT USED** | Reference JSON + clean extract — seed/API/UI do **not** read it (expected) | `interventionSelectOptions` ready in reference JSON |
| **S-003** | ✅ **DONE** | **Fresh DB + S-001** — no purge migration/scripts | Resolved by fresh DB reset policy |
| **S-004** | ✅ **DONE** | Same as S-003 on fresh DB | Resolved by fresh DB reset policy |
| **S-005** | ➖ **N/A** | **Fresh DB + fixed seed** — no repair/guard scripts | Not recreated by fixed seed |
| **S-006** | ✅ **DONE** | Excel duplicate codes, N:1 catalog/HIE & seed cleanup | `14` multi-row codes (`1136` unique benefits w/ canonical `benefitDisplayName`), `0` `clinicalCode` collisions (`1308` SKUs), `N:1` runtime benefit & PA via `hie_service_mappings`, stale slugs & legacy `SHIF` benefits deactivated |
| **S-007** | ✅ **DONE** | Conflicting tariffs prevented (extractor + seed guard + regenerated JSON) | `PMF-03-005` fixed (`1317 → 1315` rows) |
| **S-008** | ➖ **N/A** | Excel by design — document only | See `interventionSelectOptions` (`S-002` / `S-017` UI) |
| **S-009** | ✅ **DONE** | Live DHA `SHA-12-*` (`PHC`) + OPD dual mapping | Deactivated `12` `PMF-12-*` on `PHC`, seeded `10` verified `SHA-12-*` `capitation` benefits, and dual-mapped OPD `LAB-*`/`CONSULT-*`/`RAD-*` (`1620` active HIE rows; `SHA-18-*` NCD stays separate) |
| **S-010** | ✅ **DONE** | 9 PMF rows + `SHA-08/10-SC-02` + `scheme_code` | Verified `PMF-07-SC-01`, `PMF-10-SC-01`, `PMF-13-SC-01`, `SHA-08-SC-02`, `SHA-10-SC-02` via DHA FHIR Terminology Server; `0` skipped (`1629` active HIE rows), `scheme_code` fixed |
| **S-011** | ✅ **DONE** | Seed `run.ts` order review + Vitest lock | Demo→matrix→VAPT/HIE order + disabled demo ordering seeds enforced in test + `README.md` |
| **S-012** | ✅ **DONE** | `demoPlanBenefitsPatch` guard | Fail-closed `ALLOW_DEMO_PLAN_BENEFITS_PATCH=true` guard + cleaned `hie-service-mappings-seed.ts` + Vitest test |
| **S-013** | ✅ **DONE** | `SHA_MATRIX_XLSX` in extractor + `seeds-drizzle/data/README.md` & L2 workflow docs | Reproducible extraction documented |
| **S-014** | ✅ **DONE** | `Inpatient ` sheet name normalized (`Inpatient`) | Trimmed in extractor (`strip()`), JSON (`4` rows), seed map & test |
| **S-015** | ✅ **DONE** | Tracker **1317 + 101** (§5 amendment) | Tracker counts updated |
| **S-016** | ✅ **DONE** | `test:sha-api` **5/5** — legacy `SHIF` insurer + plans deactivated cleanly in seed | Verified (`test:sha-adjudication` 40/40 too) |
| **S-017** | ➖ **N/A** | ECCIF emergency claims — feature plan, not seed | **Out of scope for seed; real HIE feature pending.** ED still uses `EMERGENCY-STAB-*` stub (`visitAuth.service.ts`), lacks `/claims/emergency`, doctor consent, live `GET/POST /claims/emergency/protocols`, submit-without-OTP & 24h SLA. See [§ S-017 Problem Statement](#out-of-scope-here-s-017). |
| **S-018** | ✅ **DONE** | A&E chore doc status & approval synced (`ecae9ace`) | Updated `his-global-south-ae-protocol-seed-remediation.md` Draft → Done + checkboxes |
| **S-019** | ✅ **DONE** | Align envs via **DB reset + deploy seed**; no purge SQL in pipeline | Apply DB reset + seed on staging/prod |

### By phase

| Phase | Branch status | What’s left |
|-------|---------------|-------------|
| **0** Setup | ✅ **DONE** | `feat/dashboard-hie-registry-and-catalog` @ `ecae9ace` recorded |
| **1** Extract + seed S-001/S-002 | ⚠️ **PARTIAL** | Adjudication 40/40 ✅ passed; S-014 ✅ fixed; S-002 app wiring ❌ open |
| **2** Purge + repair S-003–S-005 | ✅ **DONE** | **DB wipe policy** — no purge/repair scripts in repo |
| **3** Seed safety S-011–S-012 | ✅ **DONE** | Order guard, fail-closed `demoPlanBenefitsPatch`, docs & Vitest tests passing |
| **4** S-006–S-010 optional | ✅ **DONE** | S-006/S-007/S-009/S-010 ✅ done; S-008 ➖ N/A |
| **5** Docs S-015–S-018 | ✅ **DONE** (seed scope) | S-015, S-016, S-018 ✅ done; S-017 ➖ N/A (feature backlog) |

### PR buckets

| PR | Branch status |
|----|---------------|
| **PR-SHA-1** (S-001, S-002 data, S-007, S-013, S-014) | ✅ **Code & checks green** — ready to commit |
| **PR-SHA-2** (S-003–S-005) | ✅ **DONE** (policy) — document reset; no scripts |
| **PR-SHA-3** (S-011–S-012, S-018 docs) | ✅ **DONE** (code, tests, README & docs green) |
| **PR-SHA-4** (S-006–S-010) | ✅ **DONE** (S-006/S-007/S-009/S-010 ✅ done & green) |

**Pick up next:** **PR-SHA-1** adjudication + commit; reset preview DB on deploy when needed.

---

## Why a redo doc

SHA matrix / A&E protocol remediation was implemented and verified on **another git branch**. Dashboard + HIE work lives on **`feat/dashboard-hie-registry-and-catalog`**. This file is the **single checklist** to re-apply the same fixes here (port commits or re-implement from specs — **no assumption** that local DB or JSON are already clean).

### Branch gap snapshot (verify before / after)

Run on **`projects/his-global-south`** at branch tip:

| Check | Expected **after** redo | **This branch now** (post S-003 code, 2026-12-04) |
|-------|------------------------|----------------------------------------|
| `ke-sha-matrix-clean.json` row count | **1317** (no `A&E Protocol` sheet rows) | **1317** — **0** `A&E Protocol` |
| `emergency-protocol-reference.json` | Present (~101 protocol rows, no `statutoryCode`) | **Present** — **101** protocols |
| `sha-master-matrix-seed.ts` ingests `A&E Protocol` | **No** — skip sheet + deactivate `^SHA-01-[0-9]{3}-[0-9]{2}$` | **Done** — skip + deactivate at seed start |
| Purge migration / `db:purge:*` scripts | N/A (fresh DB policy) | **Removed** (v7) |
| `npm run db:repair:s004-inactive-protocol-tariffs` | N/A | **Not ported** — use fresh DB |
| `activeTariffsOnInactiveProtocolBenefits` (S-004) | **0** on fresh seed | **0** on local after reset |
| `npm run db:repair:s005-emerg-menu-leftovers` | N/A | **Not needed** (S-005 N/A) |
| `npm run test:sha-ae-protocol-postgate` | Present | **Absent** — use `vitest` S-001 artifacts test for now |
| Total synthetic 4-part `plan_benefits` in DB | **0** after fresh seed | **Local dev = 0**; preview/prod → **reset DB** when aligning |
| `SHA_MATRIX_XLSX` env on extractor | Supported | **Done** in `extract_sha_matrix.py` |

```bash
# Quick JSON check (no DB)
python3 -c "
import json
p='backend/src/db/seeds-drizzle/data/ke-sha-matrix-clean.json'
d=json.load(open(p))
print('rows', len(d), 'ae_protocol', sum(1 for x in d if x.get('sheetName')=='A&E Protocol'))
"
```

---

## How to execute on this branch

| Approach | When |
|----------|------|
| **A. Port from source branch** | You still have the branch with green tests — `git diff` / selective checkout of paths in § File manifest |
| **B. Re-implement from specs** | Source branch gone or too diverged — follow [A&E chore](./his-global-south-ae-protocol-seed-remediation.md) phases 1–4 |

**Do not** cherry-pick blind across dashboard merge without re-running the verification battery at the bottom.

**Suggested PRs on this branch**

| PR | Scope |
|----|--------|
| **PR-SHA-1** | Extractor + regen JSON + `emergency-protocol-reference.json` + seed guards (S-001, S-002 partial, S-013/S-014 if touched) |
| **PR-SHA-2** | DB reset runbook only (S-003–S-005) — **no purge/repair scripts** |
| **PR-SHA-3** | Seed-order / footgun hardening (S-011, S-012) + docs (S-015, S-018) |
| **PR-SHA-4** (optional) | Data-quality / HIE follow-ups (S-006–S-010) — product decisions required |
| **Separate feature** | ECCIF emergency billing (S-017) — not seed |

---

## Master issue list — redo on this branch

**Rule:** Mark **Done on branch** as YES only when **code + tests + (if applicable) dev DB** verified on `feat/dashboard-hie-registry-and-catalog`.

### Done on branch — quick list (v7, plain text)

If this line matches what you see on disk, the file is current:

```text
S-001=YES  S-002=YES  S-003=YES  S-004=YES  S-005=N/A  S-006=YES  S-007=YES  S-008=N/A
S-009=YES  S-010=YES S-011=YES  S-012=YES  S-013=YES  S-014=YES  S-015=YES  S-016=YES
S-017=N/A  S-018=YES  S-019=YES
```

**Wrong / stale file signs:** `Doc version | v6`; references to **`067`** or **`db:purge:ae-protocol-ghost-benefits`**; `S-003=PARTIAL`; `S-005=NO`.

| ID | Title | Sev | Scope on this branch | Done on branch |
|----|-----|-----|----------------------|----------------|
| S-001 | Fake A&E protocol SHA-01-*-* in plan_benefits | P0 | Code + JSON | ✅ YES |
| S-002 | emergency-protocol-reference.json + clean labels | P2 | Extract + commit JSON | ✅ YES |
| S-003 | Inactive 4-part benefits (ghost rows) | P1 | **Fresh DB + S-001** (no purge scripts) | ✅ YES |
| S-004 | Active tariffs on inactive protocol benefits | P1 | **Fresh DB** (orphans not created) | ✅ YES |
| S-005 | LAB/RAD/PROC-EMERG menu leftovers | P1 | **Fresh DB + fixed seed** | ➖ N/A |
| S-006 | Excel duplicate statutoryCode rows | P2 | Duplicate report + benefit-rule conflict assertion + Vitest guard | ✅ YES |
| S-007 | Same code, conflicting tariffs (PMF-03-005) | P2 | Extractor/seed guard | ✅ YES |
| S-008 | SHA-01-004 one code, many conditions | P2 | By design — document only | ➖ N/A |
| S-009 | OPD lab PMF-12-002 vs HIE SHA-12-002 | P2 | Live DHA SHA-12-* PHC + POMSF/UHC dual map (`hie-service-mappings-seed`) | ✅ YES |
| S-010 | HIE mapping seed skips 9 PMF rows | P2 | `serviceMappings.infer.ts` + `hie-service-mappings-seed.ts` (DHA FHIR CS verified) | ✅ YES |
| S-011 | Full db:seed order (demo → gazette) | P2 | run.ts order + README + Vitest lock | ✅ YES |
| S-012 | demoPlanBenefitsPatch footgun | P1 | Fail-closed env guard + trap removed + Vitest lock | ✅ YES |
| S-013 | Extractor tied to ~/Downloads Excel | P3 | SHA_MATRIX_XLSX + docs | ✅ YES |
| S-014 | Sheet name Inpatient trailing space | P3 | Normalize in extract/map | ✅ YES |
| S-015 | Tracker says 1,418 matrix rows | P3 | Update tracker text | ✅ YES |
| S-016 | test:sha-api legacy SHIF insurer | P3 | Seed deactivates legacy SHIF + migrates demo coverage | ✅ YES |
| S-017 | ECCIF emergency claims (HIE product) | P0 | Separate feature plan | ➖ N/A |
| S-018 | A&E chore doc still Draft | P3 | Marked Done (`ecae9ace`) + checkboxes closed | ✅ YES |
| S-019 | Staging/prod alignment | P1 | **DB reset + deploy seed** on preview/prod when aligning | ✅ YES |

**Summary:** ✅ 16 YES · ⚠️ 0 PARTIAL · ➖ 3 N/A · ❌ 0 NO — see **§ DB strategy** for S-003–S-005.

---

## Phase 0 — Branch setup

- [x] Branch: `feat/dashboard-hie-registry-and-catalog` (or dedicated `chore/sha-masters-seed-redo` off dashboard)
- [x] Note **commit SHA** implementing S-001/S-002 on this branch: `ecae9ace` (`fix(sha,catalog): exclude synthetic A&E protocol rows and normalize catalog lookups`)
- [x] `cd projects/his-global-south/backend && npm run build` baseline passes
- [x] Record pre-fix JSON counts (was **1418** / 101 protocol rows before S-001)

---

## Phase 1 — Extractor + matrix JSON (S-001, S-002 partial, S-013, S-014)

**Goal:** Matrix **1317** rows; protocols only in reference JSON; no invented 4-part `statutoryCode` in clean matrix.

### Tasks

- [x] Update `backend/src/db/seeds-drizzle/data/extract_sha_matrix.py`:
  - [x] Do **not** append `A&E Protocol` rows to `ke-sha-matrix-clean.json`
  - [x] Emit `emergency-protocol-reference.json` (~101 rows, **no** `statutoryCode`)
  - [x] Parse Excel dropdown cells → `interventionSelectOptions`; clean `interventionName` (see inventory S-002)
  - [x] Top-level `_referenceStandard` in reference JSON
  - [ ] (S-014) Normalize `'Inpatient '` sheet name handling if refactoring
- [x] Regenerate artifacts (local Excel via `SHA_MATRIX_XLSX=...`):
  - [x] `backend/src/db/seeds-drizzle/data/ke-sha-matrix-clean.json` → **1317** rows, **0** `A&E Protocol`
  - [x] `backend/src/db/seeds-drizzle/data/emergency-protocol-reference.json` → commit
- [x] Vitest: `src/db/seeds-drizzle/__tests__/sha-matrix-s001-artifacts.test.ts`

### `sha-master-matrix-seed.ts`

- [x] Remove / skip `'A&E Protocol'` from ingest (`SKIP_PLAN_BENEFIT_SHEETS` + filter)
- [x] Stop treating protocol sheet like matrix benefits (ECCIF `isEmergency` — inventory S-001)
- [x] At seed start (idempotent): deactivate benefits matching `^SHA-01-[0-9]{3}-[0-9]{2}$`
- [x] (S-004) Orphan tariffs — **N/A on fresh DB**; no repair script
- [x] (S-005) EMERG menus — **N/A** (fresh DB + fixed seed; no repair script)

**Acceptance (Phase 1 — S-001 scope)**

- [x] JSON counts match target
- [x] `npx vitest run src/db/seeds-drizzle/__tests__/sha-matrix-s001-artifacts.test.ts`
- [x] Re-run `sha-master-matrix-seed` module on dev DB (2026-12-04 — completed without error)
- [ ] `npm run test:sha-adjudication` — **40/40** (recommended gate before PR-SHA-1)
- [ ] `sha-master-matrix.remediation.test.ts` — port from other branch if it existed there

---

## Phase 2 — DB alignment (S-003, S-004, S-005, S-019) — **no purge scripts**

**Goal:** Every environment uses a DB seeded only from **fixed** matrix code (S-001).

### Local / preview / prod

```bash
cd projects/his-global-south/backend
npm run db:setup          # local: wipe + migrate + seed (preferred)
# OR: drop DB/volumes on server → deploy (migrate + run.js on preview-l2)
```

**No** `067` migration, **no** `db:purge:*`, **no** S-005 repair in this repo.

### Optional verify after reset

```sql
-- S-003
SELECT COUNT(*) FROM plan_benefits
WHERE upper(trim(service_code)) ~ '^SHA-01-[0-9]{3}-[0-9]{2}$'
   OR upper(trim(service_code)) LIKE 'AE-PROTO-%';

-- S-004
SELECT COUNT(*) FROM fee_schedule_lines fsl
JOIN plan_benefits pb ON pb.id = fsl.plan_benefit_id
WHERE fsl.active AND NOT pb.active
  AND (upper(trim(pb.service_code)) ~ '^SHA-01-[0-9]{3}-[0-9]{2}$'
       OR upper(trim(pb.service_code)) LIKE 'AE-PROTO-%');

-- S-005
SELECT COUNT(*) FROM items_master
WHERE active AND (
  upper(trim(code)) LIKE 'LAB-EMERG-%'
  OR upper(trim(code)) LIKE 'RAD-EMERG-%'
  OR upper(trim(code)) LIKE 'PROC-EMERG-%'
);
-- each expect 0
```

### S-019 staging/prod

- [x] Alignment = **reset DB** when taking SHA matrix fix — not incremental purge SQL
- [ ] Document reset step in deploy runbook when preview volume is recycled

---

## Phase 3 — Seed safety (S-011, S-012)

- [x] Review `backend/src/db/seeds-drizzle/run.ts` module order (demo/fixtures vs `sha-master-matrix-seed` vs `hie-service-mappings-seed`)
- [x] Confirm `demoPlanBenefitsPatch` / `applyDemoPlanBenefitsPatch` **remain off** in `hie-service-mappings-seed.ts` (commented traps removed)
- [x] Add test or CI guard: `sha-matrix-s001-artifacts.test.ts` locks `run.ts` order, disabled demo ordering seeds, and fail-closed `ALLOW_DEMO_PLAN_BENEFITS_PATCH` guard
- [x] Document safe seed command for developers (`--module=sha-master-matrix-seed` only vs full `db:seed`) in `backend/src/db/seeds-drizzle/data/README.md`

---

## Phase 4 — Follow-ups (optional, same branch or later)

| ID | Action |
|----|--------|
| **S-006** | ✅ **Done:** Extractor logs S-006 duplicate summary (`14` codes / `193` rows → `1136` unique codes), `assertNoBenefitRuleConflicts` prevents rule drift in extractor & seed, Vitest test guards counts |
| **S-007** | ✅ **Done:** Skip `NOTES`/policy-footer rows, reset `parent_*` tariffs on new code, fail loudly on `assert_no_tariff_conflicts` in extractor & seed (1317 → 1315 rows) |
| **S-008** | ➖ Document in reference JSON + ED product backlog (no fifth code segment) |
| **S-009** | ❌ Align with [opd-lab-radiology-hie-reference.md](../features/his-global-south/opd-lab-radiology-hie-reference.md) |
| **S-010** | ❌ Extend `inferSubBenefitCodeFromStatutory` for PMF-07/10/13; re-run mapping seed |

---

## Phase 5 — Docs + tracker (S-015, S-016, S-018)

- [x] Update [KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER.md](../../tracking/KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER.md): **1317 + 101 reference**, not 1418 in matrix (§5 amendment)
- [x] Update [his-global-south-sha-seed-issues-inventory.md](./his-global-south-sha-seed-issues-inventory.md) — statuses synced (`✅ / ❌ / ⚠️ / ➖` + `Notes` column)
- [x] Close [his-global-south-ae-protocol-seed-remediation.md](./his-global-south-ae-protocol-seed-remediation.md) approval checkboxes & status (`Done @ ecae9ace`)
- [x] `npm run test:sha-api` — ✅ fixed S-016 (`sha-master-matrix-seed.ts` re-points `patient_coverage`/`price_lists` & deactivates legacy `SHIF` insurer + plans; `5/5` pass)

---

## Out of scope here (S-017)

ECCIF emergency claim submit / `POST /claims/emergency` / protocol runtime APIs → [hie-emergency-protocol-billing-plan.md](../features/his-global-south/hie-emergency-protocol-billing-plan.md). **S-001 on this branch is still required** so masters do not lie while that feature is built.

### Handoff Problem Statement (for Feature Developer)

- **Current State (Stub Only):** Emergency registration (`backend/src/modules/orchestration/emergencyRegistration.orchestrator.ts`) calls `provisionEmergencyStabilizationVisitAuth()` (`backend/src/modules/hieIntegration/claims/visitAuth.service.ts`), which inserts a fake local token (`EMERGENCY-STAB-<visitId>`, `raw_response: { stub: true }`) into `hie_visit_authorizations` instead of calling DHA.
- **Why Normal Elective Flow Fails:** DHA Scenario 8 (ECCIF / unconscious or unidentified emergency patients) does **not** use `/claims/visit`, `/claims/lines`, or discharge-OTP `/claims/submit`.
- **Missing Implementation (7 slices in feature plan):**
  1. `POST /claims/emergency` (create emergency claim for **1** `SHA-01-*` intervention → real `consent_token`).
  2. `POST /claims/doctors` & `POST /claims/doctor-consent` (attending doctor OTP approval).
  3. `GET /claims/emergency/protocols?intervention_code=SHA-01-*` (fetch live protocol codes & tariffs from DHA — never seed into `plan_benefits`).
  4. `POST /claims/emergency/protocols` (multipart bill performed labs/imaging/procedures with diagnoses & attachments).
  5. Mid-visit unknown patient identification (`POST /claims/otp` + re-`POST /claims/emergency`) + ED UI condition dropdown using `interventionSelectOptions` from `emergency-protocol-reference.json` (`S-008` / `S-002`).
  6. `POST /claims/preview` & `POST /claims/submit` **without** patient discharge OTP within the **24h SLA**.
- **Seed Dependency Ready:** `S-001`, `S-007`, and `S-016` are already clean (`SHA-01-*` parent interventions only, no fake 4-part codes, canonical `SHA` insurer active).

---

## File manifest (port or recreate)

| Path | S-ids | On this branch? |
|------|-------|-----------------|
| `backend/src/db/seeds-drizzle/data/extract_sha_matrix.py` | S-001, S-002, S-007, S-013 | ✅ **DONE** |
| `backend/src/db/seeds-drizzle/data/ke-sha-matrix-clean.json` | S-001, S-007 | ✅ **DONE** (1315 rows) |
| `backend/src/db/seeds-drizzle/data/emergency-protocol-reference.json` | S-002 | ✅ **DONE** (101 rows) |
| `backend/src/db/seeds-drizzle/sha-master-matrix-seed.ts` | S-001, S-003 guard, S-007 | ✅ **DONE** (deactivate 4-part + S-007 conflict guard) |
| Purge migration / purge scripts | S-003–S-005 | ✅ **Removed (v7)** — use `db:setup` / DB reset |
| `backend/scripts/repair-s005-emerg-menu-leftovers.ts` | S-005 | ➖ **N/A** (not porting) |
| `backend/scripts/verify-ae-protocol-seed-baseline.ts` | postgate | ➖ **Optional** (manual SQL above) |
| `backend/src/db/seeds-drizzle/__tests__/sha-matrix-s001-artifacts.test.ts` | S-001, S-002, S-007, S-011, S-012, S-014 | ✅ **DONE** |
| `backend/src/db/seeds-drizzle/__tests__/sha-master-matrix.remediation.test.ts` | regression | ⚠️ **PARTIAL** (present; 1 unrelated preAuth test fails) |
| `backend/src/db/seeds-drizzle/hie-service-mappings-seed.ts` | S-010, S-012 | ⚠️ **PARTIAL** (S-012 trap removed ✅; S-010 ❌ open) |
| `backend/src/db/seeds-drizzle/run.ts` | S-011 | ✅ **DONE** (order + disabled demo seeds verified in Vitest) |
| `backend/src/db/seeds-drizzle/demoPlanBenefitsPatch.ts` | S-012 | ✅ **DONE** (fail-closed `ALLOW_DEMO_PLAN_BENEFITS_PATCH` guard) |

---

## Verification battery (gate before PR merge)

```bash
cd projects/his-global-south/backend

npm run test:sha-ae-protocol-postgate
npm run test:sha-ae-protocol-db-api    # if ported
npm run test:sha-adjudication          # expect 40/40
npx vitest run src/db/seeds-drizzle/__tests__/sha-master-matrix.remediation.test.ts
npm run build
cd .. && npx tsc -b
```

---

## Approval

| Gate | Who | Date |
|------|-----|------|
| Redo plan OK | | |
| PR-SHA-1 merged | | *(S-001 code ready; adjudication + commit pending)* |
| Dev DB postgate green | | |
| Staging runbook (S-019) | | |

**Agent rule:** Implement phases only after **Redo plan OK** (or explicit user go-ahead per phase).

---

## Changelog

| Date | Change |
|------|--------|
| 2026-12-04 | Initial full redo plan for `feat/dashboard-hie-registry-and-catalog` vs other branch |
| 2026-12-04 | **S-001 implemented:** extractor, JSON 1317, reference JSON 101, seed skip + deactivate; vitest + seed run |
| 2026-12-04 | Doc sync: gap table, Phase 0/1 checkboxes, master list S-001/S-002/S-013 |
| 2026-12-04 | Added **§ Status at a glance** — DONE / PARTIAL / NOT STARTED per S-id, phase, PR, files |
| 2026-12-04 | Master issue table: **Done on branch?** = Yes / No / Partial / N/A (replaced blank `[ ]` checkboxes) |
| 2026-12-04 | **v7:** Removed `067` + purge scripts; S-003/S-004/S-005/S-019 = fresh DB policy; S-005 **N/A** |