# EHR insert (E1) — page kit rebuild report

Date: 2026-09-29  
Repo: `projects/mitra-ai-scribe/extension`  
**Not pushed** (per request).

## Root cause of the old failure

The previous insert path stacked **four separate mechanisms** that all tried to remember “which field” and run fill logic:

1. ISOLATED field-bridge + session `storage.session` field ids  
2. MAIN-world focus tracker / `sessionStorage` field ids  
3. Service worker relay (`MITRA_INVOKE_PAGE_SCRIPT`) into insert-page / fill helpers  
4. Arm-and-click flow (`EhrInsertArmBanner`, arm session keys, field-picked messages)

They raced each other and the side panel:

- **Stale target**: global/session field memory often stayed on the first focused control (mock **Chief complaint** / Subjective React input) while the doctor clicked Objective, Assessment, Plan, or the Plan iframe. The confirm card showed the wrong label; fills went to the wrong control or failed read-back.  
- **Priming order**: scripting ran only after permission + relay paths succeeded, so early focus clicks were lost. Subjective “worked” because it was usually the first permitted path and a forgiving React input.  
- **Panel vs chart focus**: Insert click moved focus to the panel before prepare ran; without per-frame kit memory, probes fell back to stale ids.

## New design (implemented)

Single ISOLATED bundle **`content/ehr-page-kit.js`** (`window.__mitraKit`):

| API | Role |
|-----|------|
| `getTarget()` | Newest focus/pointer memory + `activeElement` fallback; label only (no values) |
| `readPatient()` | Method B patient scrape (top frame) |
| `fill(text, mode)` / `undo(prev)` | Framework-safe fill + read-back |
| `readRememberedValue()` | Confirm-card “field has content” |

**Panel → chart** uses only `src/browser/ehr-page-kit.ts` (`chrome.scripting` from the side panel context). No service worker relay.

**Prepare order fix**: resolve chart tab → **`requestOptionalOriginAccess` (user gesture on Insert)** → inject kit → `getTarget` across frames → patient match → confirm → fill in target frame.

**Removed**: arm banner, field-bridge, insert-page, focus-tracker bundles, SW insert relay, session field memory, `FIELD_SECTION_MISMATCH` blocking (confirm shows **target field label**; clinician decides).

## Files added

| Path | Purpose |
|------|---------|
| `src/content/ehr-page-kit.entry.ts` | Page kit IIFE |
| `src/browser/ehr-page-kit.ts` | Inject + injected func wrappers |
| `src/browser/__tests__/ehr-page-kit-injected-funcs.test.ts` | Self-contained injected `toString()` tests |
| `e2e/ehr-insert-kit.spec.ts` | Playwright E2E (mock `:5180` + API fixture) |
| `e2e/extension-context.ts`, `e2e/global-setup.ts` | Extension persistent context + build hook |
| `playwright.config.ts`, `vitest.config.ts` | Test runners |

## Files deleted

| Path |
|------|
| `src/content/ehr-field-bridge.entry.ts` |
| `src/content/ehr-insert-page.entry.ts` |
| `src/content/ehr-focus-tracker.entry.ts` |
| `src/browser/page-script-runner.ts` |
| `src/browser/ehr-field-session.ts` |
| `src/features/drafts/components/review/EhrInsertArmBanner.tsx` |

## Major files rewritten / simplified

- `src/features/drafts/hooks/useEhrInsert.ts` — direct Insert → prepare → confirm → commit (no arm)  
- `src/ehr/insert-at-cursor.ts` — kit-only prepare/commit/undo; permission before scripting  
- `src/browser/scripting.ts` — patient detect via kit only  
- `src/browser/register-focus-tracker.ts` — kit (+ optional dev page-bridge) priming  
- `src/background/service-worker.ts` — tab complete → kit inject; no message relay  
- `scripts/build.mjs` — builds `ehr-page-kit.js` + `ehr-page-bridge.js` only  
- `src/features/recording/RecordingShell.tsx` — dev fixture drafts visible before poll returns  

## Validation (local)

| Check | Result |
|-------|--------|
| `npm run lint` | Pass |
| `npm run typecheck` | Pass |
| `npm run build` | Pass |
| `npm run test` (vitest injected funcs) | **5/5 pass** |

## E2E (`npm run test:e2e`, mock `:5180`, API `:3010`, `VITE_EHR_INSERT_DEV=1` build)

| Case | Result |
|------|--------|
| Sign in, load fixture, approve | **Pass** |
| Objective (first after chart load) | **Fail** (automated) — Chrome optional host permission prompt for `http://127.0.0.1:5180/*` is not auto-accepted in headless Playwright; prepare never reaches confirm without one manual **Allow** (or pre-granted origin in the browser profile). |
| Subjective | Not run (serial suite stopped) |
| Assessment | Not run |
| Plan (iframe) | Not run |
| Patient mismatch | Not run |
| No field focus | Not run |
| Undo | Not run |

**Manual retest** (recommended): load unpacked `dist/chromium`, allow `:5180` once on Insert, click field → Insert → Confirm for all four mock field types (Objective first on fresh load).

## Follow-ups (optional)

1. E2E: seed extension origin permission in persistent profile after first headed Allow, or use a test-only manifest `host_permissions` entry for `:5180`.  
2. Prime kit on chart tab as soon as optional permission exists (already on SW `tabs.onUpdated` + approved-session panel prime).  
3. Remove legacy `FIELD_SECTION_MISMATCH` constant if no longer referenced anywhere.
