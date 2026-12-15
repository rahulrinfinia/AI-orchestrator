# FlowMD Ambient Notes — Current Implementation Architecture

This document describes the **exact, as-is implementation of Ambient Notes** in FlowMD (`his-global-south`).

---

## 1. End-to-End Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor Clinician as Doctor / Clinician
    participant Header as PatientHeader.tsx
    participant Hook as useAmbientRecorder (AmbientRecorder.tsx)
    participant Workspace as ConsultationWorkspace (index.tsx)
    participant ClientHook as useFlowMDClinical.ts
    participant Service as aiClinical.service.ts
    participant Fastify as Fastify API (/api/ai/clinical)
    participant LLM as LLM Gateway (Gemma 31B)
    participant Synth as buildEffectiveSoap.ts
    participant DB as PostgreSQL (clinical_notes)

    Clinician->>Header: Clicks "Ambient" (<Mic /> button)
    Header->>Hook: onToggleRecording() -> toggleRecording()
    Hook->>Hook: startRecording()<br/>Initializes window.SpeechRecognition / webkitSpeechRecognition
    Note over Hook: continuous = true, interimResults = true, lang = 'en-US'

    loop Real-time Speech Input
        Clinician->>Hook: Doctor / Patient speaks
        Hook->>Hook: onresult event<br/>If transcript.length > 30, flip role (Doctor <-> Patient)<br/>Append { role, text } to segmentsRef
    end

    Clinician->>Header: Clicks "Stop" (<MicOff /> button)
    Header->>Hook: toggleRecording() -> stopRecording()
    Hook->>Hook: recognition.stop()<br/>Formats transcript: "Doctor: ...\nPatient: ..."
    Hook->>Workspace: onRawTranscript(transcript)<br/>Appends to ambientTranscript state
    Hook->>ClientHook: processAmbientNotes(transcript)
    ClientHook->>Service: postClinicalAi({ action: 'ambient-notes', encounterId, transcript })
    Service->>Fastify: POST /api/ai/clinical
    
    Note over Fastify: withAuth middleware verifies session
    Fastify->>Fastify: aiClinicalHandler -> handleAmbientNotes(transcript)
    Fastify->>LLM: POST https://model.iamsaif.ai/v1/chat/completions<br/>Model: google/gemma-4-31B-it (Prompt: Medical scribe)
    LLM-->>Fastify: JSON string with narrative, subjective, objective, assessment, plan, meds
    Fastify-->>Service: 200 OK (Parsed JSON object)
    Service-->>ClientHook: AmbientNotesResult
    ClientHook-->>Hook: Result Promise resolves
    Hook->>Workspace: onProcessed(result)
    
    Workspace->>Workspace: setAmbientSoap(result)
    Workspace->>Workspace: setManualNarrative(prev => prev + result.narrative)
    
    loop 10-Second Debounced Autosave
        Workspace->>Synth: buildEffectiveSoap(input) -> computes effectiveSoap
        Workspace->>Fastify: PUT /api/clinical/encounters/:id/notes
        Fastify->>DB: UPSERT clinical_notes (ambient_transcript, subjective, objective, assessment, plan)
    end

    Clinician->>Workspace: Clicks "Finalize" -> Opens FinalizeModal
    Clinician->>Workspace: Clicks "Sign & Attest"
    Workspace->>Fastify: POST /api/clinical/encounters/:id/sign
    Fastify->>DB: UPDATE clinical_notes SET is_signed = TRUE, signed_at = NOW()
