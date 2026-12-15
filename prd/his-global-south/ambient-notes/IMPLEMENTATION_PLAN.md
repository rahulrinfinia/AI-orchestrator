# Full Implementation Plan: Ambient AI Clinical Scribe (FlowMD)

## 1. Problem Statement & Scope

FlowMD currently relies on browser-only speech recognition (`window.SpeechRecognition`) with an arbitrary length-based heuristic (`length > 30`) to switch speaker roles, zero audio persistence, context-blind LLM prompting, and silent automatic merging of unreviewed AI notes into patient medical records.

This plan specifies the implementation of a clinical-grade **Ambient AI Scribe Demo Slice**:
1. **Consent:** Explicit doctor-attested verbal patient consent before recording.
2. **Audio Capture:** Hardware microphone recording (`MediaRecorder`) buffered and sent to the server.
3. **Storage & Session:** private local disk (file mode 0o600, NOT encrypted; encryption at rest is roadmap) audio storage with a dedicated `ambient_sessions` table.
4. **Transcription:** Thin wrapper around existing server-side Whisper (`transcribeWhisper`).
5. **Diarization:** Text-based LLM speaker classifier assigning `Doctor` / `Patient` / `Unknown` to Whisper segments.
6. **Clinical Scribe:** Prompting `google/gemma-4-31B-it` with patient context (Age, Sex, Allergies, Vitals, Conditions, Meds) and an enforced `"Not discussed"` anti-hallucination rule.
7. **Human-in-the-Loop (HITL) Review:** Dedicated side-by-side review panel where each SOAP section is explicitly **Accepted**, **Edited**, or **Dismissed**.
8. **Legal Chart Integration:** Only approved text flows to `clinical_notes` upon electronic signature.
9. **Data Safety & Resilience:** Saved audio enables server-side retries if STT or LLM fails, without re-recording.
10. **Zero Regression:** Legacy code (`AmbientRecorder.tsx`, `stt.service.ts`, `handleAmbientNotes`) is preserved untouched and gated behind a feature flag (`AMBIENT_MODE = 'v2'`).

---

## 2. Architecture & Data Flow

```mermaid
flowchart TD
    subgraph Client [Frontend: Consultation Workspace]
        HeaderBtn[PatientHeader: Ambient Button] -->|v2 mode| ConsentModal[AmbientConsentModal\nDoctor Attestation Checkbox]
        ConsentModal -->|Confirmed| AudioRec[useAudioRecorder Hook\nMediaRecorder API]
        AudioRec --> Widget[AmbientRecordingWidget\nTimer + Stop/Cancel]
        Widget -->|Stop| AudioBlob[Final Audio Blob]
        AudioBlob --> PipelineState[useAmbientScribe Hook\nUploading → Transcribing → Labeling → Drafting]
        
        PipelineState --> DraftPanel[AmbientDraftPanel\nSide-by-Side HITL Review]
        PipelineState --> TranscriptDrawer[AmbientTranscriptViewer\nTimestamped Utterances]
        
        DraftPanel -->|Accept / Edit / Dismiss| DraftStore[Accepted Drafts Map]
        DraftStore --> WorkspaceEditor[Consultation Workspace State]
        WorkspaceEditor --> FinalizeModal[FinalizeModal: Electronic Sign-off]
    end

    subgraph Backend [Fastify Backend: Clinical Ambient Module]
        ConsentModal -->|POST /sessions| CreateSession[ambient.controller: createSession]
        CreateSession --> SessionDB[(ambient_sessions Table\nstatus: recording)]
        
        AudioBlob -->|POST /sessions/:id/audio| AudioUpload[ambient.controller: uploadAudio]
        AudioUpload --> LocalDisk[(Local Disk: storage/ambient/<sessionId>.<ext>\nMode 0o600)]
        AudioUpload -->|202 Accepted| AsyncPipeline[Background Pipeline Runner]
        
        AsyncPipeline --> STTWrap[ambient-stt.service\nWhisper Timeout Wrapper]
        STTWrap --> WhisperCall[backend/src/shared/ai/whisper.ts]
        WhisperCall --> STTWrap
        
        STTWrap --> LabelService[ambient-labeling.service\nIndex-based Speaker Classifier]
        LabelService --> ScribeService[ambient-scribe.service\nPatient Context + Anti-Hallucination]
        
        ScribeService --> LLMGateway[shared/ai/gemini.ts: callAI]
        LLMGateway --> Validator[normalizeAndValidateSoapDraft]
        Validator --> DraftsDB[(ambient_drafts Table\nstatus: pending)]
        DraftsDB --> SessionReady[(ambient_sessions Table\nstatus: ready)]
    end

    subgraph ChartCommitment [Legal Health Record Persistence]
        FinalizeModal -->|POST /api/clinical/encounters/:id/notes/sign| SignHandler[encounters.service: signEncounterNote]
        SignHandler --> NotesDB[(clinical_notes Table\nis_signed = true, ambient_session_id = session.id)]
    end
```

