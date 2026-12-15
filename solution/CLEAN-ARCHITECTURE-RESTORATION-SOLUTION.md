# Clean Architecture Restoration Solution & Technical Specification

**Project:** HIS Global South (Hospital Information System)  
**Document Reference:** `UNFUCK-L2-BILLING-PRICE-PATH-2026-10-10.md`  
**Target Branch:** `l3-Issues-fix-v2` / L3 Mainline  
**Clean Baseline Anchor:** Commit `f7711f43` (10 September 2026)  
**Author:** Rahul Ranjan  
**Directory Location:** `/Users/rahulranjan/Desktop/Projects/AI-orchestrator/solution/`

---

## 1. Executive Summary & Objective

In PR #65 (`develop-l2`), significant product functionalities were introduced to support real hospital workflows: registration-time billing selection, live consultation estimates, insurance copay previews, cashier routing, 14-day free follow-ups, and lab test payment gating.

However, the implementation introduced architectural anti-patterns documented by Dr. Rishi Sen in `UNFUCK-L2-BILLING-PRICE-PATH-2026-10-10.md`:
1. Doctor fees hardcoded on `profiles`.
2. Department fees and grace booleans on `departments`.
3. Parallel `payment_status` columns on `visits` and `diagnostic_orders`.
4. Unstructured JSON bags (`organizations.billing_rules` and `contract_rules`).
5. Overwriting `service_code` with external Kenya SHA claim codes, breaking unique constraints.

Resetting L3 to baseline `f7711f43` isolated the clean core but temporarily reverted these essential frontend and operational workflows.

### The Objective:
Restore **100% of the missing functional workflows** while strictly maintaining:
* **Invariant 1:** Single source of truth for pricing (`item_prices` via `price_lists`).
* **Invariant 2:** Single source of truth for payments (`receipts` / `receipt_items`).
* **Invariant 3:** Strict domain separation between hospital catalog and payer benefits.
* **Section C & D Compliance:** Zero forbidden columns, zero unqueryable JSON blobs, and zero breaking schema migrations.

---

## 2. Master Feature Inventory & Clean Architecture Matrix

The table below contrasts the old (broken) implementation with the new (clean) architectural solution for every missing feature:

