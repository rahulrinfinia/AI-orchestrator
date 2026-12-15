# EHR Insert E1 — Full problem handoff for Claude (still broken in local testing)

**Repo path:** `projects/mitra-ai-scribe/extension`  
**Mock EHR:** `mock-ehr/soap-chart-single.html` → `http://localhost:5180`  
**Dev:** `VITE_EHR_INSERT_DEV=1 npm run build` → load `dist/chromium` unpacked  
**Fixture:** `backend npm run db:seed:ehr-fixture` → side panel **Load EHR test fixture** → **Approve note**  
**Patient on mock:** SHARMA, PRIYA / MRN `00127834` (session normalized `127834`)  
**Status:** User reports **still not working** — **only Subjective insert appears to succeed**; Objective, Assessment, Plan do not (Hindi: “sirf subjective ka data aaya, baaki kahin nahi”). Multiple fix rounds did not resolve in user’s hands.

---

## 1. Product intent (E1 design — constraints for any fix)

| Rule | Detail |
|------|--------|
| **Method A** | No `#field-objective` / section→selector map in `extension/src`. Target = field doctor interacted with on chart (incl. iframes). |
| **Confirm** | Side panel card only — no `window.confirm` in page script. |
| **Scripts** | Patient read + fill + field memory in **ISOLATED** world via `content/ehr-insert-page.js` + `content/ehr-field-bridge.js`; background relay `MITRA_INVOKE_PAGE_SCRIPT`. |
| **Errors** | Persistent inline alert per SOAP section (`EhrInsertSectionAlert`), not 4s toast. |
| **Safety** | Approved note only; patient re-verify on chart; read-back after fill; undo; `chrome.*` only in `src/browser/`; no PHI in logs. |

**Copy path works.** Insert path is what’s broken for most sections.

---

## 2. User-visible symptom (exact)

1. Local test on mock 5180 with dev fixture + approved note.
2. **Subjective:** Can reach **Confirm EHR insert** with Target **Chief complaint…**; after confirm, text shows in Subjective (React `#field-subjective`) — user treats this as “working.”
3. **Objective / Assessment / Plan:** User does not get reliable insert into those boxes — either no confirm, no fill, or text still only in Subjective. User tried arm-and-click flow (Insert → banner → click chart field) — **still reports failure for non-Subjective sections.**
4. User frustration: flow feels broken; expects Insert Objective to fill Objective without confusing “last field” behavior.

---

## 3. Mock page field map (for testing only — must NOT be hardcoded in extension for routing)

| SOAP section | DOM (mock) | Notes |
|--------------|------------|--------|
| Subjective | `#field-subjective` React controlled input | Native setter + input events; often the only field that “looks” filled |
| Objective | `#field-objective` plain `<textarea placeholder="Exam findings…">` | Should work with `setNativeValue` in isolated page script |
| Assessment | `#field-assessment` `contenteditable="true"` | Label/id heuristics use “assessment”, placeholder “Diagnosis narrative…” |
| Plan | iframe `srcdoc` with `#field-plan` textarea | Requires correct `sender.frameId` on click + fill in that frame |

Fixture drafts for all sections exist in `backend/src/db/seeds/ehr-insert-fixture.constants.ts` (non-empty text).

---

## 4. Current implementation flow (as of latest local code)

### 4.1 Arm-and-click UX (intended)

1. User clicks **Insert {section}** in panel.
2. `insertSection` in `useEhrInsert.ts`:
   - `resolveEhrTargetTab` + `requestOptionalOriginAccess` + **`ensureChartTabScripts`** (inject field bridge + insert page + page bridge) — **added so Objective works without doing Subjective first**
   - Sets `armedInsert` + `chrome.storage.session` `mitraArmInsert` `{ sessionId, section, startedAt }`
   - Shows **`EhrInsertArmBanner`**: “Click the chart field for …”
