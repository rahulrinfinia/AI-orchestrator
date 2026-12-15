# S12 — Snapshot Guard Tests for `buildEffectiveSoap`

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | None |
| **Goal** | Lock in legacy `buildEffectiveSoap` behavior with comprehensive snapshot tests before modifying it |

## Scope
- Create `src/pages/consultationWorkspace/utils/buildEffectiveSoap.guard.test.ts`.
- Test structured symptoms, exam notes, ros, diagnoses, and orders synthesis.
- Test legacy `ambientSoap` injection behavior when `acceptedDrafts` is absent.

## Safety & Invariants
- Additive test file only; zero production code modified.

## Acceptance
- [ ] `npm run test buildEffectiveSoap.guard.test.ts` passes 100%.

## Rollback
- Delete `buildEffectiveSoap.guard.test.ts`.