---

## 3. Database Schema & Migration

### Migration File: `projects/his-global-south/backend/src/db/migrations/042_ambient_sessions_and_drafts.sql`

```sql
-- Migration 042: Ambient Sessions, Drafts, and Note Provenance (v3)

-- 1. Create ambient_sessions table
CREATE TABLE public.ambient_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    encounter_id UUID NOT NULL REFERENCES public.encounters(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL REFERENCES public.users(id),
    status TEXT NOT NULL DEFAULT 'recording',
    -- 'recording' | 'uploading' | 'transcribing' | 'labeling' | 'drafting' | 'ready' | 'failed' | 'cancelled' | 'superseded'

    -- Consent attestation
    consent_given BOOLEAN NOT NULL DEFAULT FALSE,
    consent_given_at TIMESTAMPTZ,
    consent_version TEXT NOT NULL DEFAULT 'consent.v1',
    consent_by TEXT REFERENCES public.users(id),

    -- Audio file metadata
    audio_file_path TEXT,
    audio_mime_type TEXT DEFAULT 'audio/webm',
    audio_duration_seconds INTEGER,

    -- Transcripts & Clinical Warnings
    raw_transcript TEXT,
    diarized_transcript JSONB DEFAULT '[]'::jsonb,
    -- [{"index": 0, "speaker": "Doctor"|"Patient"|"Unknown", "start": 0.0|null, "end": 2.5|null, "text": "...", "estimated"?: boolean}]
    allergy_warnings JSONB DEFAULT '[]'::jsonb,
    -- [{"allergy": "Penicillin", "severity": "high", "flagged_text": "...", "recommendation": "..."}]

    -- Provenance & telemetry
    model_version TEXT,
    prompt_version TEXT DEFAULT 'soap.v1',
    labeling_prompt_version TEXT DEFAULT 'labeling.v1',
    error_message TEXT,
    failed_stage TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ambient_sessions_encounter ON public.ambient_sessions(encounter_id);
CREATE INDEX idx_ambient_sessions_org ON public.ambient_sessions(organization_id);
CREATE INDEX idx_ambient_sessions_status ON public.ambient_sessions(status);

-- 2. Create ambient_drafts table
CREATE TABLE public.ambient_drafts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES public.ambient_sessions(id) ON DELETE CASCADE,
    encounter_id UUID NOT NULL REFERENCES public.encounters(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    section TEXT NOT NULL, 
    -- 'subjective' | 'objective' | 'assessment' | 'plan' | 'medications'

    ai_text TEXT,
    edited_text TEXT,
    final_text TEXT,

    status TEXT NOT NULL DEFAULT 'pending',
    -- 'pending' | 'accepted' | 'edited' | 'dismissed'

    is_not_discussed BOOLEAN NOT NULL DEFAULT FALSE,
    confidence TEXT DEFAULT 'medium',

    reviewed_by TEXT REFERENCES public.users(id),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_ambient_draft_session_section UNIQUE (session_id, section)
);

CREATE INDEX idx_ambient_drafts_session ON public.ambient_drafts(session_id);
CREATE INDEX idx_ambient_drafts_encounter ON public.ambient_drafts(encounter_id);
CREATE INDEX idx_ambient_drafts_org ON public.ambient_drafts(organization_id);

-- 3. Link clinical_notes to ambient_sessions
ALTER TABLE public.clinical_notes 
ADD COLUMN IF NOT EXISTS ambient_session_id UUID REFERENCES public.ambient_sessions(id) ON DELETE SET NULL;

-- Invariant: clinical_notes.ambient_session_id holds exactly one ID. Demo rule: one encounter, one active reviewed session.
```

---

## 4. Backend Implementation Specifications

