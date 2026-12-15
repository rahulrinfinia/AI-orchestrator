# FlowMD Browser Extension — Architecture & Implementation Analysis

**Status:** Analysis only — **no implementation** in monolith  
**Repo decision (2026-09):** Scribe product = **two repos** — **`flowmd-scribe`** (extension) + **`flowmd-scribe-api`** (backend). Extension must **not** depend on HMIS monolith long-term; dogfood may proxy to `his-global-south` from scribe-api. See [`separate-repo-extraction.md`](separate-repo-extraction.md). Working copies: `projects/flowmd-scribe/`, `projects/flowmd-scribe-api/`.  
**Codebase verified:** `projects/his-global-south` (ambient v2 on feature branches e.g. `feat/ambient-notes`, `browser-extension-ambient`)  
**Reference doc:** `projects/his-global-south/docs/AMBIENT-NOTES-ARCHITECTURE.md`

---

## A. Current FlowMD architecture

### Repository layout (modular monolith)

```text
his-global-south/
├── src/                    # React + Vite frontend (HMIS UI)
├── backend/src/            # Fastify API
│   ├── build-app.ts        # CORS, plugins, module registration
│   ├── plugins/auth.ts     # Better Auth
│   ├── middleware/         # authenticate, scopeToOrg, RBAC prehandlers
│   ├── modules/            # clinical, frontdesk, rcm, platform, …
│   └── shared/ai/          # whisper, gemini/callAI
├── backend/src/db/         # migrations, Drizzle/pgschema
├── docs/                   # incl. AMBIENT-NOTES-ARCHITECTURE.md
├── e2e/
├── deploy/
└── (no browser-extension/ today)
```

### Frontend

- SPA: React, TanStack patterns, `@/integrations/api/client` with **`credentials: 'include'`** (Better Auth session cookie).
- Clinical UX: `src/pages/consultationWorkspace/` orchestrates tabs, autosave, sign.
- Ambient UI: `src/components/ambient/*`, hooks in `src/hooks/`.

### Backend

- Fastify app registers **`clinicalPlugin`** → ambient routes at `/api/clinical/ambient` and alias `/api/ambient`.
- Auth chain for ambient: **`withOrgAuth`** = `authenticate` → `scopeToOrg` → `rejectSuspendedHospital`.
- Data: PostgreSQL; audio in MinIO or local disk (`ambient.storage.ts`).

### Deployment

- Dev: `docker-compose.dev.yml` (API :3001, UI :8080).
- CORS: `FRONTEND_URL` + `CORS_DEV_ORIGINS` in `backend/src/config/constants.ts`, `credentials: true` (`build-app.ts`).

### Extension-related code today

**None.** No `manifest.json` (extension), no content scripts. Branch name `browser-extension-ambient` is aspirational; only in-app ambient v2 exists.

---

## B. Existing Ambient Scribe flow (verified call chain)

### Modes

| Mode | Trigger | Pipeline |
|------|---------|----------|
| **v2 (default)** | `AMBIENT_MODE` ≠ `legacy` | Full session + upload + async pipeline |
| **Legacy** | `VITE_AMBIENT_MODE=legacy` | Web Speech → `POST /api/ai/clinical` `action: ambient-notes` (403 when v2) |

Below is **v2** — what the extension should reuse.

### End-to-end (happy path)

```text
AmbientConsentModal / PatientHeader
        ↓
useAmbientScribe({ encounterId })          src/hooks/useAmbientScribe.ts
        ↓
useAudioRecorder                           src/hooks/useAudioRecorder.ts
  (MediaRecorder + optional Web Speech client_transcript)
        ↓
ambient.service.ts                         src/services/ambient.service.ts
        ↓
REST (cookie auth)
        ↓
ambient.routes.ts → ambient.controller.ts  backend/src/modules/clinical/ambient/
        ↓
ambient.service.ts
  createSession → saveAudioAndStartPipeline → runPipeline()
        ↓
ambient-stt.service.ts → shared/ai/whisper.ts
ambient-labeling.service.ts → callAI (labeling.v1)
ambient-scribe.service.ts → fetchPatientContext + callAI (soap.v1)
        ↓
PostgreSQL: ambient_sessions, ambient_drafts
MinIO/disk: audio blob
        ↓
Poll GET /sessions/:id (2s in hook)
        ↓
AmbientDraftPanel — accept/edit/dismiss → PUT /drafts/:id
        ↓
ConsultationWorkspace — buildEffectiveSoap, applyAmbientEntities
        ↓
PUT /encounters/:id/notes, orders, Rx, … → sign with ambient_session_id
```

