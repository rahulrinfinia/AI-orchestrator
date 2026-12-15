# EHR insert (E1) — problem brief for handoff

**Project:** `projects/mitra-ai-scribe/extension`  
**Mock EHR:** `mock-ehr/soap-chart-single.html` served at `http://localhost:5180`  
**Design:** Method A — no section→DOM mapping in extension; insert goes into the **last field the doctor clicked** on the chart tab (including iframes). Panel confirm in side panel (not `window.confirm` on page). Page ops in **ISOLATED** world via background relay + `content/ehr-insert-page.js`.

---

## 1. What the user reported

| Report | Detail |
|--------|--------|
| Insert not filling | After E1 work, “nothing is getting filed” on mock 5180 — build/lint/typecheck pass but chart fields stay empty or flow fails silently. |
| Subjective only | Confirm card works for **Subjective**: patient SHARMA, PRIYA / MRN 00127834, **Target field: Chief complaint…** Other sections (Objective, Assessment, Plan) “don’t work” (`baki nhi ho pare` — rest doesn’t work). |
| Earlier console noise | Before redesign: Vite bundling broke `executeScript({ func })` (`Te` / `to is not defined`), `chrome.tabs.getCurrent` in content script, extension context invalidated without tab refresh, duplicate script registration on wrong tabs. Partially addressed by background relay + file-based page script. |

---

## 2. Root causes (identified in session)

### A. Method A vs user expectation (UX, not always a bug)

- **Insert {Section}** in the panel only selects **which draft text** to insert.
- **Destination** is always the **last clicked editable** on the chart tab, not the SOAP section name on the button.
- If the doctor clicks Subjective once, then presses **Insert Objective** without clicking the Objective textarea, confirm can still show **Chief complaint…** and text goes into Subjective while Objective stays empty → feels like “Objective broken.”

### B. Stale field memory (bug — fix attempted)

- Field click was persisted to `chrome.storage.session` **asynchronously** from the service worker.
- Prepare read **storage first** and could keep **`field-subjective`** after the doctor had already clicked Objective.
- **Intended fix:** On each prepare, **probe all frames** for `window.__mitraLastFieldId` + **`__mitraLastFieldAt`** (set synchronously on click in `ehr-field-bridge`) and prefer **latest timestamp** over stale storage; re-persist after probe.

### C. Page op bridge returning no result (bug — fix attempted)

- Insert/fill used `CustomEvent('mitra-insert-op')` only; handler sometimes didn’t run → `undefined` result → read/fill no-ops.
- **Intended fix:** Injected relay calls `window.__mitraExecuteInsertOp(payload)` first (set by `ehr-insert-page.js`), CustomEvent as fallback.

### D. Read-back verification too strict (bug — fix attempted)

- Fill ran but `{ ok: false }` on strict string equality (contenteditable whitespace, textarea edge cases).
- **Intended fix:** Normalize text; `setNativeValue` for replace on inputs/textareas; looser verify in `ehr-insert-page.entry.ts`.

### E. React controlled Subjective on mock (known limitation)

- Mock Subjective is a **React controlled** input (`#field-subjective`). ISOLATED-world native setter + `input` events may show text briefly or behave differently from plain textarea / contenteditable / iframe fields documented in `extension/docs/mock-ehr.md`.

### F. Plan field in iframe

- Requires click **inside** iframe; `sender.frameId` must be used on fill (`executeInsertIntoFieldMarker` with correct `frameId`). Field bridge must be injected **all frames** (`register-focus-tracker` / `injectFieldBridgeIntoTab`).

### G. Operational requirements (often mistaken for bugs)

- Reload extension after build; **F5 chart tab** after extension reload (avoid “extension context invalidated”).
- Allow **optional host permission** for `http://localhost:5180` on first insert.
- Note must be **approved**; section must have **non-empty draft text** or prepare returns `empty_section`.
- Dev path: `VITE_EHR_INSERT_DEV=1 npm run build`, load `dist/chromium`, **Load EHR test fixture**; fixture patient should match mock banner for insert verify (mismatch → block).

---

## 3. Architecture (current target)

```text
Chart click → ehr-field-bridge.js (ISOLATED, all frames)
  → SW persistLastEhrField + window.__mitraLastFieldId / __mitraLastFieldAt

Panel Insert → prepareEhrInsert
  → resolveFocusedFieldTarget (probe + storage)
  → permission + ensureChartTabScripts (field bridge + insert page + page bridge)
  → invokePageScript (SW): readFieldByMarker, detectPatient
  → matchPatient → EhrInsertConfirmCard in panel (+ fieldSectionMismatch warning)

Confirm → commitEhrInsert
  → ensureChartTabScripts again
  → fillByFieldMarker + read-back → undo snapshot
```

Errors: persistent **EhrInsertSectionAlert** per section (not 4s toast for insert). Codes: `not_approved`, `permission`, `no_chart_tab`, `no_focused_field`, `patient_mismatch`, `patient_read_failed`, `fill_failed`, etc.

---

## 4. Key files

| Area | Paths |
|------|--------|
| Flow | `src/ehr/insert-at-cursor.ts`, `src/features/drafts/hooks/useEhrInsert.ts` |
| UI | `EhrInsertConfirmCard.tsx`, `EhrInsertSectionAlert.tsx`, `DraftReviewPanel.tsx` |
| Browser | `src/browser/scripting.ts`, `page-script-runner.ts`, `ehr-field-session.ts`, `register-focus-tracker.ts`, `background/service-worker.ts` |
| Page IIFE | `src/content/ehr-field-bridge.entry.ts`, `src/content/ehr-insert-page.entry.ts` |
| Mock | `mock-ehr/soap-chart-single.html` |
| Prior report | `reports/features/mitra-ai-scribe/ehr-insert-e1-design-fixes.md` |

---

## 5. Reproduction script (manual)

1. `npx serve mock-ehr -l 5180` (repo root).
2. `cd extension && VITE_EHR_INSERT_DEV=1 npm run build` → load unpacked `dist/chromium`.
3. Open side panel → dev **Load EHR test fixture** → **Approve** note.
4. Open `soap-chart-single.html`, allow localhost if prompted.
5. **Per section:** click target field on chart → panel **Insert** → confirm **Target field** label → **Confirm insert** → text visible; undo restores.
6. **Failure cases:** insert without field click → inline “No EHR field selected”; wrong patient on banner → mismatch block.

---

## 6. Open verification (for next agent)

User has **not** confirmed post-fix behavior after reload. Next step:

1. Confirm whether **latest click** fix makes Objective show **Exam findings…** (or placeholder) after clicking Objective textarea.
2. If confirm appears but fill fails → trace `commitEhrInsert` / `fillByFieldMarker` return payload in SW (no PHI in logs).
3. If confirm never appears for O/A/P → check `EMPTY_SECTION`, inline error code, or `readFieldByMarker` failing for `field-objective`, `field-assessment`, iframe `field-plan`.
4. Decide product: keep strict Method A + mismatch warning only, or add stronger guard (block confirm on mismatch) — E1 spec said no mock field IDs in extension.

---

## 7. Constraints (do not regress)

- No `#field-objective` etc. mapping in `extension/src` for insert routing.
- Patient confirm only in **side panel**.
- ISOLATED world default for fill/focus/patient read; MAIN only with documented exception.
- `chrome.*` only under `src/browser/`; no PHI in logs.
- Approved-only insert; replace/append; read-back; undo.

**Git:** fixes were local; **not pushed** per user request.
