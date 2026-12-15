# EP-4: Review UI polish + bundle hygiene

## Purpose

After full session load at `ready`, keep **review interactions** cheap: fewer re-renders, collapsed transcript by default, explicit lucide imports where helpful.

## User story

As a doctor reviewing SOAP, editing one section should not lag the panel; the transcript should load content only when I expand it (session data already fetched once at ready).

## Scope

### In scope

1. **Memo** draft review section components
2. **Transcript** default collapsed; render turn list only when expanded
3. **Stable callbacks** in `useDraftReviewPanel` / `DraftsPanel`
4. **Lucide** — prefer direct icon path imports in hot files (recording + drafts) if bundle report shows lucide bloat
5. **Debounced save** — ignore stale PATCH responses (abort or request id)

### Out of scope

- New API routes
- TanStack Query migration

### Depends on

- **EP-3** — full session fetched once at terminal status; this slice assumes that contract.

---

## Design

### A. React.memo boundaries

Wrap with `memo` (custom compare if needed):

- `DraftSoapSectionCard`
- `DraftSectionEditor`
- `ConsultationTranscript` (re-render when `turns` reference or `open` changes)

Ensure `onDraftUpdated` / `onSessionUpdated` from parent use `useCallback` with minimal deps.

### B. Consultation transcript

`extension/src/features/drafts/components/review/ConsultationTranscript.tsx`:

- Default `useState(false)` for `open` (currently `true`).
- When `!open`, do not map/render turn rows (header button only).
- Optional: `aria-expanded` already implied by button pattern.

### C. Debounced draft save

`extension/src/features/drafts/hooks/useDebouncedDraftSave.ts`:

- Track `saveGenerationRef` incremented on each persist; ignore response if generation !== current at resolve time.
- Prevents out-of-order PATCH from flipping UI after rapid edits.

### D. Lucide (if needed after EP-2 build)

In files with many icons (`RecordingActivePanel`, `DraftsPanel`, review header):

```ts
import Loader2 from 'lucide-react/dist/esm/icons/loader-2';
```

Apply only where `npm run build` + chunk inspection shows benefit; do not churn every file if negligible.

---

## Files

| Action | Path |
|--------|------|
| Modify | `extension/src/features/drafts/components/review/DraftSoapSectionCard.tsx` |
| Modify | `extension/src/features/drafts/components/review/DraftSectionEditor.tsx` |
| Modify | `extension/src/features/drafts/components/review/ConsultationTranscript.tsx` |
| Modify | `extension/src/features/drafts/components/review/useDraftReviewPanel.ts` |
| Modify | `extension/src/features/drafts/DraftsPanel.tsx` |
| Modify | `extension/src/features/drafts/hooks/useDebouncedDraftSave.ts` |
| Optional | `extension/src/features/recording/components/RecordingActivePanel.tsx` (lucide imports) |

---

## Tasks (ordered)

1. Add `memo` to section card + editor; fix callback stability in `useDraftReviewPanel`.
2. Transcript default collapsed + conditional body render.
3. Save generation guard in `useDebouncedDraftSave`.
4. Run build; spot-check lucide; apply direct imports only if chunk size drops.
5. Manual: open review, expand transcript, edit two sections quickly, approve/copy smoke.

---

## Acceptance criteria

| # | Criterion | Validation |
|---|-----------|------------|
| 1 | Transcript collapsed by default; expanding shows turns | Manual |
| 2 | Typing in one SOAP section does not remount sibling sections | React DevTools “highlight updates” |
| 3 | Rapid typing does not show wrong save state from stale PATCH | Manual / optional unit test on generation guard |
| 4 | `lint`, `typecheck`, `build` pass | Commands |

---

## Validation

```bash
cd projects/mitra-ai-scribe/extension
npm run lint && npm run typecheck && npm run build
```

Re-run parent spec metrics table (optional note in PR).

---

## Approval (slice)

Parent [`extension-performance.md`](../extension-performance.md) must be approved before implement.
