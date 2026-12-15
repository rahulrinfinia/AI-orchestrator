# PRD: Department- and payer-aware consultation estimates (registration + check-in)

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` (flowMD) |
| **Feature key** | `dept-payer-consult-estimates` |
| **Version** | 1.0 draft |
| **Date** | 2026-09-22 |
| **Status** | Draft — **Gate G1 pending** |
| **Related** | [dynamic-department-service-mapping](../dynamic-department-service-mapping/) · [payer-master](../payer-master/prd.md) · [frontdesk-credit-billing-flow](../frontdesk-credit-billing-flow/plan.md) · [technical-design.md](./technical-design.md) |
| **Motivation** | Production bug: New Registration + SHA + ENT department shows **ENT Consultation** label but **PMF-12-001 @ KES 1,200** instead of mapped **ENT-Consult / SHA-ENT-CONSULT @ contract tariff**. Check-in UI shows cash STANDARD strikethrough for insured patients. Hardcoded fallbacks bypass Facility Master + Payer Master. |

---

## 1. Summary

One **dynamic consultation pricing engine** drives:

- **New Registration** fee preview (insured + cash)
- **Patient Check-in** fee preview (insured + cash)
- **Check-in receipt** consultation line (must match preview when inputs are the same)

Inputs: **visit type** (OPD/new, follow-up, emergency), **department** (Facility Master service map), **patient or selected plan** (contract price list + plan benefits), optional **attending doctor** (cash override rules only where product allows).

**No hardcoded insurer amounts or claim codes in frontend.** Defaults when mapping is missing come from **catalog + plan configuration**, not magic numbers in React.

Lab and radiology stay on existing **order.created** resolution; this PRD covers **consultation (+ registration REG-FEE parity where already shown)** only.

---

## 2. Background & problem

### 2.1 Current behaviour (broken UX)

| Screen | User action | What they expect | What happens today |
|--------|-------------|------------------|-------------------|
| New Registration | SHA plan + **ENT Department** | ENT-Consult, payer code from Payer Master, SHA list tariff (e.g. 5,999) | Label **ENT Consultation**; SHA block **PMF-12-001 @ 1,200** |
| New Registration | Change **visit type** (OPD → follow-up → emergency) | Consult line updates to mapped follow-up / ER service + tariff | Category changes API call but **department ignored** |
| Check-in | SHA patient + ENT dept | Same as eventual receipt | UI shows **STANDARD cash** strikethrough; **KES 0** desk; no payer code |
| Check-in | Follow-up in grace | Free / follow-up service | UI often **0**; receipt may differ if backend path differs |
| Any insured | Dept mapped in Facility Master | Dept service wins over generic PMF | Backend may still fall back to **PMF-12-001** if dept price resolve fails or on registration API |

### 2.2 Root causes (codebase)

1. `getPlanConsultationEstimate(planId, category)` calls `resolveConsultationFee` **without `departmentId`**.
2. Registration UI uses **local dept name** + **separate SHA estimate**; hardcoded `fallbackShaClaimCode` / `fallbackShaConsultTariff` (PMF, 1200, etc.).
3. Check-in UI computes `consultFee` from **STANDARD-only** department list prices; insured block uses fixed **private co-pay 500**; SHA/national get **0** without contract tariff display.
4. Insured fallback inside `resolveConsultationFee` tries **PMF-12-001 before** dept-mapped service when dept step fails.
5. **Three pipelines:** preview UI, estimate API, receipt handler — not guaranteed identical.

### 2.3 Related shipped work (dependencies)

- **Facility Master:** department → `default_consultation_service_id`, follow-up, triage, grace flags ([dynamic-department-service-mapping](../dynamic-department-service-mapping/)).
- **Payer Master:** contract price list, `plan_benefits.service_code` + `payer_service_code`, item_prices on SHA (and other) lists.
- **RCM:** `visit.checked_in` posts consultation via `resolveConsultationFee` + `addReceiptItem` + adjudication.

---

## 3. Goals & success metrics

| Goal | Metric | Target |
|------|--------|--------|
| Registration insured preview matches receipt | Same org code + unit price for same inputs (plan, dept, visit type) at check-in | 100% in QA matrix |
| Department drives service code | ENT dept → `ENT-Consult` (when mapped), not PMF, on preview + receipt | 100% mapped depts |
| Visit type drives service | Follow-up → follow-up service; ER → emergency consult (+ triage rules unchanged) | 100% QA cases |
| All insurer types | Private/corporate/national use contract list + plan benefits; no SHA-only branch in UI | No hardcoded copay/tariff in `PatientRegister` / `PatientCheckInDialog` |
| Dynamic UI | Changing dept or visit type refetches estimate within one interaction | No stale PMF after ENT select |
| Safe defaults | Unmapped dept uses configured catalog defaults, not React constants | Code review + grep gate |
| OPD/cash unchanged regression | Self-pay STANDARD pricing | Existing tests green |

---

## 4. Personas

| Persona | Needs |
|---------|--------|
| **Front desk / registration** | Accurate SHA/private **claim preview** before saving patient; dept + visit type reflected |
| **Front desk / check-in** | Same numbers as registration; patient due vs payer claim clear |
| **Cashier** | Receipt consultation line matches what front desk quoted |
| **Hospital admin** | Facility dept map + Payer Master tariffs are source of truth — system reads them |
| **Finance** | No silent generic PMF when specialty dept mapped |

---

## 5. User workflows

### WF-1: New Registration — credit / insured

**Trigger:** User selects billing method credit, insurer plan, department, visit type.

1. User selects **SHA Level 2** (or any) plan.
2. User selects **visit type** (OPD, follow-up, emergency).
3. User selects **department** (e.g. ENT Department).
4. System shows consultation row: **display name**, **org service code**, **payer service code** (if benefit exists), **contract tariff**, **patient due**, **expected claim amount**.
5. User changes dept or visit type → row **updates immediately** (loading state OK).
6. If dept has **no consult map** → show **default generic** consult from resolver (catalog/plan), clearly labelled (e.g. “Default outpatient consult — department not mapped”).

**Data requirements**

| Step | Data | Source |
|------|------|--------|
| Plan | `insurer_plan_id`, contract `price_list_id` | Org payer contracts |
| Dept | consult / follow-up / triage service IDs | `departments` + Facility Master |
| Tariff | `item_prices` on contract list (insured) or STANDARD (cash) | Catalog enrollment |
| Payer code | `plan_benefits.payer_service_code` | Payer Master |
| Co-pay | `plan_cost_sharing` / adjudication rules | Plan config |

### WF-2: New Registration — cash (self-pay)

Same as WF-1 but:

- Price from **STANDARD** list for mapped dept service.
- No payer service code row (or hidden).
- Patient due = consult + REG-FEE rules (REG-FEE estimate already separate API — keep, ensure both refetch on relevant input change).

### WF-3: Patient Check-in

**Trigger:** Patient selected with active coverage (or self-pay); dept + encounter type chosen.

1. Same estimate shape as WF-1/WF-2 but resolver uses **`patientId`** → active contract (not plan-only).
2. Follow-up grace UI (existing) toggles **follow-up vs new** category fed into estimate.
3. Insured: show **contract tariff** and **payer code**, not only cash strikethrough + “KES 0 Covered”.
4. On submit, receipt consultation line **must match** preview (service code + unit price before adjudication split).

### WF-4: Admin — unmapped department

Dept exists but no `default_consultation_service_id`:

- Preview uses **org-wide default consult chain** (same as backend fallback order — **configurable, not hardcoded PMF in UI**).
- Optional admin warning badge: “Department consult not mapped — using default.”

---

## 6. User stories

### US-1: Registration insured consult preview uses department map

**As a** registration clerk  
**I want** the SHA/private consult preview to use the selected department’s mapped service  
**So that** ENT shows **ENT-Consult** and the payer tariff from Payer Master, not generic PMF.

**Acceptance criteria:**

- [ ] Selecting **ENT Department** + SHA plan shows org code **ENT-Consult** (when mapped) and correct **payer_service_code** from plan benefits.
- [ ] Tariff amount matches **contract price list** for that org code (e.g. 5,999), not hardcoded 1,200.
- [ ] Changing department refetches preview; PMF not shown when ENT mapped.
- [ ] No `PMF-12-001` / `1200` / `2500` string literals in registration consult preview path.

**Priority:** Must Have

---

### US-2: Visit type changes consult service and price

**As a** registration clerk  
**I want** switching visit type (OPD / follow-up / emergency) to change the consult preview  
**So that** follow-up and ER fees match Facility map and plan.

**Acceptance criteria:**

- [ ] **Follow-up** uses `default_followup_service_id` when set; respects `is_followup_free` / grace (0 tariff when applicable).
- [ ] **Emergency** uses emergency care setting + consult map; triage line behaviour unchanged from existing emergency billing PRD where applicable.
- [ ] **OPD/new** uses `default_consultation_service_id`.
- [ ] Query/refetch keys include visit type + department + plan.

**Priority:** Must Have

---

### US-3: Check-in preview parity with registration and receipt

**As a** check-in clerk  
**I want** the check-in billing breakdown to use the same rules as registration  
**So that** I do not quote PMF at registration and ENT on the receipt (or vice versa).

**Acceptance criteria:**

- [ ] Insured check-in shows **payer service code** and **contract tariff** (not only STANDARD strikethrough).
- [ ] Private/corporate co-pay from **plan/cost sharing**, not fixed 500 in UI.
- [ ] After check-in, receipt consultation `service_code` and `unit_price` match preview for same patient, dept, encounter type.
- [ ] Self-pay still shows STANDARD dept price + total due.

**Priority:** Must Have

---

### US-4: All insurer types — one resolver, no special-case UI constants

**As a** hospital admin  
**I want** Jubilee, SHA, SHIF, corporate plans to use the same estimate API  
**So that** we do not maintain insurer-specific hacks in front desk screens.

**Acceptance criteria:**

- [ ] Resolver uses **org_payer_contracts.price_list_id** + **plan_benefits** for any active insured plan.
- [ ] UI branches only on **self-pay vs insured** and **co-pay display**, not on insurer name string matches for amounts.
- [ ] Removing hardcoded `fallbackShaClaimCode` / `fallbackShaConsultTariff` from registration.

**Priority:** Must Have

---

### US-5: Sensible defaults when mapping missing

**As a** registration clerk  
**I want** a clear default consult when department is not mapped  
**So that** I still see a price, but understand it is generic.

**Acceptance criteria:**

- [ ] No department or unmapped dept → backend default chain (documented in technical design), not UI-only PMF.
- [ ] User-visible hint when default path used.
- [ ] Mapped dept never silently replaced by PMF if dept service resolves on contract list.

**Priority:** Must Have

---

### US-6: Backend receipt alignment (PMF fallback fix)

**As a** finance user  
**I want** check-in billing to prefer department-mapped services over generic PMF for all insurers  
**So that** receipt matches Facility + Payer configuration.

**Acceptance criteria:**

- [ ] `resolveConsultationFee` with valid dept map + price on contract list returns dept service **before** PMF fallback.
- [ ] Registration estimate API and `visit.checked_in` handler call **same resolver options** for equivalent inputs.
- [ ] Integration test: SHA + ENT dept → receipt line `ENT-Consult` with contract price.

**Priority:** Must Have

---

### US-7: REG-FEE row coordination (registration)

**As a** registration clerk  
**I want** REG-FEE and consult rows to both update when plan changes  
**So that** total expected claim is coherent.

**Acceptance criteria:**

- [ ] Existing `getPlanRegFeeEstimate` kept; consult estimate refetches on same plan/dept/visit changes where relevant.
- [ ] Total “SHA Claim” / patient due sums consult + REG-FEE consistently (follow-up REG-FEE rules unchanged).

**Priority:** Should Have

---

### US-8: Observability and support

**As a** support engineer  
**I want** estimate API to return which path was used (mapped dept vs default)  
**So that** misconfiguration is debuggable.

**Acceptance criteria:**

- [ ] Response includes `resolutionSource`: `department_map` | `doctor_override` | `catalog_default` | `unpriced` (enum).
- [ ] Logs on fallback without dept map at warn level.

**Priority:** Should Have

---

## 7. Scope

### In scope

- Extend **consultation estimate** API (plan + patient variants).
- **PatientRegister.tsx** — insured/cash consult preview wired to API; remove hardcoded SHA fallbacks.
- **PatientCheckInDialog.tsx** — same estimate hook; remove fixed co-pay 500.
- **`resolveConsultationFee`** fallback ordering and shared helper used by estimate + `visit.checked_in`.
- **Payer service code** surfacing on preview (from `plan_benefits`).
- **Visit type** + **department** + **plan/patient** in cache keys and API params.
- Backend + frontend **tests** for ENT/PMF/default matrix.
- Documentation update in hub + `docs/services` note.

### Out of scope

- **Lab / radiology** estimate on registration (no order yet) — remain order-time billing only.
- **Pharmacy** preview.
- Changing **Payer Master UI** or tariff matrix editing UX.
- **IPD** bed/consult packages.
- **New DB migrations** unless required for audit fields (prefer none).
- **Per-hospital ambient** or unrelated modules.

---

## 8. Edge cases

| Case | Expected behaviour |
|------|---------------------|
| Dept mapped but no price on contract list | Try STANDARD fallback in resolver; if still 0 → UNPRICED + warning |
| Dept mapped, price on SHA list only | Insured preview shows SHA price; cash preview shows STANDARD |
| `use_standard_cash_tariff` on contract | Insured uses STANDARD list (existing contract flag) |
| Follow-up + grace free | Tariff 0; service id still follow-up/consult for audit |
| Follow-up outside grace | Follow-up service + tariff from list |
| Doctor with OPD fee override | Cash: may apply; insured: skip override (existing check-in rule) — same on registration when doctor selected |
| No doctor on check-in | Still post consult if dept + visit type allow (existing handler) |
| Plan selected but no active contract | Clear error / self-pay fallback on preview |
| Multiple active coverages | Use same rule as `resolvePatientPayerDetails` (document in TD) |
| Department code lowercase `ent` vs name | Match id/code/name (existing dept matcher) |
| Restore branch / PR #69 payer fix | Compatible with dept map columns — no duplicate feature |

---

## 9. Non-goals

- Replacing full **adjudication** engine.
- Real-time eligibility call to external SHA API.
- Editing catalog prices from registration screen.

---

## 10. Design references

- Screens: New Registration billing section; Patient Check-in “Visit Billing Breakdown”.
- Code refs: `PatientRegister.tsx`, `PatientCheckInDialog.tsx`, `payerCatalog.service.ts` `getPlanConsultationEstimate`, `handlers.ts` `resolveConsultationFee`, `facility.service.ts` department prices.

---

## 11. Open questions

| # | Question | Owner |
|---|----------|--------|
| OQ-1 | Show **org code** and **payer code** both on UI, or payer code only for national schemes? | Product |
| OQ-2 | Default consult chain when unmapped: keep PMF for SHA contracts only, or org-configurable default code? | Finance + Product |
| OQ-3 | Check-in: require **doctor** before showing insured tariff? | Clinical ops |

---

## Approval

- [ ] Product — acceptance criteria match ward/finance expectations
- [ ] Tech — architecture decisions (AD-1–AD-4 in technical design) respected
- [ ] **Approved by:** ___
- [ ] **Date:** YYYY-MM-DD

**Agent rule:** Do not implement until all boxes are checked and approver name is filled.
