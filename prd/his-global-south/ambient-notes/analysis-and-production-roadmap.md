# FlowMD Ambient Notes — Comprehensive Architecture Analysis & Production Roadmap

## A. Executive Summary

In FlowMD (`his-global-south`), **Ambient Notes is a functional prototype** designed to assist doctors with clinical documentation during consultations.

### What works today:
1. The clinician triggers the **"Ambient"** button in [`PatientHeader.tsx`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/components/consultation/PatientHeader.tsx).
2. The browser's built-in Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) transcribes spoken audio into text in real time.
3. Upon stopping the recording, the serialized transcript is dispatched via `POST /api/ai/clinical` (`action: "ambient-notes"`).
4. The backend LLM (`google/gemma-4-31B-it` via the OpenAI-compatible gateway) formats the transcript into structured SOAP JSON (`narrative`, `subjective`, `objective`, `assessment`, `plan`, `medications`).
5. The frontend appends the narrative to the Subjective tab's `manualNarrative` editor, folds the SOAP sections into `effectiveSoap`, and auto-saves the raw transcript to `clinical_notes.ambient_transcript`.
6. When the clinician signs the encounter, the synthesized note is permanently attested and locked.

### Critical Limitations & Gaps:
- **No Audio Recording**: Uses browser-only speech recognition (Chrome only; fails on Firefox, Safari, iOS). Zero audio data is buffered or persisted.
- **Flawed Heuristic Diarization**: Toggles speaker between `Doctor` and `Patient` whenever an utterance exceeds 30 characters.
- **Context-Blind LLM Prompts**: Sends only raw transcript without patient age, sex, vitals, active conditions, or allergies.
- **Invisible SOAP Sections**: The generated Objective, Assessment, and Plan sections are merged silently in the background and are not explicitly editable in their corresponding workspace tabs.

---

## B. Current End-to-End Flow Diagram

```mermaid
sequenceDiagram
    autonumber
    actor Doc as Clinician
    participant UI as PatientHeader / Workspace
    participant Hook as useAmbientRecorder (Web Speech API)
    participant ClientAPI as useFlowMDClinical / aiClinical.service
    participant Server as Fastify API (/api/ai/clinical)
    participant AI as LLM Gateway (Gemma 31B)
    participant DB as PostgreSQL (clinical_notes)

    Doc->>UI: Clicks "Ambient" (Start)
    UI->>Hook: toggleRecording() -> start()
    Note over Hook: Listens via window.SpeechRecognition<br/>Toggles role on utterances > 30 chars

    Doc->>UI: Clicks "Stop"
    UI->>Hook: toggleRecording() -> stop()
    Hook->>ClientAPI: processAmbientNotes(transcript)
    ClientAPI->>Server: POST /api/ai/clinical { action: 'ambient-notes', transcript }
    Server->>AI: Chat Completion (Gemma 31B) with medical scribe prompt
    AI-->>Server: JSON { narrative, subjective, objective, assessment, plan, medications }
    Server-->>ClientAPI: 200 OK + Parsed SOAP JSON
    ClientAPI-->>UI: setAmbientSoap(result), append narrative
    
    Note over UI: buildEffectiveSoap() synthesizes note<br/>10s debounce triggers autosave
    UI->>Server: PUT /api/clinical/encounters/:id/notes
    Server->>DB: UPSERT clinical_notes (ambient_transcript, subjective, objective, assessment, plan)
    
    Doc->>UI: Reviews in FinalizeModal & clicks "Sign & Attest"
    UI->>Server: POST /api/clinical/encounters/:id/sign
    Server->>DB: UPDATE clinical_notes SET is_signed = TRUE, signed_at = NOW()
```

---

## C. File-by-File Implementation Map