### A. Directory Structure
```text
backend/src/modules/clinical/ambient/
├── ambient.config.ts          # Central configuration from env.ts
├── ambient.storage.ts         # Local disk storage driver (0o600, path traversal guard)
├── ambient.routes.ts          # Fastify route registrations with withOrgAuth
├── ambient.controller.ts      # Controller request handlers
├── ambient.service.ts         # Pipeline orchestration, status management, restart recovery
├── ambient-stt.service.ts     # Wrapper around whisper.ts with timeout guard
├── ambient-labeling.service.ts# Indexed LLM speaker labeling
├── ambient-scribe.service.ts  # Patient context enrichment + LLM SOAP generation
├── ambient.schema.ts          # Fastify route validation schemas
├── ambient.types.ts           # DTOs and internal types
└── prompts/
    ├── soap.v1.ts             # Scribe prompt with "Not discussed" guardrail & allergy warnings
    └── labeling.v1.ts         # Speaker classification prompt (Doctor/Patient/Unknown)
```

### B. Route Endpoints & Logic

| Route | Method | Prehandler | Logic & Validations |
| :--- | :--- | :--- | :--- |
| `/api/clinical/ambient/sessions` | `POST` | `withOrgAuth` | Validates `consentGiven: true`. Client sends `{ encounterId, consentGiven }`. Does **not** accept `consentVersion` from client (server assigns `ambientConfig.consentVersion`). Resolves `patientId` from DB.<br>**Second recording rules:**<br>1. If encounter's note is signed (`clinical_notes.is_signed = true`) → `409 Conflict`.<br>2. If latest session is non-terminal (`recording`/`uploading`/`transcribing`/`labeling`/`drafting`) → cancels it.<br>3. If latest session is `ready` and ANY draft is `accepted`/`edited`/`dismissed` → `409 Conflict` ("Reviewed drafts exist for this encounter").<br>4. If latest session is `ready` with all drafts `pending`, or `failed`, or `cancelled` → creates new session and marks previous session `superseded`. |
| `/api/clinical/ambient/sessions/:id/audio` | `POST` | `withOrgAuth` | Validates session belongs to caller's `organizationId` and has `consent_given: true`. Reads multipart stream. After reading stream, rejects if `file.truncated === true` (`413 Payload Too Large`). Normalizes MIME, checks file size (`<= ambientConfig.maxAudioMb * 1024 * 1024`). Writes audio to `storage/ambient/<id>.<ext>` (`0o600`). Sets status `uploading`. Returns `202 Accepted` and launches async background pipeline. |
| `/api/clinical/ambient/sessions/:id` | `GET` | `withOrgAuth` | Returns session status, raw/diarized transcript, `allergy_warnings`, and drafts. **Restart recovery:** If `now() - updated_at > AMBIENT_STUCK_MINUTES * 60 * 1000` (default 10m) and status is mid-pipeline (`uploading`/`transcribing`/`labeling`/`drafting`), marks session `status: 'failed'`, `failed_stage: current_stage`, `error_message: 'Session processing timed out'`. |
| `/api/clinical/ambient/encounters/:id/latest` | `GET` | `withOrgAuth` | Fetches the latest non-superseded, non-cancelled session and its drafts for the encounter (used to rehydrate frontend state on load). |
| `/api/clinical/ambient/drafts/:id` | `PUT` | `withOrgAuth` | Handles `action: "accept" \| "edit" \| "dismiss"`. Rejects with `400 Bad Request` if `section === 'medications'` (medications draft is display-only in demo). Rejects with `400 Bad Request` if `is_not_discussed === true` on accept. Rejects with `409 Conflict` if `clinical_notes.is_signed === true`. Sets `final_text` and `status`. |
| `/api/clinical/ambient/sessions/:id/retry` | `POST` | `withOrgAuth` | Allowed **only** when `status === 'failed'`. Atomic conditional update: `UPDATE ambient_sessions SET status = 'uploading', updated_at = NOW() WHERE id = :id AND status = 'failed'`. If 0 rows updated, returns `409 Conflict` (prevents concurrent retry execution).<br>**Resume points for every failed_stage:**<br>• `uploading`: re-run from `transcribing` if audio file exists on disk; if missing, return `400 Bad Request` asking user to re-record.<br>• `transcribing`: re-run from `transcribing` using saved audio.<br>• `labeling`: re-run `labeling` only using saved Whisper segments.<br>• `drafting`: re-run `drafting` using saved diarized transcript.<br>Preserves previously approved draft sections via upsert. |
| `/api/clinical/ambient/sessions/:id/cancel` | `POST` | `withOrgAuth` | Allowed **ONLY** when status is `recording` or `uploading`. Any other status returns `409 Conflict`. Deletes audio file from disk (`0o600`) and sets status to `cancelled`. |
| `/api/clinical/ambient/config` | `GET` | — | Returns `{ mode: 'v2', maxAudioMb: ambientConfig.maxAudioMb, consentVersion: ambientConfig.consentVersion }` dynamically from config. |

