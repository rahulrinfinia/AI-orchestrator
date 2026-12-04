# Feature plan: Clinical Staff — Kenya HIE professional verify & full credential storage

**Project:** `his-global-south`  
**Scope:** Kenya jurisdiction — Clinical Staff credentials editor + optional profile hints  
**Companion:** `facility-hie-prefill-and-verification-storage.md` (facility slice — implemented)  
**Full PR #133 slice inventory (files, commits, tests):** [pr-133-slice-04-platform-catalog-and-05-hie-registry-inventory.md](./pr-133-slice-04-platform-catalog-and-05-hie-registry-inventory.md)

---

## 1. Problem

- **Backend:** `GET /api/v1/hie/professionals/search` exists; response mapped to `HieProfessionalRecord`.
- **Frontend:** No `searchHieProfessional`; `ClinicalStaffCredentialsEditor` is manual only.
- **Storage:** `practitioner_qualifications` has one `identifier_value` + `valid_from` / `valid_to` / `issuer_name` but **no** separate reg/license/practice, **no** specialty/status, **no** HIE verified metadata.
- **Claims:** Visit auth needs `practitioner_identification_number`, `practitioner_identification_type`, `practitioner_regulation_body` from **primary** credential — today user must type correctly.

---

## 2. Goals

| # | Goal |
|---|------|
| G1 | Verify against DHA Health Worker Registry from Clinical Staff credentials (Kenya only). |
| G2 | Prefill and **persist** all business-relevant HIE fields (not raw JSON as source of truth). |
| G3 | Support **multiple IDs** (registration, license, practice, national) on one credential row. |
| G4 | **HIE verified** audit (who/when/how searched). |
| G5 | Claims: primary credential carries correct **DHA identification type** + regulator. |
| G6 | Name mismatch: **warning only** — phone/email from HIE not synced to profile (out of scope). |

---

## 3. HIE API (unchanged)

`GET /api/v1/hie/professionals/search`

| Query | Required |
|-------|----------|
| `identification_number` | yes |
| `identification_type` | yes — `registration_number`, `license_number`, `practice_number`, `national_id`, `passport`, `other` |
| `regulator` | optional — `KMPDC`, `NCK`, `PPB`, `COC` (default upstream `KMPDC`) |

**Response shape** (`found` + `record`): see `hieProfessionalSearchResponseSchema` — `fullName`, name parts, `regulator`, `registrationNumber`, `licenseNumber`, `practiceNumber`, `nationalId`, `cadre`, `specialty`, `licenseStatus`, `validFrom`, `validTo`, `phone`, `email`.

---

## 4. Storage design — what gets stored where

### 4.1 After full implementation (Phase 1 + Phase 2)

| HIE `record` field | Persisted where | Phase |
|--------------------|-----------------|-------|
| Search id (primary for claims) | `identifier_value` + `hie_verified_identifier` | 1 |
| DHA `identification_type` used in search | `hie_practitioner_identification_type` (new) | 2 |
| `regulator` | `issuer_name` + `regulator_code` (new, e.g. `NCK`) | 1 / 2 |
| `registrationNumber` | `registration_number` (new) | 2 |
| `licenseNumber` | `license_number` (new) | 2 |
| `practiceNumber` | `practice_number` (new) | 2 |
| `nationalId` | `national_id_number` (new) | 2 |
| `validFrom` / `validTo` | `valid_from`, `valid_to` (existing) | 1 |
| `cadre` | `cadre` (new, optional text) | 2 |
| `specialty` | `specialty` (new) | 2 |
| `licenseStatus` | `license_status` (new) | 2 |
| `credential_type` (app enum) | Inferred from `cadre` → `credential_type` (existing) | 1 |
| `primary_credential` | User checkbox (existing) | 1 |
| `hie_verified` | `hie_verified` boolean (new) | 2 |
| `hie_verified_at` | `hie_verified_at` timestamptz (new) | 2 |
| Search context | `hie_verified_regulator` + `hie_verified_identification_type` (new) | 2 |
| Full upstream payload | `hie_registry_snapshot` jsonb (new, **optional** audit) | 2 (optional) |
| `fullName` / first / last | **Not** auto-written to `profiles` (warning only in UI) | — |
| `fullName` mismatch | UI warning only — no profile sync | — |
| `phone`, `email` | **Not** stored on qualification row; **not** synced to profile | — |

