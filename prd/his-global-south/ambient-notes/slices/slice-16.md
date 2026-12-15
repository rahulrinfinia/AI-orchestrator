# S16 — Legal Note Linkage in `encounters.service.ts`

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | S1 |
| **Goal** | Link ambient_session_id into clinical_notes table upon electronic signature |

## Scope
- Modify `backend/src/modules/clinical/encounters/encounters.service.ts`:
  - In `signEncounterNote`, accept optional `ambientSessionId?: string`.
  - When present, persist to `clinical_notes.ambient_session_id`.
- Modify `src/components/consultation/FinalizeModal.tsx`:
  - Pass `activeAmbientSessionId` in sign note payload when available.

## Safety & Invariants
- `ambientSessionId` is strictly optional; existing signature flows without ambient sessions work unchanged. Column is `ON DELETE SET NULL`.

## Acceptance
- [ ] Signing a note after reviewing an ambient session populates `clinical_notes.ambient_session_id` in PostgreSQL.

## Rollback
- `git checkout backend/src/modules/clinical/encounters/encounters.service.ts src/components/consultation/FinalizeModal.tsx`