### Frontend file → function map

| Step | File | Key symbols |
|------|------|-------------|
| Integration | `src/pages/consultationWorkspace/index.tsx` | Wires `useAmbientScribe`, apply-all, sign |
| State machine | `src/hooks/useAmbientScribe.ts` | `startRecording`, `stopRecordingAndUpload`, polling, HITL |
| Audio | `src/hooks/useAudioRecorder.ts` | `MediaRecorder`, blob assembly |
| API client | `src/services/ambient.service.ts` | `createAmbientSession`, `uploadAmbientAudio`, `reviewAmbientDraft`, … |
| UI | `src/components/ambient/AmbientRecordingWidget.tsx` | Status/timer |
| UI | `src/components/ambient/AmbientDraftPanel.tsx` | Review |
| UI | `src/components/ambient/AmbientConsentModal.tsx` | Consent |
| Types | `src/types/ambient.ts` | DTOs (mirror backend) |
| Merge to chart | `src/pages/consultationWorkspace/utils/applyAmbientEntities.ts` | Structured entities → HMIS APIs |
| SOAP merge | `src/pages/consultationWorkspace/utils/buildEffectiveSoap.ts` | Accepted drafts → note text |

### Backend file → function map

| Step | File | Key symbols |
|------|------|-------------|
| Routes | `ambient.routes.ts` | `withOrgAuth` on all routes |
| Controller | `ambient.controller.ts` | `createSessionHandler`, `uploadAudioHandler`, `reviewDraftHandler`, … |
| Lifecycle | `ambient.service.ts` | `createSession`, `runPipeline`, `reviewDraft`, `mapSessionDto` |
| STT | `ambient-stt.service.ts` | `transcribeAudio` |
| Diarization | `ambient-labeling.service.ts` | `labelSpeakers` |
| Note gen | `ambient-scribe.service.ts` | `generateSoapDraft`, `fetchPatientContext` |
| Prompts | `prompts/soap.v1.ts`, `prompts/labeling.v1.ts` | JSON output shapes |
| Storage | `ambient.storage.ts` | `saveAudio`, `readAudio` |
| Schema | `ambient.schema.ts` | Request validation (body; limited response schemas) |
| DB | `pgschema/ambient-sessions.pgschema.ts`, `ambient-drafts.pgschema.ts` | Tables |

### API surface (reuse as-is where possible)

| Method | Path | Handler |
|--------|------|---------|
| GET | `/api/clinical/ambient/config` | `getConfigHandler` |
| POST | `/api/clinical/ambient/sessions` | `createSessionHandler` — **requires `encounter_id`** |
| GET | `/api/clinical/ambient/sessions/latest?encounter_id=` | `getLatestSessionHandler` |
| GET | `/api/clinical/ambient/sessions/:id` | `getSessionHandler` |
| POST | `/api/clinical/ambient/sessions/:id/audio` | multipart audio |
| POST | `/api/clinical/ambient/sessions/:id/cancel` \| `/retry` | |
| PUT | `/api/clinical/ambient/drafts/:id` | HITL `{ status: accepted \| edited \| dismissed }` |

### Persistence after scribe (FlowMD-only today)

Ambient **does not** write the legal chart by itself. The workspace:

- Merges accepted drafts into SOAP fields.
- **`applyAmbientEntities`** calls clinical module services (diagnoses, orders, prescriptions, vitals, visit plan).
- **Sign** persists `clinical_notes` + `ambient_session_id`.

**Extension path replaces** “apply to FlowMD workspace” with **“insert into external EHR”** — pipeline through `ready` + HITL stays the same.

---

## C. Patient + encounter context today

### Identifiers in the FlowMD stack

