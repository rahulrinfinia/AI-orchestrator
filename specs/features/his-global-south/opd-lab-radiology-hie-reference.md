# Reference: OPD lab vs radiology vs standard HIE billing (Kenya SHA)

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` (implementation in `projects/his-global-south/`) |
| **Type** | Domain reference — planning / integration (not an implement slice) |
| **Authority** | DHA HIE eClaims docs ([Integration Scenarios](https://hie-docs.dha.go.ke/docs/scenarios/overview), [Add line](https://hie-docs.dha.go.ke/docs/claims/process/billing/addNewLine), [Intervention Coverage](https://hie-docs.dha.go.ke/docs/claims/process/eligibility/interventionsCoverage), [Benefit Matrix](https://hie-docs.dha.go.ke/docs/claims/guides/benefit-matrix), [PMF Tariffs](https://hie-docs.dha.go.ke/docs/claims/guides/pmf-tariffs)) |
| **Gazette cross-check** | `Revised POMSF Benefits Tariffs Matrix 19.03.2026.xlsx` (local Downloads) — **POMSF workbook only**; UHC matrix is separate per DHA |
| **Related** | [HIE emergency protocol billing plan](./hie-emergency-protocol-billing-plan.md) (ECCIF / `SHA-01` — **different rail**) |
| **Status** | Draft (research summary, Dec 2026) |

---

## 1. Purpose

Single hub doc for **routine OPD** lab and imaging under **standard HIE** (`POST /claims/visit` + `POST /claims/lines` + `POST /claims/submit`). Answers:

- Does SHA publish per-test lab codes like radiology `SHA-09-*`?
- Where do amounts come from if not in Excel?
- What is the **documented** API sequence (no emergency protocols)?

**Not covered here:** ECCIF emergency (`POST /claims/emergency`, `GET/POST …/emergency/protocols`) — see emergency plan.

---

## 2. Three billing rails (do not mix)

| Rail | Visit create | Bill item | Lab granularity |
|------|--------------|-----------|-----------------|
| **Routine OPD** | `POST /api/v1/claims/visit` (`service_type: OUTPATIENT`) | `POST /api/v1/claims/lines` | **`SHA-12-002` / `PMF-12-002`** bucket (one intervention per line) |
| **OPD / elective imaging** | Same OPD visit **or** separate visit per combination rules | `POST /api/v1/claims/lines` | **`SHA-09-xxx`** per study (gazette + terminology) |
| **ECCIF emergency** | `POST /claims/emergency` | `POST /claims/emergency/protocols` | Per **`protocolCode`** from `GET …/emergency/protocols` |
| **NCD lab list** | Separate package **`SHA-18`** | `POST /claims/lines` with **`SHA-18-xxx`** | Per-test codes in FHIR ValueSet; **standalone visit** rules |

DHA: emergency scenarios 7–8 are **not** chosen from the OP FFS/capitation tree ([Scenarios overview](https://hie-docs.dha.go.ke/docs/scenarios/overview)).

---

## 3. Gazette (POMSF Excel 19.03.2026) — verified facts

Workbook has **29 sheets**; **no dedicated “Laboratory” sheet**.

| Topic | Finding |
|-------|---------|
| **Routine OPD lab** | **One row** on `Outpatient Services`: **`PMF-12-002`** — “Laboratory investigations” |
| **POMSF Tariff column** | **Empty** on `PMF-12-002`; mechanism = **Fixed Fee for Service / FFS** |
| **Fund split on row** | POMSF = 1, SHIF = 0 (this row is POMSF-oriented in that matrix) |
| **Claim documents (row)** | Claim form, **itemised invoice**, case summary, **lab/radiology report** |
| **Medical Imaging** | ~**158** intervention rows with **`SHA-09-*`** codes |
| **A&E / A&E Protocol** | Emergency package only — **not** routine OPD lab |
| **`SHA-18` NCD labs** | **Not present** as a sheet in this POMSF file; package **`SHA-18`** documented in HIE [Benefit Matrix](https://hie-docs.dha.go.ke/docs/claims/guides/benefit-matrix) (UHC matrix workbook) |

UHC naming in terminology: **`SHA-12-002`** = Laboratory investigations; POMSF: **`PMF-12-002`** ([FHIR interventions ValueSet](https://fhir.dha.go.ke/ig/eclaims/ValueSet-eclaims-social-health-authority-interventions-vs.html)).

---

## 4. Lab vs radiology (product mental model)

| | **Routine OPD lab** | **Radiology (elective)** |
|--|---------------------|---------------------------|
| **Statutory code on claim** | **`SHA-12-002`** or **`PMF-12-002`** (same bucket for CBC, panels, etc.) | **`SHA-09-xxx`** per procedure |
| **Excel detail** | Single FFS bucket | `Medical Imaging` sheet + tariffs |
| **HIE “pick list”** | **No** lab-test GET API on OP rail; use **intervention coverage** | Same; list is **interventions**, not hospital SKUs |
| **Optional line fields** | `service_name`, `service_identifier` (hospital LIS code) | Same pattern |
| **Package rules** | Outpatient package **`SHA-12`** | **`SHA-09`** often **standalone** — cannot combine with OP package in same visit ([Combination rules](https://hie-docs.dha.go.ke/docs/claims/guides/sha-combination-rules)) |

Hospital clinical flow unchanged: doctor orders **`LAB-*`**; claim maps to **`intervention_code`** + invoice amount + attachments.

---

## 5. Standard HIE — OPD flow (official sequence)

There is **no** dedicated “Scenario: OPD Laboratory” in DHA docs. Lab uses the **same** outpatient path as other billable interventions (e.g. [Scenario 6 — UHC OP Capitation](https://hie-docs.dha.go.ke/docs/scenarios/scenario-6-uhc-op-capitation), [Scenario 5 — SHIF OP FFS + preauth](https://hie-docs.dha.go.ke/docs/scenarios/scenario-5-shif-op-ffs-normal-preauth)).

### Phase A — Prerequisites (every visit)

| Step | Endpoint | Notes |
|------|----------|--------|
| 1 | `POST /api/v1/tenants/token` | |
| 2 | `GET /api/v1/patients` | `patient_id` = CR ID |
| 3 | `GET /api/v1/patients/eligibility` | |
| 4 | `GET /api/v1/patients/sub-benefits` | |
| 5 | `GET /api/v1/patients/benefits/interventions` | Filter **`code`** = `SHA-12-002` / `PMF-12-002`; read flags live |

**From Step 5 — branch on response** ([Intervention Coverage](https://hie-docs.dha.go.ke/docs/claims/process/eligibility/interventionsCoverage)):

- `paymentMechanism` → capitation vs FFS vs per diem (wrong mechanism = wrong scenario)
- `needsPreauth`, `needsManualPreauthApproval`, `accessPoint`, `fund`
- Tariff: `level2Tariff`…`level6Tariff` / `overallTariff` / `kephLevelTarriff` (API spelling)
- **Do not cache tariffs** — “read at point of billing”

**POMSF:** `POST /benefits/pmf-tariffs/resolve`, `GET /patients/pomsf-balances` ([PMF Tariffs](https://hie-docs.dha.go.ke/docs/claims/guides/pmf-tariffs)).

### Phase B — Start visit (OUTPATIENT)

| Step | Endpoint | Key fields |
|------|----------|------------|
| Contacts + OTP **or** biometrics | `GET /patients/contacts`, `POST /claims/otp` **or** `POST /claims/authorize` | |
| Create virtual claim | `POST /api/v1/claims/visit` | `service_type: OUTPATIENT`, `patient_id`, `otp` or `auth_guid`, `intervention_code(s)` |

Example in docs uses consult `SHA-12-001` at visit create ([Start visit](https://hie-docs.dha.go.ke/eclaims/start-visit-consent)). Docs do not mandate which code opens the visit; downstream billing uses **`consent_token`**.

**Output:** `consent_token` for all eClaims steps.

### Phase C — Preauth (if flags require)

Scenarios 4 / 5 when `needsPreauth: true` — `POST /preauths`, poll until approved **before** billing.

Whether **`SHA-12-002`** requires preauth is **per live intervention response**, not assumed here.

### Phase D — Add lab (billing)

**`POST /api/v1/claims/lines`** ([Add new line](https://hie-docs.dha.go.ke/docs/claims/process/billing/addNewLine))

| Field | Required | Lab use |
|-------|----------|---------|
| `consent_token` | Yes | From visit |
| `intervention_code` | Yes | **`SHA-12-002`** or **`PMF-12-002`** |
| `unit_price` | Yes | Invoice / charged amount |
| `quantity` | Yes | |
| `diagnoses` | No | ICD-11 when needed |
| `service_name` | No | e.g. “Complete Blood Count” |
| `service_identifier` | No | Hospital / LIS code |
| `attachments` | No | Lab report when required |

**Validations (docs):** open visit; amount ≤ resolved tariff; POMSF ≤ balance + ex gratia.

Schema example line uses imaging `SHA-09-021` — **same request shape** for lab with `SHA-12-002` ([Schemas](https://hie-docs.dha.go.ke/eclaims/~schemas)).

Multiple lines on one `consent_token` are supported (e.g. consult line + lab line). **`SHA-09`** imaging on the **same** visit as **`SHA-12`** outpatient package is restricted by **combination rules** — often **separate visit** for imaging.

### Phase E — Preview and submit (OPD dispatch)

| Step | Endpoint |
|------|----------|
| Preview | `POST /api/v1/claims/preview` |
| Discharge consent | `POST /api/v1/claims/otp/discharge` **or** biometrics authorize |
| Submit | `POST /api/v1/claims/submit` — `invoice_number`, `discharge_reason`, `otp` or `discharge_auth_guid` |

([Outpatient dispatch](https://hie-docs.dha.go.ke/docs/claims/process/claimDispatch/outPatientClaimDispatch), [Claim dispatch API](https://hie-docs.dha.go.ke/eclaims/claim-dispatch)).

Doctor must be on claim before submit. **Emergency submit without discharge OTP does not apply** to this OPD path.

### Flow diagram

```text
token → patients → eligibility → sub-benefits → interventions (SHA-12-002 flags + tariff)
  → OTP | biometrics → POST /claims/visit (OUTPATIENT) → consent_token
  → [preauth if needsPreauth]
  → POST /claims/lines (intervention_code=SHA-12-002, unit_price, qty, attachments)
  → POST /claims/preview
  → discharge OTP | bio → POST /claims/submit
