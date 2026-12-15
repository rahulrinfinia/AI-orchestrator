# Phased Implementation Plan: Dynamic Hospital Admin Operations Deck & Dashboard

**Author:** Rahul Ranjan (Lead Engineer)  
**Target Branch:** `feat/dynamic-admin-dashboard` (branched from `origin/preview`)  
**Target System:** FlowMD / HIS Global South  
**Location:** `/Users/rahulranjan/Desktop/Projects/AI-orchestrator/tracking/DYNAMIC-ADMIN-DASHBOARD-PHASED-PLAN.md`  
**Foundation References:**
- `docs/Encounter Claims and Billing/billing-statuses-and-workflow-2026-04-01.md` (Receipt, fulfillment, and payer axes)
- `docs/Encounter Claims and Billing/clinical-workflow-billing-and-claims-research-and-roadmap-2026-04-02.md` (Parallel state machines & gates)
- `docs/Encounter Claims and Billing/VISIT-ENCOUNTER-MODEL-REDESIGN-2026-06-14.md` (Visit vs Intake vs Encounter model)
- `docs/Encounter Claims and Billing/PAYER-MODELLING-INTEGRATION-2026-03-27.md` (Payer, plan, and benefit separation)
- `docs/Encounter Claims and Billing/UNFUCK-L2-BILLING-PRICE-PATH-2026-10-10.md` (Section B Bans & SSOT Rate Card)
- `.cursor/rules/his-implement-before-code.mdc` (HIS implement-time patterns)
- `.cursor/rules/his-pr-review-lessons.mdc` (PR review lessons)
- `.agents/rules/backend-coding-rules.md` (Backend coding standards)
**Status:** PHASED PLAN CREATED (AWAITING USER CONFIRMATION TO COMMENCE PHASE 1)  
**Date:** November 25, 2026  

---

## 1. Executive Summary & Problem Statement

### 1.1 Current State Audit
The current Hospital Admin Dashboard (`src/pages/dashboard/index.tsx`) served at `/` for `PERSONNEL_ROLE.HOSPITAL_ADMIN` suffers from two fundamental deficiencies:
1. **100% Hardcoded / Static Data:**
   - `StatsOverview.tsx` renders static numbers (`487` patients, `$38,960` revenue, `14` visits today, `23` overdue).
   - `RecentActivityCard.tsx` and `SystemActivityCard.tsx` loop over 4 fake static items from `src/pages/dashboard/data/recentActivity.ts` (e.g. *"John Smith"*, *"Claim #C-2024-001"*, *"Sarah Johnson"*, *"Dr. Michael Chen"*).
   - There is **no backend endpoint** serving operational dashboard metrics.
2. **Suboptimal Visual Hierarchy & Cluttered UX:**
   - `DashboardHero.tsx` displays a large generic marketing tagline (*"Your practice at a glance — AI-powered clinical reasoning..."*) which is inappropriate for an everyday operational hospital executive workspace.
   - Lack of operational pulse: No visibility into real patient queues (Waiting, In Consult, Completed), bed occupancy, diagnostics in flight, or statutory payer claims & pre-authorizations status.

### 1.2 Actual Operational PostgreSQL Ground Truth
An inspection of the live PostgreSQL database reveals a rich, highly active operational dataset:
| Domain Entity | DB Table | Live Operational Count | Key Statuses & Insights |
|---|---|---|---|
| **Patients** | `patients` | **72** | Registered active patients |
| **Visits** | `visits` | **58** | 5 `checked_in`, 32 `in_progress`, 14 `completed`, 2 `triage/intake`, 4 `cancelled` |
| **Encounters** | `encounters` | **108** | Clinical consultations recorded |
| **Receipts & Revenue** | `receipts` | **109** (KES **111,128.00**) | KES 28,498 `invoiced`/collected, KES 82,630 `draft` |
| **Claims Radar** | `claim_drafts` | **101** | Claims generated across visits |
| **Pre-Authorizations** | `pre_authorizations` | **4** | 2 `submitted` to SHA/payer, 1 `approved`, 1 `draft` |
| **Diagnostics & Rx** | `diagnostic_orders`, `prescriptions` | **55** Labs/Radiology, **12** Rx | Clinical investigations and pharmacy orders |
| **Hospital Beds** | `beds` | **49** | Bed capacity across wards |
| **Staff & Units** | `profiles`, `departments` | **38** Staff, **28** Departments | Operating departments and clinical staff |
| **System Audit Events** | `audit_events` | **25+** | Real logs (`receipt.created`, `visit.status_changed`, `visit.created`, etc.) |

