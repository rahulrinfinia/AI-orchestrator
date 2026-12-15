# S6 — Fastify Route Registration & Backend Guard Tests

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | S5 |
| **Goal** | Mount ambient endpoints into clinical Fastify plugin and verify contract behaviors with automated integration tests |

## Scope
- Mount `await ambientRoutes(fastify);` in `backend/src/modules/clinical/index.ts`.
- Create `backend/src/modules/clinical/ambient/tests/ambient.service.test.ts`:
  - Verify session creation requires consent.
  - Verify other-org access returns 404.
  - Verify upload rejected with 409 when status != `'recording'`.
  - Verify cancel outside recording/uploading returns 409.
  - Verify `PUT /drafts/:id` for `section = 'medications'` returns 400.
  - Verify atomic retry allows only 1 caller.

## Safety & Invariants
- Existing endpoints are untouched; all new routes are scoped under `/api/clinical/ambient/*`.

## Acceptance
- [ ] `npm run test ambient.service.test.ts` passes 100%.

## Rollback
- Remove route registration from `backend/src/modules/clinical/index.ts` and delete test file.
