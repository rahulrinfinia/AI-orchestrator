# OPM-8: End-to-end verification and CI parity

## Purpose

Prove the feature end to end and match CI before reporting done.

## Scope

- Integration scenarios below.
- POS §8.3 Scenario B regression (SP-11), because OPM-3/4/5/6 change where and when adjudication runs.
- Read-only report query (no data changes) listing legacy visits with:
  - a rendered check-in consultation line,
  - more than one consultation line,
  - receipts finalized by the old auto-lock while lines were still pending.
- Update `visits.clearance.test.ts` and any existing tests that assumed the old rules (including `orderGating.test.ts`).
- Update `docs/schema/public.organizations.md` if not done in OPM-1.
- Mark slices `merged` in [status.yaml](./status.yaml).

## Acceptance criteria

- [ ] All TC in OPM-1…7 pass.
- [ ] E2E scenarios below pass.
- [ ] POS Scenario B passes.
- [ ] CI-parity commands pass locally.
- [ ] `git diff` shows no change to enum types, `transitionVisitStatus`, `encounter-status.ts`, the `receipt_items_payer_sync` trigger, or any file under `docs/Encounter Claims and Billing/`.

## End-to-end scenarios (integration)

| ID | Scenario | Expected |
|---|---|---|
| TC-8.1 | Prepaid self-pay: check-in → intake (402) → pay → intake → consult → sign | one CONSULT line, `rendered`; receipt still `draft`; balance 0 |
| TC-8.2 | Prepaid self-pay lab: order → results (402) → pay → results | LAB line `rendered` after results; balance 0 |
| TC-8.3 | Prepaid emergency: check-in → auto encounter → order → results | no 402 at any step |
| TC-8.4 | Postpaid self-pay: full visit, payment at end | no 402; balance at end = sum of rendered patient amounts |
| TC-8.5 | Diff review | no state machine, trigger or spec file changed |
| TC-8.6 | POS §8.3 Scenario B (covered service, copay) | passes as specified in POS §8.3 |
| TC-8.7 | Prepaid: pay → cashier clicks Finalise → doctor signs | receipt stays `finalized`; line unchanged; bill shows `SIGNED_NOT_BILLED` |

## CI-parity commands

```bash
npm run lint                 # his-global-south root
npx tsc -b                   # his-global-south root
cd backend && npm run build
# backend integration tests
```
