# Implementation plan — Port PR #133 slice 4 + 5 to `feat/dynamic-admin-dashboard`

**Project:** `his-global-south` (`projects/his-global-south/`)  
**Target branch:** `feat/dynamic-admin-dashboard` (off current `preview` merge)  
**Method:** **Re-implement** from specs + reference diff on `feat/sha-claim-preauth-documents-seed` — **no cherry-pick**  
**Out of scope:** PR #133 points 1–3 (statutory doc seed, claims/FHIR statutory, pre-auth statutory UI), migration **069**, A&E seed remediation (`dc1ca026`), optional **066 plan_benefits `required_*_documents`** unless explicitly approved later.

**Source of truth (read before each phase):**

| Doc | Use for |
|-----|---------|
| [pr-133-slice-04-platform-catalog-and-05-hie-registry-inventory.md](./pr-133-slice-04-platform-catalog-and-05-hie-registry-inventory.md) | File manifest, tests, commits, exclusions |
| [facility-hie-prefill-and-verification-storage.md](./facility-hie-prefill-and-verification-storage.md) | Facility mapping, API rules, acceptance |
| [staff-hie-professional-verify-storage.md](./staff-hie-professional-verify-storage.md) | Practitioner columns, prefill, claims fields |
| [registry-verify-jurisdiction-slot.md](./registry-verify-jurisdiction-slot.md) | `registryVerify/` structure, slot props |

**Reference only (no merge):** `git diff feat/dynamic-admin-dashboard..feat/sha-claim-preauth-documents-seed -- <paths from inventory>` per task.

---

## 1. Goals & non-goals

### Goals

| # | Deliverable |
|---|-------------|
| G1 | Kenya **facility** verify → prefill → create/update with **067-equivalent** columns persisted |
| G2 | Kenya **staff** credential verify → prefill → save with **068-equivalent** columns |
| G3 | **`RegistryVerifySlot`** + Kenya blocks; parents thin; non-Kenya = no UI |
| G4 | HIE registry **wire mapping** fixes (membership unwrap, national_id, empty practitioner → `found: false`) on top of existing preview `hieRegistries.service.ts` |
| G5 | Staff qualifications via **`src/platform/api`** pattern (remove duplicate `staff.service.ts` if still present) |
| G6 | Point 4: **`serviceCodeNormalize`** + **`serviceCatalogShaLookup`** + unit tests (no statutory seed unless G7 approved) |

### Non-goals

- Claims visit statutory documents, submit gates, FHIR `supportingInfo` statutory path  
- Pre-auth statutory document blocks / gates  
- `sha-documents-seed`, `066_plan_benefits_required_documents` + JSON unless **G7** approved  
- `benefitResolution` `required_*` fields unless **G7** approved  

### Optional (G7 — separate approval)

- Migration `067_plan_benefits_required_documents.sql` (renumber on dashboard) + seed + `benefitResolution` + `nationalBenefitSelect` `required_*` projection  

---

## 2. Architecture constraints

| Constraint | This port |
|------------|-----------|
| Fastify response schemas | Extend facility + qualification routes for new fields (success + 400 error shapes) |
| AJV messages | Title Case labels for new validation messages |
| New functions | Arrow functions only |
| Domain constants | `platform.constants.ts` for HIE identifier types; no raw string compares across files |
| Module layout | Platform under `backend/src/modules/platform/`; HIE under `hieIntegration/` |
| IPD/UI routes | Unchanged |

---

## 3. Pre-flight (Phase 0 — before coding)

**Branch**

1. `git checkout feat/dynamic-admin-dashboard` and pull.
2. Create work branch: `feat/dashboard-hie-registry-and-catalog` (recommended).

**Reconnaissance (fill checklist during Phase 0)**

| Check | Action |
|-------|--------|
| Migrations ledger | `ls backend/src/db/migrations/` — confirm highest numeric prefix; plan uses **065** + **066** for HIE (alphabetical order per README) |
| HIE search routes | Confirm `GET /api/v1/hie/facilities/search` and `…/professionals/search` exist and are registered |
| `hieRegistries.service.ts` | Read current file on dashboard; note overlap with inventory §5.3 |
| Facility dialog | Read `AddFacilityDialog.tsx` — inline verify vs none |
| Staff creds | Read `ClinicalStaffCredentialsEditor.tsx`, `staff.service.ts` vs `platform/api` |
| `catalogs.service.ts` | Baseline for Point 4 patch |