| # | Missing Hospital Functionality | Old Anti-pattern in PR #65 (Rejected) | Clean Architecture Solution (Target) | Core Invariant Preserved |
|---|---|---|---|---|
| **1** | **Patient Registration & Check-In Wizard UI** | Old screen reverted to basic 3-step form. Check-in and cashier routing removed. | Restore the rich 1800-line multi-step wizard: Cash vs Credit toggle, Live `PlanSummaryPanel`, Department/Doctor filtered assignment, and Dual Action buttons (`Register Only` vs `Register & Pay/Check-In`). | Preserves single stores for Identity (`patients.identifiers`), Coverage (`patient_coverage`), and Kin (`patient_related_persons`). |
| **2** | **Frontdesk Consult Fee Preview (B11)** | Read fallback fees from `billing_rules` JSON and doctor profile fees (`57a20223`). | **[STATUS: RESOLVED VIA CANONICAL RATE CARD]** Direct compliance with Dr. Rishi Line 263: *"The estimate reads the same price function as the receipt."* Uses existing `resolveCatalogItemPrice` for `REG-FEE` & `CONSULT-NEW`. Zero JSON, zero profile fees. | Invariant 1 (Prices live strictly in `item_prices`). |
| **3** | **14-Day Free Follow-up & Grace Window** | Added 14 days and `is_followup_free` boolean to `departments` table (`1379caf5`). | Single hospital-wide column: `organizations.followup_grace_days integer DEFAULT 14`. Free follow-up is rate ₹0 on `CONSULT-FOLLOWUP` in `item_prices`. Check-in auto-switches based on days passed. | Invariant 1 (No price booleans; rate card holds ₹0). |
| **4** | **Worklist Payment Gating & Emergency Bypass (B6 & B11)** | Added duplicate `payment_status` to orders/visits (`6ac47cf3`), desyncing when receipts voided; blocked emergency orders. | **[STATUS: RESOLVED VIA VERBATIM DR. RISHI SPEC (Line 201 & 265)]** Dynamic runtime query: `isRunnable = (isEmergency || !isSelfPay || isReceiptPaid || isWaiver)`. Emergency bypasses cashier instantly. Zero columns on order tables. | Invariant 2 (Payment state belongs strictly to `receipts`). |
| **5** | **Structured Cashier Waiver Reasons** | Stored loose strings in `billing_rules` JSON bag; impossible to aggregate in accounting reports. | Single typed column on the receipt line: `receipt_items.waiver_reason_code text`. Allowed enum codes (`indigent`, `staff_benefit`, `director_approval`). | Invariant 2 (Financial audit trail lives on receipt lines). |
| **6** | **Monolithic Payer Master & Dual-Write UI (B8 & B7)** | Monolithic `PayerMasterWorkspace` (~2,000 lines) dual-writing hospital rates (`item_prices`) and payer benefits (`plan_benefits`), plus India tax columns and `contract_rules` JSON. | **[STATUS: DROPPED / BILKUL NAHI KARNA HAI]** Strict Invariant 3 ban & Dr. Rishi Line 229 mandate: *"Do not port these screens. Catalog Browser and the existing accepted-plan list stay."* Zero UI to port, zero DB migrations. | Invariant 3 (Hospital catalog & Payer catalog isolation preserved). Zero architectural risk. |
| **7** | **Payer Service Codes & Credit Pricing (B9)** | Wrote SHA codes (`PMF-12-001`) into `plan_benefits.service_code`, breaking unique indexes; patched with hacky `payer_service_code`. | **[STATUS: REUSE EXISTING CLEAN BASELINE — ZERO WORK NEEDED]** Reuse canonical pricing chain (`resolvePriceListIdForPatient` in `orders.service.ts`). Contracts link to `price_lists`, items stay in `item_prices`. Zero new columns or migrations. | Invariant 1 & 3 preserved. 100% compliant with Dr. Rishi audit Line 241. |
| **8** | **Pre-Auth Denied $\rightarrow$ Self-Pay Cash Switch (B10)** | Scanned up to 10 recent receipts across past encounters using fuzzy text match (`LOWER(description)`). | **[STATUS: DEFERRED — NOT PORTED NOW; WHEN NEEDED, BUILD PER DR. RISHI SPEC]** Dr. Rishi Line 253: *"Do not port this function with PR #65. If L3 needs the action later, write it against current encounter receipt only."* Future implementation strictly scoped by `encounter_id` & `service_catalog_id`. | Zero cross-encounter data drift. 100% compliant with Dr. Rishi audit. |
| **9** | **Doctor Specialty & Consultation Tier Pricing (B2)** | Put fees directly on staff `profiles` (`opd_consultation_fee`). Broke price history, left `serviceCatalogId` null. | **[STATUS: ON HOLD — PENDING ARCHITECTURAL DISCUSSION]** Standard OPD consultation uses `CONSULT-NEW` from rate card. Doctor remains performer (`attending_provider_id`). Multi-tier / custom doctor fees held for future alignment. | Invariant 1 (Doctor is a performer, not a price tag). Zero schema changes. |
| **10** | **Auth / Login & Public Landing Day/Night Theme** | Day mode lost during branch reset; login and landing page locked in dark theme without toggle (PR #92 / commit `399d127b`). | Restore full day/night theme support (`ThemeToggle`, `AuthThemeBar`, `AuthCard`, `landingTheme.ts`, `landingTileLight.ts`, and `TripleLayerClinicalAI` variants). | Zero DB/backend impact; 100% UI presentation layer. |

---

## 3. Technical Implementation Blueprints

---

### Feature 1: Patient Registration Wizard & Live Fee Estimation

#### Problem Statement:
Frontdesk staff registering patients need to:
1. Select payment method: Self-Pay (Cash) vs Insurance (Credit).
2. For Insurance: pick contracted insurer and plan, enter Member ID, and view live covered benefits (`PlanSummaryPanel`).
3. View live, canonical upfront fee previews (Registration Fee + OPD Consultation Fee) before submitting.
4. In PR #65, fees were read from the unstructured `organizations.billing_rules` JSON blob and doctor profile records (`profiles.opd_consultation_fee`), which broke price list invariants.

#### Clean Architecture Solution:
* **Frontend Component:** Restore the rich multi-step wizard in `src/pages/patients/PatientRegister.tsx`.
* **Zero `billing_rules` JSON:** Replace all `platformConfig?.billing_rules?.default_*_fee` calls. Instead:
  1. Call backend price resolver `GET /api/rcm/catalog-price?serviceCode=REG-FEE` and `GET /api/rcm/catalog-price?serviceCode=CONSULT-NEW`.
  2. Fall back to standard regional constants (KES 200 registration, KES 500 consultation) if unpriced in catalog.
* **Single Store Adherence:**
  * Identity: Saved to `patients.identifiers` JSON doc store (A3 compliant).
  * Insurance: Saved to `patient_coverage` table (A2 compliant).
  * Related Persons: Saved to `patient_related_persons` table (A4 compliant).
* **Live Plan Summary:** `PlanSummaryPanel` inspects `patient_coverage` and active contracted plan benefits without polluting patient tables.

---

### Feature 2: Frontdesk Patient Check-In & Dual-Intent Registration Routing

#### Problem Statement:
In real hospital reception operations, frontdesk staff don't just register a patient record—they immediately check them in for today's visit, assign a department and doctor, and collect upfront cashier fees. In PR #65, this was implemented, but the baseline reset reverted `PatientRegister.tsx` to a simple "Register Only" form, removing the check-in flow entirely. Furthermore, the old PR #65 check-in implementation suffered from critical anti-patterns:
1. Hardcoded price overrides in check-in payload: `followup_fee: isFollowupVisit ? 0 : baseConsultFee` (violated Section B6).
2. Direct writes to duplicate column `visits.payment_status = 'pending'` (violated Invariant 2).
3. Read consultation fee from doctor profile instead of rate cards (violated Invariant 1).

#### Clean Architecture Solution:
* **Dual Action Buttons on Registration:**
  Restore the two distinct submission paths in `PatientRegister.tsx`:
  * **"Register Only" (Secondary Button):** Creates the patient identity and demographic record, invalidates queries, and redirects to `/patients/:id`.
  * **"Register & Pay / Check-In" (Primary Button):** Simultaneously registers the patient and triggers the canonical check-in workflow.
* **Visit Details Capture:**
  * Outpatient Department: Dropdown populated via `listPlatformDepartments()`.
  * Attending Doctor: Dropdown populated via `listPractitionersByDepartment(deptCode)`. Doctor is treated strictly as the encounter performer (`attending_provider_id`), NOT a pricing tag.
  * Chief Complaint / Reason: Text field mapped to `reason`.
* **Canonical Check-In API Execution:**
  Directly invokes the canonical frontdesk endpoint `POST /api/frontdesk/patients/:id/check-in` (`checkInPatient`):
  ```typescript
  const checkInRes = await checkInPatient(patientResult.id, {
    visit_type: visitTypeVal,            // 'opd' | 'emergency'
    department: deptVal,                 // Department code
    attending_provider_id: docVal,       // Performer ID
    reason: reasonVal,                   // Chief complaint
    override: true,                      // Validates registration guard
    client_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC',
  });
  ```
* **Strict Invariant Adherence:**
  * **Zero Price Overrides:** No `followup_fee` or custom price is passed in the payload. Backend rate cards (`item_prices`) resolve prices canonically.
  * **Zero Duplicate Payment Status:** `visits.status` transitions cleanly to `CHECKED_IN`. No `visits.payment_status` column is created or touched. Payment state exists solely on `receipts`.
  * **Lifecycle & Event Bus:** Triggers `emitVisitCreated`, `emitVisitCheckedIn`, `linkCareContinuityAtCheckIn`, and `runCoverageRefreshAtCheckIn`.
* **Smart Post-Check-In Auto-Routing:**
  1. **Self-Pay (Cash) with Estimated Balance > 0:**
     Immediately directs receptionist to collect cash payment:
     `navigate(`/billing/visits/${visitId}?collect=true&amount=${totalEstimatedDue}`)`.
  2. **Active Insurance / Corporate (Cashless):**
     Immediately redirects to the Outpatient Nurse Triage Queue:
     `navigate('/visits')` with toast notification *"Patient registered with active insurance & checked in to OPD Queue!"*.
  3. **Emergency Registration:**
     Immediately redirects to the Emergency Triage Queue:
     `navigate('/encounters')` with toast *"Emergency patient dispatched to ER Triage queue."*.
* **Standalone Check-In Dialog (`PatientCheckInDialog.tsx`):**
  Applies the exact same clean API contracts and cashier routing to patients checked in from the frontdesk search dialog or patient detail page.

---

### Feature 3: 14-Day Free Follow-up & Grace Window

#### Problem Statement:
Hospitals grant free follow-up consultations within a defined grace window (typically 14 days) following an initial visit. In PR #65, this was implemented by adding `is_followup_free` booleans and grace days directly to the `departments` table, breaking the catalog pricing model.

#### Clean Architecture Solution:
* **Database Schema Enhancement:**
  Grace window is an organization-level hospital policy, not a department setting. Add a single column to `organizations`:
  ```sql
  ALTER TABLE public.organizations 
  ADD COLUMN followup_grace_days integer NOT NULL DEFAULT 14;
  ```
* **Rate Card Setup:**
  `item_prices` contains an active row for `CONSULT-FOLLOWUP` with `unit_price = 0.00`.
* **Check-In Auto-Resolution Logic:**
  During patient check-in (both on Registration wizard and Check-In page):
  ```typescript
  const lastVisit = await getLastEncounterForPatient(patientId);
  const graceDays = organization.followup_grace_days ?? 14;
  const isWithinGrace = lastVisit && differenceInDays(now, lastVisit.date) <= graceDays;

  const targetServiceCode = isWithinGrace ? 'CONSULT-FOLLOWUP' : 'CONSULT-NEW';
  // resolveCatalogItemPrice returns ₹0 for CONSULT-FOLLOWUP, standard fee for CONSULT-NEW
  ```
* **UI Integration:**
  Configure `followup_grace_days` in `/platform/hospitals/:id` under `HospitalFormFields.tsx` in the "Billing and region" section.

---

### Feature 4: Lab & Radiology Worklist Payment Gating & Emergency Bypass (Section B6 & B11)

#### Status: 100% COMPLIANT WITH DR. RISHI SEN VERBATIM DIRECTIVES (Lines 201 & 265)
> **Dr. Rishi Sen Mandate (Section B6, Line 201):**
> *"The lab queue treats the order as runnable when the visit is emergency, or coverage is not self-pay, or the receipt line is paid, or the receipt line is waiver."*
>
> **Dr. Rishi Sen Mandate (Section B11, Line 265):**
> *"Fix. Do not port these commits. If order-time billing is copied later, it calls the price-list resolver only. Emergency orders are not held for the cashier."*

#### Problem Statement:
Hospital cashiers must collect payment from self-pay patients before laboratory technicians draw blood or radiology performs scans. In PR #65, this was implemented by adding `payment_status` columns to `diagnostic_orders` and `visits`, causing persistent desynchronization when receipts were refunded or cancelled.

#### Clean Architecture Solution:
* **Zero Schema Modifications:** Do NOT add `payment_status` to `diagnostic_orders` or `visits`.
* **Dynamic Worklist Gate (`isRunnable`):**
  The lab and radiology worklist queries evaluate execution eligibility dynamically:
  ```typescript
  export function isOrderRunnable(order: DiagnosticOrderWithContext): boolean {
    // 1. Emergency encounters bypass payment gates immediately
    if (order.encounter.visit_type === 'emergency' || order.encounter.is_emergency) {
      return true;
    }
    // 2. Active insurance coverage bypasses cashier (billed to claim)
    if (order.patient.has_active_insurance) {
      return true;
    }
    // 3. Receipt line for this order item is paid
    if (order.receipt_line && order.receipt_line.status === 'rendered') {
      return true;
    }
    // 4. Receipt line has an approved waiver
    if (order.receipt_line && order.receipt_line.payer_type === 'waiver') {
      return true;
    }
    // Self-pay without payment: locked
    return false;
  }
  ```
* **UI Display in Lab/Radiology Worklists:**
  * `isRunnable: true` $\rightarrow$ Action button **"Collect Sample"** / **"Perform Scan"** enabled.
  * `isRunnable: false` $\rightarrow$ Action button disabled with a badge: **"Pending Cashier Payment"** and link to Cashier receipt.
* **Desync Elimination:** If a cashier voids a receipt, `receipt_line.status` changes to `cancelled`, and `isRunnable` instantly evaluates to `false` without any backfill or background sync jobs.

---

### Feature 5: Structured Waiver Reasons on Receipts

#### Problem Statement:
Hospital administrators require an audit trail of why a patient's bill was waived (e.g. staff dependent, indigent patient, clinical study, management discretion).

#### Clean Architecture Solution:
* **Database Schema Enhancement:**
  Add a typed column to `receipt_items`:
  ```sql
  ALTER TABLE public.receipt_items 
  ADD COLUMN waiver_reason_code text;

  COMMENT ON COLUMN public.receipt_items.waiver_reason_code 
  IS 'Standardized reason code when payer_type = waiver (e.g. indigent, staff_benefit, director_waiver).';
  ```
* **Allowed Enum Codes:**
  `indigent_patient`, `staff_dependent`, `clinical_trial`, `executive_waiver`, `statutory_free`.
* **Cashier Dialog:**
  When cashier selects "Apply Waiver" on `CollectPaymentDialog.tsx`, a required dropdown allows selecting the `waiver_reason_code`.
* **Financial Reporting:**
  Finance team can query directly:
  ```sql
  SELECT waiver_reason_code, COUNT(*), SUM(waived_amount) 
  FROM receipt_items 
  WHERE payer_type = 'waiver' 
  GROUP BY waiver_reason_code;
  ```

---

### Feature 6: Monolithic Payer Master & Contract JSON (Section B8 & B7)

#### Architectural Status: BILKUL NAHI KARNA HAI (PERMANENTLY DROPPED)
> **Decision & Directives:**
> 1. **Invariant 3 Violation:** Hospital catalog (`items_master`, `item_prices`) aur Payer catalog (`insurers`, `insurer_plans`, `plan_benefits`) do alag-alag decoupled domains hain. Ek hi screen se dono par cross-write / dual-write karna strict anti-pattern hai.
> 2. **Dr. Rishi Sen Mandate (Section B8, Line 229):**
>    *"Fix. Do not port these screens. Catalog Browser and the existing accepted-plan list stay."*
> 3. **Dr. Rishi Sen Mandate (Section B7, Line 217):**
>    *"Fix. Do not port contract_rules, company_details, the four India or SAP columns, or billing_currency. Port the typed contract-term columns only when a screen on L3 needs them. Do not build insurer_identifiers until a payer id must be stored."*

#### Why This Is Completely Discarded (Anti-Patterns on develop-l2):
* **Monolithic UI (`PayerMasterWorkspace` ~2,000 lines):** Ek aisi monolithic screen bana di gayi thi jo single form submit se hospital catalog prices aur payer benefit rows ko ek saath write karti thi, jisse database boundaries blur ho gayi thin.
* **Database Pollution:** 25 flags ko `contract_rules` JSON blob me dump kiya gaya tha aur hardcoded Indian tax columns (`pan_no`, `gstin`, `cin_no`) `insurers` table me dale gaye the, jo multi-country global south design ke khilaaf the.

#### Clean Architecture Implementation (Active & Enforced on l3-Issues-fix-v2):
* **Zero UI Porting:** Monolithic `PayerMasterWorkspace`, `shaStatutoryPresets.ts`, aur cross-writing tabs ko kabhi port nahi kiya jayega.
* **Separation of Concerns Retained:**
  1. **Hospital Catalog & Rates:** Only managed via **Catalog Browser** (`src/pages/billing/CatalogBrowser.tsx`) $\rightarrow$ `items_master`, `item_prices`.
  2. **Payer Plans & Benefit Tiers:** Only managed via **Payer Catalog** (`src/pages/payer-catalog/`) $\rightarrow$ `insurers`, `insurer_plans`, `plan_benefits`.
  3. **Organization Contracts:** Only managed via **Accepted Plans** (`src/pages/payer/AcceptedPlansPage.tsx`) $\rightarrow$ `org_payer_contracts`.
* **Zero Database Migrations:** No `contract_rules` JSON, no India tax columns on `insurers`, no redundant currency columns.

#### Architectural Alignment Question for Dr. Rishi Sen (B7):
> [!IMPORTANT]
> **Question for Dr. Rishi Sen:**  
> Since Payer Modeling, Plan Lifecycles, and Policy Semantics are already being designed separately at your end as decoupled modules (ref: `docs/Encounter Claims and Billing/PAYER-MODELLING-INTEGRATION-2026-03-27.md` and `PAYER-PLAN-BUILDER-LIFECYCLES-2026-06-23.md`), and we are strictly keeping hospital prices in `CatalogBrowser`:  
> **"As we are separating this out into decoupled modules, do we still need these contract terms (`payment_type`, `credit_limit_days`, `bill_submission_days`, `member_id_format`) on L3 right now, or should they be completely deferred until the separate payer modeling architecture is finalized?"**  
>  
> *Engineering Recommendation for L3:* Defer completely. Do not introduce any new columns to `org_payer_contracts` or create `insurer_identifiers` until explicitly required by an L3 operational workflow.

---

### Feature 7: Payer Service Codes & Credit Price Resolution (Section B9)

#### Architectural Status: REUSE EXISTING CLEAN BASELINE — ZERO NEW WORK NEEDED
> **Dr. Rishi Sen Mandate (Section B9, Line 241):**
> *"Fix. Do not port `payer_service_code` or migration `045` as part of bringing the tariff screen across. On L3, do not start writing SHA codes into `service_code`. A required payer code column is a later change, after benefits are audited. It is not step 1."*

#### Why No New Work / Migrations Are Needed (Reuse Existing Architecture):
1. **Existing Clean Credit Price Chain Already Active:**
   - Cash vs Credit rate resolution already natively exists in the backend via `resolvePriceListIdForPatient()` ([orders.service.ts:628](file:///Users/rahulranjan/Desktop/Projects/AI-orchestrator/projects/his-global-south/backend/src/modules/clinical/orders/orders.service.ts#L628)):
     - **Cash Flow:** Uses `STANDARD` rate list in `item_prices` via `resolveCatalogItemPrice()`.
     - **Credit Flow:** Checks patient coverage (`patient_coverage`) $
ightarrow$ fetches contract rate list (`org_payer_contracts.price_list_id`) $
ightarrow$ resolves payer-specific rates from `item_prices`.
2. **Canonical Hospital Codes Stay Clean:**
   - Hospital catalog codes (`LAB-CBC`, `CONSULT-NEW`, `XRAY-CHEST`) remain untouched in `items_master`.
   - Clinical order entry and pre-auth checks continue matching canonical hospital codes reliably without crashing unique constraints.
3. **No Hacky Columns or Migration 045:**
   - We do **NOT** port `payer_service_code` or migration `045` onto `l3-Issues-fix-v2`.
   - Payer coverage limits and copays stay in `plan_benefits` without mutating catalog codes.
4. **Summary:**
   - 100% reuse of the existing clean resolution flow. Zero new database tables, zero schema migrations, zero risk.

---

### Feature 8: Pre-Auth Denial to Self-Pay Switch (Section B10)

#### Architectural Status: DEFERRED (NOT PORTED WITH PR #65) — WHEN NEEDED, WILL BUILD EXACTLY AS SPECIFIED BY DR. RISHI SEN
> **Dr. Rishi Sen Mandate (Section B10, Lines 251–253):**
> *"Fix. Do not port this function with pull request #65. If L3 needs the action later, write it against the current encounter receipt only."*
>
> *"Should have been done. Change `payer_type` on the lines of this encounter's receipt, matched by `service_catalog_id` or `plan_benefit_id`."*

#### Current Status for L3 Restoration:
- **Not Needed Right Now:** In baseline architecture, a denied authorization is recorded on `pre_authorizations`. Receipt lines can move between `insurance` and `patient` as needed. No converter is ported with this cut.
- **Blueprint for Future Implementation (When Needed):**
  When an operational workflow on L3 requires a one-click "Switch to Self-Pay" action for denied/unapproved pre-auths, it will be implemented strictly according to Dr. Rishi's clean specification:
  ```typescript
  export async function convertPreAuthToSelfPay(
    organizationId: string,
    encounterId: string,
    serviceCatalogId: string,
    actorId: string,
  ): Promise<{ updatedCount: number }> {
    // Strictly update receipt lines of THIS encounter only, matched by exact foreign key
    const result = await db.update(receipt_items)
      .set({
        payer_type: 'patient',
        claimed_amount: 0,
        patient_amount: sql`quantity * unit_price - discount_amount`,
        notes: sql`COALESCE(notes, '') || ' [Transferred to Self-Pay upon PA denial]'`,
        updated_at: sql`now()`,
      })
      .where(and(
        eq(receipt_items.encounter_id, encounterId),
        eq(receipt_items.service_catalog_id, serviceCatalogId),
        inArray(receipt_items.payer_type, ['insurance', 'pending_auth'])
      ));

    return { updatedCount: result.rowCount ?? 0 };
  }
  ```
- **Integrity Guarantee:** Zero scanning of past 10 receipts. Zero fuzzy string-matching on description text. 100% encounter-isolated.

---

### Feature 9: Doctor Specialty & Consultation Tier Pricing (B2) — [STATUS: ON HOLD]

> [!NOTE]
> **ARCHITECTURAL DECISION & HOLD DIRECTIVE (2026-10-11):**  
> **DO NOT IMPLEMENT CODE CHANGES FOR B2 AT THIS TIME.**  
> Per team review, doctor-level or specialty-level fee divergence requires formal alignment with Dr. Rishi Sen and product leadership. To protect core invariants and eliminate any risk of breakage, **B2 is strictly ON HOLD**.  
> **Current Baseline Behavior:** All outpatient consultations resolve standard `CONSULT-NEW` directly from canonical `item_prices`. The doctor is passed strictly as the appointment performer (`attending_provider_id`), with **ZERO fee columns on `profiles`** and **ZERO database schema modifications**.

#### Problem Statement & Background:
In PR #65, doctor fees were added directly to `profiles` (`opd_consultation_fee`), which broke accounting (left `serviceCatalogId = null` on receipts), destroyed price change history (`effective_from` dates were missing), and bypassed insurance rate cards.

#### Architecture Discussion Notes (Future Implementation Options):
When the team is ready to discuss doctor-specific or specialty-tiered fees without touching `profiles` or breaking invariants, the following two non-breaking patterns are documented for consideration:

* **Option A: Seniority / Specialty Consultation Tiers (Catalog FK Pattern)**
  * Create standard service tiers in `service_catalog`: e.g. `CONSULT-GP`, `CONSULT-SPEC-JR`, `CONSULT-SPEC-SR`.
  * Store rates date-effective in `item_prices` on the organization's price lists.
  * Staff `profiles` optionally holds a foreign key reference `consultation_service_id` (a FK to `service_catalog(id)`, NOT a raw currency float).
  * Check-in queries `resolveCatalogItemPrice` using that service code.

* **Option B: Practitioner-Dedicated Catalog Items**
  * Create doctor-dedicated catalog items in `service_catalog`: e.g. `CONSULT-DR-TREHAN`.
  * Enrolled into `items_master` and priced in `item_prices`.
  * Completely isolates individual doctor fees while preserving valid `service_catalog_id` on receipts and full date-effective rate history.

* **Action for Current Phase:**
  Keep B2 on hold. Do not write or port any code for doctor-specific fees until explicit design sign-off is completed.

---

### Feature 10: Auth / Login Sign-in Screen & Public Landing Page Day/Night Theme

#### Problem Statement:
In PR #92 / commit `399d127b` (`fix(ui): day/night theme on public landing and auth sign-in`), a comprehensive light mode ("day mode") design system was introduced for:
1. Public Landing page (`/`): Theme toggle, light hero accents, light feature cards, light stats band, and day-mode navigation while preserving dark marketing chrome.
2. Sign-In / Login screen (`/auth`): Theme toggle bar, light card styling (`AuthCard`), readable inputs, and crisp clinical branding.
3. Triple Layer Clinical AI brand asset: Light and dark mode support with compact and full variants.

During the baseline reset to `f7711f43`, these UI theme enhancements were omitted because branch `l3-Issues-fix-v2` diverged prior to commit `399d127b`. Consequently, the login screen and landing page defaulted back to an inflexible dark theme with no theme toggle.

#### Clean Architecture Solution:
* **Zero Database & Backend Changes:** Theme switching is 100% frontend presentation layer. It touches 0 SQL tables, 0 migrations, and 0 backend endpoints.
* **Components to Restore from Commit `399d127b`:**
  * `src/pages/auth/components/AuthThemeBar.tsx`: Theme toggle bar on auth page.
  * `src/pages/auth/components/AuthCard.tsx`: Light/Dark adaptive card wrapper.
  * `src/pages/auth/components/AuthHeader.tsx`: Adaptive theme header.
  * `src/pages/auth/index.tsx`: Wire `AuthThemeBar` and theme state.
  * `src/pages/landing/landingTheme.ts`: Curated color tokens and CSS variable mappings for public landing.
  * `src/pages/landing/landingTileLight.ts`: Styling utilities for day-mode feature tiles and metrics.
  * `src/pages/landing/components/*`: Hero, Nav, FeatureGrid, StatsBand, and Footer day/night mode classes.
  * `src/components/brand/TripleLayerClinicalAI.tsx`: Theme-aware SVG brand mark.
* **Dr. Rishi Audit Compliance:** 100% compliant. Theme variables do not impact any clinical state machines or billing invariants.

---

## 4. Phased Rollout Roadmap

To implement these solutions safely without overwhelming the team or destabilizing the codebase, the following 4-phase rollout is established:

```mermaid
graph TD
    P1[Phase 1: Zero-Migration Frontdesk & Lab Gates] --> P2[Phase 2: Organization Grace Window & Receipts]
    P2 --> P3[Phase 3: Typed Payer Contracts & Single-Encounter PA Switch]
    P3 --> P4[Phase 4: External Claim Translation Mapping]
```

### Phase 1: Pure Frontend Restoration, Theme & Rate Card Lookups (Immediate)
* **Scope:**
  1. Restore the rich registration wizard UI (`PatientRegister.tsx`) with Cash vs Credit selection, Department & Doctor routing, and `PlanSummaryPanel`.
  2. Restore frontdesk check-in dual-action workflow and smart routing (Cashier vs OPD Triage).
  3. Restore canonical fee estimation preview calling `resolveCatalogItemPrice`.
  4. Restore Auth / Login screen and Public Landing Day/Night theme system (commit `399d127b`).
  5. Implement dynamic `isRunnable` payment gate on lab and radiology worklists.
* **DB Changes:** 0 (Zero migrations).
* **Risk:** Minimal.

### Phase 2: Organization Grace Window & Cashier Waivers
* **Scope:**
  1. Add `organizations.followup_grace_days` column (default 14).
  2. Add `HospitalFormFields.tsx` input in "Billing and region".
  3. Implement check-in auto-switch to `CONSULT-FOLLOWUP` (₹0) when `daysPassed <= followup_grace_days`.
  4. Add `receipt_items.waiver_reason_code` column and dropdown in `CollectPaymentDialog.tsx`.
* **DB Changes:** 2 single-column additions.
* **Risk:** Low.

### Phase 3: Single-Encounter PA Switch & Contract Alignment
* **Scope:**
  1. Implement clean `convertPreAuthToSelfPay` scoped strictly to current encounter receipt line.
  2. B7 and B8 contract/tax enhancements remain on hold pending Dr. Rishi alignment.
* **DB Changes:** 0 (Zero migrations).
* **Risk:** Minimal.

### Phase 4: External Claim Translation (Future Phase)
* **Scope:**
  1. Create `payer_claim_code_mapping` table.
  2. Wire claim export serializers to translate `LAB-CBC` $\rightarrow$ `PMF-12-001`.
* **DB Changes:** 1 mapping table.
* **Risk:** Low.

---

## 5. Verification & Testing Protocols

In accordance with Section C of `UNFUCK-L2-BILLING-PRICE-PATH-2026-10-10.md` and repository cursor rules, every phase must satisfy:

1. **Automated CI Validation:**
   * Frontend: `npx tsc -b` (0 TypeScript errors) + `npm run lint`.
   * Backend: `npm run build` in `backend/` + backend unit/integration tests.
2. **The 5 Critical Hospital Workflow Verifications:**
   * **Emergency Arrival:** Emergency registration successfully creates encounter and dispatches to ER Triage queue.
   * **Admission Request:** IPD inpatient bed advised and allocated strictly on `visit_admissions`.
   * **Consultation:** Outpatient consultation opens, clinical notes save, diagnoses attach.
   * **Lab Order:** Doctor places lab order, order surfaces on lab worklist with correct `isRunnable` lock badge based on cashier receipt status.
   * **Cash Receipt:** Cashier collects payment, marks receipt line rendered, and unlocks the lab worklist item in real time.

---

## 6. Document Conclusion

This blueprint provides a comprehensive, robust, and non-breaking strategy to recover all valuable product capabilities developed in PR #65 while upholding 100% architectural integrity. By separating clinical lifecycles from billing state machines, centralizing rates in canonical price lists, and isolating hospital item identities from external claim systems, the HIS Global South platform achieves both rich product functionality and enterprise architectural stability.
