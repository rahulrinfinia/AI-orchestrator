# Mitra AI Scribe — System architecture & database

**Repo:** `mitra-ai-scribe`  
**Companion:** [mitra-extension-architecture-for-llm.md](./mitra-extension-architecture-for-llm.md) (extension ↔ EHR paste flow)

---

## Where are the diagrams?

| What | Section | Format |
|------|---------|--------|
| **Main system (recommended)** | **§0 below** | ASCII — works everywhere |
| Who talks to whom | §1 | Mermaid flowchart |
| Extension + backend modules | §2 | Mermaid |
| **Fastify API internals** | **§2A** | ASCII + module table |
| **STT + LLM outbound HTTP** | **§2B** | Mermaid + call table |
| Visit status lifecycle | §3 | Mermaid state |
| Record → draft sequence | §4 | Mermaid sequence |
| **Pipeline + AI call detail** | **§4B** | Mermaid sequence |
| EHR insert sequence | §5 | Mermaid sequence |
| Database ER | §6 | Mermaid ER |
| Draft text vs insert vs audit | §8 | Mermaid flowchart |

**File path (this doc):**  
`reports/features/mitra-ai-scribe/mitra-system-architecture.md`

**Diagram (same infographic look as before — content updated only):**  
![Mitra system architecture](./mitra-system-architecture.jpg)  

| File | Use |
|------|-----|
| **`mitra-system-architecture.jpg`** | **Main slide** — pretty layout (open in Preview) |
| `mitra-system-architecture.png` | Same image for Markdown preview |

Updates on this art: **Mitra Fastify API** title only (no port/modules); **Panel↔EHR** read patient + insert note; **AI Gateway** with models (STT `qwen/qwen3-asr-1.7b`, chat `google/gemma-4-31b-it` ×2) and **3 request + 3 response** arrows.

`mitra-system-architecture.svg` = optional technical export (wireframe); not the primary look.

**If Mermaid looks broken or cramped:** use **§0 ASCII** first. In Cursor: open this file → **Markdown Preview** (`Cmd+Shift+V`). Or paste a ` ```mermaid ` block into [mermaid.live](https://mermaid.live). GitHub preview sometimes squashes wide `flowchart LR` diagrams — §1 uses top-down layout for that reason.

---

## 0. Master system diagram (ASCII)

Always readable — same story as §1–§5.

```text
                         ┌─────────────────────────────────────────┐
                         │           DOCTOR BROWSER                 │
                         │  ┌─────────────┐    ┌─────────────────┐ │
                         │  │ Side panel  │    │ EHR chart tab   │ │
                         │  │ React UI    │    │ HMIS or :5180   │ │
                         │  │ mic review  │    │ mock SOAP page  │ │
                         │  └──────┬──────┘    └────────▲────────┘ │
                         │         │                      │         │
                         │         │ chrome.scripting     │ DOM only│
                         │         ▼                      │         │
                         │  ┌─────────────┐    inject ────┴─────────┐ │
                         │  │ Extension   │    ehr-page-kit.js      │ │
                         │  │ service wrk │─────────────────────────┘ │
                         │  └──────┬──────┘                           │
                         └─────────┼──────────────────────────────────┘
                                   │ HTTPS (Bearer / auth)
                                   │ sessions, drafts, audio, audit
                                   ▼
              ┌────────────────────────────────────────────────────────┐
              │ MITRA STACK (localhost:3010 dev)                        │
              │  Fastify API ──┬── PostgreSQL (scribe_sessions, drafts) │
              │                ├── Redis (auth + rate limit)              │
              │                └── MinIO/S3 (audio blobs)                 │
              │                                                         │
              │  After audio upload, API server calls (outbound HTTPS):   │
              │    1) POST {AI_STT_BASE}/audio/transcriptions  (STT)    │
              │    2) POST {AI_API_BASE}/chat/completions  (labeling)   │
              │    3) POST {AI_API_BASE}/chat/completions  (SOAP JSON)  │
              │  Default base: Token Factory OpenAI-compatible :443/v1  │
              └────────────────────────────────────────────────────────┘

  Note text path:  Postgres scribe_drafts ──GET──► panel ──script──► EHR field
  EHR insert API:  POST ehr-insert ──► auth_audit_events only (not HMIS DB)