**Claims mapping (primary row):**

- `practitioner_identification_number` ← `identifier_value` (must match search type used for verify).
- `practitioner_identification_type` ← `hie_practitioner_identification_type` or derive from verify session.
- `practitioner_regulation_body` ← `regulator_code` or `issuer_name` (must be `KMPDC` / `NCK` / etc.).

Align with `normalizePractitionerIdentificationType` in `kenyaHie.helper.ts` when resolving visit auth from DB (future: load from primary qualification instead of manual visit input only).

### 4.2 Still not stored (by design)

- Raw HIE response as **only** store (jsonb is audit copy only).
- Automatic profile rename without user confirm.

---

## 5. Data model — migration `068_practitioner_qualifications_hie_fields.sql`

New nullable columns on `public.practitioner_qualifications` (+ pgschema mirror):

| Column | Type | Purpose |
|--------|------|---------|
| `registration_number` | text | DHA registration |
| `license_number` | text | DHA license |
| `practice_number` | text | DHA practice |
| `national_id_number` | text | National ID from registry |
| `regulator_code` | text | `KMPDC`, `NCK`, `PPB`, `COC` |
| `hie_practitioner_identification_type` | text | DHA search type for primary id |
| `cadre` | text | From HIE |
| `specialty` | text | From HIE |
| `license_status` | text | e.g. Active |
| `hie_verified` | boolean | default false |
| `hie_verified_at` | timestamptz | |
| `hie_verified_identifier` | text | Number used in verify |
| `hie_verified_identification_type` | text | Type used in verify |
| `hie_verified_regulator` | text | Regulator used in verify |
| `hie_registry_snapshot` | jsonb | Optional full normalized record at verify time |

**`identifier_value`:** remains **primary id for claims** (the id user verified / intends for billing).

**`identifier_system`:** optional URI or constant for regulator namespace (legacy); prefer `regulator_code`.

---

## 6. API contract

### `POST/PUT /api/platform/staff/:profileId/qualifications`

Extend body (camelCase on FE, snake on wire):

```ts
registrationNumber?, licenseNumber?, practiceNumber?, nationalIdNumber?,
regulatorCode?, hiePractitionerIdentificationType?,
cadre?, specialty?, licenseStatus?,
hieVerified?, hieVerifiedIdentifier?, hieVerifiedIdentificationType?, hieVerifiedRegulator?,
hieRegistrySnapshot?,  // optional; server may strip if too large
// existing: identifierValue, credentialType, issuerName, validFrom, validTo, primaryCredential
```

**Server rules**

- If `hieVerified === true`: require verified identifier + type + regulator; set `hie_verified_at = now()`.
- On create: if HIE fields present but `hieVerified` false, still accept structured ids (manual entry).
- Response schemas on staff qualification routes must include new fields (avoid serialize 500s).

### `GET .../qualifications` / list staff

Return new fields; clinical staff list may show **HIE verified** badge on primary qual.

---

## 7. Frontend

### 7.1 Shared HIE client (Phase 1)

- `hie.constants.ts` — mirror `HIE_PROFESSIONAL_IDENTIFIER_TYPE`, `HIE_HEALTH_REGULATOR`.
- `hie.types.ts` — `HieProfessionalRecord`, search params/response.
- `hie.service.ts` — `searchHieProfessional`.
- `src/pages/clinicalStaff/hieProfessionalPrefill.ts` (+ `__tests__`):
  - Map record → `StaffQualificationInput` + extended Phase 2 fields.
  - Primary `identifierValue` from search type (reg vs license vs practice vs national).
  - `issuerName` / `regulatorCode` from `record.regulator`.
  - Dates from `validFrom` / `validTo`.
  - `credentialType` from `cadre` heuristics (nurse → `nursing_license`, doctor → `medical_license`, etc.).
  - Do **not** overwrite unrelated fields.

### 7.2 `ClinicalStaffCredentialsEditor.tsx` (Kenya — `useJurisdiction`)