3. User clicks editable on chart → `ehr-field-bridge.js` → `chrome.runtime.sendMessage` `mitra/ehr-field-click` → SW `persistLastEhrField` + if arm active writes `mitraArmFieldPicked` + `runtime.sendMessage` `mitra/arm-insert-field-picked`
4. Panel listens: **`chrome.runtime.onMessage`** AND **`chrome.storage.onChanged`** on `mitraArmFieldPicked`
5. Calls `prepareEhrInsert` with **`forcedField`** `{ tabId, url, frameId, fieldId }` (skips stale storage resolution)
6. **`EhrInsertConfirmCard`** → user confirms → `commitEhrInsert` → `fillByFieldMarker` in page script

### 4.2 Prepare / commit core

- `insert-at-cursor.ts`: `prepareEhrInsert`, `commitEhrInsert`, `runUndoInsert`
- `resolveFocusedFieldTarget`: probe all frames `peekLastFieldId` with `__mitraLastFieldAt` (when not using forcedField)
- **`FIELD_SECTION_MISMATCH`**: blocks prepare when field label/id doesn’t match section heuristics — **skipped when `forcedField` set** (arm flow)
- Page op relay: `page-script-runner.ts` `mitraEmitInsertPageOp` calls **`window.__mitraExecuteInsertOp`** first, then CustomEvent fallback

### 4.3 Key files

```
extension/src/
  ehr/insert-at-cursor.ts
  ehr/ehr-insert.constants.ts          # EHR_INSERT_ERROR_CODE incl. field_section_mismatch
  ehr/ehr-insert.errors.ts
  features/drafts/hooks/useEhrInsert.ts  # arm + confirm state
  features/drafts/components/review/
    DraftReviewPanel.tsx
    EhrInsertConfirmCard.tsx
    EhrInsertArmBanner.tsx
    EhrInsertSectionAlert.tsx
  browser/scripting.ts                 # readFieldByMarker, executeInsertIntoFieldMarker, probeLastClickedFieldOnTab
  browser/page-script-runner.ts
  browser/ehr-field-session.ts           # arm + field session keys
  browser/register-focus-tracker.ts
  background/service-worker.ts
  content/ehr-field-bridge.entry.ts
  content/ehr-insert-page.entry.ts
mock-ehr/soap-chart-single.html
```

---

## 5. Hypotheses still open (why Subjective-only in practice)

| # | Hypothesis | How to verify |
|---|------------|----------------|
| H1 | **Arm pick never reaches side panel** for clicks after banner (message/storage race, listener not registered, `sessionId`/`section` mismatch) | Log in SW on field click + arm; log in panel `onStorage` / `onMessage`; confirm `mitraArmFieldPicked` written |
| H2 | **`prepareEhrInsert` fails** for O/A/P after pick (`readFieldByMarker` ok:false, permission, patient read, `NO_FOCUSED_FIELD`) | User should see red `EhrInsertSectionAlert` — user may not report exact code; add dev-only diagnostic strip |
| H3 | **Confirm shows but `commitEhrInsert` / fill read-back fails** for textarea/contenteditable/iframe | Trace `fillByFieldMarker` return `{ ok: false }` in isolated script for `#field-objective` |
| H4 | **User still clicks Subjective** out of habit while Insert Objective armed → if arm broken, old path might still target subjective | Confirm Target field on card |
| H5 | **Field bridge not running in iframe** for Plan | Click inside iframe; check `frameId !== 0` in picked payload |
| H6 | **Extension reload / invalidated context** on chart tab without F5 | Clicks stop reaching SW entirely |
| H7 | **React Subjective** is only field where DOM update is visible; other fields fill but user looks at wrong box | Inspect all field values in DOM after confirm |
| H8 | **First successful Subjective** primed scripts; later attempts fail for another reason (e.g. double arm clear) | Test Objective **first** without touching Subjective after fresh reload |

---

## 6. Fixes already attempted (did not satisfy user)