---

## 2. Design Vision: Modern Enterprise Hospital OS

The goal is to transform the Hospital Admin Dashboard into a sleek, executive-grade operational command deck inspired by modern high-density enterprise tools (Linear / Datadog / Modern Hospital OS):
1. **Facility Command Header:**
   - Replaces marketing hero with facility identity: Facility Name (e.g. *"Flow Health Medical Centre"*), Regulatory Facility Level badge (e.g. *"Level 4 Hospital"*), live clock/date, live system status pill (`● Operational`), and high-frequency quick action buttons (`+ Register Patient`, `⚡ Check-in Visit`, `📄 Create Pre-Auth`).
2. **4 Primary KPI Command Cards (Glassmorphic + Tabular Digits):**
   - **Patient Census:** Live count (`72`), with today's intake delta.
   - **Today's Visit Flow:** Live count (`58`), with micro-breakdown of queue states (`5 Waiting`, `32 In Consult`, `14 Discharged`).
   - **Revenue Pulse:** Total billing volume (`KES 111,128.00`), showing collected cash vs pending claim reimbursement.
   - **Claims & Pre-Auth Radar:** Active claims (`101`) and urgent pending pre-authorizations (`2 Pending Review`).
3. **Operational Patient Flow Pipeline (Visual Queue Rail):**
   - Progress bar showing patient distribution: **Checked In** $\rightarrow$ **Triage** $\rightarrow$ **Doctor Encounter** $\rightarrow$ **Pharmacy/Lab** $\rightarrow$ **Billing & Discharge**.
4. **Capacity & Clinical Investigation Pulse:**
   - Bed occupancy indicator (total beds `49`), diagnostic tests pending (`55`), prescriptions written (`12`).
5. **Real-Time Audit Event Timeline:**
   - Driven directly by PostgreSQL `audit_events` table, rendering human-friendly events with color-coded domain pills (`Billing`, `Encounter`, `Intake`, `Pre-Auth`), actor identity, and relative timestamps (`5m ago`, `2h ago`).

---

## 3. Architecture & Strict Coding Guardrails

Every step of implementation must strictly abide by the project's inviolable architectural principles:
1. **Section 5.1 Arrow Functions Rule:**
   - Every function across backend and frontend must be written as an explicit arrow function:
     ```typescript
     export const getDashboardStatsHandler = async (request, reply) => { ... };
     export const calculateQueueMetrics = (visits: VisitRow[]): QueueMetrics => { ... };
     ```
2. **ESM Local Import Extensions:**
   - All relative backend imports must explicitly include `.js` extensions (`import { ... } from './dashboard.types.js'`).
3. **Schema-Driven Fastify Routing:**
   - Every route in Fastify must define complete validation schemas: `response: { 200: dashboardStatsResponseSchema, 401: errorSchema, ... }`. Body/params must have `additionalProperties: false`.
4. **Multi-Tenant Scoping:**
   - All database aggregation queries must strictly filter by `eq(table.organizationId, orgId)`.
5. **Frontend Modular Isolation:**
   - Zero hardcoded mock arrays.
   - Data types live in dedicated `*.types.ts` files, never exported from components or service files.
   - Wire snake_case automatically normalized to camelCase via `api` client.
   - All cards must support fluid skeleton loading states and empty/error fallbacks.
6. **No Git Actions Without Explicit User Approval:**
   - Do not commit or push to git without explicit user request.

---

## 4. Phased Implementation Roadmap