```

---

## 1. System context (who talks to whom)

```mermaid
flowchart TB
  subgraph browser["Doctor browser"]
    direction TB
    Panel["Side panel React"]
    SW["Service worker"]
    Kit["Page kit in EHR tab"]
    Panel --> SW --> Kit
  end

  subgraph mitra["Mitra stack"]
    direction TB
    API["Fastify API :3010"]
    PG[("PostgreSQL")]
    Redis[("Redis")]
    S3[("MinIO audio")]
    API --> PG
    API --> Redis
    API --> S3
  end

  subgraph ai["AI gateway OpenAI-compatible"]
    STT["POST /audio/transcriptions"]
    Chat["POST /chat/completions x2"]
  end

  EHR["EHR tab HMIS or mock :5180"]

  Panel -->|"REST Bearer"| API
  API -->|"multipart audio"| STT
  API -->|"JSON prompts"| Chat
  Kit -->|"DOM only"| EHR
```

| Actor | Role |
|--------|------|
| **Chrome extension** | UI, mic, tab scripting; **no** EHR backend calls |
| **Mitra API** | Auth, sessions, pipeline, drafts, audit |
| **PostgreSQL** | Users, orgs, scribe sessions, drafts, ICD catalog |
| **Redis** | Rate limiting / app deps (health checks) |
| **Object storage** | Consultation audio blobs |
| **AI gateway** | OpenAI-compatible HTTP (default **Token Factory** `AI_API_BASE_URL`); STT + chat completions — see **§2B** |
| **EHR tab** | Passive DOM target for insert; separate login |

---

## 2. Container view (monolith backend + extension)

```mermaid
flowchart TB
  subgraph ext [extension/]
    UI[features: auth recording drafts]
    EHR[ehr: insert-at-cursor insert-all]
    BR[browser: ehr-page-kit tabs]
    CS[content: ehr-page-kit.js]
    UI --> EHR --> BR --> CS
  end

  subgraph api [backend/src/]
    Auth[plugins/auth Better Auth]
    SESS[modules/sessions]
    DRAFT[modules/drafts]
    PIPE[modules/pipeline]
    ICD[modules/icd]
    ME[modules/me]
    Auth --> SESS
    SESS --> PIPE
    SESS --> DRAFT
    PIPE --> ICD
  end

  ext -->|/v1/sessions /api/auth| api
