# OPM-6: Render at the delivering event

## Purpose

Lines become `rendered` when the service is delivered, not when paid, and are re-adjudicated at that moment. Fixes F-6. Design: AD-9, AD-10.

## User stories

US-4, US-7

## Scope

### Backend

- New helper `markReceiptLinesRendered(organizationId, sourceType, sourceId, renderedBy)` in `rcm/shared/`:
  - Updates only `fulfillment_status='pending'` lines on `draft` receipts to `rendered`, with `rendered_at`, `rendered_by`.
  - Re-runs adjudication for each line it renders (POS §1).
  - Lines on non-draft receipts are left unchanged and logged.
- Laboratory / radiology: call from `clinical/orders/orderCompletion.service.ts` `maybeCompleteOrderWhenAllItemsReleased` when the order completes (`source_type='diagnostic_order'`, `source_id=<orderId>`).
- Procedures: `procedure.performed` handler (`rcm/shared/handlers.ts`) inserts with `fulfillmentStatus='rendered'`. Lock guard from OPM-3 applies.

### Out of scope this slice

- **Pharmacy (DEC-8).** Pharmacy billing is handled by the separate ERP integration; no render hook is added for prescriptions or dispensing.

## Acceptance criteria

- [ ] Completing a lab/radiology order renders its pending lines on draft receipts only, re-adjudicated.
- [ ] Procedure lines are created rendered.
- [ ] Declined, cancelled and referred-out lines are never changed.
- [ ] Lines on finalized receipts are never changed.
- [ ] No code in this slice touches pharmacy or prescription lines.

## Test cases

| ID | Given | When | Then |
|---|---|---|---|
| TC-6.1 | Lab order, line `pending`, draft receipt | last item released → order completes | line `rendered`, `rendered_at` set, adjudication re-run |
| TC-6.2 | Lab order, line `declined` | order completes | line stays `declined` |
| TC-6.3 | — | `procedure.performed` | new line `rendered` |
| TC-6.4 | Lab order, line `pending`, receipt `finalized` | order completes | line unchanged |
| TC-6.5 | Lab line pending; PA approved after ordering | order completes | line `payer_type` reflects the approved PA |

## Specs

SP-2, SP-4, SP-8
