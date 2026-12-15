# S8 — Frontend API Client & Audio Recorder Hook

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | S3 |
| **Goal** | Create typed REST client and browser MediaRecorder hook |

## Scope
- Create `src/types/ambient.ts` (session, draft, and segment types).
- Create `src/services/ambient.service.ts` (typed client for `/api/clinical/ambient/*`).
- Create `src/hooks/useAudioRecorder.ts` (manages MediaRecorder lifecycle, audio blob chunks, elapsed duration timer).

## Safety & Invariants
- Additive files; unmounted from UI components.

## Acceptance
- [ ] `npm run typecheck` passes cleanly.
- [ ] Unit test for `useAudioRecorder` mocks MediaRecorder and yields audio blob.

## Rollback
- Delete the 3 created files.
