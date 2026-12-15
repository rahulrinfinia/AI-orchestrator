# S7 — Legacy AI Controller Gating

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | S6 |
| **Goal** | Safeguard legacy ambient-notes action by gating it behind AMBIENT_MODE |

## Scope
- Modify `backend/src/modules/clinical/ai/ai.controller.ts`:
  - Under `case AI_ACTION.AMBIENT_NOTES:`, if `AMBIENT_MODE === 'v2'`, return 403 Forbidden.
  - When `AMBIENT_MODE === 'legacy'`, continue calling `handleAmbientNotes`.

## Safety & Invariants
- `AMBIENT_MODE` defaults to `legacy` in current environment; this change is a complete no-op until flag is flipped.

## Acceptance
- [ ] Tests with `AMBIENT_MODE=legacy` pass legacy AI tests.
- [ ] Tests with `AMBIENT_MODE=v2` return 403 on legacy endpoint.

## Rollback
- `git checkout backend/src/modules/clinical/ai/ai.controller.ts`