### C. Pipeline Safety & Execution Invariants
1. **Pre-Stage Cancel Check:** The background pipeline checks session status before **EVERY** stage (`transcribing`, `labeling`, `drafting`). If status is `cancelled`, it terminates immediately and silently. It must **never** overwrite `cancelled` with `ready` or `failed`.
2. **Timestamp Refresh:** The pipeline must refresh `updated_at = NOW()` at the start of each stage to ensure the 10-minute stuck-session watchdog operates accurately.
3. **PHI Privacy / Zero Logging:** Never log transcript text, audio buffer bytes, or patient clinical identifiers in console logs or error messages.
4. **Diarization Timestamp Fallback:** If timestamps come from sentence-splitting fallback instead of real Whisper segments, set `start: null`, `end: null`, and add `"estimated": true`.

### D. Fastify Module Registration & Legacy Action Shutdown
* **`backend/src/modules/clinical/index.ts`**:
  ```typescript
  import { ambientRoutes } from './ambient/ambient.routes.js';
  // Inside clinicalPlugin:
  await ambientRoutes(fastify);
  ```
* **`backend/src/modules/clinical/ai/ai.controller.ts`**:
  ```typescript
  case AI_ACTION.AMBIENT_NOTES:
    // LEGACY: used when AMBIENT_MODE=legacy
    if (AMBIENT_MODE === 'v2') {
      return reply.code(403).send({
        error: 'Legacy ambient-notes action is disabled in v2. Use /api/clinical/ambient/*',
      });
    }
    result = await handleAmbientNotes(payload['transcript'] as string);
    break;
  ```

---

## 5. Frontend Implementation Specifications

### A. Directory Structure
```text
src/
├── components/
│   └── ambient/
│       ├── AmbientConsentModal.tsx      # Consent dialogue with attestation checkbox
│       ├── AmbientRecordingWidget.tsx   # Live timer, pulsing indicator, Stop/Cancel buttons
│       ├── AmbientProcessingStatus.tsx  # Pipeline stepper (Uploading → Transcribing → Labeling → Drafting)
│       ├── AmbientDraftPanel.tsx        # Side-by-side HITL review panel
│       ├── AmbientDraftSectionCard.tsx  # Section card (Accept / Edit / Dismiss / Not discussed guardrail; display-only badge for medications with no Accept/Edit)
│       ├── AmbientTranscriptViewer.tsx  # Timestamped transcript drawer (Doctor/Patient/Unknown)
│       └── AmbientErrorRetryBanner.tsx  # Error banner with Retry action
│
├── hooks/
│   ├── useAudioRecorder.ts              # Hardware MediaRecorder hook with timer and blob generation
│   └── useAmbientScribe.ts              # Workflow state machine, polling, and draft action triggers
│
├── services/
│   └── ambient.service.ts               # Typed REST client for /api/clinical/ambient/*
│
└── types/
    └── ambient.ts                       # Frontend types for sessions, drafts, segments
```

### B. Single Source of Truth for Accepted Notes
1. Consultation workspace (`src/pages/consultationWorkspace/index.tsx`) maintains:
   ```typescript
   const [acceptedDrafts, setAcceptedDrafts] = useState<Record<string, string>>({});
   ```
2. On page load, `GET /api/clinical/ambient/encounters/:id/latest` rehydrates `acceptedDrafts` for any section marked `status: 'accepted'` or `'edited'`.
3. **Accepted Text Merge Rule in `buildEffectiveSoap` (v2):**
   * When `isV2 === true`, `ambientSoap` input is **completely ignored (`null`)**.
   * Unaccepted sections (`pending` or `dismissed`) **never** enter `effectiveSoap` and never leak into autosave.
   * If `acceptedDrafts[section]` exists, the accepted/edited AI text is **APPENDED** to the doctor's own typed/structured text for that section, under a clear label:
     `\n\nAI-assisted (reviewed):\n${acceptedText.trim()}`
   * **It never replaces doctor-entered text.**
   * Each section is appended **exactly once** (deduplicated so re-renders or repeated autosaves never create duplicate blocks).
   * If doctor has not typed anything for that section, the section content is `AI-assisted (reviewed):\n${acceptedText.trim()}`.
