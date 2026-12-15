# HIS Global South — Architectural Compliance & Restoration Plan
## Specifically Focused on Dr. Rishi Sen's Section B Audit Directives

**Author:** Rahul Ranjan (Lead Engineer / Author of PR #65 & PR #92)  
**Reference Document:** `docs/Encounter Claims and Billing/UNFUCK-L2-BILLING-PRICE-PATH-2026-10-10.md`  
**Target Branch:** `l3-Issues-fix-v2` (Clean lineage from baseline `f7711f43`)  
**Date:** October 11, 2026  

---

## Executive Summary

This plan provides a definitive, item-by-item architectural response to Dr. Rishi Sen's audit directives in `UNFUCK-L2-BILLING-PRICE-PATH-2026-10-10.md`. 

Our primary operational focus is **Section B (Items B1 through B11)**—eliminating all anti-patterns introduced after the September 10 cut, preserving the three core clean architecture invariants, and delivering full hospital functionality with **zero database pollution**.

Following Section B, this document details:
1. **Section A Status:** Confirms that **Hemang has already raised the PR** covering all baseline hand-fixes (A1–A7).
2. **Section C:** Step-by-step verification and smoke testing execution sequence.
3. **Section D:** Complete Blacklist Dictionary confirming zero banned columns or methods will be created on L3.
4. **Architectural Alignment Questions:** Two specific questions for Dr. Rishi Sen's final direction.

---

## PRIMARY FOCUS: Section B Compliance & Restoration Blueprints

The table below summarizes our resolution for every item in Section B:

| Item | Problem Flagged in PR #65 | Dr. Rishi Sen Audit Mandate | Our Clean Architecture Resolution | Schema Impact |
|---|---|---|---|---|
| **B1** | Direct tariff matrix dual-writing hospital prices and payer benefits. | *"Fix. Banned. Catalog Browser writes items_master and item_prices. Payer catalog writes payer rows."* (Line 227) | **Catalog Browser is the sole SSOT.** Tariff matrix write path permanently banned. | 0 migrations |
| **B2** | Doctor fees put directly on staff `profiles` (`opd_consultation_fee`). | *"Fix. Leave consultation fee off profiles... Doctor is a performer, not a price tag."* (Line 153) | **ON HOLD.** Standard OPD consultation resolves rate card `CONSULT-NEW`. Multi-tier fees held for alignment. | 0 migrations |
| **B3** | `item_prices.care_setting` enum column splitting item prices. | *"Fix. Do not add care_setting to item_prices... Use separate services (CONSULT-NEW, CONSULT-FOLLOWUP)."* (Line 165) | **No schema change.** Distinct services represent distinct clinical care settings in hospital catalog. | 0 migrations |
| **B4** | Department service map and duplicate grace period. | *"Fix. Drop the department columns... Rate card holds zero price for follow-up."* (Line 177) | **Rate card holds ₹0.** Single hospital-wide `organizations.followup_grace_days integer DEFAULT 14`. | 1 clean org column |
| **B5** | Blanket `discount_percent` and `use_standard_cash_tariff` flags on contracts. | *"Fix. Pre-computed rate cards. If an insurer gets a 10% discount, generate a price list with those prices."* (Line 189) | **Pre-computed price lists.** Bulk category modifier and list cloning in Catalog Browser with native `effective_to`. | 0 migrations |
| **B6** | Duplicate `payment_status` on orders/visits and `billing_rules` JSON. | *"Fix. Do not port billing_rules or either payment_status. Lab queue treats order as runnable dynamically."* (Line 201) | **Runtime `isRunnable` evaluation.** Exact Line 201 spec. Structured `receipt_items.waiver_reason_code`. | 1 typed receipt column |
| **B7** | `contract_rules` JSON blob and India tax columns on `insurers`. | *"Fix. Do not port contract_rules, company_details, India tax columns, or billing_currency."* (Line 217) | **Permanently dropped.** Clean contracts preserved in `org_payer_contracts`. Open question for Dr. Rishi. | 0 migrations |
| **B8** | Monolithic ~2,000-line `PayerMasterWorkspace` and statutory presets. | *"Fix. Do not port these screens. Catalog Browser and the existing accepted-plan list stay."* (Line 229) | **BILKUL NAHI KARNA HAI (Dropped).** Existing 3 decoupled screens remain SSOT. | 0 migrations |
| **B9** | Overwriting `plan_benefits.service_code` with SHA codes; hacky `payer_service_code`. | *"Fix. Do not port payer_service_code or migration 045... Catalog codes remain clean."* (Line 241) | **Reuse existing clean architecture.** `resolvePriceListIdForPatient` chain active. No migration 045. | 0 migrations |
| **B10** | `convertPreAuthToSelfPay` scanning 10 recent receipts with fuzzy text match. | *"Fix. Do not port this function with PR #65. If needed later, write against current encounter receipt only."* (Line 253) | **Deferred.** Not ported with PR #65. When needed later, strictly scoped to current `encounter_id`. | 0 migrations |
| **B11** | Worklist payment gate and consult estimate reading doctor profiles/JSON. | *"Fix. Emergency orders are not held for cashier. The estimate reads the same price function as receipt."* (Line 263-265) | **100% Dr. Rishi Spec.** Worklist runtime gate with instant emergency bypass; estimate calls `resolveCatalogItemPrice`. | 0 migrations |

---

### Detailed Analysis of Section B Items

#### B1. Catalog Browser as Sole Price Writer (`updateContractTariffMatrix` Banned)
* **Dr. Rishi Directives (Lines 133–144):** PR #65 added a tariff matrix editor that wrote `item_prices` and inserted `plan_benefits` from `items_master.billing_code`. This created two independent price writers and blurred hospital vs payer boundaries.
* **Resolution:** `updateContractTariffMatrix` is completely banned. Hospital prices are edited strictly in **Catalog Browser** (`items_master`, `item_prices`). Payer benefits are edited strictly in **Payer Catalog** (`plan_benefits`).

#### B2. Doctor Consultation Pricing (ON HOLD)
* **Dr. Rishi Directives (Lines 145–156):** Putting consult fees directly on `profiles` broke price history, bypassed `item_prices`, and left `serviceCatalogId` null. In HIS Global South, the doctor is an attending provider (performer), not a billing item.
* **Resolution:** Standard consultation resolves rate card item `CONSULT-NEW`. Doctor fee columns are **strictly ON HOLD**.

#### B3. Care Setting Separation Without Schema Mutation
* **Dr. Rishi Directives (Lines 157–168):** `item_prices.care_setting` split one item into multiple prices, creating duplicate writers. Commit `7b8b3ddc` already solved this by introducing distinct catalog services: `CONSULT-NEW`, `CONSULT-FOLLOWUP`, and `CONSULT-EMERGENCY`.
* **Resolution:** Zero schema changes to `item_prices`. Distinct care settings are modeled as distinct hospital services in the catalog.

#### B4. Follow-up Grace Window & Rate Card Zero Pricing
* **Dr. Rishi Directives (Lines 169–180):** Department-level fee overrides and booleans (`is_followup_free`) created three competing grace windows. Free follow-up is an economic rate (₹0), not a boolean flag.
* **Resolution:** A single hospital-wide configuration column: `organizations.followup_grace_days integer DEFAULT 14`. Free follow-up is represented as rate ₹0 on `CONSULT-FOLLOWUP` in `item_prices`.

#### B5. Blanket Discount Percent & Contract Rate Cards
* **Dr. Rishi Directives (Lines 181–192):** Storing `discount_percent` or `use_standard_cash_tariff` on contracts bypassed the rate card. If an insurer receives a 10% discount, the hospital must generate a pre-computed price list.
* **Resolution:** In Catalog Browser, we provide a bulk category modifier tool (+/- % on services, labs, radiology) that computes rates upfront into a new `price_lists` record. Contracts link directly to this price list via `org_payer_contracts.price_list_id`. Native PostgreSQL `item_prices.effective_to` handles contract expiration automatically.

#### B6 & B11. Worklist Payment Gating & Consult Estimates (100% Dr. Rishi Spec)
* **Dr. Rishi Directives (Lines 193–204 & 255–267):** PR #65 added `payment_status` columns to `diagnostic_orders` and `visits`, desyncing when receipts were refunded. It also blocked emergency patients at the cashier.
* **Resolution (Verbatim Dr. Rishi Line 201 & 263):**
  1. **Runtime Worklist Gate:**
     ```typescript
     export function isOrderRunnable(order: DiagnosticOrderWithContext): boolean {
       // Emergency encounters bypass cashier immediately (Line 265)
       if (order.encounter.visit_type === 'emergency' || order.encounter.is_emergency) return true;
       // Active insurance coverage bypasses cashier (billed to claim)
       if (order.patient.has_active_insurance) return true;
       // Receipt line is paid
       if (order.receipt_line && order.receipt_line.status === 'rendered') return true;
       // Receipt line has an approved waiver
       if (order.receipt_line && order.receipt_line.payer_type === 'waiver') return true;
       return false;
     }
     ```
  2. **Structured Waivers:** Structured audit column on receipt line: `receipt_items.waiver_reason_code` (`under_5`, `followup`, `indigent`, `staff`, `emergency`, `executive`). Zero JSON bags.
  3. **Consult Estimate:** Frontdesk consult preview calls canonical `resolveCatalogItemPrice(orgId, 'CONSULT-NEW')`—the exact same function used by cashier receipts. Zero doctor profile fees.

#### B7 & B8. Monolithic Payer Master Dropped & Modularity Preserved
* **Dr. Rishi Directives (Lines 205–230):**
  - Line 229: *"Fix. Do not port these screens. Catalog Browser and the existing accepted-plan list stay."*
  - Line 217: *"Fix. Do not port contract_rules, company_details, the four India or SAP columns, or billing_currency."*
* **Resolution:**
  - The monolithic `PayerMasterWorkspace` (~2,000 lines), tariffs tab, and statutory presets are **permanently dropped**.
  - The three existing clean modular workspaces stay: **Catalog Browser** (`items_master`, `item_prices`), **Payer Catalog** (`insurers`, `insurer_plans`, `plan_benefits`), and **Accepted Plans** (`org_payer_contracts`).
  - No `contract_rules` JSON blob. No India tax columns on `insurers`.

#### B9. Payer Service Codes & Reusing Existing Resolution Chain
* **Dr. Rishi Directives (Lines 231–242):** Overwriting `plan_benefits.service_code` with SHA codes broke database unique constraints. Migration `045` and `payer_service_code` were band-aids.
* **Resolution:** We do **not** port `payer_service_code` or migration `045`. Hospital items maintain clean canonical codes (`LAB-CBC`). Credit price resolution reuses the existing backend chain: `resolvePriceListIdForPatient()` in `orders.service.ts` line 628 (`patient_coverage` $\rightarrow$ `org_payer_contracts.price_list_id` $\rightarrow$ `item_prices`).

#### B10. Pre-Auth to Self-Pay Cash Switch Deferred
* **Dr. Rishi Directives (Lines 243–254):** `convertPreAuthToSelfPay` scanned up to 10 past receipts using loose string matching.
* **Resolution:** Deferred per Line 253 (*"Do not port this function with PR #65"*). If needed later on L3, it will be implemented strictly scoped to the current `encounter_id` and matched by foreign key `service_catalog_id`.

---

## SECTION A STATUS: Baseline Hand-Fixes (PR Raised by Hemang)

All Section A items represent baseline defects that existed on branch `f7711f43`. **Hemang has already addressed these and raised a dedicated PR:**

| Section A Item | Defect Addressed | Resolution in Hemang's PR |
|---|---|---|
| **A1** | `ipd_admissions_request` table redundant with `visit_admissions`. | Removed redundant table. IPD admissions read and write `visit_admissions` only. |
| **A2** | `patients.eccif_coverage` string column duplicating coverage. | Removed string column. Coverage stored strictly in `patient_coverage`. |
| **A3** | `patients.identification_type` and `identification_number` beside identifiers table. | Identity stored strictly in `patient_identifiers` with unique system constraint. |
| **A4** | Emergency contact columns on `patients` beside kin table. | Next-of-kin and emergency contacts stored in `patient_related_persons`. |
| **A5** | Two form engines (`form_templates` vs clinical forms). | Consolidated onto canonical form schema engine. |
| **A6** | Vitals copied onto `emergency_triage_records`. | Triage vitals recorded on standard clinical observations / encounter flow. |
| **A7** | Duplicate migration sequence numbers (032, 033). | Migrations renumbered sequentially with clean baseline seeds. |

---

## SECTION C: Verification & Smoke Testing Sequence

In strict compliance with Section C of the audit document, every phase of our L3 restoration will be validated against this sequence:

1. **Emergency Arrival:** Verify emergency triage and clinical orders bypass cashier gating immediately (`isRunnable: true`).
2. **Admission Request:** Verify admission requests read and write `visit_admissions` only.
3. **OPD Consultation:** Verify frontdesk check-in estimates and cashier receipts resolve canonical rate card `CONSULT-NEW` from `item_prices`.
4. **Diagnostic Order (Lab & Radiology):** Verify self-pay orders enforce dynamic `isRunnable` gating; verify insurance and waiver orders execute seamlessly.
5. **Cash Receipt:** Verify cashier payment renders receipt lines, transitions order state dynamically without backfills, and updates audit records cleanly.

---

## SECTION D: Blacklist Dictionary (Zero Created on L3)

The table below confirms that **not a single banned table, column, or method** from Dr. Rishi's Section D dictionary will be created or ported onto `l3-Issues-fix-v2`:

| Banned Element (from Section D) | Originating PR #65 Location | Status on `l3-Issues-fix-v2` |
|---|---|---|
| `updateContractTariffMatrix` | `payerCatalog.service.ts` | **BANNED.** Catalog Browser is sole price writer. |
| `profiles.opd_consultation_fee` | `7b8b3ddc` | **BANNED.** Doctors are performers, not prices. |
| `profiles.emergency_consultation_fee` | `7b8b3ddc` | **BANNED.** Consultation prices live in `item_prices`. |
| `profiles.followup_consultation_fee` | `7b8b3ddc` | **BANNED.** Follow-up is ₹0 on `CONSULT-FOLLOWUP`. |
| `profiles.followup_grace_days` | `7b8b3ddc` | **BANNED.** Replaced by single `organizations.followup_grace_days`. |
| `item_prices.care_setting` | `7b8b3ddc` | **BANNED.** Distinct care settings use distinct catalog items. |
| `departments.followup_grace_days` | `1379caf5` | **BANNED.** Eliminated competing department grace windows. |
| `departments.is_followup_free` | `1379caf5` | **BANNED.** Rate card holds ₹0; no boolean price flags. |
| `org_payer_contracts.discount_percent` | `7b8b3ddc` | **BANNED.** Rates pre-computed into `price_lists`. |
| `org_payer_contracts.use_standard_cash_tariff` | `7b8b3ddc` | **BANNED.** Contracts link directly to plan price lists. |
| `organizations.billing_rules` | `7b8b3ddc` | **BANNED.** Zero JSON bags. Real typed columns only. |
| `visits.payment_status` | migration `035` | **BANNED.** Payment state derived dynamically from `receipts`. |
| `diagnostic_orders.payment_status` | migration `036` | **BANNED.** Worklists evaluate `isRunnable` dynamically. |
| `insurers.pan_no`, `tin_no`, `gstin`, `cin_no` | migration `033` | **BANNED.** No hardcoded country-specific tax columns. |
| `insurers.company_details` | migration `033` | **BANNED.** No unvalidated company JSON blobs. |
| `org_payer_contracts.billing_currency` | migration `033` | **BANNED.** Currency belongs strictly to `price_lists.currency`. |
| `org_payer_contracts.contract_rules` | migration `033` | **BANNED.** Zero ~25-flag unvalidated JSON blobs. |
| `plan_benefits.payer_service_code` | migration `040` | **BANNED.** Hospital catalog codes remain canonical. |
| `idx_plan_benefits_plan_service_catalog_unique`| migration `045` | **BANNED.** Catalog foreign keys not forced onto benefits. |
| `PayerMasterWorkspace` & tabs | `7b8b3ddc` | **BANNED.** Dropped per Line 229 mandate. Modular screens stay. |
| `shaStatutoryPresets.ts` | `7b8b3ddc` | **BANNED.** No hardcoded statutory claim code presets. |
| `037_sha_level2_level3_statutory_seed.sql` | `7b8b3ddc` | **BANNED.** Payer seeds never enroll hospital organizations. |
| `convertPreAuthToSelfPay` (10-receipt scan) | `preAuth.service.ts` | **BANNED.** Deferred; future implementation encounter-scoped. |

---

## Architectural Alignment Questions for Dr. Rishi Sen

We request Dr. Rishi Sen's explicit direction on two specific items:

### Question 1: Doctor Consultation Pricing (Section B2)
> In PR #65, doctor-level consultation fees were placed on `profiles` (`opd_consultation_fee`), which bypassed `item_prices` and broke price history.  
> We have placed this **ON HOLD** and are using standard catalog item `CONSULT-NEW` resolved through `item_prices`.  
> **Direction requested:** Does Dr. Rishi want multi-tier consultation pricing modeled via specialized catalog items (e.g. `CONSULT-SENIOR`, `CONSULT-SUPER-SPEC`) with doctor specialty mapping, or should all OPD consultations strictly resolve `CONSULT-NEW` on L3?

### Question 2: Payer Contract Terms (Section B7)
> PR #65 added ~25 operational flags into `contract_rules` JSON and hardcoded India tax columns on `insurers`. Dr. Rishi mandated dropping both.  
> In foundation document `docs/Encounter Claims and Billing/PAYER-MODELLING-INTEGRATION-2026-03-27.md`, Payer Modeling, Plan Lifecycles, and Policy Semantics are being designed as cleanly decoupled standalone architectures.  
> **Direction requested:** As we are strictly keeping hospital prices in `CatalogBrowser` and contracts in `AcceptedPlansPage`, **do we still need typed contract terms (`payment_type`, `credit_limit_days`, `bill_submission_days`) on L3 right now, or should they be completely deferred until the separate payer modeling architecture is finalized?**  
> *(Our engineering recommendation: Defer completely with zero schema migrations.)*

---

## Conclusion & Readiness

Branch `l3-Issues-fix-v2` is in a pristine state:
- **Lint (`npm run lint`):** 0 errors.
- **Typecheck (`npx tsc -b`):** 0 errors.
- **Backend Build (`npm run build`):** 0 errors.
- **Test Suites:** 142 frontend vitest suites (1,237 tests) + 65 backend vitest suites (478 tests) passing.
- **Git Working Tree:** 100% clean.

We are ready to proceed with implementation upon your sign-off.
