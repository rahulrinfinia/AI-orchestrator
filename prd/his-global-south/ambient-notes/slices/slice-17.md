# S17 — End-to-End Verification & Default Flag Flip

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | S15, S16 |
| **Goal** | Run end-to-end smoke verification and flip default AMBIENT_MODE to 'v2' |

## Scope
- Create `scripts/e2e-ambient-smoke.ts`:
  - Verifies full flow: session creation with consent -> upload audio -> Whisper STT -> LLM labeling -> drafting -> accept draft -> sign note.
- Modify `backend/src/config/env.ts`:
  - Change default: `AMBIENT_MODE: z.enum(['legacy', 'v2']).default('v2')`.

## Safety & Invariants
- All backend and frontend components, guardrails, and tests are already in place and green.

## Acceptance
- [ ] `npx tsx scripts/e2e-ambient-smoke.ts` exits with code 0.
- [ ] Full UI walk-through completes smoothly.

## Rollback
- Set `AMBIENT_MODE.default('legacy')` in `backend/src/config/env.ts` and delete `scripts/e2e-ambient-smoke.ts`.
