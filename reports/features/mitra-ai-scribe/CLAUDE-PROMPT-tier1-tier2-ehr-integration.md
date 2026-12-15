# Copy-paste prompt for Claude — Mitra Tier 1 & Tier 2 EHR integration

Use everything below the `---` line as your message to Claude. Attach or paste repo paths if Claude has file access.

---

You are helping design (and optionally implement plans for) **production-grade EHR write-back** for **Mitra AI Scribe** — a **browser extension + Mitra API** product. Read this entire brief before answering.

## Non-negotiable product constraints

1. **Extension-only scribe** — Doctors use their **existing EHR web tab** + **Chrome side panel** (Mitra). We are **NOT** building a self-contained consultation/chart app inside HMIS (no in-app ambient workspace as the primary product).
2. **Mitra API** owns: auth, sessions, audio, STT/LLM pipeline, SOAP drafts, diagnoses on session, review/approve, audit.
3. **Copy/paste already exists** (Copy section, Copy full note) — treat as permanent fallback; do not re-solve clipboard.
4. **Current DOM insert exists** (page kit, Method A click+Insert, Insert all with keyword matcher) — works for mock EHR and some fields; **not** production-grade for arbitrary EHRs.

## Repo / stack (if you have access)

- Monorepo: `mitra-ai-scribe` under `projects/mitra-ai-scribe/`
- Extension: `extension/` — React side panel, `chrome.scripting`, `content/ehr-page-kit.js` (ISOLATED world)
- Key extension paths: `src/ehr/insert-at-cursor.ts`, `src/browser/ehr-page-kit.ts`, `src/content/ehr-page-kit.entry.ts`, `useEhrInsert`, `insert-all`
- Backend: Fastify Mitra API `:3010`, `/v1/sessions`, drafts, `ehr-insert` audit (section names, not note body)
- Mock test: `npx serve mock-ehr -l 5180` — `soap-chart-single.html` (includes same-origin iframe for Plan)
- Docs in hub: `reports/features/mitra-ai-scribe/mitra-extension-architecture-for-llm.md`, `mitra-system-architecture.md`
- FlowMD HMIS is a **separate** repo (`his-global-south`) — in-app ambient v2 is **reference only**, not our shipping path; extension may target FlowMD **as a browser tab** via DOM or future REST/FHIR via **Mitra API**.

## What works today (EHR write)

- **No hospital REST/FHIR** for note body — insert is **DOM typing** into input/textarea/contenteditable.
- Insert uses **`finalText ?? aiText`** per section — **NOT** `aiKeyPoints` bullets (bullets stored in Mitra DB for review UI only).
- Patient verify: DOM label scrape vs session `patientContext`; mismatch blocks insert.
- **Same-origin iframes**: supported via `allFrames` + `frameId`. **Cross-origin iframes**: cannot script/fill.
- Patient read for verify often **main frame only** — gap for banner in iframe.
- Insert all: S/O/A/P keyword match on **current tab only**; medications excluded from insert-all.

## Problem statement (#1)

Generic DOM insert + keyword Insert all is **not** enough for production “any EHR.” We need a clear path to scale **extension-only**:

- **Tier 2** — Versioned **EHR adapter profiles** (JSON + small code): `matchUrls`, `origins`, `fieldMap`, `patientScrape` (frame/selectors), `limits` (ICD skip/text-only, insertAll on/off). Same extension binary; config per EHR/version.
- **Tier 1** — **API / FHIR write** via **Mitra backend** (extension triggers Apply; doctor still in EHR tab for sign/review). SMART on FHIR and/or vendor REST (e.g. FlowMD encounter note APIs). DOM insert becomes fallback or disabled per org.

## Your task

Produce a **concrete, actionable deliverable** (choose based on my follow-up instruction, default = full package):

1. **Architecture** — Components in extension vs Mitra API vs hospital; sequence diagrams (text/mermaid) for Tier 2 and Tier 1 happy paths.
2. **Adapter spec** — JSON schema for Tier 2 profiles + one fully worked example (`mock-soap-v1`, `flowmd-encounter-v1` hypothetical).
3. **Tier 1 connector spec** — Auth (SMART OAuth vs service-to-service), token storage, idempotency, patient/encounter binding, mapping SOAP → FHIR DocumentReference or REST note payload; separate subsection for **FlowMD REST** as first connector (extension passes `encounterId` from URL/adapter).
4. **Org config model** — e.g. `ehrIntegrationMode`, `ehrProfileId`, `ehrConnectorId`, certified site list.
5. **Phased implementation plan** — Slices/PR order (engine first vs connector first), what to build in extension vs backend, testing strategy (mock :5180, staging).
6. **Explicit non-goals** — No self-contained HMIS scribe UI; no replacing Copy; no claiming Insert all works everywhere without adapter.
7. **Risks & ops** — Selector drift, cross-origin iframe, audit/PHI, enterprise Chrome policy.

## Output format preferences

- Use tables and numbered steps.
- Call out **decisions I must make** (e.g. Mitra API calls FlowMD with user cookie vs server-side service account).
- If implementing code, follow: arrow functions only, Mitra camelCase API wire format, Fastify response schemas — but **only if I ask for code** in a follow-up.
- Keep Tier 2 and Tier 1 clearly separated; show how they combine per org (`dom_with_api_fallback`).

## Optional follow-ups I may ask after your first answer

- Slice 1 tracer bullet PR list for `mitra-ai-scribe` only.
- PRD paragraph for sales (“Insert on certified sites; Copy everywhere; Apply where API enabled”).
- Compare Tier 1 FlowMD connector vs building adapter-only for FlowMD web encounter.

Start with the full package (sections 1–7) unless I narrowed the ask above.
