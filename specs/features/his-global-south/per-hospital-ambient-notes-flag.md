# Per-hospital Ambient Notes feature flag

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Feature** | `per-hospital-ambient-notes-flag` |
| **Related** | `prd/his-global-south/ambient-notes/` (v2 scribe slices are separate) |
| **Scope** | One vertical PR — DB + platform admin + `/me` + clinical UI + **API enforcement (403)** |
| **Status** | Draft — awaiting approval |
| **Target repo** | `projects/his-global-south` |
| **Suggested branch** | `feat/per-hospital-ambient-notes-flag` |
| **Slices (MVP)** | [`per-hospital-ambient-notes-flag/slices/README.md`](./per-hospital-ambient-notes-flag/slices/README.md) — **AN-1 → AN-2 → AN-3** (~4–6h total) |

### User story

As **platform admin**, I enable or disable **Ambient clinical scribe** per hospital so doctors only see the mic and can only call ambient AI when the org is allowed — including blocking direct `POST /api/ai/clinical` bypass.

---

## 1. Problem

Doctors see the **Ambient** mic in the consultation header (`PatientHeader`) for every hospital. There is no way for **platform admin** to enable ambient only for selected hospitals. Deployment env vars (`VITE_*`, `AMBIENT_MODE`) are the wrong control plane for multi-tenant staging/production.

## 2. Goal

**Platform admin** toggles **Ambient clinical scribe** per hospital (organization). When off:

- No Ambient control in the encounter workspace UI.
- Legacy `POST …/clinical/ai` action `ambient-notes` returns **403** with a stable error code.
- Future ambient v2 routes (`/ambient/sessions`, etc.) use the same guard.

When on: behavior unchanged from today (legacy recorder + `ambient-notes` AI).

## 3. Non-goals

- Choosing **legacy vs v2** implementation (`AMBIENT_MODE`) — stays env/deployment or ambient-notes slices; this flag only answers **enabled vs disabled** per org.
- Org **self-service** toggle (hospital org admin) — same as OPD/IPD module flags: **platform admin** hospital create/edit only.
- Hiding unrelated AI (copilot, plan suggestions, etc.).

---

## 4. Design decision

### 4.1 Storage

Add a dedicated column on `public.organizations`:

| Column | Type | Default (new rows) | Notes |
|--------|------|-------------------|--------|
| `ambient_notes_enabled` | `boolean NOT NULL` | `false` | Independent of `opd_enabled` / `ipd_enabled`; no change to `organizations_module_flags_check`. |

**Migration backfill:** `UPDATE organizations SET ambient_notes_enabled = true WHERE …` for all **existing** rows at migration time so current demos keep Ambient until platform admin turns it off. New hospitals created after ship default **off** unless admin checks the box.

Constants (mirror OPD/IPD pattern):

- Backend: `ORG_FEATURE_FLAG.AMBIENT_NOTES_ENABLED_DEFAULT` in `backend/src/modules/platform/org/org.constants.ts`
- Frontend: same name in `src/platform/constants/hospitals.ts`

### 4.2 API surface

Snake_case in JSON bodies/responses; frontend receives camelCase via existing `keysToCamel` on GET.

| Endpoint | Change |
|----------|--------|
| `GET /api/platform/me` | Include `ambient_notes_enabled` → profile `ambientNotesEnabled` |
| `GET/PATCH /api/platform/organizations/:id` | Read/write flag (platform admin) |
| `POST /api/platform/organizations` (create hospital) | Accept optional `ambient_notes_enabled` / form `ambientNotesEnabled` |
| List/detail/health hospital responses | Expose flag where `opd_enabled` / `ipd_enabled` already appear |

Extend Fastify `*ResponseSchema` in `org.schema.ts` for every handler that returns the new field (PR review lesson: success + error schemas).

Suggested error for clinical AI when disabled:

```json
{
  "error": {
    "code": "AMBIENT_NOTES_DISABLED",
    "message": "Ambient notes are not enabled for this hospital."
  }
}
```

HTTP **403**.

### 4.3 Backend enforcement

1. **`getMe`** — join already loads `organizations`; add `ambient_notes_enabled` to select (same as `ipd_enabled`).
2. **Shared guard** — e.g. `assertAmbientNotesEnabled(organizationId: string)` in `backend/src/modules/platform/org/` or `backend/src/modules/clinical/`:
   - Load org row (or reuse request-scoped org cache if present).
   - If `!ambient_notes_enabled`, throw / return 403 `AMBIENT_NOTES_DISABLED`.
