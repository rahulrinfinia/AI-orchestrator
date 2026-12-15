# OPM-5: Doctor sign reuses consultation line

## Purpose

Exactly one consultation line per visit, rendered on sign, at the same price as check-in. Fixes F-2, F-13. Design: AD-7, AD-9.

## User stories

US-3, US-7

## Scope

### Backend

`rcm/shared/handlers.ts` `encounter.signed` handler:

1. Look for a `pending` consultation line on any non-void receipt of the visit (check-in line: `source_type='manual'`, `source_id=<visitId>`, `category='consultation'`).
2. Found and its receipt is `draft`:
   - Re-resolve code and price with `resolveConsultationFee` using the **same arguments as check-in**: contract price list from `org_payer_contracts` for the patient's plan, and the same visit category.
   - Update in place: `unit_price`, `service_code`, `fulfillment_status='rendered'`, `rendered_at=now()`, `rendered_by=<signer>`, `source_type='encounter'`, `source_id=<encounterId>`.
   - Re-adjudicate and update `payer_type`, `copay_amount`, `plan_benefit_id`, `insurance_plan`, `adjudication_error`.
3. Found but receipt is not `draft`: change nothing; log it. The bill shows `SIGNED_NOT_BILLED` (OPM-3).
4. Not found (fallback only: legacy visits, or no consultation price at check-in): insert as today, with `fulfillmentStatus='rendered'` and the same price arguments. Lock guard from OPM-3 applies.
5. Duplicate guard searches all non-void receipts of the visit for `source_type='encounter'` and `source_id=<encounterId>`.

### Out of scope this slice

- Data cleanup of legacy duplicates (read-only report only, in OPM-8).

## Acceptance criteria

- [ ] Prepaid and postpaid: after sign, one consultation line (the check-in line), `rendered`, linked to the encounter.
- [ ] Replayed `encounter.signed` makes no change.
- [ ] Sign price equals the check-in price when nothing changed in between.
- [ ] A finalized receipt is never changed by sign.

## Test cases

| ID | Given | When | Then |
|---|---|---|---|
| TC-5.1 | Prepaid visit with pending check-in CONSULT on a draft receipt | `encounter.signed` | same row id now `rendered`, `source_type = encounter`; consultation lines = 1 |
| TC-5.2 | Postpaid visit with pending check-in CONSULT | `encounter.signed` | same row `rendered`; consultation lines = 1 |
| TC-5.7 | Legacy visit with no CONSULT line | `encounter.signed` | one new CONSULT line, `rendered` |
| TC-5.3 | TC-5.1 after sign | `encounter.signed` emitted again | no insert, no update |
| TC-5.4 | Prepaid visit; coverage changed after check-in | `encounter.signed` | line re-adjudicated with current coverage |
| TC-5.5 | Insured patient; plan price list 800, default list 1000 | check-in then sign | `unit_price = 800` at both steps |
| TC-5.6 | Pending CONSULT on a `finalized` receipt | `encounter.signed` | line unchanged; bill warning `SIGNED_NOT_BILLED` |

## Specs

SP-1, SP-2, SP-5, SP-7, SP-8
