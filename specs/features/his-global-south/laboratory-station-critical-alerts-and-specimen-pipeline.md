# Laboratory Station — Critical Panic Alerts & Specimen Pipeline Specification

## 1. Overview & Context

This implementation specification defines the upgraded **Laboratory & Pathology Station Dashboard** within `his-global-south`. 

The objective is to equip Lab Technicians and Pathologists with an operational workbench grounded strictly in live database entities (`diagnostic_orders`, `diagnostic_order_items`, and `organizations`). All artificial keyword heuristics (such as the legacy modality breakdown) have been removed; this plan introduces real clinical telemetry:
1. **Critical Panic Alerts Banner**: Instant visibility for dangerous test results (`abnormal_flag = 'critical'`) requiring immediate clinician notification.
2. **Specimen Lifecycle Pipeline**: A 4-stage tracking funnel (`Ordered` ➔ `Collected` ➔ `Received` ➔ `Processing`) showing physical sample movement.
3. **External Send-Out Tracker**: Clear visibility of outsourced referral tests (`refer_out = true`) and dispatch/report return status.
4. **Plain Language Standards**: Medical abbreviations like `"STAT"` are strictly banned in favor of clean labels (`"Urgent"`, `"Emergency"`, `"High Priority"`).

---

## 2. Real Database Schema & Data Models

All metrics and cards utilize verified columns in `public.diagnostic_orders` and `public.diagnostic_order_items`:

```mermaid
erDiagram
    diagnostic_orders ||--o{ diagnostic_order_items : contains
    organizations ||--o{ diagnostic_order_items : "contracted lab"
    
    diagnostic_orders {
        uuid id PK
        string order_number
        string order_type
        string status "ordered | collected | received | processing | resulted | verified"
        string priority "routine | urgent"
        string clinical_indication
        uuid patient_id
        uuid ordered_by
        timestamp created_at
    }

    diagnostic_order_items {
        uuid id PK
        uuid order_id FK
        string test_name
        string specimen_type
        string specimen_barcode
        timestamp collected_at
        timestamp received_at
        timestamp processing_at
        string result_value
        string result_unit
        string reference_range
        string abnormal_flag "normal | low | high | critical"
        string approval_status "pending_approval | approved | rejected"
        boolean refer_out
        uuid laboratory_org_id FK
        string send_out_status "pending_collection | sent_to_laboratory | awaiting_report | report_received"
    }
```

---

## 3. UI Component Architecture & Layout

The Laboratory Dashboard view (`DiagnosticsDashboardView` with `disciplineScope="laboratory"`) will follow this layout:

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ 1. Laboratory & Pathology Station Hero Banner (Time Range: Today/Week/Month) │
├──────────────────────────────────────────────────────────────────────────────┤
│ 2. 🚨 Critical Panic Alerts Banner (Conditional: Only renders if critical)   │
├──────────────────────────────────────────────────────────────────────────────┤
│ 3. Top 4 Live Diagnostic Telemetry KPI Cards                                 │
│    [ Pending Tests ] [ In Lab / Analyzer ] [ Urgent Samples ] [ Sign-Off ]   │
├──────────────────────────────────────────────────────────────────────────────┤
│ 4. Specimen Lifecycle Funnel (Horizontal 4-Step Pipeline Stepper)           │
│    (1) Phlebotomy Pending ➔ (2) Collected ➔ (3) Bench Accessioned ➔ (4) Lab  │
├──────────────────────────────────────────────────────────────────────────────┤
│ 5. Active Specimen & Test Worklist (Full Width w-full)                       │
│    - Search: Patient Name, MRN, Accession #, Barcode                         │
│    - Filters: All | Pending | Urgent | Completed                             │
│    - Order Rows + 1-Click "Enter Results" & "Verify / Release" Drawers       │
├──────────────────────────────────────────────────────────────────────────────┤
│ 6. Bottom Row (2 Columns: 7 / 5 Grid)                                        │
│    - Left (7 cols): Urgent Investigations (TAT) Radar (< 30 Mins Target)    │
│    - Right (5 cols): Send-Out / External Referral Labs Tracker               │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Feature Specifications

