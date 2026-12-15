# Inventory: Kenya SHA seeding & matrix data issues (`his-global-south`)

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` (`projects/his-global-south/`) |
| **Type** | Living issue inventory (no implementation in this doc) |
| **Related** | [A&E protocol remediation](./his-global-south-ae-protocol-seed-remediation.md) (done locally), [tier-gated tracker](../../tracking/KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER.md), [OPD lab / rad HIE](../features/his-global-south/opd-lab-radiology-hie-reference.md), [Emergency HIE](../features/his-global-south/hie-emergency-protocol-billing-plan.md) |
| **Last reviewed** | 2026-12-07 |
| **Evidence env** | Local dev Postgres (`DATABASE_URL` → port **5436**) unless noted |

---

## How to read this doc

| Column | Meaning |
|--------|---------|
| **Status** | ✅ `Fixed` · ❌ `Open` / `Docs debt` · ⚠️ `Partial` · ➖ `By design` / `N/A` |
| **Severity** | `P0` billing wrong · `P1` noisy DB/menus · `P2` future HIE/UX · `P3` hygiene/docs |
| **Owner track** | Seed/matrix · DB runbook · HIE/product · Docs only |

**Fixed (local)** = code/data changed and verified on **this machine’s dev DB**; staging/prod may still need deploy + seed/SQL.

---

## Summary table

| ID | Title | Severity | Status | Notes |
|----|--------|----------|--------|-------|
| [S-001](#s-001--fake-ae-protocol-rows-in-plan_benefits) | Fake A&E protocol `SHA-01-*-*` in `plan_benefits` | P0 | ✅ **Fixed** (local) | 0 fake 4-part codes active |
| [S-002](#s-002--emergency-protocol-referencejson-not-used--dirty-labels) | `emergency-protocol-reference.json` unused + dirty labels | P2 | ⚠️ **Partial** (✅ extract labels · ❌ not wired to app) | Extracted `interventionSelectOptions`; app wiring in `S-017` UI |
| [S-003](#s-003--inactive-4-part-benefits-still-in-db-soft-delete) | 295 inactive 4-part benefits (ghost rows) | P1 | ✅ **By policy:** fresh DB + S-001 (no purge scripts) | Fresh DB reset policy |
| [S-004](#s-004--active-fee_schedule_lines-on-inactive-protocol-benefits) | Active tariff lines on inactive protocol benefits | P1 | ✅ **By policy:** fresh DB (not created) | Fresh DB reset policy |
| [S-005](#s-005--lab-rad-proc-emerg-items_master-leftovers) | `LAB/RAD/PROC-EMERG-*` menu leftovers | P1 | ➖ **N/A** — fresh DB + fixed seed | Not recreated |
| [S-006](#s-006--excel-duplicate-statutorycode-rows) | Duplicate `statutoryCode` in matrix (Hematonc, A&E, Assistive Devices) | P2 | ✅ **Fixed** (end-to-end N:1 + seed cleanup) | `14` multi-row codes (`193` rows → `1136` unique `plan_benefits` w/ canonical `benefitDisplayName`); `0` `clinicalCode` collisions (`1308` SKUs); `N:1` runtime & PA via `hie_service_mappings`; stale slugs & legacy `SHIF` benefits cleaned |
| [S-007](#s-007--duplicate-code-with-conflicting-tariffs) | Same code, different tariffs (`PMF-03-005`) | P2 | ✅ **Fixed** (extractor + seed guard + JSON) | `NOTES`/footer filter + tariff reset (`1317 → 1315` rows) |
| [S-008](#s-008--ae-one-code-multiple-clinical-conditions) | `SHA-01-004` one code, many conditions | P2 | ➖ **By design** (Excel) | UI dropdown comes from `emergency-protocol-reference.json` (`interventionSelectOptions`) |
| [S-009](#s-009--pmf-12-002-vs-sha-12-002-opd-lab-naming) | OPD lab `PMF-12-002` vs HIE `SHA-12-002` | P2 | ✅ **Fixed** (live DHA UAT + dual map) | Live DHA UAT (`/patients/benefits/interventions`, `CR6724396934727-8`) verified `SHA-12-*` (`PHC` capitation) vs `PMF-12-*` (`POMSF`); `PHC` cleaned & `1620` dual HIE mappings active (`SHA-18-*` NCD stays separate) |
| [S-010](#s-010--hie-mapping-seed-skips-9-pmf-matrix-rows) | HIE mappings skip 9 PMF rows | P2 | ✅ **Fixed** (DHA FHIR CS verified) | Added `PMF-07-SC-01`, `PMF-10-SC-01`, `PMF-13-SC-01` + fixed `SHA-08-SC-02`, `SHA-10-SC-02` & `scheme_code`; `0` skipped (`1629` active rows) |
| [S-011](#s-011--full-dbseed-order-demo--gazette) | Full `db:seed` order (demo → gazette) | P2 | ✅ **Fixed** (Vitest guard + `README.md`) | `run.ts` order & `radiologyOrderingDemoSeed` off locked by Vitest; `labOrderingDemoSeed` safely re-enabled post-matrix (`108` HIE-mapped labs + `STANDARD` `item_prices`, `0` synthetic `plan_benefits`, `3` unconfirmed viral-load codes excluded) |
| [S-012](#s-012--demoplanbenefitspatch-footgun) | `demoPlanBenefitsPatch` if re-enabled | P1 | ✅ **Fixed** (runtime guard + Vitest lock) | Fail-closed `ALLOW_DEMO_PLAN_BENEFITS_PATCH` guard + cleaned `hie-service-mappings-seed.ts` + Vitest test |
| [S-013](#s-013--excel-extract-not-reproducible-in-ci) | Extractor tied to `~/Downloads` Excel | P3 | ✅ **Fixed** (`SHA_MATRIX_XLSX` + `seeds-drizzle/data/README.md`) | `SHA_MATRIX_XLSX` env + docs |
| [S-014](#s-014--inpatient-sheet-trailing-space) | Sheet name `Inpatient ` normalized (`Inpatient`) | P3 | ✅ **Fixed** (`extract_sha_matrix.py` + seed + JSON) | Sheet name trimmed (`strip()`); 0 untrimmed rows |
| [S-015](#s-015--tracker-mandate-1-count-1418-stale) | Tracker still says 1,418 matrix rows | P3 | ✅ **Fixed** — tracker §5 (Dec 2026) | Tracker amended |
| [S-016](#s-016--testsha-api-legacy-shif-insurer-check) | `test:sha-api` **5/5** legacy SHIF insurer check | P3 | ✅ **Fixed** (`sha-master-matrix-seed.ts`) | Legacy `SHIF` insurer deactivated; `5/5` + `40/40` passing |
| [S-017](#s-017--eccif-emergency-claims-not-seed) | ECCIF HIE emergency rail (not seed) | P0 product | ❌ **Open** (feature) | **Problem:** ED uses `EMERGENCY-STAB-*` stub (`visitAuth.service.ts`), lacks real DHA `/claims/emergency`, doctor consent, live `GET/POST /claims/emergency/protocols`, submit-without-OTP & 24h SLA UI. **Action:** Implement Slices 1–7 in [emergency billing plan](../features/his-global-south/hie-emergency-protocol-billing-plan.md). |
| [S-018](#s-018--ae-protocol-chore-doc-still-draft) | A&E chore doc status Draft → Done | P3 | ✅ **Fixed** (`ecae9ace` + checkboxes closed) | `his-global-south-ae-protocol-seed-remediation.md` marked Done |
| [S-019](#s-019--stagingprod-not-aligned) | Fix only on local dev DB | P1 | ❌ **Open** (ops) | Run DB reset + deploy seed on staging/prod (note `staging.yml` runs `migrate.js` only — run `seeds-drizzle/run.js` manually) |
| [S-020](#s-020--sha-19-surgical-and-sha-06-oncology-sub_benefit_code-mismatch) | `SHA-19` (`719`) & `SHA-06` (`193`) wrong `sub_benefit_code` | P1 | ✅ **Fixed** (seed + static map + DHA CS verified) | Mapped `SHA-19` to `SC-04..16` (+ `5` dual pairs + `SC-07` Daycare fallback) & `SHA-06-001..020` + 7 lab markers to `SHA-06-SC-02` (`1634` active rows; `0` on `SC-01`) |
| [S-021](#s-021--nurs-bed-gen-mapped-to-sha-02-001--seed-warning) | `NURS-BED-GEN → SHA-02-001` wrong mapping (skipped on seed) | P2 | ✅ **Fixed** (Option 2) | `NURS-BED-GEN` manual entry commented out & legacy DB row retired (`active = false`); `SHA-02-` → `SHA-02-SC-01` & `SHA-07-` → `SHA-07-SC-01` prefixes added; canonical `PMF-07-001` now dual-mapped to `SHA-07-001` (`SHA-07-SC-01`, `SHIF`) |
| [S-022](#s-022--consultationpreauthsheet-dual-mapping-scheme-selection) | `ConsultationPreAuthSheet` ignores active scheme on dual codes | P2 | 📤 **Handed off to Hemant** (2026-12-07) | Authored in `8c7794fbe` (Hemant). After S-009/S-021 dual rows (`160` codes: `UHC`/`SHIF` + `POMSF`), Pre-Auth dialog picks first active row, lacks SHA-specific filter on multi-coverage, & omits `paymentMechanism` in `resolveOpdScenario` — reported to Hemant to fix |

---

## S-001 — Fake A&E protocol rows in `plan_benefits`

| | |
|--|--|
| **Status** | ✅ **Fixed** (local dev DB + repo artifacts) |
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
| **Status** | ⚠️ **Partial** — ✅ extract labels fixed 2026-12-04; ❌ still **not wired** to app |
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
| **Status** | ✅ **By policy (2026-12-04):** **fresh DB** + fixed S-001 seed — **no** purge migration/scripts in repo |
| **Severity** | P1 |

**Explanation:** Old seed left **295** inactive rows matching `^SHA-01-[0-9]{3}-[0-9]{2}$`. S-001 stops new ingest; seed start still **deactivates** any 4-part rows if present.

**Remediation (this branch):**

```bash
cd projects/his-global-south/backend
npm run db:setup    # local wipe + migrate + seed
# preview/prod: drop DB / recycle volume → deploy (migrate + seed)
```

**Removed:** `067_purge_*`, `purge-synthetic-ae-protocol-benefits.*`, `db:purge:ae-protocol-ghost-benefits*`. See [redo plan v7](./his-global-south-sha-masters-seed-redo-plan.md).

---

## S-004 — Active `fee_schedule_lines` on inactive protocol benefits

| | |
|--|--|
| **Status** | ✅ **By policy:** same as S-003 — **fresh DB** (~291 orphan lines existed only on legacy DB) |
| **Severity** | P1 |

**Explanation:** Legacy DB had **`fee_schedule_lines` active** while fake protocol benefits were inactive.

**Remediation:** **DB reset + seed** (no `067`, no `repair-s004` script on this branch). After fresh seed, count should be **0**.

---

## S-005 — `LAB/RAD/PROC-EMERG-*` `items_master` leftovers

| | |
|--|--|
| **Status** | ➖ **N/A (dev policy)** — **fresh DB + fixed seed**; no repair/guard scripts |
| **Severity** | P1 (was) |

**Explanation:** Old protocol ingest enrolled **91** active `items_master` (`LAB/RAD/PROC-EMERG-*`). Fixed seed **does not** recreate them.

**Remediation:** Same as S-003 — `db:setup` or server DB drop → migrate → seed. **Not** porting `repair-s005-emerg-menu-leftovers` on dashboard branch.

---

## S-006 — Excel duplicate `statutoryCode` rows

| | |
|--|--|
| **Status** | ✅ **Fixed** (`extract_sha_matrix.py` + `sha-master-matrix-seed.ts` + Vitest test) |
| **Severity** | P2 |

**What we did:**

- `extract_sha_matrix.py` — `validate_and_report_duplicate_codes` emits an explicit S-006 duplicate report (**14** multi-row statutory codes across **193** rows → **1136** unique codes: Hematonc ×9, A&E ×4, `SHA-02-038` ×1) and fails if facility tier, pre-auth, payment method, care type, or sub-benefit diverges across duplicate rows; `normalize_benefit_display_names_and_clinical_codes` sets canonical `benefitDisplayName` (`MRI`, `Histology Small Specimen`, `Motorised wheelchair`, strips `- N/A`), routes Hematonc lab tests (`SHA-06-004/008/009/013/014/029..031`) to `lab_test_catalog`, and eliminates all `[:40]` truncation/statutory collisions (**1308** unique SKUs, **0** collisions).
- `sha-master-matrix-seed.ts` — `assertNoBenefitRuleConflicts` + `summarizeStatutoryDuplicates` enforce attribute consistency; upserts **1 canonical `plan_benefits` row per statutory code** with `benefitDisplayName` (clearing 1:1 catalog FKs on `1:N` benefits), enrolls & prices all `N:1` catalog SKUs, deactivates `296` superseded matrix slugs (`superseded-matrix-codes.json`), and deactivates legacy `SHIF` `plan_benefits`.
- `hie-service-mappings-seed.ts` + runtime (`benefitResolution.ts`, `orders.service.ts`, `rcmLineNormalize.ts`, `catalogPlanContext.ts`, `serviceLookup.ts`, `catalogs.service.ts`) — prevents silent HIE overwrites (`1127/1136` mapped; only `9` S-010 PMF rows remain open), and resolves `N:1` sub-SKUs to statutory `plan_benefits` for adjudication, prior auth, catalog browse, and pricing.
- `sha-matrix-s001-artifacts.test.ts` — validates 0 benefit-rule conflicts, 0 `clinicalCode` collisions, canonical `benefitDisplayName`, and disambiguated `SHA-06-*`/`SHA-09-146`–`147` SKUs.

---

## S-007 — Duplicate code with conflicting tariffs

| | |
|--|--|
| **Status** | ✅ **Fixed** (extractor + seed guard + `ke-sha-matrix-clean.json` regenerated; **1317 → 1315** rows) |
| **Severity** | P2 |

**What was wrong:** `PMF-03-005` (`Intensive care Burns Unit`) appeared on **3** matrix rows with **2** different tariff tuples (`Critical Care` row with `L4/L5/L6 = 3360`, plus 2 trailing sheet-footer `NOTES` / `180 days` disclaimer rows with empty tariffs `{}`), and `extract_sha_matrix.py` also carried `parent_shif`/`parent_pomsf`/`parent_eccif` across statutory code boundaries.

**What we did:**

- `extract_sha_matrix.py` — skip sheet-footer `NOTES`/policy-disclaimer rows before forward-filling (`is_policy_note_row`), reset `parent_shif`/`parent_pomsf`/`parent_eccif` when `parent_code` changes, and enforce `assert_no_tariff_conflicts` before writing `ke-sha-matrix-clean.json` (**1315** rows, **0** conflicts).
- `sha-master-matrix-seed.ts` — enforce `assertNoTariffConflicts(items)` at seed runtime before DB upserts.
- `sha-matrix-s001-artifacts.test.ts` — assert 0 `NOTES`/footer rows, 0 tariff conflicts in `ke-sha-matrix-clean.json`, single `PMF-03-005` row (`L4/L5/L6 = 3360`), and error on synthetic conflicts.

---

## S-008 — A&E one code, multiple clinical conditions

| | |
|--|--|
| **Status** | ➖ **By design** (source workbook limitation) |
| **Severity** | P2 |

**Explanation:** Excel uses one intervention code (e.g. **`SHA-01-004`**) with a **dropdown** listing burns / head injury / wounds / fractures. Main `A&E` sheet often shows a single display name (e.g. “Severe burns”) repeated.

**Not a seed bug alone:** Product must choose **one** intervention per claim at emergency create (DHA); sub-type is clinical/UI, not `SHA-01-004-01`.

**Related:** S-002 — dropdown choices now in **`interventionSelectOptions`**; one code / many sub-types remains a product rule.

---

## S-009 — OPD lab `PMF-12-002` vs HIE `SHA-12-002` naming

| | |
|--|--|
| **Status** | ✅ **Fixed (routine OPD dual mapping + live DHA `SHA-12-*` `PHC` benefits)** — `SHA-18-*` chronic NCD lab split stays separate |
| **Severity** | P2 |

**Live DHA UAT Verification (`CR6724396934727-8`):** `GET /patients/sub-benefits` (`SHA-12-SC-01`, `SHA-12-SC-03`) + `GET /patients/benefits/interventions` confirmed **10** `PHC Only` `CAPITATION` codes (`needsPreauth: false`): `SHA-12-001`, **`SHA-12-002`**, `SHA-12-003`, `SHA-12-003-001` (`X-RAY`), `SHA-12-003-003` (`ULTRASOUND`), `SHA-12-004`, `SHA-12-008`, `SHA-12-014` (`SHA-12-SC-03`), `SHA-12-020` (`Daycare Procedures`), `SHA-12-021`.

**What we did:**

- `sha-master-matrix-seed.ts` — removed POMSF `Outpatient Services` (`PMF-12-*`) from `PHC.filterItem`, deactivated `12` mis-scoped `PMF-12-*` rows on `SHA/PHC`, and seeded the `10` verified `SHA-12-*` `capitation` benefits onto `SHA/PHC`.
- `serviceMappings.infer.ts` — mapped `SHA-12-014` (`Immunization`) → `SHA-12-SC-03`.
- `hospital-to-sha-manual-mappings.ts` & `hie-service-mappings-seed.ts` — corrected `SHA-12-020` (`PROC-MINOR`/`PROC-SUTURE`), corrected tumour markers `SHA-06-014` (dropped invalid `SHA-06-031` viral-load guesses), enabled `LAB_CATALOG_MANUAL_MAPPINGS` + `OPD_BASIC_RADIOLOGY_MANUAL_MAPPINGS`, and expanded dual mappings (`PMF-12-SC-01` → `PMF-12-*` `POMSF` AND `SHA-12-SC-01`/`-03` → `SHA-12-*` `UHC`; `1620` active HIE mappings total).
- Verified: `LAB-FBC`, `RAD-CXR-PA`, `RAD-US-ABDO`, `PROC-MINOR` resolve to `SHA-12-*` on `PHC` and `PMF-12-*` on `POMSF` via `resolvePlanBenefitForService`.

**Refs:** [opd-lab-radiology-hie-reference.md](../features/his-global-south/opd-lab-radiology-hie-reference.md)

---

## S-010 — HIE mapping seed skips 9 PMF matrix rows

| | |
|--|--|
| **Status** | ✅ **Fixed** (`serviceMappings.infer.ts` + `hie-service-mappings-seed.ts`, verified via official Kenya DHA FHIR Terminology Server) |
| **Severity** | P2 |

**What was wrong:** `hie-service-mappings-seed.ts` skipped **9 rows** (`PMF-07-001..004`, `PMF-10-002..005`, `PMF-13-001`) because `inferSubBenefitCodeFromStatutory()` had no entries for `PMF-07-`, `PMF-10-`, `PMF-13-`. In addition, non-OPD `SHA-*` rows defaulted to `scheme_code = 'UHC'` and `SHA-08-` / `SHA-10-` inferred `-SC-01` instead of `-SC-02`.

**What we verified & did (`fhir.dha.go.ke/terminology/` & `/ig/eclaims/`):**

- Queried official `KenyaSocialHealthAuthorityInterventionCS` (`CodeSystem` + `$expand` / `$lookup`): confirmed `PMF-07-SC-01` (*Inpatient*, no `PMF-07-SC-02`), `PMF-10-SC-01` (*Mental Wellness*), and `PMF-13-SC-01` (*Palliative Services*); also confirmed `SHA-08-SC-02` (not `-SC-01` `404`) and `SHA-10-SC-02` (not `-SC-01` `404`).
- Updated `serviceMappings.infer.ts` + `inferSchemeCodeFromStatutory` (`PMF-* → POMSF`, `SHA-12-* → UHC`, `SHA-01-* → ECCIF`, other `SHA-* → SHIF`) and deactivated superseded `-SC-01` / pre-disambiguation `PROC-CONSULTATION → SHA-05-035` rows.
- Re-seeded `hie_service_mappings`: `1629` active rows (`9` S-010 rows active, `0` skipped, `0` stale `UHC` tags on non-`SHA-12` rows).

---

## S-011 — Full `db:seed` order (demo → gazette)

| | |
|--|--|
| **Status** | ✅ **Fixed** (`sha-matrix-s001-artifacts.test.ts` + `backend/src/db/seeds-drizzle/data/README.md`) |
| **Severity** | P2 |

**What we audited & locked:** `run.ts` runs `demoOrgBulkSeed` and `serviceCatalogDemoSeed` **before** `shaMasterMatrixSeed`, followed by `vaptOrg2Seed` and `hieServiceMappingsSeed`, while leaving `labOrderingDemoSeed` and `radiologyOrderingDemoSeed` disabled. Added a Vitest regression guard enforcing that exact module ordering + disabled demo ordering list, and documented `db:setup` vs `--module=sha-master-matrix-seed` in `seeds-drizzle/data/README.md`.

---

## S-012 — `demoPlanBenefitsPatch` footgun

| | |
|--|--|
| **Status** | ✅ **Fixed** (`demoPlanBenefitsPatch.ts` guard + `hie-service-mappings-seed.ts` cleanup + Vitest test) |
| **Severity** | P1 |

**What we did:**

- `demoPlanBenefitsPatch.ts` — replaced the "uncomment after HIE testing" header comment with a warning and added a fail-closed runtime guard requiring `ALLOW_DEMO_PLAN_BENEFITS_PATCH=true` before executing.
- `hie-service-mappings-seed.ts` — removed the commented-out `applyDemoPlanBenefitsPatch` import/call trap lines while keeping consultation & HIE mapping sync intact.
- `sha-matrix-s001-artifacts.test.ts` — asserts `applyDemoPlanBenefitsPatch` rejects by default and neither `hie-service-mappings-seed.ts` nor `run.ts` wires it.

---

## S-013 — Excel extract not reproducible in CI

| | |
|--|--|
| **Status** | ✅ **Fixed** (`SHA_MATRIX_XLSX` + `backend/src/db/seeds-drizzle/data/README.md`) |
| **Severity** | P3 |

**Explanation:** `extract_sha_matrix.py` defaults to `~/Downloads/Revised POMSF Benefits  Tariffs Matrix 19.03.2026.xlsx`. Optional env `SHA_MATRIX_XLSX` exists but workbook is not vendored in repo.

**Risk:** Regenerating `ke-sha-matrix-clean.json` on another machine fails or drifts; PR review cannot replay extract without the file.

---

## S-014 — `Inpatient ` sheet trailing space

| | |
|--|--|
| **Status** | ✅ **Fixed** (`extract_sha_matrix.py` + `sha-master-matrix-seed.ts` + regenerated JSON) |
| **Severity** | P3 |

**What was wrong:** Clinical sheet list had `'Inpatient '` with trailing space, forcing `'Inpatient '` into `ke-sha-matrix-clean.json` (4 rows) and `SHEET_TO_SERVICE_CATEGORY`.

**What we did:**

- `extract_sha_matrix.py` — matches workbook sheet names via `.strip()` (`sheet_lookup`), uses canonical `'Inpatient'` in `CLINICAL_SHEETS`, and outputs `"sheetName": "Inpatient"`.
- `sha-master-matrix-seed.ts` — normalized `'Inpatient'` key and lookup via `it.sheetName.trim()`.
- `sha-matrix-s001-artifacts.test.ts` — asserts 0 rows have untrimmed `sheetName` whitespace and `'Inpatient'` exists.

---

## S-015 — Tracker Mandate 1 count 1,418 stale

| | |
|--|--|
| **Status** | ✅ **Fixed** — tracker §5 updated (Dec 2026) |
| **Severity** | P3 |

**Explanation:** [KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER.md](../../tracking/KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER.md) claims **1,418** gazetted interventions and old per-plan counts (e.g. ECCIF **179**). After S-001, canonical matrix is **1,317** rows; **101** protocols live only in reference JSON.

**Risk:** Ops thinks post-fix seed is a **regression** when counts drop.

---

## S-016 — `test:sha-api` legacy SHIF insurer check

| | |
|--|--|
| **Status** | ✅ **Fixed** (`sha-master-matrix-seed.ts` + verified `test:sha-api` **5/5**) |
| **Severity** | P3 |

**What was wrong:** `demo.sql` seeded legacy `insurers.code = 'SHIF'` (`active = true`) while `sha-master-matrix-seed.ts` created canonical `insurers.code = 'SHA'` without deactivating legacy `'SHIF'`, causing `npm run test:sha-api` Test 4 to report `4/5`.

**What we did:**

- `sha-master-matrix-seed.ts` — re-points `price_lists` (`SHIF_PHC`/`SHIF_STD`/`SHIF_ECCIF`) & demo `patient_coverage` to canonical `'SHA'` + matching plans, deactivates legacy `'SHIF'` `org_payer_contracts`/`insurer_plans`, and sets `insurers.active = false WHERE code = 'SHIF'`.
- Verified: `npm run test:sha-api` now passes **5/5** (`Canonical SHA Active: true`, `Legacy SHIF Inactive: true`).

---

## S-017 — ECCIF emergency claims (not seed)

| | |
|--|--|
| **Status** | ❌ **Open** (feature track — **out of scope for seed redo**) |
| **Severity** | P0 product |

**Problem Statement (Handoff Brief):**

- **Current State (Stub Only):** Emergency registration (`emergencyRegistration.orchestrator.ts`) invokes `provisionEmergencyStabilizationVisitAuth()` (`visitAuth.service.ts`), storing a local stub token (`EMERGENCY-STAB-<visitId>`, `raw_response: { stub: true }`) in `hie_visit_authorizations` instead of calling DHA.
- **Why Normal OPD Path Fails:** DHA Scenario 8 (ECCIF / unconscious or unidentified emergency patients) does not use `/claims/visit`, `/claims/lines`, or discharge-OTP `/claims/submit`.
- **What Needs to be Built (7 slices):**
  1. `POST /claims/emergency` (create emergency claim for 1 `SHA-01-*` intervention → real `consent_token`).
  2. `POST /claims/doctors` & `POST /claims/doctor-consent` (attending doctor OTP approval).
  3. `GET /claims/emergency/protocols?intervention_code=SHA-01-*` (live protocol list & tariffs from DHA — do NOT seed into `plan_benefits`).
  4. `POST /claims/emergency/protocols` (multipart protocol billing with diagnoses & attachments).
  5. Mid-visit patient identification (`POST /claims/otp` + re-`POST /claims/emergency`) + ED UI condition selector from `emergency-protocol-reference.json` (`interventionSelectOptions`).
  6. `POST /claims/preview` & `POST /claims/submit` without patient discharge OTP (24h SLA enforcement).
- **Seed Readiness:** **Ready (`S-001`, `S-007`, `S-016` done)** — clean `SHA-01-*` parent codes, zero fake 4-part codes, canonical `SHA` insurer active.

**Refs:** [hie-emergency-protocol-billing-plan.md](../features/his-global-south/hie-emergency-protocol-billing-plan.md)

---

## S-018 — A&E protocol chore doc still Draft

| | |
|--|--|
| **Status** | ✅ **Fixed** (`his-global-south-ae-protocol-seed-remediation.md` marked **Done** @ `ecae9ace`) |
| **Severity** | P3 |

**What we did:** Updated [his-global-south-ae-protocol-seed-remediation.md](./his-global-south-ae-protocol-seed-remediation.md) status from `Draft` to `Done`, synced commit `ecae9ace` + follow-up verification results (`40/40` adjudication, `5/5` API, `7/7` vitest), and closed Phase 0 / C1–C9 local approval checkboxes (staging DB reset remains tracked in `S-019`).

---

## S-019 — Staging/prod not aligned

| | |
|--|--|
| **Status** | ❌ **Open** (ops) |
| **Severity** | P1 |

**Explanation:** Extractor/seed/JSON changes and local seed runs verified on **dev DB only**. Other environments need deploy, `sha-master-matrix-seed` (with deactivate hook), and optional Phase 3b SQL.

---

## S-020 — `SHA-19` (Surgical) and `SHA-06` (Oncology) wrong `sub_benefit_code`

| | |
|--|--|
| **Status** | ✅ **Fixed** (`serviceMappings.surgicalMap.ts` + `serviceMappings.infer.ts` + `hie-service-mappings-seed.ts`) |
| **Severity** | P1 |

### Plain Explanation — What the Issue Actually Is

When a hospital sends a claim or pre-authorization to Kenya DHA, DHA does **not** just check the intervention code (`SHA-19-404`, `SHA-06-014`). Every visit/claim is scoped to a **`sub_benefit_code`** (`*-SC-*`) returned by `/patients/sub-benefits`. During claim/intervention lookup (`resolveHieServiceMappingForVisitEntitlements`), our backend matches rows in `hie_service_mappings` where **`service_code` AND `sub_benefit_code` match what DHA authorized for that patient**.

Right now, our seed script ignores the Excel sheet's **`Sub Benefit Name`** column and assigns blanket `-SC-01` codes that do not match what DHA actually expects:

1. **Part A — `SHA-19` Surgical Services (`719` active rows broken):**
   - **What our code does today:** Every surgical procedure (`SHA-19-*`, all `719` rows) gets stamped **`SHA-19-SC-01`**.
   - **What DHA actually uses (`fhir.dha.go.ke/terminology/`):** We ran `$lookup` on `KenyaSocialHealthAuthorityInterventionCS` — **`SHA-19-SC-01`, `SC-02`, `SC-03`, and `SC-17..20` all return `HTTP 404` (they do not exist on DHA)**. Instead, DHA splits surgery into **13 specialty `sub_benefit_code`s (`SHA-19-SC-04`..`SHA-19-SC-16`)** that match the Excel `Surgery` sheet's **`Sub Benefit Name`** column 1-to-1 in alphabetical order:
     - `Cardiology` (33 rows) + `Cardiology / Neurosurgery` (1 row) → **`SHA-19-SC-04`**
     - `Cardiothoracic and Vascular surgery` (45) + `Cardiothoracic` (2) → **`SHA-19-SC-05`**
     - `Ear Nose & Throat Surgery` (51) → **`SHA-19-SC-06`**
     - `General surgery` (110) + `General Surgery` (20) = `130` rows → **`SHA-19-SC-07`**
     - `Interventional Radiology` (40) + `.../ Neurology` (2) + `.../ Neurosurgery` (3) → **`SHA-19-SC-08`**
     - `Maxillofacial Surgery` (64) → **`SHA-19-SC-09`**
     - `Neurosurgery` (27) + `Neurosurgery / Interventional Radiology` (1) → **`SHA-19-SC-10`**
     - `Obstetrics and Gynaecological Surgery` (42) + `Obstetrics & Gynaecology` (1) → **`SHA-19-SC-11`**
     - `Ophthalmic` (88) → **`SHA-19-SC-12`**
     - `Orthopaedic` (70) → **`SHA-19-SC-13`**
     - `Paediatric Surgery` (17) → **`SHA-19-SC-14`**
     - `Plastic surgery` (11) → **`SHA-19-SC-15`**
     - `Urological Surgery` (62) + `Urology` (4) → **`SHA-19-SC-16`**
   - **Why `Daycare Procedures` (`24` rows, `SHA-19-693..716`) + `SHA-19-651` (`1` row) are special:**
     - In Excel (`Surgery` sheet), minor surgical procedures under local anaesthesia (*Breast Lumpectomy under LA*, *Drainage of Breast abscess*, *Surgical toilet*, *Wound dressing*) are under **`Sub Benefit Name = "Daycare Procedures"`** (not `"General surgery"`), and `SHA-19-651` is `"Hospital to capture name of any other sub-benefit"`.
     - DHA FHIR Terminology Server has **no** separate Daycare surgical `-SC-` code (`SC-01..03` are `404`), and March 2026 Excel numbers (`651..716`) shifted relative to the older published FHIR IG snapshot.
     - Therefore, mapping those `24` Daycare rows + `1` generic row to **`SHA-19-SC-07` (*General surgery*)** is the safest valid DHA fallback until tested with a live SHIF surgical beneficiary.
   - **Real-world failure today:** If a SHIF patient is authorized by DHA under `SHA-19-SC-13` (*Orthopaedic*) and our doctor orders an Orthopaedic procedure (`SHA-19-404`), `hie_service_mappings` has `SHA-19-SC-01`, so the claim fails with `HIE_MAPPING_NOT_CONFIGURED` / mismatched sub-benefit.

2. **Part B — `SHA-06` Hemato-Oncology (`193` diagnosis rows mis-tagged):**
   - **What our code does today:** All `211` oncology-related rows (`204` matrix + `7` manual tumor markers) get **`SHA-06-SC-01`** (*Hemato-Oncology Treatment*).
   - **What Excel & DHA actually say:**
     - Matrix codes `SHA-06-001`..`SHA-06-020` (**`186` rows**, `Sub Benefit Name = 'Oncology Diagnosis & Staging'`) plus **`7` manual lab mappings** (`LAB-PANEL-TUMOR-MARKERS`, `LAB-PSA`, `LAB-PSA-FREE`, `LAB-CA125`, `LAB-CA199`, `LAB-CEA`, `LAB-AFP` → `SHA-06-014`) belong to **`SHA-06-SC-02`** (*Oncology Diagnosis and Staging*).
     - Only `SHA-06-021`..`SHA-06-033` (**`18` rows**, `'Hemato - Oncology Treatment'`) belong on **`SHA-06-SC-01`**.
   - **Real-world failure today:** An oncology workup patient with DHA sub-benefit `SHA-06-SC-02` ordering `LAB-PSA` or Histology (`SHA-06-001`) fails HIE sub-benefit matching because our DB claims it requires `SHA-06-SC-01`.
   - *(Separate observation: `SHA-04-SC-01`, `SHA-20-SC-01`, and `SHA-21-SC-01` also return `404` on the published DHA FHIR IG snapshot — track separately if claiming Last Expense / Overseas / Assisted Fertility via HIE.)*

### Suggested Solution

| Area | Current Behavior (Broken) | Suggested Fix |
|---|---|---|
| `inferSubBenefitCodeFromStatutory` signature | `(code, shaPackageCode?)` — blind prefix | Add optional 3rd param `subBenefitName?` (backwards-compatible) |
| `SHA-06-*` inference | Always `SHA-06-SC-01` | `subBenefitName` (`diagnosis`/`staging` → `SC-02`, `treatment` → `SC-01`) **plus** code-range fallback (`001..020` → `SC-02`, `021+` → `SC-01`) so `LAB-PSA` manual rows without `subBenefitName` also get `SHA-06-SC-02` |
| `SHA-19-*` inference | Always `SHA-19-SC-01` (`404`) | Split `subBenefitName` on `'/'`, match primary specialty segment `[0]` to `SHA-19-SC-04..16`, fallback `Daycare`/`Other`/omitted → `SHA-19-SC-07` (*General surgery*) |
| Seed cleanup (`hie-service-mappings-seed.ts`) | Upserts leave old active rows | Softly set `active = false` on old `SHA-19-SC-01` rows and on `SHA-06-SC-01` rows whose `serviceCode` shifted to `SHA-06-SC-02` before upserting |

**Verified (local):** Re-ran `--module=hie-service-mappings-seed` twice (idempotent); Postgres active counts confirmed `SHA-19-SC-01` = `0`, `SHA-19-SC-04..16` = `724` (`719` + `5` dual-specialty pairs), `SHA-06-SC-02` = `193`, `SHA-06-SC-01` = `18`, `total_active` = `1634`.

---

## S-021 — `NURS-BED-GEN` mapped to `SHA-02-001` & seed warning

| | |
|--|--|
| **Status** | ✅ **Fixed** (Option 2 implemented & verified locally) |
| **Severity** | P2 |

### Plain Explanation — What the Issue Actually Is

- **Wrong intervention code:** [`hospital-to-sha-manual-mappings.ts`](../../projects/his-global-south/backend/src/db/seeds-drizzle/data/hospital-to-sha-manual-mappings.ts#L293-L299) maps hospital bed charge **`NURS-BED-GEN`** (*General Ward Inpatient Nursing Care*) to **`SHA-02-001`**. In Kenya's gazette matrix (`ke-sha-matrix-clean.json`), `SHA-02-001` is **Assistive devices — Hearing aids**, not inpatient bed/nursing care.
- **Seed warning on every run:** `SHA-02-` is missing from `STATUTORY_PREFIX_TO_SUB_BENEFIT` in `serviceMappings.infer.ts`, so every seed run prints `⚠ Skipping manual mapping NURS-BED-GEN → SHA-02-001: no sub_benefit_code`.
- **Two-scheme nuance for inpatient beds:**
  - In `plan_benefits`, Inpatient *Management of medical cases* is seeded under **`PMF-07-001`** on both `POMSF` and `SHIF` (`SHA-07-001` is not in `plan_benefits`). Local billing (`benefitResolution.ts`) resolves `N:1` coverage using `EXISTS (...)` on `hie_intervention_code = plan_benefits.service_code`.
  - Meanwhile, runtime HIE claim dispatch checks `hie_service_mappings.sub_benefit_code` against the patient's active DHA sub-benefits (`PMF-07-SC-01` for `POMSF`, `SHA-07-SC-01` for `SHIF`). Mapping `NURS-BED-GEN` only to `PMF-07-001` would leave `SHIF` inpatient claims unmapped; mapping only to `SHA-07-001` would miss `plan_benefits.service_code = 'PMF-07-001'` during local adjudication.

### Suggested Solution

1. **`backend/src/modules/hieIntegration/serviceMappings.infer.ts`:** Add verified prefixes `{ prefix: 'SHA-02-', subBenefitCode: 'SHA-02-SC-01' }` (*Assistive Devices*) and `{ prefix: 'SHA-07-', subBenefitCode: 'SHA-07-SC-01' }` (*Inpatient*).
2. **`backend/src/db/seeds-drizzle/data/hospital-to-sha-manual-mappings.ts`:** Change `NURS-BED-GEN` from `SHA-02-001` to **`PMF-07-001`** (*Management of medical cases — Inpatient*).
3. **`backend/src/db/seeds-drizzle/hie-service-mappings-seed.ts`:** Expand manual `PMF-07-001` into dual inpatient rows (`POMSF`: `PMF-07-001` / `PMF-07-SC-01` **and** `SHIF`: `SHA-07-001` / `SHA-07-SC-01`) — no unique conflict since `sub_benefit_code` differs, giving `0` seed warnings, working local N:1 billing, and valid DHA HIE dispatch across both `POMSF` and `SHIF`.

---

## S-022 — `ConsultationPreAuthSheet` dual-mapping scheme selection

| | |
|--|--|
| **Status** | 📤 **Handed off to Hemant** (reported 2026-12-07 — outside current backend/seed scope) |
| **Owner** | Hemant (`8c7794fbe`, `2026-12-01`) |
| **Severity** | P2 |

### Plain Explanation — What the Issue Actually Is

- **Why dual rows now exist (from S-009):** After S-009, common outpatient hospital codes like `OPD`, `LAB-FBC`, and `RAD-CXR-PA` legitimately have **two active rows** in `hie_service_mappings`:
  1. One for **`UHC` (`PHC` capitation)** → `SHA-12-002` / `SHA-12-SC-01`
  2. One for **`POMSF` (Civil Servants FFS/Supplemental)** → `PMF-12-002` / `PMF-12-SC-01`
- **What breaks in the UI:** When a clinician opens the Pre-Authorization dialog ([`ConsultationPreAuthSheet.tsx`](../../projects/his-global-south/src/components/consultation/ConsultationPreAuthSheet.tsx#L166-L181)), it fetches all mappings via `getServiceMappings()` and simply calls:
  `mappings.find((m) => m.active && m.serviceCode.trim().toUpperCase() === serviceCode)`
  It never checks whether the patient's active coverage plan is `PHC`/`UHC` vs `POMSF` vs `SHIF`.
- **Real-world impact:** If the `POMSF` row or `UHC` row comes back first from Postgres, the dialog sends the wrong `fund` (`mapping.schemeCode`) and `code` into `resolveOpdScenario(...)` — showing the wrong pre-auth scenario / requirement badge to the doctor.

### Suggested Solution

1. **Constants & Query Keys SSOT (`.cursor/rules/his-implement-before-code.mdc`):**
   - Mirror backend `HIE_FUND` (`UHC`, `PHC`, `POMSF`, `SHIF`, `ECCIF`) in `src/components/hieVisitAuth/hie.constants.ts` (avoid hardcoded scheme strings in UI/helpers).
   - Add patient coverage cache key helper in `src/lib/queryKeys.ts` matching `['patient-coverage', patientId]` already used by `VisitPlanSectionsFull.tsx`.
2. **Pure Scheme Matcher in `src/components/hieVisitAuth/hieScenario.mapping.ts`:**
   - Export `normalizeSchemeForServiceMapping(planOrScheme?)`: converts internal plan code `HIE_FUND.PHC` → `HIE_FUND.UHC` (and normalizes case/whitespace).
   - Export `selectBestServiceMappingForScheme(mappings, serviceCode, activeSchemeOrPlanCode?)`:
     - **Priority 1:** Active row matching both `serviceCode` and normalized `schemeCode`.
     - **Priority 2 (safe fallback):** First active row matching `serviceCode` if `activeSchemeOrPlanCode` is absent or has no scheme-specific row.
3. **Wire Cleanly in `src/components/consultation/ConsultationPreAuthSheet.tsx`:**
   - Add optional `schemeCode?: string | null` prop override (keep new types out of the component file).
   - When `open && isShaPayer && !!patientId && !schemeCode`, read patient coverage from the shared `useQuery({ queryKey: ..., queryFn: () => prescriptionsService.getPatientCoverage<PatientCoverage>(patientId!), retry: false })` cache (API client already converts snake/camel via `keysToCamel`, so `planCode` / `planScheme` are directly available with zero extra API calls inside Consultation Workspace).
   - Wait for `!shouldFetchCoverage || coverageQuery.isFetched` before calling `resolveOpdScenario(...)` so no initial wrong-scheme flicker occurs, while failing open to generic `serviceCode` lookup if coverage fetch errors.
   - **Additional audit findings shared with Hemant:**
     - `getPatientCoverage` sorts by `is_active DESC, created_at DESC` and `plan_scheme` can be `null` (scheme is in `planCode`), so filter specifically for the active SHA plan before normalizing `PHC` → `UHC`.
     - `buildResolveScenarioInputFromServiceMapping` (`hieScenario.mapping.ts`) does not pass `paymentMechanism`, causing `resolveOpdScenario` (`UHC` Capitation / `SHIF` FFS) to fall back to `OTHER`.
4. **Tests:** Add unit coverage in `src/components/hieVisitAuth/__tests__/hieScenario.mapping.test.ts` testing `PHC → UHC`, `POMSF`, `SHIF`, and fallback selection.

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
| 2026-12-04 | Dashboard branch: S-003 migration `067_purge_synthetic_ae_protocol_plan_benefits.sql` — auto on preview-l2/prod `migrate.js`; redo plan **v4** |
| 2026-12-04 | S-004 on dashboard: same `067` deletes orphan tariffs — no separate repair; redo plan **v5** `S-004=PARTIAL` (verify SQL post-deploy) |
| 2026-12-04 | Redo plan **v6**: local DB S-003/S-004 counts **0** (manual purge); `067` **unshipped**; preview/prod fix **auto on next deploy** via `migrate.js` |
| 2026-12-04 | S-004: `repair-s004-inactive-protocol-tariffs`; seed guard; postgate check; local count 0 |
| 2026-12-04 | S-005: `repair-s005-emerg-menu-leftovers`; seed pre/post guard; local 91 items deactivated |
| 2026-12-04 | **v7 policy:** removed `067` + purge scripts; S-003/S-004/S-005 = fresh DB; inventory aligned |
| 2026-12-04 | **S-015:** KENYA-SHA-TIER-GATED-REMEDIATION-TRACKER §5 — 1317 + 101 reference |
| 2026-12-07 | **S-009 / S-010** closed (live DHA `SHA-12-*` + dual OPD maps; `PMF-07/10/13` & `SHA-08/10-SC-02` + `scheme_code` cleanup); documented **S-020**, **S-021**, **S-022** with audited DHA CS & UI solutions; **S-020 implemented & verified locally** (`724` `SHA-19-SC-04..16` incl. `5` dual pairs, `193` `SHA-06-SC-02`, `1634` active rows); **S-021 Option 2 implemented & verified locally** (`0` seed skip warnings, `SHA-02-SC-01` / `SHA-07-SC-01` infer rules, dual `PMF-07-001` + `SHA-07-001` routing, `NURS-BED-GEN` retired, `1635` active rows); **S-022** audited (`8c7794fbe`, Hemant) & handed off to Hemant (dual-scheme selector, SHA multi-coverage filter, missing `paymentMechanism`); **Routine OPD Lab E2E enabled cleanly** (`labOrderingDemoSeed` post-matrix: `108` HIE-mapped labs + `LAB-URINALYSIS`, `256` active `lab_test_catalog` rows, `258` enrolled/priced per org, `3` unconfirmed viral-load codes excluded, `0` `plan_benefits` pollution) |