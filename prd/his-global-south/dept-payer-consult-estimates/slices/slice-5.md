# CE-5: Patient-scoped estimate + receipt parity tests

## Purpose

Check-in uses **active patient coverage** (not plan picker alone); automated proof preview matches receipt.

## User stories

US-3, US-6

## Scope

### Backend

- New route: `GET /api/v1/frontdesk/patients/:patientId/consultation-estimate`
  - Query: `category`, `department`, optional `doctorId`, optional grace flags
  - Auth: frontdesk + org; patient belongs to org
  - Uses `resolvePatientPayerDetails` + same `resolveConsultationEstimate` wrapper
- Schema + integration tests

### Tests

- **Parity test:** register coverage → check-in with same dept/type → compare estimate JSON to receipt consultation line (service_code, unit_price before discounts)
- Matrix T1, T6 from technical design

### Frontend

- `useConsultationEstimate` patient mode wired to new route
- Unblocks CE-4 fully

## Acceptance criteria

- [ ] Patient with SHA coverage + ENT dept estimate matches receipt line after check-in
- [ ] Wrong org patient → 404/403
- [ ] Integration test in CI green

## Dependencies

CE-1, CE-2

## Modules

`frontdesk/patients` or `visits` routes, `payerCatalog` or shared `consultEstimate.service.ts`
