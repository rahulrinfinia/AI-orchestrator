# Chore: Order routes — declare 402/403 in Fastify `schema.response`

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Branch** | `feat/consult-estimate-ce-1` (PR #75) or follow-up |
| **Motivation** | HIS PR-review bar; avoid response-serialization 500 when handlers return payment/pre-auth gates |
| **Behavior change** | None — OpenAPI + Fastify response schema only |

## Problem

Diagnostic order handlers return **402** (`PAYMENT_REQUIRED`) and **403** (`PRE_AUTH_PENDING`, plus existing role/approval errors) via `orderPaymentGuards.ts` and `OrderServiceError`. Several routes declare partial `response` maps and omit **402** (and sometimes **403**), so a valid gate response may fail Fastify outbound validation.

Pre-auth RCM routes already spread `preAuthErrorResponses`; orders module should mirror that pattern locally.

## Non-goals

- Changing gate logic, messages, or status codes.
- Adding 402/403 to routes with **no** payment/pre-auth gates.
- Full OpenAPI for every orders route (e.g. create order) in this chore.
- Point 2 (`ORDER_PAYMENT_ERROR` dead constant) or point 3 (vitest/CI) — separate.

## Solution

### 1. Shared schema export (`orders.schema.ts`)

Add a reusable spread object (name TBD, e.g. `orderPaymentPreAuthErrorResponses`):

```ts
export const orderPaymentPreAuthErrorResponses = {
  402: orderErrorResponseSchema,
  403: orderApprovalErrorResponseSchema,
} as const;
```

- **402** → same envelope as `sendApiError` / `nestedApiErrorPayload` (`code`, `message`, `details`).
- **403** → role, approval, and `PRE_AUTH_PENDING` (already used on several routes).

Optional tiny follow-up in same file: align `orderApprovalErrorResponseSchema` `details` with `orderErrorResponseSchema` (`additionalProperties: true` on `error`) — only if a test fails; not required if shapes already pass.

### 2. Wire routes (merge into existing `response` blocks)

| Route | File | Handler | Add to `response` |
|-------|------|---------|-------------------|
| `POST …/items/:itemId/specimen-barcode` | `orderItems.routes.ts` | `generateSpecimenBarcodeHandler` | `402`, `403` (has 404/409/422) |
| `POST …/items/:itemId/status` | `orderItems.routes.ts` | `advanceOrderItemStatusHandler` | `402`, `403`, `404` (optional `400` if documented) |
| `POST …/items/:itemId/radiology-report` | `radiologyReports.routes.ts` | `upsertRadiologyReportHandler` | **`402`** (403 already present) |
| `POST …/orders/:id/results` | `ordersCore.routes.ts` | `enterOrderResultsHandler` | `402`, `403`, `404` (keep `200`) |
| `PUT …/orders/:id` | `ordersCore.routes.ts` | `updateDiagnosticOrderHandler` | **`403`** only (pre-auth on forward status; no payment gate) |
| `POST …/items/:itemId/submit-for-approval` | `approval.routes.ts` | `submitItemForApprovalHandler` | **`402`** (403/404/422 exist) |
| `POST …/items/:itemId/approve` | `approval.routes.ts` | `approveItemHandler` | **`402`** (403/404/409/422 exist) |

**Not in scope for this chore** (no payment/pre-auth gate on handler):

- `linkReportDocumentHandler`, send-out patch, cancel order, list orders, etc.

**Pattern in each route file:**

```ts
import { orderPaymentPreAuthErrorResponses, ... } from './orders.schema.js';

response: {
  200: ...,
  ...orderPaymentPreAuthErrorResponses,
  404: orderErrorResponseSchema,
},
```

For `PUT /:id`, only add `{ 403: orderApprovalErrorResponseSchema }` unless you add a full success schema later.

### 3. Tests

**Goal:** Prove HTTP **402** survives Fastify serialization (not only unit tests on guards).

**Preferred:** Extend `backend/src/__tests__/integration/orders-approval-radiology.integration.test.ts` (or add `orders-payment-gating.integration.test.ts` if file grows too large).

**Case A — 402 payment required (item-level gate)**

- Route: `POST /api/clinical/orders/items/:itemId/radiology-report` (or `specimen-barcode` for lab-only path).
- Mock: queue / override Drizzle `select` so `getDiagnosticOrderItemPaymentStatus` returns `PAYMENT_STATUS.PENDING` (from `frontdesk.constants.js`, not raw `'pending'` string unless mock row uses DB value — confirm column stores same literal as `PAYMENT_STATUS.PENDING`).
- Pre-auth: must **not** block (mock gate clear or default mock returns no PA block).
- Roles: radiographer/clinical (existing test auth).
- Assert:
  - `statusCode === 402`
  - `body.error.code === API_ERROR_CODE.PAYMENT_REQUIRED` (import from `shared/api-errors`)
  - `body.error.message` non-empty
  - `Array.isArray(body.error.details)`

**Case B — 403 pre-auth pending (optional in same PR)**

- Same route with `payment_status` cleared/settled and `getDiagnosticOrderItemPreAuthGate` → `{ blocked: true, ruleName: 'Test Rule' }`.
- Assert `403`, `PRE_AUTH_PENDING`, message contains rule label.

**Case C — regression**

- Existing `POST radiology-report returns 201` still passes with paid/cleared payment mock (explicitly queue `payment_status: cleared` if default mock is ambiguous).

Run:

```bash
cd backend && npm run build && npm run test && npm run test:integration -- orders-approval-radiology
```

(or full integration if fast enough).

### 4. Manual smoke (optional)

- Lab item pending payment → specimen barcode → 402 JSON in browser/network tab (not 500).

## Files touched (expected)

| File | Change |
|------|--------|
| `backend/src/modules/clinical/orders/orders.schema.ts` | Export `orderPaymentPreAuthErrorResponses` |
| `backend/src/modules/clinical/orders/orderItems.routes.ts` | Wire 402/403 on 2 routes |
| `backend/src/modules/clinical/orders/ordersCore.routes.ts` | Wire on results (+ 403 on PUT) |
| `backend/src/modules/clinical/orders/radiologyReports.routes.ts` | Wire 402 |
| `backend/src/modules/clinical/orders/approval.routes.ts` | Wire 402 on submit + approve |
| `backend/src/__tests__/integration/orders-approval-radiology.integration.test.ts` | (+/- new file) 402 integration case |

## Risks

| Risk | Mitigation |
|------|------------|
| Integration mock doesn’t hit payment select shape | Copy SQL/table pattern from approve queue helper; use `createQueuedDrizzleOverride` |
| Declaring 402 breaks swagger for routes that never returned it | Same payload handlers already send; schema catches up |
| `PUT /:id` success still undeclared | Only add 403 in this chore; don’t block on full PUT response schema |

## Done when

- [x] All seven route rows in table declare the listed status codes.
- [x] At least one integration test asserts **402** + `PAYMENT_REQUIRED` through Fastify inject.
- [x] `npm run build`, targeted integration green (`orders-approval-radiology` — 22 passed).

## Approval

<!-- Human: uncomment when ready to implement -->

<!-- Approved: YYYY-MM-DD -->