```mermaid
flowchart TD
    subgraph Phase 1: Backend Aggregation API
        P1A["1.1 Create dashboard constants & types"] --> P1B["1.2 Create Drizzle aggregation service"]
        P1B --> P1C["1.3 Create Fastify AJV response schema"]
        P1C --> P1D["1.4 Create controller & route handler"]
        P1D --> P1E["1.5 Mount route in platform index.ts"]
        P1E --> P1F["1.6 Unit & integration tests for service"]
    end

    subgraph Phase 2: Frontend Data Layer
        P2A["2.1 Create dashboard.types.ts (camelCase)"] --> P2B["2.2 Create dashboard.service.ts"]
        P2B --> P2C["2.3 Enhance useDashboardStats hook with loading/refresh"]
    end

    subgraph Phase 3: Visual & Aesthetic Redesign
        P3A["3.1 Modern Facility Command Header"] --> P3B["3.2 Dynamic Glassmorphic KPI Cards"]
        P3B --> P3C["3.3 Operational Patient Flow Pipeline"]
        P3C --> P3D["3.4 Facility Capacity & Diagnostics Pulse Card"]
        P3D --> P3E["3.5 Live System Audit Activity Feed"]
        P3E --> P3F["3.6 Clean Quick Action Launchpad"]
    end

    subgraph Phase 4: Verification & Quality Gates
        P4A["4.1 Backend build & tests passing"] --> P4B["4.2 Frontend tsc -b & lint passing"]
        P4B --> P4C["4.3 End-to-end browser verification"]
    end

    Phase 1 --> Phase 2
    Phase 2 --> Phase 3
    Phase 3 --> Phase 4
```

---

### Phase 1: Backend Aggregation API (`/api/platform/dashboard/stats`)

- [x] **Task 1.1: Define Module Constants & TypeScript DTOs**
  - **Directory:** `backend/src/modules/platform/dashboard/`
  - **File:** `dashboard.constants.ts`
    - Define `DASHBOARD_METRIC_KEYS`, `VISIT_QUEUE_GROUP`, `AUDIT_EVENT_CATEGORY_MAP`.
  - **File:** `dashboard.types.ts`
    - Define interfaces:
      - `DashboardStatsResponse`: Contains `metrics`, `visitQueue`, `capacity`, `revenue`, `claims`, `recentActivity`.
      - `DashboardMetricsDTO`: Active patients count, visits today, encounters count, revenue total.
      - `VisitQueueDTO`: Breakdown by status (`checkedIn`, `inProgress`, `completed`, `cancelled`).
      - `HospitalCapacityDTO`: Total beds, active staff count, operating departments.
      - `ClinicalInvestigationsDTO`: Pending diagnostic orders count, prescriptions count.
      - `PayerClaimsRadarDTO`: Total claims draft, pre-authorizations count (submitted, approved, draft).
      - `RecentActivityItemDTO`: ID, event type, category, title, actor name, timestamp, metadata.

- [x] **Task 1.2: Implement Aggregation Service with Multi-Tenant Safety**
  - **File:** `backend/src/modules/platform/dashboard/dashboard.service.ts`
  - Implement arrow function: `export const getDashboardStats = async (organizationId: string): Promise<DashboardStatsResponse> => { ... }`.
  - Execute parallel SQL queries scoped to `organizationId`:
    1. Patients count: `SELECT count(*) FROM patients WHERE organization_id = :orgId AND active = true`.
    2. Visits today & queue breakdown: Group by `status` from `visits` where `organization_id = :orgId`.
    3. Encounters count: `SELECT count(*) FROM encounters WHERE organization_id = :orgId`.
    4. Revenue totals: Sum `total_amount` from `receipts` where `organization_id = :orgId`, grouped by status (`invoiced` vs `draft`).
    5. Pre-auth & Claims: Counts from `claim_drafts` and `pre_authorizations` where `organization_id = :orgId`.
    6. Bed capacity & Diagnostics: Counts from `beds`, `diagnostic_orders`, and `prescriptions`.
    7. Recent Audit Events: Top 10 from `audit_events` ordered by `created_at DESC` with humanized event mapping.

- [x] **Task 1.3: Define Fastify AJV Response Schemas**
  - **File:** `backend/src/modules/platform/dashboard/dashboard.schema.ts`
  - Define JSON schema for `getDashboardStatsSchema`:
    - Strict `response: { 200: dashboardStatsResponseSchema, 401: errorResponseSchema, 500: errorResponseSchema }`.
    - No loose object types (`additionalProperties: false`).

