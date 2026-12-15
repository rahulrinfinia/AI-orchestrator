# Mitra AI Scribe — Extension architecture (context for LLMs)

**Repo:** `mitra-ai-scribe` (extension + backend). **Branch reference:** `feat/ehr-insert-v2`.  
**Purpose of this doc:** Give ChatGPT (or any LLM) enough **accurate** context to reason about behavior, limits, and HMIS vs mock testing — not marketing.

---

## 1. What the product is

- **Mitra AI Scribe** = ambient documentation: record consultation → AI drafts SOAP (+ structured diagnoses) → human review → **copy** or **paste into an EHR web page**.
- **Chrome extension** = UI + browser capabilities (mic, tabs, scripting).
- **Mitra API** = auth, sessions, audio storage, STT/LLM pipeline, drafts, diagnoses, audit.
- **Not** an HMIS module. **Does not** call HMIS Global South (or any hospital) REST APIs to write encounters. EHR integration today is **DOM paste in an allowed browser tab**.

---

## 2. Physical architecture

```text
┌─────────────────────┐         HTTPS          ┌──────────────────────┐
│  Chrome side panel  │ ◄────────────────────► │  Mitra API           │
│  (React / Vite)     │   auth, sessions,      │  Fastify + Postgres  │
│                     │   drafts, approve,     │  + MinIO audio       │
│                     │   ehr-insert audit     │                      │
└──────────┬──────────┘                        └──────────────────────┘
           │
           │  chrome.runtime / tabs / scripting
           ▼
┌─────────────────────┐
│  Service worker     │  Pick clinical tab, inject kit, frame messaging
└──────────┬──────────┘
           │
           │  inject `content/ehr-page-kit.js` (ISOLATED world)
           ▼
┌─────────────────────┐
│  EHR browser tab    │  HMIS, mock `localhost:5180`, any https/http
│  (user must Allow   │  site once per origin (optional_host_permissions)
│   site access)      │
└─────────────────────┘
```

**Trust boundaries**

- PHI (audio, transcripts, drafts) lives in **Mitra** stack (session you created in extension).
- EHR tab uses **hospital login cookies** separately; extension only reads/writes DOM where permitted.

---

## 3. Extension building blocks

| Component | Path (typical) | Job |
|-----------|----------------|-----|
| Side panel UI | `extension/src/features/*`, `RecordingShell`, `DraftReviewPanel` | Login, record, review, Finish review, copy, insert UI |
| Service worker | `extension/src/background/service-worker.ts` | Lifecycle, chart tab memory, kit injection |
| Page kit (content script) | `extension/src/content/ehr-page-kit.entry.ts` → built `content/ehr-page-kit.js` | In-page: patient label scan, focus memory, fill, undo, `scanFields()` |
| Browser bridge | `extension/src/browser/ehr-page-kit.ts` | Panel/SW → `executeScript` / messaging to kit |
| EHR insert logic | `extension/src/ehr/insert-at-cursor.ts`, `insert-all.ts` | Permission, patient re-check, prepare/commit insert |
| Constants / matcher | `ehr-insert.constants.ts`, `ehr-insert-field-matcher.ts` | Section keys, keywords (EN + Arabic), audit event names |

**Manifest (Chromium):**

- Fixed permissions: `storage`, `sidePanel`, `tabs`, `scripting`, `windows`.
- **Host:** Mitra API (`localhost:3010`, etc.) + dev mock port `5180`.
- **Clinical sites:** `optional_host_permissions` → `https://*/*`, `http://localhost/*` — user grants per origin.

**UI surface:** Side panel opens on extension action (not legacy action popup). Recording should target **clinical tab** in normal browser window, not Mitra UI window.

---

## 4. User journeys (data flow)

### 4.1 Record → draft

1. Doctor signs in to **Mitra API** from panel (Better Auth; extension origin must be in `AUTH_TRUSTED_ORIGINS`).
2. **Patient for visit:** auto-read from focused chart tab **or** manual entry → stored on **session** (`patientContext`).
3. Mic capture → upload audio to Mitra → async **pipeline** (STT + LLM).
4. API stores **drafts** (subjective, objective, assessment, plan, …) and **`session.diagnoses`** (structured list from LLM `extractedEntities`, ICD validated against org catalog).
5. Panel polls until session `ready` → review UI.

### 4.2 Review → “Finish review”

- Doctor edits draft text and diagnosis rows (debounced PATCH).
- **Finish review** (formerly “Approve for copy”) → API `approved` status.
- Unlocks: **Copy entire note**, per-section copy, **Insert**, **Insert all into EHR**.
- Editing diagnoses after finish review **reverts** approved status (must finish review again).

### 4.3 Copy

