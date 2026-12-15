# Mitra extension — EHR profile-driven insert (multi-tab POC)

**Project:** `projects/mitra-ai-scribe/`  
**Branch:** `feat/ehr-profiles`  
**Status:** Plan only — no implementation until **Approval** below is checked.

**Integration tiers (slide):** [mitra-ehr-integration-tiers.jpg](../../../reports/features/mitra-ai-scribe/mitra-ehr-integration-tiers.jpg) + [mitra-ehr-integration-tiers.md](../../../reports/features/mitra-ai-scribe/mitra-ehr-integration-tiers.md)

## Goal

Implement **profile-driven** insert (per-section + **Insert all**) for EHRs where **one SOAP box is visible at a time** (tab UI): `before` (click tab, waitFor), `locators`, `write`, optional `after` (save), **`restoreAfter`**, per-section results (`ok | blocked | notFound | unverified`), patient gate, audit-friendly metadata.

**Do not break today’s behaviour:** feature flag **`useProfileInsert` default `false`**; no profile match → existing path unchanged.

---

## Non-goals (this plan)

- FHIR / REST write, cross-origin iframes, medications section in profile insert-all
- Server-hosted or signed profiles (bundled JSON only)
- Refactor of `insert-at-cursor.ts`, `ehr-page-kit.ts`, `ehr-page-kit.entry.ts`, keyword matcher, copy flows
- Mandatory backend schema change (audit extras are **Phase 6 optional**; POC can be UI-only)

---

## Architecture constraints

| Rule | Enforcement |
|------|-------------|
| Existing insert path untouched when flag off | `useProfileInsert === false` → no import side effects; zero diff in behaviour |
| Existing files minimal diff | Only `useEhrInsert.ts` + `useEhrInsertAll.ts` (or thin wrapper hooks) — **one guarded branch each**; show diff → human **ok** before merge |
| No edits to `prepareEhrInsert` / `commitEhrInsert` / `prepareInsertAll` internals | Profile orchestration in **new** modules |
| Arrow functions, camelCase, strict TS | Project conventions |
| Insert text | `finalText ?? aiText` only (never `aiKeyPoints`) |
| Assessment + diagnoses | Profile Insert all appends diagnosis lines to assessment text (parity with `insert-all.ts`) |

---

## Profile model (target)

```typescript
type ActionTarget = { selector: string; frame?: string }; // frame = iframe CSS on top document

type ProfileAction =
  | { action: 'click'; target: ActionTarget }
  | { action: 'waitFor'; target: ActionTarget; timeoutMs?: number }; // default 3000

type WriteMethod = 'setValue' | 'insertText';

type FieldMode = 'blockIfNotEmpty' | 'replace' | 'append'; // default blockIfNotEmpty

type ProfileField = {
  before?: ProfileAction[];
  locators: ActionTarget[]; // ordered fallbacks; first visible + editable wins
  write: WriteMethod;
  mode?: FieldMode;
  maxLength?: number;
  after?: ProfileAction[];
};

type EhrProfile = {
  profileId: string;
  version: string; // semver string
  match: { urlPatterns: string[] }; // glob on full href
  patient: {
    mrn?: ActionTarget;
    dob?: ActionTarget;
    name?: ActionTarget;
    minMatches: number; // e.g. 2 — require MRN + DOB
  };
  fields: Partial<Record<'subjective' | 'objective' | 'assessment' | 'plan', ProfileField>>;
  restoreAfter?: ProfileAction[]; // run once after Insert all loop (e.g. reopen doctor’s tab)
};

type SectionResult = 'ok' | 'blocked' | 'notFound' | 'unverified' | 'skipped';
```

**Insert all order:** fixed `subjective → objective → assessment → plan` (only keys present in `fields`).

---

## Runtime flow (profile path only)

```text
useProfileInsert && findProfile(url)?
  NO  → existing prepareEhrInsert / prepareInsertAll (unchanged)
  YES → profileInsertOrchestrator
          1. pick chart tab + origin permission (reuse browser/tabs + permissions — import only)
          2. scrapePatient(profile) → comparePatient(session) — reuse @mitra/patient-match
             mismatch → block ALL sections, audit blocked, stop
          3. For each section in order:
               run before[] → locate locators[] → read current value
                 blockIfNotEmpty && non-empty → blocked, skip write
               write(text) → verify read-back → ok | unverified
               run after[] (optional save click — best effort, failure → unverified not fatal)
          4. restoreAfter[] (best effort)
          5. UI: S/O/A/P badges; audit events (existing API shape)
```

**Per-section Insert (single button):** same engine for **one** section only (that section’s `before/locators/write/after`, no full loop, no restoreAfter unless we add optional flag later — default **no restore** for single insert).

---

## New files (all under `extension/src/ehr/`)

