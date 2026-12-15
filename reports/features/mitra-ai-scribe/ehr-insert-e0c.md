# E0c — ICD-10-CM catalog + validation

**Branch:** `feat/ehr-insert-e0` (projects/mitra-ai-scribe)

## Delivered

- **Migrations** `0008_icd10cm.sql`, `0009_org_icd_settings.sql`
- **`shared/icd-format/`** — `stripIcdDot`, `formatIcdForDisplay` + unit tests (C5)
- **`icd_codes` table** + Drizzle schema; org `icd_system` / `icd_version`
- **`ICD_DEFAULT_VERSION`** env (`.env.example`); seed doctor sets org version from env
- **`modules/icd/icd.service.ts`** — validate, normalize for pipeline/PATCH, enrich on GET
- **Pipeline** — normalizes diagnoses before save; SOAP prompt includes org FY version
- **GET session** — `icd10Display`, CMS `description`, `categoryWarning` for non-billable codes; invalid codes omitted on wire (C1)
- **Extension** — diagnosis table shows description + category chip
- **Scripts** — `backend/scripts/import-icd10cm.ts` (order-file loader + docs); `backend/scripts/README.md`
- **Integration** — `icd-diagnoses.integration.test.ts` (C1/C2/C4)

## Verification

| Check | Result |
|-------|--------|
| `@mitra/icd-format` tests | pass |
| Backend build + unit tests | pass |
| Extension typecheck | pass |
| Integration ICD test | `MITRA_RUN_INTEGRATION=1` |

## Dev data

Insert sample codes (see `backend/scripts/README.md`) before testing valid ICD enrichment locally.

## E0 complete

E0a + E0b + E0c done — **E1** (insert messaging / content script) is next per design doc.
