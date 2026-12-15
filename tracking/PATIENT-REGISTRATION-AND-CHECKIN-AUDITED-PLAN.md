# Final Audited Plan: Patient Registration & Check-In Wizard Restoration
## Milestone 2: Complete Frontdesk Cash/Credit, Department/Doctor Routing, and Dual-Intent Check-In

**Author:** Rahul Ranjan (Lead Engineer / Author of PR #65 & PR #92)  
**Target Branch:** `l3-Issues-fix-v2`  
**Reference Document:** `docs/Encounter Claims and Billing/UNFUCK-L2-BILLING-PRICE-PATH-2026-10-10.md`  
**Status:** AUDITED, REFINED & APPROVED FOR IMPLEMENTATION  
**Date:** October 12, 2026  

---

## 1. Executive Summary & Objective

In real-world hospital operations, frontdesk registration and check-in are a unified, continuous workflow. Receptionists do not merely create a static demographic record—they select whether the patient is **Cash** or **Credit**, assign them to an **Outpatient Department & Doctor**, record their **Visit Type & Chief Complaint**, and immediately route them to either the **Cashier Desk** (for cash collection) or the **Nurse Triage Queue** (for insured patients).

During the baseline branch reset to commit `f7711f43`, `PatientRegister.tsx` was reduced from **1,804 lines** to **869 lines**, losing these capabilities.

### Core Mission:
Restore 100% of the frontdesk registration and check-in user experience from `develop-l2`, while **incorporating all 4 audit fixes** to eliminate the PR #65 anti-patterns, guarantee **zero database schema migrations**, and maintain strict compliance with Dr. Rishi Sen's clean architecture invariants.

---

## 2. The 4 Audit Fixes Integrated into this Plan

| # | Audit Finding / Issue Found | Risk in Old `develop-l2` Code | Audit-Approved Clean Solution in this Plan |
|---|---|---|---|
| **1** | **Backend `checkInPatient` dropped doctor & department.** | Frontend sent doctor & department, but `patients.service.ts:1210` omitted them from the SQL insert into `visits`. | Map `attending_provider_id` and `department` into the `visits` insert in `patients.service.ts`. **0 DB migrations** (`visits.pgschema.ts:41-42` already has these columns). |
| **2** | **Banned estimate endpoint (404 runtime crash risk).** | `develop-l2` called `/api/platform/insurer-plans/:planId/consultation-estimate`, which Dr. Rishi banned in Section B11 because it calculated from doctor profile fees. | Replace hook with canonical catalog rate card query (`REG-FEE` + `CONSULT-NEW` / follow-up ₹0) via `catalogService`. Zero calls to banned endpoints. |
| **3** | **Partial failure trap on check-in.** | If `registerPatient` succeeded but `checkInPatient` failed, unhandled error caused staff to re-submit, creating accidental duplicates. | Wrap check-in in isolated `try/catch`. If check-in fails, toast a clear notification and safely route to the newly created patient profile (`/patients/:id`). |
| **4** | **Client-side fee injection (Invariant 1 violation).** | `develop-l2` injected custom `followup_fee: 0` into the check-in API body. | Remove all fee parameters from check-in body. Frontend only sends clinical parameters (`visitType`, `department`, `attendingProviderId`, `reason`). |

---

## 3. End-to-End User Journey & UI Functionality

The frontdesk wizard consists of **3 intuitive steps**:

```
[ Step 1: Demographics ] ──> [ Step 2: Contact & Kin ] ──> [ Step 3: Coverage, Routing & Check-In ]
                                                                       │
                                              ┌────────────────────────┴────────────────────────┐
                                              ▼                                                 ▼
                                     [ Register Only ]                               [ Register & Check-In ]
                                              │                                                 │
                                              ▼                                     ┌───────────┴───────────┐
                                     (/patients/:id)                                ▼                       ▼
                                                                                 (Cash)                  (Credit)
                                                                                    │                       │
                                                                                    ▼                       ▼
                                                                           (/billing/visits/:id)        (/visits)
```

---

### Step 1: Patient Demographics & Duplicate Detection
* **Fields:** First Name, Middle Name, Last Name, Date of Birth (with age auto-calculation), Gender, Primary Identification Type (National ID, Passport, Alien ID, Birth Certificate), Identification Number.
* **Duplicate Patient Detection (`DuplicatePatientModal.tsx`):**
  - When the receptionist enters a National ID, Phone, or Name, `checkDuplicatePatient` runs.
  - If a potential match is found, `DuplicatePatientModal` pops up cleanly, allowing the receptionist to:
    1. Inspect the existing patient record.
    2. Click **"Use Existing Patient"** (routes to existing patient profile).
    3. Click **"Continue Registration"** (dismisses modal and proceeds if it is a genuinely different person).

---

### Step 2: Contact, Address & Next-of-Kin (Section A4 Preserved)
* **Fields:** Phone Number, Secondary Phone, Email, Administrative County & Sub-County (via `AdminDivisionPicker`).
* **Next-of-Kin / Related Persons:**
  - **Preserves Hemang's Clean Section A4 Store:** Strictly populates `nameGiven`, `relationshipCode` (e.g. `mother`, `spouse`, `guardian`), and `phone` into `patient_related_persons`.
  - Zero writes to deprecated string columns (`emergencyContactName`).

---

### Step 3: Coverage, Routing & Live Check-In (The Core Restoration)

#### 3A. Interactive Billing Method Cards (Cash vs Credit)
Two prominent cards at the top of Step 3:
1. **Cash / Self-Pay Card (`Wallet` icon):**
   - Click sets `billingMethod = 'cash'`.
   - Automatically selects the organization's Self-Pay option in the form state.
   - Displays accepted hospital payment channels: *"Cashier Desk Cash, M-Pesa (Mobile Money), Debit/Credit Card"*.
2. **Credit / Insurance Card (`CreditCard` icon):**
   - Click sets `billingMethod = 'credit'`.
   - Reveals contracted payer fields:
     * **Payer / Insurer Company:** Dropdown populated from `useInsurers()`.
     * **Contracted Plan / Scheme:** Dropdown populated from `listInsurerPlans()`.
     * **Member / Policy Number:** Required input (e.g. `SHA-12345678` or `JUB-998877`).
     * **Outpatient Annual Limit:** Optional input for private insurance.
   - Embeds `PlanSummaryPanel` for live preview of benefits, copays, and exclusions.

#### 3B. Department & Attending Doctor Assignment Card
* **Department Selection:**
  - Dropdown populated via `listPlatformDepartments()`.
  - Selecting a department automatically filters the available doctors.
* **Attending Doctor / Physician Selection:**
  - Dropdown populated via `listClinicalStaff()` filtered by the selected department (`filteredDoctors`).
  - Defaults to: *"First Available Doctor on Duty"* (`_none`), or allows selecting a specific doctor (e.g. `Dr. Jane Doe`).
  - Doctor is treated strictly as an attending performer (`attending_provider_id`).

#### 3C. Visit Type & Chief Complaint
* **Visit Type Dropdown:**
  - `opd`: General Outpatient Consultation (Default).
  - `emergency`: Emergency / Urgent Care (auto-dispatches to ER Triage).
  - `followup`: Follow-up Review Visit (rate card ₹0).
  - `referral`: Specialist Referral.
* **Chief Complaint Input:** Text input for patient's presenting symptom or reason for visit (`reason`).

#### 3D. Check-In Tariff Estimate Preview Panel
A live, transparent breakdown card for the receptionist and patient:
* **Registration Card Fee:** `REG-FEE` standard rate (or ₹0 if covered by insurance / national scheme).
* **Consultation Fee:** `CONSULT-NEW` standard rate from canonical rate card (or ₹0 for follow-up within grace window).
* **Estimated Patient Due at Check-In vs Payer Claim.**
* **100% Invariant 1 Compliant:** Zero reads from `selectedDoctor.opdConsultationFee`. Zero calls to banned endpoints.

#### 3E. Dual Action Submit Buttons
At the bottom of Step 3:
1. **Button 1: "Register Only"**
   - Sets intent to `'register_only'`.
   - Calls `registerPatient(payload)` (with clinical routing fields stripped).
   - Shows success toast: *"Patient registered successfully!"*
   - Routes directly to `/patients/:id` (zero visit created).
2. **Button 2: "Register & Pay / Check-In"**
   - Sets intent to `'register_and_pay'`.
   - Calls `registerPatient(payload)`.
   - Immediately dispatches `checkInPatient(patientId, { visitType, department, attendingProviderId, reason })`.
   - **Smart Post-Check-In Routing:**
     * **Emergency Visit:** Routes to `/encounters` (ER Triage Queue).
     * **Cash Patient (Due > 0):** Routes to Cashier Desk `/billing/visits/:visitId?collect=true&amount=...` to collect payment upfront.
     * **Credit / Insured Patient:** Routes to Visits / Nurse Triage queue `/visits`.
   - **Graceful Error Handling:** If `checkInPatient` encounters an error, displays error toast but safely redirects to `/patients/:id`.

---

## 4. Technical File Modification Plan

### File 1: `src/pages/patients/components/DuplicatePatientModal.tsx` (NEW / RESTORED)
* Recover from `develop-l2`.
* Clean modal dialog rendering duplicate patient match results (`DEDUP_MATCH_TYPE.PHONE`, `NATIONAL_ID`, `FULL_NAME`) with navigation to existing profile or dismissal.

### File 2: `src/pages/patients/patientRegister.schema.ts` (MODIFIED)
* Add 4 optional routing fields:
  ```typescript
  department: z.string().optional(),
  attendingProviderId: z.string().optional(),
  visitType: z.string().optional(),
  chiefComplaint: z.string().optional(),
  ```
* Preserve all Hemang Section A4 clean kin fields (`nameGiven`, `relationshipCode`, `relationshipDisplay`, `phone`).

### File 3: `backend/src/modules/frontdesk/patients/patients.service.ts` (MODIFIED — 2 LINES)
* In `checkInPatient()` at line 1210, map the native `visits` columns:
  ```typescript
  attending_provider_id: (body as Record<string, unknown>).attending_provider_id as string ?? (body as Record<string, unknown>).attendingProviderId as string ?? null,
  department: (body as Record<string, unknown>).department as string ?? null,
  ```
* **0 Database Migrations** (columns already exist in Postgres schema).

### File 4: `src/pages/patients/PatientRegister.tsx` (MODIFIED)
* Restore Step 3 UI (Billing Cards, Department/Doctor selects, Visit Type, Chief Complaint).
* Wire dual-intent submit buttons (`register_only` vs `register_and_pay`).
* Implement clean estimate preview using canonical rate card items.
* Implement graceful degradation try/catch routing.

---

## 5. Verification & Testing Matrix

1. **Static Analysis:**
   - `npm run lint` $ightarrow$ 0 errors.
   - `npx tsc -b` $ightarrow$ 0 errors.
   - `npm run build` in `backend/` $ightarrow$ 0 errors.
2. **Existing Test Preservation:**
   - Run `npm test src/pages/patients/__tests__/` to verify existing tests pass.
3. **End-to-End Scenario Testing:**
   - **Scenario A (Cash Check-In):** Register patient with Cash $ightarrow$ check-in dispatches $ightarrow$ routes to Cashier Desk with `?collect=true`.
   - **Scenario B (Credit Check-In):** Register patient with Jubilee/SHA insurance $ightarrow$ check-in dispatches $ightarrow$ routes to Nurse Triage queue `/visits`.
   - **Scenario C (Register Only):** Click "Register Only" $ightarrow$ patient created $ightarrow$ routes to `/patients/:id` with zero visit created.
   - **Scenario D (Duplicate Detection):** Enter existing phone/ID $ightarrow$ `DuplicatePatientModal` opens cleanly.
   - **Scenario E (Graceful Fallback):** Simulate check-in failure $ightarrow$ patient preserved, warning toasted, redirected to `/patients/:id`.

---

## 6. Execution Status: Ready for Implementation
Execution will proceed strictly according to this blueprint.
