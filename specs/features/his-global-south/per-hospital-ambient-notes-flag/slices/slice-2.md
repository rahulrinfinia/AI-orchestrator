# AN-2: Platform admin — enable/disable per hospital

## Purpose

Platform admin can turn ambient on/off **without SQL**; value persists on create and edit.

## User story

As **platform admin**, I check **“Ambient notes enabled”** on hospital create/edit so only selected hospitals get ambient (pairs with AN-1 DB column).

## Scope

### Backend

1. **`org.service.ts`** — create hospital + patch organization: read/write `ambient_notes_enabled`
2. **`org.schema.ts`** — extend only handlers touched:
   - POST create organization (body + response)
   - GET/PATCH `/api/platform/organizations/:id` (response + patch body)
   - Skip list/health badges unless trivial copy-paste of `ipd_enabled` line
3. **`org.types.ts`** / **`org.mapping.ts`** if used for wire mapping
4. **`org.hospitals.test.ts`** — create with `false`, patch to `true`, GET reflects change

### Frontend

1. **`src/platform/constants/hospitals.ts`** — mirror default constant
2. **`src/platform/types/hospitals.ts`** — `ambientNotesEnabled` on form/wire types
3. **`src/platform/api/hospitals.mapping.ts`** + **`.test.ts`**
4. **`HospitalFormFields.tsx`** — checkbox **“Ambient notes enabled”** (near OPD/IPD flags)

### Out of scope

- List row badges / health panel (follow-up)
- Org self-service settings
- Clinical UI (AN-3)

## Acceptance criteria

- [ ] Create hospital with checkbox unchecked → DB `ambient_notes_enabled = false`
- [ ] Edit hospital → toggle persists
- [ ] GET organization detail returns flag (snake_case); admin form loads correctly
- [ ] Response schemas updated for changed routes (no serialization 500)
- [ ] Mapping unit tests pass

## Validation

```bash
cd projects/his-global-south/backend
npm run test -- org.hospitals.test.ts

cd ..
npx vitest run src/platform/api/hospitals.mapping.test.ts
npm run lint && npx tsc -b
```

Manual: platform admin → edit hospital → uncheck → save → DB or `/me` after doctor refresh shows off.

## Dependencies

- **AN-1** (column + getMe field exist)

## Modules / files (primary)

`platform/org/*`, `src/platform/**`, `HospitalFormFields.tsx`
