# Technical Implementation Plan & Architecture — Ambient AI Clinical Scribe

## 1. Overview & Goal

Build an end-to-end, production-grade **Ambient AI Clinical Scribe** system for FlowMD (`his-global-south`). The system captures real microphone audio, manages consent, transcribes speech with speaker labels, enriches context with patient safety data, extracts structured SOAP drafts with strict anti-hallucination guardrails, and provides a side-by-side Human-in-the-Loop (HITL) review workspace where no AI draft text is committed to the legal chart without explicit clinician approval.

> [!IMPORTANT]
> **Code Preservation Rule:**
> All legacy files (such as [`AmbientRecorder.tsx`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/components/consultation/AmbientRecorder.tsx) and legacy STT helpers) are **strictly preserved and untouched** for rollback and reference safety. The new system is built in a fresh, modular folder structure (`src/components/ambient/`, `src/hooks/`, `backend/src/modules/ambient/`).

---

## 2. Target System Architecture

```mermaid
flowchart TD
    subgraph Client [Frontend: Consultation Workspace]
        Consent[AmbientConsentModal.tsx\nPatient Verbal Consent] -->|Confirmed| Mic[useAudioRecorder Hook\nMediaRecorder API]
        Mic --> Widget[AmbientRecordingWidget.tsx\nTimer + Mic Controls]
        Widget -->|Stop| AudioBlob[Local Blob Buffer]
        AudioBlob --> PipelineState[useAmbientScribe Hook\nUploading → Transcribing → Drafting]
        
        PipelineState --> DraftPanel[AmbientDraftPanel.tsx\nSide-by-Side HITL Review]
        PipelineState --> TranscriptDrawer[AmbientTranscriptViewer.tsx\nTimestamped Utterances]
        
        DraftPanel -->|Accept / Edit / Dismiss| AcceptedState[Explicit Accepted State]
        AcceptedState --> WorkspaceDoc[ConsultationWorkspace Note Editor]
        WorkspaceDoc --> FinalizeModal[Finalize & Electronic Sign-off]
    end

    subgraph BackendGateway [Fastify Backend: Platform Voice Core]
        AudioBlob -->|POST /api/ambient/audio| AudioIngest[ambient.controller.ts\nAudio Ingestion & Storage]
        AudioIngest --> S3OrDisk[(Audio File Storage)]
        AudioIngest --> SessionDB[(ambient_sessions Table)]
        
        AudioIngest --> WhisperSTT[ambient-stt.service.ts\nWhisper Large v3 + Diarization]
        WhisperSTT --> DiarizedTranscript[Diarized Transcript JSON\nDoctor / Patient / Unknown]
    end

    subgraph ClinicalAI [Clinical AI Domain Module]
        DiarizedTranscript --> ScribeService[ambient-scribe.service.ts]
        DBContext[(Patient DB)] -->|Age, Sex, Allergies, Vitals, Meds| ScribeService
        
        ScribeService --> LLMSystem[LLM Gateway: Gemma-4-31B-it / Claude 3.5]
        Note over LLMSystem: Strict Guardrail:\nNot discussed in audio → 'Not discussed'
        
        LLMSystem --> SOAPDraft[Structured SOAP JSON + Confidence]
        SOAPDraft --> PipelineState
    end

    subgraph Persistence [Database & Legal Chart]
        FinalizeModal -->|POST /api/clinical/encounters/:id/sign| EncountersService[encounters.service.ts]
        EncountersService --> ClinicalNotesDB[(clinical_notes Table\nis_signed = true, signed_at = NOW)]
    end
```

---

## 3. Database Schema Design

### Migration: `backend/src/db/migrations/042_ambient_sessions_and_drafts.sql`

