# Bug fix report: Encounter claim — OPD vs ED pool

| Field | Value |
|-------|--------|
| **Project** | his-global-south |
| **Plan** | `specs/bugs/his-global-south-encounter-claim-opd-ed-pool.md` |
| **Date** | 2026-11-02 |

## Summary

Restricted clinical encounter **provider claim** to **emergency pool** rows only. OPD (and other non-emergency) encounters again return **409** when a second physician opens the same visit. Removed the `created_by === provider` heuristic.

## Changes

- `encounterProviderAssignment.ts` — ED pool rules, role lookup, reuses `ATTENDING_PROVIDER_ROLES` + `ed_doctor`
- `encounters.service.ts` — claim gating, conditional UPDATE lock, `ENCOUNTER_CLAIM_FORBIDDEN` for non-physician claimers
- `clinical.constants.ts` — `ENCOUNTER_CLAIM_FORBIDDEN` error code
- Tests: OPD 409 with `created_by`, ED claim paths, ED second physician 409

## Validation

```text
backend: npm run build — pass
backend: vitest encounters.service + encounterProviderAssignment — 19 pass
```

## Manual smoke

- [ ] OPD: Doctor A start → Doctor B → 409
- [ ] ED: check-in → doctor open → assigned
- [ ] ED: Doctor A claimed → Doctor B → 409
