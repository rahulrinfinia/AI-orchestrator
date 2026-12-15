# OPM-4: Check-in bill (same for both modes)

## Purpose

Create check-in lines through adjudication, with the same code path in both modes, without hand-written money columns. Fixes F-8; prepares F-2.

## User stories

US-2, US-3

## Scope

### Backend

- `rcm/shared/handlers.ts`: export `addReceiptItem`; add optional `fulfillmentStatus` (default unchanged: `pending`).
- `rcm/billing/receipts/receipts.service.ts` `initializeCheckInReceipt`:
  - Registration line: `rendered`, both modes (DEC-3).
  - Consultation line: `pending`, both modes (DEC-3). The mode only affects payment holds, not which lines are created.
  - Both lines via `addReceiptItem` (adjudication runs; trigger sets money columns). Remove direct `patient_amount` / `claimed_amount` writes.
- Fix the stale comment on `getOrCreateVisitReceiptShell` ("Not called at check-in").

### Out of scope this slice

- Sign behaviour (OPM-5).

## Acceptance criteria

- [ ] Prepaid check-in: one rendered REG line and one pending CONSULT line on the visit-level receipt, `payer_type` from adjudication.
- [ ] Postpaid check-in: identical lines to prepaid (REG rendered, CONSULT pending).
- [ ] No code path writes `patient_amount` / `claimed_amount` directly at check-in.

## Test cases

| ID | Given | When | Then |
|---|---|---|---|
| TC-4.1 | Prepaid org, self-pay, CONSULT price 1000, REG price 200 | check-in | REG `rendered`; CONSULT `pending`, `payer_type = patient` |
| TC-4.2 | Postpaid org, same prices | check-in | REG `rendered`; CONSULT `pending` (same as prepaid) |
| TC-4.3 | Prepaid org | check-in | inserted values contain no `patient_amount` / `claimed_amount` keys (mock assertion) |
| TC-4.4 | Prepaid org, insured patient with copay 150 | check-in | CONSULT `payer_type = insurance`, `copay_amount = 150` |

## Specs

SP-1, SP-3, SP-8
