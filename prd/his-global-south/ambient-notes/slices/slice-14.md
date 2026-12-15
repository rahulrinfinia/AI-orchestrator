# S14 — Wire Ambient Button in `PatientHeader.tsx`

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | S10 |
| **Goal** | Allow doctor to trigger ambient consent modal from patient header when in v2 mode |

## Scope
- Modify `src/components/consultation/PatientHeader.tsx`:
  - Check `AMBIENT_MODE`.
  - When `AMBIENT_MODE === 'v2'`, clicking "Ambient" triggers `onOpenAmbientConsent()` callback instead of toggling legacy bar.
  - When `AMBIENT_MODE === 'legacy'`, existing recorder remains active.

## Safety & Invariants
- Gated behind `AMBIENT_MODE`; legacy mode operates 100% unchanged.

## Acceptance
- [ ] Clicking "Ambient" in `PatientHeader` triggers consent callback in v2 and toggles legacy bar in legacy mode.

## Rollback
- `git checkout src/components/consultation/PatientHeader.tsx`