- Verify block: regulator + identification type + number → **Verify with HIE**.
- On success: prefill form + set session flags for `hieVerified*` on save.
- Show **HIE verified** hint; show **name mismatch** if `record.fullName` ≠ profile name (fetch profile display name via existing staff context).
- Read-only or editable extra fields (Phase 2 UI): reg / license / practice / national, specialty, license status.
- Existing **Valid from / Valid to** — filled from HIE.
- **Primary for claims** — user must confirm.

### 7.3 `staff.service.ts`

- Extend `StaffQualification`, `StaffQualificationInput`; map on create/update.

### 7.4 Staff list / credentials list UI

- Badge **HIE verified** on qualification row when `hieVerified` (tooltip: verified at).
- Show **license status** / expiry warning if `valid_to` past or `license_status` not Active.

---

## 8. Phases

### Phase 1 — Verify + prefill + existing columns (one PR)

- FE: `searchHieProfessional`, prefill helper, Kenya verify UI.
- Persist: `identifier_value`, `issuer_name`, `valid_from`, `valid_to`, `credential_type`, `primary_credential`.
- Set `identifier_system` temporarily to search `identification_type` until Phase 2 column exists (document in code comment).
- Unit tests: prefill (NCK + KMPDC samples from backend tests).
- No migration.

### Phase 2 — Full storage + API + badges (second PR)

- Migration `068_*`.
- Backend: create/update/list qualification mapping + validation helper (mirror `facilityHieFields.ts`).
- FE: extended form fields + payload; list badges.
- Integration test: `POST .../qualifications` with HIE fields via `app.inject`.
- Optional: persist `hie_registry_snapshot` on verify when user saves (normalized record object, not raw wire).

### Out of scope

- **Profile sync from HIE** (apply phone/email/name to `profiles`) — not planned.
- Changing visit auth to **always** load practitioner from primary qual (separate claims slice).
- Professional verify on `StaffCredentialsPanel` (admin duplicate) unless product asks — reuse same helper.

---

## 9. Prefill mapping table (authoritative)

| User search type | `identifier_value` | Also fill (Phase 2 columns) |
|------------------|-------------------|-----------------------------|
| `registration_number` | `registrationNumber` ?? search number | `license_number`, `practice_number`, `national_id_number` from record |
| `license_number` | `licenseNumber` ?? search number | others from record |
| `practice_number` | `practiceNumber` ?? search number | others from record |
| `national_id` | `nationalId` ?? search number | others from record |

`hie_practitioner_identification_type` = search type used (for claims).

---

## 10. Testing

| Layer | Cases |
|-------|--------|
| FE unit | KMPDC registration sample; NCK nurse sample; dates; cadre → credential type |
| BE unit | `resolvePractitionerHiePersistedFields` (new) — verified required fields |
| Integration | POST qualification with all HIE columns; 400 when `hie_verified` without metadata |
| Manual | Logged-in Kenya org → staff → verify real NCK/KMPDC id → save → DB row check |

**Commands**

```bash
# frontend
npm run lint && npx vitest run src/pages/clinicalStaff src/components/hieVisitAuth
# backend
cd backend && npm run build && npm test -- --run providerMaster facilityHieFields
npm run test:integration -- --run staff-hie  # after integration file added
```

---

## 11. Acceptance criteria

- [x] Kenya staff can verify professional against HIE and see prefilled credential form.
- [x] `valid_from` / `valid_to` from HIE persist on save.
- [x] Reg, license, practice, national id persist on one qualification row when present in HIE response.
- [x] `specialty`, `license_status`, `cadre` persist.
- [x] `hie_verified` + timestamp + search context persist on verify+save.
- [x] Primary credential still enforces single primary per profile (existing service logic).
- [x] Name mismatch shows warning; profile name unchanged (no profile sync).
- [x] Qualification create API returns new fields (integration inject).

---

## 12. Approval

| Field | Value |
|-------|--------|
| Status | **Pending** |
| Approver | |
| Date | |

**After approval:** Phase 1 implement → PR → Phase 2 implement → PR (or single PR if team prefers).