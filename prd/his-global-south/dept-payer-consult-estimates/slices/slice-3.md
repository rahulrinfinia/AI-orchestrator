# CE-3: New Registration — dynamic insured/cash consult preview

## Purpose

Fix production bug: **ENT Department + SHA** shows correct payer code and tariff; refetch on dept/visit/plan change.

## User stories

US-1, US-2, US-4, US-7 (partial)

## Scope

### Frontend — `PatientRegister.tsx`

- Replace `planConsultEstimate` query key with full deps: `planId`, `consultEstimateCategory`, **`selectedDept`**, optional doctor
- Pass `department` to API
- Display:
  - Name: keep `deptConsultName` from dept list
  - Code badge: `payerServiceCode ?? serviceCode` from API for insured; `deptConsultCode` or API for cash
  - Tariff / claim / patient due from API fields
- **Delete** `fallbackShaClaimCode`, `fallbackShaConsultTariff`, and insured display branches using them
- Loading / error states when estimate fails
- Recompute total SHA claim = consult claim + REG-FEE (existing reg fee estimate)

### Tests

- Component or hook test: changing dept invalidates query
- Snapshot or assertion: no PMF string when mock returns ENT-Consult

### Out of scope

- Check-in (CE-4)
- Patient endpoint (CE-5)

## Acceptance criteria

- [ ] Manual: SHA L2 + ENT → SHA-ENT-CONSULT + contract price (not PMF @ 1200)
- [ ] Changing visit type OPD ↔ follow-up updates consult row
- [ ] Cash registration still shows STANDARD dept price
- [ ] `npm run lint` + `tsc -b` frontend clean

## Dependencies

CE-1, CE-2

## Modules

`PatientRegister.tsx`, `useConsultationEstimate.ts`, `orgPayerContracts.service.ts`