```

**Main API route groups**

| Prefix | Module | Purpose |
|--------|--------|---------|
| `/api/auth/*` | Better Auth | Sign-in, session cookie |
| `/v1/me` | me | Profile, org date format |
| `/v1/sessions` | sessions | Create, audio upload, approve, copied, ehr-insert audit, diagnoses |
| `/v1/drafts/:id` | drafts | PATCH section text (review edits) |
| `/health`, `/ready`, `/metrics` | shared | Ops |

---

## 2A. Mitra Fastify API (what runs on `:3010`)

Single **Node monolith** — one process, modular folders under `backend/src/`.

```text
HTTP request
    │
    ▼
build-app.ts  ── helmet, cors, multipart, rate-limit, metrics hook
    │
    ├── /api/auth/*     auth plugin (Better Auth → Postgres + Redis secondary storage)
    ├── /v1/me          authenticate → me.controller
    ├── /v1/sessions/*  authenticate → sessions.controller → sessions.service
    ├── /v1/drafts/*    authenticate → drafts.controller
    ├── /health /ready /metrics
    │
    └── deps (shared/deps.ts): pg Pool, Drizzle db, Redis, S3AudioStorage
```

| Layer | Path | Responsibility |
|--------|------|----------------|
| **Entry** | `server.ts`, `build-app.ts` | Listen, plugins, route registration |
| **Auth** | `plugins/auth.ts`, `middleware/authenticate.ts` | Bearer/cookie → `req.auth` (userId, organizationId) |
| **Sessions** | `modules/sessions/*` | Create visit, **upload audio**, GET session, approve, diagnoses, ehr-insert audit |
| **Pipeline** | `modules/pipeline/*` | **Async** `runPipeline` after upload (not a public route) |
| **Drafts** | `modules/drafts/*` | PUT `final_text` + version (review edits) |
| **ICD** | `modules/icd/*` | Validate/enrich diagnosis codes from `icd_codes` |
| **AI clients** | `shared/ai/whisper.ts`, `shared/ai/gemini.ts` | Outbound `fetch` to STT + chat endpoints |
| **Storage** | `shared/storage/s3-audio-storage.ts` | Audio put/get (MinIO in dev) |

**Extension-facing flow (authenticated):**

| Step | HTTP | Handler effect |
|------|------|----------------|
| Sign in | `POST /api/auth/sign-in/email` | Better Auth → `sessions` row + token |
| Start visit | `POST /v1/sessions` | Insert `scribe_sessions` (`recording`) |
| End recording | `POST /v1/sessions/:id/audio` | Put blob S3 → `uploaded` → **`void runPipeline(...)`** (background) |
| Wait for draft | `GET /v1/sessions/:id` (poll) | Reads status + drafts when `ready` |
| Edit section | `PUT /v1/drafts/:id` | Updates `scribe_drafts.final_text` |
| Finish review | `POST /v1/sessions/:id/approve` | `approved` |
| EHR insert log | `POST /v1/sessions/:id/ehr-insert` | Audit only |

Pipeline runs **inside the API process** (fire-and-forget after upload). Extension never calls STT/LLM directly — only Mitra API.

---

## 2B. AI pipeline — STT + LLM (outbound calls)

**Config** (`backend/src/config/env.ts`, `shared/ai/config.ts`):

| Env var | Purpose | Default / fallback |
|---------|---------|-------------------|
| `AI_API_BASE_URL` | Chat completions base | `https://api.tokenfactory.iamsaif.ai/v1` |
| `AI_API_KEY` | Bearer for chat (and STT if no override) | required for pipeline |
| `AI_FAST_MODEL` | **Labeling (2)** + **SOAP (3)** | `google/gemma-4-31b-it` |
| `AI_STT_BASE_URL` | STT base | falls back to `AI_API_BASE_URL` |
| `AI_STT_API_KEY` | STT Bearer | falls back to `AI_API_KEY` |
| `AI_STT_MODEL` | **STT (1)** | `qwen/qwen3-asr-1.7b` |

**Browser ↔ EHR (extension only, not Mitra API):** Side panel **reads** patient context from chart tab DOM (`readPatientOnTab` / page kit) and **writes** approved draft text into chart fields (insert / insert-all). That data does not go through `POST /v1/sessions` except patient JSON stored at record start.

**Code path:** `sessions.service` upload → `pipeline.service.runPipeline` → stages below.

```mermaid
flowchart TB
  Upload["POST /sessions/:id/audio"]
  S3[("MinIO get/put audio")]
  Pipe["runPipeline pipeline.service"]
  STTsvc["stt.service transcribeAudio"]
  Whisper["whisper.ts fetch STT"]
  Label["labeling.service labelSpeakers"]
  Soap["scribe.service generateSoapDraft"]
  Gemini["gemini.ts callAI chat/completions"]
  ICD["icd.service normalizeDiagnoses"]
  DB[("PostgreSQL")]

  Upload --> S3
  Upload --> Pipe
  Pipe --> STTsvc --> Whisper
  Whisper -->|"rawTranscript + segments"| Pipe
  Pipe --> Label --> Gemini
  Pipe --> Soap --> Gemini
  Soap --> ICD --> DB
  Pipe --> DB
```

### Outbound HTTP (exact shapes)

| Stage | When `status` | Caller | External HTTP | Request body (summary) | Response used |
|-------|----------------|--------|---------------|------------------------|---------------|
| **1 STT** | → `transcribing` | `transcribeWhisper` | `POST {AI_STT_BASE_URL}/audio/transcriptions` | `multipart`: `file`, `model`, `response_format` | `text`, optional `segments`, `duration` |
| **2 Labeling** | → `labeling` | `labelSpeakers` → `callAI` | `POST {AI_API_BASE_URL}/chat/completions` | OpenAI chat JSON; system + user prompt; **`response_format: json_object`** | JSON array of `{speaker, text}` → `diarized_transcript` |
| **3 SOAP** | → `drafting` | `generateSoapDraft` → `callAI` | `POST {AI_API_BASE_URL}/chat/completions` | SOAP system prompt + transcript + ICD hint; JSON mode | Parses subjective…medications, `extractedEntities` → diagnoses |
| **4 Persist** | → `ready` | `pipeline.service` | *(none)* | — | Insert `scribe_drafts`, update session + ICD normalize |

**STT details:** 60s timeout (`STT_TIMEOUT_MS`). On gateway failure, may fall back to client-provided `rawTranscript` on session if long enough (`stt.service.ts`).

**LLM details:** `temperature: 0.2`, `max_tokens: 4096`. Labeling failure → heuristic diarization from Whisper segments. SOAP failure → session `failed` at stage `drafting`.

**PHI:** Transcript/audio sent to configured AI gateway; **not** logged in app logs (redaction policy). Models/prompt versions stored on session: `modelVersion`, `promptVersion`, `labelingPromptVersion`.

```mermaid
flowchart LR
  subgraph ext["Extension"]
    E1["Mic webm"]
  end
  subgraph mitra["Mitra API"]
    M1["POST audio"]
    M2["runPipeline"]
  end
  subgraph tf["Token Factory compatible v1"]
    T1["/audio/transcriptions"]
    T2["/chat/completions labeling"]
    T3["/chat/completions SOAP"]
  end
  subgraph data["Data"]
    D1[("S3 audio")]
    D2[("Postgres drafts")]
  end

  E1 --> M1 --> D1
  M1 --> M2
  M2 --> T1
  M2 --> T2
  M2 --> T3
  M2 --> D2
```

---

## 3. Scribe session lifecycle (data + status)

```mermaid
stateDiagram-v2
  [*] --> recording: POST session + consent
  recording --> uploaded: audio POST
  uploaded --> transcribing: pipeline start
  transcribing --> labeling: STT done
  labeling --> drafting: diarization done
  drafting --> ready: SOAP + drafts saved
  ready --> approved: Finish review
  approved --> ready: edit draft/diagnoses reverts approval
  recording --> cancelled: cancel
  uploaded --> failed: pipeline error
  transcribing --> failed
  labeling --> failed
  drafting --> failed
```

**Pipeline stages** (`pipeline.service.ts`): download audio from S3 → **STT** → **speaker labeling** → **SOAP LLM** → write `scribe_drafts` + `diagnoses` on session → `status = ready`.

---

## 4. Sequence — record to draft (Mitra API only)

```mermaid
sequenceDiagram
  participant P as Side panel
  participant A as Mitra API
  participant S3 as MinIO
  participant AI as AI APIs
  participant DB as PostgreSQL

  P->>A: POST /v1/sessions (consent, patientContext)
  A->>DB: scribe_sessions insert
  P->>A: POST .../audio (multipart)
  A->>S3: put object
  A->>DB: status uploaded
  A->>AI: STT + label + SOAP async
  AI-->>A: transcript + JSON
  A->>DB: drafts + diagnoses + ready
  P->>A: GET session + drafts poll
  A->>DB: read
  A-->>P: SOAP sections + diagnoses
```

---

## 4B. Sequence — pipeline + AI calls (server-side only)

```mermaid
sequenceDiagram
  participant Ext as Extension
  participant API as Mitra Fastify
  participant S3 as MinIO S3
  participant STT as AI STT endpoint
  participant LLM as AI chat endpoint
  participant DB as PostgreSQL

  Ext->>API: POST /v1/sessions/:id/audio multipart
  API->>S3: putObject audio key
  API->>DB: status uploaded
  API-->>Ext: 200 session uploaded
  Note over API: void runPipeline async

  API->>S3: getObject buffer
  API->>DB: status transcribing
  API->>STT: POST /audio/transcriptions Bearer file model
  STT-->>API: text segments
  API->>DB: raw_transcript

  API->>DB: status labeling
  API->>LLM: POST /chat/completions labeling JSON
  LLM-->>API: speaker labeled segments
  API->>DB: diarized_transcript

  API->>DB: status drafting
  API->>LLM: POST /chat/completions SOAP JSON
  LLM-->>API: SOAP sections diagnoses
  API->>DB: icd normalize diagnoses
  API->>DB: insert scribe_drafts status ready

  Ext->>API: GET /v1/sessions/:id
  API->>DB: read drafts
  API-->>Ext: ready + drafts
```

---

## 5. Sequence — insert text into EHR (browser only for note body)

```mermaid
sequenceDiagram
  participant P as Side panel
  participant A as Mitra API
  participant SW as Service worker
  participant K as Page kit in EHR tab
  participant DOM as EHR input field

  Note over P: draft text already in panel from API
  P->>A: POST ehr-insert attempt audit
  P->>SW: fillOnTabFrame tabId text
  SW->>K: executeScript args text mode
  K->>DOM: write value + input events
  K->>DOM: read-back verify
  K-->>SW: ok + previousValue
  SW-->>P: Filled
  P->>A: POST ehr-insert verified audit
  Note over A: audit has section names counts not note text
  Note over DOM: HMIS autosave is separate
```

---

## 6. Entity-relationship (database)

```mermaid
erDiagram
  organizations ||--o{ users : has
  organizations ||--o{ scribe_sessions : owns
  users ||--o{ scribe_sessions : creates
  scribe_sessions ||--|{ scribe_drafts : sections
  organizations {
    uuid id
    text name
    text icd_version
  }
  users {
    text id
    text email
    uuid organization_id
  }
  scribe_sessions {
    uuid id
    text status
    jsonb patient_context
    jsonb diagnoses
    text audio_object_key
  }
  scribe_drafts {
    uuid id
    uuid session_id
    text section
    text final_text
  }
  icd_codes {
    text version
    text code
    text description
  }
  auth_audit_events {
    uuid id
    text event_type
    text resource_ref
  }
```

**Auth tables (Better Auth, same DB):** `accounts` (password), `sessions` (**login** token — not `scribe_sessions`), `verifications` (OTP). **`icd_codes`** is lookup-only (no FK line to org; matched by org `icd_version` in app code).

**ASCII DB sketch (10 tables):**

```text
organizations ── users ── accounts / sessions(login) / verifications
     │
     ├── scribe_sessions ── scribe_drafts (1 visit, many sections)
     │
icd_codes (catalog)          auth_audit_events (event log)
drizzle_migrations (tooling)
```

---

## 7. Table reference

### `organizations`

| Column | Meaning |
|--------|---------|
| `id` | Tenant / clinic |
| `name` | Display name |
| `icd_system`, `icd_version` | Catalog for diagnosis validation (e.g. FY2024) |
| `date_format` | Org default for DOB display (e.g. `DD/MM/YYYY`) |

### `users` (+ Better Auth `accounts`, `sessions`)

Doctor login. `users.organization_id` → scribe data scoped to org.

### `scribe_sessions` (one **visit** / recording)

| Column | Meaning |
|--------|---------|
| `id` | Session UUID (extension uses this everywhere) |
| `organization_id`, `user_id` | Ownership |
| `status` | `recording` → … → `ready` → `approved` / `failed` / `cancelled` |
| `consent_*` | Verbal consent capture metadata |
| `patient_label` | Optional short label |
| `patient_context` | **JSON** — confirmed patient at record start (PHI) |
| `diagnoses` | **JSON array** — structured diagnosis rows (PHI) |
| `audio_object_key` | S3 key for recording |
| `raw_transcript`, `diarized_transcript` | **JSON** segments after pipeline |
| `allergy_warnings` | **JSON** from LLM |
| `approved_by`, `approved_at` | After **Finish review** |
| `failed_stage`, `error_message` | Pipeline failure |

**`patient_context` JSON (typical)**

```json
{
  "identifier": "00127834",
  "identifierLabel": "MRN",
  "displayName": "SHARMA, PRIYA",
  "dateOfBirth": "1992-07-22",
  "source": "manual | ehr_scrape"
}
```

**`diagnoses[]` JSON (typical stored shape)**

```json
[
  {
    "condition": "Acute viral URI",
    "certainty": "suspected",
    "icd10Code": "J069",
    "notes": "optional"
  }
]
```

API responses may **enrich** with `description`, `icd10Display`, `isBillable`, warnings (from `icd_codes` table — not duplicated in JSON blob for every field).

### `scribe_drafts` (SOAP sections)

| Column | Meaning |
|--------|---------|
| `session_id` + `section` | **Unique** per session (`subjective`, `objective`, `assessment`, `plan`, `medications`, …) |
| `ai_text` | Model output |
| `final_text` | Doctor edit (effective text for copy/insert) |
| `is_not_discussed` | Section skipped in visit |
| `confidence`, `ai_key_points` | Review metadata |
| `version` | Optimistic edit tracking |

### `icd_codes`

Reference catalog: `(version, code)` → description, billable flag. Used when validating pipeline and PATCH diagnoses.

### `auth_audit_events`

**All** scribe audit (session created, pipeline, approve, copy, **ehr_insert_***, diagnoses edited). `resource_ref` often `session:{id};section=…` or insert-all counts — **no draft body**.

---

## 8. Extension ↔ API ↔ EHR (one picture)

```mermaid
flowchart TB
  DB[("scribe_drafts.final_text")]
  Panel["Panel state"]
  Script["executeScript + page kit"]
  Field["EHR DOM field"]
  Audit[("auth_audit_events")]

  DB -->|"GET session"| Panel
  Panel -->|"note text in memory"| Script
  Script --> Field
  Panel -->|"POST ehr-insert no body text"| Audit
```

---

## 9. Local deployment (typical dev)

| Service | Port | Notes |
|---------|------|--------|
| Mitra API | 3010 | Docker `mitra-api` or `npm run dev` |
| Postgres | 5446 | `mitra` DB |
| Redis | 6390 | |
| MinIO | 7490 | Audio bucket |
| Mock EHR | 5180 | `npx serve mock-ehr` |
| HMIS (optional) | 8080 | Separate product — not Mitra DB |

Extension build: `extension/dist/chromium` → load unpacked. API base default `http://localhost:3010`.

---

## 10. Boundaries (important for HMIS)

| Question | Answer |
|----------|--------|
| Does Mitra DB store HMIS encounter id? | **No** (today) |
| Does insert write to HMIS Postgres? | **No** — DOM only |
| Same auth as HMIS? | **No** — Mitra Better Auth vs HMIS cookie |
| ICD in Mitra vs HMIS | Separate catalogs unless you sync org config |

HMIS **in-app ambient** is a different integration path (HMIS API + encounter model).

---

## 11. Migrations index

| Migration | Topic |
|-----------|--------|
| `0000_bootstrap` | Base |
| `0001_auth_organization_audit` | Auth tables, orgs, audit |
| `0002_scribe_sessions` | Visits |
| `0003_scribe_pipeline` | Transcript + drafts |
| `0004_draft_review` | Approve columns, draft version |
| `0005_draft_key_points` | Key points JSON |
| `0006_session_patient_context` | `patient_context` |
| `0007_session_diagnoses` | `diagnoses` |
| `0008_icd10cm` | `icd_codes` |
| `0009_org_icd_settings` | Org ICD columns |
| `0010_org_date_format` | Org date format |

Source of truth for columns: `backend/src/db/schema/*.ts`.

---

## 12. One-paragraph summary

**Mitra AI Scribe** stores **audio**, **transcripts**, **SOAP drafts**, and **diagnoses** in **PostgreSQL** under **`scribe_sessions`** / **`scribe_drafts`**, with **ICD validation** against **`icd_codes`**. The **Chrome extension** drives recording and review via **REST**; putting text into an **EHR** uses an injected **page kit** and **`chrome.scripting.executeScript`** (note text stays in the browser except for **audit events** in **`auth_audit_events`**). It is **not** coupled to HMIS encounter schema unless you build a separate integration.