```sql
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

## 4. File-by-File Architecture Map

### A. Frontend Layer (`projects/his-global-south/src/`)

```text
src/
├── components/
│   ├── ambient/                                        ← 🟢 [NEW] Reusable Ambient Voice & Review UI Suite
│   │   ├── AmbientConsentModal.tsx                     ← 🟢 [NEW] Patient verbal consent dialogue (Checkbox + Start)
│   │   ├── AmbientRecordingWidget.tsx                  ← 🟢 [NEW] Elapsed timer, pulsing red indicator, stop/cancel controls
│   │   ├── AmbientProcessingStatus.tsx                 ← 🟢 [NEW] Status stepper (Uploading → Transcribing → Drafting)
│   │   ├── AmbientDraftPanel.tsx                       ← 🟢 [NEW] Side-by-side HITL review panel (Accept / Edit / Dismiss)
│   │   ├── AmbientDraftSectionCard.tsx                 ← 🟢 [NEW] Individual SOAP section card
│   │   ├── AmbientTranscriptViewer.tsx                 ← 🟢 [NEW] Timestamped utterance drawer with Doctor/Patient/Unknown badges
│   │   └── AmbientErrorRetryBanner.tsx                 ← 🟢 [NEW] Error banner with cached audio retry button
│   │
│   └── consultation/
│       ├── PatientHeader.tsx                           ← 🟡 [MODIFY] Wire Ambient button to trigger AmbientConsentModal
│       └── AmbientRecorder.tsx                         ← 🔒 [PRESERVED / UNTOUCHED] Kept intact for rollback safety
│
├── hooks/
│   ├── useAudioRecorder.ts                             ← 🟢 [NEW] MediaRecorder API + local buffer caching
│   └── useAmbientScribe.ts                             ← 🟢 [NEW] End-to-end workflow state machine & error retry logic
│
├── services/
│   ├── ambient.service.ts                              ← 🟢 [NEW] API client for audio upload, polling, and retry
│   └── stt.service.ts                                  ← 🔒 [PRESERVED / UNTOUCHED] Existing STT service kept intact
│
├── types/
│   └── ambient.ts                                      ← 🟢 [NEW] AmbientSession, DiarizedSegment, DraftSoap types
│
└── pages/
    └── consultationWorkspace/
        ├── index.tsx                                   ← 🟡 [MODIFY] Embed side-by-side AmbientDraftPanel & track accepted state
        └── utils/
            └── buildEffectiveSoap.ts                   ← 🟡 [MODIFY] Stop silent background injection; only use accepted state
```

### B. Backend Layer (`projects/his-global-south/backend/src/`)

```text
backend/src/
├── modules/
│   ├── ambient/                                        ← 🟢 [NEW] Platform Voice Core Module
│   │   ├── ambient.routes.ts                           ← 🟢 [NEW] Fastify routes (/audio, /process, /retry, /:sessionId)
│   │   ├── ambient.controller.ts                       ← 🟢 [NEW] Ingestion, Whisper STT, and Retry endpoints
│   │   ├── ambient.service.ts                          ← 🟢 [NEW] Session lifecycle & audio file storage management
│   │   ├── ambient-stt.service.ts                      ← 🟢 [NEW] Whisper Large v3 + Speaker Diarization integration
│   │   ├── ambient.schema.ts                           ← 🟢 [NEW] Request payload validation schemas
│   │   └── ambient.types.ts                            ← 🟢 [NEW] Backend ambient types & DTOs
│   │
│   └── clinical/
│       ├── ambient/
│       │   └── ambient-scribe.service.ts               ← 🟢 [NEW] Context enrichment (Allergies, Vitals, Age) + Anti-hallucination prompt
│       │
│       ├── pgschema/
│       │   ├── ambient-sessions.pgschema.ts            ← 🟢 [NEW] Drizzle table definition
│       │   └── clinical-notes.pgschema.ts              ← 🟡 [MODIFY] Add ambient_session_id column
│       │
│       └── encounters/
│           └── encounters.service.ts                   ← 🟡 [MODIFY] Commit only accepted sections upon signing
│
└── shared/
    └── ai/
        ├── whisper.ts                                  ← 🔒 [PRESERVED / EXTENDED] Server-side Whisper handler
        └── gemini.ts                                   ← 🔒 [PRESERVED] LLM Gateway client