1. Background relay + `ehr-insert-page.js` (avoid Vite `executeScript({ func })` Te/to errors).
2. Removed mock field-id routing; Method A last-focused field.
3. Panel confirm card; removed page `window.confirm`.
4. Persistent section errors; removed insert toast.
5. `__mitraExecuteInsertOp` direct call; relaxed read-back in page script.
6. Latest-click wins: `__mitraLastFieldAt` + `probeLastClickedFieldOnTab`.
7. `FIELD_SECTION_MISMATCH` block (then skip on `forcedField`).
8. **Arm-and-click flow** + `EhrInsertArmBanner`.
9. **Prime scripts + permission on Insert** (before chart click) in `insertSection`.
10. Dual delivery: `runtime.sendMessage` + `storage.session` `mitraArmFieldPicked`.

**Build:** lint + typecheck + `VITE_EHR_INSERT_DEV=1 npm run build` pass. **Not pushed to git.**

---

## 7. Earlier technical debt (partially addressed)

- `chrome.tabs.getCurrent` in content script (removed).
- MAIN-world focus tracker (deprecated; field bridge ISOLATED).
- Duplicate content script registration on wrong tabs (mutex + scriptable URL checks).
- `import.meta.env` missing in SW bundle for dev flag (esbuild `define`).

---

## 8. Reproduction checklist (for Claude)

```bash
# Terminal 1
cd projects/mitra-ai-scribe/backend && npm run dev

# Terminal 2
cd projects/mitra-ai-scribe && npx serve mock-ehr -l 5180

# Once
cd projects/mitra-ai-scribe/backend && npm run db:seed:ehr-fixture

cd projects/mitra-ai-scribe/extension
VITE_EHR_INSERT_DEV=1 npm run build
# Chrome: reload unpacked dist/chromium
```

1. Sign in → **Load EHR test fixture** → **Approve note**.
2. Open `http://localhost:5180/soap-chart-single.html` → **F5** after extension reload.
3. **Test Objective first (important):**
   - **Insert Objective** → blue arm banner.
   - Click **Exam findings** textarea on chart.
   - Expect confirm with Target **Exam findings…** (not Chief complaint).
   - Confirm → text in Objective textarea.
4. Repeat Assessment (contenteditable), Plan (iframe inner textarea).
5. If fail: capture **exact** red alert text on that section OR whether banner never clears / no confirm.

---

## 9. Suggested directions for Claude (not prescriptive)

1. **Instrument** arm path end-to-end (SW + panel) without PHI — confirm field pick events for Objective.
2. **Integration test** or manual script: inject pick payload and assert `fillByFieldMarker` on mock HTML.
3. **Product:** If Method A arm flow is still too fragile, consider **“Insert → wait for next click bound to this section”** as single state machine with visible step indicator; or document that mock dev requires strict order.
4. **Do not** reintroduce `EHR_MOCK_FIELD_ID_BY_SECTION` in extension without explicit product approval.
5. **React Subjective:** may need MAIN-world fill or React-friendly input simulation — separate from textarea/iframe bugs.

---

## 10. Related docs in repo

- `reports/features/mitra-ai-scribe/ehr-insert-e1-design-fixes.md` — first E1 implementation report
- `reports/features/mitra-ai-scribe/ehr-insert-e1-problem-brief.md` — shorter brief
- `extension/docs/mock-ehr.md`, `extension/docs/ehr-insert-dev-test.md`
- `specs/features/mitra-ai-scribe/ehr-insert/ehr-insert-e0.md` — original slice spec
- `projects/mitra-ai-scribe/docs/ehr-insert-solution.md`

---

## 11. One-paragraph summary for paste

Mitra extension E1 insert on localhost mock SOAP: design is Method A (no section→DOM IDs in code), panel confirm, ISOLATED page scripts via service worker relay. User can insert into mock **Subjective** (React `#field-subjective`) but **not reliably into Objective textarea, Assessment contenteditable, or Plan iframe** despite arm-and-click UX (Insert section → click chart field → confirm), script priming on Insert, latest-click probing, and fill read-back fixes. Builds pass; user tested with reload + F5. Need root-cause on why arm field-pick → prepare → fill chain works for Subjective only and fix or replace UX without violating E1 constraints.