**Migration naming on dashboard**

| PR branch name | Dashboard port name (recommended) |
|----------------|-----------------------------------|
| `067_facility_hie_registry_fields.sql` | `065_facility_hie_registry_fields.sql` |
| `068_practitioner_qualifications_hie_fields.sql` | `066_practitioner_qualifications_hie_fields.sql` |

Same SQL body as reference branch; only filename renumber. Update inventory references in PR description locally if needed.

**Agent:** Run `convention-loader` on files touched in each phase before editing.

---

## 4. Implementation phases (ordered)

### Phase 1 — Database + pgschema (Point 5 foundation)

| Step | Task | Files |
|------|------|-------|
| 1.1 | Add facility HIE columns migration | `backend/src/db/migrations/065_facility_hie_registry_fields.sql` |
| 1.2 | Add practitioner qualification HIE columns migration | `backend/src/db/migrations/066_practitioner_qualifications_hie_fields.sql` |
| 1.3 | Mirror columns in pgschema | `pgschema/facilities.pgschema.ts`, `pgschema/practitioner-qualifications.pgschema.ts` |
| 1.4 | Local migrate | `cd backend && npm run db:migrate` |

**Reference:** inventory §5.2; facility spec §4.

**Exit:** DB has columns; pgschema parity.

---

### Phase 2 — Platform backend: facility HIE persist

| Step | Task | Files |
|------|------|-------|
| 2.1 | Constants for facility verified identifier types | `platform.constants.ts` → `FACILITY_HIE_VERIFIED_IDENTIFIER_TYPE` |
| 2.2 | Validation + resolve persist helper | `facility/facilityHieFields.ts` (new) |
| 2.3 | Wire create/update/list/get | `facility.service.ts`, `facility.types.ts` |
| 2.4 | Response schemas for new fields | `facility.routes.ts` / `facility.schema.ts` |
| 2.5 | Unit tests | `facility/__tests__/facilityHieFields.test.ts`, `facilityCreateHie.test.ts` |

**Rules:** `hie_verified: true` → `HIE_VERIFIED_FIELDS_REQUIRED`; camelCase + snake_case on body.

**Exit:** `npm test` facility HIE unit tests green.

---

### Phase 3 — Platform backend: practitioner HIE persist

| Step | Task | Files |
|------|------|-------|
| 3.1 | Constants (regulators, identification types) if not shared | `platform.constants.ts` |
| 3.2 | Validation + resolve helper | `providerMaster/practitionerHieFields.ts` (new) |
| 3.3 | Wire qualification create/update/list | `providerMaster.service.ts` |
| 3.4 | Route response schemas | staff qualification routes/schemas |
| 3.5 | Unit + DB persistence tests | `practitionerHieFields.test.ts`, `practitionerHieDb.persistence.test.ts` |

**Rules:** Verified requires identifier + type + regulator; snapshot max 32 KB → `HIE_REGISTRY_SNAPSHOT_TOO_LARGE`.

**Exit:** Provider master HIE tests green.

---

### Phase 4 — HIE integration: registry wire mapping

| Step | Task | Files |
|------|------|-------|
| 4.1 | Merge reference logic into **existing** service (do not blind overwrite preview) | `hieIntegration/hieRegistries.service.ts` |
| 4.2 | `unwrapRegistryPayload`, `flattenProfessionalWireRecord` | same |
| 4.3 | National ID wire type + `membership` unwrap | same (ref commits `0c62b714`, `59966039`) |
| 4.4 | Empty practitioner / no membership → `found: false` | same (`75337c7c`) |
| 4.5 | Unit tests | `hieIntegration/__tests__/hieRegistries.service.test.ts` |
| 4.6 | Touch `hie.client.ts` only if reference diff requires | optional |

**Exit:** Registry service tests green; manual smoke optional.

---

### Phase 5 — Frontend: HIE client + prefill helpers (before slot extract)