4. **Medications Draft is Strictly Display-Only (Demo Slice):**
   * The medications draft card is rendered as informational reference only with an "AI Suggested Medications (Reference Only)" badge.
   * **No Accept or Edit buttons** are rendered on the medications card.
   * Medications drafts are **never converted to electronic prescriptions** and **never written to `clinical_notes`**.
   * The API enforces this guardrail: `PUT /api/clinical/ambient/drafts/:id` rejects any update with `400 Bad Request` if `draft.section === 'medications'`.
5. **Allergy Warnings Banner (Read-Only):**
   * `allergy_warnings` from `ambient_sessions` are displayed in `<AmbientDraftPanel />` as a read-only warning alert banner.
   * Invariant: Allergy warnings are **never automatically applied to the note or patient allergies table**; they serve strictly as clinical decision-support awareness.

### C. Deferred Features (Later Roadmap)
- **Waveform Visualization:** Live audio frequency / waveform visualizer (demo slice uses live elapsed timer + pulsing red recording indicator).
- **Audio Playback & Scrubbing:** Audio player with transcript-synchronized waveform scrubber.
- **Medication Order Conversion:** Clinician-approved one-click conversion of AI suggested medications into draft prescription orders.
- **Encryption at Rest:** Filesystem-level or KMS encryption for audio files stored on disk (demo slice stores on private local disk with `0o600` permissions; encryption at rest is roadmap).
- **Streaming Diarization & STT:** Real-time chunked streaming over WebSockets.
- **Persistent Queue:** Background worker queue (BullMQ / Redis).
- **Multi-lingual Diarization:** Support for Hindi/Arabic/regional language models.
- **Hospital-wise Customization:** Multi-tenant prompt and consent configuration.

---

## 6. Detailed Implementation Tasks & Phasing

### Phase 1: Verification Probes & Database Migration
- [ ] **Task 1.1:** Create and run `scripts/test-whisper-probe.ts` against gateway with multi-speaker audio to confirm raw Whisper structure.
- [ ] **Task 1.2:** Create and run `scripts/ambient-prompt-check.ts` verifying Gemma 31B JSON output and `"isNotDiscussed": true` guardrail.
- [ ] **Task 1.3:** Write Drizzle pgschemas (`ambient-sessions.pgschema.ts`, `ambient-drafts.pgschema.ts`) and update `clinical-notes.pgschema.ts`.
- [ ] **Task 1.4:** Create SQL migration `042_ambient_sessions_and_drafts.sql` and run `npm run db:migrate`.

### Phase 2: Backend Audio Ingestion & Pipeline
- [ ] **Task 2.1:** Implement `ambient.config.ts`, `ambient.storage.ts` with directory safety. Add `storage/ambient/` to `.gitignore`.
- [ ] **Task 2.2:** Update `backend/src/config/env.ts` with `AMBIENT_MODE`, `AMBIENT_AUDIO_DIR`, `AMBIENT_MAX_AUDIO_MB`, `AMBIENT_STUCK_MINUTES` (default 10), and `AMBIENT_RETENTION_DAYS` (default 30; retention enforcement remains roadmap).
- [ ] **Task 2.3:** Implement `ambient-stt.service.ts` wrapping `whisper.ts` with timeout guard.
- [ ] **Task 2.4:** Implement `ambient-labeling.service.ts` with indexed speaker labeling.
- [ ] **Task 2.5:** Implement `ambient-scribe.service.ts` with context injection and `normalizeAndValidateSoapDraft`.
- [ ] **Task 2.6:** Implement `ambient.service.ts`, `ambient.controller.ts`, and `ambient.routes.ts`. Register in `clinical/index.ts`.
- [ ] **Task 2.7:** Add legacy gating in `ai.controller.ts`.

