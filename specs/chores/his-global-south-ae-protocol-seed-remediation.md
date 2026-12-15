# Chore: A&E Protocol seed remediation (S1–S6)

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Type** | Seed + data hygiene (no HIE emergency API in this chore) |
| **Prerequisite for** | [HIE emergency plan](../features/his-global-south/hie-emergency-protocol-billing-plan.md) — matrix must not fake `protocol_code` on `plan_benefits` |
| **Aligns with** | Pure Gazette mandate ([KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER](../../tracking/KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER.md) Mandate 1) — removes **101 synthetic** rows, not gazette interventions |
| **Authority (domain)** | DHA emergency protocols via `GET /claims/emergency/protocols`; interventions in terminology / create body |
| **Status** | **Done** (`ecae9ace` on `feat/dashboard-hie-registry-and-catalog` + follow-ups verified locally; staging/prod DB reset pending S-019) |

---

## Solution summary (one page)

**Problem:** `extract_sha_matrix.py` turned Excel **A&E Protocol** rows into fake statutory codes (`SHA-01-003-01`) in `plan_benefits`. DHA bills emergency **protocols** via GET/POST emergency APIs — **not** matrix seed.

**Fix:** (1) Stop ingesting protocols into `ke-sha-matrix-clean.json`. (2) Harden seed to skip protocol sheet. (3) Deactivate existing 4-part benefits in DB (+ optional idempotent hook on seed). (4) Verify.

**This chore does not enable ECCIF claim submit** — stub auth and `/claims/lines` remain until the emergency HIE plan.

### Data rule (target architecture)

| Data | Where it lives | Seed into `plan_benefits`? |
|------|----------------|----------------------------|
| **Interventions** (`SHA-01-003`, main `A&E` sheet) | National matrix | **Yes** (3-part, parent `SHA-01`) |
| **Protocols** (Haemogram, RBS, …) | DHA `GET …/emergency/protocols` at runtime | **No** |
| Excel protocol list (optional) | `emergency-protocol-reference.json` | **No** — no `statutoryCode` |
| Hospital orders (optional) | `LAB-EMERG-*` / catalog | **Catalog only** — never as plan `service_code` |

### What gets fixed vs not

| Fixed after this chore | Still separate work |
|------------------------|---------------------|
| Fake protocol seed + JSON pollution | `POST /claims/emergency` |
| DB active `SHA-01-*-NN` benefits (after Layer 3) | Protocol GET/POST, outbox, ED UI |
| Future re-pollution (Layers 1–2 + recommended Layer 3 hook) | `EMERGENCY-STAB-*` stub, adapter `/claims/lines` |

### Dependency graph

```text
[A&E Protocol Seed Remediation] ──prerequisite──▶ [Emergency HIE Slices 1–7]
        │
        └── improves Pure Gazette (Mandate 1) narrative (−101 synthetic benefits)

Parallel: [OPD lab SHA-12-002 reference] — no blocker
```

### Execution order

1. Phase 0 — decisions + owner OK  
2. Phase 1 — extractor + regen JSON  
3. Phase 2 — seed guards (+ optional catalog-only)  
4. Phase 3 — DB deactivate (+ 3b children / in-flight refs)  
5. Phase 4 — verification + adjudication suite  
6. (Later) Emergency HIE implementation  

### Suggested PR split

| PR | Contents |
|----|----------|
| **PR 1** | Phase 1–2 code + `ke-sha-matrix-clean.json` + `emergency-protocol-reference.json` |
| **PR 2 / runbook** | Phase 3 SQL on staging/prod + tracker/changelog note |

---

## Problem (what exists today)

| ID | Issue | Evidence |
|----|--------|----------|
| S1 | 101 `A&E Protocol` rows in `ke-sha-matrix-clean.json` | `sheetName === "A&E Protocol"` count |
| S2 | Invented 4-part `statutoryCode` (`SHA-01-003-01`) | `extract_sha_matrix.py` L207–209 |
| S3 | No `shaPackageCode` on protocol rows | 0/101 in JSON → orphan `plan_benefits` |
| S4 | `LAB-EMERG-*` / `RAD-EMERG-*` linked as **statutory** `service_code` | Seed inserts `plan_benefits.service_code = statutoryCode` |
| S5 | Excel max billable on benefits | Not DHA `protocolCode` / `applicableTariff` |
| S6 | ECCIF (+ other plans) ingest protocol rows | `filterItem` treats `'A&E Protocol'` as emergency → seeds benefits |