3. **`aiClinicalHandler`** — before `handleAmbientNotes` for `AI_ACTION.AMBIENT_NOTES`, call guard with `req.auth.organizationId`.
4. **Future ambient module** — same guard on all ambient session/upload/draft routes (ambient-notes epic); document in code comment at guard definition.

No change to note autosave fields when flag is off (UI never records); existing `ambient_transcript` on signed notes remains readable.

### 4.4 Frontend

| Area | Behavior |
|------|----------|
| **Platform admin** | `HospitalFormFields.tsx` — new **Features** (or **Clinical AI**) section: checkbox **“Ambient notes enabled”** bound to `form.ambientNotesEnabled`. Wire create/edit mapping in `hospitals.mapping.ts` + types in `platform/types/hospitals.ts`. Optional: show on `HospitalHealthPanel` / list row badge (nice-to-have, same PR if small). |
| **Clinical users** | Small helper `src/clinical/ambientNotesFeature.ts`: `export const isAmbientNotesEnabled = (profile: Record<string, unknown> \| null): boolean => profile ? Boolean(profile.ambientNotesEnabled) : false` — **default false while profile loading** (stricter than IPD nav; avoids flash of mic). |
| **`PatientHeader.tsx`** | Render Ambient mic block only when `ambientEnabled` prop true. |
| **`consultationWorkspace/index.tsx`** | Pass flag from `useAuth().profile`; do not call `useAmbientRecorder` when disabled (conditional hook: extract `useAmbientRecorderWhenEnabled` wrapper component or mount recorder logic in child component that only renders when enabled — satisfy rules-of-hooks). |
| **Tests** | Update `ConsultationWorkspaceTracer.test.tsx` / header tests with profile mock `ambientNotesEnabled: true`; add case `false` → no mic. |

After platform admin toggles flag, logged-in users need **`reloadProfile()`** or refresh to see UI change — acceptable; optional follow-up: SSE/org settings reload (out of scope).

---

## 5. Reference pattern (IPD module flag)

```text
organizations.opd_enabled / ipd_enabled
  → GET /api/platform/me (snake_case)
  → keysToCamel → profile.ipdEnabled
  → AppSidebar hides IPD nav
```

Ambient follows the same **data path**, but gates **consultation Ambient UI + clinical AI action**, not sidebar modules.

---

## 6. Files to touch (checklist)

### Backend

- [ ] `backend/src/db/migrations/NNN_organizations_ambient_notes_enabled.sql`
- [ ] `backend/src/modules/platform/pgschema/organizations.pgschema.ts`
- [ ] `backend/src/modules/platform/org/org.constants.ts`
- [ ] `backend/src/modules/platform/org/org.types.ts`
- [ ] `backend/src/modules/platform/org/org.schema.ts` (create/patch/me/list/detail/health)
- [ ] `backend/src/modules/platform/org/org.service.ts` (`getMe`, create, patch, list, health)
- [ ] `backend/src/modules/platform/org/org.mapping.ts` (if wire ↔ API mapping centralized)
- [ ] `backend/src/modules/clinical/ai/ai.controller.ts` (403 guard)
- [ ] New: `ambientNotesFeature.guard.ts` (or equivalent name under clinical/platform)
- [ ] `backend/src/__tests__/integration/db-mock-impl.ts` — default org mock row includes `ambient_notes_enabled`
- [ ] `backend/src/modules/platform/org/__tests__/org.hospitals.test.ts`
- [ ] `backend/src/__tests__/integration/api.integration.test.ts` — ambient-notes 403 when flag false

### Frontend

- [ ] `src/platform/constants/hospitals.ts`
- [ ] `src/platform/types/hospitals.ts`
- [ ] `src/platform/api/hospitals.mapping.ts` (+ `.test.ts`)
- [ ] `src/components/platform/HospitalFormFields.tsx`
- [ ] `src/clinical/ambientNotesFeature.ts` (or `src/modules/clinical/ambientNotesFeature.ts` if clinical module preferred)
- [ ] `src/components/consultation/PatientHeader.tsx`
- [ ] `src/pages/consultationWorkspace/index.tsx` (+ optional small child for hook isolation)
- [ ] Consultation / header tests

