# S1 — Database Migration & Drizzle Schemas

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | None |
| **Goal** | Create database tables for sessions and drafts and link clinical notes |

## Scope
- Create `backend/src/modules/clinical/pgschema/ambient-sessions.pgschema.ts` (with `allergy_warnings` as `string[]`, `labeling_prompt_version`, `superseded` status).
- Create `backend/src/modules/clinical/pgschema/ambient-drafts.pgschema.ts` (with unique constraint on `(session_id, section)`).
- Modify `backend/src/modules/clinical/pgschema/clinical-notes.pgschema.ts` to add nullable `ambient_session_id`.
- Create migration file `backend/src/db/migrations/042_ambient_sessions_and_drafts.sql`.
- Execute migration via `npm run db:migrate`.

## Safety & Invariants
- Additive only: adds two new tables and one nullable foreign key column. Existing queries and rows are 100% unaffected.

## Acceptance
- [ ] `npm run db:migrate` completes with code 0.
- [ ] Database contains `ambient_sessions`, `ambient_drafts`, and `clinical_notes.ambient_session_id`.

## Rollback
- Run SQL cleanup: `DROP TABLE public.ambient_drafts CASCADE; DROP TABLE public.ambient_sessions CASCADE; ALTER TABLE public.clinical_notes DROP COLUMN IF EXISTS ambient_session_id;` and remove migration file.
