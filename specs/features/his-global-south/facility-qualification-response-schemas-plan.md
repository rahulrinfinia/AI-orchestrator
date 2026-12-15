# Implementation plan — Option 1 (strict) Fastify response schemas for facility & staff qualifications

**Project:** `his-global-south` (`projects/his-global-south/`)  
**Branch:** `feat/dashboard-hie-registry-and-catalog` (or follow-up chore branch)  
**Choice:** **Option 1 — strict** (`additionalProperties: false`), **full row** aligned to `pgschema` (not HIE-only subset).  
**Scope:** Platform **save/read** routes for facilities + practitioner qualifications touched by HIE port.  
**Out of scope:** Beds, departments CRUD, contracted orgs, facility-registry sync (unless you extend in a later PR).

**Why now:** HIE columns persist on `POST/PUT`; PR rules require `schema.response` so serializers/OpenAPI sweeps do not 500 when strict mode applies.

---

## 1. Goal

| Route | Method | Success | Errors |
|-------|--------|---------|--------|
| `/api/platform/facilities` | GET | 200 array of facility row | 403 |
| `/api/platform/facilities/:id` | GET | 200 facility detail (row + departments) | 403, 404 |
| `/api/platform/facilities` | POST | 201 facility row | 400, 403, 409 |
| `/api/platform/facilities/:id` | PUT | 200 facility row | 400, 403, 404, 409 |
| `/api/platform/staff/:profileId/qualifications` | GET | 200 array of qualification row | 403, 404 |
| `/api/platform/staff/:profileId/qualifications` | POST | 201 qualification row | 400, 403, 404 |
| `/api/platform/staff/:profileId/qualifications/:id` | PUT | 200 qualification row | 400, 403, 404 |
| `/api/platform/staff/:profileId/qualifications/:id` | DELETE | 200 or 204 (match handler today) | 403, 404 |

Wire formats: **snake_case** on the wire (Drizzle `returning()` / `select()` — matches existing integration tests).

---

## 2. Reference patterns (copy style from)

| File | Use |
|------|-----|
| `backend/src/modules/platform/org/org.schema.ts` | AJV objects, `errorMessage`, `as const` |
| `backend/src/modules/hieIntegration/hieIntegration.schema.ts` | Error object `{ code, message, error }` |
| `backend/src/modules/platform/pgschema/facilities.pgschema.ts` | **Source of truth** for facility properties |
| `backend/src/modules/platform/pgschema/practitioner-qualifications.pgschema.ts` | Qualification properties |
| `backend/src/modules/platform/pgschema/departments.pgschema.ts` | Nested departments on `getFacility` |

**Constants for enums (no raw strings in schema):**

| Enum | Import from |
|------|-------------|
| Facility `facility_type` | Same values as DB check: `hospital`, `clinic`, `health_centre`, `dispensary`, `maternity`, `laboratory` — define once in `facility.schema.ts` or `platform.constants.ts` if already shared |
| Facility `hie_verified_identifier_type` | `FACILITY_HIE_VERIFIED_IDENTIFIER_TYPE` in `platform.constants.ts` |
| Qualification `credential_type` | DB check array in `practitioner-qualifications.pgschema.ts` (seven values) |
| HIE practitioner id / regulator | `HIE_PROFESSIONAL_IDENTIFIER_TYPE_VALUES`, `HIE_HEALTH_REGULATOR_VALUES` from `hieIntegration.constants.ts` |

---

## 3. New files

### 3.1 `backend/src/modules/platform/facility/facility.schema.ts`

**Exports (minimum):**

1. **`facilityRowResponseSchema`** — one `public.facilities` row:
   - `id`, `organization_id`, `code`, `name`, `facility_type`, `facility_tier`, `national_facility_code`, `address` (jsonb → `type: ['object', 'null']`, `additionalProperties: true` for address blob only), `phone`, `email`, `active`, `created_at`, `updated_at`, `facility_registry_code`, `jurisdiction_code`
   - HIE: `registration_number`, `hie_verified`, `hie_verified_at`, `hie_verified_identifier`, `hie_verified_identifier_type`
   - `additionalProperties: false`
   - Nullable fields: use `type: ['string', 'null']` / `['boolean', 'null']` where DB allows null; required array lists only NOT NULL columns (`id`, `organization_id`, `code`, `name`, `facility_type`, `active`, `created_at`, `updated_at`, `hie_verified`)

2. **`facilityListResponseSchema`** — `{ type: 'array', items: facilityRowResponseSchema }`

3. **`facilityDetailResponseSchema`** — facility row properties **plus**:
   - `departments`: array of department row + `unit_count` (number, from `getFacility` SQL)
   - Define **`facilityDepartmentEmbedSchema`** from `departments` columns + `unit_count: { type: 'number' }`

4. **`facilityErrorResponseSchema`** — strict:
   - `properties`: `error` (string), `code` (string) — **not** both required (handlers sometimes send only `error`); use `anyOf` or leave both optional but `additionalProperties: false`
   - HIE 400 bodies always include `code` + `error` (integration asserts `HIE_VERIFIED_FIELDS_REQUIRED`)

5. **Optional (same PR or fast follow):** `createFacilityBodySchema` / `updateFacilityBodySchema` with HIE optional fields + Title Case `errorMessage` (do not duplicate business rules — service still owns `facilityHieFields`).

### 3.2 `backend/src/modules/platform/providerMaster/providerMaster.schema.ts`

**Exports:**