### Feature A: Critical Panic Alerts Banner (`LabCriticalAlertBanner.tsx`)

* **Trigger**: Any order item in `rangeOrders` having `abnormal_flag === 'critical'` or `order.isCritical === true` where results have been recorded.
* **Display Elements**:
  - High-visibility amber/rose warning card with pulse indicator.
  - Patient Name, MRN, Bed / Location (if inpatient/emergency).
  - Test Name with recorded value, unit, and reference interval (e.g. `Potassium: 6.8 mmol/L [Critical High - Ref: 3.5 - 5.0]`).
  - Attending Physician name and order timestamp.
  - Direct Action Button: `"Acknowledge & Mark Clinician Notified"`.
* **Zero Critical State**:
  - When 0 critical values exist, renders a subtle, clean reassurance badge:
    `"Safe Parameters: No panic or critical threshold breaches in current shift"`.

### Feature B: Specimen Lifecycle Funnel (`LabSpecimenFunnelCard.tsx`)

* **Stages**:
  1. **Awaiting Phlebotomy**: `status === 'ordered'` and `collected_at IS NULL`.
  2. **Sample Collected & In-Transit**: `collected_at IS NOT NULL` and `received_at IS NULL`.
  3. **Bench Accessioned**: `received_at IS NOT NULL` and `processing_at IS NULL`.
  4. **Running on Analyzer**: `status === 'processing'` or `processing_at IS NOT NULL`.
* **Interactive Behavior**:
  - Clicking any stage pill filters the main worklist directly to only orders in that lifecycle phase.

### Feature C: Send-Out / External Referral Labs Tracker (`LabSendOutTrackerCard.tsx`)

* **Trigger**: Items where `refer_out === true` or `send_out_status IS NOT NULL`.
* **Display Elements**:
  - Total External Investigations Count.
  - Destination Reference Laboratory (e.g., `contracted_organizations.name` such as Lancet, PathCare).
  - Current Status badges:
    - `Sent to Laboratory`
    - `Awaiting Report`
    - `Report Received` (with PDF attachment link)
  - Quick action: `"Open Referral Dispatch Desk"`.

### Feature D: Terminology Cleanup (Strict Ban on "STAT")

* Replace all instances of `"STAT"` with:
  - Tab Filter: `"Urgent"`
  - TAT Target: `"Urgent Investigations (TAT) Radar"`
  - Badge: `"Urgent • TAT < 30m"`

---

## 5. Technical Implementation Steps

### Slice 1: Pure Component Creation
1. Create `src/pages/dashboard/components/LabCriticalAlertBanner.tsx`:
   - Pure UI component receiving critical orders and acknowledge callback.
2. Create `src/pages/dashboard/components/LabSpecimenFunnelCard.tsx`:
   - Horizontal pipeline stepper showing counts for Phlebotomy, Collected, Accessioned, Processing.
3. Create `src/pages/dashboard/components/LabSendOutTrackerCard.tsx`:
   - Card displaying outsourced test rows with external lab name and report status.

### Slice 2: View Orchestration in `DiagnosticsDashboardView.tsx`
1. Compute `criticalOrders` from `rangeOrders` using existing `isCritical` and `testRows[].abnormalFlag`.
2. Compute `funnelCounts` for the 4 lifecycle steps.
3. Extract `sendOutOrders` (`o.testRows.some(t => t.isSendOut)`).
4. Integrate the components when `effectiveScope === "laboratory"`.

### Slice 3: Verification & Test Suite
1. Create/extend Vitest unit tests in `src/pages/dashboard/__tests__/diagnosticsDashboard.test.tsx`:
   - Test critical alert banner rendering and dismissal.
   - Test specimen funnel count calculations and stage filter triggering.
   - Test send-out card item rendering.
2. Run validation suite:
   - `npx tsc -b` (0 TypeScript errors)
   - `npm run lint` (0 ESLint errors)
   - `npm test -- diagnosticsDashboard.test.tsx` (all passed)
   - `npm run build --prefix backend` (0 errors)

