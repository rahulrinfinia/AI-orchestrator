# Insert all into EHR — implementation report

## Summary

Added **Insert all into EHR** on approved draft review: scan visible chart fields (all frames), auto-match S/O/A/P in the panel, preview with dropdown overrides, batch fill + read-back, **Undo all** / per-row undo, and audit events `ehr_insert_all_attempt` / `ehr_insert_all_result` (section names + counts only). **Per-section Insert (Method A)** is unchanged.

## Files changed

### Extension — kit & browser

| File | Change |
|------|--------|
| `extension/src/content/ehr-page-kit.entry.ts` | `scanFields()`, `fillByHandle`, `undoByHandle`; richer labels (aria-labelledby, headings, name/id); no field values in scan |
| `extension/src/browser/ehr-page-kit.ts` | `scanFieldsOnTab`, `fillByHandleOnTabFrame`, `undoByHandleOnTabFrame`, inject wrappers, field ref keys |

### Extension — matching & flow

| File | Change |
|------|--------|
| `extension/src/ehr/ehr-insert-match-keywords.constants.ts` | Keyword lists (EN + Arabic), `EHR_INSERT_ALL_SECTIONS`, min score |
| `extension/src/ehr/ehr-insert-field-matcher.ts` | Greedy one-to-one matcher |
| `extension/src/ehr/insert-all.ts` | `prepareInsertAll`, `commitInsertAll`, undo helpers |
| `extension/src/ehr/ehr-insert.constants.ts` | `EHR_INSERT_ALL_AUDIT_EVENT` |
| `extension/src/ehr/__tests__/ehr-insert-field-matcher.test.ts` | Matcher unit tests |

### Extension — UI & API

| File | Change |
|------|--------|
| `extension/src/features/drafts/hooks/useEhrInsertAll.ts` | Panel state for preview / commit / undo |
| `extension/src/features/drafts/components/review/EhrInsertAllPreviewCard.tsx` | Preview card UI |
| `extension/src/features/drafts/components/review/useDraftReviewPanel.ts` | Wire insert-all + copy/insert fallbacks |
| `extension/src/features/drafts/components/review/DraftReviewPanel.tsx` | Preview card + error banner |
| `extension/src/features/drafts/components/review/DraftReviewFooter.tsx` | **Insert all into EHR** button |
| `extension/src/features/drafts/api/drafts-api.ts` | `recordEhrInsertAll` |

### Backend — audit

| File | Change |
|------|--------|
| `backend/src/modules/sessions/sessions.constants.ts` | `EHR_INSERT_ALL_*` audit kinds + scribe event types |
| `backend/src/modules/sessions/sessions-review.schema.ts` | Union body: section events vs insert-all counts |
| `backend/src/modules/sessions/sessions.service.ts` | `recordEhrInsertEvent` handles insert-all payload |

### Mock EHR

| File | Change |
|------|--------|
| `mock-ehr/soap-chart-single.html` | Labels: Chief complaint, Exam findings, Diagnosis, Treatment plan |
| `mock-ehr/soap-chart-odd-labels.html` | **New** — Notes 1–4 for Not matched / manual mapping |

## Verification

```bash
cd projects/mitra-ai-scribe/extension
npm run lint && npm run typecheck && npm test && npm run build
```

All passed (9 unit tests; no Playwright for this feature).

## Manual test steps

### Setup

1. `cd backend && npm run dev` (with `.env` + extension origin trusted).
2. `npm run db:seed:ehr-fixture` (optional dev session matching mock patient `00127834`).
3. `npx serve mock-ehr -l 5180` from repo root.
4. Load unpacked extension from `extension/dist/chromium`; sign in; open approved EHR insert fixture session (or approve a ready session).

### Happy path — `soap-chart-single.html`

1. Open `http://127.0.0.1:5180/soap-chart-single.html` (allow site access when prompted).
2. In side panel, click **Insert all into EHR**.
3. Confirm preview: four rows **Matched** to Chief complaint, Exam findings, Diagnosis, Treatment plan (plan may be in iframe).
4. Choose **Replace** or **Append** if any target has content; click **Insert all**.
5. Verify fields on chart; rows show **Filled**. Click **Undo all** — prior values restored.

### Per-section still works

1. Click one EHR field on the chart, then **Insert** on a single SOAP section — confirm card and fill behave as before (no arm flow).

### Odd labels — `soap-chart-odd-labels.html`

1. Open `http://127.0.0.1:5180/soap-chart-odd-labels.html`.
2. **Insert all into EHR** → rows show **Not matched**.
3. Use dropdowns to map sections manually (or **Skip**), then insert or use **Insert &lt;section&gt;** / **Copy section** on failed rows after commit.

### Patient guard

1. Mismatch MRN/name/DOB → blocked with same rules as single insert (no preview).
2. Name warning → warning on preview; user can still confirm **Insert all**.

## Audit

- `POST /v1/sessions/:id/ehr-insert` with `event: insert_all_attempt` | `insert_all_result`, `sectionNames[]`, `matchedCount`, `filledCount`, `failedCount`, `skippedCount`.
- Stored as `ehr_insert_all_attempt` / `ehr_insert_all_result` with `resourceRef` containing counts and section names only (no note text, no PHI).

## Not pushed

Per request, no git push was performed.