| Layer | File Path | Component / Function | Responsibility & Status |
| :--- | :--- | :--- | :--- |
| **Frontend UI** | [`PatientHeader.tsx`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/components/consultation/PatientHeader.tsx#L115-L137) | `PatientHeader` | Renders the Ambient/Stop mic button with pulsing animation. 🟢 **Working** |
| **Frontend Hook** | [`AmbientRecorder.tsx`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/components/consultation/AmbientRecorder.tsx) | `useAmbientRecorder` | Controls browser speech recognition, segment aggregation, heuristic role toggling, and AI dispatch. 🟡 **Partial / Primitive** |
| **Frontend Workspace** | [`consultationWorkspace/index.tsx`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/pages/consultationWorkspace/index.tsx#L476-L494) | `ConsultationWorkspace` | Holds `ambientTranscript` and `ambientSoap` state, triggers autosave and final sign. 🟢 **Working** |
| **Frontend Synthesis** | [`buildEffectiveSoap.ts`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/pages/consultationWorkspace/utils/buildEffectiveSoap.ts) | `buildEffectiveSoap` | Synthesizes structured form inputs with `ambientSoap` into unified `effectiveSoap`. 🟢 **Working** |
| **Frontend Hook** | [`useFlowMDClinical.ts`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/hooks/useFlowMDClinical.ts#L165-L170) | `useFlowMDClinical` | Wraps API call `callAI('ambient-notes', { transcript })`. 🟢 **Working** |
| **Frontend Service** | [`aiClinical.service.ts`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/services/aiClinical.service.ts) | `postClinicalAi` | Typed HTTP wrapper calling `POST /api/ai/clinical`. 🟢 **Working** |
| **Frontend STT (Dormant)** | [`stt.service.ts`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/services/stt.service.ts) | `transcribeAudio` | Whisper STT client. **Not connected to AmbientRecorder.** 🟡 **Dormant** |
| **Backend Routes** | [`ai.routes.ts`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/modules/clinical/ai/ai.routes.ts#L15) | `aiRoutes` | Fastify route registration with `withAuth` and body schema. 🟢 **Working** |
| **Backend Controller** | [`ai.controller.ts`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/modules/clinical/ai/ai.controller.ts#L37-L39) | `aiClinicalHandler` | Route handler dispatching `AI_ACTION.AMBIENT_NOTES`. 🟢 **Working** |
| **Backend Service** | [`ai.service.ts`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/modules/clinical/ai/ai.service.ts#L719-L739) | `handleAmbientNotes` | Formats medical scribe system/user prompt and calls LLM. 🟢 **Working** |
| **Backend AI Gateway** | [`shared/ai/gemini.ts`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/shared/ai/gemini.ts#L100-L115) | `callAI`, `parseJSON` | Dispatches HTTP request to OpenAI-compatible LLM gateway with `FAST_MODEL` (`google/gemma-4-31B-it`). 🟢 **Working** |
| **Backend STT Proxies** | [`shared/ai/whisper.ts`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/shared/ai/whisper.ts), [`wispr.ts`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/shared/ai/wispr.ts) | `transcribeWhisper` | Server-side Whisper / Wispr STT integration. 🟡 **Partial (Backend only)** |
| **Backend Persistence** | [`encounters.service.ts`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/modules/clinical/encounters/encounters.service.ts#L392-L411) | `saveClinicalNotes`, `signEncounter` | Updates `clinical_notes.ambient_transcript` on autosave and signature. 🟢 **Working** |
| **Database Schema** | [`clinical-notes.pgschema.ts`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/modules/clinical/pgschema/clinical-notes.pgschema.ts#L33) | `clinical_notes` table | Stores `ambient_transcript text` alongside SOAP columns. 🟢 **Working** |

---

## D. Detailed Data Flow & Transformation

```text
1. Voice (Acoustic Wave)
      │ (Captured by browser SpeechRecognition in real-time)
      ▼
2. Transcript Segments (In-Memory Array)
      [
        { role: "Doctor", text: "What seems to be the trouble today?" },
        { role: "Patient", text: "I have had severe chest tightness since this morning." }
      ]
      │ (Concatenated with role prefixes on stopRecording())
      ▼
3. Serialized Transcript (String)
      "Doctor: What seems to be the trouble today?\nPatient: I have had severe chest tightness..."
      │ (Sent via POST /api/ai/clinical)
      ▼
4. LLM Extraction Output (JSON)
      {
        "narrative": "Patient presents with acute chest tightness...",
        "subjective": { "content": "Patient reports sudden onset chest tightness...", "confidence": "high" },
        "objective": { "content": "Exam noted in clinic...", "confidence": "medium" },
        "assessment": { "content": "Chest pain, unspecified (R07.9)", "confidence": "medium" },
        "plan": { "content": "ECG, cardiac enzymes, follow up...", "confidence": "high" },
        "medications": []
      }
      │ (Parsed by frontend onProcessed())
      ▼
5. Workspace Synthesis
      - narrative -> Appended to manualNarrative in SubjectiveTab
      - subjective, objective, assessment, plan -> Stored in ambientSoap state
      - effectiveSoap -> Synthesized by buildEffectiveSoap.ts
      │ (10-second debounced autosave / Finalize Attestation)
      ▼
6. Database Storage (PostgreSQL clinical_notes)
      - ambient_transcript: "Doctor: ...\nPatient: ..."
      - subjective, objective, assessment, plan: Synthesized Markdown text
      - is_signed: boolean
      - signed_at: timestamptz
```

---

## E. Gap & Risk Analysis

### 1. Clinical Safety Risks
- **Heuristic Speaker Inversion**: Diarization toggles whenever an utterance has `> 30` characters. If a doctor speaks continuously for two sentences, the second sentence is marked `Patient: ...`. The LLM may attribute doctor instructions to the patient or patient symptoms to the doctor.
- **Context-Free AI Generation**: The scribe prompt does not receive patient age, sex, known allergies, baseline vitals, or active medications. Medication suggestions cannot be checked for contraindications.
- **Silent Background Injection**: `buildEffectiveSoap.ts` merges `ambientSoap.objective`, `ambientSoap.assessment`, and `ambientSoap.plan` behind the scenes. If a clinician signs without scrutinizing the final modal preview, unreviewed hallucinations could enter the legal health record.

### 2. Technical & Reliability Risks
- **Non-Chromium Incompatibility**: Web Speech API fails on Firefox and Safari with a hard JavaScript `alert()`.
- **Speech Dropout**: Browser speech recognition drops on brief network disconnects or silence without reconnect attempts.
- **No Raw Audio Preservation**: Transcripts cannot be audited, verified, or reprocessed because audio waveforms are not stored.

---

## F. Recommended Production Architecture

```mermaid
flowchart TD
    subgraph Client [Consultation Workspace (Browser)]
        MediaMic[Audio Capture: MediaRecorder API\naudio/webm;codecs=opus]
        MediaMic --> ChunkUploader[Chunk Uploader / WebSocket]
        VisualCue[Visual Waveform & Timer]
    end

    subgraph Backend [Fastify Backend Service]
        ChunkUploader --> STTGateway[Whisper Large v3 / Wispr Flow API]
        STTGateway --> DiarizationEngine[Acoustic Diarization Engine\nPyAnnote / Speaker Embeddings]
        DiarizationEngine --> TimestampedTranscript[Timestamped Transcript\nJSON with Start/End + Speaker]
        
        TimestampedTranscript --> ContextEnricher[Clinical Context Enricher\n+ Patient Age, Sex, Allergies\n+ Active Meds, Triage Vitals\n+ Facility Formulary]
        
        ContextEnricher --> ScribePrompt[Structured Scribe Prompt Engine\n+ Medical Terminology Validation\n+ ICD-10 & RxNorm Extraction]
        
        ScribePrompt --> LLM[LLM Reasoning Engine\nGemma 31B / Med-PaLM / Claude]
        
        LLM --> StructuredDraft[Structured Draft Object\n- Narrative & HPI\n- Objective findings\n- Suggested Diagnoses\n- Proposed Orders / eRx]
    end

    subgraph Persistence [PostgreSQL & Storage]
        TimestampedTranscript --> AmbientSessionDB[(ambient_sessions table)]
        MediaMic -.-> S3Audio[(Encrypted Audio Blob Storage)]
    end

    subgraph WorkspaceUI [Clinician Review & Chart Attestation]
        StructuredDraft --> TabReview[Section-by-Section Review Tabs\nSubjective | Objective | Assessment | Plan]
        TabReview --> ClinicianEdit[Clinician Edits & Approves]
        ClinicianEdit --> FinalizeSign[Electronic Signature & Legal Attestation]
        FinalizeSign --> ClinicalNotesDB[(clinical_notes & clinical_observations)]
    end
```

---

## G. Implementation Roadmap

### Phase 1 (P0) — Safety, Audio Capture & Accurate Transcription
1. **Refactor Audio Capture**:
   - Replace Web Speech API in [`AmbientRecorder.tsx`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/components/consultation/AmbientRecorder.tsx) with `MediaRecorder` (`audio/webm`).
   - Wire upload to backend [`POST /api/ai/stt/transcribe`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/modules/clinical/ai/ai.routes.ts#L19) using Whisper.
2. **Eliminate Heuristic Diarization**:
   - Use Whisper/Wispr speaker segments or multi-speaker turn detection instead of character-count toggling.
3. **Inject Patient Context into Scribe Prompt**:
   - Update `handleAmbientNotes(encounterId, transcript)` to fetch patient demographics, allergies, known conditions, and vitals before calling LLM.

### Phase 2 (P1) — UI Integration & Clinician Control
1. **Interactive Section Diffs in Workspace**:
   - Display AI findings directly in `ObjectiveTab`, `AssessmentTab`, and `PlanTab` with explicit **Accept / Dismiss** controls.
2. **Medication & Order Draft Automation**:
   - Convert AI `medications: []` suggestions into draft prescription items validated against the hospital formulary.

### Phase 3 (P2) — Auditing & Session Provenance
1. **Dedicated `ambient_sessions` Table**:
   - Store session metadata: `id`, `encounter_id`, `duration_seconds`, `model_version`, `raw_transcript_json`, `created_at`.
2. **Audio Playback & Waveform Scrubbing**:
   - Audio waveform player synchronized with transcript text in consultation review.
