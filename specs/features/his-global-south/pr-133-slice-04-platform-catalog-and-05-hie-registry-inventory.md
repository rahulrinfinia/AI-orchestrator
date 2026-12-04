# PR #133 slice inventory — Point 4 (platform catalog) & Point 5 (Kenya HIE registry)

**Project:** `his-global-south` (`projects/his-global-south/`)  
**Source PR:** [apeiro-care/his-global-south#133](https://github.com/apeiro-care/his-global-south/pull/133)  
**Source branch:** `feat/sha-claim-preauth-documents-seed` → base `preview`  
**Purpose:** Exhaustive record of **only** the platform/catalog + Kenya HIE facility/staff work from that PR (for pruning the PR and porting to another branch e.g. dashboard).  
**Out of scope here:** PR items 1–3 (statutory doc seed, claims visit documents/gates/FHIR, pre-auth statutory UI/gates) — see PR description for those.

**Related hub specs (deeper design):**

| Topic | Doc |
|-------|-----|
| Facility HIE storage & prefill | [facility-hie-prefill-and-verification-storage.md](./facility-hie-prefill-and-verification-storage.md) |
| Staff HIE credentials storage | [staff-hie-professional-verify-storage.md](./staff-hie-professional-verify-storage.md) |
| RegistryVerifySlot refactor | [registry-verify-jurisdiction-slot.md](./registry-verify-jurisdiction-slot.md) |

---

## Executive summary

| Slice | What users get | Core idea |
|-------|----------------|-----------|
| **5 — HIE registry** | Facility Master + Clinical Staff can **Verify with HIE (Kenya)**, prefill DHA fields, save **verified** metadata to DB | Migrations **067–068** + platform APIs + `RegistryVerifySlot` UI |
| **4 — Platform catalog** | SHA **service code** lookups work with **case/space** normalization; catalog APIs return **plan benefit** + optional **statutory doc lists** on the benefit row | `serviceCodeNormalize` + `serviceCatalogShaLookup` + `benefitResolution` |

---

# Point 5 — Kenya HIE facility & clinical staff registry

## 5.1 User-visible functionality

| Area | Behaviour |
|------|-----------|
| **Facility Master → Add facility** | Kenya: dashed “registry verify” block → search DHA by FID / FR code / registration number → prefill name, national id, registration number, KEPH→`facility_tier`, jurisdiction → on create, persist `hie_verified*` + `registration_number` |
| **Facility list / tree** | Can show HIE verified hint (see `HieRegistryVerifiedHint`, facility types) |
| **Clinical Staff → New account tab** | Kenya: `RegistryVerifySlot` (professional) at top → verify → prefill name/role hints + credential fields; verified snapshot summary (`HieProfessionalPrefillSummary`) |
| **Clinical Staff → Credentials editor** | Same professional verify slot; save qualification with full HIE field set |
| **Admin → Staff credentials panel** | Uses shared platform staff qualification API (no duplicate `staff.service.ts`) |
| **Roster create / promote** | Verified credential payload can persist on create (wired in `AddClinicalStaffDialog` + `addClinicalStaffCredForm.ts`) |

**Jurisdiction gating:** Verify UI renders only when jurisdiction is Kenya (`RegistryVerifySlot` + `useJurisdiction()`). Non-Kenya: slot renders `null`.

**Product rule:** `hie_verified: true` on save **requires** identifier + type (+ regulator for professionals) or API returns **400** with `HIE_VERIFIED_FIELDS_REQUIRED`.

---

## 5.2 Database (migrations)

### Migration `067_facility_hie_registry_fields.sql`

Table: `public.facilities`

| Column | Type | Notes |
|--------|------|--------|
| `registration_number` | `text` | e.g. `GK-011575` (DHA regulatory reg; distinct from FID/FR in `national_facility_code`) |
| `hie_verified` | `boolean NOT NULL DEFAULT false` | |
| `hie_verified_at` | `timestamptz` | Set when save includes verified payload |
| `hie_verified_identifier` | `text` | Value used in verify search |
| `hie_verified_identifier_type` | `text` | `fid` \| `fr-code` \| `registration-number` |

**Pgschema mirror:** `backend/src/modules/platform/pgschema/facilities.pgschema.ts`

### Migration `068_practitioner_qualifications_hie_fields.sql`

Table: `public.practitioner_qualifications`

| Column | Type | Notes |
|--------|------|--------|
| `registration_number` | `text` | |
| `license_number` | `text` | |
| `practice_number` | `text` | |
| `national_id_number` | `text` | |
| `regulator_code` | `text` | e.g. `KMPDC`, `NCK` |
| `hie_practitioner_identification_type` | `text` | DHA id type for claims |
| `cadre` | `text` | |
| `specialty` | `text` | |
| `license_status` | `text` | |
| `hie_verified` | `boolean NOT NULL DEFAULT false` | |
| `hie_verified_at` | `timestamptz` | |
| `hie_verified_identifier` | `text` | |
| `hie_verified_identification_type` | `text` | |
| `hie_verified_regulator` | `text` | |
| `hie_registry_snapshot` | `jsonb` | Optional audit blob (max **32 768** bytes on write) |

**Pgschema mirror:** `backend/src/modules/platform/pgschema/practitioner-qualifications.pgschema.ts`

---

## 5.3 Backend APIs & validation

### Platform — facilities

| Method | Path | Change |
|--------|------|--------|
| `POST` | `/api/platform/facilities` | Accepts optional HIE + `registration_number` fields; persists via `resolveFacilityHiePersistedFields` |
| `PUT` | `/api/platform/facilities/:id` | Same (update path in `facility.service.ts`) |

**Request fields (optional unless verifying):** `registration_number`, `hie_verified`, `hie_verified_identifier`, `hie_verified_identifier_type` (existing: `national_facility_code`, `facility_tier`, `jurisdiction_code`, etc.)

**Validation module:** `backend/src/modules/platform/facility/facilityHieFields.ts`

| Error code | When |
|------------|------|
| `HIE_VERIFIED_FIELDS_REQUIRED` | `hie_verified: true` but missing identifier or type |
| `HIE_VERIFIED_IDENTIFIER_TYPE_INVALID` | Type not in `FACILITY_HIE_VERIFIED_IDENTIFIER_TYPE` |

**Constants:** `backend/src/modules/platform/platform.constants.ts` → `FACILITY_HIE_VERIFIED_IDENTIFIER_TYPE` (`fid`, `fr-code`, `registration-number`)

### Platform — staff qualifications

| Method | Path | Change |
|--------|------|--------|
| `POST` | `/api/platform/staff/:profileId/qualifications` | Accepts extended HIE body; persists via `resolvePractitionerHiePersistedFields` in `providerMaster.service.ts` |

**Validation module:** `backend/src/modules/platform/providerMaster/practitionerHieFields.ts`

| Error code | When |
|------------|------|
| `HIE_VERIFIED_FIELDS_REQUIRED` | Verified without identifier / identification type / regulator |
| `HIE_VERIFIED_IDENTIFICATION_TYPE_INVALID` | Bad `hie_verified_identification_type` |
| `HIE_VERIFIED_REGULATOR_INVALID` | Bad `hie_verified_regulator` |
| `HIE_REGISTRY_SNAPSHOT_TOO_LARGE` | Snapshot JSON &gt; 32 KB |

Supports **snake_case and camelCase** on incoming JSON (`registrationNumber`, `hieVerified`, etc.).

### HIE module — registry search (used by frontend verify UI)

These endpoints are part of the HIE integration surface (extended/mapped in this PR’s `hieRegistries.service.ts`):

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/api/v1/hie/facilities/search` | Query: `identifier`, `identifier_type` |
| `GET` | `/api/v1/hie/professionals/search` | Query: `identification_number`, `identification_type`, optional `regulator` |

**Frontend client:** `src/components/hieVisitAuth/hie.service.ts` — `searchHieFacility`, `searchHieProfessional`

**Backend mapping:** `backend/src/modules/hieIntegration/hieRegistries.service.ts`

- `unwrapRegistryPayload` — nested `message` / `data` / arrays
- `flattenProfessionalWireRecord` — practitioner / membership / registration / name objects
- **Empty practitioner:** DHA 400 with no membership → `found: false` (not upstream 500) — commit `75337c7c`
- **National ID wire type** + `membership` unwrap — commit `0c62b714`

**Tests:** `backend/src/modules/hieIntegration/__tests__/hieRegistries.service.test.ts`

### Org hooks (if present on branch)

- `backend/src/modules/platform/org/org.controller.ts` / `org.service.ts` — minor facility/org setup touch (verify in diff when porting)

---

## 5.4 Frontend architecture

### Registry verify (jurisdiction slot)

| File | Role |
|------|------|
| `src/components/registryVerify/RegistryVerifySlot.tsx` | Dispatches Kenya facility vs professional verify by `variant` |
| `src/components/registryVerify/kenya/KenyaFacilityRegistryVerify.tsx` | Facility search UI |
| `src/components/registryVerify/kenya/KenyaProfessionalRegistryVerify.tsx` | Professional search UI + regulator default (**NCK** when National ID) |
| `src/components/registryVerify/kenya/kenyaRegistryVerify.constants.ts` | Labels for id types / regulators |
| `src/components/registryVerify/HieRegistryVerifiedHint.tsx` | Small verified badge/hint |
| `src/components/registryVerify/registryVerify.types.ts` | Slot props (`onVerified`, etc.) |
| `src/components/registryVerify/index.ts` | Barrel |

**Wired into:**

| Screen | File |
|--------|------|
| Add facility | `src/pages/facilityMaster/components/AddFacilityDialog.tsx` |
| Add clinical staff | `src/components/clinicalStaff/AddClinicalStaffDialog.tsx` |
| Edit credentials | `src/components/clinicalStaff/ClinicalStaffCredentialsEditor.tsx` |

**Staff scope fix:** HIE verify on **New account** tab only, not “Existing user promote” — commit `403e10f8`

### Prefill helpers

| File | Role |
|------|------|
| `src/pages/facilityMaster/hieFacilityPrefill.ts` | `resolveNationalFacilityId`, `mapKephLevelToTier`, `applyHieFacilityPrefill`, FID/FR shape helpers |
| `src/components/clinicalStaff/hieProfessionalPrefill.ts` | `applyHieProfessionalPrefill`, name/role mapping |
| `src/components/clinicalStaff/HieProfessionalPrefillSummary.tsx` | Read-only post-verify summary |
| `src/components/clinicalStaff/addClinicalStaffCredForm.ts` | Default cred form shape for roster + HIE merge |

### HIE types & constants (frontend)

| File | Role |
|------|------|
| `src/components/hieVisitAuth/hie.constants.ts` | `HIE_FACILITY_IDENTIFIER_TYPE`, `HIE_PROFESSIONAL_IDENTIFIER_TYPE`, `HIE_HEALTH_REGULATOR` |
| `src/components/hieVisitAuth/hie.types.ts` | `HieFacilityRecord`, `HieProfessionalRecord`, search params/responses |
| `src/services/facility.service.ts` | Create/update payload includes HIE fields |
| `src/pages/facilityMaster/types.ts` | Form state includes registration + verify flags |
| `src/pages/facilityMaster/components/FacilityTree.tsx` | May show verified metadata |

### Platform module — staff qualifications (refactor)

**Commit:** `f90a1970` — move off legacy `src/services/staff.service.ts`

| File | Role |
|------|------|
| `src/platform/api/staffQualifications.service.ts` | HTTP: list/create/delete qualifications & documents |
| `src/platform/api/staffQualifications.mapping.ts` | DTO → API body (HIE fields) |
| `src/platform/types/staffQualifications.ts` | `StaffQualification`, `StaffQualificationInput`, HIE-shaped fields |
| `src/platform/constants/providerMaster.ts` | Route templates `staffQualificationsApi`, etc. |
| `src/platform/index.ts`, `src/modules/platform/index.ts` | Re-exports |
| `src/hooks/queries/useStaffCredentials.ts` | Updated imports |
| `src/components/admin/StaffCredentialsPanel.tsx` | Uses platform API |
| `src/services/personnel.service.ts` | Import path adjustment |
| **Removed** | `src/services/staff.service.ts` |

---

## 5.5 Tests (Point 5)

### Backend unit

| File | Covers |
|------|--------|
| `backend/src/modules/platform/facility/__tests__/facilityHieFields.test.ts` | `resolveFacilityHiePersistedFields` |
| `backend/src/modules/platform/facility/__tests__/facilityCreateHie.test.ts` | Create body + error codes |
| `backend/src/modules/platform/providerMaster/__tests__/practitionerHieFields.test.ts` | Practitioner HIE validation |
| `backend/src/modules/platform/providerMaster/__tests__/practitionerHieDb.persistence.test.ts` | SQL shape / persistence |
| `backend/src/modules/hieIntegration/__tests__/hieRegistries.service.test.ts` | Wire unwrap / empty membership |

### Backend integration (Fastify inject)

| File | Covers |
|------|--------|
| `backend/src/__tests__/integration/facility-create-hie.integration.test.ts` | `POST /api/platform/facilities` — 403 RBAC, 201 + HIE fields, 400 `HIE_VERIFIED_FIELDS_REQUIRED` |
| `backend/src/__tests__/integration/staff-qualification-hie.integration.test.ts` | `POST …/qualifications` — 201 HIE payload, 400 verified without metadata |

### Frontend unit / component

| File | Covers |
|------|--------|
| `src/pages/facilityMaster/__tests__/hieFacilityPrefill.test.ts` | KEPH tier, national id resolution |
| `src/pages/facilityMaster/components/__tests__/AddFacilityDialog.hie.test.tsx` | Dialog + verify slot |
| `src/components/registryVerify/__tests__/RegistryVerifySlot.test.tsx` | Jurisdiction dispatch |
| `src/components/registryVerify/kenya/__tests__/KenyaFacilityRegistryVerify.test.tsx` | |
| `src/components/registryVerify/kenya/__tests__/KenyaProfessionalRegistryVerify.test.tsx` | |
| `src/components/clinicalStaff/__tests__/hieProfessionalPrefill.test.ts` | |
| `src/components/clinicalStaff/__tests__/ClinicalStaffCredentialsEditor.hie.test.tsx` | |
| `src/components/hieVisitAuth/__tests__/hie.service.test.ts` | Facility/professional search URL building |
| `src/platform/api/__tests__/staffQualifications.service.hie.test.ts` | Mapping includes HIE fields |
| `src/services/__tests__/facility.service.hie.test.ts` | Facility service payload |

### Chore

- **Removed** `backend/scripts/api-test-facility-hie.mjs` (commit `0c539122`) — replaced by tests above

---

## 5.6 Point 5 — commit map (PR branch)

| Commit | Summary |
|--------|---------|
| `56bbf708` | Core: migrations 067–068, facility/practitioner HIE fields, Facility Master + Clinical Staff UI, initial tests, `hie.service` search helpers |
| `f90a1970` | Staff qualifications → `src/platform/api` module; delete `staff.service.ts` |
| `c4302ed1` | `RegistryVerifySlot` + Kenya verify components; refactor dialogs |
| `403e10f8` | HIE verify scoped to new-account tab only |
| `0c62b714` | Professional `national_id` wire + membership unwrap |
| `75337c7c` | Empty practitioner registry → not found |
| `59966039` | Professional prefill UI + nested DHA payload mapping |
| `0c539122` | Remove ad-hoc facility HIE smoke script |

**Note:** Registry **search** HTTP routes may also depend on earlier `preview` work (e.g. `9ef55658` feat hie facility/professional search). When porting to dashboard, confirm those routes exist on the target branch.

---

## 5.7 Point 5 — complete file manifest (PR #133)

```
backend/src/db/migrations/067_facility_hie_registry_fields.sql
backend/src/db/migrations/068_practitioner_qualifications_hie_fields.sql
backend/src/modules/platform/pgschema/facilities.pgschema.ts
backend/src/modules/platform/pgschema/practitioner-qualifications.pgschema.ts
backend/src/modules/platform/platform.constants.ts
backend/src/modules/platform/facility/facilityHieFields.ts
backend/src/modules/platform/facility/facility.service.ts
backend/src/modules/platform/facility/facility.types.ts
backend/src/modules/platform/facility/__tests__/facilityHieFields.test.ts
backend/src/modules/platform/facility/__tests__/facilityCreateHie.test.ts
backend/src/modules/platform/providerMaster/practitionerHieFields.ts
backend/src/modules/platform/providerMaster/providerMaster.service.ts
backend/src/modules/platform/providerMaster/__tests__/practitionerHieFields.test.ts
backend/src/modules/platform/providerMaster/__tests__/practitionerHieDb.persistence.test.ts
backend/src/modules/platform/org/org.controller.ts          # verify diff — minor
backend/src/modules/platform/org/org.service.ts               # verify diff — minor
backend/src/modules/hieIntegration/hieRegistries.service.ts
backend/src/modules/hieIntegration/hie.client.ts              # small touch
backend/src/modules/hieIntegration/__tests__/hieRegistries.service.test.ts
backend/src/__tests__/integration/facility-create-hie.integration.test.ts
backend/src/__tests__/integration/staff-qualification-hie.integration.test.ts

src/components/registryVerify/**                              # slot + kenya + tests
src/components/hieVisitAuth/hie.constants.ts
src/components/hieVisitAuth/hie.service.ts
src/components/hieVisitAuth/hie.types.ts
src/components/hieVisitAuth/__tests__/hie.service.test.ts
src/components/clinicalStaff/AddClinicalStaffDialog.tsx
src/components/clinicalStaff/ClinicalStaffCredentialsEditor.tsx
src/components/clinicalStaff/HieProfessionalPrefillSummary.tsx
src/components/clinicalStaff/hieProfessionalPrefill.ts
src/components/clinicalStaff/addClinicalStaffCredForm.ts
src/components/clinicalStaff/__tests__/*
src/components/admin/StaffCredentialsPanel.tsx
src/pages/facilityMaster/hieFacilityPrefill.ts
src/pages/facilityMaster/components/AddFacilityDialog.tsx
src/pages/facilityMaster/components/FacilityTree.tsx
src/pages/facilityMaster/components/__tests__/AddFacilityDialog.hie.test.tsx
src/pages/facilityMaster/__tests__/hieFacilityPrefill.test.ts
src/pages/facilityMaster/types.ts
src/pages/facilityMaster/constants.ts
src/pages/ClinicalStaff.tsx
src/platform/**                                               # staff qualifications module
src/hooks/queries/useStaffCredentials.ts
src/services/facility.service.ts
src/services/__tests__/facility.service.hie.test.ts
src/services/personnel.service.ts
# DELETED: src/services/staff.service.ts
```

---

# Point 4 — Platform payer catalog & benefit resolution

## 4.1 User-visible / product functionality

| Consumer | Behaviour |
|----------|-----------|
| **Platform catalog / SHA browse** | Looking up a benefit by **service code** tolerates **different casing and surrounding spaces** (e.g. `sha-01-003` vs `SHA-01-003`) |
| **`serviceCatalogShaLookup` API** | Given org + `code` query param, returns **dual** match: first **active `plan_benefits`** row (org-accepted plans, prefers SHIF ordering) **and** **active `service_catalog`** row — both keyed with normalized code |
| **National benefit lists** | `nationalBenefitSelect()` projection used across catalog service includes **`required_preauth_documents`** and **`required_claim_documents`** when present on `plan_benefits` |
| **RCM benefit resolution** | `resolveBenefitByFk`, `resolvePlanBenefitForService`, and coverage walk resolvers return those **same document arrays** on `BenefitRow` for downstream features (claims/pre-auth in full PR) |

**Important porting note:** `required_*_documents` columns come from migration **`066_plan_benefits_required_documents.sql`** and seed **`sha-documents-requirements.json`** in the **same PR #133** (that is PR “point 1”, not this slice). If you port **only** normalize + lookup **without** statutory data:

- You may **omit** `required_*` from selects **or** keep columns always `{}` until a later seed PR.
- `serviceCatalogShaLookup` and `nationalBenefitSelect` in the PR **expect** columns to exist once 066 is applied.

---

## 4.2 Core implementation

### Service code normalization

**File:** `backend/src/modules/platform/shared/serviceCodeNormalize.ts`

```ts
normalizeServiceCodeForLookup(code) → code.trim().toUpperCase()
matchesNormalizedServiceCodeSql(column, normalizedCode) → UPPER(TRIM(column)) = normalized
```

**Tests:** `backend/src/modules/platform/shared/__tests__/serviceCodeNormalize.test.ts`

### Catalog service

**File:** `backend/src/modules/platform/catalogs/catalogs.service.ts`

| Symbol | Change |
|--------|--------|
| `nationalBenefitSelect()` | Arrow fn; adds `required_preauth_documents`, `required_claim_documents`; benefit queries use `matchesNormalizedServiceCodeSql` / `normalizeServiceCodeForLookup` |
| `serviceCatalogShaLookup` | Arrow fn; parallel select plan_benefits + service_catalog with normalized code; scopes plans via `orgAcceptedPlanIds(orgId)`; SHIF preference in `ORDER BY` |
| Other national benefit queries | Refactored to shared normalize helper (same commit) |

**Tests:** `backend/src/modules/platform/catalogs/__tests__/serviceCatalogShaLookup.test.ts` (casing, whitespace, dual-select shape; relocated from RCM — commit `b25984bb`)

### Benefit resolution (RCM shared, platform-adjacent)

**File:** `backend/src/modules/rcm/shared/benefitResolution.ts`

| Change | Purpose |
|--------|---------|
| `BenefitRow` + selects include `required_preauth_documents`, `required_claim_documents` | Propagate statutory lists when resolving benefit for a service |
| `resolveBenefitRowFromCoverages` extracted | Same COB walk as `resolveBenefitRow` but coverage list passed in (supports visit-scoped resolution in full PR) |
| `ResolveBenefitRowFromCoveragesParams` type | Omits `patientId` |

Downstream **claims/pre-auth statutory** code in PR #133 consumes these fields; dashboard slice may only need the resolver + catalog parts.

### Schema / pgschema (coupling)

| File | Change |
|------|--------|
| `backend/src/modules/platform/pgschema/plan-benefits.pgschema.ts` | `required_preauth_documents`, `required_claim_documents` columns (migration **066**) |

### Matrix seed touch (minimal on branch)

**File:** `backend/src/db/seeds-drizzle/sha-master-matrix-seed.ts` — small diff on PR branch (loads doc map helpers). **Full seed** of doc arrays is `sha-documents-seed.ts` + `sha-statutory-documents.helpers.ts` (**point 1**). For a **catalog-only** port, you may not need seed changes.

---

## 4.3 Tests (Point 4)

| File | Covers |
|------|--------|
| `backend/src/modules/platform/shared/__tests__/serviceCodeNormalize.test.ts` | Normalize + SQL helper |
| `backend/src/modules/platform/catalogs/__tests__/serviceCatalogShaLookup.test.ts` | Lookup behaviour, case/space |

(No dedicated unit file solely for `benefitResolution` statutory fields in this slice — covered indirectly by RCM tests in the rest of PR #133.)

---

## 4.4 Point 4 — commit map

| Commit | Summary |
|--------|---------|
| `e20d487d` | **Primary:** `serviceCodeNormalize`, catalog service refactor, `serviceCatalogShaLookup` tests |
| `b25984bb` | Move `serviceCatalogShaLookup` tests to platform catalogs module |
| (Earlier PR commits) | `benefitResolution` statutory fields + `resolveBenefitRowFromCoverages` — landed with claims statutory work; diff vs `preview` on same branch |

---

## 4.5 Point 4 — complete file manifest (PR #133)

```
backend/src/modules/platform/shared/serviceCodeNormalize.ts
backend/src/modules/platform/shared/__tests__/serviceCodeNormalize.test.ts
backend/src/modules/platform/catalogs/catalogs.service.ts
backend/src/modules/platform/catalogs/__tests__/serviceCatalogShaLookup.test.ts
backend/src/modules/platform/pgschema/plan-benefits.pgschema.ts   # requires 066 for columns
backend/src/modules/rcm/shared/benefitResolution.ts

# Coupling (same PR, point 1 — include only if you want required_* populated):
backend/src/db/migrations/066_plan_benefits_required_documents.sql
backend/src/db/seeds-drizzle/data/sha-documents-requirements.json
backend/src/db/seeds-drizzle/sha-documents-seed.ts
backend/src/db/seeds-drizzle/sha-statutory-documents.helpers.ts
backend/src/db/seeds-drizzle/sha-master-matrix-seed.ts              # partial — doc map hook
```

---

# Porting checklist (dashboard or other branch)

## Order of operations

1. Apply **067**, **068** (Point 5).
2. Apply Point 5 backend + HIE registry mapping + platform facility/practitioner services.
3. Apply Point 5 frontend (`registryVerify`, facility master, clinical staff, `src/platform/api`).
4. Apply Point 4 normalize + catalog service + tests.
5. **Optional:** migration **066** + seed if `required_*_documents` in API responses matter.
6. Apply `benefitResolution` diff if RCM on target branch should expose document lists.

## Verify

| Check | Command / action |
|-------|------------------|
| Migrations | `npm run db:migrate` |
| Backend unit | `vitest` on files listed in §4.3, §5.5 |
| Integration | `facility-create-hie`, `staff-qualification-hie` integration tests |
| Manual | Kenya org: add facility with verify; add staff cred with verify |
| Catalog | SHA code lookup with lower case + spaces |

## Explicitly do **not** merge from PR #133 if goal is only 4 + 5

- Claims: `visitClaimStatutoryDocuments`, submit gates, FHIR `supportingInfo` statutory path
- Pre-auth: `ShaPreAuthDocuments` statutory blocks, `preAuthStatutorySubmitGate`
- Migration **069** `uploads.statutory_requirement_label`
- Frontend `ClaimsForm` / statutory upload utilities (unless needed later)

---

## Changelog

| Date | Note |
|------|------|
| 2026-12-04 | Initial inventory extracted from PR #133 for slice port planning |