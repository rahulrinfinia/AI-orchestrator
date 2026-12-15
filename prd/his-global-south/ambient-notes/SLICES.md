# Ambient AI Scribe: Incremental Slices (FlowMD)

This document breaks the Ambient AI Clinical Scribe build into 18 small, safe, and independently testable slices following the 10 core slicing rules:
1. **App never breaks:** Builds and existing tests pass after every slice; `AMBIENT_MODE=legacy` remains fully intact.
2. **Additive first:** New tables, files, routes, and components are created before any existing file is modified.
3. **Backward-compatible changes only:** Additive SQL migrations, optional parameters, and defaults.
4. **Contract before consumer:** Schemas, types, and API contracts precede backend/frontend implementations.
5. **Dark until ready:** Gated behind `AMBIENT_MODE` (default stays `'legacy'` until the final slice).
6. **One concern per slice:** 1-2 hours max, at most 3-5 files per slice.
7. **Independently testable:** Concrete "Done when" check for every slice.
8. **Independently revertible:** Specific rollback steps for every slice.
9. **No dead wiring:** Clean composition without orphan hooks.
10. **Shared files get guard tests first:** Snapshot tests added before modifying shared utilities.

---

## 1. Slice Overview Table

| ID | Title | New Files | Modified Existing Files | Depends On | Tag | Risk |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **S0** | Live Verification Probes | `scripts/test-whisper-probe.ts`<br>`scripts/ambient-prompt-check.ts` | — | None | `DEMO` | Low |
| **S1** | Database Migration & Drizzle Schemas | `.../pgschema/ambient-sessions.pgschema.ts`<br>`.../pgschema/ambient-drafts.pgschema.ts`<br>`.../migrations/042_ambient_sessions_and_drafts.sql` | `.../pgschema/clinical-notes.pgschema.ts` | None | `DEMO` | Low |
| **S2** | Storage Driver & Audio Directory Safety | `.../ambient/ambient.config.ts`<br>`.../ambient/ambient.storage.ts`<br>`.../ambient/tests/ambient.storage.test.ts` | `backend/src/config/env.ts`<br>`.gitignore` | S1 | `DEMO` | Low |
| **S3** | Contract Definitions, Schemas & Prompts | `.../ambient/ambient.types.ts`<br>`.../ambient/ambient.schema.ts`<br>`.../ambient/prompts/soap.v1.ts`<br>`.../ambient/prompts/labeling.v1.ts` | — | S1 | `DEMO` | Low |
| **S4** | STT Wrapper, LLM Diarization & Scribe Services | `.../ambient/ambient-stt.service.ts`<br>`.../ambient/ambient-labeling.service.ts`<br>`.../ambient/ambient-scribe.service.ts` | — | S2, S3 | `DEMO` | Low |
| **S5** | Pipeline Orchestrator, Controller & Routes | `.../ambient/ambient.service.ts`<br>`.../ambient/ambient.controller.ts`<br>`.../ambient/ambient.routes.ts` | — | S4 | `DEMO` | Med |
| **S6** | Fastify Route Registration & Backend Guard Tests | `.../ambient/tests/ambient.service.test.ts` | `backend/src/modules/clinical/index.ts` | S5 | `DEMO` | Med |
| **S7** | Legacy AI Controller Gating | — | `backend/src/modules/clinical/ai/ai.controller.ts` | S6 | `DEMO` | Low |
| **S8** | Frontend API Client & Audio Recorder Hook | `src/types/ambient.ts`<br>`src/services/ambient.service.ts`<br>`src/hooks/useAudioRecorder.ts` | — | S3 | `DEMO` | Low |
| **S9** | Frontend Workflow State Machine Hook | `src/hooks/useAmbientScribe.ts` | — | S8 | `DEMO` | Low |
| **S10** | Recording & Consent UI Components | `src/components/ambient/AmbientConsentModal.tsx`<br>`src/components/ambient/AmbientRecordingWidget.tsx` | — | S9 | `DEMO` | Low |
| **S11** | Review Panel UI (with Drawer, Warnings & Retries) | `src/components/ambient/AmbientDraftPanel.tsx` | — | S9 | `DEMO` | Low |
| **S12** | Snapshot Guard Tests for `buildEffectiveSoap` | `.../consultationWorkspace/utils/buildEffectiveSoap.guard.test.ts` | — | None | `DEMO` | Low |
| **S13** | Single Append Merge Rule in `buildEffectiveSoap` | `.../consultationWorkspace/utils/buildEffectiveSoap.ambient.test.ts` | `.../consultationWorkspace/utils/buildEffectiveSoap.ts` | S12 | `DEMO` | Med |
| **S14** | Wire Ambient Button in `PatientHeader.tsx` | — | `src/components/consultation/PatientHeader.tsx` | S10 | `DEMO` | Med |
| **S15** | Embed Review Panel in `consultationWorkspace/index.tsx` | — | `src/pages/consultationWorkspace/index.tsx` | S11, S13, S14 | `DEMO` | Med |
| **S16** | Legal Note Linkage in `encounters.service.ts` | — | `.../clinical/encounters/encounters.service.ts` | S1 | `DEMO` | Med |
| **S17** | End-to-End Verification & Default Flag Flip | `scripts/e2e-ambient-smoke.ts` | `backend/src/config/env.ts` | S15, S16 | `DEMO` | Low |