- Clipboard from panel only; **full note** = SOAP sections in order, **does not** include diagnosis table lines.

### 4.4 Insert (EHR) — Method A

**Requires:** session `approved`, optional origin allowed, **patient on chart matches session**.

**Per-section insert:**

1. User **clicks inside** target field in EHR tab (kit remembers focus).
2. Panel **Insert** on section → `prepareEhrInsert` → inline confirm (patient + field label, replace/append).
3. Kit **fills** field in correct frame → **read-back** verify → audit `ehr_insert_*` with **section name only** (no note body in audit).
4. **Undo** restores previous value (panel-held snapshot; kit undo).

**Insert all:**

1. `scanFields()` on **current tab only** (inputs, textareas, contenteditable; labels from label/aria/placeholder/nearby headings; **never** sends field values to panel).
2. Keyword **matcher** assigns one field per SOAP section (subjective/objective/assessment/plan); weak match → Not matched.
3. Preview card → batch fill + undo all / per row.
4. **Assessment row text** = assessment draft + appended **formatted diagnosis lines** (not a separate insert-all row).
5. Audit `insert_all_attempt` / `insert_all_result` with counts + section names only.

**Separate button:** **Insert assessment diagnoses** → audit section `assessment_diagnoses`; pastes formatted ICD lines into **focused field** only (not HMIS ICD widget rows).

---

## 5. Patient matching (critical)

- **At recording:** patient on Mitra session (scrape or manual).
- **At insert:** kit reads MRN/UHID/ABHA/Patient ID + name + DOB from **DOM labels** (`detectPatient` in page kit).
- **`@mitra/patient-match`** compares normalized identifiers and DOB.
- **Mock EHR** uses explicit `MRN`, `Name`, `DOB` in `<dl>` — works well.
- **HMIS Global South** header shows name + `patientId` in spans **without** standard MRN/DOB labels → **auto-read often fails**; manual session patient + match at insert still possible if identifiers align.

---

## 6. What works where (honest matrix)

| Capability | Mock `localhost:5180` | HMIS `localhost:8080` encounter |
|------------|------------------------|----------------------------------|
| Record + drafts in Mitra | Yes | Yes (patient manual recommended) |
| Auto patient read from tab | Yes (dev may open demo tab) | Usually no |
| Finish review + copy | Yes | Yes |
| Per-section Insert (focused field) | Yes | Often yes (e.g. Subjective **Narrative Synthesis** contenteditable) |
| Insert all | Yes (labelled SOAP fields) | No / unreliable (UI is tabs, ICD, grids) |
| Insert assessment diagnoses → ICD panel | N/A (paste text only) | No (paste text only; does not create ICD rows) |
| Write HMIS encounter via API | No | No |

**HMIS in-app ambient scribe** (record inside monolith → `/api/clinical/ambient`) is a **different product path** — not this extension.

---

## 7. Backend touchpoints (extension API)

Base URL: `VITE_MITRA_API_BASE` or default `http://localhost:3010`.

- Auth: `/api/auth/…`
- Sessions: create, upload audio, approve, copied, **`/ehr-insert`** (section or insert-all audit bodies)
- Diagnoses: PATCH session diagnoses
- Drafts: GET/PATCH draft sections

Local dev: Docker `mitra-api` on 3010; extension build unchanged; `.env` not bundled in extension.

---

## 8. Testing shortcuts

- **No** `VITE_EHR_INSERT_DEV` on `feat/ehr-insert-v2` (dev fixture lives on other branch).
- Mock: `npx serve mock-ehr -l 5180` → `soap-chart-single.html`, `soap-chart-odd-labels.html`.
- Reload unpacked extension from `extension/dist/chromium` after each build.

---

## 9. Known UX / product decisions (v2 + follow-up commit)

- **Finish review** wording (not “Approve for copy”).
- **Add diagnosis** row removed from UI (empty row + auto-save caused flicker).
- Post-login **auto-read** patient from chart tab; local mock hint only on read failure.
- **Start recording** button uses Mitra orb icon.

---

## 10. One-line summary for LLMs

**Mitra extension is a side-panel client to Mitra’s scribe API; EHR “integration” is optional-origin content-script DOM fill, not hospital EMR APIs — full insert-all works on label-friendly mock pages, not on HMIS Global South’s structured consultation workspace without a dedicated adapter.**

---

## 11. Related docs in repo (human)

- `projects/mitra-ai-scribe/extension/docs/mock-ehr.md`
- `reports/features/mitra-ai-scribe/ehr-insert-v2-insert-all-report.md`
- `prd/his-global-south/flowmd-browser-extension/architecture-analysis.md` (HMIS vs separate scribe repos)
