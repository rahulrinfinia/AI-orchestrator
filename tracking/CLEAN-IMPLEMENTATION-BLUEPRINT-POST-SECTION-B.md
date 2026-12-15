# Clean Architecture Implementation Blueprint (Post-Section B)

**Document Reference:** `docs/Encounter Claims and Billing/UNFUCK-L2-BILLING-PRICE-PATH-2026-10-10.md`  
**Target Branch:** `l3-Issues-fix-v2` / L3 Mainline  
**Clean Baseline Anchor:** Commit `f7711f43` (10 September 2026)  
**Author:** Rahul Ranjan  
**Purpose:** Implementation blueprint to restore real hospital functionalities without breaking canonical pricing invariants, state machines, or domain boundaries.

---

## 1. Architectural Invariants (The 3 Golden Rules)

Har feature ko implement karte waqt yeh 3 rules 100% preserve hone chahiye:

1. **Rule 1: Single Source of Truth for Prices (`item_prices` via `price_lists`)**
   * Prices hamesha `item_prices` table se date-effective uthenge.
   * Doctor `profiles`, `departments`, ya `org_payer_contracts` par price/fee ka koi column ya number nahi aayega.
2. **Rule 2: Payment State Machine belongs strictly to `receipts` / `receipt_items`**
   * Clinical orders (`diagnostic_orders`) aur encounters (`visits`) ka apna lifecycle hai.
   * Unpar duplicate `payment_status` columns nahi aayenge. Payment gate ek dynamic access policy (`isRunnable`) hoga, column nahi.
3. **Rule 3: Strict Separation of Hospital and Payer Domains**
   * Hospital catalog (`items_master`, `service_catalog`, `lab_test_catalog`) hospital ki internal identity hai.
   * Insurance policy (`plan_benefits`) payer ki coverage list hai.
   * External claim codes (jaise Kenya SHA `PMF-12-001`) ko `service_code` par overwrite nahi karenge. Mapping separate lookup table se hogi.

---

## 2. Feature-by-Feature Clean Implementation Blueprints

---

### Feature 1: Doctor Specialty & Consultation Tier Pricing (B2 & B3 Clean Solution)

* **Problem Solved:** Senior Doctor / Specialist ki OPD fee alag hoti hai (e.g. ₹1000) aur General Physician ki fee alag hoti hai (e.g. ₹500).
* **Antipattern Avoided:** `profiles.opd_consultation_fee` ya `item_prices.care_setting`.
* **Clean Blueprint:**
  1. **Catalog Tiers:** `service_catalog` mein standard tiered acts define honge:
     * `CONSULT-GP` (General Physician Consultation)
     * `CONSULT-SPECIALIST` (Specialist Consultation)
     * `CONSULT-SUPER-SPEC` (Super-Specialist Consultation)
     * `CONSULT-EMERGENCY` (Emergency Consultation)
  2. **Rate Card Enrolment:** Har tier ka rate hospital ke rate card (`item_prices`) mein standard list par set hoga.
  3. **Doctor Assignment:** Doctor appointment/visit ka **Performer (`practitioner_id`)** rahega, price tag nahi.
  4. **Check-in Resolution:** Frontdesk jab doctor select karega, toh doctor ke assigned specialty tier ke hisaab se catalog service code select hoga aur `resolveCatalogItemPrice` clean price return karega.

---

### Feature 2: Free Follow-up & 14-Day Grace Window (B4 Clean Solution)

* **Problem Solved:** First consultation ke baad patient agar 14 din ke andar dubara aata hai toh follow-up free hona chahiye; 14 din ke baad normal consultation fee lagni chahiye.
* **Antipattern Avoided:** `departments.followup_grace_days` ya `departments.is_followup_free` booleans.
* **Clean Blueprint:**
  1. **Single Schema Column:** Hospital-wide rule hone ke naate sirf `organizations` table par single column aayega:
     ```sql
     ALTER TABLE organizations ADD COLUMN followup_grace_days integer DEFAULT 14;
     ```
  2. **UI Location:** Hospital Settings (`/platform/hospitals/:id` $\rightarrow$ `HospitalFormFields.tsx`) ke *"Billing and region"* card mein input field.
  3. **Rate Card Setup:** `item_prices` mein `CONSULT-FOLLOWUP` service ka unit price ₹0 set hoga.
  4. **Check-in Auto Switch:**
     ```typescript
     const daysSinceLastVisit = differenceInDays(today, lastVisitDate);
     if (daysSinceLastVisit <= org.followup_grace_days) {
       resolvedServiceCode = 'CONSULT-FOLLOWUP'; // ₹0 price line
     } else {
       resolvedServiceCode = 'CONSULT-NEW';      // Standard fee
     }
     ```

---

### Feature 3: Insurance Negotiated Rate Cards (B5 Clean Solution)

