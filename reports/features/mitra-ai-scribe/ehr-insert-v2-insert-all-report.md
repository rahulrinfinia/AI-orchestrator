# EHR insert v2 — Insert all + Method A (local, not pushed)

**Repo:** `projects/mitra-ai-scribe`  
**Branch:** `feat/ehr-insert-v2`  
**Scope:** Persistent panel UI, per-section Method A insert (unchanged behavior), **Insert all into EHR** (auto-match + preview), mock pages, audit for insert-all.

## Verification (automated)

| Check | Result |
|-------|--------|
| `cd extension && npm run lint` | pass |
| `cd extension && npm run typecheck` | pass |
| `cd extension && npm run test` | pass (3 files, 10 tests — includes `ehr-insert-field-matcher.test.ts`) |
| `cd extension && npm run build` | pass (`dist/chromium`, `dist/firefox`) |
| `cd backend && npm run build` | pass (after `RecordEhrInsertBody` union narrowing) |

**Not pushed** per request.

## Files touched (Insert all + wiring)

### Extension — EHR core

| Path | Role |
|------|------|
| `extension/src/content/ehr-page-kit.entry.ts` | `scanFields`, `fillByHandle`, `undoByHandle` (label-only scan; no values) |
| `extension/src/browser/ehr-page-kit.ts` | Inject kit, `scanFieldsOnTab`, fill/undo by handle across frames |
| `extension/src/ehr/ehr-insert-match-keywords.constants.ts` | Section keywords (EN + Arabic) |
| `extension/src/ehr/ehr-insert-field-matcher.ts` | One field per section, min score, no double use |
| `extension/src/ehr/insert-all.ts` | prepare / commit / undo batch; patient + permission same as per-section |
| `extension/src/ehr/ehr-insert.constants.ts` | `EHR_INSERT_ALL_*` audit event literals |
| `extension/src/ehr/__tests__/ehr-insert-field-matcher.test.ts` | Matcher unit tests |

### Extension — UI / hooks

| Path | Role |
|------|------|
| `extension/src/features/drafts/hooks/useEhrInsertAll.ts` | Preview state, confirm, undo all/row |
| `extension/src/features/drafts/components/review/EhrInsertAllPreviewCard.tsx` | Footer-area preview card |
| `extension/src/features/drafts/components/review/useDraftReviewPanel.ts` | Wires `useEhrInsertAll`, per-row insert/copy fallbacks |
| `extension/src/features/drafts/components/review/DraftReviewPanel.tsx` | Renders preview above footer |
| `extension/src/features/drafts/components/review/DraftReviewFooter.tsx` | **Insert all into EHR** (approved only) |
| `extension/src/features/drafts/api/drafts-api.ts` | `recordEhrInsertAll` |

### Backend — audit

| Path | Role |
|------|------|
| `backend/src/modules/sessions/sessions-review.schema.ts` | Union body: section events vs insert-all counts + `sectionNames` |
| `backend/src/modules/sessions/sessions.constants.ts` | `insert_all_attempt` / `insert_all_result` kinds |
| `backend/src/modules/sessions/sessions.service.ts` | `recordEhrInsertEvent` branches; section names + counts only |

### Mock + docs

| Path | Role |
|------|------|
| `mock-ehr/soap-chart-odd-labels.html` | Notes 1–4 → matcher **Not matched** |
| `mock-ehr/soap-chart-single.html` | Method A + Insert all happy path |
| `extension/docs/mock-ehr.md` | Manual steps for single + insert all |

### Also on branch (non-regression baseline)

Per-section insert, persistent side panel, kit build in `extension/scripts/build.mjs`, `useEhrInsert`, confirm/alert cards, `mock-ehr/soap-chart-single.html` updates — see `git status` on `feat/ehr-insert-v2`.

## Manual test steps

### Setup

```bash
cd projects/mitra-ai-scribe
npx serve mock-ehr -l 5180
cd extension && npm run build
```

Load `extension/dist/chromium` (or firefox). Complete a visit and **Approve**.

### Prompt 1 / 2 non-regression

1. **Copy section** and **Copy entire note** still work from section cards and footer.
2. **Per-section Insert** on `http://localhost:5180/soap-chart-single.html`: focus field → Insert → inline confirm → Filled; Undo on section alert.
3. **Insert assessment diagnoses** under assessment table when diagnoses exist.

### Insert all — happy path (`soap-chart-single.html`)

1. Open chart in a normal tab (not Mitra UI window). Allow `localhost:5180` if prompted.
2. Footer → **Insert all into EHR**.
3. Preview: Subjective/Objective/Assessment/Plan show **Matched** with sensible labels; adjust dropdowns or **Skip** if needed.
4. Set global Replace/Append; override per row when targets have content.
5. **Insert all** → rows **Filled**; spot-check chart text (assessment includes diagnosis lines when present).
6. **Undo all** or per-row undo → fields revert (panel memory only).

### Insert all — odd labels (`soap-chart-odd-labels.html`)

1. Open odd-labels page, run **Insert all into EHR**.
2. Expect **Not matched** for generic Notes labels; use **Insert** (section) or **Copy section** from preview rows.

### Multi-tab EHR

1. With a section’s field on another tab only, preview should indicate **Not on this page** / guidance to open that tab and re-run Insert all or use per-section Insert — no auto-navigation.

### Audit (optional)

With backend running, trigger Insert all; confirm audit events `ehr_insert_all_attempt` / `ehr_insert_all_result` with section name list and counts (no note text).

## Unit tests (matcher)

```bash
cd extension && npm run test
```

Covers: SOAP label mapping, Arabic keyword, Notes 1–2 unmatched, no double field assignment.