**Keep:** `A&E` sheet (~19 rows) = real **3-part interventions** (`SHA-01-003`, …).

---

## Target state

| Layer | A&E **interventions** (`A&E` sheet) | A&E **protocols** (`A&E Protocol` sheet) |
|-------|-------------------------------------|--------------------------------------------|
| `plan_benefits` | Yes — 3-part codes only, parent `SHA-01` | **No** |
| Hospital catalog | Optional | Optional `LAB-EMERG-*` etc. for **orders only** — **no** plan `service_code` |
| HIE claim | Separate feature plan | `protocolCode` from GET only |

### `emergency-protocol-reference.json` (Option A — **chosen**)

Path: `backend/src/db/seeds-drizzle/data/emergency-protocol-reference.json`

```json
{
  "sourceWorkbook": "Revised POMSF Benefits Tariffs Matrix 19.03.2026.xlsx",
  "sheetName": "A&E Protocol",
  "protocols": [
    {
      "parentInterventionCode": "SHA-01-003",
      "interventionName": "Cardiac/Respiratory Arrest",
      "subIntervention": "Laboratory",
      "protocolName": "Random Blood Sugar",
      "maxBillableKes": 333,
      "suggestedCatalog": "lab_test_catalog",
      "suggestedClinicalCode": "LAB-EMERG-RANDOM-BLOOD-SUGAR"
    },
    {
      "parentInterventionCode": "SHA-01-004",
      "interventionName": "Severe burns",
      "interventionSelectOptions": [
        "Severe burns",
        "Head Injuries",
        "Severe Wounds",
        "Multiple Fractures"
      ],
      "subIntervention": "Procedures",
      "protocolName": "Chest tube insertion",
      "maxBillableKes": 1500,
      "suggestedCatalog": "service_catalog",
      "suggestedClinicalCode": "PROC-EMERG-CHEST-TUBE-INSERTION"
    }
  ]
}
```

- **No `statutoryCode`** — not authoritative for claims.  
- Emit row only when **`protocolName`** (Excel col 5) is non-empty.  
- Forward-fill `parentInterventionCode` from col 2 when merged cells empty.  
- Excel “Insert a drop-down…” cells → **`interventionSelectOptions`** (parsed numbered list); **`interventionName`** from main `A&E` sheet when available (see inventory **S-002**).

**Rejected for primary path:** Option B (`matrixIngest: false` on fake codes) — codes remain in git and human error can re-enable ingest.

---

## Phase 0 — Decisions (before implement)

| # | Decision | Options | Record choice |
|---|----------|---------|---------------|
| D1 | Protocols ∉ `plan_benefits` permanently | Required for DHA alignment | ☑ Owner OK (Option A chosen) |
| D2 | Catalog from reference JSON | **(a)** catalog-only seed from reference **(b)** ED uses generic lab catalog only — document choice | ☑ (b) Reference JSON informational only (M6) |
| D3 | Idempotent deactivate on seed run | **Mandatory (M1)** — call same SQL predicate at start of `shaMasterMatrixSeed.run` for new envs / Mandate 3 | ☑ Implemented (`sha-master-matrix-seed.ts`) |
| D4 | Prod SQL runbook owner | Replaced by fresh DB / wipe policy (`db:setup` / drop DB + deploy seed) | ☑ Fresh DB policy (redo plan v7) |

---

## Phase 1 — Extractor (`extract_sha_matrix.py`)

**Goal:** Stop polluting `ke-sha-matrix-clean.json` with fake statutory rows.

1. For `sheet_name == 'A&E Protocol'`: append to **`protocol_reference` list**, **not** `extracted`.  
2. Do **not** run `f"{parent_code}-{code_counter:02d}"`.  
3. Write `emergency-protocol-reference.json` at end of `main()`.  
4. Forensic DDL validation runs **only** on `extracted` (matrix items).

**Regenerate:**

```bash
cd projects/his-global-south/backend/src/db/seeds-drizzle/data
python3 extract_sha_matrix.py
```

Excel path in script: `~/Downloads/Revised POMSF Benefits  Tariffs Matrix 19.03.2026.xlsx`.

**Phase 1 verify:**

| Check | Expected |
|-------|----------|
| `A&E Protocol` rows in clean JSON | **0** |
| `A&E` main rows in clean JSON | **~19** |
| Reference `protocols` length | **~90–101** (fewer if empty-name rows skipped) |

---

## Phase 2 — Seed (`sha-master-matrix-seed.ts`)

**Goal:** Never insert `plan_benefits` for protocol sheet; optional catalog-only.