- [x] **Task 1.4: Implement Fastify Controller & Routes**
  - **File:** `backend/src/modules/platform/dashboard/dashboard.controller.ts`
    - Arrow function `export const getDashboardStatsHandler = async (request: FastifyRequest, reply: FastifyReply) => { ... }`.
    - Extract `orgId = request.auth.organizationId!`.
  - **File:** `backend/src/modules/platform/dashboard/dashboard.routes.ts`
    - Mount `GET /api/platform/dashboard/stats` protected by `withPermission(PERMISSION_CODE.PLATFORM_API_MEMBER)`.

- [x] **Task 1.5: Mount in Platform Module Plugin**
  - **File:** `backend/src/modules/platform/index.ts`
    - Import `dashboardRoutes` and register `await dashboardRoutes(fastify);`.

- [x] **Task 1.6: Automated Backend Tests**
  - **File:** `backend/src/modules/platform/dashboard/__tests__/dashboard.service.test.ts`
  - Unit tests verifying:
    - Accurate aggregation calculations.
    - Strict multi-tenant isolation (queries for `orgA` never leak `orgB` data).
    - Null/empty database handling (graceful 0 counters instead of NaN/crash).

---

### Phase 2: Frontend Data Hook & Services

- [x] **Task 2.1: Frontend Types & Contract Alignment**
  - **File:** `src/types/dashboard.ts`
  - Define camelCase TypeScript types mirroring the API response:
    - `DashboardStats`, `DashboardMetrics`, `VisitQueueBreakdown`, `CapacityMetrics`, `RecentActivityEvent`.

- [x] **Task 2.2: Implement Frontend API Service**
  - **File:** `src/services/dashboard.service.ts`
  - Arrow function: `export const fetchDashboardStats = async (): Promise<DashboardStats> => { return api.get('/api/platform/dashboard/stats'); };`.

- [x] **Task 2.3: Upgrade `useDashboardStats` Hook**
  - **File:** `src/components/dashboard/useDashboardStats.ts`
  - Replace static fallback with real API data fetch.
  - Expose `{ data, stats, isLoading, isError, error, refetch, lastUpdated }`.
  - Provide automatic polling or manual refresh trigger.

---

### Phase 3: Visual & Aesthetic Redesign (Linear / Executive Hospital OS)

- [x] **Task 3.1: Command Facility Header (`DashboardHeader.tsx`)**
  - **File:** `src/pages/dashboard/components/DashboardHeader.tsx`
  - Render:
    - Facility Title & Tier: e.g. **"Flow Health Medical Centre"** + `Level 4 Hospital` pill badge.
    - System Health Indicator: Pulsing green status dot `● FlowMD OS Active`.
    - Date & Shift: Current date and operational shift.
    - Primary Action Dock: `[ + Register Patient ]`, `[ ⚡ Check-in Visit ]`, `[ 📄 New Pre-Auth ]`.
  - Eliminate the marketing tagline hero.