```

---

## 2. Step-by-Step Technical Breakdown

### Step 1: User Interface & Trigger
* **Location:** [`src/components/consultation/PatientHeader.tsx:L115-L137`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/components/consultation/PatientHeader.tsx#L115-L137)
* **Behavior:**
  * Displays a button in the consultation top bar.
  * When idle: shows a `<Mic />` icon and label `"Ambient"`.
  * When recording: changes variant to `destructive`, shows a `<MicOff />` icon, label `"Stop"`, and a pulsing indicator animation.
  * Clicking triggers `onToggleRecording()`, invoking `toggleRecording()` from the `useAmbientRecorder` hook.

---

### Step 2: Speech Recognition Engine
* **Location:** [`src/components/consultation/AmbientRecorder.tsx:L37-L82`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/components/consultation/AmbientRecorder.tsx#L37-L82)
* **Behavior:**
  * Uses the browser's native Web Speech API: `window.SpeechRecognition || window.webkitSpeechRecognition`.
  * If the API is not present (e.g. non-Chromium browsers), it halts and triggers:
    ```javascript
    alert('Speech recognition is not supported in this browser. Please use Chrome.');
    ```
  * Configuration:
    - `continuous = true` (continues listening after pauses)
    - `interimResults = true` (delivers ongoing partial results)
    - `lang = 'en-US'`
  * **Audio handling:** No raw audio file, stream, or audio blob is recorded or saved. Only text strings emitted by the browser event loop are processed.

---

### Step 3: Speaker Role Assignment Logic
* **Location:** [`src/components/consultation/AmbientRecorder.tsx:L51-L69`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/components/consultation/AmbientRecorder.tsx#L51-L69)
* **Algorithm:**
  * Maintains an in-memory ref `currentRole` (initialized to `'Doctor'`).
  * On every final speech event (`event.results[i].isFinal`):
    ```typescript
    if (transcript.length > 30) {
      currentRole.current = currentRole.current === 'Doctor' ? 'Patient' : 'Doctor';
    }
    segmentsRef.current = [
      ...segmentsRef.current,
      { role: currentRole.current, text: transcript.trim() },
    ];
    ```
  * Speaker attribution is determined solely by string length threshold (`> 30` characters) rather than acoustic voice differentiation.

---

### Step 4: Recording Termination & Transcript Serialization
* **Location:** [`src/components/consultation/AmbientRecorder.tsx:L84-L112`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/components/consultation/AmbientRecorder.tsx#L84-L112)
* **Behavior:**
  1. Stops the recognition instance (`recognitionRef.current.stop()`).
  2. Serializes `segmentsRef.current` into a newline-separated string:
     ```typescript
     const transcript = segmentsRef.current
       .map((s) => `${s.role}: ${s.text}`)
       .join('\n');
     ```
  3. Calls `onRawTranscript(transcript)` which appends the raw text into `ambientTranscript` state in [`consultationWorkspace/index.tsx`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/pages/consultationWorkspace/index.tsx#L483-L484):
     ```typescript
     setAmbientTranscript((prev) => (prev ? `${prev}\n---\n${raw}` : raw));
     ```
  4. Sets `isProcessing = true` and invokes `processAmbientNotes(transcript)`.

---

### Step 5: Network Request Dispatch
* **Location:**
  * [`src/hooks/useFlowMDClinical.ts:L165-L170`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/hooks/useFlowMDClinical.ts#L165-L170)
  * [`src/services/aiClinical.service.ts:L6-L8`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/services/aiClinical.service.ts#L6-L8)
* **Wire Protocol:**
  * Method: `POST`
  * URL: `/api/ai/clinical`
  * Body:
    ```json
    {
      "action": "ambient-notes",
      "encounterId": "91d5863c-f85f-43b8-aa2d-a78449d7377e",
      "transcript": "Doctor: Good morning...\nPatient: I have a cough..."
    }
    ```

---

### Step 6: Backend Route & Controller Dispatch
* **Location:**
  * Route: [`backend/src/modules/clinical/ai/ai.routes.ts:L15`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/modules/clinical/ai/ai.routes.ts#L15)
  * Controller: [`backend/src/modules/clinical/ai/ai.controller.ts:L37-L39`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/modules/clinical/ai/ai.controller.ts#L37-L39)
* **Behavior:**
  * Guarded by `withAuth` (verifies active user session JWT).
  * Validates body against `aiClinicalBodySchema` ([`ai.schema.ts`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/modules/clinical/ai/ai.schema.ts)).
  * Route controller dispatches:
    ```typescript
    case AI_ACTION.AMBIENT_NOTES:
      result = await handleAmbientNotes(payload['transcript'] as string);
      break;
    ```

---

### Step 7: LLM Prompting & JSON Extraction
* **Location:**
  * Service: [`backend/src/modules/clinical/ai/ai.service.ts:L719-L739`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/modules/clinical/ai/ai.service.ts#L719-L739)
  * LLM Gateway: [`backend/src/shared/ai/gemini.ts:L100-L115`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/shared/ai/gemini.ts#L100-L115)
* **Prompt Definition:**
  * **System Prompt:**
    ```text
    You are a medical scribe AI for a global-south HMIS clinic.
    Process clinical transcripts into structured SOAP notes.
    Use standard medical abbreviations. Include ICD-10-CM codes where appropriate.
    ```
  * **User Prompt:**
    ```text
    Process this clinical encounter transcript into a structured SOAP note:

    "<transcript content>"

    Return JSON:
    {
      "narrative": "Clean clinical narrative summary",
      "subjective": {"content": "Patient's complaints and history", "confidence": "high|medium|low"},
      "objective": {"content": "Physical exam and vital findings", "confidence": "high|medium|low"},
      "assessment": {"content": "Clinical assessment with ICD-10-CM codes", "confidence": "high|medium|low"},
      "plan": {"content": "Treatment plan", "confidence": "high|medium|low"},
      "medications": [{"name": "string", "dosage": "string", "frequency": "string"}]
    }
    ```
* **Execution:**
  * Model: `FAST_MODEL` (`google/gemma-4-31B-it`) configured in `backend/src/config/env.ts`.
  * Endpoint: `POST ${AI_API_BASE_URL}/chat/completions` with `temperature: 0.2`, `max_tokens: 4096`.
  * Context provided: Only the raw transcript string. (No patient demographics, allergies, or vitals are injected).
  * Output Parsing: `parseJSON` in `gemini.ts` parses the JSON response (with markdown block fallback).

---

### Step 8: Frontend State Ingestion
* **Location:** [`src/pages/consultationWorkspace/index.tsx:L485-L491`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/pages/consultationWorkspace/index.tsx#L485-L491)
* **Behavior:**
  1. Sets `ambientSoap` state with the parsed `AmbientNotesResult`.
  2. Appends `result.narrative` into `manualNarrative` state:
     ```typescript
     if (result.narrative) {
       setManualNarrative((prev) => (prev ? `${prev}\n\n${result.narrative}` : result.narrative));
     }
     ```
  3. Displays a UI toast: *"Ambient Notes Processed — SOAP note populated from transcript"*.
  4. The returned `medications` array remains in `ambientSoap` (it is not converted to prescription orders).

---

### Step 9: Dynamic SOAP Synthesis
* **Location:** [`src/pages/consultationWorkspace/utils/buildEffectiveSoap.ts`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/pages/consultationWorkspace/utils/buildEffectiveSoap.ts)
* **Behavior:**
  * `effectiveSoap` is recomputed whenever consultation state updates:
    * **Subjective:** Combines chief complaints, symptom details, positive ROS findings, `ambientSoap?.subjective?.content`, and `manualNarrative`.
    * **Objective:** Combines formatted vital signs prose, physical exam findings/notes, and `ambientSoap?.objective?.content`.
    * **Assessment:** Combines selected ICD-10 diagnoses and `ambientSoap?.assessment?.content`.
    * **Plan:** Combines ordered labs/imaging, procedures, follow-ups, prescriptions, management steps, and `ambientSoap?.plan?.content`.

---

### Step 10: Autosave & Legal Chart Attestation
* **Autosave (10-second debounce):**
  * [`src/pages/consultationWorkspace/index.tsx:L765-L796`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/pages/consultationWorkspace/index.tsx#L765-L796) sends `PUT /api/clinical/encounters/:id/notes`.
  * [`backend/src/modules/clinical/encounters/encounters.service.ts:L404-L454`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/modules/clinical/encounters/encounters.service.ts#L404-L454) upserts `clinical_notes`:
    - `ambient_transcript` = `COALESCE(ambientTx, ambient_transcript)`
    - `subjective`, `objective`, `assessment`, `plan`, `manual_narrative`
* **Final Attestation:**
  * Clinician opens [`FinalizeModal.tsx`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/components/consultation/FinalizeModal.tsx) to review the synthesized SOAP note.
  * Clicking "Sign & Attest" calls `POST /api/clinical/encounters/:id/sign`.
  * Backend sets `clinical_notes.is_signed = TRUE`, `signed_at = NOW()`, permanently locking the clinical note against future modifications.

---

## 3. Data Schema & Model Reference

### PostgreSQL Table: `clinical_notes`
Defined in [`backend/src/modules/clinical/pgschema/clinical-notes.pgschema.ts`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/modules/clinical/pgschema/clinical-notes.pgschema.ts#L21-L42):

```typescript
export const clinical_notes = pgTable("clinical_notes", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  encounter_id: uuid().notNull(),
  patient_id: uuid().notNull(),
  author_id: uuid().notNull(),
  note_type: text().default('progress').notNull(),
  subjective: text(),
  objective: text(),
  assessment: text(),
  plan: text(),
  is_signed: boolean().default(false),
  signed_at: timestamp({ withTimezone: true, mode: 'string' }),
  ambient_transcript: text(),
  manual_narrative: text(),
  subjective_confidence: text().default('low'),
  objective_confidence: text().default('low'),
  assessment_confidence: text().default('low'),
  plan_confidence: text().default('low'),
  created_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow().notNull(),
  updated_at: timestamp({ withTimezone: true, mode: 'string' }).defaultNow().notNull(),
  selected_plan_items: jsonb().default([]),
});
```

### TypeScript Types: `AmbientNotesResult` & `TranscriptSegment`
Defined in [`src/types/flowmd.ts:L207-L220`](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/src/types/flowmd.ts#L207-L220):

```typescript
export interface TranscriptSegment {
  role: 'Doctor' | 'Patient';
  text: string;
}

export interface SOAPSegment {
  content: string;
  confidence: 'high' | 'medium' | 'low';
  approved: boolean;
}

export interface AmbientNotesResult {
  narrative: string;
  subjective: SOAPSegment;
  objective: SOAPSegment;
  assessment: SOAPSegment;
  plan: SOAPSegment;
  medications: Medication[];
}
```
