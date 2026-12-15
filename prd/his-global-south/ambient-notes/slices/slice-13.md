# S13 — Single Append Merge Rule in `buildEffectiveSoap`

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | S12 |
| **Goal** | Implement and unit-test the strict note merge rule |

## Scope
- Modify `src/pages/consultationWorkspace/utils/buildEffectiveSoap.ts`:
  - Add optional parameter: `acceptedDrafts?: Record<string, string> | null`.
  - When `acceptedDrafts` is passed: ignore `ambientSoap` completely; only include sections in `acceptedDrafts`.
  - If doctor text already contains `AI-assisted (reviewed):`, do not duplicate on refresh/re-render.
  - Append accepted text to doctor's typed text:
    `\n\nAI-assisted (reviewed):\n${acceptedText.trim()}`
- Create `src/pages/consultationWorkspace/utils/buildEffectiveSoap.ambient.test.ts`.

## Safety & Invariants
- `acceptedDrafts` is optional; existing callers omitting it get 100% legacy behavior (verified by Slice 12 tests).

## Acceptance
- [ ] Both `buildEffectiveSoap.guard.test.ts` AND `buildEffectiveSoap.ambient.test.ts` pass cleanly.

## Rollback
- `git checkout src/pages/consultationWorkspace/utils/buildEffectiveSoap.ts` and delete `buildEffectiveSoap.ambient.test.ts`.