---

## 2. Detailed Slice Cards

### Slice 0: Live Verification Probes
- **Goal:** Probe live Whisper and Gemma 31B APIs to verify timestamp shapes and `"isNotDiscussed": true` behavior before writing pipeline code.
- **What to do:**
  1. Create `scripts/test-whisper-probe.ts` calling `transcribeWhisper` with a sample audio file to inspect raw output.
  2. Create `scripts/ambient-prompt-check.ts` calling `callAI` with a consultation missing an exam to verify anti-hallucination JSON output.
- **Safe because:** Standalone test scripts outside the application tree; touches zero production code.
- **Done when:** `npx tsx scripts/test-whisper-probe.ts` and `npx tsx scripts/ambient-prompt-check.ts` both return valid JSON responses without errors.
- **Rollback:** Delete the two script files (`git rm scripts/test-whisper-probe.ts scripts/ambient-prompt-check.ts`).

---

### Slice 1: Database Migration & Drizzle Schemas
- **Goal:** Create database tables for sessions and drafts and link clinical notes.
- **What to do:**
  1. Create `backend/src/modules/clinical/pgschema/ambient-sessions.pgschema.ts` (with `allergy_warnings` as `string[]`, `labeling_prompt_version`, `superseded` status).
  2. Create `backend/src/modules/clinical/pgschema/ambient-drafts.pgschema.ts` (with unique constraint on `(session_id, section)`).
  3. Add nullable `ambient_session_id UUID REFERENCES ambient_sessions(id) ON DELETE SET NULL` to `clinical-notes.pgschema.ts`.
  4. Write migration `042_ambient_sessions_and_drafts.sql` and run `npm run db:migrate`.
- **Safe because:** Purely additive migration. Only adds new tables and one nullable foreign key column to an existing table. No existing rows or queries affected.
- **Done when:** `npm run db:migrate` succeeds and PostgreSQL query `SELECT column_name FROM information_schema.columns WHERE table_name = 'clinical_notes' AND column_name = 'ambient_session_id'` returns 1 row.
- **Rollback:** Run `DROP TABLE public.ambient_drafts CASCADE; DROP TABLE public.ambient_sessions CASCADE; ALTER TABLE public.clinical_notes DROP COLUMN IF EXISTS ambient_session_id;` and delete migration file.

---

### Slice 2: Storage Driver & Audio Directory Safety
- **Goal:** Safe local disk audio persistence driver with strict permission isolation.
- **What to do:**
  1. Add `AMBIENT_MODE`, `AMBIENT_AUDIO_DIR`, `AMBIENT_MAX_AUDIO_MB` (default 20), `AMBIENT_STUCK_MINUTES` (default 10), and `AMBIENT_RETENTION_DAYS` (default 30) to `backend/src/config/env.ts`.
  2. Add `storage/ambient/` to `.gitignore`.
  3. Implement `ambient.config.ts` reading validated values from `env.ts`.
  4. Implement `ambient.storage.ts` with `saveAudioFile`, `deleteAudioFile`, `getAudioFilePath` (enforcing path normalization to block `../` traversal, and setting file mode `0o600`).
  5. Add unit tests in `ambient.storage.test.ts`.
