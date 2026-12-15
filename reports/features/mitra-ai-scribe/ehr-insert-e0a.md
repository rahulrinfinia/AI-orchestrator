# E0a — Patient context + mock EHR read

**Branch:** `feat/ehr-insert-e0` (projects/mitra-ai-scribe)  
**Plan:** `specs/features/mitra-ai-scribe/ehr-insert/ehr-insert-e0.md` (approved 2026-09-28)

## Delivered

- **`shared/patient-match/`** — normalize + `matchPatient` + Vitest suite; backend depends on `@mitra/patient-match` (file package).
- **Migration `0006_session_patient_context.sql`** + Drizzle `patientContext` jsonb.
- **Sessions API** — optional `patientContext` on `POST /v1/sessions`; field on GET; `patient_context_created` audit (session id only, no PHI).
- **Mock EHR** — `mock-ehr/patient-context.html`; docs in `extension/docs/mock-ehr.md`.
- **Extension** — Read patient (optional host permission + `scripting`), bundled `mock-patient-v1` adapter, confirm/manual UI, manifest `scripting` + `optional_host_permissions`, `validate:manifest` CI check (A6).

## Verification

| Check | Result |
|-------|--------|
| `shared/patient-match` tests | pass |
| `backend` build + unit tests | pass |
| `extension` typecheck + build + validate:manifest | pass |
| Integration `patientContext` test | requires `MITRA_RUN_INTEGRATION=1` + DB |

## Manual (A1, A4, A5)

1. `npx serve mock-ehr -l 5180` → open patient page in a tab.
2. Load extension from `extension/dist/chromium`; sign in; **Read patient from EHR tab** → confirm → start recording.
3. Deny optional permission → manual entry path still allows record.

## Not in scope

E0b diagnoses, E0c ICD, E1 insert messaging.