* **Problem Solved:** Jubilee Insurance ya SHIF ke saath negotiated agreed tariffs hote hain (e.g. Cash CBC = ₹500, Jubilee CBC = ₹450).
* **Antipattern Avoided:** `org_payer_contracts.discount_percent` blanket discount ya `use_standard_cash_tariff` bypass.
* **Clean Blueprint:**
  1. **Rate Card in Catalog Browser:** Insurer Plan accept karte waqt plan-specific `price_lists` banti hai.
  2. **Tariff Entry:** Catalog Browser mein user us plan ki price list select karke negotiated rates (`₹450`) save karta hai.
  3. **Billing Auto-Resolution:** Check-in aur billing ke waqt:
     ```typescript
     const priceListId = await resolvePriceListIdForPatient(patientId);
     const rate = await resolveCatalogItemPrice(orgId, serviceCode, priceListId);
     ```
  4. **Parity:** Claim XML mein wahi exact rate jaata hai jo insurer ke agreement mein hai. Blanket percent ka jhanjhat khatam.

---

### Feature 4: Lab & Radiology Payment Gating (B6 Clean Solution)

* **Problem Solved:** Cash/self-pay patients bina counter par payment jama kiye lab test ya X-ray na karwa sakein.
* **Antipattern Avoided:** Duplicate `diagnostic_orders.payment_status` ya `visits.payment_status` columns; `organizations.billing_rules` JSON bag.
* **Clean Blueprint:**
  1. **Zero DB Migration Needed:** Kisi table par duplicate column nahi banana.
  2. **Dynamic Worklist Gate (`isRunnable`):** Lab worklist aur radiology worklist query mein dynamic check lagta hai:
     ```typescript
     const isRunnable = 
       visit.visit_type === 'emergency' ||               // Emergency patient bypass
       patient.coverage_type === 'insurance' ||           // Insurance patient bypass
       linkedReceiptItem.status === 'rendered' ||         // Cashier collected payment
       linkedReceiptItem.payer_type === 'waiver';         // Cashier applied waiver
     ```
  3. **UI Display:** Order list mein status badge dikhega:
     * `isRunnable === true` $\rightarrow$ **Active / Collect Sample**
     * `isRunnable === false` $\rightarrow$ **Locked (Pending Payment)**
  4. **Desync Prevention:** Cashier agar receipt refund ya void karta hai, toh dynamic evaluation turant order ko lock kar deta hai (zero data drift).

---

### Feature 5: Structured Waiver Reasons (B6 & Section C Step 8)

* **Problem Solved:** Cashier jab kisi patient ka bill waive karta hai, toh management ko audit report chahiye hoti hai ki kis reason se waive hua.
* **Antipattern Avoided:** `organizations.billing_rules` JSON mein strings dump karna.
* **Clean Blueprint:**
  1. **Schema Column:**
     ```sql
     ALTER TABLE receipt_items ADD COLUMN waiver_reason_code text;
     ```
  2. **Allowed Codes:** Standard enums (`staff_dependent`, `clinical_research`, `indigent_patient`, `director_approval`).
  3. **Reporting:** Finance team seedha query run kar sakti hai: `SELECT waiver_reason_code, SUM(waived_amount) FROM receipt_items GROUP BY waiver_reason_code`.

---

### Feature 6: Payer Contract Terms & Multi-Country Tax IDs (B7 Clean Solution)

* **Problem Solved:** Insurance contract ke payment terms (e.g. 30 days credit limit, submission deadline) aur statutory IDs save karna.
* **Antipattern Avoided:** `contract_rules` JSON dabba aur `insurers.pan_no` / `gstin` India hardcoded columns.
* **Clean Blueprint:**
  1. **Typed Contract Columns on `org_payer_contracts`:**
     ```sql
     ALTER TABLE org_payer_contracts 
       ADD COLUMN payment_type text DEFAULT 'credit',
       ADD COLUMN credit_limit_days integer DEFAULT 30,
       ADD COLUMN bill_submission_days integer DEFAULT 15,
       ADD COLUMN member_id_format text;
     ```
  2. **Generic Tax Identifier Table:**
     ```sql
     CREATE TABLE insurer_identifiers (
       id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
       insurer_id uuid NOT NULL REFERENCES insurers(id) ON DELETE CASCADE,
       code_system text NOT NULL, -- 'IN-PAN', 'IN-GSTIN', 'KE-PIN', 'AE-TRN'
       code_value text NOT NULL,
       UNIQUE(insurer_id, code_system)
     );
     ```
  3. **Multi-Country Support:** Kenya, UAE, India har region bina schema badle support hoga.

---

### Feature 7: External Payer Claim Codes / SHA Codes (B9 Clean Solution)