1. **`practitionerQualificationRowResponseSchema`** — full `practitioner_qualifications` row (all pgschema columns):
   - Core: `id`, `organization_id`, `profile_id`, `identifier_value`, `identifier_system`, `credential_type`, `issuer_name`, `valid_from`, `valid_to` (date strings), `primary_credential`, `active`, `notes`, `created_at`, `updated_at`
   - HIE: `registration_number`, `license_number`, `practice_number`, `national_id_number`, `regulator_code`, `hie_practitioner_identification_type`, `cadre`, `specialty`, `license_status`, `hie_verified`, `hie_verified_at`, `hie_verified_identifier`, `hie_verified_identification_type`, `hie_verified_regulator`, `hie_registry_snapshot` (`type: ['object', 'null']`, `additionalProperties: true` **only inside snapshot**)
   - `additionalProperties: false` on row

2. **`practitionerQualificationListResponseSchema`** — array of row schema

3. **`providerMasterErrorResponseSchema`** — same shape as facility errors (`error`, optional `code`)

4. **HIE error codes** to allow on 400 (document in schema description or `code` enum):
   - `HIE_VERIFIED_FIELDS_REQUIRED`
   - `HIE_VERIFIED_IDENTIFICATION_TYPE_INVALID`
   - `HIE_VERIFIED_REGULATOR_INVALID`
   - `HIE_REGISTRY_SNAPSHOT_TOO_LARGE`

---

## 4. Route wiring

### 4.1 `facility.routes.ts`

Replace bare handler registration with schema objects (keep same `memberAuth` / `orgSetupAuth`):

```text
GET  /facilities              → schema.response: { 200: facilityListResponseSchema, 403: facilityErrorResponseSchema }
GET  /facilities/:id         → schema.response: { 200: facilityDetailResponseSchema, 403, 404 }
POST /facilities              → schema.response: { 201: facilityRowResponseSchema, 400, 403, 409 }
PUT  /facilities/:id          → schema.response: { 200: facilityRowResponseSchema, 400, 403, 404, 409 }
```

**Do not change** `facility.controller.ts` / `sendResult` unless a handler returns a shape that **does not** match schema (fix handler or schema — prefer aligning to DB row).

### 4.2 `providerMaster.routes.ts`

```text
GET    .../qualifications     → 200: list schema; 404
POST   .../qualifications     → 201: row; 400, 404
PUT    .../qualifications/:id → 200: row; 400, 404
DELETE .../qualifications/:id → match current status + body (read deleteQualification return)
```

---

## 5. Implementation phases (order)

| Phase | Work | Exit |
|-------|------|------|
| **A** | Add `facility.schema.ts` + unit test file `__tests__/facility.schema.test.ts` (smoke: schemas compile; optional snapshot of required keys) | `tsc` clean |
| **B** | Wire facility routes (4 routes above) | Re-run `facility-create-hie.integration.test.ts` |
| **C** | Add `providerMaster.schema.ts` + `__tests__/providerMaster.schema.test.ts` | `tsc` clean |
| **D** | Wire qualification routes (4 routes) | Re-run `staff-qualification-hie.integration.test.ts` |
| **E** | Run `npm run build` + backend unit tests; if repo has `openapi-get-sweep` or similar integration — run it | No serialize 500 |
| **F** | Manual: POST facility + POST qualification once on local API | JSON includes HIE fields |

**Before coding:** run `convention-loader` on touched paths.

---

## 6. Testing strategy

| Test | Purpose |
|------|---------|
| Existing `facility-create-hie.integration.test.ts` | 201 body fields + 400 `HIE_VERIFIED_FIELDS_REQUIRED` |
| Existing `staff-qualification-hie.integration.test.ts` | 201 HIE payload + 400 verified without metadata |
| New optional | Inject `GET /facilities/:id` after create — all HIE fields present in strict serialize |
| Repo sweep | `openapi-get-sweep.integration.test.ts` if present — facility/qual routes must not 500 |

**If integration fails after schemas:**

1. Compare actual JSON keys from `res.json()` to schema `properties` (missing key = add to schema; extra key = handler sends computed field — add to schema or trim handler).
2. `getFacility` → ensure `unit_count` on each department is typed `number` (may arrive as string from driver — fix in schema `type: ['number', 'string']` only if unavoidable).

---

## 7. Risks & mitigations (Option 1 specific)

| Risk | Mitigation |
|------|------------|
| Handler sends field not in pgschema | Grep `returning()` / `select()` outputs; align schema |
| `address` / `hie_registry_snapshot` arbitrary keys | Nested object allows `additionalProperties: true` **inside** those properties only; row stays `additionalProperties: false` |
| Error body shape inconsistent (`error` vs `code`) | One `facilityErrorResponseSchema` with optional `code`; integration tests lock HIE codes |
| Future migration adds column | **Rule:** any new `facilities` / `practitioner_qualifications` column → update schema in same PR |
| Large PR | Ship facility (A+B) then qualifications (C+D) as two commits |

---

## 8. Acceptance criteria

- [ ] All routes in §1 declare `schema.response` for listed status codes.
- [ ] Facility row schema includes **all** columns from `facilities.pgschema.ts` (including HIE).
- [ ] Qualification row schema includes **all** columns from `practitioner-qualifications.pgschema.ts`.
- [ ] Row schemas use `additionalProperties: false`.
- [ ] `facility-create-hie` and `staff-qualification-hie` integration tests pass.
- [ ] `npm run build` (backend) passes.
- [ ] No new `function` declarations in new schema files (use `const x = { ... } as const` only — no functions needed).

---

## 9. Effort estimate

| Slice | Time |
|-------|------|
| Facility schema + routes + tests | ~3–4 h |
| Qualification schema + routes + tests | ~3–4 h |
| Sweep fixes / edge cases | ~1–2 h |
| **Total** | **~1 day** focused |

---

## Approval

- [ ] Tech — Option 1 strict full-row acceptable for platform module  
- [ ] **Approved by:** ___  
- [ ] **Date:** ___

**Agent rule:** Implement only after approval filled (or explicit user “implement schema plan”).