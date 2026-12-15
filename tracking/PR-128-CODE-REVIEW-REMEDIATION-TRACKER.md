# PR #128 Code Review & Architectural Remediation Tracker

> **Document Type:** Active Engineering Code Review & Remediation Tracker  
> **Target PR:** [#128 — Hie preauth implementation](https://github.com/apeiro-care/his-global-south/pull/128)  
> **Target Branch:** `hie-preauth-implementation` $\rightarrow$ `preview`  
> **Repository:** `apeiro-care/his-global-south`  
> **Author:** Hemant G (`hemantinfinia`)  
> **Review Standard:** FlowMD Architecture Governance, `.cursor/rules/his-pr-review-lessons.mdc`, `.agents/rules/backend-coding-rules.md`, and Dr. Rishi Sen foundation docs  
> **Scope:** Strictly code introduced/modified in PR #128 commits (`bc6df7fd`, `0086ddd9`, `6ab28eab`, `e31a2f3a`, `15d88012`, `b738b213`)  
> **GitHub Reviews:**  
> - [Part 1: Initial Architectural Audit (Review #5943984944)](https://github.com/apeiro-care/his-global-south/pull/128#pullrequestreview-5943984944)  
> - [Part 2: Runtime, Mock Gating & Sync Audit (Review #5944079710)](https://github.com/apeiro-care/his-global-south/pull/128#pullrequestreview-5944079710)  
> - [Master PR Architectural Review & Remediation Plan (Comment #6956941037)](https://github.com/apeiro-care/his-global-south/pull/128#issuecomment-6956941037)  
> **Status:** Active Execution  

---

## 📊 Complete Summary of Review Findings (12 Total)

| # | Severity | Category | Title | Affected Files | Status |
|---|---|---|---|---|---|
| **1** | 🔴 P1 (Critical) | Pricing Engine | Canonical Pricing Engine Bypasses Contracted Rate Cards on Lab Items | `resolveCatalogPrice.ts` | 🟡 **PENDING REMEDIATION** |
| **2** | 🔴 P1 (Critical) | Pricing Engine | Canonical Pricing Engine Bypasses Contracted Rate Cards on Radiology Procedures | `resolveCatalogPrice.ts` | 🟡 **PENDING REMEDIATION** |
| **3** | 🔴 P1 (Critical) | Fastify Contracts | Missing Fastify Response & Param Validation Schemas on RCM Pre-Auth Routes | `preAuth.routes.ts`, `rcm.schema.ts` | 🟡 **PENDING REMEDIATION** |
| **4** | 🔴 P1 (Critical) | Integration / Mock Gate | Simulation Mode Hardcoded to `true` in Production Constants | `hieIntegration.constants.ts` | 🟡 **PENDING REMEDIATION** |
| **5** | 🟠 P2 (High) | UI / Cache Sync | Wrong QueryKey Invalidation in Consultation Drawer Breaks Orders Refresh | `ConsultationPreAuthSheet.tsx` | 🟡 **PENDING REMEDIATION** |
| **6** | 🟠 P2 (High) | Security / Vault | Missing `INTEGRATION_ENCRYPTION_KEY` Fallback & Documentation | `env.ts` | 🟡 **PENDING REMEDIATION** |
| **7** | 🟠 P2 (High) | Event Driven / Concurrency | Pre-Auth Decision Poller Emits Un-awaited Domain Events to Event Bus | `preauthPoll.worker.ts` | 🟡 **PENDING REMEDIATION** |
| **8** | 🟡 P3 (Medium) | REST Error Handling | HTTP Status Code Flattened to 502 on Adapter Submission Errors | `preAuth.service.ts` | 🟡 **PENDING REMEDIATION** |
| **9** | 🟡 P3 (Medium) | Data Integrity | Pre-Authorization Header & Line Items Inserted Outside a Database Transaction | `preAuth.service.ts` | 🟡 **PENDING REMEDIATION** |
| **10** | 🟡 P3 (Medium) | Code Style (Rule 2.1 & 2.2) | Non-Arrow Route Plugin & Controller Handler Declarations in Pre-Auth Module | `preAuth.routes.ts`, `preAuth.controller.ts` | 🟡 **PENDING REMEDIATION** |
| **11** | 🟡 P3 (Medium) | SQL Type Safety | Missing `::uuid` Type Cast on Visit Encounter Subquery in Claim Documents | `claims.service.ts` | 🟡 **PENDING REMEDIATION** |
| **12** | 🟡 P3 (Medium) | Frontend Hygiene | Fast Refresh Warning from Mixed Component & Hook Exports | `src/components/preauthPayer/index.tsx` | 🟡 **PENDING REMEDIATION** |
| **13** | 🔵 P4 (Low) | Database Schema | Missing Foreign Key Reference on `facility_integrations.facility_id` | `061_facility_integrations.sql` | ⚪ **DOCUMENTED / ADVISORY** |

---

## 🛠️ Detailed Remediation Specifications

---

### 1 & 2. Canonical Pricing Engine Bypasses Contracted Rate Cards on Lab & Radiology Items
* **Severity:** 🔴 P1 — Critical Domain & Billing Bug
* **Status:** 🟡 **PENDING REMEDIATION**
* **Affected Files:** `backend/src/modules/platform/pricing/resolveCatalogPrice.ts`
* **Root Cause:**
  In `resolveCatalogItemPrice`, `orderClause` prioritizes `options?.targetPriceListId`. `svcRows` applies `orderClause`, but `labRows` (line 95) and `radRows` (line 122) sort by default `priceOrder` (`PRICE_LIST_CODE.STANDARD`), bypassing the patient's contracted insurance rate card.
* **Fix:** Update both `labRows` and `radRows` to order by `orderClause`.

---

### 3. Missing Fastify Request & Response Serialization Schemas on RCM Pre-Auth Routes
* **Severity:** 🔴 P1 — Critical Fastify Contract Compliance
* **Status:** 🟡 **PENDING REMEDIATION**
* **Affected Files:** `backend/src/modules/rcm/preAuth/preAuth.routes.ts`, `backend/src/modules/rcm/rcm.schema.ts`
* **Root Cause:**
  9 endpoints in `preAuth.routes.ts` lack response serialization schemas and UUID validation on `:id` URL params.
* **Fix:** Define schemas in `rcm.schema.ts` and attach to all 9 endpoints.

---

### 4. Simulation Mode Hardcoded to `true` in Production Constants
* **Severity:** 🔴 P1 — Critical Integration Blocker
* **Status:** 🟡 **PENDING REMEDIATION**
* **Affected Files:** `backend/src/modules/hieIntegration/hieIntegration.constants.ts`
* **Root Cause:**
  `simulatePreAuthSubmission: true` and `preAuthResult: false` are hardcoded in `HIE_SIMULATION_CONFIG`. Every pre-auth submitted through `KenyaShaPreAuthAdapter` is intercepted by the mock simulator, given a fake `PA-SHA-SIM-...` number, never calls Kenya DHA, and auto-denies after 10 seconds.
* **Fix:** Gate with `process.env.HIE_SIMULATE_PREAUTH === 'true'` and default to `false`.

---

### 5. Wrong React Query Cache Key Invalidation in `ConsultationPreAuthSheet.tsx`
* **Severity:** 🟠 P2 — High UI / Cache Sync Bug
* **Status:** 🟡 **PENDING REMEDIATION**
* **Affected Files:** `src/components/consultation/ConsultationPreAuthSheet.tsx`
* **Root Cause:**
  Line 341 invalidates `['clinical-orders', encounterId]`, which does not exist anywhere in the frontend. The consultation workspace orders query listens on `['diagnostic-orders', encounterId, type]`.
* **Fix:** Change to `await qc.invalidateQueries({ queryKey: ['diagnostic-orders', encounterId] });`.

---

### 6. Missing `INTEGRATION_ENCRYPTION_KEY` Configuration Fallback & Documentation
* **Severity:** 🟠 P2 — Vault & Dev Environment Blocker
* **Status:** 🟡 **PENDING REMEDIATION**
* **Affected Files:** `backend/src/config/env.ts`
* **Root Cause:**
  `INTEGRATION_ENCRYPTION_KEY` has no default fallback in `env.ts`. Calling `getFacilityIntegration` throws an unhandled fatal error.
* **Fix:** Provide a safe development default in `env.ts` and document in `.env.example`.

---

### 7. Pre-Auth Decision Poller Emits Un-awaited Domain Events to Event Bus
* **Severity:** 🟠 P2 — Reliability & Concurrency Invariant
* **Status:** 🟡 **PENDING REMEDIATION**
* **Affected Files:** `backend/src/modules/hieIntegration/preauths/preauthPoll.worker.ts`
* **Root Cause:**
  `serverEventBus.emit(...)` is an `async` function returning a `Promise<void>` called without `await`.
* **Fix:** Add `await serverEventBus.emit(...)`.

---

### 8. HTTP Status Code Flattened to 502 on Adapter Submission Errors
* **Severity:** 🟡 P3 — REST Error Handling
* **Status:** 🟡 **PENDING REMEDIATION**
* **Affected Files:** `backend/src/modules/rcm/preAuth/preAuth.service.ts`
* **Root Cause:**
  `submitPreAuthorization` maps all adapter submission errors to `502 PREAUTH_UPSTREAM_FAILED`, masking client validation errors (400, 422).
* **Fix:** Preserve `err.statusCode` when present.

---

### 9. Pre-Authorization Header & Line Items Inserted Outside a Database Transaction
* **Severity:** 🟡 P3 — Data Integrity
* **Status:** 🟡 **PENDING REMEDIATION**
* **Affected Files:** `backend/src/modules/rcm/preAuth/preAuth.service.ts`
* **Root Cause:**
  Pre-authorization header insert, line items insert, and auth request update run as separate queries without `db.transaction(...)`.
* **Fix:** Wrap inside `await db.transaction(async (tx) => { ... })`.

---

### 10. Non-Arrow Route Plugin & Controller Handler Function Declarations in Pre-Auth Module
* **Severity:** 🟡 P3 — Code Style Compliance (Rule 2.1 & 2.2)
* **Status:** 🟡 **PENDING REMEDIATION**
* **Affected Files:** `backend/src/modules/rcm/preAuth/preAuth.routes.ts`, `backend/src/modules/rcm/preAuth/preAuth.controller.ts`
* **Fix:** Convert all functions to arrow syntax.

---

### 11. Missing `::uuid` Type Cast on Visit Encounter Subquery in Claim Supporting Documents
* **Severity:** 🟡 P3 — SQL Type Safety Guard
* **Status:** 🟡 **PENDING REMEDIATION**
* **Affected Files:** `backend/src/modules/rcm/claims/claims.service.ts`
* **Fix:** Change to `visitEncounterIdsSql(sql\`\${visitId}::uuid\`)`.

---

### 12. Fast Refresh Warning from Mixed Component & Hook Exports in Pluggable Payer Index
* **Severity:** 🟡 P3 — Frontend Lint & Developer Experience
* **Status:** 🟡 **PENDING REMEDIATION**
* **Affected Files:** `src/components/preauthPayer/index.tsx`
* **Fix:** Remove `export { usePreauthPayer }` re-export from `index.tsx`.