| File | Responsibility |
|------|----------------|
| `profiles/flags.ts` | `useProfileInsert` default `false` |
| `profiles/types.ts` | Types above + JSON validation helpers |
| `profiles/mock-soap-tabs-v1.json` | Multi-tab mock → `soap-chart-tabs.html` |
| `profiles/mock-soap-single-v1.json` | **Required:** existing single-page → `soap-chart-single.html` (no tab `before` steps; direct locators + Plan iframe) |
| `profiles/index.ts` | `PROFILES: EhrProfile[]`, `findProfile(url)` |
| `profile-url-match.ts` | Glob match (`*` only, document rules) |
| `profile-patient.ts` | scrape + `comparePatient` wrapper around `@mitra/patient-match` |
| `profile-actions.ts` | `runActions(actions, doc)` — click, waitFor (poll rAF/setTimeout in injected context) |
| `profile-locate.ts` | Resolve frame → document, query selector, visible + editable checks |
| `profile-write.ts` | setValue (native setter + input/change) / insertText (execCommand) + read-back |
| `profile-run-field.ts` | One section: before → locate → mode → write → verify → after |
| `profile-insert-all.ts` | Loop sections, assessment+dx text build, aggregate results |
| `profile-insert-section.ts` | Single-section entry |
| `profile-inject.ts` | `chrome.scripting.executeScript` entrypoints (ISOLATED world), pass serializable args |
| `profile-insert.types.ts` | `ProfileInsertAllResult`, etc. |

**Optional UI:** `ProfileInsertResultsCard.tsx` in drafts review — only rendered when profile path ran.

---

## Phased implementation

### Phase 0 — Branch & baseline (no behaviour change)

- Create branch `feat/ehr-profiles` from current feature branch tip.
- Run `cd extension && npm run lint && npm run typecheck && npm test` — record green baseline.

**Exit:** baseline commands documented in PR description.

---

### Phase 1 — Foundation (types, flag, registry, zero hooks)

- Add `profiles/types.ts`, `flags.ts`, `index.ts`, `profile-url-match.ts`.
- Add **one** profile JSON for future multi-tab page (can stub selectors initially).
- Unit tests: `findProfile`, glob edge cases, type guard on sample JSON.
- **Do not** touch existing insert files.

**Exit:** tests pass; flag exists but nothing reads it yet.

---

### Phase 2 — Mock EHR: **both** pages visible (keep existing + add tabs)

**Requirement:** Demo and test **two layouts** side by side — do **not** remove or replace `soap-chart-single.html`.

| Page | Status | Profile (flag ON) | Old path (flag OFF) |
|------|--------|-------------------|---------------------|
| `mock-ehr/soap-chart-single.html` | **Keep as-is** (S/O/A/P on one scroll + Plan iframe) | `mock-soap-single-v1.json` — locators only, no tab `before` | Keyword Insert all + click Insert (today) |
| `mock-ehr/soap-chart-tabs.html` | **New** | `mock-soap-tabs-v1.json` — tab click + waitFor + optional save | Falls back to keyword path (weak on tabs UI) |

**Landing / navigation (show both):**

- Add or update **`mock-ehr/index.html`** (or `mock-ehr/README` links in docs) with two clear links:
  - “Single-page SOAP chart (existing)” → `/soap-chart-single.html`
  - “Tabbed SOAP chart (profile POC)” → `/soap-chart-tabs.html`
- Update **`extension/docs/mock-ehr.md`** with both URLs and which profile matches which.

**`soap-chart-tabs.html` content:**

- Same patient banner ids as single page where possible (`#patient-mrn`, `#patient-name`, `#patient-dob`) for shared patient tests.
- Tab buttons: `#tab-subjective`, `#tab-objective`, `#tab-assessment`, `#tab-plan`.
- One visible panel at a time; editors: `#subjective-editor`, `#objective-editor`, `#assessment-editor`, `#plan-editor`.
- Optional `#btn-save` for `after` click testing.
- `restoreAfter`: e.g. re-click subjective tab after Insert all.

**`mock-soap-single-v1.json`:** match `soap-chart-single.html`; fields use `#field-subjective`, `#field-objective`, `#field-assessment`, Plan via `frame: "#plan-frame"` + `#field-plan` (from real HTML ids).

**Exit:** `npx serve mock-ehr -l 5180` → index lists **both**; manual smoke on each page.

---

### Phase 3 — Profile engine (inject + actions + write)

- Implement `profile-inject.ts`, `profile-actions.ts`, `profile-locate.ts`, `profile-write.ts`, `profile-run-field.ts`.
- All DOM work runs **inside injected functions** on chart tab (frame 0 first; `frame` on ActionTarget for iframe like `#plan-frame` on single-page mock later).
- Unit tests: locate/write/action logic with **jsdom** or extracted pure helpers where possible; inject path covered by manual checklist initially.

**Exit:** callable dev-only harness or vitest with happy path on simplified HTML fixture string.

---

### Phase 4 — Patient gate

