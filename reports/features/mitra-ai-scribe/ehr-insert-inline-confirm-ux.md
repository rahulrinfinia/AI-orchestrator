# Inline per-section EHR insert confirm — UX report

## Summary

Per-section **Confirm EHR insert** now renders **inside the section card** (below that section’s Insert button), not at the top of the review panel. Insert-all preview stays above the footer. Insert logic unchanged.

## Files changed

| File | Change |
|------|--------|
| `components/review/EhrInsertConfirmCard.tsx` | Scroll into view, focus primary confirm, Esc cancel, hint text |
| `components/review/EhrInsertSectionAlert.tsx` | Optional **Undo** button on success rows |
| `components/review/ehr-insert-review.types.ts` | **New** — shared inline confirm props type |
| `components/review/DraftSoapSectionCard.tsx` | Inline confirm + per-section undo under Insert |
| `components/review/DraftAssessmentDiagnoses.tsx` | Same for assessment diagnoses insert |
| `components/review/DraftReviewPanel.tsx` | Removed top confirm; wires inline props; Insert all above footer |
| `components/review/useDraftReviewPanel.ts` | `canUndoInsertForSection()` for inline undo |

## Behavior

- One pending confirm at a time (existing `insertSection` clears prior pending).
- Confirm appears under the clicked section’s Insert control; success/error + **Undo** in that card via `EhrInsertSectionAlert`.
- Footer **Undo insert** removed (undo is per-section inline).
- **Insert all** preview: after SOAP list, before `DraftReviewFooter`.

## Verification

```bash
cd extension && npm run lint && npm run typecheck && npm test && npm run build
```

All passed. Not pushed.

## Manual check

1. Approved fixture → Insert Subjective → confirm card opens **in Subjective card**, scrolled into view, focus on Confirm.
2. Insert Objective → Subjective confirm closes; Objective shows its own confirm.
3. Esc cancels; Enter on focused Confirm submits.
4. After insert, green alert + **Undo** in same section.
5. Insert all still opens preview near footer.