```

---

## 6. What HIE does **not** provide (OPD lab)

| Expectation | Official status |
|-------------|-----------------|
| Per-test statutory codes for routine CBC/LFT on OP rail | **No** — bucket **`SHA-12-002`** only (unless **`SHA-18`** programme) |
| `GET /claims/…/protocols` for OPD lab | **No** — emergency-only |
| Published tariff table in integration guides | **No** — runtime intervention coverage + PMF resolve ([Benefit rules](https://hie-docs.dha.go.ke/docs/claims/guides/benefit-rules)) |
| Dedicated “OPD Lab” scenario page | **No** — use OP scenarios + intervention flags |

---

## 7. Implications for `his-global-south`

| Area | Guidance |
|------|----------|
| **Seed / `plan_benefits`** | Do not invent per-test `SHA-12-002-xx` rows; bucket + optional hospital map |
| **Orders / LIS** | Keep hospital codes; map to claim via `service_identifier` + bucket line |
| **Estimates** | Resolve tariff live; FFS may follow **itemised invoice** total on one line |
| **Imaging claims** | Map to **`SHA-09-*`**; respect standalone visit rules |
| **Emergency ED** | Do **not** use `SHA-12-002` lines — use emergency plan |
| **NCD / SHA-18** | Separate eligibility + visit; do not treat as routine OPD bucket |

---

## 8. UAT checklist (OPD lab)

| # | Check |
|---|--------|
| 1 | `GET …/benefits/interventions` returns `SHA-12-002` at test facility |
| 2 | Record `paymentMechanism`, `needsPreauth`, `requiredClaimDocuments` / attachment types from response |
| 3 | Resolve tariff (and PMF balance if applicable) before `POST /claims/lines` |
| 4 | Line with `intervention_code` = `SHA-12-002`, price ≤ tariff, lab report attached if required |
| 5 | `POST /claims/preview` clean |
| 6 | `POST /claims/submit` with discharge OTP/bio succeeds |
| 7 | Confirm imaging on same visit vs new visit per combination rules if both services billed |

---

## 9. Sources

| Source | URL |
|--------|-----|
| Integration scenarios overview | https://hie-docs.dha.go.ke/docs/scenarios/overview |
| Scenario 6 (OP capitation — lines + submit pattern) | https://hie-docs.dha.go.ke/docs/scenarios/scenario-6-uhc-op-capitation |
| Scenario 5 (OP FFS + preauth + lines) | https://hie-docs.dha.go.ke/docs/scenarios/scenario-5-shif-op-ffs-normal-preauth |
| Add new line | https://hie-docs.dha.go.ke/docs/claims/process/billing/addNewLine |
| Intervention coverage | https://hie-docs.dha.go.ke/docs/claims/process/eligibility/interventionsCoverage |
| Benefit matrix | https://hie-docs.dha.go.ke/docs/claims/guides/benefit-matrix |
| PMF tariffs | https://hie-docs.dha.go.ke/docs/claims/guides/pmf-tariffs |
| SHA combination rules | https://hie-docs.dha.go.ke/docs/claims/guides/sha-combination-rules |
| Start visit / create claim | https://hie-docs.dha.go.ke/eclaims/start-visit-consent |
| Outpatient claim dispatch | https://hie-docs.dha.go.ke/docs/claims/process/claimDispatch/outPatientClaimDispatch |
| FHIR intervention codes (SHA-12-002, PMF-12-002, SHA-18-*) | https://fhir.dha.go.ke/ig/eclaims/ValueSet-eclaims-social-health-authority-interventions-vs.html |

---

## 10. Changelog

| Date | Change |
|------|--------|
| 2026-12-04 | Initial reference from DHA docs + POMSF Excel 19.03.2026 cross-check |