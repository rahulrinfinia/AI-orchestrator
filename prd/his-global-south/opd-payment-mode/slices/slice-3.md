# OPM-3: Payment position everywhere + receipt lock only by cashier

## Purpose

Replace the separate "is it paid" checks with OPM-2, and stop payments from locking receipts. Fixes F-3, F-4, F-5, F-11, F-12. Design: AD-2, AD-3, AD-9; DEC-10, DEC-11, DEC-12.

## User stories

US-2, US-6, US-7

## Scope

### Backend

- **Bill:** `rcm/billing/receipts/receipts.service.ts` `getVisitReceiptsBundle` returns `expected_due` and `balance` from OPM-2. Existing rendered-only totals (`patient_total`, `insurance_total`, `pending_total`) unchanged.
- **Visit queue:** `frontdesk/visits/visits.service.ts` `isVisitPaymentCleared` and the `bill_stat` lateral use `visitClearedSql`. Remove the `receipts.status = 'paid'` check (status not allowed by `receipts_status_check`).
- **Order rule:** `clinical/orders/orders.service.ts` `isRunnableSql`: keep the emergency, non-self-pay coverage and waiver branches; replace the `rendered` / `paid` / `finalized` / `invoiced` branch with `visitClearedSql` evaluated on the **ordering visit** (the visit that owns the order's receipt line), per DEC-10; postpaid → true.
- **No auto-lock on payment:** `rcm/billing/invoices/invoices.service.ts` `recordPayment`: remove the block that sets draft receipts to `finalized` (L633–651). Keep the payment insert and the invoice `paid_amount` / `balance` / `status` update.
- **Lock guard:** `rcm/shared/handlers.ts` `addReceiptItem` (and `getOrCreateReceipt` callers) check the target receipt; if it is not `draft`, skip the insert and log `receiptId`, `sourceType`, `sourceId`.
- **Derived warnings on the bill:** `getVisitReceiptsBundle` returns `billing_warnings[]`, computed (no new column):
  - `ORDERED_NOT_BILLED`: a diagnostic order or procedure on the visit with no receipt line.
  - `SIGNED_NOT_BILLED`: a signed OPD encounter whose consultation line is still `pending` on a non-draft receipt, or missing.
- Response schemas updated for `expected_due`, `balance`, `billing_warnings`.

### Frontend

- `src/pages/patientBill/index.tsx`: show expected due in prepaid; `CollectPaymentDialog` prefilled from `balance`; show `billing_warnings` as a banner on the bill.
- `src/pages/visits/components/VisitRow.tsx`: badge reads `paymentCleared` (no logic change in UI).

### Out of scope this slice

- Backend 402 enforcement (OPM-7).

## Acceptance criteria

- [ ] Prepaid self-pay visit shows the consultation amount on the bill before sign.
- [ ] After payment the queue badge clears and lab/radiology orders become runnable with every line still `pending`.
- [ ] Recording any payment leaves every receipt's `status` unchanged.
- [ ] An order placed on visit A and paid on visit A is runnable when performed on visit B.
- [ ] No line is inserted into a non-draft receipt; the bill shows the matching warning.
- [ ] Emergency and insured visits never show as held. Postpaid: no badge; orders runnable.

## Test cases

| ID | Given | When | Then |
|---|---|---|---|
| TC-3.1 | Prepaid, self-pay, pending CONSULT 1000, no payment | `GET` visit bill | `balance = 1000` |
| TC-3.2 | Prepaid, self-pay, pending LAB 500, no payment | list lab orders | `is_runnable = false` |
| TC-3.3 | Same as TC-3.2, visit `emergency` | list lab orders | `is_runnable = true` |
| TC-3.4 | Same as TC-3.2, payment 500 recorded | list lab orders | `is_runnable = true`; LAB line still `pending` |
| TC-3.5 | Same fixture | bill `balance`, queue `payment_cleared`, order `is_runnable` | all three agree |
| TC-3.6 | Postpaid org, TC-3.2 fixture | list lab orders | `is_runnable = true` |
| TC-3.7 | Prepaid, draft receipts, payment covers everything | `POST …/payments` | every receipt still `draft`; invoice `paid_amount` updated |
| TC-3.8 | LAB ordered and paid on visit A; `fulfilling_visit_id` = visit B | list lab orders | `is_runnable = true` |
| TC-3.9 | Encounter receipt `finalized`; new `order.created` for that encounter | handler runs | no line inserted; bill `billing_warnings` contains `ORDERED_NOT_BILLED` |

## Specs

SP-2, SP-6, SP-7; billing-statuses §1 (lock)
