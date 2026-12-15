# S5 — Pipeline Orchestrator, Controller & Routes

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | S4 |
| **Goal** | Implement route handlers and background async state machine with strict safety invariants |

## Scope
- Create `backend/src/modules/clinical/ambient/ambient.service.ts`:
  - Verify status before every stage; stop silently if cancelled.
  - Refresh `updated_at = NOW()` at start of each stage.
  - Conditional updates (`WHERE status = expected_stage`) for stage writes.
  - Atomic retry (`WHERE status = 'failed'`); sets status to resume stage.
  - Stuck session watchdog (`AMBIENT_STUCK_MINUTES`).
- Create `backend/src/modules/clinical/ambient/ambient.controller.ts`:
  - `POST /sessions`: second recording rules (signed note -> 409, cancel non-terminal, 409 if reviewed drafts, supersede if pending/failed/cancelled).
  - `POST /sessions/:id/audio`: checks `status === 'recording'`, checks `!file.truncated` (reject with 413), verifies `author_id = req.auth.user.id`, returns 202.
  - `POST /sessions/:id/cancel`: allowed ONLY when `recording` or `uploading` (409 otherwise); deletes audio.
  - `PUT /drafts/:id`: rejects with 400 if `section === 'medications'`, rejects with 400 if `is_not_discussed` on accept, rejects with 409 if note signed.
  - `GET /config`: returns `{ mode: ambientConfig.mode, maxAudioMb: ..., consentVersion: ... }`.
- Create `backend/src/modules/clinical/ambient/ambient.routes.ts`.

## Safety & Invariants
- Modules are self-contained in `modules/clinical/ambient/`; not yet mounted in server plugin.

## Acceptance
- [ ] `npx tsc --noEmit` passes cleanly.

## Rollback
- Delete `ambient.service.ts`, `ambient.controller.ts`, `ambient.routes.ts`.