- [x] **Task 3.2: Modernized KPI Command Cards (`StatsOverview.tsx`)**
  - **File:** `src/components/dashboard/StatsOverview.tsx`
  - Modern card treatment:
    - Subtle borders with hover glow (`border-border/60 hover:border-primary/40 transition-colors`).
    - Tabular font numbers (`font-mono text-2xl font-bold tracking-tight`).
    - Dynamic live values:
      1. **Active Patients:** `72` (with today's newly registered delta).
      2. **Today's Visits:** `58` (with quick state pills: `5 waiting`, `32 in consult`).
      3. **Revenue Volume:** `KES 111,128.00` (formatted using `formatCurrency`, showing invoiced vs draft).
      4. **Claims & Pre-Auths:** `101` claims, `2` pre-authorizations pending.
    - Full skeleton loader support when loading.

- [x] **Task 3.3: Operational Patient Flow Pipeline Card (`OperationalQueueCard.tsx`)**
  - **File:** `src/pages/dashboard/components/OperationalQueueCard.tsx`
  - Visual horizontal queue pipeline showing:
    - `Checked In (5)` $\rightarrow$ `In Consult (32)` $\rightarrow$ `Completed (14)`.
    - Interactive click-throughs to OPD Visit Queue.

- [x] **Task 3.4: Department & Clinical Capacity Card (`DepartmentCapacityCard.tsx`)**
  - **File:** `src/pages/dashboard/components/DepartmentCapacityCard.tsx`
  - Visual metrics for:
    - Inpatient Bed Capacity: Total beds `49`.
    - Diagnostic Orders in Flight: Lab & Radiology orders `55`.
    - Prescriptions in Queue: Pharmacy orders `12`.
    - Active Clinical Personnel: `38` staff on duty across `28` departments.

- [x] **Task 3.5: Real-Time Audit Activity Feed (`RecentActivityCard.tsx`)**
  - **File:** `src/pages/dashboard/components/RecentActivityCard.tsx`
  - Replace static `recentActivity.ts` with real `audit_events` data from API.
  - Event category badges:
    - `Billing`: Green pill (e.g. *"Receipt #REC-001 created — KES 2,500"*).
    - `Clinical`: Blue pill (e.g. *"Encounter signed by Dr. Mark"*).
    - `Frontdesk`: Amber pill (e.g. *"Patient John Doe checked into General OPD"*).
    - `Pre-Auth`: Purple pill (e.g. *"Pre-authorization submitted to SHA"*).
  - Formatted relative timestamps (`just now`, `12m ago`, `2h ago`).

- [x] **Task 3.6: Clean Dashboard Layout Composition (`index.tsx`)**
  - **File:** `src/pages/dashboard/index.tsx`
  - Clean, high-impact grid structure:
    - Row 1: `DashboardHeader`
    - Row 2: 4-Column `StatsOverview`
    - Row 3: 2-Column Split:
      - Left (60%): `OperationalQueueCard` + `DepartmentCapacityCard`
      - Right (40%): `RecentActivityCard` (Live audit feed)

---

### Phase 4: Verification, Lint & CI Quality Gates

- [x] **Task 4.1: Backend Quality Gates**
  - Run `npm run build` in `backend/` (must compile cleanly with zero TypeScript errors).
  - Run backend unit tests (`npm test`).
- [x] **Task 4.2: Frontend Quality Gates**
  - Run `npx tsc -b` (must pass with 0 type errors).
  - Run `npm run lint` (must pass with 0 ESLint warnings/errors in modified files).
- [ ] **Task 4.3: End-to-End Visual Verification**
  - Verify dashboard loads at `/` with real database values (`72` patients, `58` visits, `KES 111,128`, `101` claims, `55` orders, `49` beds).
  - Confirm all skeleton loaders render smoothly.
  - Verify responsive layout on mobile, tablet, and desktop viewports.

---

## 5. Execution Tracking Log

| Date | Phase | Task | Status | Notes |
|---|---|---|---|---|
| 2026-11-25 | Setup | Phased Plan Created | Completed | Plan documented in AI-orchestrator tracking folder. |
| 2026-11-25 | Phase 1 | Backend Aggregation API | Completed | API `/api/platform/dashboard/stats` created with Drizzle, Fastify schema, controller, routes, and unit tests (7/7 passed). |
| 2026-11-25 | Phase 2 | Frontend Data Hook & Services | Completed | `dashboard.service.ts`, `dashboard.types.ts`, and dynamic `useDashboardStats` hook implemented. |
| 2026-11-25 | Phase 3 | Visual & Aesthetic Redesign | Completed | Linear/Modern Enterprise OS UI built: `DashboardHeader`, `OperationalQueueCard`, `DepartmentCapacityCard`, `RecentActivityCard`, glassmorphic `StatsOverview`. |
| 2026-11-25 | Phase 3 Extension | FlowMD HMIS Mockup Elevation | Completed | Implemented full mockup layout: `HeroWelcomeBanner`, `KpiSparklineCards` with SVG waves, `PatientFlowCard` (AreaChart + DonutChart), `RecentActivitiesCard` with tags, `DepartmentPerformanceCard` (BarChart), `QuickAccessGrid` (2x3), `UpcomingScheduleAndAlertCard`. |
| 2026-11-25 | Phase 4 | Verification & Quality Gates | Completed | Backend build 0 errors, unit tests passing (7/7), `npx tsc -b` 0 errors, ESLint 0 errors. |