- **Safe because:** Standalone storage utility with unit tests. Unused by any active routes yet.
- **Done when:** `npm run test ambient.storage.test.ts` passes (verifies path traversal rejection and `0o600` permissions).
- **Rollback:** `git checkout backend/src/config/env.ts .gitignore` and delete `ambient/ambient.config.ts`, `ambient/ambient.storage.ts`, `ambient/tests/ambient.storage.test.ts`.

---

### Slice 3: Contract Definitions, Schemas & Prompts
- **Goal:** Define backend TypeScript types, Fastify route validation schemas, and LLM prompt templates.
- **What to do:**
  1. Create `ambient.types.ts` defining `AmbientSessionStatus` (including `'superseded'`), `DiarizedSegment` (with `estimated?: boolean`), and DTOs.
  2. Create `ambient.schema.ts` defining JSON validation schemas (`POST /sessions` only accepts `{ encounterId, consentGiven }`).
  3. Create `prompts/soap.v1.ts` (enforcing `"isNotDiscussed": true`, `"content": null`, and `allergyWarnings: string[]`).
  4. Create `prompts/labeling.v1.ts` (classifying segments into `Doctor` / `Patient` / `Unknown`).
- **Safe because:** Type declarations and pure string prompts only. Zero executable runtime hooks into existing routes.
- **Done when:** `npx tsc --noEmit` runs with zero errors across the backend workspace.
- **Rollback:** Delete the 4 created files in `backend/src/modules/clinical/ambient/`.

---

### Slice 4: STT Wrapper, LLM Diarization & Scribe Services
- **Goal:** Implement domain AI services (Whisper timeout guard, segment classifier, context-enriched scribe).
- **What to do:**
  1. Implement `ambient-stt.service.ts`: calls `transcribeWhisper` with `Promise.race` timeout guard (`config.stt.timeoutMs`); normalizes `startTime`/`endTime` or falls back to sentence splitting with `start: null`, `end: null`, `estimated: true`.
  2. Implement `ambient-labeling.service.ts`: prompts LLM for index-based speaker classifications; falls back to `"Unknown"` on failure without crashing pipeline.
  3. Implement `ambient-scribe.service.ts`: pulls patient context (Age, Sex, Allergies, Vitals, Conditions, Meds), prompts Gemma 31B, validates JSON, and validates `allergyWarnings: string[]`.
  4. Enforce **PHI Zero Logging Rule**: ensure no audio buffer bytes or transcript text are output to console/logs.
- **Safe because:** Pure functional services not yet bound to HTTP controllers or routes.
- **Done when:** `npx tsc --noEmit` passes and standalone unit test for `ambient-scribe.service.ts` normalizes sample JSON accurately.
- **Rollback:** Delete `ambient-stt.service.ts`, `ambient-labeling.service.ts`, and `ambient-scribe.service.ts`.

---

### Slice 5: Pipeline Orchestrator, Controller & Routes
- **Goal:** Implement route handlers and background async state machine with strict safety invariants.
- **What to do:**
  1. Implement `ambient.service.ts`:
     - Stage transition pre-check: before `transcribing`, `labeling`, and `drafting`, verify session status is not `cancelled`; exit silently if cancelled.
     - Timestamp refresh: update `updated_at = NOW()` at start of each stage.
     - Final stage writes: use atomic conditional update (`WHERE status = expected_stage`) so stale jobs or retries never race.
     - Retry logic: atomic update `WHERE status = 'failed'`; set status to resume stage (`transcribing`, `labeling`, `drafting`), not always `uploading`.
     - Watchdog: sessions stuck > `AMBIENT_STUCK_MINUTES` marked `failed`.
  2. Implement `ambient.controller.ts`:
     - `POST /sessions`: enforces second recording rules (409 on signed note, cancel non-terminal, 409 if reviewed drafts exist, supersede if pending/failed/cancelled); server sets `consent_version` from config.
     - `POST /sessions/:id/audio`: validates caller owns session (`session.author_id = req.auth.user.id`), checks `status === 'recording'`, checks `!file.truncated` (reject with 413), returns `202 Accepted` and triggers async pipeline.
     - `POST /sessions/:id/cancel`: allowed ONLY when status is `recording` or `uploading` (returns 409 otherwise); deletes audio file from disk.
     - `PUT /drafts/:id`: checks caller author ID, rejects with 400 if `section === 'medications'`, rejects with 400 if `is_not_discussed === true` on accept, rejects with 409 if note signed.
     - `GET /config`: returns `{ mode: ambientConfig.mode, maxAudioMb: ..., consentVersion: ... }`.
  3. Implement `ambient.routes.ts`: registers Fastify endpoints with `withOrgAuth`.