| Identifier | Where set | Used by ambient |
|------------|-----------|-----------------|
| **userId** | Better Auth session | `author_id` on session |
| **organizationId** | `profiles.organization_id` via `scopeToOrg` | All queries scoped |
| **profileId** | `profiles.id` | `recorded_by` in clinical writes |
| **encounterId** | UUID in `encounters` | **Required** for `createSession`; FK on `ambient_sessions` |
| **patientId** | From `encounters.patient_id` at session create | Stored on session; scribe context |
| **visitId** | On encounter row | Not required for ambient API |
| **MRN** | Patient registration (`patients` / identifiers) | Used in `fetchPatientContext`, not in session create |

### How context flows

1. UI resolves **`clinicalEncounterId`** from consultation route / visit workflow.
2. `POST /sessions` body: `{ encounter_id, consent_given, … }`.
3. `createSession` verifies encounter exists for org, loads `patient_id`, blocks if **`clinical_notes.is_signed`**.
4. `generateSoapDraft` → **`fetchPatientContext(patientId, encounterId)`** (allergies, conditions, vitals, intake from **FlowMD DB**).

### Gap for external EHR

- External hospital chart **does not** provide a FlowMD `encounter_id`.
- **Cannot call `createSession` today** without a row in `encounters`.
- Patient context for AI is **FlowMD-centric**; external-only patients have no allergies/intake unless added via a future bootstrap API or manual context payload.

**Required for extension (minimal backend addition, not a new backend):**

- **Option A (recommended phased):** `POST /api/clinical/ambient/sessions/extension` (or extend create body) with verified **external context** `{ ehrProfileId, externalPatientId, mrn, externalEncounterId, displayName, dob? }` + creates or links a **FlowMD scribe anchor** (lightweight encounter or extension-only session row) while reusing same pipeline tables.
- **Option B (dogfood):** Extension only used when doctor also has FlowMD encounter open (same UUID) — limited, not real external EHR.
- **Option C:** Pre-sync patient/visit into FlowMD via existing frontdesk APIs, then use normal `encounter_id` — heavy ops dependency.

Analysis recommends **Option A** in Phase 2 backend slice; Phase 1 can prove auth + recording against a **test encounter** in dev.

---

## D. What we can reuse vs what must be added

### Reuse (no duplication)

| Area | Reuse |
|------|--------|
| Ambient pipeline | `runPipeline`, STT, labeling, scribe, storage |
| Session/draft tables | `ambient_sessions`, `ambient_drafts` (possibly new columns for external refs) |
| HITL | `reviewDraft`, draft statuses |
| Auth | Better Auth + `withOrgAuth` |
| AI infra | `shared/ai/whisper.ts`, `callAI` |
| Types | `ambient.types.ts` / `src/types/ambient.ts` as contract reference |

### Add — extension (new package)

| Component | Purpose |
|-----------|---------|
| `browser-extension/` monorepo package | MV3 extension |
| Shared **`scribe-client`** | Subset of `ambient.service.ts` + types (no React) |
| Content scripts | EHR DOM, patient scrape |
| Background service worker | API calls, tab sync, verification |
| Side panel / popup UI | Consent, record, review, insert |
| **EHR adapters** | Pluggable per vendor |

### Add — backend (minimal, same Fastify app)

| Change | Why |
|--------|-----|
| CORS + Better Auth **`trustedOrigins`** for `chrome-extension://<id>` | Extension `fetch` with credentials |
| Extension session bootstrap API | External EHR without FlowMD encounter |
| Optional: **`patient_context` override** on session for scribe when FlowMD chart sparse | Safer drafts when no HMIS intake |
| Audit events table or log fields | `extension_insert`, `context_mismatch` |
| (Later) Response schemas on ambient routes | Contract stability for extension |

### Do **not** add

- Second backend / duplicate STT or LLM services
- New auth system
- Mitra-branded separate deploy (future only)

---

## E. Proposed architecture