* **Problem Solved:** Hospital ka doctor `LAB-CBC` order kare, lekin Kenya SHA ko electronic claim bhejte waqt claim procedure code `PMF-12-001` send ho.
* **Antipattern Avoided:** `plan_benefits.service_code` par overwrite karna aur hacked `payer_service_code` column banana.
* **Clean Blueprint:**
  1. **Internal Master Clean:** Hospital `items_master` aur catalog par clean hospital codes (`LAB-CBC`) rahenge.
  2. **External Claim Mapping Table:**
     ```sql
     CREATE TABLE payer_claim_code_mapping (
       id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
       plan_id uuid NOT NULL REFERENCES insurer_plans(id) ON DELETE CASCADE,
       service_catalog_id uuid REFERENCES service_catalog(id),
       lab_test_catalog_id uuid REFERENCES lab_test_catalog(id),
       payer_claim_code text NOT NULL, -- e.g. 'PMF-12-001'
       display_name text,
       active boolean NOT NULL DEFAULT true
     );
     ```
  3. **Claim Dispatch Logic:** Jab claim EDI/JSON create hota hai, translation lookup `payer_claim_code` uthakar claim line mein inject karta hai. Hospital catalog undisturbed rehta hai.

---

### Feature 8: Single-Encounter Pre-Auth Denial to Cash Conversion (B10 Clean Solution)

* **Problem Solved:** Jab insurer pre-auth deny kar deta hai ya patient waiting period se bachne ke liye voluntary self-pay chunta hai, toh bill ko insurance se cash convert karna.
* **Antipattern Avoided:** Description text match se pichli 10 receipts scan karke overwrite karna.
* **Clean Blueprint:**
  1. **Strictly Scope to Current Encounter:**
     ```typescript
     export async function convertPreAuthToSelfPay(
       organizationId: string,
       encounterId: string,
       serviceCatalogId: string,
       actorId: string,
     ) {
       // Only update receipt lines of THIS encounter matching the exact catalog foreign key
       await db.update(receipt_items)
         .set({
           payer_type: 'patient',
           claimed_amount: 0,
           patient_amount: sql`quantity * unit_price - discount_amount`,
           updated_at: sql`now()`,
         })
         .where(and(
           eq(receipt_items.encounter_id, encounterId),
           eq(receipt_items.service_catalog_id, serviceCatalogId),
           eq(receipt_items.payer_type, 'insurance')
         ));
     }
     ```
  2. **Audit Integrity:** Puraane encounters safe rehte hain, zero cross-encounter drift.

---

### Feature 9: Frontdesk Consultation Cost Estimate (B11 Clean Solution)

* **Problem Solved:** Check-in counter par patient ko exact preview dikhana ki consult ka kitna charge lagega (patient share kitna, insurance share kitna).
* **Antipattern Avoided:** Doctor profile fees ya contract discount booleans se alag se math calculate karna.
* **Clean Blueprint:**
  1. **Single Resolver Call:** Frontdesk estimate preview wahi core engine call karega jo receipt billing call karti hai:
     ```typescript
     const priceInfo = await resolveCatalogItemPrice(orgId, serviceCode, targetPriceListId);
     const estimate = {
       unitPrice: priceInfo.unitPrice,
       patientDue: isInsurance ? calculateCopay(priceInfo.unitPrice, planBenefit) : priceInfo.unitPrice,
       claimAmount: isInsurance ? calculateClaim(priceInfo.unitPrice, planBenefit) : 0,
     };
     ```
  2. **Receipt Parity:** Estimate screen aur Cashier Receipt ka total penny-to-penny match karega.

---

## 3. Phased Execution Roadmap

Agar hum in features ko implement karna shuru karein, toh yeh phased order recommended hai:

| Phase | Features | Complexity | DB Changes |
| :--- | :--- | :--- | :--- |
| **Phase 1 (Quick Wins)** | 1. Dynamic Lab Payment Gate<br>2. Canonical Consult Estimate Preview | Low | **Zero DB migrations** (Pure query & resolver logic) |
| **Phase 2 (Check-in Policy)** | 3. Follow-up Grace Days (`organizations.followup_grace_days`)<br>4. Free follow-up service configuration (₹0 rate in `item_prices`) | Low | Single column on `organizations` |
| **Phase 3 (Contracts & RCM)** | 5. Typed contract terms on `org_payer_contracts`<br>6. Structured `waiver_reason_code` on `receipt_items`<br>7. Clean Single-Encounter Pre-Auth to Self-Pay converter | Medium | Typed columns on existing tables |
| **Phase 4 (External Payers)** | 8. External claim code mapping table (`payer_claim_code_mapping`) | Medium | Single mapping lookup table |

---

## 4. Alignment Verification

Yeh blueprint:
1. `UNFUCK-L2-BILLING-PRICE-PATH-2026-10-10.md` ke Section A, Section B, Section C (Step 9) aur Section D ko **100% satisfy** karta hai.
2. System ke core state machines (Clinical orders, Lab queues, Inpatient admissions, Receipt statuses) ko disturb nahi karta.
3. Code quality aur maintainability standard CI suite (`npx tsc -b`, `npm run lint`) ke sath aligned hai.