- **Safe because:** Files are isolated in `modules/clinical/ambient/` and not yet imported in `modules/clinical/index.ts`.
- **Done when:** `npx tsc --noEmit` passes with zero type errors.
- **Rollback:** Delete `ambient.service.ts`, `ambient.controller.ts`, and `ambient.routes.ts`.

---

### Slice 6: Fastify Route Registration & Backend Guard Tests
- **Goal:** Mount ambient endpoints into the clinical Fastify plugin and verify contract behaviors with automated integration tests.
- **What to do:**
  1. Mount `await ambientRoutes(fastify);` in `backend/src/modules/clinical/index.ts`.
  2. Write integration tests in `backend/src/modules/clinical/ambient/tests/ambient.service.test.ts`:
     - Create session without consent -> 400.
     - Access other org's session -> 404.
     - Upload audio when session status != `'recording'` -> 409.
     - Cancel outside `recording`/`uploading` -> 409.
     - `PUT /drafts/:id` for `section = 'medications'` -> 400.
     - Atomic retry -> only 1 caller succeeds, second gets 409.
- **Safe because:** Existing clinical endpoints are untouched; all new endpoints live under distinct prefix `/api/clinical/ambient/*`.
- **Done when:** `npm run test ambient.service.test.ts` passes 100% of test cases.
- **Rollback:** Remove `ambientRoutes(fastify)` line from `backend/src/modules/clinical/index.ts` and delete test file.

---

### Slice 7: Legacy AI Controller Gating
- **Goal:** Safeguard legacy `ambient-notes` action by gating it behind `AMBIENT_MODE`.
- **What to do:**
  1. In `backend/src/modules/clinical/ai/ai.controller.ts`, add check under `case AI_ACTION.AMBIENT_NOTES:`:
     ```typescript
     if (env.AMBIENT_MODE === 'v2') {
       return reply.code(403).send({
         error: 'Legacy ambient-notes action is disabled in v2. Use /api/clinical/ambient/*',
       });
     }
     ```
- **Safe because:** Currently `AMBIENT_MODE` defaults to `legacy` in `env.ts`, so this block is a complete no-op until explicitly flipped in Slice 17.
- **Done when:** Running tests with `AMBIENT_MODE=legacy` keeps legacy AI tests passing; running with `AMBIENT_MODE=v2` returns 403 on legacy endpoint.
- **Rollback:** Revert git change on `backend/src/modules/clinical/ai/ai.controller.ts`.

---

### Slice 8: Frontend API Client & Audio Recorder Hook
- **Goal:** Create typed REST client and browser `MediaRecorder` hook.
- **What to do:**
  1. Create `src/types/ambient.ts` with frontend session, draft, and segment types.
  2. Create `src/services/ambient.service.ts` with typed methods (`createSession`, `uploadAudio`, `getSession`, `getLatestEncounterSession`, `updateDraftAction`, `retrySession`, `cancelSession`, `getConfig`).
  3. Create `src/hooks/useAudioRecorder.ts` managing `MediaRecorder` state, elapsed duration timer, audio blob assembly, and permission error handling.
- **Safe because:** Additive frontend files not imported by any UI page or component.
- **Done when:** `npm run typecheck` passes and Vitest test for `useAudioRecorder` mocks `MediaRecorder` and returns expected audio blob.
- **Rollback:** Delete `src/types/ambient.ts`, `src/services/ambient.service.ts`, and `src/hooks/useAudioRecorder.ts`.

---

### Slice 9: Frontend Workflow State Machine Hook
- **Goal:** Encapsulate ambient session lifecycle, polling, and draft interactions in a reusable hook.
- **What to do:**
  1. Create `src/hooks/useAmbientScribe.ts` exposing:
     - `session`, `drafts`, `status`, `elapsedSeconds`, `allergyWarnings`, `error`.
     - `startRecording(encounterId)`, `stopRecordingAndUpload()`, `cancel()`, `retry()`.
     - `acceptDraft(section)`, `editDraft(section, text)`, `dismissDraft(section)`.
     - Exponential backoff / 2s polling interval during processing states (`uploading` → `ready`).
