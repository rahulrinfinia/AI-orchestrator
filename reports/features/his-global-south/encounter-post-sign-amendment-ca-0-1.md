# Feature report: Encounter post-sign amendment — CA-0 + CA-1

| Field | Value |
|-------|--------|
| **Plan** | [encounter-post-sign-amendment-slice-CA-0-1.md](../../../specs/features/his-global-south/encounter-post-sign-amendment-slice-CA-0-1.md) |
| **Branch** | `feat/encounter-post-sign-amendment-ca-0-1` |
| **Commit** | `ac5ed7ad` |
| **Scope** | Backend only |

## Delivered

- Migration `047_encounter_post_sign_amendment.sql`
- Post-sign locks on dx/obs/vitals/delete obs; `patchEncounter` status via state machine
- Amendment REST under `/api/clinical/encounters/:encounterId/amendments` and note versions
- `createInitialNoteVersionOnSign` on successful sign (non-fatal)
- `encounter.amended` on orchestration + clinical event bus

## Validation

- `npm run build` — pass
- `encounterAmendmentDiff.test.ts` — pass
- `encounter-amendment.integration.test.ts` — pass

## Not in this PR

- CA-2 consultation UI (amend flow)
- CA-5 RCM handler for `encounter.amended`

## PR

https://github.com/apeiro-care/his-global-south/pull/80
