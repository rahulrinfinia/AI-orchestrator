# Inventory: Kenya SHA seeding & matrix data issues (`his-global-south`)

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` (`projects/his-global-south/`) |
| **Type** | Living issue inventory (no implementation in this doc) |
| **Related** | [A&E protocol remediation](./his-global-south-ae-protocol-seed-remediation.md) (done locally), [tier-gated tracker](../../tracking/KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER.md), [OPD lab / rad HIE](../features/his-global-south/opd-lab-radiology-hie-reference.md), [Emergency HIE](../features/his-global-south/hie-emergency-protocol-billing-plan.md) |
| **Last reviewed** | 2026-12-04 |
| **Evidence env** | Local dev Postgres (`DATABASE_URL` → port **5436**) unless noted |

---

## How to read this doc

| Column | Meaning |
|--------|---------|
| **Status** | `Fixed` · `Open` · `Partial` · `By design` · `Docs debt` |
| **Severity** | `P0` billing wrong · `P1` noisy DB/menus · `P2` future HIE/UX · `P3` hygiene/docs |
| **Owner track** | Seed/matrix · DB runbook · HIE/product · Docs only |

**Fixed (local)** = code/data changed and verified on **this machine’s dev DB**; staging/prod may still need deploy + seed/SQL.

---

## Summary table

| ID | Title | Severity | Status |
|----|--------|----------|--------|
| [S-001](#s-001--fake-ae-protocol-rows-in-plan_benefits) | Fake A&E protocol `SHA-01-*-*` in `plan_benefits` | P0 | **Fixed** (local) |
| [S-002](#s-002--emergency-protocol-referencejson-not-used--dirty-labels) | `emergency-protocol-reference.json` unused + dirty labels | P2 | **Partial** (labels fixed in extract) |
| [S-003](#s-003--inactive-4-part-benefits-still-in-db-soft-delete) | 295 inactive 4-part benefits (ghost rows) | P1 | **Script ready** (run purge per env) |
| [S-004](#s-004--active-fee_schedule_lines-on-inactive-protocol-benefits) | Active tariff lines on inactive protocol benefits | P1 | **Fixed local** / repair script for server |
| [S-005](#s-005--lab-rad-proc-emerg-items_master-leftovers) | `LAB/RAD/PROC-EMERG-*` menu leftovers | P1 | **Fixed local** / repair for server |
| [S-006](#s-006--excel-duplicate-statutorycode-rows) | Duplicate `statutoryCode` in matrix (Hematonc, A&E) | P2 | **Open** |
| [S-007](#s-007--duplicate-code-with-conflicting-tariffs) | Same code, different tariffs (`PMF-03-005`) | P2 | **Open** |
| [S-008](#s-008--ae-one-code-multiple-clinical-conditions) | `SHA-01-004` one code, many conditions | P2 | **By design** (Excel) |
| [S-009](#s-009--pmf-12-002-vs-sha-12-002-opd-lab-naming) | OPD lab `PMF-12-002` vs HIE `SHA-12-002` | P2 | **Open** (product/HIE) |
| [S-010](#s-010--hie-mapping-seed-skips-9-pmf-matrix-rows) | HIE mappings skip 9 PMF rows | P2 | **Open** |
| [S-011](#s-011--full-dbseed-order-demo--gazette) | Full `db:seed` demo modules before matrix | P2 | **Open** (risk) |
| [S-012](#s-012--demoplanbenefitspatch-footgun) | `demoPlanBenefitsPatch` if re-enabled | P1 | **Open** (latent) |
| [S-013](#s-013--excel-extract-not-reproducible-in-ci) | Extractor tied to `~/Downloads` Excel | P3 | **Open** |
| [S-014](#s-014--inpatient-sheet-trailing-space) | Sheet name `Inpatient ` (trailing space) | P3 | **Open** |
| [S-015](#s-015--tracker-mandate-1-count-1418-stale) | Tracker still says 1,418 matrix rows | P3 | **Docs debt** |
| [S-016](#s-016--testsha-api-legacy-shif-insurer-check) | `test:sha-api` 4/5 legacy SHIF insurer | P3 | **Open** (env) |
| [S-017](#s-017--eccif-emergency-claims-not-seed) | ECCIF HIE emergency rail (not seed) | P0 product | **Open** (feature) |
| [S-018](#s-018--ae-protocol-chore-doc-still-draft) | A&E chore doc status Draft | P3 | **Docs debt** |
| [S-019](#s-019--stagingprod-not-aligned) | Fix only on local dev DB | P1 | **Open** (ops) |

---

## S-001 — Fake A&E protocol rows in `plan_benefits`

| | |
|--|--|
| **Status** | **Fixed** (local dev DB + repo artifacts) |
| **Severity** | P0 (was billing/catalog pollution) |

**What was wrong:** Excel `A&E Protocol` sheet was turned into invented 4-part codes (`SHA-01-003-01`, …) and seeded into `plan_benefits` on ECCIF/POMSF/SHIF. DHA bills emergency **protocols** via `GET/POST …/emergency/protocols`, not matrix benefits.

**What we did:**

- `extract_sha_matrix.py` — protocols → `emergency-protocol-reference.json` only; matrix **1317** rows (no protocol sheet).
- `sha-master-matrix-seed.ts` — skip `A&E Protocol`; idempotent deactivate `^SHA-01-[0-9]{3}-[0-9]{2}$` at seed start.
- Verified: postgate **0** active 4-part; adjudication **40/40**; payer/platform list APIs **0** fake codes.

**Refs:** [his-global-south-ae-protocol-seed-remediation.md](./his-global-south-ae-protocol-seed-remediation.md)

---

## S-002 — `emergency-protocol-reference.json` unused + dirty labels

| | |
|--|--|
| **Status** | **Partial** — extract labels fixed 2026-12-04; still **not wired** to app |
| **Severity** | P2 |

**Explanation:** File is **not read** by seed, API, or UI today. Only written by the extractor and checked in tests (exists, ~101 rows, no `statutoryCode`).

**Data quality (after extract fix):** Excel UI cells (`Insert a drop-down… 1. … 2. …`) are **no longer** copied into `interventionName`. Parser fills **`interventionSelectOptions`** (all numbered choices) and sets **`interventionName`** from main **`A&E`** sheet name when available (e.g. `SHA-01-004` → “Severe burns” + options list includes burns / head injury / wounds / fractures).

**Still unused in runtime** — same as before; fix is for **future ED UI / docs / optional catalog**.  
**In-file standard:** top-level **`_referenceStandard`** documents DHA vs Excel authority and how this repo uses the file (regenerated on each extract).

**Useful fields:** `protocolName`, `maxBillableKes`, `parentInterventionCode`, `interventionSelectOptions`, `suggestedClinicalCode` (hints only).

**Product note:** One `parentInterventionCode` can still map to **multiple** select options; claim create still picks **one** intervention — sub-choice is clinical/UI, not a fifth SHA code segment.

---

## S-003 — Inactive 4-part benefits still in DB (soft delete)

| | |
|--|--|
| **Status** | **Script ready** — hard delete via `db:purge:ae-protocol-ghost-benefits` (per environment) |
| **Severity** | P1 |

**Explanation:** Seed sets **`active = false`** on synthetic protocol benefits; rows were **not deleted** until purge. Local DB had **295** inactive rows matching `^SHA-01-[0-9]{3}-[0-9]{2}$`.

**Remediation:**

```bash
cd projects/his-global-south/backend
npm run db:purge:ae-protocol-ghost-benefits          # dry-run
npm run db:purge:ae-protocol-ghost-benefits:apply    # local .env.development
# staging/prod: same script with --env-file=.env.<env> and --apply
```

Also: `scripts/purge-synthetic-ae-protocol-benefits.sql` for raw `psql`. Postgate expects **0** total synthetic rows (`verify-ae-protocol-seed-baseline --mode=post`).

**Why it matters:** Audits and joins without `active = true` showed ghosts until purge.

---

## S-004 — Active `fee_schedule_lines` on inactive protocol benefits

| | |
|--|--|
| **Status** | **Fixed (local)** via S-003 purge; **repair script** + seed guard for other envs |
| **Severity** | P1 |

**Explanation:** Protocol fake benefits were turned **`active = false`** (S-003 / 3a) but their **`fee_schedule_lines` stayed `active = true`** (~291 locally). Parent benefit band, child price list ab bhi “on.”

**Risk:** Low for adjudication/RCM (usually `plan_benefits.active = true`). Platform catalog tariff lookup by `plan_benefit_id` alone can still see stale amounts.

**Remediation:**

| Step | Command |
|------|---------|
| Soft fix (ghost benefits still in DB) | `npm run db:repair:s004-inactive-protocol-tariffs:apply` |
| Hard fix (with S-003 purge) | Purge deletes tariffs first — **291 lines** removed locally |
| Re-seed guard | `sha-master-matrix-seed` deactivates orphan protocol tariffs at start |

Postgate: `activeTariffsOnInactiveProtocolBenefits` must be **0**.

---

## S-005 — `LAB/RAD/PROC-EMERG-*` `items_master` leftovers

| | |
|--|--|
| **Status** | **Fixed (local)**; seed guard + `db:repair:s005-emerg-menu-leftovers` for other envs |
| **Severity** | P1 |

**Explanation:** Old protocol ingest created Domain-0 catalogs (`LAB/RAD/PROC-EMERG-*`) and **auto-enrolled** them into each hospital’s `items_master` / `item_prices`. Matrix no longer seeds these, but **active menus + catalogs** remained.

**Evidence (local DB before fix):** **91** active `items_master` (15 LAB / 18 RAD / 58 PROC prefix rows across orgs); **378** active `item_prices`; Domain-0 catalogs (5 lab, 6 rad, 20 proc services).

**Risk:** Order/bill paths using org menus could pick **protocol checklist codes**, not statutory `SHA-01-NNN` benefits.

**Not the same as S-001** (fake `plan_benefits`) — this is **menu/catalog hygiene**.

**Remediation:**

```bash
npm run db:repair:s005-emerg-menu-leftovers          # dry-run
npm run db:repair:s005-emerg-menu-leftovers:apply    # deactivate items, prices, Domain-0 catalogs
# optional: --mode=delete  (hard-remove items_master; prices CASCADE)
```

`sha-master-matrix-seed` calls the same deactivation **before and after** tier-gated enroll so re-seed does not re-light menus.

Postgate: `activeEmergMenuItems` must be **0**.

---

## S-006 — Excel duplicate `statutoryCode` rows

| | |
|--|--|
| **Status** | **Open** |
| **Severity** | P2 |

**Explanation:** `ke-sha-matrix-clean.json` has **15** statutory codes appearing **2–39** times (mostly Hematonc `SHA-06-*`). Main `A&E`: **19** rows, **12** unique codes (e.g. `SHA-01-004` ×4).

**Seed behaviour:** Upsert is on `(plan_id, service_code)` → **one** `plan_benefit` per code; later duplicate rows **overwrite** earlier ones silently.

**Risk:** Lost tariff/name nuance from Excel duplicate lines unless extractor dedupes or codes are disambiguated.

---

## S-007 — Duplicate code with conflicting tariffs

| | |
|--|--|
| **Status** | **Open** |
| **Severity** | P2 |

**Explanation:** At least **`PMF-03-005`** appears on **3** matrix rows with **2** different tariff tuples. Seed keeps one winner per code.

**Risk:** Wrong tariff for some Excel lines without anyone noticing.

---

## S-008 — A&E one code, multiple clinical conditions

| | |
|--|--|
| **Status** | **By design** (source workbook limitation) |
| **Severity** | P2 |

**Explanation:** Excel uses one intervention code (e.g. **`SHA-01-004`**) with a **dropdown** listing burns / head injury / wounds / fractures. Main `A&E` sheet often shows a single display name (e.g. “Severe burns”) repeated.

**Not a seed bug alone:** Product must choose **one** intervention per claim at emergency create (DHA); sub-type is clinical/UI, not `SHA-01-004-01`.

**Related:** S-002 — dropdown choices now in **`interventionSelectOptions`**; one code / many sub-types remains a product rule.

---

## S-009 — OPD lab `PMF-12-002` vs HIE `SHA-12-002` naming

| | |
|--|--|
| **Status** | **Open** (product / HIE mapping) |
| **Severity** | P2 |

**Explanation:** Gazette row on `Outpatient Services` is **`PMF-12-002`** “Laboratory investigations” (FFS bucket). DHA routine OPD lab rail often discussed as **`SHA-12-002` / bucket** — not a per-test matrix like imaging `SHA-09-*`.

**Matrix:** Only **one** lab-bucket-style outpatient row in clean JSON; no dedicated Laboratory sheet.

**Refs:** [opd-lab-radiology-hie-reference.md](../features/his-global-south/opd-lab-radiology-hie-reference.md)

---

## S-010 — HIE mapping seed skips 9 PMF matrix rows

| | |
|--|--|
| **Status** | **Open** |
| **Severity** | P2 |

**Explanation:** `hie-service-mappings-seed.ts` ingests matrix rows only when `inferSubBenefitCodeFromStatutory()` returns a package. **9 rows** fail (packages **`PMF-07`**, **`PMF-10`**, **`PMF-13`**).

**Risk:** Those interventions have **no** row in `hie_service_mappings` until prefixes/rules are extended.

---

## S-011 — Full `db:seed` order (demo → gazette)

| | |
|--|--|
| **Status** | **Open** (regression risk) |
| **Severity** | P2 |

**Explanation:** `run.ts` runs `serviceCatalogDemoSeed`, fixtures, etc., **before** `sha-master-matrix-seed`, then `hie-service-mappings-seed`. Demo lab/rad ordering seeds are **commented off** (good); order still matters if someone re-enables demos or adds patches.

**Risk:** Non-gazette catalog codes re-entering menus or benefits (historically Section E / demo patch).

---

## S-012 — `demoPlanBenefitsPatch` footgun

| | |
|--|--|
| **Status** | **Open** (latent) |
| **Severity** | P1 |

**Explanation:** `demoPlanBenefitsPatch.ts` can sync **demo** `LAB-FBC`, `RAD-*` etc. into `plan_benefits` for all SHA plans. **`hie-service-mappings-seed.ts`** has `applyDemoPlanBenefitsPatch` **commented out**.

**Risk:** Uncommenting after matrix remediation **re-pollutes** canonical plans (Mandate 1 violation).

---

## S-013 — Excel extract not reproducible in CI

| | |
|--|--|
| **Status** | **Open** |
| **Severity** | P3 |

**Explanation:** `extract_sha_matrix.py` defaults to `~/Downloads/Revised POMSF Benefits  Tariffs Matrix 19.03.2026.xlsx`. Optional env `SHA_MATRIX_XLSX` exists but workbook is not vendored in repo.

**Risk:** Regenerating `ke-sha-matrix-clean.json` on another machine fails or drifts; PR review cannot replay extract without the file.

---

## S-014 — `Inpatient ` sheet trailing space

| | |
|--|--|
| **Status** | **Open** |
| **Severity** | P3 |

**Explanation:** Clinical sheet list includes `'Inpatient '` with trailing space. Works today via exact match in `CLINICAL_SHEETS` but brittle for refactors/normalization.

---

## S-015 — Tracker Mandate 1 count 1,418 stale

| | |
|--|--|
| **Status** | **Docs debt** |
| **Severity** | P3 |

**Explanation:** [KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER.md](../../tracking/KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER.md) claims **1,418** gazetted interventions and old per-plan counts (e.g. ECCIF **179**). After S-001, canonical matrix is **1,317** rows; **101** protocols live only in reference JSON.

**Risk:** Ops thinks post-fix seed is a **regression** when counts drop.

---

## S-016 — `test:sha-api` legacy SHIF insurer check

| | |
|--|--|
| **Status** | **Open** (environment-specific) |
| **Severity** | P3 |

**Explanation:** `npm run test:sha-api` can report **4/5** — failure on “legacy `insurers.code = 'SHIF'` must be inactive” while canonical payer is `insurers.code = 'SHA'`.

**Not caused by A&E fix;** tune test or DB seed state for duplicate SHIF insurer row.

---

## S-017 — ECCIF emergency claims (not seed)

| | |
|--|--|
| **Status** | **Open** (feature track) |
| **Severity** | P0 product |

**Explanation:** Stub visit auth, `POST /claims/lines` for emergency, no `POST /claims/emergency` / protocol GET/POST. **S-001 unblocks honest masters** but does not enable ECCIF submit.

**Refs:** [hie-emergency-protocol-billing-plan.md](../features/his-global-south/hie-emergency-protocol-billing-plan.md)

---

## S-018 — A&E protocol chore doc still Draft

| | |
|--|--|
| **Status** | **Docs debt** |
| **Severity** | P3 |

**Explanation:** [his-global-south-ae-protocol-seed-remediation.md](./his-global-south-ae-protocol-seed-remediation.md) status and approval checkboxes not updated after local implement + test battery.

---

## S-019 — Staging/prod not aligned

| | |
|--|--|
| **Status** | **Open** (ops) |
| **Severity** | P1 |

**Explanation:** Extractor/seed/JSON changes and local seed runs verified on **dev DB only**. Other environments need deploy, `sha-master-matrix-seed` (with deactivate hook), and optional Phase 3b SQL.

---

## Verification commands (reference)

```bash
cd projects/his-global-south/backend

npm run test:sha-ae-protocol-postgate
npm run test:sha-ae-protocol-db-api
npm run test:sha-adjudication
npx vitest run src/db/seeds-drizzle/__tests__/sha-master-matrix.remediation.test.ts
```

---

## Changelog

| Date | Change |
|------|--------|
| 2026-12-04 | Initial inventory (S-001–S-019) after A&E protocol local fix |
| 2026-12-04 | S-002 partial: extract parses dropdown → `interventionSelectOptions`; clean `interventionName` |
| 2026-12-04 | Docs: A&E chore reference JSON example + S-008 cross-link |
| 2026-12-04 | S-003: `purge-synthetic-ae-protocol-benefits` (+ SQL); local purge 295 benefits / 291 fee lines |
| 2026-12-04 | S-004: `repair-s004-inactive-protocol-tariffs`; seed guard; postgate check; local count 0 |
| 2026-12-04 | S-005: `repair-s005-emerg-menu-leftovers`; seed pre/post guard; local 91 items deactivated |