- **Safe because:** Pure custom hook, completely unmounted from workspace.
- **Done when:** `npm run typecheck` passes cleanly.
- **Rollback:** Delete `src/hooks/useAmbientScribe.ts`.

---

### Slice 10: Recording & Consent UI Components
- **Goal:** Build modal for patient verbal consent and recording widget with timer and pulsing indicator.
- **What to do:**
  1. Create `src/components/ambient/AmbientConsentModal.tsx`:
     - Checkbox: `"I have obtained informed verbal consent from the patient to record this consultation."`
     - Disabled "Start Recording" button until checkbox checked.
  2. Create `src/components/ambient/AmbientRecordingWidget.tsx`:
     - Live elapsed time display (`00:30`).
     - Pulsing red dot recording indicator.
     - "Stop Recording" button and "Cancel" button.
- **Safe because:** Isolated React components not yet embedded into `consultationWorkspace` or `PatientHeader`.
- **Done when:** Components render and interact properly in story/isolation test without DOM errors.
- **Rollback:** Delete the two component files under `src/components/ambient/`.

---

### Slice 11: Review Panel UI (with Drawer, Warnings & Retries)
- **Goal:** Side-by-side HITL review panel for SOAP drafts.
- **What to do:**
  1. Create `src/components/ambient/AmbientDraftPanel.tsx`:
     - Renders section cards for Subjective, Objective, Assessment, Plan with `Accept`, `Edit`, and `Dismiss` actions.
     - Disables `Accept` if section has `isNotDiscussed: true`.
     - Renders Medications as read-only card with `"AI Suggested Medications (Reference Only)"` badge (no Accept/Edit buttons).
     - Renders `allergyWarnings` in amber warning banner at top of panel.
     - Embeds simple collapsible transcript box displaying timestamped speaker utterances (`Doctor`, `Patient`, `Unknown`).
     - Renders error banner with `Retry` button if session is `failed`.
- **Safe because:** Component is not yet imported by `consultationWorkspace/index.tsx`.
- **Done when:** `npm run typecheck` passes and component renders mocked session drafts properly.
- **Rollback:** Delete `src/components/ambient/AmbientDraftPanel.tsx`.

---

### Slice 12: Snapshot Guard Tests for `buildEffectiveSoap`
- **Goal:** Lock in legacy `buildEffectiveSoap` behavior with comprehensive snapshot tests before modifying it.
- **What to do:**
  1. Create `src/pages/consultationWorkspace/utils/buildEffectiveSoap.guard.test.ts`.
  2. Test structured symptoms, exam notes, ros, diagnoses, and orders synthesis.
  3. Test legacy `ambientSoap` injection behavior when `isV2` is false/undefined.
- **Safe because:** Only adds a test file. Touches zero production code.
- **Done when:** `npm run test buildEffectiveSoap.guard.test.ts` passes with 100% green assertions.
- **Rollback:** Delete `buildEffectiveSoap.guard.test.ts`.

---

### Slice 13: Single Append Merge Rule in `buildEffectiveSoap`
- **Goal:** Implement and unit-test the strict note merge rule.
- **What to do:**
  1. Update `buildEffectiveSoap.ts`:
     - Add optional parameter: `acceptedDrafts?: Record<string, string> | null`.
     - When `acceptedDrafts` is provided, **completely ignore `ambientSoap`**.
     - Only include sections that exist in `acceptedDrafts`.
     - If doctor text already contains `AI-assisted (reviewed):`, do not duplicate on refresh/re-render.
     - Append accepted text to doctor's typed text:
       `\n\nAI-assisted (reviewed):\n${acceptedText.trim()}`
  2. Create `src/pages/consultationWorkspace/utils/buildEffectiveSoap.ambient.test.ts`:
     - Verifies pending/dismissed drafts are excluded.
     - Verifies accepted drafts are appended under label once.
     - Verifies edited text is appended.
     - Verifies existing doctor text is preserved.
     - Verifies deduplication if note already has the block.
- **Safe because:** Existing callers do not pass `acceptedDrafts`, so existing behavior continues untouched (verified by Slice 12 guard tests).
- **Done when:** Both `buildEffectiveSoap.guard.test.ts` AND `buildEffectiveSoap.ambient.test.ts` pass cleanly.
- **Rollback:** Revert git change on `buildEffectiveSoap.ts` and delete `buildEffectiveSoap.ambient.test.ts`.

---