| Step | Task | Files |
|------|------|-------|
| 5.1 | Constants + types | `hieVisitAuth/hie.constants.ts`, `hie.types.ts` |
| 5.2 | `searchHieFacility`, `searchHieProfessional` | `hieVisitAuth/hie.service.ts` |
| 5.3 | Facility prefill | `pages/facilityMaster/hieFacilityPrefill.ts` + `__tests__` |
| 5.4 | Professional prefill | `components/clinicalStaff/hieProfessionalPrefill.ts` + `__tests__` |
| 5.5 | Form state types | `facilityMaster/types.ts`, `constants.ts` |
| 5.6 | Facility API payload | `services/facility.service.ts` + `__tests__/facility.service.hie.test.ts` |
| 5.7 | Service unit tests | `hieVisitAuth/__tests__/hie.service.test.ts` |

**Exit:** Prefill unit tests green; **dialogs not wired yet** OK.

---

### Phase 6 — Frontend: `registryVerify` slot + Kenya blocks

| Step | Task | Files |
|------|------|-------|
| 6.1 | Types + slot dispatcher | `components/registryVerify/registryVerify.types.ts`, `RegistryVerifySlot.tsx`, `index.ts` |
| 6.2 | Kenya facility block | `registryVerify/kenya/KenyaFacilityRegistryVerify.tsx` |
| 6.3 | Kenya professional block (NCK default when National ID) | `registryVerify/kenya/KenyaProfessionalRegistryVerify.tsx` |
| 6.4 | Constants + verified hint | `kenyaRegistryVerify.constants.ts`, `HieRegistryVerifiedHint.tsx` |
| 6.5 | Wire Add Facility | `AddFacilityDialog.tsx` — require internal `code` on submit |
| 6.6 | Wire credentials editor | `ClinicalStaffCredentialsEditor.tsx` |
| 6.7 | New account tab only for staff verify | `AddClinicalStaffDialog.tsx`, `ClinicalStaff.tsx` (`403e10f8` behaviour) |
| 6.8 | Summary + roster cred form | `HieProfessionalPrefillSummary.tsx`, `addClinicalStaffCredForm.ts` |
| 6.9 | Facility tree badge | `FacilityTree.tsx` (if in reference) |
| 6.10 | Component tests | `registryVerify/**/__tests__`, thin dialog tests |

**Exit:** Kenya verify E2E manual path works; non-Kenya no block.

---

### Phase 7 — Platform frontend: staff qualifications module

| Step | Task | Files |
|------|------|-------|
| 7.1 | Types + constants | `src/platform/types/staffQualifications.ts`, `constants/providerMaster.ts` |
| 7.2 | API service + HIE mapping | `platform/api/staffQualifications.service.ts`, `staffQualifications.mapping.ts` |
| 7.3 | Barrel exports | `platform/index.ts`, `modules/platform/index.ts` |
| 7.4 | Switch hooks/panels | `useStaffCredentials.ts`, `StaffCredentialsPanel.tsx`, `personnel.service.ts`, `clinicalStaffRoster.service.ts` |
| 7.5 | Remove legacy | delete `src/services/staff.service.ts` if superseded |
| 7.6 | Tests | `platform/api/__tests__/staffQualifications.service.hie.test.ts` |

**Exit:** All imports resolve; no `staff.service` references.

---

### Phase 8 — Backend integration tests (Point 5)

| Step | Task | Files |
|------|------|-------|
| 8.1 | Facility create HIE | `__tests__/integration/facility-create-hie.integration.test.ts` |
| 8.2 | Staff qualification HIE | `__tests__/integration/staff-qualification-hie.integration.test.ts` |

**Mocks:** org `active: true`; RBAC; mock rows include fields handlers destructure.

**Exit:** Integration tests pass in CI pattern used by repo.

---

### Phase 9 — Point 4: platform catalog normalize + lookup

| Step | Task | Files |
|------|------|-------|
| 9.1 | Normalize helper | `platform/shared/serviceCodeNormalize.ts` + tests |
| 9.2 | Catalog service refactor | `catalogs/catalogs.service.ts` — `nationalBenefitSelect`, `serviceCatalogShaLookup` |
| 9.3 | Relocate/add lookup tests | `catalogs/__tests__/serviceCatalogShaLookup.test.ts` |

