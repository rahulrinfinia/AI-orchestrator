# EHR insert PART 2 — implementation report

**Repo:** `projects/mitra-ai-scribe`  
**Branch:** `feat/ehr-insert-e0`  
**Commit:** `996d985` — feat(ehr-insert): E0a Method B patient read; remove adapter stack  
**Push:** not pushed (per request)

## Files deleted

- `extension/src/ehr/adapters/mock-patient-v1.json`
- `extension/src/ehr/adapters/mock-soap-v1.json`
- `extension/src/ehr/adapters/mock-soap-single-v1.json`
- `extension/src/ehr/adapter-registry.ts`
- `extension/src/ehr/insert-adapters.ts`
- `extension/src/ehr/adapter-validation.ts`
- `extension/src/ehr/scrape-patient-context.ts`
- `extension/src/ehr/ehr-insert.service.ts`
- `extension/src/ehr/detect-patient-context.ts` (logic inlined into injectable `scripting.ts`)
- `extension/src/content/ehr-bridge.ts`
- `extension/src/browser/content-scripts.ts`
- `extension/src/features/drafts/components/review/EhrInsertPanel.tsx`

## Key files added/changed (PART 2 scope)

- **Method B:** `extension/src/ehr/read-patient-context.ts`, `extension/src/browser/scripting.ts` (self-contained inject + `allFrames` merge), `permissions.ts`, `tabs.ts`
- **UI:** `RecordingShell.tsx`, `StartRecordingPanel.tsx`, `PatientContextConfirm.tsx` (button load, ambiguous DOB gate); `DraftReviewPanel.tsx` (no insert panel)
- **Build/docs:** `extension/scripts/build.mjs` (no ehr-bridge bundle), `extension/docs/mock-ehr.md`
- **Backend E0a/E0b/E0c bundle in same commit:** migrations 0006–0010, `/v1/me` `dateFormat`, sessions patient context, ICD/diagnoses modules, `shared/patient-match`, `shared/icd-format`, `mock-ehr/`
- **Kept for E1:** `fill-engine.ts`, `browser/messaging.ts`, `ehr-messaging.constants.ts`

## Verification

| Check | Result |
|-------|--------|
| `rg 'adapters/.*\.json\|adapter-registry\|matchUrls' extension/src` | clean |
| Manifest required EHR hosts | none (optional host permissions only) |
| Backend `npm run build` + `npm test` | 17/17 unit tests pass |
| Extension `npm run typecheck` + `npm run build` | pass (chromium + firefox) |
| Extension `npm run lint` | **fail** — 12 pre-existing errors (inline styles in orb/visualizer; unused `CopilotPanel` in `AuthShell.tsx`) — not introduced in PART 2 diff |
| Backend `npm run test:integration` | 23 skipped (no `TEST_DATABASE_URL` / integration env in this run) |
| Manual: login → record → copy | **UNVERIFIED** (not exercised in this session) |
| Mock EHR Method B click path | **UNVERIFIED** (needs `npx serve mock-ehr -l 5180` + loaded extension) |

## PART 1 (prior)

- Orchestrator E0 plan + solution doc fixes: commits `56ec0df` (hub), `bd6ac87` (mitra docs only).
