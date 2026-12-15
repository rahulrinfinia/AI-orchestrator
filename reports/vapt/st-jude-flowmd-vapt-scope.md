# FlowMD HMIS — VAPT scope

**Application URL:** `https://flowmd-hmis.apeiro-digital.com`

## Out-of-scope modules

- **IPD** (inpatient admission)
- **Bed management**
- **Analytics**
- **Activity / audit UI**

---

## Role permission matrix (short)

| Area | hospital_admin | receptionist | doctor | nurse | biller | pharmacist | lab_tech |
|------|:--------------:|:------------:|:------:|:-----:|:------:|:----------:|:--------:|
| Patients / check-in / queue | ✓ | ✓ | view | view | view | view | view |
| Encounters / consult / sign | ✓ | — | ✓ | assist | — | — | — |
| Prescriptions | ✓ | — | ✓ | — | — | ✓ | — |
| Lab / rad orders & process | ✓ | — | order | — | — | — | ✓ |
| Visit bill + record payment | ✓ | ✓ | — | — | ✓ | — | — |
| Claims (visit billing) | ✓ | — | — | — | ✓ | — | — |
| Org setup, users, roles, catalog, prices, payer config | ✓ only | — | — | — | — | — | — |

**Rule:** Admin-only areas must return access denied for other roles. No cross-hospital data access.

---

## Workflow 0 — Authentication

1. Valid login → session cookie.
2. Logout / expired session → access denied.
3. Bad credentials → no data leak.

---

## OPD self-pay (cash / prepaid — money first)

**New patient**

1. Register → self-pay.
2. **Register & pay** → check-in + visit bill.
3. Record payment on visit bill.
4. Prepaid organisation: unpaid visit → **402** until paid.

**Returning patient**

1. Patients → search/select → check-in + bill.
2. Record payment (same as above).

**Clinical (new + returning)**

5. OPD nurse → intake (when cleared).
6. Queue: no doctor assigned → **department queue**; otherwise assigned doctor queue.
7. Doctor → consult → sign → lab/radiology orders + prescriptions.
8. Lab: worklist when **runnable** (after payment for self-pay) → collect/process.
9. Radiology → **radiologist** approves report.
10. Pharmacist → prescriptions.

---

## OPD insurance

**New patient**

1. Register with insurer + plan + member number.
2. Check-in → visit bill per coverage.

**Returning patient**

1. Search/select patient → check-in.

**Clinical (new + returning)**

3. OPD nurse → intake.
4. Queue (department or assigned doctor).
5. Doctor → sign → orders + prescriptions.
6. Lab/radiology when **runnable** (not cash-first like self-pay prepaid).
7. Radiologist approval; pharmacist; biller for visit billing/claims if needed.

---

## Emergency

1. Emergency register → auto ER check-in → triage/ER queue.
2. ED nurse/doctor → encounter, orders, lab/radiology, prescriptions.
3. **No 402 cash payment block** — billing later.
4. Normal OPD must not obtain emergency exemption via tampered parameters.

---

## Hospital admin only

1. **Org setup** — profile, regional settings, visit settings.
2. **Users & roles** — personnel, clinical staff, role assignment.
3. **Catalog browser** — service/medication/lab/radiology enrolment and org pricing.
4. **Price lists** (e.g. STANDARD).
5. **Payer configuration** — accepted plans, payer catalog, contracted organisations (as enabled).

Receptionist, doctor, nurse, biller, lab, and pharmacist must not access these modules.

---

## VAPT focus (summary)

| # | Area |
|---|------|
| 1 | Authentication (workflow 0) |
| 2 | OPD self-pay — new and returning; pay-first; lab **402** |
| 3 | OPD insurance — new and returning |
| 4 | Prescriptions — doctor creates; pharmacist updates; others denied |
| 5 | Lab/radiology — runnable rules and role checks on orders |
| 6 | Emergency — payment exempt vs normal OPD |
| 7 | Hospital admin-only modules |
| 8 | RBAC and organisation isolation; no privilege escalation |

**Test accounts:** Provided separately. Use synthetic patients only per agreement.
