# CE-1: Unified consultation estimate API (plan + department + visit type)

## Purpose

Tracer bullet: extend consultation estimate so **department** and **visit category** drive the same resolution as billing will use; rich response for UI.

## User stories

US-1 (partial), US-2 (partial), US-4 (partial), US-8

## Scope

### Backend

- Extend `GET /api/platform/insurer-plans/:planId/consultation-estimate`:
  - Query: `category`, **`department`** (code/id), optional `doctorId`
  - Response schema: add `payerServiceCode`, `serviceCatalogId`, `patientDue`, `claimAmount`, `resolutionSource`
- Refactor `getPlanConsultationEstimate` → pass `departmentId: department` to `resolveConsultationFee`
- Add `lookupPayerServiceCode(planId, serviceCode, serviceCatalogId)` from `plan_benefits`
- Fastify: `payerCatalog.schema.ts` response validation for new fields
- Unit tests: plan + ENT dept → ENT-Consult; plan only → default chain

### Frontend

- Extend `getPlanConsultationEstimate()` client with `department` param
- Add `useConsultationEstimate` hook skeleton (plan mode only in this slice)

### Out of scope this slice

- PMF fallback reorder (CE-2)
- Patient-scoped endpoint (CE-5)
- Registration UI wire (CE-3)

## Acceptance criteria (slice)

- [ ] API with `department=ent` + SHA plan returns mapped org code when Facility map exists
- [ ] Response includes `payerServiceCode` when plan benefit row exists
- [ ] OpenAPI/schema tests pass
- [ ] Backward compatible: omitting `department` behaves as today (documented deprecation path)

## Dependencies

- Facility dept columns (`default_consultation_service_id`, etc.) present
- Payer contract + item_prices seeded for pilot org

## Modules

`payerCatalog.*`, `orgPayerContracts.service.ts` (client), new hook file
