# EHR insert E1 design fixes — mitra-ai-scribe extension

**Scope:** `projects/mitra-ai-scribe/extension`  
**Status:** Implemented locally; **not pushed**.  
**Validation:** `npm run lint`, `npm run typecheck`, `VITE_EHR_INSERT_DEV=1 npm run build` — pass.

## Requirements mapped

| # | Requirement | Implementation |
|---|-------------|----------------|
| 1 | Method A — last focused editable; no mock field IDs in `extension/src` | `readGlobalLastEhrField` + `ehr-field-bridge`; `prepareEhrInsert` / `fillByFieldMarker` / `readFieldByMarker` by `fieldId` from click. Removed `EHR_MOCK_FIELD_ID_BY_SECTION` and `insert-field-target.ts`. |
| 2 | Patient confirm in side panel | `EhrInsertConfirmCard` in `DraftReviewPanel`; `prepareEhrInsert` → `pendingInsert` → `confirmPendingInsert`. No `window.confirm` in page script. |
| 3 | ISOLATED world for fill / focus / patient read | `EHR_INSERT_SCRIPT_WORLD = 'ISOLATED'`; `content/ehr-insert-page.js` + `ehr-field-bridge.js`. MAIN focus tracker no longer injected (`ensureFocusTrackerOnTab` no-op). Legacy MAIN helpers remain in `scripting.ts` for undo/selector paths only. |
| 4 | Persistent inline section status | `EhrInsertSectionAlert` per SOAP section / assessment diagnoses; dismissible. Codes via `EHR_INSERT_ERROR_CODE` + `ehrInsertErrorDetail`. Copy toasts unchanged for Copy actions only. |
| 5 | Unchanged guardrails | Approved-only insert, replace/append in confirm card, read-back in page script, undo via field marker, `chrome.*` in `src/browser/`, no PHI in audit/dev paths. |

## Flow (Method A)

1. Doctor clicks an editable on the chart tab (including iframe) → field bridge persists `{ tabId, frameId, fieldId }`.
2. Side panel **Insert** → `prepareEhrInsert` (audit attempt, permission, scripts, read field + patient, match).
3. Panel shows **Confirm EHR insert** (name, id label, id, target field label; replace/append if field has text).
4. **Confirm** → `commitEhrInsert` → `fillByFieldMarker` + read-back → undo snapshot.
5. Success/error shown on that section until dismissed.

## Files touched (high level)

- **EHR core:** `ehr-insert.constants.ts`, `ehr-insert.errors.ts`, `insert-at-cursor.ts`, `content/ehr-insert-page.entry.ts`
- **Browser:** `scripting.ts` (`readFieldByMarker`, `executeInsertIntoFieldMarker`), `page-script-runner.ts`, `register-focus-tracker.ts`, `chart-tab-target.ts`
- **UI:** `useEhrInsert.ts`, `useDraftReviewPanel.ts`, `DraftReviewPanel.tsx`, `DraftSoapSectionCard.tsx`, `DraftAssessmentDiagnoses.tsx`, `EhrInsertConfirmCard.tsx`, `EhrInsertSectionAlert.tsx`
- **Removed:** `insert-field-target.ts`

## Manual verify on mock `:5180`

1. `VITE_EHR_INSERT_DEV=1 npm run build` → load `dist/chromium` unpacked; reload extension.
2. Open `http://localhost:5180/soap-chart-single.html` (fresh tab or F5 after reload).
3. Dev launcher → load fixture → **Approve** note.
4. **Click Objective field** on chart → panel **Insert Objective** → confirm card → **Confirm insert** → text appears.
5. Repeat after clicking **contenteditable** and **iframe** Plan field (click field first each time).
6. Wrong patient chart → inline **patient mismatch** on section (no insert).
7. Insert without clicking a field → **No EHR field selected** until dismissed.
8. **Undo insert** in footer after a successful insert.

## Notes

- Mock pages do not need section→selector maps in the extension; they only need `data-mitra-ehr-field` / element ids assigned on click (field bridge).
- Background relay (`MITRA_INVOKE_PAGE_SCRIPT` + `mitra-insert-op`) unchanged for ISOLATED page ops.
