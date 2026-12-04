# Feature plan: Facility HIE prefill, registry fields, and verified status

**Project:** `his-global-south`  
**Scope:** One PR (Kenya jurisdiction — Facility Master add flow)  
**Full PR #133 slice inventory (files, commits, tests):** [pr-133-slice-04-platform-catalog-and-05-hie-registry-inventory.md](./pr-133-slice-04-platform-catalog-and-05-hie-registry-inventory.md)  
**Status:** Implemented (local)

---

## 1. Problem

After **Verify with HIE** on Add Facility:

- DHA returns rich `record` (name, FID/FR, registration number, KEPH level, etc.).
- Autofill today puts **the same national id into both `code` and `nationalFacilityCode`** (`frCode ?? fid` for both).
- **`registrationNumber`** (e.g. `GK-011575`) is never shown or saved — overshadowed by `frCode`.
- **`kephLevel`** is not mapped to `facility_tier`.
- There is **no persisted “verified via HIE”** state after Create.

Users already saved facilities (e.g. Kenyatta + `FID-47-108521-3`) with incomplete registry data.

---

## 2. Solution (summary)

| Track | What |
|-------|------|
| **A** | Fix autofill mapping (no DB change) — national id vs internal `code`. |
| **B** | Persist **registration number**, **HIE verified** metadata, optional **tier** on create/update. |
| **C** | UI: extra form fields + list badge “HIE verified”. |
| **Not in scope** | Full `record` JSON snapshot (optional follow-up column). Claims / `facility_integrations` unchanged. |

**No raw HIE JSON required** for v1 — structured columns only.

---

## 3. User story

As a **Kenya hospital admin**, when I verify a facility against DHA and create it, I want **FID/FR, registration number, and level** saved correctly, **internal code** to stay mine, and the facility marked **HIE verified** so others trust the master data.

---

## 4. Data model (migration)

New nullable columns on `public.facilities` (migration `067_facility_hie_registry_fields.sql` + pgschema mirror):

| Column | Type | Purpose |
|--------|------|---------|
| `registration_number` | `text` | DHA `registrationNumber` (e.g. `GK-011575`) |
| `hie_verified` | `boolean` | `default false`, set true when create/update includes verified payload |
| `hie_verified_at` | `timestamptz` | When verification was applied at save time |
| `hie_verified_identifier` | `text` | Identifier used in verify search |
| `hie_verified_identifier_type` | `text` | `fid` \| `fr-code` \| `registration-number` (match backend HIE enums) |

**Constraints / notes**

- No unique on `registration_number` (global uniqueness not assumed).
- Existing `national_facility_code` remains primary national/DHA id (FID or FR).
- `facility_tier` + `jurisdiction_code` already exist — populate from `kephLevel` when mappable.

**Out of scope (v2):** `hie_registry_snapshot jsonb`.

---

## 5. API contract

### `POST /api/platform/facilities` and `PUT /api/platform/facilities/:id`

Extend body (optional fields):

```ts
registration_number?: string;
facility_tier?: string;           // already supported server-side
jurisdiction_code?: string;         // default Kenya when tier set
hie_verified?: boolean;             // client sets true only after successful verify in session
hie_verified_identifier?: string;
hie_verified_identifier_type?: string;
```

**Server rules**

- If `hie_verified === true`: require `hie_verified_identifier` + `hie_verified_identifier_type`; set `hie_verified_at = now()`.
- If `hie_verified` omitted or false on manual create: leave `hie_verified` false, columns null.
- **`code`**: still required; server continues uppercasing internal code — must not auto-fill from FID in API (FE responsibility).
- **`national_facility_code`**: from form; prefer FID/FR from HIE mapping on FE.
- **Tier**: if `facility_tier` provided, set `jurisdiction_code` via existing `defaultJurisdictionCode()` when missing; validate FK to `jurisdiction_facility_levels` if existing create path already does — otherwise normalize and insert only when level exists (else omit tier, log nothing).

### List/get facility responses

Return new fields + `hieVerified`, `hieVerifiedAt`, etc. (camelCase in FE per existing API style).

Add/update **response schemas** on facility routes (Fastify) for 200/201.

---

## 6. Frontend

### 6.1 Shared mapping helper

New file: `src/pages/facilityMaster/hieFacilityPrefill.ts`

```ts
// const resolveNationalFacilityId = (record) => ...
// Prefer: fid, else frCode if not FID-shaped, else frCode, else mflCode (do NOT use registration as national)
// const mapKephLevelToTier = (kephLevel) => normalize "LEVEL 6A" -> level code used in DB if known
```

