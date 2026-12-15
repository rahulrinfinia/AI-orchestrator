# S9 — Frontend Workflow State Machine Hook

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | S8 |
| **Goal** | Encapsulate ambient session lifecycle, polling, and draft interactions in a reusable hook |

## Scope
- Create `src/hooks/useAmbientScribe.ts`:
  - Manages session lifecycle (`recording` → `uploading` → `transcribing` → `labeling` → `drafting` → `ready`).
  - Implements 2s status polling during processing states.
  - Exposes actions: `startRecording`, `stopRecordingAndUpload`, `cancel`, `retry`, `acceptDraft`, `editDraft`, `dismissDraft`.
  - Exposes state: `session`, `drafts`, `status`, `elapsedSeconds`, `allergyWarnings`, `error`.

## Safety & Invariants
- Custom hook only; unmounted from workspace.

## Acceptance
- [ ] `npm run typecheck` passes cleanly.

## Rollback
- Delete `src/hooks/useAmbientScribe.ts`.