- `profile-patient.ts`: scrape via same inject pipeline; `minMatches`; reuse `matchPatient` / `normalizeDob` with org date format from session hook.

**Exit:** unit tests for match / block / name_warning if applicable.

---

### Phase 5 — Insert all + single-section orchestrators

- `profile-insert-all.ts` / `profile-insert-section.ts`: permission, tab pick (import `pickEhrTabForInsert` from `@/browser/ehr-page-kit.js` **without modifying that file**), loop, results map.
- Build section texts from drafts (`effectiveDraftText`) + assessment diagnoses append.

**Exit:** orchestrators callable from hooks; still not wired to UI.

---

### Phase 6 — Opt-in UI hooks (requires explicit diff approval)

**Allowed edits (only after you approve shown diff):**

1. `extension/src/features/drafts/hooks/useEhrInsert.ts`  
   - At start of `insertSection` / `confirmPendingInsert`: if `useProfileInsert && findProfile(...)`, call `profileInsertSection` and return; else **existing code unchanged**.

2. `extension/src/features/drafts/hooks/useEhrInsertAll.ts` (or the hook that calls `prepareInsertAll`)  
   - Same guard for Insert all → `profileInsertAll`.

3. Optional: show `ProfileInsertResultsCard` when profile path returns.

**When flag false:** branches not taken — binary behaviour identical.

**Exit:** manual test checklist on `:5180/soap-chart-tabs.html` with flag **true**; regression with flag **false** on existing mock single + existing automated tests green.

---

### Phase 7 — Audit & observability (optional)

- **POC default:** log `profileId` + per-section `SectionResult` in panel only; keep existing `recordEhrInsert` / `recordEhrInsertAll` payloads unchanged.
- **Optional follow-up PR:** extend backend `recordEhrInsertBodySchema` with optional `profileId`, `sectionResults` (no note text) — only if product wants server-side alerts.

---

## Manual test checklist

### Flag ON — `soap-chart-tabs.html` (tab profile)

| # | Case | Expected |
|---|------|----------|
| 1 | Approved session, patient match | Insert all → S/O/A/P all `ok` |
| 2 | Wrong patient on banner vs session | All blocked before any write |
| 3 | One editor pre-filled | That section `blocked`, others `ok` |
| 4 | Break one tab selector in JSON | That section `notFound`, others continue |
| 5 | Slow tab (reduce waitFor) | `notFound` after timeout |
| 6 | After save click | Best effort; document if mock no-op |
| 7 | restoreAfter | Doctor returns to subjective tab |
| 8 | Flag OFF on same page | Old keyword / click path unchanged |
| 9 | Flag ON, URL not in profile | Falls back to old path |
| 10 | Single-section Insert on Plan | Only plan field runs (with before tab click) |

### Flag ON — `soap-chart-single.html` (single-page profile)

| # | Case | Expected |
|---|------|----------|
| 11 | Insert all | S/O/A/P filled via locators (Plan via iframe) without tab clicks |
| 12 | Flag OFF same URL | Existing keyword + click behaviour unchanged |

### Both pages

| # | Case | Expected |
|---|------|----------|
| 13 | Open `mock-ehr/index.html` | Links to **both** single + tabs charts |

---

## Validation commands

```bash
cd projects/mitra-ai-scribe/extension
npm run lint
npm run typecheck
npm test
npm run build
```

After Phase 2: `npx serve mock-ehr -l 5180` from repo root.

---

## Acceptance criteria

| Criterion | Validation |
|-----------|------------|
| Flag default false, existing tests pass | CI / local vitest |
| No changes to kit entry, insert-at-cursor, matcher when flag off | diff review |
| Multi-tab Insert all fills all four on `soap-chart-tabs.html` | Manual checklist #1 |
| Patient mismatch blocks all writes | Manual #2 |
| Partial failure does not write to wrong section | Manual #4 |
| Profile path documented | `extension/docs/mock-ehr.md` + this spec |

---

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| `execCommand` deprecated | Same as today’s kit; profile uses insertText only where needed |
| Save click varies by EHR | `after` optional; failures → `unverified` + manual copy |
| Race on slow SPA | Configurable `waitFor` timeout |
| Duplicated write logic vs page kit | Accept for POC; shared util later **only** with flag on and tests |

---

## Suggested PR split

1. **PR1:** Phases 0–2 (types, flag, mock page, profile JSON, tests match only)  
2. **PR2:** Phases 3–5 (engine + orchestrators, no UI hook)  
3. **PR3:** Phase 6 hooks + UI results (after diff ok)  
4. **PR4 (optional):** Backend audit fields  

---

## Approval

- [ ] Plan reviewed — safe to implement Phase 0–2 without hook PR  
- [ ] Approved to implement Phase 6 hooks after per-PR diff review  
- [ ] Approved optional backend audit extension (Phase 7)  

**Approver:** _______________ **Date:** _______________
