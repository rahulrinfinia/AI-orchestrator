# HIS Global South — Product Restoration & Clean Architecture Roadmap
**Prepared for:** Technical Leadership, Architecture Review Board & Dr. Rishi Sen  
**Author:** Rahul Ranjan (Engineering Lead / Core Product Team)  
**Date:** October 11, 2026  
**Target Branch:** `l3-Issues-fix-v2` (Clean Baseline, Zero Drift)  
**Document Status:** Official Roadmap & Architecture Compliance Brief  

---

## 1. Executive Summary

This document presents the strategic recovery and restoration roadmap for clinical and frontdesk product capabilities developed during `develop-l2` (PR #65 / PR #92) onto the clean architectural baseline (`l3-Issues-fix-v2`).

### Core Architectural Guarantees:
1. **Zero Uncontrolled Git Merges:** Under no circumstances will `develop-l2` be merged en masse. Every product component is surgically reviewed, audited, and ported file-by-file.
2. **100% Foundation Compliance:** All work strictly satisfies Dr. Rishi Sen’s 5 Foundation Directives:
   - `billing-statuses-and-workflow-2026-04-01.md` (Receipt, fulfillment, and payer axes)
   - `clinical-workflow-billing-and-claims-research-and-roadmap-2026-04-02.md` (Parallel state machines & gates)
   - `VISIT-ENCOUNTER-MODEL-REDESIGN-2026-06-14.md` (Visit vs Intake vs Encounter separation)
   - `PAYER-MODELLING-INTEGRATION-2026-03-27.md` (Payer, plan, and benefit separation)
   - `UNFUCK-L2-BILLING-PRICE-PATH-2026-10-10.md` (Cut audit, Section B bans, rate card SSOT)
3. **CI Match & Gate Enforcement:** Every increment must pass `npx tsc -b` (0 errors), `npm run lint` (0 errors), and all unit & integration test suites before delivery.

---

## 2. Section B Audit Compliance & Invariant Status

Every item flagged in Dr. Rishi Sen’s Section B audit is monitored and governed as follows:

| Section B Item | Description | Current Status on `l3-Issues-fix-v2` | Architectural Strategy |
|:---:|---|:---:|---|
| **B1** | Duplicate `visits.payment_status` | **ABSENT (Clean)** | Banned. Payment status lives exclusively on `billing_receipts` (SSOT). |
| **B2** | Doctor OPD fee on `profiles` | **ON HOLD** | Banned. Standard consult pricing is resolved from Rate Cards (`CONSULT-NEW`). No profile schema changes. |
| **B3** | Bypass `claim_items` table | **ABSENT (Clean)** | Enforced. Every claim action operates via proper child claim line items. |
| **B4** | Direct writes to `billing_receipts` | **ABSENT (Clean)** | Enforced. Only canonical billing service transitions receipt states. |
| **B5** | Blanket contract discounts (`discount_percent`) | **ABSENT (Clean)** | Enforced. Item-wise tariffs in `item_prices`. Supports Cloning from existing rate cards, Category modifiers (`lab_test`, `radiology`, `service`), and contract End Date (`effective_to`). |
| **B6** | Duplicate diagnostic payment columns | **ABSENT (Clean)** | Banned. Replaced by dynamic runtime worklist gate (`isRunnable`). Zero DB migrations. |
| **B7** | Payer contract rules & India tax IDs | **ON HOLD** | Banned. Generic `insurer_identifiers` lookup planned; on hold pending architecture signoff. |
| **B8** | Monolithic Payer Master workspace | **PERMANENTLY DROPPED** | Banned (Dr. Rishi Line 229). Strict Invariant 3 violation (dual-write). Zero porting required; clean modular screens stay. |
| **B9** | Overwriting plan benefits for SHA | **REUSED EXISTING (Clean)** | Reusing existing clean resolver chain (`resolvePriceListIdForPatient`). Zero migrations or new tables needed. |
| **B10** | Cross-encounter receipt overwrites | **DEFERRED (Clean)** | Not ported now (Dr. Rishi Line 253). When needed later, strictly scoped to current encounter ID. |
| **B11** | Uncontrolled schema drift | **ABSENT (Clean)** | Enforced. Zero schema drift permitted. |

---

## 3. Shipped & Verified Milestone

### Milestone 1: Split-Screen Auth & Day/Night Theme System
- **Status:** **DELIVERED & PUSHED** (Commit: `5362f287` on `l3-Issues-fix-v2`)
- **Delivered Capabilities:**
  1. **Polished Split-Screen Auth Layout (`/auth` & `/login`):**
     - Left Panel: FlowMD wordmark, anchored dynamic Mitra comet orb, and active agent stack (Doctor Copilot, Clinical Triage, RCM agents).
     - Right Panel: Accessible staff login card with floating labels, auto-complete sanitization, and HIPAA/FHIR compliance badges.
  2. **Public Landing Day/Night System (`/`):** Full light/dark token bundle, responsive hero, feature grid, and RCM highlights.
  3. **Route Aliasing:** `/login` automatically routes to `/auth`.
  4. **Security:** Safe relative redirect sanitization (`redirect.startsWith("/")`).
- **Validation Results:**
  - `npx tsc -b`: 0 errors
  - `npm run lint`: 0 errors
  - Frontend Vitest: 142/142 test files passed (1,237 tests)
  - Backend Vitest: 65/65 test files passed (478 tests)
  - Database Migrations: 0 (Zero)

---

## 4. Forward Phased Implementation Roadmap

```
+-----------------------------------------------------------------------------------+
| Phase 1: Frontdesk & Patient Onboarding (Zero Schema Changes)                    |
|   * Feature 1: Dual-Intent Patient Registration (Register vs Register & Check-In)|
|   * Feature 2: Follow-up Grace Period & Free Follow-up Consult Policy             |
|   * Feature 3: Emergency One-Click Triage Check-In                                |
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
| Phase 2: Revenue Cycle & Worklist Protection (Zero DB Migrations)                |
|   * Feature 4: Dynamic Lab & Radiology Payment Gating (isRunnable Worklist Gate)  |
|   * Feature 5: Structured Waiver Reasons (Standard Enum Categorization)           |
|   * Feature 8: Single-Encounter Pre-Auth Denial to Cash Conversion                |
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
| Phase 3: External Multi-Payer Integrations (Isolated Mapping Layer)              |
|   * Feature 7: External Claim Mapping Table (payer_claim_code_mapping)            |
+-----------------------------------------------------------------------------------+
```

### Detailed Phase Specifications:

### Phase 1: Frontdesk & Patient Onboarding
1. **Feature 1: Patient Registration & Check-In Wizard (Dual Intent)**
   - **User Story:** Frontdesk receptionists can either register a patient record without opening a visit (`Register Only`) or register and immediately open an active OPD visit (`Register & Check-In`) routing the patient to the cashier (`/billing/visits/:id?collect=true&amount=:fee`).
   - **Architectural Guard:** Live fee preview uses standard rate card resolution (`resolveCatalogItemPrice`), never doctor profiles. Includes fuzzy duplicate patient warning modal.
   - **Schema Impact:** 0 DB migrations.

2. **Feature 2: Doctor Follow-up Grace Period Policy**
   - **User Story:** Follow-up visits within organization grace window (e.g., 7 days) are billed as free follow-ups.
   - **Architectural Guard:** Configured via organization level setting with rate card lookup (`CONSULT-FOLLOWUP` @ ₹0), keeping doctor profile tables untouched.

3. **Feature 3: Emergency One-Click Triage Check-In**
   - **User Story:** Critical patients arriving via ED bypass lengthy demographic forms; one-click triage creation routes patient directly to Emergency room queue.

---

### Phase 2: Revenue Cycle & Worklist Protection
4. **Feature 4: Dynamic Lab & Radiology Payment Gating (Clean B6 Solution)**
   - **Problem Solved:** Prevents cash/self-pay patients from receiving diagnostic services prior to settling cashier receipts, without introducing duplicate columns.
   - **Implementation:** Runtime dynamic gate `isRunnable` evaluated in query handlers:
     ```typescript
     const isRunnable = 
       visit.visit_type === "emergency" ||
       patient.coverage_type === "insurance" ||
       linkedReceiptItem.status === "rendered" ||
       linkedReceiptItem.payer_type === "waiver";
     ```
   - **Schema Impact:** 0 DB migrations. Complete desync immunity.

5. **Feature 5: Structured Waiver Reasons**
   - **Implementation:** Standardized accounting codes (`staff_dependent`, `clinical_research`, `indigent_patient`, `director_approval`) replacing ad-hoc text fields.

6. **Feature 8: Single-Encounter Pre-Auth Denial to Cash Conversion**
   - **Implementation:** Strictly encounter-scoped converter that updates current receipt lines from insurance to patient self-pay if pre-authorization is denied.

---

### Phase 3: External Multi-Payer Integrations
7. **Feature 7: External Claim Mapping Table (`payer_claim_code_mapping`)**
   - **Implementation:** Hospital item master remains completely pristine (`LAB-CBC`). An auxiliary lookup table maps internal service IDs to external regulatory procedure codes (e.g. Kenya SHA `PMF-12-001`) during EDI/JSON claim generation.

---

## 5. Items Held on Strict HOLD

The following items are intentionally isolated and placed on **HOLD** pending explicit architectural review:
1. **B2 (Doctor Fee Overrides on Profiles):** Disallowed. Pricing belongs to Tariff & Rate Card Domain.
2. **B7 (Hardcoded National Tax IDs on Insurers):** Disallowed. Will be designed as a generic multi-country identifier system (`code_system: IN-GSTIN | KE-PIN`).
3. **B8 (Monolithic Payer Master UI):** **Permanently Dropped (Karna hi nahi hai).** Dr. Rishi Line 229 mandate (*"Do not port these screens"*). Prevents Invariant 3 dual-write violations. Modular screens remain clean.

---

## 6. Verification & Governance Summary

Every milestone adheres to the following release protocol:
- [x] Branch purity: zero merge commits from polluted branches.
- [x] `npx tsc -b` passing with 0 errors.
- [x] `npm run lint` passing with 0 errors.
- [x] Full unit and integration test suites passing.
- [x] Audit tracker updated in real time: `AI-orchestrator/tracking/`
- [x] Explicit code review and approval before merge.

**Prepared for Review & Execution Sign-Off.**