### Phase 3: Frontend Audio Recording & Consent UI
- [ ] **Task 3.1:** Implement `useAudioRecorder.ts` using `MediaRecorder` (`audio/webm`, `audio/mp4` fallback).
- [ ] **Task 3.2:** Implement `ambient.service.ts` and `types/ambient.ts`.
- [ ] **Task 3.3:** Implement `useAmbientScribe.ts` state machine and status polling.
- [ ] **Task 3.4:** Build `<AmbientConsentModal />` (mandatory attestation checkbox).
- [ ] **Task 3.5:** Build `<AmbientRecordingWidget />` and `<AmbientProcessingStatus />`.
- [ ] **Task 3.6:** Update `PatientHeader.tsx` to open Consent Modal when `AMBIENT_MODE === 'v2'`.

### Phase 4: HITL Review Panel & Note Integration
- [ ] **Task 4.1:** Build `<AmbientDraftSectionCard />` (Accept / Edit / Dismiss; disabled Accept for `isNotDiscussed`; display-only with no Accept/Edit buttons for `section === 'medications'`).
- [ ] **Task 4.2:** Build `<AmbientDraftPanel />` (side-by-side dock) and `<AmbientTranscriptViewer />`.
- [ ] **Task 4.3:** Build `<AmbientErrorRetryBanner />` with retry trigger.
- [ ] **Task 4.4:** Update `consultationWorkspace/index.tsx` to embed review panel and rehydrate drafts.
- [ ] **Task 4.5:** Update `buildEffectiveSoap.ts` to implement single merge rule (preserve doctor text, append reviewed AI text once).
- [ ] **Task 4.6:** Update `encounters.service.ts: signEncounterNote` to persist `ambient_session_id`.

### Phase 5: Automated Testing & Verification
- [ ] **Task 5.1:** Write unit test `buildEffectiveSoap.ambient.test.ts` verifying merge rules: pending -> not included, dismissed -> not included, accepted -> included once, edited -> edited text included, doctor-entered text strictly preserved.
- [ ] **Task 5.2:** Write backend unit test `ambient.service.test.ts` verifying cancel rules (allowed only in recording/uploading; silent stop in background), second recording rules (409 on reviewed drafts or signed note; superseded status), restart recovery watchdog, and atomic conditional retry.
- [ ] **Task 5.3:** Write unit test `ambient.storage.test.ts` verifying path traversal rejection (`../`), file size rejection, `0o600` permissions, and disk cleanup on cancel.
- [ ] **Task 5.4:** Perform manual end-to-end test: Consent → Record → Stop → Upload → Stepper → Review → Finalize → Sign.

---

## 7. Verification Matrix

| Verification Target | Method | Expected Outcome |
| :--- | :--- | :--- |
| **Whisper Connectivity** | `scripts/test-whisper-probe.ts` | Successfully receives text and verbose segments from gateway. |
| **"Not Discussed" Guardrail** | `scripts/ambient-prompt-check.ts` | Missing exam in transcript results in `objective.isNotDiscussed: true` and `objective.content: null`. |
| **Database Migration** | `npm run db:migrate` | Tables `ambient_sessions` and `ambient_drafts` created with `allergy_warnings`, `labeling_prompt_version`, and `clinical_notes.ambient_session_id`. |
| **Audio Storage Isolation** | `ambient.storage.test.ts` | Rejects path traversal (`../`), enforces `0o600` permissions, and deletes file upon session cancel. |
| **Consent & Cancel Gating** | `ambient.service.test.ts` | Uploading audio without consent returns `403`; cancelling session outside `recording`/`uploading` returns `409`; background pipeline halts silently on cancel. |
| **HITL Note Merge Safety** | `buildEffectiveSoap.ambient.test.ts` | Doctor text preserved; pending/dismissed drafts excluded; accepted/edited text appended under `AI-assisted (reviewed):` exactly once. |
| **Server Retry (STT Failure)** | Manual / API test | Force Whisper failure (invalid key or unreachable host) → session marks `failed` at `failed_stage = 'transcribing'` with audio intact → fix config → click Retry → pipeline resumes and finishes without re-recording. |
| **Server Retry (Drafting Failure)** | Manual / API test | Inject LLM gateway error during drafting → session marks `failed` at `failed_stage = 'drafting'` → click Retry → pipeline resumes drafting using saved transcript. |
| **Medications Draft Safety** | Integration / API test | `PUT /drafts/:id` with `section: 'medications'` returns `400 Bad Request`; UI renders medications card as read-only with no Accept/Edit buttons; never written to `clinical_notes`. |
| **Legal Attestation** | End-to-end verification | Signing encounter commits accepted text and links `ambient_session_id` in PostgreSQL. |