```text
┌─────────────────────────────────────────────────────────────┐
│ External EHR (web)                                           │
│  patient chart fields, multi-page routes                     │
└───────────────────────────┬─────────────────────────────────┘
                            │ DOM (Tier 2) / FHIR (Tier 1 later)
┌───────────────────────────▼─────────────────────────────────┐
│ FlowMD Browser Extension                                       │
│  ┌─────────────┐  ┌──────────────┐  ┌─────────────────────┐ │
│  │ side panel  │  │ background   │  │ content + adapters  │ │
│  │ (scribe UI) │◄─┤ service worker│◄─┤ detect/fill/verify │ │
│  └──────┬──────┘  └──────┬───────┘  └─────────────────────┘ │
│         │ scribe-client  │                                     │
└─────────┼────────────────┼─────────────────────────────────┘
          │ credentials: include (Better Auth cookie)
          ▼
┌─────────────────────────────────────────────────────────────┐
│ Existing FlowMD Backend (:3001)                                │
│  Better Auth → withOrgAuth → /api/clinical/ambient/*         │
│  (+ thin extension bootstrap API when added)                   │
│  runPipeline → STT → LLM → ambient_drafts                    │
└─────────────────────────────────────────────────────────────┘
```

**Boundary name (practical, not over-abstracted):** **`scribe-client`** + existing REST = “Scribe Integration API”. No separate microservice.

---

## F. Extension ↔ backend contract

### Already implemented (extension can call when auth + encounter satisfied)

Conceptual mapping (snake_case on wire per FlowMD convention):

```text
ScribeSession      ↔ AmbientSessionDto
ClinicalDraft      ↔ AmbientDraftDto[] (sections: subjective…medications)
Transcript         ↔ rawTranscript + diarizedTranscript on session
ReviewStatus       ↔ draft.status + PUT /drafts/:id
PatientContext     ↔ patientId on session (+ future external_context)
EncounterContext   ↔ encounterId on session (+ future external refs)
IntegrationEvent   ↔ (new audit API — not present today)
```

### Canonical clinical document (already exists — reuse)

FlowMD already has a **rich structure**; do not invent a parallel JSON schema for Phase 1.

**Narrative (SOAP sections):**

- `AmbientDraftDto` per section: `aiText`, `finalText`, `status`, `confidence`, `isNotDiscussed`
- Sections: `subjective | objective | assessment | plan | medications`

**Structured extraction:**

- `AmbientExtractedEntities` on session (`ambient.types.ts`): diagnoses, orders, prescriptions, vitals, examFindings, followUp, referral, admission, symptoms, …

**Extension “canonical view” for EHR mapping:**

```text
Build from GET /sessions/:id when status=ready:
  drafts[] → map by section
  extractedEntities → adapter field mapping (medications → EHR “Treatment”, etc.)
```

Optional later: single **`GET /sessions/:id/clinical-document`** aggregator endpoint (convenience, not required day one).

### Proposed **new** endpoints (Phase 2 backend — minimal)

| Endpoint | Purpose |
|----------|---------|
| `POST /api/clinical/ambient/sessions/external` | Create session with external patient/encounter refs + consent; creates anchor |
| `POST /api/clinical/ambient/integration-events` | Audit: verify_pass, verify_fail, insert_attempt, insert_ok |
| `GET /api/clinical/ambient/extension-config` | Allowed EHR profiles, feature flags |

Until external session exists, extension dev uses normal **`encounter_id`** from a FlowMD test encounter.

---

## G. EHR adapter strategy

### Tier order (per your hierarchy)

1. **FHIR / SMART** — when hospital enables; prefer read patient + write DocumentReference or Composition. **Not Phase 1** unless target EHR is fixed and API available.
2. **DOM adapter** — **Phase 1 default** for first pilot EHR.
3. **Clipboard** — section-level copy; always available as fallback.

### Adapter interface (minimal, justified by multi-EHR need)

```typescript
// Conceptual — lives in browser-extension/src/adapters/types.ts
export type EhrAdapter = {
  id: string;
  detect(): boolean;  // URL + DOM fingerprint
  getPatientContext(): Promise<EhrPatientContext | null>;
  getEncounterContext(): Promise<EhrEncounterContext | null>;
  getPageKind(): 'history' | 'exam' | 'diagnosis' | 'medications' | 'unknown';
  canInsert(): boolean;
  insertSection(key: CanonicalSectionKey, text: string): Promise<InsertResult>;
  verifyInsertion?(key: CanonicalSectionKey, expected: string): Promise<boolean>;
};
```

