# S10 — Recording & Consent UI Components

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | S9 |
| **Goal** | Build modal for patient verbal consent and recording widget with timer and pulsing indicator |

## Scope
- Create `src/components/ambient/AmbientConsentModal.tsx`:
  - Mandatory doctor attestation checkbox for patient verbal consent.
  - "Start Recording" button enabled only when checked.
- Create `src/components/ambient/AmbientRecordingWidget.tsx`:
  - Live duration timer (`00:30`).
  - Pulsing red dot recording indicator.
  - Stop Recording & Cancel buttons.

## Safety & Invariants
- Isolated UI components; not yet mounted in consultation pages.

## Acceptance
- [ ] Components render and interact properly in isolation without React/DOM errors.

## Rollback
- Delete the 2 created component files.
