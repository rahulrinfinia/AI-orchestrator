# AN-1: Database, session flag, and API enforcement (tracer)

## Purpose

**Tracer bullet:** org-level `ambient_notes_enabled` exists, doctors see it on `/me`, and **`ambient-notes` AI action is blocked server-side** when off (no endpoint bypass).

## User story

As platform engineering, ambient must be **denied at the API** when disabled for the hospital, even if someone calls `POST /api/ai/clinical` directly.

## Scope

### Backend

1. **Migration** `046_organizations_ambient_notes_enabled.sql`
   - Column `ambient_notes_enabled boolean NOT NULL DEFAULT false`
   - Backfill: `UPDATE organizations SET ambient_notes_enabled = true` (existing demos unchanged)
2. **`organizations.pgschema.ts`** — column + default
3. **`org.constants.ts`** — `ORG_FEATURE_FLAG.AMBIENT_NOTES_ENABLED_DEFAULT` (false for new rows)
4. **`org.service.ts` — `getMe` only** — select/map `ambient_notes_enabled` → `ambientNotesEnabled`
5. **`org.schema.ts`** — extend **`GET /me` response schema** only (minimal for this slice)
6. **`ambientNotesFeature.guard.ts`** — `assertAmbientNotesEnabled(organizationId)`
   - 403, code `AMBIENT_NOTES_DISABLED`, human-readable message (Title Case)
7. **`ai.controller.ts`** — call guard before `handleAmbientNotes` when `action === ambient-notes`
8. **`db-mock-impl.ts`** — default org row includes `ambient_notes_enabled: true`
9. **Tests**
   - Integration: flag false → POST `/api/ai/clinical` `{ action: 'ambient-notes', transcript: 'x' }` → **403** + code
   - Optional unit test on guard with mocked org row

### Frontend

- None (optional: type-only extend profile if TS breaks on `/me` — skip if unused)

### Out of scope

- Hospital create/patch/list schemas (AN-2)
- Platform admin UI
- Consultation mic hide (AN-3)
- Ambient v2 routes

## Acceptance criteria

- [ ] Migration applies; existing orgs backfilled `true`
- [ ] `GET /api/platform/me` includes `ambientNotesEnabled` matching DB
- [ ] With org flag **false**, `ambient-notes` returns **403** `AMBIENT_NOTES_DISABLED`
- [ ] With org flag **true**, guard does not block (existing AI behavior)
- [ ] Default integration mock org row complete (no sweep 500)
- [ ] `npm run build` + targeted integration test pass (backend)

## Validation

```bash
cd projects/his-global-south/backend
npm run db:migrate   # if local
npm run test:integration -- api.integration.test.ts
npm run build
```

## Dependencies

- None

## Modules / files (primary)

`backend/src/db/migrations/`, `platform/org/*`, `clinical/ai/ai.controller.ts`, `clinical/ambientNotesFeature.guard.ts`, `__tests__/integration/`
