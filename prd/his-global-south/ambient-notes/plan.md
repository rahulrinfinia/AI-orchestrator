# Final Implementation Plan — Ambient AI Clinical Scribe (v3)

An end-to-end, production-ready **Ambient AI Clinical Scribe** system for FlowMD (`his-global-south`). The system captures real microphone audio, manages doctor-attested patient consent, executes asynchronous server-side transcription and text-based speaker labeling, enriches prompt context with patient safety data, produces structured SOAP drafts with a strict anti-hallucination guardrail, and introduces a side-by-side Human-in-the-Loop (HITL) review workspace where unaccepted AI text is never committed to the medical record.

---

## 1. Core Architecture & Layer Separation

```mermaid
flowchart TD
    subgraph Client [Frontend: Consultation Workspace]
        Consent[AmbientConsentModal.tsx\nPatient Verbal Consent] -->|Confirmed| Mic[useAudioRecorder Hook\nMediaRecorder API]
        Mic --> Widget[AmbientRecordingWidget.tsx\nTimer + Waveform + Mic Controls]
        Widget -->|Stop| AudioBlob[Local Audio Blob]
        AudioBlob --> PipelineState[useAmbientScribe Hook\nUploading → Transcribing → Labeling → Drafting]
        
        PipelineState --> DraftPanel[AmbientDraftPanel.tsx\nSide-by-Side HITL Review]
        PipelineState --> TranscriptDrawer[AmbientTranscriptViewer.tsx\nTimestamped Utterances]
        
        DraftPanel -->|Accept / Edit / Dismiss| AcceptedState[Explicit Accepted State]
        AcceptedState --> WorkspaceDoc[ConsultationWorkspace Note Editor]
        WorkspaceDoc --> FinalizeModal[Finalize & Electronic Sign-off]
    end

    subgraph BackendGateway [Fastify Backend: Platform Voice Core]
        AudioBlob -->|POST /api/clinical/ambient/sessions/:id/audio| AudioIngest[ambient.controller.ts\nAudio Ingestion & Storage]
        AudioIngest --> DiskStorage[(Private Local Disk: storage/ambient/)]
        AudioIngest --> SessionDB[(ambient_sessions Table)]
        
        AudioIngest --> WhisperSTT[ambient-stt.service.ts\nWhisper Large v3 Gateway]
        WhisperSTT --> SegmentNormalizer[Normalized Segments: start, end, text]
        SegmentNormalizer --> LabelingService[ambient-labeling.service.ts\nIndex-based Speaker Labeling]
        LabelingService --> DiarizedTranscript[Diarized Transcript JSON\nDoctor / Patient / Unknown]
    end

    subgraph ClinicalAI [Clinical AI Domain Module]
        DiarizedTranscript --> ScribeService[ambient-scribe.service.ts]
        DBContext[(Patient DB)] -->|Age, Sex, Allergies, Vitals, Meds| ScribeService
        
        ScribeService --> LLMSystem[LLM Gateway: Gemma-4-31B-it]
        Note over LLMSystem: Strict Guardrail:\nNot discussed in audio → 'Not discussed'
        
        LLMSystem --> Validator[normalizeAndValidateSoapDraft]
        Validator --> DraftsDB[(ambient_drafts Table)]
        DraftsDB --> PipelineState
    end

    subgraph Persistence [Database & Legal Chart]
        FinalizeModal -->|POST /api/clinical/encounters/:id/notes/sign| EncountersService[encounters.service.ts]
        EncountersService --> ClinicalNotesDB[(clinical_notes Table\nis_signed = true, signed_at = NOW,\nambient_session_id = UUID)]
    end
```

---

## 2. Database Schema Alterations

