# CE-4: Patient Check-in — dynamic preview (all insurers)

## Purpose

Check-in billing breakdown uses **same estimate hook** as registration; remove cash-only SHA display and hardcoded co-pay.

## User stories

US-2, US-3, US-4

## Scope

### Frontend — `PatientCheckInDialog.tsx`

- Integrate `useConsultationEstimate` in **patient mode** (requires CE-5 endpoint **or** interim planId from patient coverage if patient endpoint not ready — prefer wait for CE-5 partial)
- Insured display:
  - Show contract tariff, payer code, patient due, claim amount from API
  - Remove misleading-only `Tariff: KES {consultFee}` STANDARD strikethrough as **sole** insured signal
- Remove hardcoded `copayAmount = 500` for private/corporate — use API `patientDue`
- Follow-up grace toggle passes `followupGraceWaived` / category to API
- Keep emergency triage line behaviour; triage out of scope unless already dept-mapped

### Tests

- Hook enabled when patient + dept + encounter type set
- Insured SHA shows API tariff not local `rawConsultPrice` only

## Acceptance criteria

- [ ] SHA check-in preview shows payer code + contract tariff for ENT dept
- [ ] Private plan shows co-pay from server, not 500
- [ ] Self-pay unchanged (STANDARD + total due)
- [ ] No regression on service-line visit types

## Dependencies

CE-1, CE-2; **CE-5 patient estimate route** (can split: CE-5a backend first, then CE-4)

## Modules

`PatientCheckInDialog.tsx`, `useConsultationEstimate.ts`, frontdesk API client
