# S11 — Review Panel UI (with Drawer, Warnings & Retries)

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | S9 |
| **Goal** | Side-by-side HITL review panel for SOAP drafts |

## Scope
- Create `src/components/ambient/AmbientDraftPanel.tsx`:
  - Renders section cards (Subjective, Objective, Assessment, Plan) with `Accept`, `Edit`, `Dismiss`.
  - Disables `Accept` if `isNotDiscussed: true`.
  - Renders Medications as read-only card with `"AI Suggested Medications (Reference Only)"` badge (no Accept/Edit).
  - Amber allergy warnings alert banner at top.
  - Collapsible transcript box with timestamped speaker utterances.
  - Error banner with `Retry` button if session is `failed`.

## Safety & Invariants
- Component unmounted from workspace; no impact on existing consultation flow.

## Acceptance
- [ ] `npm run typecheck` passes and component renders mocked session drafts properly.

## Rollback
- Delete `src/components/ambient/AmbientDraftPanel.tsx`.