### Slice 14: Wire Ambient Button in `PatientHeader.tsx`
- **Goal:** Allow doctor to trigger ambient consent modal from patient header when in v2 mode.
- **What to do:**
  1. In `src/components/consultation/PatientHeader.tsx`:
     - Check `AMBIENT_MODE`.
     - If `AMBIENT_MODE === 'v2'`, clicking "Ambient" triggers `onOpenAmbientConsent()` callback instead of legacy recorder.
     - If `AMBIENT_MODE === 'legacy'`, existing `AmbientRecorder` flow remains active.
- **Safe because:** Gated behind `AMBIENT_MODE`; legacy mode operates 100% unchanged.
- **Done when:** Clicking "Ambient" in `PatientHeader` triggers callback in v2 and toggles legacy bar in legacy mode.
- **Rollback:** `git checkout src/components/consultation/PatientHeader.tsx`.

---

### Slice 15: Embed Review Panel in `consultationWorkspace/index.tsx`
- **Goal:** Connect workflow hook, consent modal, recording widget, and review panel into workspace.
- **What to do:**
  1. In `src/pages/consultationWorkspace/index.tsx`:
     - Instantiate `useAmbientScribe({ encounterId, patientId })`.
     - Maintain `acceptedDrafts` state; rehydrate on mount via `getLatestEncounterSession`.
     - Pass `acceptedDrafts` to `buildEffectiveSoap(...)`.
     - Mount `<AmbientConsentModal />`, `<AmbientRecordingWidget />`, and side-by-side `<AmbientDraftPanel />`.
- **Safe because:** Guarded behind `AMBIENT_MODE === 'v2'`. If `AMBIENT_MODE === 'legacy'`, none of the v2 ambient UI renders.
- **Done when:** In consultation workspace, recording a session transitions stepper to Ready, shows drafts in side-by-side panel, and accepting a draft reflects in the note editor preview.
- **Rollback:** `git checkout src/pages/consultationWorkspace/index.tsx`.

---

### Slice 16: Legal Note Linkage in `encounters.service.ts`
- **Goal:** Link `ambient_session_id` into `clinical_notes` table upon electronic signature.
- **What to do:**
  1. In `backend/src/modules/clinical/encounters/encounters.service.ts`:
     - In `signEncounterNote`, accept optional `ambientSessionId?: string`.
     - When present, persist to `clinical_notes.ambient_session_id`.
  2. In `FinalizeModal.tsx`, include `activeAmbientSessionId` in the sign note payload.
- **Safe because:** `ambientSessionId` is optional; existing signature flows without ambient sessions work unchanged.
- **Done when:** Signing a note after reviewing an ambient session populates `clinical_notes.ambient_session_id` in PostgreSQL.
- **Rollback:** `git checkout backend/src/modules/clinical/encounters/encounters.service.ts src/components/consultation/FinalizeModal.tsx`.

---

### Slice 17: End-to-End Verification & Default Flag Flip
- **Goal:** Run end-to-end smoke verification and flip default `AMBIENT_MODE` to `'v2'`.
- **What to do:**
  1. Create `scripts/e2e-ambient-smoke.ts` verifying:
     - Session creation with consent -> upload audio -> Whisper STT -> LLM labeling -> drafting -> accept draft -> sign note.
  2. In `backend/src/config/env.ts`, change default:
     ```typescript
     AMBIENT_MODE: z.enum(['legacy', 'v2']).default('v2')
     ```
- **Safe because:** All backend and frontend components, guardrails, and tests are already in place and verified.
- **Done when:** `npx tsx scripts/e2e-ambient-smoke.ts` exits with code 0 and full UI walk-through completes smoothly.
- **Rollback:** Set `AMBIENT_MODE.default('legacy')` in `backend/src/config/env.ts`.

---

## 3. Milestones (Demo-able Gates)

```mermaid
flowchart LR
    M1[Milestone 1:\nBackend Core\nS0 - S7] --> M2[Milestone 2:\nAudio Capture\nS8 - S10]
    M2 --> M3[Milestone 3:\nHITL Review\nS11 - S15]
    M3 --> M4[Milestone 4:\nLegal Sign & Go-Live\nS16 - S17]
```

- **Milestone 1: Backend Pipeline Works via cURL (Slices S0 – S7)**
  - *Demo capability:* Can create session, upload test audio file via curl, see Fastify run Whisper + Diarization + Scribe, inspect generated SOAP drafts in database, test retry on forced failure.