---

## 7. Implementation plan (ordered)

Single PR, ship **backend + frontend atomically** (avoid UI-only or API-only deploy).

### Phase A — Database & constants (~1–2h)

1. **Migration** `backend/src/db/migrations/046_organizations_ambient_notes_enabled.sql`
   - `ALTER TABLE public.organizations ADD COLUMN ambient_notes_enabled boolean NOT NULL DEFAULT false;`
   - Backfill: `UPDATE public.organizations SET ambient_notes_enabled = true;` (all existing rows stay on until admin disables)
   - Down: `ALTER TABLE public.organizations DROP COLUMN IF EXISTS ambient_notes_enabled;`
2. **Drizzle** — `organizations.pgschema.ts`: add `ambientNotesEnabled: boolean('ambient_notes_enabled').notNull().default(false)` (match naming convention in file).
3. **Constants**
   - Backend `org.constants.ts`: e.g. `ORG_FEATURE_FLAG.AMBIENT_NOTES_ENABLED_DEFAULT = false` (create row default; migration backfill handles legacy).
   - Frontend mirror `src/platform/constants/hospitals.ts`.
4. **Integration mocks** — `db-mock-impl.ts` default org row: include `ambient_notes_enabled: true` (or `false` if tests assume off; align with test cases).

### Phase B — Platform org API & schemas (~2–3h)

Mirror **`opd_enabled` / `ipd_enabled`** everywhere that pattern appears:

| Step | File | Action |
|------|------|--------|
| B1 | `org.types.ts` | Wire + API types for create/patch/me/list/detail/health |
| B2 | `org.schema.ts` | Add `ambient_notes_enabled` to **every** response schema that returns org flags; patch/create body optional boolean |
| B3 | `org.service.ts` | SELECT/INSERT/UPDATE/map `ambient_notes_enabled`; `getMe` → camelCase `ambientNotesEnabled` |
| B4 | `org.mapping.ts` | If centralized hospital wire mapping exists, extend it |
| B5 | `org.hospitals.test.ts` | Create with flag false/true; patch toggle; GET me reflects org |

**Rule:** Any handler returning `ipd_enabled` must also return `ambient_notes_enabled` or integration/OpenAPI sweep will 500.

### Phase C — API guard (security — non-negotiable) (~1–2h)

**Goal:** Flag off → **403** even if client calls endpoint directly.

1. **Error catalog** (prefer shared pattern, e.g. `clinical.constants.ts` or `shared/http-errors`):

   - Code: `AMBIENT_NOTES_DISABLED`
   - Message (Title Case): `Ambient notes are not enabled for this hospital.`
   - HTTP **403**

2. **Guard** — new file e.g. `backend/src/modules/clinical/ambientNotesFeature.guard.ts`:

   - `assertAmbientNotesEnabled = async (organizationId: string): Promise<void>`
   - Load org (minimal select: `ambient_notes_enabled`); if false, throw structured 403 with code above.
   - Document in file header: **all** ambient entry points must call this (legacy AI action + future `/api/clinical/ambient/*`).

3. **`ai.controller.ts`** — in `AI_ACTION.AMBIENT_NOTES` branch **before** `handleAmbientNotes`:

   - `await assertAmbientNotesEnabled(req.auth.organizationId)` (or equivalent from auth context).

4. **Response schema** — if clinical AI errors use a shared error schema, ensure 403 shape is listed on `POST /api/ai/clinical` route schema (HIS review lesson).

5. **Integration test** — `api.integration.test.ts`:

   - Org mock `ambient_notes_enabled: false`
   - POST `/api/ai/clinical` `{ action: 'ambient-notes', transcript: 'x' }` → **403**, body contains `AMBIENT_NOTES_DISABLED`
   - Same with `true` → not 403 (may 200 or other AI errors; assert guard passed)

**Out of scope for this PR:** STT/transcribe-only endpoints unless they are ambient-v2-specific; legacy `ambient-notes` action is the must-fix path today.

### Phase D — Platform admin UI (~1–2h)

