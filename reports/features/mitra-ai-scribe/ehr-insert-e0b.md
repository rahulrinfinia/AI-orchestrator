# E0b — Session diagnoses + review UI

**Branch:** `feat/ehr-insert-e0` (projects/mitra-ai-scribe)  
**Plan:** `specs/features/mitra-ai-scribe/ehr-insert/ehr-insert-e0.md` (E0b section)

## Delivered

- **Migration `0007_session_diagnoses.sql`** — `scribe_sessions.diagnoses` jsonb default `[]`.
- **Pipeline** — `parseSoapResponse` reads `extractedEntities.diagnoses`; persists on session at pipeline ready.
- **API** — `GET /v1/sessions/:id` includes `diagnoses`; **`PATCH /v1/sessions/:id/diagnoses`** with re-approval (approved → `ready`, clear approve fields + draft statuses).
- **Shared revert** — `session-review-revert.service.ts` used by draft edits and diagnosis PATCH.
- **Extension** — `DraftAssessmentDiagnoses` under Assessment card; debounced PATCH via `useDebouncedDiagnosisSave`.

## Verification

| Check | Result |
|-------|--------|
| Backend build + unit tests | pass |
| Extension typecheck + build | pass |
| Integration B2/B3 | `MITRA_RUN_INTEGRATION=1` — PATCH + post-approve reset tests in `draft-review.integration.test.ts` |

## Not in scope

E0c ICD validation, copy footer diagnosis lines (nice-to-have deferred).
