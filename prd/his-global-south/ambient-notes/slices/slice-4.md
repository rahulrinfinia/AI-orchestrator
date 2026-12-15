# S4 — STT Wrapper, LLM Diarization & Scribe Services

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | S2, S3 |
| **Goal** | Implement domain AI services (Whisper timeout guard, segment classifier, context-enriched scribe) |

## Scope
- Create `backend/src/modules/clinical/ambient/ambient-stt.service.ts` (calls `transcribeWhisper` with `Promise.race` timeout guard; maps segments or sentence-splitting fallback with `estimated: true`).
- Create `backend/src/modules/clinical/ambient/ambient-labeling.service.ts` (prompts LLM for speaker labels; falls back to `"Unknown"` gracefully).
- Create `backend/src/modules/clinical/ambient/ambient-scribe.service.ts` (fetches patient context: Age, Sex, Allergies, Vitals, Conditions, Meds; prompts Gemma 31B; validates JSON & `allergyWarnings: string[]`).
- Enforce PHI Zero Logging rule (never log audio buffer bytes or transcript text).

## Safety & Invariants
- Pure functional services; isolated and unmounted from Fastify routes.

## Acceptance
- [ ] `npx tsc --noEmit` passes with 0 errors.
- [ ] Unit test parses sample consultation without errors.

## Rollback
- Delete the created service files.