**Autofill rules (Track A + B)**

| HIE field | Form / payload |
|-----------|----------------|
| `name` | `name` |
| FID (`fid` or `frCode` matching `^FID-`) | `nationalFacilityCode` only |
| `frCode` (FR-…) | `nationalFacilityCode` |
| `registrationNumber` | `registrationNumber` (new form field) |
| `mflCode` | `nationalFacilityCode` if no FID/FR |
| `kephLevel` | `facilityTier` when mapped |
| `phone`, `email` | existing fields if present |
| — | **`code` unchanged** on verify (user must enter short code before submit) |

### 6.2 `FacilityFormState` + `EMPTY_FACILITY_FORM`

Add:

- `registrationNumber: string`
- `facilityTier: string` (optional in v1 UI — can be hidden if only prefill)
- `hieVerified: boolean` + verify session fields (identifier, identifierType) — set in dialog state, sent on create only.

### 6.3 `AddFacilityDialog.tsx`

- On successful verify: call helper; set `hieVerified: true` + store identifier/type in component state.
- If user edits national/registration after verify, keep verified flag but optional product note: still “verified at save” with last search ids (v1: keep ids from verify click, not re-validate).
- Submit validation: **`code` required** — toast if empty after verify (“Enter a short internal facility code”).
- Show read-only or editable **Registration number** field (Kenya only).
- Optional: small **“HIE verified”** hint in dialog before create.

### 6.4 `facility.service.ts` (FE)

Map new form fields to API body.

### 6.5 Facility list / tree (minimal)

- Badge on facility row when `hieVerified === true` (tooltip with `hieVerifiedAt`).

### 6.6 Facility type mapping

Keep existing `normalizeFacilityType` — map long DHA strings containing “HOSPITAL” → `hospital`, etc. (small extension if needed).

---

## 7. Backend files

| File | Change |
|------|--------|
| `backend/src/db/migrations/067_facility_hie_registry_fields.sql` | New columns |
| `backend/src/modules/platform/pgschema/facilities.pgschema.ts` | Column defs |
| `backend/src/modules/platform/facility/facility.types.ts` | Body + response types |
| `backend/src/modules/platform/facility/facility.service.ts` | create/update/list/get mapping |
| `backend/src/modules/platform/facility/facility.routes.ts` | Response schemas if present; else add `facility.schema.ts` |
| `backend/src/modules/platform/facility/__tests__/` | Create with HIE fields; verified flag sets timestamp |

No change to `hieRegistries.service.ts` (search API unchanged).

---

## 8. Phases

### Phase 1 — Autofill only (can ship first)

- `hieFacilityPrefill.ts` + `applyHieFacilityRecord` fix in `AddFacilityDialog.tsx`
- Require user `code` on submit
- Unit tests for mapping helper (FID in `frCode`, registration separate)

### Phase 2 — Persist + UI (same PR preferred)

- Migration + backend create/list
- Form fields + create payload + badge
- Integration test: POST facility with `registration_number` + `hie_verified`

---

## 9. Testing

| Layer | Cases |
|-------|--------|
| **Unit (FE)** | KNHU sample: FID → national only; GK → registration; code untouched |
| **Unit (BE)** | Create sets verified columns; false by default |
| **Manual** | Verify Kenyatta → enter `KNH` → create → DB has national FID, GK registration, verified true |

**Validation commands (before PR)**

```bash
# frontend
npm run lint && npx tsc -b
# backend
cd backend && npm run build && npm test -- --testPathPattern=facility
```

---

## 10. Acceptance criteria

- [ ] After HIE verify, **internal `code` is not overwritten** by FID/FR.
- [ ] `national_facility_code` holds DHA primary id (FID or FR).
- [ ] `registration_number` persists when present in HIE response (e.g. `GK-011575`).
- [ ] Successful verify + create sets `hie_verified = true`, `hie_verified_at`, identifier + type.
- [ ] Facility list shows **HIE verified** indicator when flag set.
- [ ] Existing facilities without verify unchanged (nullable columns).
- [ ] Route response schemas include new fields (no serialization 500s).

---

## 11. Rollout / data fix (optional)

Existing rows created with FID in `code` — **no auto migration**. Optional one-off admin note: edit facility to move FID to national only and set short code. Document in PR description.

---

## 12. Approval

| Field | Value |
|-------|--------|
| Status | **Implemented** |
| Approver | |
| Date | |

**After approval:** implement via `implement-slice` or direct branch PR on `projects/his-global-south/`.