1. **Central guard** before child `plan_benefits` INSERT:

```ts
const SKIP_PLAN_BENEFIT_SHEETS = new Set(['A&E Protocol']);
if (SKIP_PLAN_BENEFIT_SHEETS.has(it.sheetName)) continue;
```

2. **ECCIF `filterItem`:** remove `'A&E Protocol'` from emergency sheet list:

```ts
const isEmergency = ['A&E', 'Critical Care Services'].includes(it.sheetName);
```

3. **If D2 = (a):** load `emergency-protocol-reference.json` → upsert catalog rows **without** `plan_benefits`.  
4. **Remove** unused `'A&E Protocol'` from `SHEET_TO_SERVICE_CATEGORY` if applicable.

5. **Recommended (D3):** at start of `run`, idempotent:

```sql
UPDATE plan_benefits SET active = false, updated_at = now()
WHERE active = true
  AND upper(trim(service_code)) ~ '^SHA-01-[0-9]{3}-[0-9]{2}$';
```

Also preview for legacy `AE-PROTO-*` codes if any exist in DB.

---

## Phase 3 — Existing databases (purge)

Seeds upsert by `service_code`; **removed JSON rows stay `active: true`** until deactivated.

### 3a — Deactivate synthetic protocol benefits

**Preview:**

```sql
SELECT plan_id, service_code, display_name, active
FROM plan_benefits
WHERE active = true
  AND upper(trim(service_code)) ~ '^SHA-01-[0-9]{3}-[0-9]{2}$'
ORDER BY service_code;
```

**Apply:**

```sql
UPDATE plan_benefits
SET active = false, updated_at = now()
WHERE active = true
  AND upper(trim(service_code)) ~ '^SHA-01-[0-9]{3}-[0-9]{2}$';
```

Optional scope (multi-plan DBs):

```sql
-- AND plan_id IN (SELECT id FROM insurer_plans WHERE code IN ('ECCIF','SHIF','POMSF','PHC'));
```

**Re-run** after code deploy:

```bash
npx tsx src/db/seeds-drizzle/run.ts --module=sha-master-matrix-seed
```

### 3c — Ghost rows (S-003) — **fresh DB policy (dashboard branch)**

**Do not** use purge migrations or `db:purge:ae-protocol-ghost-benefits` (removed from repo).

```bash
cd projects/his-global-south/backend
npm run db:setup    # local
# preview/prod: drop database / recycle volume → deploy (migrate + seed)
```

S-001 seed prevents new 4-part benefits; legacy ghosts only exist on **old** databases.

### 3b — Dependent data & enrollment (staging-proven)

| Check | Action if needed |
|-------|------------------|
| `fee_schedule_lines` / `plan_benefit_limits` / `plan_cost_sharing` for deactivated benefit ids | **`npm run db:repair:s004-inactive-protocol-tariffs:apply`** (S-004); seed also deactivates protocol tariffs at run start |
| `items_master` enrolled from protocol benefits (tier-gated auto-enroll) | **Fresh DB** — no `LAB-EMERG-*` leftovers; S-005 repair script **not** used on dashboard branch |
| `claim_lines` / drafts referencing deactivated `plan_benefit_id` | Expect inactive benefit in UI; no code change unless product requires |
| `sha-documents-requirements.json` / doc map keys `SHA-01-*-NN` | Grep repo; remove or remap if present |
| Legacy `AE-PROTO-*` `service_code` in DB | Extend deactivate pattern if found |

Reference: [KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER](../../tracking/KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER.md) Phase 2 purge pattern.

---

## Phase 4 — Verification & regression

### Principal test battery (order matters)

Run on **local dev DB** (or staging) after each PR; treat failures as **merge blockers**.

| Layer | Command / action | Gate |
|-------|------------------|------|
| **T0 — Snapshot** | `npm run test:sha-ae-protocol-baseline` (`--mode=pre` default) | Store JSON + DB output before first implement PR |
| **T1 — Extract artifacts** | Re-run `extract_sha_matrix.py`; diff `ke-sha-matrix-clean.json` | Matrix **1317** items; **0** `A&E Protocol`; **0** 4-part codes in file; `emergency-protocol-reference.json` **~101** rows, **no** `statutoryCode` |
| **T2 — Post structural** | `npm run test:sha-ae-protocol-postgate` | Script exits **0** (V1–V3 below) |
| **T3 — SHA masters intact** | `npx tsx src/db/seeds-drizzle/run.ts --module=sha-master-matrix-seed` **twice** | Second run: **no** new 4-part benefits; plan counts stable vs T2 |
| **T4 — Adjudication** | `npm run test:sha-adjudication` | **40/40** (UC8 still uses **`SHA-01-003`** resuscitation on ECCIF) |
| **T5 — API smoke** | `npm run test:sha-api` (if payer catalog endpoints touched) | green |
| **T6 — Build** | `npm run build` + `npm test` (seed-related if added) | green |
| **T7 — Staging 3b** | Phase 3 SQL + enrollment/doc audit checklist | No active enrollments on deactivated protocol benefits |

