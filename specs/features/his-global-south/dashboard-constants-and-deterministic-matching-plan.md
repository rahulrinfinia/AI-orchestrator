# Plan: Dashboard Constants Centralization & Deterministic Matching (SHA Integration Pattern)

## 1. Context & Objective
During the dashboard audit, two critical code-quality concerns were identified:
1. **Fragile Substring Heuristics (`.includes()`):**
   - In `BillerDashboardView.tsx` and `BillerShiftReconciliationCard.tsx`: payment methods are guessed by parsing unstructured `receipt.notes` (e.g. `notes.includes("mpesa")`).
   - In `DoctorWeeklyCalendarCard.tsx`: appointment slots are matched using string slicing and `.includes()`.
   - In `backend/.../dashboard.service.ts`: status values are matched with `.includes('triage')`.
2. **Raw String Comparisons (`=== "..."`):**
   - Magic strings (`"pending"`, `"laboratory"`, `"stat"`, `"draft"`, `"approved"`) are hardcoded across dashboard views, violating Hemant's coding rule #5: *"Never compare against raw strings in code, define status/enum values in constants"*.

### Target Pattern (Hemant's SHA Integration Architecture)
In the Kenya SHA integration (`src/types/coverageAssessment.ts` & `backend/src/modules/rcm/rcm.constants.ts`):
- Backend defines Postgres-aligned constants with `as const` and `*_VALUES` arrays.
- Frontend explicitly mirrors domain values with `as const` (e.g., `export const COVERAGE_STATUS = { ... } as const;`).
- Components use typed `Record<EnumKey, Value>` maps instead of inline string branches.
- Deterministic dictionary lookups replace fuzzy string matching.

---

## 2. Implementation Slices

### Slice 1: Constants Architecture (Frontend & Backend)
**Files to create / update:**
1. `src/pages/dashboard/components/diagnosticsConstants.ts`:
   - `DIAGNOSTIC_ORDER_STATUS`: `pending`, `collected`, `processing`, `completed`, `cancelled` (mirrors `diagnostic-orders.pgschema.ts` check constraint).
   - `DIAGNOSTIC_PRIORITY`: `routine`, `urgent`, `stat`.
   - `DIAGNOSTIC_DISCIPLINE`: `laboratory`, `radiology`, `all`.
   - `SPECIMEN_FUNNEL_STAGE`: `ordered`, `collected`, `received`, `processing`, `resulted`.
   - `DIAGNOSTIC_ABNORMAL_FLAG`: `normal`, `low`, `high`, `critical`.
2. `src/pages/dashboard/components/billerConstants.ts`:
   - `PAYMENT_METHOD`: `cash`, `mpesa`, `card`, `bank_transfer`, `insurance`.
   - `RECEIPT_STATUS`: `draft`, `invoiced`, `paid`, `cancelled`.
   - `PREAUTH_STATUS`: `draft`, `submitted`, `under_review`, `approved`, `denied`.
   - `PAYMENT_METHOD_LABELS`: typed Record mapping.
3. `src/pages/dashboard/components/dashboardConstants.ts`:
   - `DASHBOARD_TIME_RANGE`: `today`, `week`, `month`, `all`.
   - `DASHBOARD_STATUS_FILTER`: `all`, `pending`, `stat`, `completed`.
4. `backend/src/modules/platform/dashboard/dashboard.constants.ts`:
   - Add missing order and visit status constants so backend service doesn't rely on raw strings or `.includes()`.

---

### Slice 2: Eliminate Heuristic Substring Matching
1. **Biller Payment Methods (`BillerDashboardView.tsx`, `BillerShiftReconciliationCard.tsx`):**
   - Remove `notes?.toLowerCase().includes("mpesa")` heuristic fallback.
   - Match strictly on database column `receipt.payment_method` using `PAYMENT_METHOD` constant.
   - If `payment_method` is null/empty, categorize deterministically as `PAYMENT_METHOD.CASH` without scanning unstructured free-text notes.
2. **Doctor Weekly Calendar (`DoctorWeeklyCalendarCard.tsx`):**
   - Replace `a.time.includes(hourLabel)` with numeric hour comparison (`parseInt(a.time, 10)` or standardized `HH:00` formatter).
3. **Backend Dashboard Service (`backend/src/modules/platform/dashboard/dashboard.service.ts`):**
   - Replace `st.includes('triage') || st.includes('intake')` with explicit status constants (`VISIT_STATUS.TRIAGE`, `INTAKE_STATUS.IN_PROGRESS`).

---

### Slice 3: Refactor Components to Use Constants & Typed Maps
1. **`DiagnosticsDashboardView.tsx`:**
   - Replace `s === "ordered" || s === "pending"` with `s === DIAGNOSTIC_ORDER_STATUS.PENDING`.
   - Replace `o.orderType === "laboratory"` with `o.orderType === DIAGNOSTIC_DISCIPLINE.LABORATORY`.
   - Replace `t.abnormalFlag === "critical"` with `t.abnormalFlag === DIAGNOSTIC_ABNORMAL_FLAG.CRITICAL`.
   - Update priority ranking to use typed mapping `RECORD<DiagnosticPriority, number>`.
2. **`BillerDashboardView.tsx` & Biller Cards:**
   - Replace `pa.status === "approved"` with `pa.status === PREAUTH_STATUS.APPROVED`.
   - Replace `pm.method === "cash"` with `pm.method === PAYMENT_METHOD.CASH`.
   - Use typed `Record<PaymentMethod, ...>` for badges and UI styling.

---

## 3. Strict Verification & Quality Gates
Before any work is marked complete:
1. `npm run lint` — 0 errors.
2. `npx tsc -b` — 0 errors (full frontend typecheck).
3. `npm run build --prefix backend` — 0 errors (backend compilation).
4. `npx vitest run src/pages/dashboard/__tests__/` — 100% tests passing.
5. `npm --prefix backend test -- dashboard` — backend tests passing.
6. Clean git tree (no uncommitted or pushed files without explicit approval).