1. `src/platform/types/hospitals.ts` — `ambientNotesEnabled?: boolean` on form/wire types.
2. `src/platform/api/hospitals.mapping.ts` — map camelCase ↔ snake_case; extend mapping unit test.
3. `HospitalFormFields.tsx` — checkbox **“Ambient notes enabled”** near OPD/IPD module flags.
4. Optional: badge on hospital list/health panel (skip if timeboxed).

### Phase E — Clinical session UI (~2h)

1. **`src/clinical/ambientNotesFeature.ts`** (arrow fn):

   ```ts
   export const isAmbientNotesEnabled = (profile: Record<string, unknown> | null | undefined): boolean =>
     Boolean(profile?.ambientNotesEnabled);
   ```

   - **While profile loading:** treat as **false** (no mic flash).

2. **`PatientHeader.tsx`** — add prop `ambientNotesEnabled?: boolean`; render Ambient button block only when true (hide entire control + label).

3. **`consultationWorkspace/index.tsx`** — rules-of-hooks safe pattern:

   - Extract e.g. `AmbientRecorderHost.tsx` that **only mounts** when `isAmbientNotesEnabled(profile)` and owns `useAmbientRecorder` + passes handlers up via props/callbacks.
   - Parent keeps `ambientTranscript` state / autosave logic unchanged when enabled.
   - When disabled: do not mount host; pass `ambientNotesEnabled={false}` to header; skip ambient-specific autosave triggers if any are recorder-only.

4. **`useAuth` profile type** — extend if typed profile object exists (optional but preferred).

### Phase F — Validation & PR (~1h)

Run full checklist (section 9). **pre-review** skill before opening PR.

### Dependency graph

```text
A (migration) → B (org API) → C (guard uses org column)
B → D (admin UI needs API)
B → E (/me → profile.ambientNotesEnabled)
C + E → F (tests)
```

### Phase summary (single PR)

| Phase | Work |
|-------|------|
| **A** | Migration `046`, pgschema, constants, DB mocks |
| **B** | Org service/schemas/tests — flag on all org surfaces |
| **C** | `assertAmbientNotesEnabled` + `ai.controller` + integration 403 |
| **D** | Platform admin checkbox + mapping |
| **E** | Profile helper + `PatientHeader` + `AmbientRecorderHost` |
| **F** | Lint, tsc, unit + integration, manual QA |

### Estimated effort

**~1 day** focused (one engineer), assuming familiar with OPD/IPD flag pattern.

---

## 8. Acceptance criteria

- [ ] Platform admin can enable/disable **Ambient notes** on hospital create and edit; value persists in DB.
- [ ] `GET /api/platform/me` returns `ambientNotesEnabled` consistent with org row.
- [ ] With flag **off**, consultation workspace shows **no** Ambient mic; with flag **on**, unchanged legacy behavior.
- [ ] With flag **off**, `ambient-notes` AI action returns **403** + `AMBIENT_NOTES_DISABLED`.
- [ ] Existing organizations after migration retain Ambient **on** (backfill `true`); newly created orgs default **off** until checkbox checked.
- [ ] OpenAPI/response schema tests pass (no missing serialization fields).

---

## 9. Test plan

```bash
cd projects/his-global-south/backend
npm run test -- org.hospitals.test.ts
npm run test:integration -- api.integration.test.ts   # ambient 403 case

cd ..
npx vitest run src/platform/api/hospitals.mapping.test.ts
npx vitest run src/pages/__tests__/ConsultationWorkspaceTracer.test.tsx
npm run lint && npx tsc -b
cd backend && npm run build
```

Manual:

1. Platform admin → edit hospital → disable Ambient → save.
2. Doctor refresh → open encounter → no Ambient button.
3. DevTools: POST clinical AI `ambient-notes` → 403.
4. Re-enable → mic returns; record flow works.

---

## 10. Rollback

- Revert PR; down migration: `ALTER TABLE organizations DROP COLUMN ambient_notes_enabled;`
- UI falls back to always-on only if frontend revert without backend — avoid; ship atomically.

---

## 11. Follow-ups (separate work)

- Wire flag into ambient-notes **v2** routes (slices S7+).
- Org-admin read-only display of flag on org settings (no edit).
- Audit log when platform admin toggles feature flags.

---

## Approval

| Role | Name | Date | OK |
|------|------|------|-----|
| Product / requester | | | ☐ |
| Engineering | | | ☐ |

**Do not run `implement-slice` until the table above is checked.**