**Automated gate script:** `projects/his-global-south/backend/scripts/verify-ae-protocol-seed-baseline.ts` (wired as `test:sha-ae-protocol-baseline` / `test:sha-ae-protocol-postgate`).

### Baseline captured (dev, 2026-12-04 — pre-implement)

| Signal | Value | Notes |
|--------|------:|-------|
| Matrix items | 1418 | −101 after remediation → **1317** |
| `A&E Protocol` sheet rows | 101 | must → **0** |
| Main `A&E` sheet rows | 19 | preserve (Excel duplicate lines → **12 distinct** `SHA-01-NNN`) |
| 4-part codes in JSON | 99 | must → **0** |
| Active 4-part `plan_benefits` (all plans) | **295** | ~99 codes × POMSF/SHIF/ECCIF — must → **0** |
| ECCIF distinct `SHA-01-NNN` | **12** | **must not drop** post-fix |
| ECCIF active benefits | 185 | expect **~−101** (→ ~84) after seed + deactivate |
| POMSF active benefits | 1263 | expect **~−101** |
| PHC active benefits | 2971 | **unchanged** (PHC filter never ingested protocol sheet) |
| Adjudication suite | **40/40** | re-run after T2; UC8 is the ECCIF smoke test |

### Checklist table

| # | Check | How | Expected |
|---|-------|-----|----------|
| V1 | Clean JSON | postgate / `jq` | **0** `A&E Protocol` rows |
| V2 | Active 4-part benefits | postgate / SQL | **0** |
| V3 | Active A&E interventions | postgate: **distinct** `^SHA-01-[0-9]{3}$` on ECCIF | **≥12** (19 Excel rows, duplicate statutory codes) |
| V4 | Seed source totals | Python sim / seed logs | POMSF source **1317**; ECCIF filter **231** (−101 vs today’s **332**) |
| V5 | Product | Payer / statutory lookup | no `SHA-01-003-01` |
| V6 | Adjudication | `npm run test:sha-adjudication` | **40/40** |
| V7 | Build | `npm run build` + tests | green |
| V8 | Re-seed idempotency | seed module ×2 | counts unchanged; 4-part stay 0 |

**Communicate:** intervention matrix count drops by **101 synthetic** rows — not loss of gazette coverage. Protocol names live only in **`emergency-protocol-reference.json`** until HIE emergency protocol APIs ship.

---

## S-table → fix mapping

| ID | Fix |
|----|-----|
| S1 | Extract stops adding 101 rows to clean JSON |
| S2 | Remove counter suffix logic for protocol sheet |
| S3 | Only 3-part rows get `shaPackageCode` + parent on main `A&E` sheet |
| S4 | Catalog optional; no `plan_benefits.service_code` for protocols |
| S5 | Protocol tariffs not on benefits; HIE GET later |
| S6 | ECCIF filter + skip set excludes `A&E Protocol` |

---

## Out of scope (this chore)

- `POST /claims/emergency`, `GET/POST …/emergency/protocols` ([emergency plan](../features/his-global-south/hie-emergency-protocol-billing-plan.md))
- OPD lab bucket `SHA-12-002` ([OPD lab reference](../features/his-global-south/opd-lab-radiology-hie-reference.md))
- Mapping clinical orders → `protocolCode` at billing time (emergency Slice 4)

---

## Principal architect audit — conditions for approval

| # | Condition | Status |
|---|-----------|--------|
| C1 | Owner: protocols ∉ `plan_benefits` permanently | ☑ Verified (`ecae9ace` — `0` protocol rows in matrix JSON & DB) |
| C2 | Phase 0 D2 catalog-only decision recorded | ☑ Option (b) — reference JSON only until HIE Slice 4 |
| C3 | Phase 3b runbook executed on staging | ☐ Pending staging/prod deploy + DB reset (tracked in S-019) |
| C4 | Phase 4 V6 adjudication gate passed | ☑ `npm run test:sha-adjudication` **40/40** passed |
| C5 | Tracker/changelog: Mandate 1 −101 synthetic benefits note | ☑ Tracker §5 amended |
| C6 | D3 idempotent deactivate in seed (mandatory M1) | ☑ Implemented in `sha-master-matrix-seed.ts` |