**Without G7:** omit `required_preauth_documents` / `required_claim_documents` from selects **or** select as `{}` if columns missing — match dashboard schema.

**Exit:** `serviceCatalogShaLookup` tests green (case + whitespace).

---

### Phase 10 — Validation, pre-review, PR

| Step | Task |
|------|------|
| 10.1 | Frontend: `npm run lint && npx tsc -b` |
| 10.2 | Backend: `npm run build` + unit tests for touched modules |
| 10.3 | Integration tests for Phase 8 |
| 10.4 | Manual Kenya: facility verify + create; staff verify + save qualification |
| 10.5 | Manual catalog: lowercase SHA code lookup |
| 10.6 | Hub report optional: `reports/features/his-global-south/dashboard-port-04-05.md` |
| 10.7 | Open PR against `feat/dynamic-admin-dashboard` |

---

## 5. Testing strategy

| Layer | Scope |
|-------|--------|
| Unit BE | `facilityHieFields`, `practitionerHieFields`, `hieRegistries`, `serviceCodeNormalize`, `serviceCatalogShaLookup` |
| Unit FE | prefill helpers, `registryVerify`, `hie.service`, `staffQualifications.mapping` |
| Integration | facility-create-hie, staff-qualification-hie |
| Regression | Existing HIE preview flows (entitlements, visit auth) — smoke after Phase 4 |

---

## 6. Validation commands

```bash
# repo root — frontend
cd projects/his-global-south
npm run lint && npx tsc -b

# backend
cd backend && npm run build
npm test -- --run facilityHieFields facilityCreateHie practitionerHieFields hieRegistries serviceCodeNormalize serviceCatalogShaLookup

# integration (when DB/mock harness ready)
npm run test:integration -- --run facility-create-hie staff-qualification-hie

# frontend tests (subset)
npm run test -- src/components/registryVerify src/pages/facilityMaster src/components/clinicalStaff src/platform/api
```

---

## 7. Acceptance criteria

| # | Criterion | Validation |
|---|-----------|------------|
| AC1 | Verify does not overwrite facility internal `code` | FE unit + manual |
| AC2 | `national_facility_code` + `registration_number` persist | Integration + manual DB |
| AC3 | `hie_verified` true only with metadata; 400 otherwise | Integration |
| AC4 | Staff qualification stores full HIE column set on verify+save | Integration + manual |
| AC5 | Non-Kenya: no registry verify UI | Component test + manual |
| AC6 | National ID professional verify works (wire + membership) | BE unit + manual |
| AC7 | SHA catalog lookup normalizes case/space | Unit test |
| AC8 | Route response schemas include new fields (no serialize 500) | Integration / openapi sweep if present |
| AC9 | No statutory claims/pre-auth code in diff | PR review vs inventory exclusions |

---

## 8. Risks & mitigations

| Risk | Mitigation |
|------|------------|
| `hieRegistries` merge conflict with preview | Phase 4: three-way read (dashboard, reference, inventory); test file locks behaviour |
| Duplicate migration numbers | Phase 0 ledger check; use 065/066 on dashboard |
| Missed `staff.service` import | Grep repo for `staff.service` before PR |
| Statutory columns in Point 4 without G7 | Phase 9 explicit branch: no 066 seed |
| Dialog regressions on dashboard | Thin parent tests + registryVerify tests |

---

## 9. Suggested PR breakdown (optional)

| PR | Phases | Rationale |
|----|--------|-----------|
| **PR A** | 1–4, 8 | Backend HIE persist + registry mapping + integration |
| **PR B** | 5–7 | Frontend slot + platform staff API |
| **PR C** | 9 | Catalog normalize (small) |

Single PR acceptable if review size stays &lt; ~2k LOC.

---

## Changelog

| Date | Note |
|------|------|
| 2026-12-04 | Initial step-by-step plan for dashboard re-implement (no cherry-pick) |

---

## Approval

Plans and PRDs must include this block before implement phase.

- [ ] Product — acceptance criteria match intent (Kenya HIE master data + catalog lookup)
- [ ] Tech — architecture decisions respected; statutory/claims scope excluded unless G7
- [ ] **Approved by:** ___
- [ ] **Date:** YYYY-MM-DD

**Agent rule:** Do not implement until all boxes are checked and approver name is filled.