**Mapping profile** (JSON per adapter): canonical section keys → selectors + input strategy (`value`, `InputEvent`, contenteditable, iframe).

**First adapter:** Pick **one real target EHR** (TBD) — adapter is mostly config + one quirk file.

**FlowMD as adapter:** Optional internal dogfood adapter targeting FlowMD consultation URLs for testing — clearly labeled `flowmd-hmis-dev`.

---

## H. Authentication & security

### Today

- **Better Auth** (`backend/src/plugins/auth.ts`), session cookie, 7-day expiry.
- API client: `credentials: 'include'` (`src/integrations/api/client.ts`).
- Org scope: every ambient call needs valid session + profile org.

### Extension requirements

1. **Login flow:** Popup opens FlowMD login page OR embedded form → session cookie set for API domain (`BETTER_AUTH_URL` / API host).
2. **CORS:** Add extension origin `chrome-extension://EXTENSION_ID` to:
   - `@fastify/cors` origin list (`build-app.ts`)
   - Better Auth `trustedOrigins` (if configured in auth plugin)
3. **Avoid** storing passwords in `chrome.storage`. Prefer **session cookie** on API domain only; extension checks session via `GET /api/.../me` or ambient config.
4. **Logout:** Clear session via Better Auth sign-out + wipe extension local state.
5. **RBAC:** Reuse org permissions; optional future `clinical:ambient:extension` permission — only if product requires gating beyond “has FlowMD account”.

### PHI in extension storage

| Data | Store in extension? |
|------|---------------------|
| Session cookie | Browser cookie jar (API domain), not extension storage |
| Audio blob | Memory until upload; then backend only |
| Transcript/draft | Prefer **fetch on demand** from API; cache in `chrome.storage.session` only during active review, **clear on complete** |
| EHR patient IDs | Session-scoped storage for verification tuple |
| Long-lived tokens | Avoid |

---

## I. Patient / encounter safety

### Verification tuple

```text
Mitra/FlowMD session:  { patientId, encounterId, externalPatientId?, mrn? }
EHR page (adapter):    { mrn, patientId, encounterId, name, dob? }
```

### Rules

| Case | Action |
|------|--------|
| Strong IDs match | Enable insert |
| IDs missing on EHR | Block auto-insert; show “confirm patient manually” |
| Conflict | **DO NOT INSERT**; require re-link or new session |
| Patient change (URL/DOM) | Re-run verify; pause insert |
| Tab switch | Background keeps session; content script re-validates on each page |

### Mapping to existing FlowMD

- FlowMD ambient trusts **encounter_id** because UI and API are one app.
- Extension must add **explicit verify step** before `insertSection` — not present in codebase today (new extension + audit API).

---

## J. Doctor-in-the-loop

### Existing FlowMD alignment

| Step | FlowMD today | Extension |
|------|--------------|-----------|
| Generate | Pipeline → drafts `pending` | Same |
| Review | Accept/edit/dismiss in panel | Same UI in side panel |
| Apply | `applyAmbientEntities` + note autosave | **Adapter insert** into EHR fields |
| Legal record | Doctor **signs** in FlowMD | Doctor **saves/signs in EHR** — extension must not click Submit/Sign |

**Hard rule:** No `form.submit()`, no automation of EHR sign buttons in default adapters.

---

## K. Risks / unknowns

| Risk | Notes |
|------|--------|
| **No target EHR named** | Cannot finalize selectors, iframe strategy, or ID scrape format |
| **`encounter_id` hard dependency** | Blocks real external workflow until bootstrap API shipped |
| **Sparse patient context** | AI quality drops without FlowMD allergies/intake; may need manual context or FHIR read |
| **CORS + cookie from extension** | Must be tested per browser; Firefox/Safari differ |
| **EHR CSP / shadow DOM** | May block content scripts |
| **Citrix / remote desktop** | Extension may not see DOM — clipboard only |
| **Regulatory** | Hospital BAA, consent recording policy — product/legal, not code |
| **Ambient route response schemas** | Extension clients lack formal OpenAPI response contracts today |

---

## L. Implementation plan (phased)

