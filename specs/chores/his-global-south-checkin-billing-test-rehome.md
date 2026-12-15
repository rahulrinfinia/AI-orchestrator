# Chore: Re-home misnamed `checkin-billing.integration.test.ts`

| Status | Done (2026-09-23) |
|--------|-------------------|

## Problem

- File lived under `src/__tests__/integration/` but did **not** use Fastify `inject()` or integration `setup.ts`.
- Name implied HTTP check-in billing; tests covered **payer catalog + `resolveConsultationFee` / tariff matrix** with local Drizzle mocks.
- **`npm run test`** excluded the whole integration folder, so these tests only ran with **`npm run test:integration`**.

## Fix

1. Moved → `backend/src/modules/payerCatalog/__tests__/payer-catalog-contextual-pricing.test.ts` (runs with **`npm test`**).
2. Deleted legacy `checkin-billing.integration.test.ts`.
3. Added **`npm run test:all`** = unit + integration.
4. Comments in `vitest.config.ts` / `vitest.integration.config.ts`.

## Not in scope

- Adding vitest to GitHub `ci-develop.yml` (still lint/tsc only).
- HTTP integration for frontdesk check-in + consult estimate (future; CE covered by `consultEstimate.*` unit tests).
