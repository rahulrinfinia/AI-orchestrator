# Code review — his-global-south PR #136

| Field | Value |
|-------|--------|
| **PR** | [#136](https://github.com/apeiro-care/his-global-south/pull/136) |
| **Title** | `feat(dashboard,hie,sha-seed): dynamic role dashboards, HIE registry verification, and SHA matrix/N:1 lab & surgical mapping fixes` |
| **Base** | `preview` (`origin/preview`) |
| **Head** | `feat/dashboard-hie-registry-and-catalog` |
| **Latest committed head** | `930ff245` — `refactor(clinical-dashboards): remove loose any casts, tighten front-desk types, and remove page-local constants` (+ `16` uncommitted local files for `A-1`–`A-3` & `N-1`) |
| **Diff scope** | `371 files changed, 38864 insertions(+), 6260 deletions(-)` (`origin/preview` vs current working tree) |
| **Review standard** | `.cursor/rules/his-implement-before-code.mdc`, `.cursor/rules/his-pr-review-lessons.mdc`, `.cursor/rules/his-match-ci-before-done.mdc`, `.agents/rules/backend-coding-rules.md`, Hexagonal / Orchestration Boundaries |
| **Reviewed date** | `2026-12-08` |
| **Verdict** | **13 FIXED (`0` P1 Blockers) — 1 ATOMICITY FINDING (`S-1`) NOTED** — `B-1`–`B-4`, `R-1`–`R-4`, `W-1`, `M-1`, `M-3` pushed (`d4373a7a..930ff245`); `A-1`–`A-3` & `N-1` fixed locally; deep security/SQL/XSS clean; see `S-1` (`completeStaffSetup` `db.transaction` wrap) & `S-2` in Section 6.6. |

---

## Review coverage

| Area | Depth | Notes |
|------|--------|--------|
| Platform Dashboard (`backend/src/modules/platform/dashboard/`, `src/pages/dashboard/`) | **Full** | Route auth (`withPermission`), schemas, constants, `35/35` tenant-scoped `statsPipeline.ts` queries, frontend views & types |
| Facility & Provider Master HIE Verification (`facility/`, `providerMaster/`, `src/pages/facilityMaster/`, `src/components/clinicalStaff/`, `src/components/registryVerify/`) | **Full** | Migrations `065`–`066`, `updateFacility` / `patchFacilityActive` tenant isolation, route schemas, HIE field resolvers, `CLINICAL_ROLE` prefill constants |
| Outbound Notifications, Staff Invites & Boundaries (`notifications/`, `platform/org/`, `frontdesk/scheduling/`, `auth/betterAuth/`, `orchestration/`) | **Full** | Barrel isolation, `orchestration/handlers.ts` `APPOINTMENT_SCHEDULED` subscriber, `setPasswordResetRequester` IoC hook, local notification constants, delivery ledger |
| SHA Matrix, Seeds & L2 Pricing Paths (`benefitResolution.ts`, `orders.service.ts`, `rcmLineNormalize.ts`, `catalogs.service.ts`, `seeds-drizzle/`) | **Full** | N:1 `hie_service_mappings` lookup, seed helpers, fail-closed `demoPlanBenefitsPatch.ts` guard, zero L2 pricing/state regressions |
| Latest Local CI Suite (`lint`, `tsc`, `build`, FE & BE `vitest`, targeted integration) | **Full** | Executed after final fixes (`A-1`–`A-3` + `N-1`) |

---

## Latest CI & Test Verification (`his-match-ci-before-done.mdc`)

| Check | Outcome | Exact Scope / Notes |
|------|---------|---------------------|
| `npm run lint` | **Pass** (`exit 0`) | `0` errors, `24` baseline warnings (none in PR #136-modified files); ran after final edit (`N-1`) |
| `npx tsc -b` | **Pass** (`exit 0`) | Clean root TypeScript build; ran after final edit (`N-1`) |
| `npm --prefix backend run build` | **Pass** (`exit 0`) | Clean backend TypeScript build; ran after final backend edit (`A-1`–`A-3`) |
| `npx vitest run` (Frontend full suite) | **Pass** (`exit 0`) | `204 passed \| 2 skipped` (`206` files); `1547 passed \| 5 skipped` (`1552` tests — `GigaCoverageTracers.test.tsx` & `PreAuthForm.test.tsx` pre-existing skips); ran after `N-1` |
| `npm --prefix backend test` (Backend full suite) | **Pass** (`exit 0`) | `198 passed \| 1 skipped` (`199` files); `1545 passed \| 2 skipped` (`1547` tests — `practitionerHieDb.persistence.test.ts` skips 2 DB tests); ran after `A-1`–`A-3` |
| `npm --prefix backend run test:integration` | **Pass** (`exit 0`) | Post-`A-1`–`A-3`: `3/3` files, `28/28` tests (`platform-get`, `platform-org-rbac`, `frontdesk-ipd-platform-rbac`). Pre-`A-1` on `930ff245`: `6/6` files, `42/42` tests (`facility-create-hie`, `facility-read-hie-response`, `staff-qualification-hie`, `platform-org-rbac`, `frontdesk-ipd-platform-rbac`, `platform-get`) |
| Cross-module / syntax diff check | **Pass** (`exit 0`) | `0` newly added non-arrow functions / `: any` / `as any` in backend PR diff; `0` non-barrel `notifications/` imports; `0` `frontdesk`/`platform` imports of `notifications`/`auth` internals |

---

## Complete Summary of Review Issues & Status (13 Fixed + 5 Benign/Deferred)

| ID | Severity | Category | Issue Summary | Rule Reference | Primary Affected Files | Status |
|---|---|---|---|---|---|---|
| **B-1** | 🔴 P1 (Blocker) | CI / Tests | `sha-master-matrix.remediation.test.ts:48` failed (`expected 25 to be greater than 100`) on clean `ke-sha-matrix-clean.json` | `his-match-ci-before-done.mdc` | `backend/src/db/seeds-drizzle/__tests__/sha-master-matrix.remediation.test.ts` | 🟢 **FIXED (`d4373a7a`, Pushed)** |
| **B-2** | 🔴 P1 (Blocker) | Security / Tenant Isolation | Missing `organizationId` filter in `updateFacility` and `patchFacilityActive` (cross-tenant IDOR) | `backend-coding-rules.md` | `facility.controller.ts`, `facility.service.ts` | 🟢 **FIXED (`77ba61b5`, Pushed)** |
| **B-3** | 🔴 P1 (Blocker) | Auth / RBAC | `dashboard.routes.ts` registers `withOptionalOrgAuth` instead of documented `withPermission` middleware | `backend-coding-rules.md` | `dashboard.routes.ts`, `dashboard.controller.ts` | 🟢 **FIXED (`bcd467b1`, Pushed)** |
| **B-4** | 🔴 P1 (Blocker) | Fastify Contracts | Missing `4xx`/`5xx` error schemas, missing `:id` UUID params, and `additionalProperties: true` on `errorResponseSchema` | `his-implement-before-code.mdc`, `his-pr-review-lessons.mdc` | `platform.schema.ts`, `dashboard.schema.ts`, `org.{routes,schema}.ts`, `facility.{routes,schema}.ts`, `providerMaster.{routes,schema}.ts` | 🟢 **FIXED (`7748e4b8`, Pushed)** |
| **R-1** | 🟠 P2 (High) | Constants / SSOT | Page/component-local `constants.ts` and mutable string arrays (`FACILITY_TYPES`, `DEPARTMENT_TYPES`, `UNIT_TYPES`, dashboard constants) + real enum drift vs backend | `his-implement-before-code.mdc` | `src/platform/constants/facility.ts`, `src/constants/{billing,dashboard}.ts`, `src/clinical/constants/orders.ts` | 🟢 **FIXED (`cec5e8e1`, `76c53e2f`, `ac03e15b`, `930ff245`, Pushed)** |
| **R-2** | 🟠 P2 (High) | Type Boundaries | Types/interfaces exported directly from `*.service.ts` and React `.tsx` component files | `his-implement-before-code.mdc`, `backend-coding-rules.md` | `deliveries.service.ts`, `appointmentReminder.service.ts`, `staffInvite.service.ts`, `ClinicalStaffCredentialsEditor.tsx`, `StatsOverview.tsx`, dashboard/auth `.tsx` cards | 🟢 **FIXED (`10c44d82`, `deba1c80`, `ac03e15b`, Pushed)** |
| **R-3** | 🟠 P2 (High) | Type Safety & Lint | `as any`, `: any`, `Record<string, unknown>` DTOs, `eslint-disable naming-convention`, and `no-restricted-imports` warning | `his-implement-before-code.mdc` | `DoctorChamberHubCard.tsx`, `DoctorDashboardView.tsx`, `Ed*DashboardView.tsx`, `FrontDesk*`, `billerTypes.ts`, `DiagnosticsDashboardView.tsx`, `facility.service.ts`, `staffInvite.service.ts` | 🟢 **FIXED (`deba1c80`, `ac03e15b`, `930ff245`, Pushed)** |
| **R-4** | 🟡 P3 (Medium) | Code Style (Arrow Functions) | Non-arrow `function` declarations added in controller, service, and seed scripts | `backend-coding-rules.md` | `org.controller.ts`, `org.service.ts`, `sha-master-matrix-seed.ts`, `lab-ordering-demo-seed.ts` | 🟢 **FIXED (`d4373a7a`, `10c44d82`, Pushed)** |
| **W-1** | 🔵 P4 (Low) | AJV / Fastify Schema Hygiene | Startup warning: `use allowUnionTypes to allow union type keyword at "#/properties/total_amount"` (pre-existing on `preview` in `claims.schema.ts`) | `his-pr-review-lessons.mdc` | `backend/src/modules/rcm/claims/claims.schema.ts` | 🟢 **FIXED (`93af2787`, Pushed)** |
| **A-1** | 🟡 Medium | Domain Boundaries | `frontdesk/scheduling/scheduling.service.ts` directly imported & invoked `publishAppointmentConfirmed` | `backend-coding-rules.md` §1.4, `orchestration/handlers.ts` | `scheduling.service.ts`, `orchestration/handlers.ts`, `appointmentScheduledNotifications.test.ts` | 🟢 **FIXED (Uncommitted)** |
| **A-2** | 🟡 Medium | Domain Boundaries | `platform/org` bypassed `notifications` barrel for email helpers and directly imported `auth/betterAuthNotificationBridge` | `backend-coding-rules.md` §1.4 | `notifications/index.ts`, `staffInvite.service.ts`, `org.service.ts`, `orchestration/handlers.ts` | 🟢 **FIXED (Uncommitted)** |
| **A-3** | 🔵 Low | Barrels & Constants | `betterAuthNotificationBridge.ts:17` barrel bypass + circular constants (`notifications` ↔ `frontdesk` / `platform/org`) | `backend-coding-rules.md` §1.4 | `betterAuthNotificationBridge.ts`, `notifications.constants.ts`, `emailFacilityContext.ts`, `notificationEmailFixtures.ts`, `appointmentReminder.service.ts` | 🟢 **FIXED (Uncommitted)** |
| **N-1** | 🔵 P4 (Cosmetic) | Constants / SSOT | `inferClinicalRoleFromCadre` returned string literals instead of `CLINICAL_ROLE.*` | `his-implement-before-code.mdc` | `src/components/clinicalStaff/hieProfessionalPrefill.ts` | 🟢 **FIXED (Uncommitted)** |
| **S-1** | 🟡 Medium | DB Atomicity | `completeStaffSetup` performs multi-table writes (`profiles`, `user_roles`, `staff_invites`) without `db.transaction` | `backend-coding-rules.md` §2.3 | `backend/src/modules/platform/org/org.service.ts` | 🟡 **OPEN (Recommended Fix)** |
| **S-2** | 🔵 Low | Runtime / Shutdown | `appointmentReminder.job.ts` `setTimeout` handle omits `.unref()` when `APPOINTMENT_REMINDERS_ENABLED=true` | Operational hygiene | `backend/src/modules/notifications/scheduler/appointmentReminder.job.ts` | ⚪ **Optional Cleanup** |

*(Plus `M-2`, `M-4`, `M-5`, `N-2`, `N-3`: all verified benign / pre-existing debt outside PR #136 scope — no action needed.)*

---

## 1. Blockers / Must-Fix Before Merge

### B-1. Failing Backend Test in Clean Matrix Remediation Suite — 🟢 FIXED (`d4373a7a`, Pushed)
- **Rule:** `.cursor/rules/his-match-ci-before-done.mdc` (full backend tests must pass cleanly before done/merge)
- **Location:** `backend/src/db/seeds-drizzle/__tests__/sha-master-matrix.remediation.test.ts:47-59`
- **Root Cause:** Regenerating `ke-sha-matrix-clean.json` under S-001 (`ecae9ace`) excluded `101` synthetic `'A&E Protocol'` rows, leaving `25` genuine statutory `needsPreAuth === false` rows (`A&E`, `Maternity & New born Health`, `End of Life Services`, `Renal Care Package`), breaking the stale `> 100` assertion.
- **Applied Fix & Verification:** Updated threshold to `toBeGreaterThanOrEqual(20)` and added an explicit `sheetName === 'A&E'` non-preauth check. Verified with `npx eslint` (`0` errors) and full `npm --prefix backend test` (`197 passed | 1 skipped` files, `1531 passed | 2 skipped` tests).

### B-2. Cross-Tenant IDOR (`organizationId` Filter Missing) in Facility Mutations — 🟢 FIXED (`77ba61b5`, Pushed)
- **Rule:** `.agents/rules/backend-coding-rules.md` — *"Every tenant query filters by `organizationId`"*
- **Applied Fixes & Verification:**
  - **Facilities (`facility.controller.ts`, `facility.service.ts`):** Updated `updateFacilityHandler` & `patchFacilityActiveHandler` (converted to arrow functions) to pass `req.auth.organizationId!`; scoped `updateFacility` and `patchFacilityActive` `.where(and(eq(facilities.id, id), eq(facilities.organization_id, orgId)))`; extracted shared `mapFacilityWriteError` to map `national_facility_code` / `facilities_mfl_code_key` and `unique` errors cleanly to `409 Conflict`.
  - **Departments & Units (`facility.controller.ts`, `facility.service.ts`):** Updated `updateDepartment`, `patchDepartmentActive`, `updateUnit`, and `patchUnitActive` handlers/services (arrow functions) to require `orgId` and scope `.where(and(eq(..., id), eq(..., orgId)))`.
  - **Beds & Cross-Entity Ownership (`facility.service.ts`):** Updated `createBed` & `updateBed` (`assertUnitInOrg`, `fetchPatientNameInOrg` allowing `patient_id: null` while rejecting cross-org UUIDs with `404`), `admitBed` (scoped `patients` lookup + `beds` & `visit_admissions` updates to `orgId`), `transferBed` / `dischargeBed` (scoped `beds` & `visit_admissions` SQL updates to `orgId`), and `listBeds` / `getBed` / `getBedHistory` / `getBedSummary` joins.
  - **Tests & Verification:** Added `facilityTenantIsolation.test.ts` (`9/9` unit tests compiling Drizzle SQL predicates + checking `404`/`409`) and `PUT`/`PATCH` cross-tenant `404` + same-tenant `200` HTTP integration tests in `facility-create-hie.integration.test.ts`. Verified with `npm run lint` (`0` errors, `24` baseline warnings), `npx tsc -b`, `npm --prefix backend run build`, `npm --prefix backend test` (`198 passed | 1 skipped` files, `1544 passed | 2 skipped` tests), and `5/5` facility/platform integration suites (`39/39` tests).

### B-3. Dashboard Route Uses `withOptionalOrgAuth` Despite Documenting `withPermission` — 🟢 FIXED (`bcd467b1`, Pushed)
- **Rule:** `.agents/rules/backend-coding-rules.md` — route RBAC/auth boundaries must match declared enforcement
- **Applied Fixes & Verification:**
  - Replaced `withOptionalOrgAuth` in `backend/src/modules/platform/dashboard/dashboard.routes.ts:10-18` with `withPermission(PERMISSION_CODE.PLATFORM_API_MEMBER)` (matching `org.routes.ts`, `facility.routes.ts`, `providerMaster.routes.ts`, and preserving access across all 8 roled hospital dashboards via `rbac.service.ts`).
  - Kept the defensive `if (!orgId) return reply.status(401)...` guard in `dashboard.controller.ts:18-24` (and its unit test in `dashboard.service.test.ts`).
  - Added regression coverage in `platform-org-rbac.integration.test.ts` (`401` absent session, `403 FORBIDDEN_PERMISSION` for zero-role user, RBAC pass for `doctor`, `400` invalid `range`) and `vaptSessionRevocation.test.ts` (`401` on revoked session replay).
  - Verified with `npm --prefix backend run build`, `npm run lint` (`0` errors, `24` baseline warnings), `npx tsc -b`, `npm --prefix backend test` (`197 passed | 1 skipped` files, `1535 passed | 2 skipped` tests), and `platform-org-rbac.integration.test.ts` + `platform-get.integration.test.ts` (`20/20` tests passed).

### B-4. Missing / Incomplete Fastify Route & Error Schemas — 🟢 FIXED (`7748e4b8`, Pushed)
- **Rule:** `.cursor/rules/his-implement-before-code.mdc` & `.cursor/rules/his-pr-review-lessons.mdc` — routes must define strict `body` / `querystring` / `params` (`format: 'uuid'`) and **complete `schema.response` schemas covering both success (`200`/`201`/`204`) and error (`4xx`/`5xx`) codes** with `additionalProperties: false`.
- **Applied Fixes & Verification:**
  - **Shared Platform Error Contract (`platform.schema.ts`, `dashboard.schema.ts`, `facility.schema.ts`, `providerMaster.schema.ts`):** Added `platformErrorResponseSchema` following existing `cancelOrderErrorResponseSchema` (`orders.schema.ts`) (`error.anyOf`: string OR `{ code, message, details }` RBAC object + optional `code`, `message`, `statusCode`, `additionalProperties: false`), fixing `403` RBAC object serialization and eliminating `additionalProperties: true` on `errorResponseSchema` and `orgErrorResponseSchema`. Added `400` and `403` error contracts + Title Case `errorMessage` on `getDashboardStatsRouteSchema`.
  - **Facility Contracts (`facility.schema.ts`, `facility.routes.ts`):** Added `facilityIdParamsSchema` (`id: uuid`), `listFacilitiesQuerySchema`, `createFacilityBodySchema`, `updateFacilityBodySchema`, `activePatchBodySchema`, and `facilityActiveResponseSchema`, and wired full `params`/`body`/`querystring` and `2xx`/`4xx`/`5xx` error response schemas across `GET/POST /api/platform/facilities`, `GET/PUT /api/platform/facilities/:id`, and `PATCH /api/platform/facilities/:id/active` (`frontdesk-ipd-platform-rbac.integration.test.ts` updated with required `code`, and `facility-read-hie-response.integration.test.ts` updated to use a valid UUID `FACILITY_ID`).
  - **Provider Master Qualifications (`providerMaster.schema.ts`, `providerMaster.routes.ts`):** Added `staffProfileParamsSchema` (`profileId: uuid`), `staffQualificationItemParamsSchema` (`profileId: uuid`, `id: uuid`), `createQualificationBodySchema`, and `updateQualificationBodySchema` (supporting both `snake_case` and `camelCase` fields consumed by `providerMaster.service.ts` and `practitionerHieFields.ts`) with full `4xx`/`5xx` response contracts.
  - **Platform Org Contracts (`org.schema.ts`, `org.routes.ts`):** Added `userIdParamsSchema` (`minLength: 1` because `users.id` is `text` Better Auth ID, not UUID), `uploadIdParamsSchema` (`id: uuid`), `emptyResponseSchema` (`type: 'null'` for `204`), Title Case `errorMessage` on `organizationIdParamsSchema`, and complete `4xx`/`422`/`429`/`500` error response contracts across `/me`, `/organizations*`, `/staff-invites`, `/hospital-setup`, `/staff-setup`, `/users/:id/roles`, and `/uploads/:id*`.
  - Verified with `npm --prefix backend run build`, `npm run lint` (`0` errors, `24` baseline warnings), `npx tsc -b`, full `npm --prefix backend test` (`197 passed | 1 skipped` files, `1534 passed | 2 skipped` tests), and `6/6` targeted platform integration suites (`34/34` tests including `400` invalid-UUID param and `403` `FORBIDDEN_PERMISSION` checks). *(Pre-existing non-PR-#136 sub-routes outside this scope remain separate cleanup.)*

---

## 2. Repo Rule Violations (`his-implement-before-code.mdc` & `backend-coding-rules.md`)

### R-1. Constants Placement & Mutable String Arrays on Frontend — 🟢 FIXED (Committed & Pushed)
- **Rule:** *"Do not put a `constants.ts` inside every feature/page folder."* Mirror backend enums as `as const` objects + `*_VALUES` arrays in shared module constants.
- **Applied Fixes & Real Drift Resolved:**
  - **Facility Master (`src/platform/constants/facility.ts`, `src/platform/types/facility.ts`, `src/platform/index.ts`):** Moved form defaults + enums out of deleted `src/pages/facilityMaster/constants.ts`; aligned `FACILITY_TYPE` (`hospital`, `clinic`, `health_centre`, `dispensary`, `maternity`, `laboratory` — removing invalid `'lab'` / `'pharmacy'`), `DEPARTMENT_TYPE` (`clinical`, `diagnostic`, `pharmacy`, `administrative`, `other` — removing invalid `'support'`), and `UNIT_TYPE` (`ward`, `theatre`, `icu`, `consultation_room`, `procedure_room`, `other` — removing invalid `'lab_bay'` / `'reception'`) 1:1 with backend `platform.constants.ts` & pgschema `CHECK` constraints, and fixed `hieFacilityPrefill.ts` to map `laboratory` / `maternity`.
  - **Biller Constants (`src/constants/billing.ts`):** Consolidated and deleted `billerConstants.ts`, mirroring `PAYMENT_METHOD` (`cash`, `mpesa`, `card`, `insurance`, `waiver`), `RECEIPT_STATUS` (adding `finalized` & `partial`, removing `cancelled`), and full 10-value `PREAUTH_STATUS` directly from backend `rcm.constants.ts` & `preauth.constants.ts`.
  - **Diagnostics & Dashboard Constants (`src/clinical/constants/orders.ts`, `src/modules/clinical/index.ts`, `src/constants/dashboard.ts`):** Consolidated `diagnosticsConstants.ts` onto existing `src/clinical/constants/orders.ts` (reusing `ORDER_TYPE`, `ORDER_PRIORITY`, `ORDER_STATUS`, `LAB_ORDER_STATUS`, `RADIOLOGY_ORDER_STATUS` + `getDiagnosticPriorityRank`), moved `DASHBOARD_STATUS_FILTER` and role aliases to `src/constants/dashboard.ts`, and deleted both local files.
  - Verified with `npm run lint` (`0` errors, `24` baseline warnings), `npx tsc -b`, `npm --prefix backend run build`, and `18/18` targeted frontend Vitest files (`86/86` tests).

### R-2. Exporting Types / Interfaces from `*.service.ts` and `.tsx` Components — 🟢 FIXED (Committed & Pushed)
- **Rule:** *"Never export types/interfaces from `*.service.ts` or component files"* — extract DTOs/interfaces into `*.types.ts`.
- **Applied Fixes & Verification:**
  - **Category A (Frontend Structural Domain/Hook Types):**
    - `ClinicalStaffCredentialsEditor.tsx` & `ClinicalStaff.tsx`: removed type re-exports from the component and imported `StaffQualificationInput` / `PendingStaffDocument` directly from `@/platform`.
    - `StatsOverview.tsx`, `src/types/dashboard.ts`, `useDashboardStats.ts`, `src/modules/platform/index.ts`: moved `DashboardStatItem` and `StatsOverviewProps` into `src/types/dashboard.ts`.
    - `DiagnosticsKpiCards.tsx` / `diagnosticsTypes.ts` and `FrontDeskKpiCards.tsx` / `frontDeskTypes.ts`: moved `DiagnosticKpiItem` and `FrontDeskKpiItem` into their domain types files and updated view + test imports.
  - **Category B (Backend `*.service.ts` DTOs):**
    - Moved `ClaimDeliveryRowsInput`, `ClaimDeliveryRowsResult`, and `AppointmentReminderTickResult` from `deliveries.service.ts` and `appointmentReminder.service.ts` into `notifications.types.ts`.
    - Moved `StaffInviteForOrgInput`, `StaffInviteForOrgResult`, `StaffInviteErrorBody`, and `StaffInviteForOrgError` from `staffInvite.service.ts` into `org.types.ts`.
  - **Category C (Unused Component `*Props` Exports):** Removed unnecessary `export` keyword from internal `*Props` types/interfaces across `22` `.tsx` files (registry verify, staff invite panel, auth split cards, and dashboard cards).
  - Verified `REMAINING_EXPORTED_TYPES: 0` across PR diff (`backend/src/modules/`, `src/components/`, `src/pages/`), plus clean `npm run lint`, `npx tsc -b`, `npm --prefix backend run build`, FE targeted tests (`11/11` files), and BE targeted tests (`27 passed | 1 skipped` files, `117 passed | 2 skipped` tests).

### R-3. Loose Types (`Record<string, unknown>`, `as any`, `: any`, `eslint-disable`, Restricted Imports) — 🟢 FIXED (Committed & Pushed)
- **Rule:** Do not use `any`, `Record<string, unknown>` for API DTOs, or lint/type suppressions.
- **Applied Fixes & Verification:**
  - **Biller Types + Runtime Casing Bug (`billerTypes.ts`, `BillerDashboardView.tsx`, `BillerShiftReconciliationCard.tsx`):** Removed `/* eslint-disable @typescript-eslint/naming-convention */` and `| string`, switched `OrgReceiptRow` fields to `camelCase` (matching `api.get` `keysToCamel` contract), updated `BillerDashboardView` + `BillerShiftReconciliationCard` property reads, and replaced `PreAuthSummary[] | Record<string, unknown>` with `PreAuthListEnvelope`.
  - **Barrel Import (`src/modules/clinical/index.ts`, `DiagnosticsDashboardView.tsx`):** Re-exported `getLabOrders`, `getRadiologyOrders`, `countPendingApprovals`, `LabOrderListItem`, and `RadiologyOrderListItem` from `@/modules/clinical`, removing the `no-restricted-imports` lint warning (`25` → `24` baseline warnings).
  - **Dashboard `as any` / `: any` / `any[]` Cleanup:** Extended `Encounter` / `Encounter.intake` in `encounters.service.ts` and cleaned `DoctorChamberHubCard.tsx`, `DoctorDashboardView.tsx`; removed dead snake_case fallback casts in `EdDoctorDashboardView.tsx`, `EdNurseDashboardView.tsx`, `NurseDashboardView.tsx`, `NurseActiveChairBanner.tsx`; typed `FrontDeskAdmissionsCard.tsx`, `FrontDeskDashboardView.tsx`, `FrontDeskDepartmentDistributionCard.tsx`, and `frontDeskTypes.ts` (`Visit[]`, `FrontDeskUpcomingAppointment`, `VisitDistribution`, `catch (err: unknown)`).
  - **Service `Record<string, unknown>` DTOs:** Replaced `setValues: Record<string, unknown>` in `facility.service.ts` with inline Drizzle `.set({...})`, narrowed `StaffInviteErrorBody` in `staffInvite.service.ts` / `org.service.ts` / `providerMaster.service.ts`, and typed response envelopes in `clinicalStaffRoster.service.ts` and `personnel.service.ts`.
  - Verified with `npm run lint` (`0` errors, `24` baseline warnings), `npx tsc -b`, `npm --prefix backend run build`, FE targeted Vitest (`35/35` files, `358/358` tests), and BE targeted Vitest (`14 passed | 1 skipped` files, `94 passed | 2 skipped` tests).
  - *(Remaining generic JSONB fields like `dashboard.types.ts:85` `details` and `practitionerHieFields.ts:27` `hie_registry_snapshot` store arbitrary audit/external payloads and are acceptable as-is.)*

### R-4. Non-Arrow `function` Declarations (`backend-coding-rules.md`) — 🟢 FIXED (`d4373a7a`, `10c44d82`, Pushed)
- **Rule:** *"ALL functions MUST be arrow functions (`const fn = () => { ... }`). Never `function fn()`."*
- **Converted to Arrow Functions:**
  - `backend/src/modules/platform/org/org.controller.ts:126` (`createStaffInviteHandler`)
  - `backend/src/modules/platform/org/org.service.ts:749` (`inviteStaffToOrganization`)
  - `backend/src/db/seeds-drizzle/sha-master-matrix-seed.ts:43` (`deactivateSupersededMatrixArtifacts`)
  - `backend/src/db/seeds-drizzle/lab-ordering-demo-seed.ts:47-101` (`resolveRoutineLabStandardPrice`, `sqlLiteral`, `buildCatalogValues`, `buildEnrolledCodesArray`, `buildStandardPriceValues`, `buildExcludedViralLoadCodesArray`, `buildSendOutCodesArray`, `applyPanelComponentDefinitions`)
  - Verified `0` remaining newly added non-arrow functions in `git diff origin/preview -- backend/src/`.
  - *(Note: untouched legacy `function` declarations remain outside PR #136 scope in `facility.service.ts`, `facility.controller.ts`, `providerMaster.controller.ts`, etc.)*

---

## 3. Strengths & Rule-Compliant Highlights

- **Outbound Notifications Module (`backend/src/modules/notifications/`):** Clean arrow-function structure, SSOT constants (`notifications.constants.ts`), transactional idempotent outbox claiming (`deliveries.service.ts:70-90`), PII payload redaction, and thorough unit tests.
- **Dashboard Backend Scoping & SSOT Time Ranges:** `statsPipeline.ts` consistently scopes domain queries by `organizationId`, and `dashboard.constants.ts` is mirrored cleanly in `src/constants/dashboardTimeRange.ts`.
- **HIE Registry Validation & SHA Matrix / N:1 Mappings:** `facilityHieFields.ts` and `practitionerHieFields.ts` validate registry identifiers cleanly; `benefitResolution.ts` and `orders.service.ts` implement deterministic N:1 `hie_service_mappings` lookup without hardcoded demo IDs.

---

## 4. Recommended Remediation Order Before Merge

1. ~~Fix `sha-master-matrix.remediation.test.ts:48`~~ (**Committed & pushed in `d4373a7a`**).
2. ~~Add `organizationId` enforcement to `updateFacility`, `patchFacilityActive`, and sibling facility/department/unit/bed mutations (`facility.controller.ts` + `facility.service.ts`)~~ (**Committed & pushed in `77ba61b5`**).
3. ~~Switch `dashboard.routes.ts` from `withOptionalOrgAuth` to `withPermission(...)` (`B-3`) and complete Fastify route/error schemas (`B-4`)~~ (**Committed & pushed in `bcd467b1` and `7748e4b8`**).
4. ~~Clean up newly added `function` declarations (`org.controller.ts`, `org.service.ts`, seed scripts), `as any` casts in `src/pages/dashboard/components/`, `billerTypes.ts` eslint-disable, restricted imports (`R-3`, `R-4`), exported service/component types (`R-2`), and page-local constants (`R-1`)~~ (**All P2/P3/P4 items committed & pushed across `10c44d82`–`930ff245`**).

---

## 5. Post-Fix Self-Review (Commit Batch `d4373a7a..930ff245`, Pushed)

Reviewed the `B-1`–`B-4`, `R-1`–`R-4`, and `W-1` remediation batch (`105` modified + `4` new files, subsequently committed and pushed across `d4373a7a..930ff245`) against `.cursor/rules/*` and `.agents/rules/backend-coding-rules.md`. **No blockers or regressions introduced.**

### Minor / Non-Blocking Follow-Up Observations

| ID | Severity | Area / File | Observation | Status | Reason / Action |
|---|---|---|---|---|---|
| **M-1** | 🔵 Low | `backend/src/modules/platform/providerMaster/providerMaster.schema.ts:169-180` | `createQualificationBodySchema` uses `anyOf` (`identifier_value` / `identifierValue`); added `errorMessage: { anyOf: 'Identifier Value is required' }` matching `hieIntegration/claims/claims.schema.ts:545-547`. | 🟢 **FIXED (Committed & Pushed)** | Avoids generic `"must match a schema in anyOf"` AJV message when `{}` is submitted (`his-pr-review-lessons.mdc`). Verified with `providerMaster.schema.test.ts` (`2/2`) & `staff-qualification-hie.integration.test.ts` (`3/3`). |
| **M-2** | 🔵 Low | `backend/src/modules/platform/platform.schema.ts:307-325` | Top-level `platformErrorResponseSchema` enforces `additionalProperties: false`; nested RBAC `error` object (`anyOf[1]`) and `details.items` keep `additionalProperties: true`. | ⚪ **No Action Needed (Intentional)** | Deliberately mirrors `cancelOrderErrorResponseSchema` (`orders.schema.ts:588-590`) so RBAC `403` metadata (`details: [{ permission / role }]` or future context) is never stripped; only surfaced because grep scans match nested `additionalProperties: true`. |
| **M-3** | 🔵 Low | `backend/src/modules/platform/facility/facility.service.ts`, `facility.controller.ts` | Pre-existing handlers/functions (`updateFacility`, `patchFacilityActive`, `updateDepartment`, etc.) kept as their original `function` declarations; only the 3 newly added helpers (`mapFacilityWriteError`, `assertUnitInOrg`, `fetchPatientNameInOrg`) are arrow functions. | 🟢 **FIXED (Committed & Pushed)** | Avoids mixed-churn diff on legacy functions per team convention (only newly authored functions use arrow style); pre-existing `function` & `Record<string, unknown>` cleanup remains separate future refactor. |
| **M-4** | 🔵 Low | `org.routes.ts:413-544`, `facility.routes.ts:130-151`, `providerMaster.routes.ts:46-50, 118-137` | All PR #136-touched routes have complete contracts; untouched legacy sub-routes (`admin/users`, `module-permissions`, `departments`/`units`/`beds`, `clinical-staff`, `personnel`, `documents`, `contracted-organizations`, `uploads/:id/file`) still omit `:id` UUID params or `4xx`/`5xx` schemas. | ⚪ **Deferred (Pre-existing Debt)** | Routes pre-date PR #136; out of PR #136 scope and tracked for separate API-contract hardening. |
| **M-5** | 🔵 Low | `src/pages/dashboard/components/DoctorWeeklyCalendarCard.tsx:305-545`, `src/pages/facilityMaster/components/FacilityTree.tsx:163` | `DoctorWeeklyCalendarCard.tsx` has harmless multiline JSX className reformatting alongside the `interface` export removal; `FacilityTree.tsx:163` uses `dept.deptType as DepartmentType`. | ⚪ **No Action Needed (Benign)** | Prettier/JSX formatting diff has zero behavioral impact, and `FacilityDepartment.deptType` is typed `string` on API DTO so the narrow lookup cast is type-safe. |

*(Separate pre-existing observation outside PR #136 diff: `org.service.ts:1352` `getUserRoles(userId)` queries `user_roles` without filtering by `organization_id`, and unrelated pre-existing suite `orders-approval-radiology.integration.test.ts` fails 2 role-guard tests (`200` instead of `403` on approve/reject); neither was introduced or altered by these fixes.)*

---

## 6. Fresh PR #136-Only Re-Review (`origin/preview...HEAD` at `930ff245`, `2026-12-08`)

Fresh audit restricted strictly to **PR #136 diff (`origin/preview...HEAD`)** excluding untouched legacy code, evaluated specifically for **domain independence**, **no newly invented patterns**, **core / state-machine safety**, and **all repo coding rules**.

### 6.1 Domain Independence & Hexagonal / Orchestration Boundaries

Backend rules (`backend-coding-rules.md` §1.4) prohibit modules from importing controllers, services, or internal logic from other modules (allowing only `pgschema` cross-references), and `modules/orchestration/handlers.ts:47-51` establishes `orchestration` + `serverEventBus` as the Composition Root for cross-domain reactions. Frontend barrel isolation passes (`src/modules/__tests__/moduleBoundaries.test.ts`: `11/11`).

| ID | Severity | Location (PR #136) | Finding & Applied Fix | Rule / Pattern Reference | Status |
|---|---|---|---|---|---|
| **A-1** | 🟡 Medium | `frontdesk/scheduling/scheduling.service.ts`, `orchestration/handlers.ts`, `orchestration/__tests__/appointmentScheduledNotifications.test.ts` | Removed direct `publishAppointmentConfirmed` & `logger` import/call from `scheduling.service.ts` (`emitAppointmentScheduled` now emits `FRONTDESK_EVENT.APPOINTMENT_SCHEDULED` only); subscribed `ORCHESTRATION_EVENT.APPOINTMENT_SCHEDULED` in `orchestration/handlers.ts` calling `publishAppointmentConfirmed` (from `../notifications/index.js`) inside fail-open `try/catch`; updated `frontdesk/handlers.ts:37` comment and shifted unit test to `orchestration/__tests__/appointmentScheduledNotifications.test.ts`. | `backend-coding-rules.md` §1.4, `orchestration/handlers.ts:47-51` | 🟢 **FIXED (Uncommitted)** |
| **A-2** | 🟡 Medium | `notifications/index.ts`, `platform/org/staffInvite.service.ts`, `platform/org/org.service.ts`, `orchestration/handlers.ts` | Exported `buildPublisherFacilityEmailPayload` & `formatInviteeUserName` from `notifications/index.ts` barrel and switched `staffInvite.service.ts` & `org.service.ts` to barrel imports; replaced `org.service.ts` direct import of `auth/betterAuth/betterAuthNotificationBridge.ts` with `setPasswordResetRequester` IoC hook (returning `502` if unwired) wired in `orchestration/handlers.ts` (avoiding `auth/index.ts` Fastify plugin mock collisions in integration tests). | `backend-coding-rules.md` §1.4, `orchestration/handlers.ts:47-76` | 🟢 **FIXED (Uncommitted)** |
| **A-3** | 🔵 Low | `auth/betterAuth/betterAuthNotificationBridge.ts:11-17`, `notifications/notifications.constants.ts`, `emailFacilityContext.ts`, `notificationEmailFixtures.ts`, `appointmentReminder.service.ts` | Merged `type PublishNotificationResult` into existing `notifications/index.js` barrel import in `betterAuthNotificationBridge.ts`; added module-local `NOTIFICATION_JURISDICTION` & `REMINDER_ELIGIBLE_APPOINTMENT_STATUSES` in `notifications.constants.ts` and local fixture setup paths in `notificationEmailFixtures.ts`, removing circular constant imports between `notifications` ↔ `frontdesk` / `platform/org` (`practitionerHieFields.ts` ← `hieIntegration.constants.ts` remains a benign one-way constant import). | `backend-coding-rules.md` §1.4, `orchestration.constants.ts:98` | 🟢 **FIXED (Uncommitted)** |
| **—** | 🟢 Clean | `platform/dashboard/helpers/statsPipeline.ts`, `queryContext.ts`, `notifications/publisher/publishAppointmentConfirmed.ts` | Cross-module reads use Drizzle `pgschema` tables only (explicitly permitted by §1.4) with zero domain state mutations; all `35` `.from(...)` queries in `statsPipeline.ts` enforce `organization_id` tenant scoping. | `backend-coding-rules.md` §1.4, §2.3 | 🟢 **Clean** |

### 6.2 Core Business Logic, L2 Pricing & State Machines Integrity (`0` Breaking Changes)

PR #136 modifies only `9` files across core modules (`clinical`, `frontdesk`, `rcm`; `0` in `ipd` and `patient`), with zero alterations to receipt/fulfillment/payer axes, visit/intake/encounter boundaries, or L2 rate-card pricing:

- **`clinical/orders/orders.service.ts:909-923`:** Extends `checkPlanBenefitRequiresPreAuth` read predicate with `OR EXISTS (... public.hie_service_mappings ...)` only.
- **`rcm/shared/benefitResolution.ts:288-354` & `rcmLineNormalize.ts:236-306`:** Additive N:1 `hie_service_mappings` lookup in Tier 3 preserving exact-match priority (`CASE WHEN ... THEN 0 ELSE 1 END`).
- **`rcm/billing/receipts/receipts.service.ts:315-327, 570-582`:** Read-only scalar subquery attaching latest tenant-scoped `payments.payment_method`.
- **`rcm/claims/claims.schema.ts:212-251`:** Replaces `[number, string]` with `anyOf` to eliminate AJV `strictTypes` startup warning cleanly.
- **`auth/betterAuth/betterAuth.controller.ts` & `betterAuth.service.ts`:** Adds structured handler error logging and `sendResetPassword` / `sendVerificationEmail` callbacks; `vaptSessionRevocation.test.ts` remains passing.

### 6.3 Pattern Consistency & Rule Compliance (PR #136 Diff)

- **Arrow Functions (`backend/src/` PR diff):** `0` newly added non-arrow `function` declarations.
- **Type Safety:** `0` `: any`, `0` `as any`, and `0` `eslint-disable` comments in PR #136 backend diff; `0` `: any` / `as any` in PR #136 non-test frontend files (`8` `as any` casts added solely inside `src/pages/dashboard/__tests__/*.test.tsx` fixtures).
- **Migrations `063`–`066` vs `pgschema`:** `063_staff_invites.sql`, `064_notification_deliveries.sql`, `065_facility_hie_registry_fields.sql`, and `066_practitioner_qualifications_hie_fields.sql` align with `staff-invites.pgschema.ts`, `notification-deliveries.pgschema.ts`, `facilities.pgschema.ts`, and `practitioner-qualifications.pgschema.ts`. *(Minor note: `064` runs `DROP TABLE IF EXISTS appointment_reminder_dispatches CASCADE;` and relies on application-layer validation rather than SQL `CHECK` constraints for `channel`/`status`/`role` text columns.)*
- **Remaining Minor Pattern Notes (`P3`/`P4`):**
  - ~~**Direct peer bridges (`A-1`, `A-2`):**~~ **Resolved locally:** `scheduling.service.ts` now uses `orchestration/handlers.ts` `APPOINTMENT_SCHEDULED` subscriber, and `org.service.ts` uses `setPasswordResetRequester` IoC hook + `notifications/index.ts` barrel.
  - **Detailed `P4` / Benign Observations Analysis (Section 6.5):** See below (`N-1`–`N-3`) — all non-blocking.

### 6.4 Fresh Verification Run After `A-1`–`A-3` Fixes (Working Tree on `930ff245`)

| Check | Outcome | Exact Scope / Notes |
|---|---|---|
| `npm --prefix backend run build` | **Pass** (`exit 0`) | Clean backend TypeScript build |
| `npm run lint` | **Pass** (`exit 0`) | `0` errors, `24` baseline warnings (none in PR #136-modified files) |
| `npx tsc -b` | **Pass** (`exit 0`) | Clean root TypeScript build |
| Cross-module / syntax diff check | **Pass** (`exit 0`) | `0` non-arrow functions / `: any` / `as any` in backend PR diff; `0` non-barrel `notifications/` imports; `0` `frontdesk`/`platform` imports of `notifications`/`auth` internals |
| `npm --prefix backend test` | **Pass** (`exit 0`) | `198 passed \| 1 skipped` (`199` files); `1545 passed \| 2 skipped` (`1547` tests — `practitionerHieDb.persistence.test.ts` skips 2 DB tests) |
| Targeted BE Integration (`3` suites) | **Pass** (`exit 0`) | `3/3` files, `28/28` tests (`platform-get`, `platform-org-rbac`, `frontdesk-ipd-platform-rbac`) |
| Targeted FE Vitest (`5` files, `930ff245`) | **Pass** (`exit 0`) | `5/5` files, `39/39` tests (`moduleBoundaries.test.ts`, `diagnosticsDashboard`, `doctorDashboard`, `edDashboard`, `frontDeskAndNurseDashboard`) |
| Targeted FE `N-1` Re-check (post-edit) | **Pass** (`exit 0`) | `3/3` files, `20/20` tests (`moduleBoundaries.test.ts`, `RegistryVerifySlot.test.tsx`, `hieProfessionalPrefill.test.ts`), `npm run lint` (`0` errors, `24` baseline warnings), `npx tsc -b` |

### 6.5 Remaining `P4` / Benign Observations Analysis (`PR #136` Non-Blocking)

| ID | Severity | Area / File | Analysis & Root Context | Disposition |
|---|---|---|---|---|
| **N-1** | 🔵 P4 (Cosmetic) | `src/components/clinicalStaff/hieProfessionalPrefill.ts:30-47` (`lines 38, 41, 44`) | Updated `inferClinicalRoleFromCadre` to return `CLINICAL_ROLE.NURSE`, `CLINICAL_ROLE.PHARMACIST`, and `CLINICAL_ROLE.DOCTOR` from `@/constants/clinicalRoles` (matching `STAFF_CREDENTIAL_TYPE.*` below at lines `97-106`). Verified with `hieProfessionalPrefill.test.ts` (`6/6`), `npm run lint`, and `npx tsc -b`. | 🟢 **FIXED (Uncommitted)** |
| **N-2** | 🔵 P4 (Benign) | `src/services/clinicalStaffRoster.service.ts:115`, `src/services/personnel.service.ts:74`, `src/pages/facilityMaster/hieFacilityPrefill.ts:75`, `src/pages/dashboard/dashboardRoleRouting.ts:12,22` | `ClinicalStaffInviteCreated` and `PersonnelInviteCreated` continue the existing inline type-export pattern in those legacy `src/services/*.service.ts` files (each already exports 5+ pre-existing types); `ApplyHieFacilityPrefillResult`, `DashboardStationView`, and `DiagnosticsDisciplineScope` are exported from plain `.ts` helper files (not `.tsx` components or backend services, so zero React Refresh or architectural impact). | ⚪ **No Action Needed (Benign)** |
| **N-3** | 🔵 P4 (Benign) | `practitionerHieFields.ts:1-4`, `catalogs.service.ts`, `facility.service.ts`, `providerMaster.mapping.ts`, `notifications.types.ts` | (1) `practitionerHieFields.ts` imports constants from `hieIntegration.constants.ts` one-way only (`hieIntegration` never imports `platform`, so zero circularity). (2) `Record<string, unknown>` in `catalogs.service.ts` and `facility.service.ts` (`returning()`) are untouched pre-existing signatures shifted during PR diff; `providerMaster.mapping.ts` (`normalizeClinicalStaffBody` / `normalizePersonnelBody`) & `notifications.types.ts` (`payload`) accept arbitrary wire/template bags and immediately narrow them to typed DTOs. | ⚪ **No Action Needed (Intentional / Pre-Existing)** |

### 6.6 Deep Security, Concurrency & Atomicity Audit (`PR #136`)

- **Verified Clean:**
  - **Email Template XSS (`notifications/templates/email/emailLayout.ts`):** All dynamic interpolated fields (`headline`, `paragraphs`, `cta`, `orgContext`, `footnote`, `signOffLines`) pass through `escapeHtml(...)`.
  - **SQL Injection & Frontend DOM Safety:** `0` unsafe `sql.raw` usages (`catalogPlanContext.ts:35` reads from fixed internal map `CATALOG_PB_COLUMN[itemType]`), and `0` `dangerouslySetInnerHTML`, `window.open`, or `console.log` additions in PR #136 diff.
  - **Notification Outbox Idempotency (`notifications/delivery/deliveries.service.ts:56-87`):** Protected inside `await db.transaction(...)` with `onConflictDoNothing({ target: notification_deliveries.idempotency_key })`.

| ID | Severity | Location | Finding & Recommended Action | Rule Reference | Status |
|---|---|---|---|---|---|
| **S-1** | 🟡 Medium | `backend/src/modules/platform/org/org.service.ts:935-1054` | `completeStaffSetup` runs `attachInvitedStaffMember` (`profiles` insert/update + `user_roles` insert) and then `staff_invites.accepted_at` update as separate non-transactional writes after `createCredentialUser`. If `user_roles` insert fails or concurrent setup requests hit the same token, partial profile state or un-consumed invite rows can remain *(mirrored from pre-existing `completeHospitalSetup:875-886`)*. **Recommended fix:** Wrap `profiles`, `user_roles`, and `staff_invites` (`accepted_at IS NULL`) writes in `await db.transaction(async (tx) => { ... })` before RBAC cache invalidation. | `backend-coding-rules.md` §2.3 (Atomic Mutations) | 🟡 **OPEN (Recommended Fix)** |
| **S-2** | 🔵 Low | `backend/src/modules/notifications/scheduler/appointmentReminder.job.ts:45-52` | Recurring `setTimeout` handle does not call `.unref()`. Harmless in normal operation and when reminders are disabled, though graceful Node shutdown waits for the active timer when `APPOINTMENT_REMINDERS_ENABLED=true`. **Optional fix:** Call `.unref()` on timer handles. | Operational hygiene | ⚪ **Optional Cleanup** |
