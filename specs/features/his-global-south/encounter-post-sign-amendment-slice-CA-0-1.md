# Slice CA-0 + CA-1: Integrity hardening + amendment tracer (API)

## Approval

- [x] Product — user directed implementation 2026-09-25
- [x] Tech — AD-1…AD-4 from technical design
- **Approved by:** Rahul (via chat)
- **Date:** 2026-09-25

## Scope

CA-0: Lock dx/obs after sign; patchEncounter status via state machine.  
CA-1: Migration, note versions, amendment draft/attest APIs, v1 on sign, `encounter.amended` event, integration test.

## Validation

- `cd backend && npm run build && npm test -- src/__tests__/integration/encounter-amendment.integration.test.ts`
- Existing frontend tests unchanged
