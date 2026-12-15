# OPM-2: Shared payment position

## Purpose

One definition of "amount due", "paid" and "cleared" for a visit. Design: AD-2, AD-3, AD-4.

## User stories

US-2, US-6

## Scope

### Backend

- New `rcm/shared/paymentPosition/paymentPosition.service.ts`:
  - `getVisitPaymentPosition(organizationId, visitId)` → `{ mode, exempt, expectedDue, paid, balance, cleared }`
  - `visitExpectedDueSql(visitIdExpr)`, `visitPaidSql(visitIdExpr)`, `visitClearedSql(visitIdExpr)` SQL fragments for list and queue queries
  - `visitExemptSql(visitIdExpr)`: `visit_type` in `emergency`, `ipd`, `daycare`, `maternity` (DEC-13) OR active, non-expired `patient_coverage` with `insurer_type <> 'self_pay'`
- Types in `paymentPosition.types.ts`; constants reuse `FULFILLMENT_STATUS`, `PAYER_TYPE`, `ORG_PAYMENT_METHOD`.
- Read-only. No writes to any table.

### Out of scope this slice

- Wiring into bill / queue / orders (OPM-3).

## Acceptance criteria

- [ ] Expected due follows the AD-3 table exactly, including excluding `category = 'pharmacy'` lines.
- [ ] `paid` sums all `payments` for the visit and organisation.
- [ ] `cleared` is true for postpaid, exempt, or `balance <= 0`.
- [ ] Function issues SELECTs only.

## Test cases (unit, mocked SQL)

| ID | Given (lines on visit) | Mode | Then |
|---|---|---|---|
| TC-2.1 | REG rendered patient 200; CONSULT pending patient 1000 | prepaid | expectedDue 1200 |
| TC-2.2 | CONSULT pending insurance, copay 150 | prepaid | expectedDue 150 |
| TC-2.3 | CONSULT pending, `declined` | prepaid | expectedDue 0 |
| TC-2.4 | LAB pending, payer `waiver` | prepaid | expectedDue 0 |
| TC-2.5 | TC-2.1 lines; payments 1200 | prepaid | balance 0, cleared true |
| TC-2.6 | TC-2.1 lines; no payment; visit_type `emergency` | prepaid | exempt true, cleared true |
| TC-2.7 | TC-2.1 lines; active non-self-pay coverage | prepaid | exempt true, cleared true |
| TC-2.8 | TC-2.1 lines; no payment | postpaid | cleared true; expectedDue still 1200 |
| TC-2.9 | TC-2.1 lines; payments 200 | prepaid | balance 1000, cleared false |
| TC-2.10 | TC-2.1 lines + pharmacy line pending patient 800 | prepaid | expectedDue 1200 (pharmacy excluded, DEC-8) |
| TC-2.11 | TC-2.1 lines; visit_type `ipd` (also `daycare`, `maternity`) | prepaid | exempt true, cleared true (DEC-13) |

## Specs

SP-3, SP-6
