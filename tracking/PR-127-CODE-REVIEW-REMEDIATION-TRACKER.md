# PR #127 Code Review & Architectural Remediation Tracker

> **Document Type:** Active Engineering Remediation Tracker  
> **Target PR:** [#127 — L3 Hardening, VAPT Session Remediation, Orders Barcode & Prescriptions Validation](https://github.com/apeiro-care/his-global-south/pull/127)  
> **Target Branch:** `l3-Issues-fix-v2-backup` $\rightarrow$ `preview`  
> **Repository:** `apeiro-care/his-global-south`  
> **Author / Lead:** Rahul Ranjan (`rahul.ranjan@infiniatechnologies.com`)  
> **Review Standard:** Hemant G / FlowMD Architecture Governance & Foundation Specs  
> **Created:** 2026-11-17  
> **Status:** Active Execution  
> **Master PR Report:** [PR #127 Architectural Code Review & Remediation Report (Comment #6957176064)](https://github.com/apeiro-care/his-global-south/pull/127#issuecomment-6957176064)  

---

## 📊 Summary of Review Findings

| # | Severity | Category | Title | Affected Files | Status |
|---|---|---|---|---|---|
| **1** | 🔴 P1 (Critical) | RBAC & Permissions | Biller Granular Permission Deadlock on Invoices & Claims | `invoices.routes.ts`, `claims.routes.ts` | ✅ **COMPLETED** (Commit `17c916c1`) |
| **2** | 🔴 P1 (Critical) | ABAC & Ward Boundary | Null Bed Department Allows Cross-Ward Nurse Bed Allocation | `admissions.service.ts` | ✅ **COMPLETED** (Commit `b57554b6`) |
| **3** | 🟠 P2 (High) | Domain Modality | Diagnostic Order Cancellation Missing Modality Role Isolation | `orders.controller.ts` | ✅ **COMPLETED** (Commit `bd537f6b`) |
| **4** | 🟠 P2 (High) | State Machine Invariant | Ambiguous 404 vs 409 Conflict on Completed/Cancelled Order Cancellation | `orders.controller.ts`, `orders.service.ts` | ✅ **COMPLETED** (Commit `bd537f6b`) |
| **5** | 🔴 P1 (Critical) | Fastify Serialization | Missing Fastify Response Schemas on All Prescription Routes | `prescriptions.routes.ts`, `prescriptions.schema.ts` | ✅ **COMPLETED** (Commit `1ab9c5fe`) |
| **6** | 🟡 P3 (Medium) | Schema Hardening | Loose Body Schemas (`additionalProperties: true`) & Non-UUID Params | `prescriptions.schema.ts` | ✅ **COMPLETED** (Commit `1ab9c5fe`) |
| **7** | 🟠 P2 (High) | CQRS / UI Sync | Queue Badge Tab Counter vs List Row Scope Mismatch | `visits.service.ts`, `visitsQueue.aggregator.ts` | ✅ **COMPLETED** (Commit `88483930`) |
| **8** | 🟡 P3 (Medium) | Architecture Hygiene | Cross-Module Barrel Import in Orders Controller | `orders.controller.ts` | ✅ **COMPLETED** (Commit `bd537f6b`) |
| **9** | 🟡 P3 (Medium) | Code Style (Rule 2.1) | Non-Arrow Route Plugin Declaration on Prescriptions | `prescriptions.routes.ts` | ✅ **COMPLETED** (Commit `1ab9c5fe`) |
| **10** | 🟡 P3 (Medium) | Error Handling & Boundary | Unhandled Generic 500 Errors in Intake Reconciliation Service | `intake.service.ts` | ✅ **COMPLETED** (Commit `4db58d14`) |
| **11** | 🔴 P1 (Critical) | Fastify Serialization | Missing Fastify Response & Param Validation Schemas on Encounters Routes | `encounters.routes.ts` | ⚪ **OUT OF SCOPE** (Untouched Base Code) |
| **12** | 🔴 P1 (Critical) | Fastify Serialization | Missing Request/Response Schemas on Core Diagnostic Order Mutations | `ordersCore.routes.ts` | ⚪ **OUT OF SCOPE** (Untouched Base Code) |
| **13** | 🟠 P2 (High) | SQL Index / Param Leak | Unvalidated `:visitId` Params & Text Casting on Invoice Routes | `invoices.routes.ts`, `invoices.service.ts` | ✅ **COMPLETED** (Commit `17e40d1b`) |
| **14** | 🟠 P2 (High) | State Machine Invariant | Missing 409 Conflict Response Schema on Item Rejection Route | `approval.routes.ts` | ✅ **COMPLETED** (Commit `bd537f6b`) |
| **15** | 🟡 P3 (Medium) | Code Style (Rule 2.1) | Non-Arrow Route Plugin Declarations across Platform, Encounters & RCM | `invoices.routes.ts` | ✅ **COMPLETED** (Commit `17e40d1b`) |
| **16** | 🟡 P3 (Medium) | Rule 3.2 Label Standard | Lowercase & Raw Field Error Messages in RCM Invoices Service | `invoices.service.ts` | ✅ **COMPLETED** (Commit `17e40d1b`) |
| **17** | 🟡 P3 (Medium) | Code Style (Rule 2.2) | Non-Arrow Controller Handler Declarations in Invoices Controller | `invoices.controller.ts` | ✅ **COMPLETED** (Commit `17e40d1b`) |
| **18** | 🟠 P2 (High) | Fastify Serialization | Missing Fastify Response Schemas on `POST /:id/cancel` | `ordersCore.routes.ts`, `orders.schema.ts` | ✅ **COMPLETED** (Commit `9523156a`) |
| **19** | 🟡 P3 (Medium) | Rule 3.2 Label Standard | Snake_case Keys in User-Facing Invoices Error Messages | `invoices.service.ts`, `invoices.schemaValidation.test.ts` | ✅ **COMPLETED** (Commit `5414291e`) |
| **20** | 🟡 P3 (Medium) | Code Style (Rule 5.1) | Non-Arrow Function Declarations in Invoices Service Exports | `invoices.service.ts` | ⚪ **OUT OF SCOPE** (Untouched Base Code) |
| **21** | 🟡 P3 (Medium) | Code Style (Rule 2.1) | Legacy Function Route Plugins across Touched Modules | `catalogs.routes.ts`, `scheduling.routes.ts`, `facility.routes.ts`, `org.routes.ts`, `planBuilder.routes.ts`, `providerMaster.routes.ts` | ⚪ **OUT OF SCOPE** (Untouched Base Code) |
| **22** | 🟡 P3 (Medium) | Code Style (Rule 5.1) | Legacy Helper Function Declarations in Touched Controllers & Schemas | `encounters.controller.ts`, `orders.schema.ts` | ✅ **COMPLETED** (Commit `984b4fcb`) |

---

## 🛠️ Detailed Remediation Specifications

---

### [x] 1. Biller Granular Permission Deadlock on Invoices & Claims
* **Severity:** 🔴 P1 — Critical Workflow Deadlock
* **Status:** ✅ **COMPLETED** (Local commit `17c916c1`)
* **Affected Files:**
  - `backend/src/modules/rcm/billing/invoices/invoices.routes.ts`
  - `backend/src/modules/rcm/claims/claims.routes.ts`
  - `backend/src/modules/rcm/billing/__tests__/invoicesAndClaims.access.test.ts`
* **Problem:**
  The Biller role (`ROLE.BILLER`) holds granular permissions (`rcm:invoices:read`, `rcm:invoices:update`, `rcm:claims:read`, `rcm:claims:update`). While visit-level invoice endpoints correctly use `withAnyPermission`, general resource routes (`GET /api/billing/invoices`, `PATCH /api/billing/invoices/:id`, `GET /api/rcm/claims/*`, `PATCH /draft/:id`) enforced strict umbrella permissions (`RCM_ACCESS_READ`, `RCM_ACCESS_WRITE`), returning `403 Forbidden` to billers.
* **Resolution:**
  Replaced single-permission guards with `withAnyPermission` combining granular and umbrella permissions:
  - `readInvoicesAuth`: `withAnyPermission([PERMISSION_CODE.RCM_INVOICES_READ, PERMISSION_CODE.RCM_ACCESS_READ])`
  - `writeInvoicesAuth`: `withAnyPermission([PERMISSION_CODE.RCM_INVOICES_UPDATE, PERMISSION_CODE.RCM_ACCESS_WRITE])`
  - `readClaimsAuth`: `withAnyPermission([PERMISSION_CODE.RCM_CLAIMS_READ, PERMISSION_CODE.RCM_ACCESS_READ])`
  - `writeClaimsAuth`: `withAnyPermission([PERMISSION_CODE.RCM_CLAIMS_UPDATE, PERMISSION_CODE.RCM_CLAIMS_CREATE, PERMISSION_CODE.RCM_ACCESS_WRITE])`
* **Verification:**
  - 15/15 tests in `invoicesAndClaims.access.test.ts` passed.
  - 22/22 test suites (183 tests) in `src/modules/rcm/` passed.

---

### [x] 2. Null Bed Department Allows Cross-Ward Nurse Bed Allocation
* **Severity:** 🔴 P1 — Inpatient Ward Boundary Leak
* **Status:** ✅ **COMPLETED** (Commit `b57554b6`)
* **Affected Files:**
  - `backend/src/modules/ipd/admissions/admissions.service.ts`
  - `backend/src/modules/ipd/admissions/__tests__/wardBedAllocationLock.test.ts`
* **Problem:**
  In `admissions.service.ts` (line 374):
  ```typescript
  if (isNurseStaff && !hasClinicalDoctorOrAdmin) {
    const nurseDepartmentId = callerAuth.profile?.department_id ?? null;
    if (!nurseDepartmentId || (bedDepartmentId && nurseDepartmentId !== bedDepartmentId)) {
      return { success: false, status: 403, body: { error: 'Nurses are restricted to allocating beds within their assigned department or ward.' } };
    }
  }
  ```
  If a bed's `bedDepartmentId` is null (e.g. unlinked overflow bed or un-migrated bed), the check evaluates to `false` for any nurse with a department ID. A General Ward nurse can allocate specialized ICU or Post-Op beds.
* **Resolution:**
  Enforce fail-closed authorization: `Boolean(nurseDepartmentId && bedDepartmentId && nurseDepartmentId === bedDepartmentId)`. If either is null or departments mismatch, returns `403 Forbidden`. Doctors and admins retain universal override.
* **Verification:**
  - 9/9 tests in `wardBedAllocationLock.test.ts` passed (including null bed department, null nurse department, and null===null bypass protection).
  - 18/18 tests across `src/modules/ipd` passed.
  - Backend build `npm run build` passed with 0 errors.
  Add unit test in `admissions.service.test.ts` verifying that nurses are blocked with `403` when attempting to allocate an unlinked or cross-ward bed.

---

### [x] 3. Diagnostic Order Cancellation Missing Modality Role Isolation
* **Severity:** 🟠 P2 — Modality Domain Boundary
* **Status:** ✅ **COMPLETED** (Commit `bd537f6b`)
* **Affected Files:**
  - `backend/src/modules/clinical/orders/orders.controller.ts`
  - `backend/src/modules/clinical/orders/ordersCore.routes.ts`
* **Problem:**
  In `cancelDiagnosticOrderHandler`, no modality verification is performed. While `updateDiagnosticOrderHandler` enforces `RADIOLOGY_ROLES` for radiology and `LAB_ROLES` for laboratory, cancellation can currently be executed cross-modality (e.g., a lab technician cancelling an MRI order).
* **Resolution:**
  Look up the order modality using `svc.getDiagnosticOrderType(id, req.auth.organizationId!)`. If caller does not possess clinical doctor or admin roles, enforce modality match:
  - If `orderType === ORDER_TYPE.RADIOLOGY`, require `hasAnyRole(roles, RADIOLOGY_ROLES)`.
  - If `orderType === ORDER_TYPE.LABORATORY`, require `hasAnyRole(roles, LAB_ROLES)`.
* **Verification:**
  - Controller tests verify that lab staff cannot cancel radiology orders, and vice versa.
  - 18/18 test suites in `src/modules/clinical/orders/` passed.

---

### [x] 4. Ambiguous 404 vs 409 Conflict on Completed/Cancelled Order Cancellation
* **Severity:** 🟠 P2 — State Machine Invariant
* **Status:** ✅ **COMPLETED** (Commit `bd537f6b`)
* **Affected Files:**
  - `backend/src/modules/clinical/orders/orders.controller.ts`
  - `backend/src/modules/clinical/orders/orders.service.ts`
  - `backend/src/modules/clinical/orders/__tests__/orderCancellation.service.test.ts`
* **Problem:**
  When an order is already `completed` or `cancelled`, `svc.cancelDiagnosticOrder` returns `null` because of the `NOT IN ('completed', 'cancelled')` SQL clause. The controller sends:
  `reply.code(404).send({ error: 'Order not found or already completed/cancelled' })`.
  Conflating non-existent records with invalid state transitions violates REST principles and foundation specs.
* **Resolution:**
  - If the order does not exist in the tenant $\rightarrow$ return `404 Not Found`.
  - If the order exists with status `completed` or `cancelled` $\rightarrow$ return `409 Conflict` (`"Cannot cancel an order that is already completed or cancelled"`).
* **Verification:**
  - `orderCancellation.service.test.ts` asserts `409 Conflict` on terminal orders.
  - 18/18 test suites in `src/modules/clinical/orders/` passed.

---

### [x] 5. Missing Fastify Response Schemas on All Prescription Routes
* **Severity:** 🔴 P1 — Fastify Response Serialization Conformance
* **Status:** ✅ **COMPLETED** (Commit `1ab9c5fe`)
* **Affected Files:**
  - `backend/src/modules/clinical/prescriptions/prescriptions.routes.ts`
  - `backend/src/modules/clinical/prescriptions/prescriptions.schema.ts`
* **Problem:**
  PR #47 lessons (`.cursor/rules/his-pr-review-lessons.mdc`) require every route to declare `schema.response` for success and error codes. `prescriptions.routes.ts` only declared request schemas (`querystring`, `params`, `body`).
* **Resolution:**
  - Defined `prescriptionErrorResponseSchema`, `createPrescriptionResponseSchema`, `appendPrescriptionItemsResponseSchema`, `prescriptionDetailResponseSchema`, and `prescriptionListResponseSchema` in `prescriptions.schema.ts`.
  - Wired `schema.response` on `GET /`, `GET /:id`, `POST /`, and `PATCH /:id/items` with 200, 201, 400, 403, 404, 409 status codes.
* **Verification:**
  - 37/37 tests across `src/modules/clinical/prescriptions/` passed.
  - 378/378 tests across the entire `src/modules/clinical/` suite passed.
  - Backend build `npm run build` and frontend `npx tsc -b` passed with 0 errors.

---

### [x] 6. Prescription Schema Hardening (`additionalProperties: false` & UUID Validation)
* **Severity:** 🟡 P3 — API Security & Type Safety
* **Status:** ✅ **COMPLETED** (Commit `1ab9c5fe`)
* **Affected Files:**
  - `backend/src/modules/clinical/prescriptions/prescriptions.schema.ts`
  - `backend/src/modules/clinical/prescriptions/__tests__/prescriptions.routes.test.ts`
* **Problem:**
  - `prescriptionIdParamsSchema` used `{ type: 'string', minLength: 1 }` without UUID format enforcement.
* **Resolution:**
  Added `{ type: 'string', format: 'uuid', errorMessage: 'Prescription ID must be a valid UUID' }` on `:id` in `prescriptionIdParamsSchema`. Added dedicated test coverage verifying non-UUID IDs are rejected with 400 Bad Request.
* **Verification:**
  - Route tests verify that non-UUID IDs return 400 Bad Request.

---

### [x] 7. Queue Badge Tab Counter vs List Row Scope Desync
* **Severity:** 🟠 P2 — UI/CQRS State Desynchronization
* **Status:** ✅ **COMPLETED** (Commit `88483930`)
* **Affected Files:**
  - `backend/src/modules/frontdesk/visits/visits.service.ts`
  - `backend/src/modules/orchestration/queries/visitsQueue.aggregator.ts`
  - `backend/src/modules/frontdesk/visits/__tests__/visitStatsScope.test.ts`
* **Problem:**
  `visitsQueue.aggregator.ts` matches `queue_scope === 'mine'` using:
  `COALESCE(v.attending_provider_id, active_enc.active_provider_id) = ${scope.profileId}::uuid`.
  `visits.service.ts` (which powers header tab badges like `waiting_count`, `in_progress_count`) previously only checked:
  `visits.attending_provider_id = ${scope.profileId}::uuid`.
  Tab counts showed `0` even when list rows showed assigned patients.
* **Resolution:**
  - Defined `effectiveProviderSql` in `getVisitStats` (`visits.service.ts`) using `COALESCE(visits.attending_provider_id, (SELECT COALESCE(e.attending_provider_id, e.provider_id) FROM encounters e WHERE e.visit_id = visits.id AND e.organization_id = visits.organization_id AND e.status IN (openStatuses) ORDER BY e.updated_at DESC NULLS LAST, e.created_at DESC LIMIT 1))`.
  - Wired `effectiveProviderSql` into `queueScopeMatch` (`mine` and `unassigned`), `providerMatch`, `unassigned_count`, and `scopeCondition`.
  - Aligned `providerFilter` in `visitsQueue.aggregator.ts` with `COALESCE(v.attending_provider_id, active_enc.active_provider_id)`.
* **Verification:**
  - 7/7 unit & edge-case tests in `visitStatsScope.test.ts` passed.
  - 103/103 tests in `src/modules/frontdesk/` passed.
  - 60/60 tests in `src/modules/orchestration/` passed.
  - `npm run build` and `npx tsc -b` passed with 0 errors.

---

### [x] 8. Cross-Module Barrel Import in Orders Controller
* **Severity:** 🟡 P3 — Domain Boundary & Architecture Hygiene
* **Status:** ✅ **COMPLETED** (Commit `bd537f6b`)
* **Affected Files:**
  - `backend/src/modules/clinical/orders/orders.controller.ts`
* **Problem:**
  Lines 2–6 imported from `../../orchestration/index.js` (barrel import), violating Rule 1.4 and causing test bundle bloat.
* **Resolution:**
  Replaced barrel import with direct imports from dedicated submodules:
  - `import { serverEventBus } from '../../orchestration/event-bus.js';`
  - `import { evaluateOrderCoverageAndPreauth, scheduleOrderFollowUp } from '../../orchestration/order.orchestrator.js';`
* **Verification:**
  - `npm run build` passed with 0 errors.
  - 21/21 tests in `orderTerminalLock.test.ts` passed.

---

### [x] 9. Non-Arrow Route Plugin Declaration on Prescriptions
* **Severity:** 🟡 P3 — Code Style Convention (Rule 2.1)
* **Status:** ✅ **COMPLETED** (Commit `1ab9c5fe`)
* **Affected Files:**
  - `backend/src/modules/clinical/prescriptions/prescriptions.routes.ts`
* **Problem:**
  Line 17 used `export async function prescriptionsRoutes(...)` instead of canonical arrow syntax.
* **Resolution:**
  Refactored to `export const prescriptionsRoutes = async (fastify: FastifyInstance): Promise<void> => { ... }`.
* **Verification:**
  - `npm run build` passed with 0 errors.

---

### [x] 10. Unhandled Generic 500 Errors in Intake Reconciliation
* **Severity:** 🟡 P3 — Error Boundary
* **Status:** ✅ **COMPLETED** (Commit `4db58d14`)
* **Affected Files:**
  - `backend/src/modules/clinical/intake/intake.service.ts`
  - `backend/src/modules/clinical/intake/intake.controller.ts`
  - `backend/src/modules/clinical/intake/__tests__/intakeReconcile.test.ts`
* **Problem:**
  `throw new Error('Intake submission not found');` and `throw new Error('Intake already reconciled');` threw generic errors without `statusCode`, causing the controller to fallback to `400 Bad Request` instead of clean `404 Not Found` or `409 Conflict`.
* **Resolution:**
  - Used `Object.assign(new Error(...), { statusCode: 404 })` for not found and `Object.assign(new Error(...), { statusCode: 409 })` for conflict.
  - Set controller fallback to `500` for genuine unexpected server errors.
* **Verification:**
  - 7/7 tests in `intakeReconcile.test.ts` passed (including 404 and 409 asserts).
  - 382/382 tests across `src/modules/clinical/` passed.
  - `npm run build` and `npx tsc -b` passed with 0 errors.

---

### [ ] 11. Missing Fastify Response & Param Validation Schemas on Encounters Routes
* **Severity:** 🔴 P1 — Fastify Serialization & Security Guard
* **Status:** ⚪ **OUT OF SCOPE** (Untouched Base Code — Audited & Confirmed Clean of PR 127 Regressions)
* **Affected Files:**
  - `backend/src/modules/clinical/encounters/encounters.routes.ts`
  - `backend/src/modules/clinical/encounters/encounters.schema.ts`
* **Problem:**
  21 out of 22 endpoints on `encounters.routes.ts` lack request `schema.params` (no UUID validation) and `schema.response`.
* **Resolution:**
  Confirmed `encounters.routes.ts` has zero diff against `origin/preview`. Defer full refactor to dedicated encounters tech-debt ticket to avoid out-of-scope PR regression risk.

---

### [ ] 12. Missing Request/Response Schemas on Core Diagnostic Order Mutations
* **Severity:** 🔴 P1 — Fastify Serialization
* **Status:** ⚪ **OUT OF SCOPE** (Untouched Base Code — Audited & Confirmed Clean of PR 127 Regressions)
* **Affected Files:**
  - `backend/src/modules/clinical/orders/ordersCore.routes.ts`
  - `backend/src/modules/clinical/orders/orders.schema.ts`
* **Problem:**
  `POST /api/clinical/orders` and `PATCH /api/clinical/orders/:id/items` lack body/params/response schemas from legacy initial implementation.
* **Resolution:**
  Confirmed `ordersCore.routes.ts` was not modified in PR 127 (other than UUID param wired on cancel route). Defer full order creation body schema to dedicated diagnostic orders schematization ticket to preserve multi-department frontend compatibility.

---

### [x] 13. Unvalidated `:visitId` Params & Text Casting on Invoice Routes
* **Severity:** 🟠 P2 — SQL Index & Type Hygiene
* **Status:** ✅ **COMPLETED** (Commit `17e40d1b`)
* **Affected Files:**
  - `backend/src/modules/rcm/billing/invoices/invoices.routes.ts`
  - `backend/src/modules/rcm/billing/invoices/invoices.service.ts`
  - `backend/src/modules/rcm/billing/invoices/invoices.schema.ts`
  - `backend/src/modules/rcm/billing/__tests__/invoices.schemaValidation.test.ts`
* **Problem:**
  Invoice endpoints (`/api/billing/visits/:visitId/invoice`) lack params schemas, and `invoices.service.ts` executes `sql\`${visits.id}::text = ${visitId}\`` which prevents indexed UUID scans and allows non-UUID string injection.
* **Resolution:**
  - Created `invoices.schema.ts` with strict `visitIdParamsSchema`, `invoiceIdParamsSchema`, `orgServicePriceIdParamsSchema`, and request body/query schemas.
  - Wired `schema.params` to all 5 visit-scoped endpoints, invoice patch, and org-service-price deletion.
  - Replaced text casts on UUID columns (`visits.id`, `receipts.visit_id`, `payments.visit_id`, `invoices.visit_id`) with direct Drizzle `eq(...)` comparisons, restoring btree index scans.
* **Verification:**
  - 8/8 tests in `invoices.schemaValidation.test.ts` passed (verifying 400 Bad Request on non-UUID route params).
  - 23/23 test suites (191 tests) across `src/modules/rcm/` passed.

---

### [x] 14. Missing 409 Conflict Response Schema on Item Rejection Route
* **Severity:** 🟠 P2 — State Machine Invariant
* **Status:** ✅ **COMPLETED** (Commit `bd537f6b`)
* **Affected Files:**
  - `backend/src/modules/clinical/orders/approval.routes.ts`
* **Problem:**
  `POST /:itemId/reject` defined `200, 403, 404, 422` but omitted `409 Conflict`, causing serialization errors if a concurrent approval/release race occurs.
* **Resolution:**
  Added `409: orderApprovalErrorResponseSchema` to `POST /:itemId/reject` route schema.
* **Verification:**
  - 18/18 test suites (139 tests) across `src/modules/clinical/orders/` passed.

---

### [x] 15. Non-Arrow Route Plugin Declarations on Invoices Routes
* **Severity:** 🟡 P3 — Code Style Convention (Rule 2.1)
* **Status:** ✅ **COMPLETED** (Commit `17e40d1b`)
* **Affected Files:**
  - `backend/src/modules/rcm/billing/invoices/invoices.routes.ts`
* **Problem:**
  `invoices.routes.ts` used legacy `export async function invoicesRoutes(fastify: FastifyInstance)` syntax rather than canonical FlowMD arrow plugin syntax.
* **Resolution:**
  Refactored to `export const invoicesRoutes = async (fastify: FastifyInstance): Promise<void> => { ... }`.
* **Verification:**
  - `npm run build` and `npx tsc -b` passed with 0 errors.

---

### [x] 16. Lowercase & Raw Field Error Messages in RCM Invoices Service
* **Severity:** 🟡 P3 — Rule 3.2 Label Standard
* **Status:** ✅ **COMPLETED** (Commit `17e40d1b`)
* **Affected Files:**
  - `backend/src/modules/rcm/billing/invoices/invoices.service.ts`
* **Problem:**
  `error: 'amount must be a positive number'` violated Title Case human-readable label convention.
* **Resolution:**
  Updated to `error: 'Amount must be a positive number'`.
* **Verification:**
  - `invoices.schemaValidation.test.ts` verified Title Case error message returned on zero/negative amounts.

---

### [x] 17. Non-Arrow Controller Handler Declarations in Invoices Controller
* **Severity:** 🟡 P3 — Code Style Convention (Rule 2.2)
* **Status:** ✅ **COMPLETED** (Commit `17e40d1b`)
* **Affected Files:**
  - `backend/src/modules/rcm/billing/invoices/invoices.controller.ts`
* **Problem:**
  Handlers used `export async function *Handler` instead of `export const *Handler = async (...) => ...`.
* **Resolution:**
  Refactored all 10 handlers to arrow function format with explicit `: Promise<void>`.
* **Verification:**
  - `npm run build` and `npx tsc -b` passed with 0 errors.

---

### [x] 18. Missing Fastify Response Schemas on `POST /:id/cancel`
* **Severity:** 🟠 P2 — Fastify Response Serialization (Rule 3.3 / PR #47)
* **Status:** ✅ **COMPLETED** (Commit `9523156a`)
* **Affected Files:**
  - `backend/src/modules/clinical/orders/ordersCore.routes.ts`
  - `backend/src/modules/clinical/orders/orders.schema.ts`
* **Problem:**
  `POST /api/clinical/orders/:id/cancel` defined `schema.params: diagnosticOrderIdParamsSchema` but lacked `schema.response`. The handler returns `200` (`{ success: true, order }`), `403`, `404`, and `409` conflict errors. Missing response schemas violate PR #47 review lessons and allow unsanitized payload leakage.
* **Resolution:**
  Defined `cancelOrderSuccessResponseSchema` and `cancelOrderErrorResponseSchema` in `orders.schema.ts` and attached `response: { 200: cancelOrderSuccessResponseSchema, 403: cancelOrderErrorResponseSchema, 404: cancelOrderErrorResponseSchema, 409: cancelOrderErrorResponseSchema }` in `ordersCore.routes.ts`.
* **Verification:**
  - 18/18 test suites (139 tests) in `src/modules/clinical/orders/` passed.
  - TypeScript build `npm run build` passed with 0 errors.

---

### [x] 19. Snake_case Keys in User-Facing Invoices Error Messages
* **Severity:** 🟡 P3 — Rule 3.2 Label Standard
* **Status:** ✅ **COMPLETED** (Commit `5414291e`)
* **Affected Files:**
  - `backend/src/modules/rcm/billing/invoices/invoices.service.ts`
  - `backend/src/modules/rcm/billing/__tests__/invoices.schemaValidation.test.ts`
* **Problem:**
  `invoices.service.ts` returned raw snake_case keys in user-facing error strings (line 391 `service_code, service_name, and unit_price are required` and line 602 `Invalid payment_method`), violating Rule 3.2 requiring Title Case human-readable labels.
* **Resolution:**
  Updated to `'Service Code, Service Name, and Unit Price are required'` and `'Invalid Payment Method. Allowed: ...'`, aligning unit tests in `invoices.schemaValidation.test.ts`.
* **Verification:**
  - 14/14 tests in `invoices.schemaValidation.test.ts` passed.
  - 36/36 tests in `src/modules/rcm/billing/` passed.

---

### [ ] 20. Non-Arrow Function Declarations in Invoices Service Exports
* **Severity:** 🟡 P3 — Code Style Convention (Rule 5.1 / PR #120)
* **Status:** ⚪ **OUT OF SCOPE** (Untouched Base Code)
* **Affected Files:**
  - `backend/src/modules/rcm/billing/invoices/invoices.service.ts`
* **Problem:**
  While `listInvoices` and `patchInvoice` are arrow functions, remaining service exports (`generateVisitInvoice`, `getVisitInvoice`, `listOrgServicePrices`, `upsertOrgServicePriceEndpoint`, `deactivateOrgServicePrice`, `getLegacyBill`, `recordPayment`, `listVisitPayments`, `nextBillingSeq`) use legacy `export async function`.
* **Resolution:**
  Verified via git blame that all 9 function declarations originated in Aug 2026 on `origin/preview` (commits `5887f699`, `b47ab61f`) by Hemant and were not introduced in PR 127. Skipped to minimize diff churn on stable invoice handlers.

---

### [ ] 21. Legacy Function Route Plugins across Touched Modules
* **Severity:** 🟡 P3 — Code Style Convention (Rule 2.1)
* **Status:** ⚪ **OUT OF SCOPE** (Untouched Base Code)
* **Affected Files:**
  - `backend/src/modules/clinical/catalogs/catalogs.routes.ts`
  - `backend/src/modules/frontdesk/scheduling/scheduling.routes.ts`
  - `backend/src/modules/platform/facility/facility.routes.ts`
  - `backend/src/modules/platform/org/org.routes.ts`
  - `backend/src/modules/platform/planBuilder/planBuilder.routes.ts`
  - `backend/src/modules/platform/providerMaster/providerMaster.routes.ts`
* **Problem:**
  Touched routes use `export async function *Routes(fastify: FastifyInstance)` rather than `export const *Routes: FastifyPluginAsync = async (fastify) => ...`.
* **Resolution:**
  Verified via git blame that all 6 function declarations originated on `origin/preview` in Aug/Sep 2026 (commits `c20167fe`, `34d83b03`, `c3803d77`, `c2154c46`) by Hemant and were not modified in PR 127. Skipped to prevent unnecessary git diff churn on stable modules.

---

### [x] 22. Legacy Helper Function Declarations in Touched Controllers & Schemas
* **Severity:** 🟡 P3 — Code Style Convention (Rule 5.1)
* **Status:** ✅ **COMPLETED** (Commit `984b4fcb`)
* **Affected Files:**
  - `backend/src/modules/clinical/encounters/encounters.controller.ts`
  - `backend/src/modules/clinical/orders/orders.schema.ts`
* **Problem:**
  `sendEncounterError` in `encounters.controller.ts` (line 37) and `normalizeResultEntriesWire` / `normalizeOrderItemsWire` in `orders.schema.ts` used legacy `function` declarations instead of arrow functions.
* **Resolution:**
  Converted to canonical arrow functions `const sendEncounterError = ...`, `export const normalizeResultEntriesWire = ...`, and `export const normalizeOrderItemsWire = ...`.
* **Verification:**
  - `npm run build` in `backend/` passed with 0 errors.
  - 24/24 test suites (246 tests) in `src/modules/clinical/encounters/` and `src/modules/clinical/orders/` passed.

---

## 📈 Execution & Commit Log

| Date | Commit | Task | Description |
|---|---|---|---|
| 2026-11-17 | `bcd2ff78` | Pre-requisite | Allow lab and radiology staff to submit and approve order items |
| 2026-11-17 | `10cc5b80` | Housekeeping | Restore `db-setup-fresh.mjs` and consolidate local docs in gitignore |
| 2026-11-17 | `17c916c1` | Item #1 | Unblock biller access on invoice listing and claim management routes |
| 2026-11-17 | `b57554b6` | Item #2 | Enforce fail-closed ward department boundary on nurse bed allocation |
| 2026-11-17 | `bd537f6b` | Items #3, #4, #8, #14 | Isolate order cancellation by modality, disambiguate terminal conflicts & add 409 reject schema |
| 2026-11-17 | `1ab9c5fe` | Items #5, #6, #9 | Add Fastify response schemas, UUID validation & arrow plugins on prescriptions |
| 2026-11-17 | `88483930` | Item #7 | Synchronize queue badge tab counters with active encounter provider scope |
| 2026-11-17 | `4db58d14` | Item #10 | Standardize intake reconciliation 404 and 409 status code handling |
| 2026-11-17 | `17e40d1b` | Items #13, #15, #16, #17 | Harden invoice visit UUID validation, eliminate index text casts, align handlers & error labels |
| 2026-11-17 | `a4304a0e` | Docs | Translate architectural guides and workflow specs into formal English |
| 2026-11-17 | `984b4fcb` | Item #22 | Convert encounter and order helper functions to canonical arrow style |
| 2026-11-17 | `5414291e` | Item #19 | Enforce title case labels on invoice error messages and align schema tests |
| 2026-11-17 | `9523156a` | Item #18 | Attach fastify success and error response schemas to order cancellation route |
| 2026-11-17 | `c1b8907e` | Code Style | Align statement terminator semicolons on exported service arrow declarations |
| 2026-11-17 | `d2966dc9` | Architecture | Simplify backend build script to pure tsc with smart seed data path resolution |
| 2026-11-17 | `249f4186` | Architecture | Harden seed data resolution with dirname relative fallback |

