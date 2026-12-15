# S15 — Embed Review Panel in `consultationWorkspace/index.tsx`

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | S11, S13, S14 |
| **Goal** | Connect workflow hook, consent modal, recording widget, and review panel into workspace |

## Scope
- Modify `src/pages/consultationWorkspace/index.tsx`:
  - Instantiate `useAmbientScribe({ encounterId, patientId })`.
  - Maintain `acceptedDrafts` state; rehydrate on mount via `getLatestEncounterSession`.
  - Pass `acceptedDrafts` to `buildEffectiveSoap(...)`.
  - Mount `<AmbientConsentModal />`, `<AmbientRecordingWidget />`, and side-by-side `<AmbientDraftPanel />`.

## Safety & Invariants
- Guarded behind `AMBIENT_MODE === 'v2'`. If `AMBIENT_MODE === 'legacy'`, none of the v2 ambient UI renders.

## Acceptance
- [ ] In consultation workspace, recording a session transitions stepper to Ready, shows drafts in side-by-side panel, and accepting a draft reflects in note editor.

## Rollback
- `git checkout src/pages/consultationWorkspace/index.tsx`