### Phase 0 — Architecture & approval (this document)

- Confirm target EHR for first adapter
- Approve bootstrap API shape + auth approach
- Hub: `prd/his-global-south/flowmd-browser-extension/`

### Phase 1 — Extension foundation (`browser-extension/`)

**Paths:**

```text
his-global-south/
└── browser-extension/
    ├── package.json
    ├── src/
    │   ├── core/           # scribe-client, types re-export from shared or copy
    │   ├── background/     # service worker
    │   ├── sidepanel/      # minimal UI shell
    │   └── auth/           # login helper
    └── manifests/
        └── manifest.chromium.json
```

- Chromium only (Chrome/Edge)
- Auth against existing Better Auth + CORS allowlist
- Side panel: config + “connected” state
- **No EHR insert yet** — optional record against **dev FlowMD encounter_id**

### Phase 2 — Scribe integration

- Port logic from `useAmbientScribe` + `useAudioRecorder` to extension UI (shared TS, no `@/` alias coupling)
- Call existing ambient REST end-to-end
- HITL draft review in side panel
- **Backend:** external session bootstrap + audit stub

### Phase 3 — EHR integration (first adapter)

- Content script + adapter v1
- Patient/encounter scrape + verify
- Single-page insert; then multi-page **fill plan** + `chrome.storage.session`
- Clipboard fallback per section

### Phase 4 — Safety & audit

- Mismatch UX, insert verification, integration events API
- PHI cleanup on session end

### Phase 5 — Browser expansion

- Firefox manifest variant
- Safari (separate track if needed)

### Phase 6 — Tier 1 FHIR (optional)

- SMART launch from extension or hospital SSO — only when customer EHR supports it

---

## Section 16 — Backend reuse table

| Capability | Existing implementation | Reuse? | Required change |
|------------|-------------------------|--------|-----------------|
| Authentication | `plugins/auth.ts`, `middleware/authenticate.ts` | **Yes** | CORS + trustedOrigins for extension |
| Org authorization | `scope-to-org.ts`, `withOrgAuth` | **Yes** | None |
| Ambient session | `ambient.service.ts` `createSession` | **Partial** | External encounter bootstrap |
| STT | `ambient-stt.service.ts`, `shared/ai/whisper.ts` | **Yes** | None |
| Diarization | `ambient-labeling.service.ts` | **Yes** | None |
| AI extraction / SOAP | `ambient-scribe.service.ts`, `soap.v1` | **Yes** | Optional context payload for non-FlowMD patients |
| Clinical document shape | `AmbientDraftDto`, `AmbientExtractedEntities` | **Yes** | EHR mapping in extension only |
| Patient context | `fetchPatientContext` in scribe service | **Partial** | Extension/FHIR supplement |
| Encounter association | FK `encounter_id` on sessions | **Partial** | Anchor model for external EHR |
| Persistence | `ambient_sessions`, `ambient_drafts` | **Yes** | Optional external_ref columns |
| Audit | PHI-safe logs in controller | **Partial** | Structured integration events |
| Apply to chart | `applyAmbientEntities.ts` | **No** (FlowMD UI) | Replace with EHR adapter |
| Sign / legal record | `encounters` sign flow | **No** | EHR doctor save |

---

## Future Mitra extraction boundary (Section 17)

| Keep FlowMD-specific | Extractable later as Mitra |
|----------------------|----------------------------|
| Consultation workspace, HMIS routes | `browser-extension/src/core/*` |
| `applyAmbientEntities`, billing, frontdesk | Adapter engine + mapping profiles |
| `encounters` / `clinical_notes` sign | Scribe session + draft API (renamed host) |
| Org model tied to HMIS tenant | Product tenant + EHR profile registry |

**Now:** Package extension + `scribe-client` with **no FlowMD UI imports**. Backend stays one Fastify app with a thin **extension-facing** route group.

---

## Approval gate

**Stop here.** No code changes until this analysis is approved and **target EHR** for Phase 3 is named.

Related: [`prd/mitra-ai-scribe/conceptual-architecture.md`](../../mitra-ai-scribe/conceptual-architecture.md) (long-term productization — not in scope for initial FlowMD extension build).
