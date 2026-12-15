# Feature report: Encounter post-sign amendment — CA-3–CA-7 (partial)

| Field | Value |
|-------|--------|
| **Branch** | `feat/encounter-post-sign-amendment-ca-3-7` |
| **Stacks on** | #81 → #80 |

## Delivered in this batch

- **CA-3:** Post-sign dx/obs/vitals writes allowed only with active draft via `x-amendment-id`; audit rows on `encounter_amendment_changes`.
- **CA-4:** `POST .../amendments/:id/order-corrections` (cancel order); amend UI order cancel panel.
- **CA-5:** RCM `encounter.amended` handler — receipt/claim draft review notes, audit event; **no** consult fee.
- **CA-6 (partial):** `clinical:encounter:amend*` permissions + doctor seed; amend routes use amend-or-write gate.
- **CA-7 (partial):** `encounterClinicalLock` test stub; existing amend diff tests green.

## Follow-up commit (CA-6/7 polish)

- Amend-mode **diagnosis panel** (add/remove with `x-amendment-id`).
- **Rx create** gated post-sign via same header + audit row.
- **Locked encounter** amend requires `clinical:encounter:amend:locked`.
- **Print all versions** HTML route + UI button.
- RCM **handlers.test** for `encounter.amended` (no consult line item).

## Still open vs PRD

- Full consult **obs/ROS/exam** amend UI (header wired for bulk obs only).
- Rx **discontinue** explicit action (new Rx create is gated + audited).
- Org **amend window** config; **other author** policy.
- Version **side-by-side diff** UI; dedicated Activity feed copy.
- `consultationWorkflow` + integration suite for ENCOUNTER_LOCKED (integration folder excluded from default vitest).

## Validation

- `backend npm run build` — pass
- `encounterAmendmentDiff`, `encounterClinicalLock` tests — pass
- `npx tsc -b` (frontend) — pass