---

## Senior solution architect audit — pass 2 (2026-12-04)

**Auditor role:** Senior SA (one level above solution author / principal pass).  
**Verdict:** **Approve for implement** — architecture and phasing are sound — **only after** mandatory amendments **M1–M8** below. Do not treat this as “docs-only”; several items are **release blockers**.

### What the junior solution got right

| Area | Assessment |
|------|------------|
| **Domain boundary** | Correct split: **interventions** in matrix / `plan_benefits`; **protocols** on DHA GET/POST only. Aligns with [emergency HIE plan](../features/his-global-south/hie-emergency-protocol-billing-plan.md) §1. |
| **Root cause** | Correctly traces S1–S6 to `extract_sha_matrix.py` counter suffix + POMSF `filterItem: () => true` + ECCIF emergency sheet list. |
| **Option A** | Right rejection of Option B (fake codes in git). Reference JSON without `statutoryCode` is the correct staging artifact until HIE ships. |
| **Layered fix** | Extract → seed guard → DB deactivate → verify matches how `ON CONFLICT … WHERE active = true` behaves in `sha-master-matrix-seed.ts` (removed JSON alone does **not** deactivate existing rows). |
| **Test battery** | T0–T4 ordering is production-grade; V3 correction (**12 distinct** `SHA-01-NNN`, not 19 rows) shows evidence-based tuning. |
| **Scope discipline** | Explicit out-of-scope for HIE APIs avoids a toxic “fix seed + wire claims” mega-PR. |

### Mandatory amendments (implement blockers)

| ID | Gap | Required change |
|----|-----|-----------------|
| **M1** | **C6 still “recommended”** | Elevate **D3 idempotent deactivate** to **mandatory** in seed `run()` **before** any child `plan_benefits` INSERT. Rationale: partial unique index is on **`active = true`** only; soft-deactivated rows do not block a future re-INSERT if polluted JSON ever returns. Layers 1–2 are necessary; D3 is the **safety belt** for Mandate 3 / re-seed. Update C6 row and Approval gate. |
| **M2** | **Mandate 1 narrative conflict** | [KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER](../../tracking/KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER.md) states **1,418** gazetted interventions and “✅ COMPLETED”. This chore correctly lowers the matrix to **1,317** (101 were **never** gazette statutory codes). C5 must **amend tracker §1 and Phase 4.1 expected counts** (not a footnote). Otherwise ops will treat post-fix as regression. |
| **M3** | **SHIF drop asymmetry** | Dev baseline: 4-part benefits **SHIF 97**, POMSF 99, ECCIF 99 (not uniform 101). Extend V4 / postgate to assert **SHIF −97±2**, **POMSF/ECCIF −99±2**, or one SQL grouped check — not only “~101”. |
| **M4** | **Postgate `pre` branch is dead code** | `assertPost(…, pre?)` delta checks never run — `runAeProtocolSeedBaseline` does not load a saved T0 snapshot. Either persist T0 JSON next to CI artifacts and pass into `--mode=post`, or delete `pre` logic and document **manual** compare of T0 vs T2 DB blocks. |
| **M5** | **Excel reproducibility** | Phase 1 hardcodes `~/Downloads/…xlsx`. Mandate **one of**: (a) commit workbook under `seeds-drizzle/data/vendor/` (or LFS), (b) `SHA_MATRIX_XLSX` env var + documented hash, (c) CI job that only validates committed JSON/reference (no re-extract). Without this, “regen JSON” is not auditable across machines. |
| **M6** | **D2 default** | If implementer stalls on D2: default **(b) ED uses existing national lab/rad catalogs**; reference JSON is **docs-only** until HIE Slice 4. If **(a)**, add explicit gate: catalog upsert **must not** set `items_master.billing_code` to any 4-part or `AE-PROTO-*` string, and must not create `plan_benefits`. |
| **M7** | **Automated seed guard test** | Tracker cites `sha-master-matrix.remediation.test.ts` — **not present** in repo. Add a **small vitest** (or extend postgate): given fixture item `{ sheetName: 'A&E Protocol', … }`, assert **no** `plan_benefits` path; ECCIF filter excludes it. Prevents regression without full Excel. |
| **M8** | **Deploy ordering runbook** | PR1 without Phase 3 leaves **295** active 4-part benefits until seed+SQL. Document exact sequence: **merge PR1 → run seed (with M1) → run Phase 3 SQL if any 4-part remain → postgate → adjudication**. Staging must not mark “done” after JSON-only. |