```

---

## 5. End-to-End Workflow & Safety Specifications

### 1. Consent & Initiation
- Doctor clicks **"Ambient"** in [`PatientHeader.tsx`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/components/consultation/PatientHeader.tsx).
- `<AmbientConsentModal />` opens.
- Doctor ticks: `[x] I have obtained informed verbal consent from the patient to record this consultation.`
- Doctor clicks **"Start Recording"**.

### 2. True Audio Recording
- Hardware microphone stream starts via `MediaRecorder` (`audio/webm;codecs=opus`).
- Recording widget displays: live elapsed timer (`00:30`) and pulsing red indicator.
- Audio chunks are continuously buffered in client memory.

### 3. Stop & Upload
- Doctor clicks **"Stop Recording"**.
- Finalized audio `Blob` is sent securely via multipart `POST /api/ambient/audio`.
- Audio is saved on server/storage and linked to an `ambient_sessions` record.

### 4. Real-Time Pipeline Progress
- UI displays active stepper:
  `[✓] Uploading Audio` → `[⟳] Transcribing (Whisper Large v3)...` → `[ ] Drafting SOAP Note...`

### 5. Transcript & Diarization
- Whisper STT transcribes speech with speaker diarization (`SPEAKER_00` / `SPEAKER_01`).
- Labels normalized to `Doctor` / `Patient` / `Unknown`.
- Transcript is made reviewable in `<AmbientTranscriptViewer />`.

### 6. Context-Enriched Scribe with Guardrails
- Backend pulls Patient Context: **Age, Sex, Known Allergies, Intake Vitals, Current Medications**.
- Anti-Hallucination Guardrail in LLM Prompt:
  > *"If any mandatory section (e.g. Physical Exam or specific history) was NOT discussed in the transcript, output exactly 'Not discussed'. NEVER hallucinate clinical findings."*

### 7. Human-in-the-Loop (HITL) Review Panel
- `<AmbientDraftPanel />` renders side-by-side with consultation tabs.
- Dedicated section cards for **Subjective**, **Objective**, **Assessment**, and **Plan**.
- Each card has granular actions: **`Accept`**, **`Edit`** (in-place textarea), and **`Dismiss`**.
- **Medications Draft is Strictly Display-Only:** Rendered as read-only clinical reference with no Accept/Edit buttons; never converted to electronic prescriptions and never written to `clinical_notes`. `PUT /api/clinical/ambient/drafts/:id` rejects requests with `400 Bad Request` if `section === 'medications'`.
- **Golden Rule:** Unreviewed/unaccepted AI text is **NEVER** silently copied into the main clinical note.

### 8. Note Integration & Final Sign-off
- Accepted sections populate the workspace note editor.
- Doctor clicks **"Finalize"** → reviews combined note in [`FinalizeModal.tsx`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/components/consultation/FinalizeModal.tsx).
- Doctor clicks **"Sign & Attest"** to legally commit and lock the note.

### 9. Error Handling & Data Safety
- If Whisper STT or LLM fails:
  - Error banner displays exact reason with a **`Retry`** button.
  - Audio buffer is retained on client and server.
  - Doctor clicks `Retry` to resume processing without needing to re-record.

---

## 6. Implementation Phases

### Phase 1: Database & Platform Audio Core
- [ ] Create `ambient_sessions` Drizzle schema & SQL migration.
- [ ] Implement `backend/src/modules/ambient/` (Fastify routes, controller, audio file storage).
- [ ] Implement `useAudioRecorder.ts` hook with `MediaRecorder` & buffer caching.
- [ ] Build `<AmbientConsentModal />` and `<AmbientRecordingWidget />`.

### Phase 2: Whisper STT & Speaker Diarization
- [ ] Connect audio upload to backend `ambient-stt.service.ts`.
- [ ] Format diarized speaker segments (`Doctor`, `Patient`, `Unknown`).
- [ ] Build `<AmbientTranscriptViewer />` drawer.

### Phase 3: Clinical Scribe LLM with Context & Guardrails
- [ ] Implement `ambient-scribe.service.ts` with patient context injection (Age, Sex, Allergies, Vitals).
- [ ] Apply strict "Not discussed" anti-hallucination prompt.
- [ ] Return structured SOAP JSON with confidence scores.

### Phase 4: Side-by-Side Review Panel & Note Integration
- [ ] Build `<AmbientDraftPanel />` and `<AmbientDraftSectionCard />` (Accept / Edit / Dismiss).
- [ ] Connect accepted state to `ConsultationWorkspace`.
- [ ] Update `buildEffectiveSoap.ts` to strictly require explicit user acceptance.
- [ ] Build `<AmbientErrorRetryBanner />` for error resilience.

### Phase 5: Verification & Automated Tests
- [ ] Unit tests for `useAudioRecorder` & `useAmbientScribe`.
- [ ] Integration test for backend audio upload, STT, and Scribe generation.
- [ ] End-to-end testing across Chrome, Firefox, and Safari.
