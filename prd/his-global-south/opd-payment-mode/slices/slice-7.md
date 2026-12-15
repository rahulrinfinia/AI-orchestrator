# OPM-7: Backend prepaid hold

## Purpose

Enforce the prepaid hold on the server. Fixes F-7. Design: AD-5, AD-8.

## User stories

US-5, US-6

## Scope

### Backend

- `backend/src/shared/http-errors.ts`: add `PAYMENT_REQUIRED` (HTTP 402).
- New guard `assertPrepaidCleared(organizationId, visitId)` in `rcm/shared/paymentPosition/`, using OPM-2.
- Apply to:
  - `POST /api/frontdesk/visits/:visitId/intake` (`frontdesk/intake/intake.routes.ts` → `createVisitIntake`)
  - `POST /api/clinical/encounters` for the `opd` and `followup` visit types only (check-in stores follow-ups as `visit_type = 'followup'`) (`clinical/encounters/encounters.service.ts` `createEncounter`). Subject to sign-off PS-2.
  - `POST /api/clinical/orders/:id/results`, `PUT /api/clinical/orders/:id`, `POST /api/clinical/orders/items/:itemId/status`: reject when the order is not runnable (OPM-3 rule)
- Do not apply to: emergency auto-open (`clinical/handlers.ts`), intake `PATCH`, order placement, encounter sign.
- Visit types follow the AD-8 table: `emergency`, `ipd`, `daycare`, `maternity` never held; `laboratory`, `radiology`, `nursing`, `tele` held only through the order rule; `pharmacy` out of scope.
- Fastify response schemas include the 402 shape.

### Frontend

- `showApiErrorToast` (user-initiated actions, VISIT-ENCOUNTER §2) shows the 402 message on intake start, consultation start and lab/radiology actions.

## Acceptance criteria

- [ ] Prepaid, self-pay, balance > 0 → 402 `PAYMENT_REQUIRED` on every listed endpoint.
- [ ] Same calls succeed after payment, in postpaid, for emergency visits, and for insured patients.
- [ ] Ordering and signing are never rejected for payment.

## Test cases (integration)

| ID | Given | When | Then |
|---|---|---|---|
| TC-7.1 | Prepaid, self-pay, balance 1000 | `POST …/intake` | 402 `{ code: 'PAYMENT_REQUIRED' }` |
| TC-7.2 | TC-7.1 after payment 1000 | `POST …/intake` | 201 |
| TC-7.3 | Prepaid, self-pay, balance > 0, OPD visit | `POST /api/clinical/encounters` | 402 |
| TC-7.4 | Prepaid, emergency visit, balance > 0 | `POST …/intake`, `POST /api/clinical/encounters` | success |
| TC-7.5 | Prepaid, insured patient, balance > 0 | `POST …/intake` | 201 |
| TC-7.6 | Postpaid, balance > 0 | `POST …/intake` | 201 |
| TC-7.7 | Prepaid, self-pay, unpaid lab order | `POST /api/clinical/orders/:id/results` | 402 |
| TC-7.8 | Prepaid, self-pay, balance > 0, encounter open | `POST /api/clinical/orders` (place order) and sign | success |
| TC-7.9 | Prepaid, self-pay, balance > 0, visit type `laboratory` | `POST /api/clinical/encounters` | success (held only via order rule) |

## Specs

DEC-4, SP-6, SP-7, SP-9; POINT-OF-SERVICE-ADJUDICATION §2 (ordering never blocked); PS-2