### Non-blocking improvements (should-fix)

| ID | Note |
|----|------|
| N1 | Remove stale `'A&E Protocol'` from `SHEET_TO_SERVICE_CATEGORY` **and** grep repo for the string so tests/docs don’t reintroduce it. |
| N2 | Phase 3b: add SQL to find `items_master` / `receipt_items` where `billing_code` ~ `^SHA-01-[0-9]{3}-[0-9]{2}$` (not only `plan_benefit_id` FK). |
| N3 | After fix, update **expected canonical counts** in tracker (e.g. ECCIF **~84** active benefits vs historical **179** — reconcile parents + duplicates vs raw matrix rows). |
| N4 | Document that Excel **duplicate intervention lines** (`SHA-01-004` ×4) are **source quirks**; seed idempotency by `service_code` is correct; do not “fix” to 19 DB rows in this chore. |
| N5 | Wire `test:sha-ae-protocol-postgate` into CI (optional job) once PR1 lands — same tier as adjudication for SHA-touching PRs. |

### Risk register (accepted if M1–M8 done)

| Risk | Mitigation in plan | Residual |
|------|-------------------|----------|
| Clinicians had menus on fake codes | Deactivate + adjudication `not_enrolled` | **Intended** — communicate before prod SQL |
| Orphan `LAB-EMERG-*` in `items_master` | 3b + optional D2 | May need one-time menu cleanup SQL (N2) |
| ECCIF UC8 only tests `SHA-01-003` | T4 40/40 | Does not prove every distinct intervention tariff — acceptable for this chore |
| HIE still unusable post-chore | Out of scope | **Expected** — chore is prerequisite, not ECCIF go-live |

### Updated approval conditions (senior)

| # | Condition | Was | Now |
|---|-----------|-----|-----|
| C6 | Idempotent deactivate in seed | Recommended | ☑ **Done (M1)** (`sha-master-matrix-seed.ts`) |
| C7 | Tracker Mandate 1 count **1317** (later **1315** after S-007) + revised plan totals | — | ☑ **Done (M2, S-015)** |
| C8 | Postgate covers SHIF/POMSF/ECCIF deltas | — | ☑ **Verified locally** (`test:sha-api` **5/5**, DB `active_4part = 0`; S-003 fresh DB policy) |
| C9 | Seed regression test or fixture gate | — | ☑ **Done (M7)** (`sha-matrix-s001-artifacts.test.ts` **7/7**) |

**Senior sign-off / implementation record:** ☑ Local implementation landed (`ecae9ace` + S-007/S-011/S-012/S-013/S-014/S-016); staging/prod alignment tracked in S-019.

---

## Approval

| Gate | |
|------|---|
| Phase 0 decisions (D1–D4) complete | ☑ |
| Principal conditions C1–C2, C4–C6 (C3 staging pending S-019) | ☑ |
| Local dev Phase 3 + 4 verified (`40/40` adjudication, `5/5` API, `7/7` vitest) | ☑ |
| **Implemented (`ecae9ace` + follow-ups)** | ☑ |

**Branch / Commit:** `feat/dashboard-hie-registry-and-catalog` @ `ecae9ace` **Date:** `2026-12-07`

---

## Changelog

| Date | Change |
|------|--------|
| 2026-12-04 | Initial chore (S1–S6, Layers 1–3) |
| 2026-12-04 | Post audit: solution summary, Phase 0/3b/4, data rule, DHA alignment, Option A chosen, idempotent seed hook, PR split, approval conditions |
| 2026-12-04 | Principal test battery + `verify-ae-protocol-seed-baseline.ts`; V3 = 12 distinct SHA-01-NNN; dev baselines + 40/40 adjudication pre-fix |
| 2026-12-04 | Senior SA pass-2 audit: verdict approve w/ M1–M8, C6→mandatory, C7–C9 |
| 2026-12-07 | **Done (S-018 sync):** Status updated Draft → Done for commit `ecae9ace` + follow-ups (S-007 `1317→1315`, S-011/S-012 guards, S-013 docs, S-014 normalized `Inpatient`, S-016 `test:sha-api` `5/5`); Phase 0 & C1–C9 checkboxes closed locally (staging DB reset pending S-019) |