- **Milestone 2: Hardware Recording & Upload Works in Browser (Slices S8 – S10)**
  - *Demo capability:* Doctor clicks "Ambient", checks verbal consent, records live microphone with elapsed timer and pulsing dot, clicks "Stop", and observes audio file uploaded to server with 202 Accepted.
- **Milestone 3: Full Human-in-the-Loop Review Panel Operates (Slices S11 – S15)**
  - *Demo capability:* Side-by-side review panel loads generated drafts; doctor clicks "Accept" on Subjective, "Edit" on Plan, sees unreviewed text strictly excluded, sees amber allergy alert banner, views collapsible transcript, and sees accepted text appended under `AI-assisted (reviewed):` in note editor.
- **Milestone 4: Legal Sign & Go-Live (Slices S16 – S17)**
  - *Demo capability:* Doctor signs and attests note in `FinalizeModal`; database locks note and links `ambient_session_id`; flag flipped to `v2` default.

---

## 4. One-Day Demo Execution Order

If time is limited during build day, follow this exact sequence:

1. **Must-Do Critical Path (Non-negotiable for Demo):**
   - **S1** (Database migration) $\rightarrow$ **S2** (Storage) $\rightarrow$ **S3** (Types/Prompts) $\rightarrow$ **S4** (STT & Scribe services) $\rightarrow$ **S5** (Orchestrator & Controller) $\rightarrow$ **S6** (Route mounting) $\rightarrow$ **S8** (API client & Audio recorder) $\rightarrow$ **S10** (Consent & Recording widget) $\rightarrow$ **S11** (Draft review panel) $\rightarrow$ **S13** (Append merge rule) $\rightarrow$ **S14** (PatientHeader trigger) $\rightarrow$ **S15** (Workspace embed) $\rightarrow$ **S16** (Note linkage).

2. **Can Skip / Mock if Time Runs Out (Without Breaking Demo):**
   - **S0 (Probes):** Can skip if gateway connectivity is already known healthy.
   - **S4Di (LLM Diarization):** Can fall back to Whisper raw text or sentence-splitting fallback (`estimated: true`) without breaking SOAP draft generation.
   - **S7 (Legacy AI controller gating):** Gating legacy endpoint can be omitted for demo since v2 frontend only hits `/api/clinical/ambient/*`.
   - **S12 (Snapshot guard test):** Can be deferred if careful with `buildEffectiveSoap.ts`.
   - **S17 (Automated E2E script):** Can perform manual demo flow in browser instead of automated script.

---

## 5. Top 3 Riskiest Slices & Protections

### 1. Slice 13: `buildEffectiveSoap.ts` (Note Synthesis Engine)
- **Risk:** `buildEffectiveSoap` synthesizes notes for every single consultation across the hospital. A logic bug could wipe doctor-typed narratives or cause repeated text duplication on autosaves.
- **Protection:**
  - **Slice 12 Guard Tests:** Existing snapshot test suite runs first and must stay 100% green.
  - **Strict Deduplication:** Appends text under `AI-assisted (reviewed):` only if that exact label/text is not already present in the doctor's narrative.
  - **Backward-Compatible Signature:** `acceptedDrafts` parameter is optional; omitting it guarantees 100% legacy behavior.

### 2. Slice 15: `consultationWorkspace/index.tsx` (Core Monolith Page)
- **Risk:** 1,400+ line primary consultation workspace with multiple autosaves, stage toolbars, orders, and diagnostic state machines.
- **Protection:**
  - **Scoped State Isolation:** `useAmbientScribe` manages all ambient state internally; workspace only reads `acceptedDrafts` map and renders the side dock.
  - **Feature Flag Containment:** Entire v2 ambient render tree is wrapped in `if (AMBIENT_MODE === 'v2')`.

### 3. Slice 16: `encounters.service.ts` (Legal Clinical Note Signing)
- **Risk:** Handles the legal electronic signing of medical encounters and closes billing/clinical locks.
- **Protection:**
  - **Optional Nullable Field:** `ambientSessionId` is strictly optional in `signEncounterNote`. If absent or null, signature commits identically to legacy behavior.
  - **Foreign Key Safety:** Database column is `ON DELETE SET NULL`, preventing any accidental cascade deletion of signed clinical notes.