### [NEW] `042_ambient_sessions_and_drafts.sql`
File: `backend/src/db/migrations/042_ambient_sessions_and_drafts.sql`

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
    -- 'recording' | 'uploading' | 'transcribing' | 'labeling' | 'drafting' | 'ready' | 'failed' | 'cancelled'

    -- Consent (doctor attestation)
    consent_given BOOLEAN NOT NULL DEFAULT FALSE,
    consent_given_at TIMESTAMPTZ,
    consent_version TEXT NOT NULL DEFAULT 'consent.v1',
    consent_by TEXT REFERENCES public.users(id),

    -- Audio metadata
    audio_file_path TEXT,
    audio_mime_type TEXT DEFAULT 'audio/webm',
    audio_duration_seconds INTEGER,

    -- Transcripts
    raw_transcript TEXT,
    diarized_transcript JSONB DEFAULT '[]'::jsonb,
    -- Shape: [{"index": 0, "speaker": "Doctor"|"Patient"|"Unknown", "start": 0.0, "end": 2.5, "text": "..."}]

    -- Provenance & pipeline error tracking
    model_version TEXT,
    prompt_version TEXT DEFAULT 'soap.v1',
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

-- 3. Add ambient_session_id FK to clinical_notes
ALTER TABLE public.clinical_notes 
ADD COLUMN IF NOT EXISTS ambient_session_id UUID REFERENCES public.ambient_sessions(id) ON DELETE SET NULL;
```

---

## 3. File Map & Code Organization

### Frontend (`projects/his-global-south/src/`)
- 🟢 **`src/components/ambient/AmbientConsentModal.tsx`**: Patient verbal consent dialogue (Doctor attestation checkbox).
- 🟢 **`src/components/ambient/AmbientRecordingWidget.tsx`**: Duration timer, pulsing indicator, Stop/Cancel buttons.
- 🟢 **`src/components/ambient/AmbientProcessingStatus.tsx`**: Stepper: `Uploading` → `Transcribing` → `Labeling` → `Drafting`.
- 🟢 **`src/components/ambient/AmbientDraftPanel.tsx`**: Side-by-side review panel with Accept/Edit/Dismiss.
- 🟢 **`src/components/ambient/AmbientDraftSectionCard.tsx`**: Individual SOAP section card. Disabled Accept for `isNotDiscussed`.
- 🟢 **`src/components/ambient/AmbientTranscriptViewer.tsx`**: Timestamped utterance drawer with Doctor/Patient/Unknown badges.
- 🟢 **`src/components/ambient/AmbientErrorRetryBanner.tsx`**: Error banner with cached audio retry button.
- 🟢 **`src/hooks/useAudioRecorder.ts`**: `MediaRecorder` API audio capture with blob generation.
- 🟢 **`src/hooks/useAmbientScribe.ts`**: End-to-end workflow state machine & polling hook.
- 🟢 **`src/services/ambient.service.ts`**: API client for `/api/clinical/ambient/*`.
- 🟢 **`src/types/ambient.ts`**: TypeScript types for sessions, drafts, segments.
- 🟡 **`src/components/consultation/PatientHeader.tsx`**: Switch Ambient button click to open `AmbientConsentModal` when `AMBIENT_MODE === 'v2'`.
- 🟡 **`src/pages/consultationWorkspace/index.tsx`**: Embed `AmbientDraftPanel`, rehydrate drafts on load, pass accepted drafts to note editor.
- 🟡 **`src/pages/consultationWorkspace/utils/buildEffectiveSoap.ts`**: In `v2`, ignore `ambientSoap`; incorporate only explicitly accepted drafts.
- 🔒 **`src/components/consultation/AmbientRecorder.tsx`**: **[PRESERVED]** Untouched for rollback safety.
- 🔒 **`src/services/stt.service.ts`**: **[PRESERVED]** Untouched.

### Backend (`projects/his-global-south/backend/src/`)
- 🟢 **`modules/clinical/ambient/ambient.config.ts`**: Configuration reading `AMBIENT_MODE`, `AI_FAST_MODEL`, limits.
- 🟢 **`modules/clinical/ambient/ambient.storage.ts`**: Storage driver writing to `storage/ambient/` (`0o600`).
- 🟢 **`modules/clinical/ambient/ambient.routes.ts`**: Fastify route definitions with `withOrgAuth`.
- 🟢 **`modules/clinical/ambient/ambient.controller.ts`**: Upload, polling, review, retry, and cancellation handlers.
- 🟢 **`modules/clinical/ambient/ambient.service.ts`**: Background pipeline orchestration & restart recovery.
- 🟢 **`modules/clinical/ambient/ambient-stt.service.ts`**: Wrapper around `whisper.ts` with timeout guard.
- 🟢 **`modules/clinical/ambient/ambient-labeling.service.ts`**: Index-based speaker labeling.
- 🟢 **`modules/clinical/ambient/ambient-scribe.service.ts`**: Context injection, LLM prompting, and draft validation.
- 🟢 **`modules/clinical/ambient/prompts/soap.v1.ts`**: Scribe prompt with "Not discussed" guardrail and allergy warnings.
- 🟢 **`modules/clinical/ambient/prompts/labeling.v1.ts`**: Speaker labeling prompt.
- 🟢 **`modules/clinical/pgschema/ambient-sessions.pgschema.ts`**: Drizzle schema.
- 🟢 **`modules/clinical/pgschema/ambient-drafts.pgschema.ts`**: Drizzle schema.
- 🟡 **`modules/clinical/pgschema/clinical-notes.pgschema.ts`**: Add `ambient_session_id` FK.
- 🟡 **`modules/clinical/index.ts`**: Register `ambientRoutes(fastify)`.
- 🟡 **`modules/clinical/ai/ai.controller.ts`**: Reject legacy `ambient-notes` action when `AMBIENT_MODE === 'v2'`.
- 🟡 **`modules/clinical/encounters/encounters.service.ts`**: Link `ambient_session_id` on note sign.
- 🟡 **`config/env.ts`**: Add `AMBIENT_MODE`, `AMBIENT_AUDIO_DIR`, `AMBIENT_MAX_AUDIO_MB`.
- 🔒 **`shared/ai/whisper.ts`**: **[PRESERVED]** Untouched.

---

## 4. API Endpoints Reference

All routes under `/api/clinical/ambient` using `withOrgAuth` and organization scope:

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/sessions` | Creates session with doctor attestation of consent. Cancels prior active sessions. |
| `POST` | `/sessions/:id/audio` | Accepts multipart audio (`<= 20MB`), saves to disk, returns `202`, runs async pipeline. |
| `GET` | `/sessions/:id` | Returns session status, transcript, and drafts. Handles mid-pipeline restart timeouts. |
| `GET` | `/encounters/:id/latest` | Rehydrates latest session on workspace load. |
| `PUT` | `/drafts/:id` | Accepts, edits, or dismisses draft. Rejects if `is_not_discussed` or note signed. |
| `POST` | `/sessions/:id/retry` | Re-runs pipeline from saved audio without re-recording. |
| `POST` | `/sessions/:id/cancel` | Cancels session and removes saved audio. |
| `GET` | `/config` | Exposes `mode: 'v2'` to frontend. |

---

## 5. Ordered Build Steps for the Demo

1. **Step 1: Standalone Whisper Probe (`scripts/test-whisper-probe.ts`)**
   - Run probe using sample 20-second multi-speaker audio with `transcribeWhisper` to inspect raw response.
2. **Step 2: Scribe Prompt Check (`scripts/ambient-prompt-check.ts`)**
   - Verify that Gemma 31B returns `"isNotDiscussed": true` and `"content": null` for unexamined sections.
3. **Step 3: Database Migration (042)**
   - Apply `042_ambient_sessions_and_drafts.sql` with `npm run db:migrate`.
4. **Step 4: Backend Audio & Scribe Services**
   - Implement storage, STT wrapper, labeling, scribe prompt, and Fastify endpoints.
5. **Step 5: Frontend Audio Recorder Hook**
   - Implement `useAudioRecorder.ts` (`MediaRecorder` API with timer and stop blob).
6. **Step 6: Frontend Consent & Status Stepper**
   - Implement `<AmbientConsentModal />`, `<AmbientRecordingWidget />`, and `<AmbientProcessingStatus />`.
7. **Step 7: Side-by-Side Review Panel & Note Integration**
   - Implement `<AmbientDraftPanel />`, `<AmbientTranscriptViewer />`, `<AmbientErrorRetryBanner />`.
   - Update `consultationWorkspace/index.tsx` and `buildEffectiveSoap.ts`.
8. **Step 8: Automated Testing & Verification**
   - Run Vitest test suites and verify end-to-end recording to signing flow.
