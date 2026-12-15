# PRD: Configurable OPD payment mode (prepaid / postpaid)

| Field | Value |
|---|---|
| **Project** | `his-global-south` |
| **Feature key** | `opd-payment-mode` |
| **Product** | flowMD |
| **Version** | 1.1 (audit findings applied) |
| **Date** | 2026-10-14 |
| **Status** | Approved — implementing |
| **Branch** | `l3-Issues-fix-v2` (L3 line, cut `f7711f43`) |
| **Related** | [technical-design.md](./technical-design.md) · [slices/README.md](./slices/README.md) · [audit-2026-10-14.md](./audit-2026-10-14.md) |
| **Supersedes** | Payment-gating parts of [frontdesk-credit-billing-flow](../frontdesk-credit-billing-flow/plan.md), which relied on `payment_status` and `resolvePatientPayerDetails`, both banned by UNFUCK §B5/§B6 |

---

## Background & Problem

Facilities differ in when an OPD patient pays. Some collect before the patient sees a nurse or doctor (prepaid). Others collect at the end of the visit (postpaid). flowMD supports only prepaid, and it is hard-coded.

The current prepaid implementation also conflates **payment received** with **service rendered**:

- Check-in marked the consultation line `rendered` before the doctor saw the patient. Fixed in commit `0711346d`.
- The consultation can appear twice on one visit: once from check-in and once from doctor sign.
- To run a cash patient's lab or radiology test, staff must mark the test `rendered` before it is performed.
- The cashier cannot see the amount of a `pending` line, so lines are marked `rendered` just to collect money.
- The prepaid hold exists only in the UI. The backend does not enforce it.
- Recording a payment automatically locks (`finalized`) every draft receipt of the visit once enough is paid. The check-in receipt is locked before the doctor signs, so the consultation cannot be marked rendered, and later order lines are silently added to locked receipts.

These break `billing-statuses-and-workflow-2026-04-01.md` §2 (rendered means the service happened) and roadmap Gates 2 and 3.

## Goals & Success Metrics

| Goal | Metric | Target |
|------|--------|--------|
| Payment timing configurable per org | Org setting available and honoured | 100% of OPD flows follow the org setting |
| Payment never implies rendered | Lines marked rendered by a payment action | 0 |
| No duplicate consultation | Visits with more than one consultation line created after release | 0 |
| Prepaid hold cannot be bypassed | Intake / OPD encounter / order processing accepted while prepaid balance > 0 (non-exempt) | 0 |
| No regression for exempt patients | Emergency or insured patients held | 0 |
| Locked bills stay locked | Receipts finalized by a payment action; lines written to non-draft receipts by the system | 0 |

## User Personas

- **Super admin / platform admin**: sets the facility payment mode (the roles `patchOrganization` allows today).
- **Receptionist / cashier**: checks patients in and collects payment.
- **Nurse**: starts intake.
- **Doctor**: opens and signs the consultation.
- **Lab tech / radiographer**: performs and completes services.

Pharmacy is not part of this feature. Pharmacy billing is handled by the separate ERP integration.

## User Workflows

### Workflow 1: Prepaid OPD visit (self-pay)

**Trigger:** Patient checks in at a prepaid facility. **Persona:** Receptionist → cashier → nurse → doctor.

1. Check-in creates the registration line (rendered) and the consultation line (pending).
2. Cashier sees the expected amount and collects it. Lines stay pending, and the receipt stays open (draft).
3. Intake and consultation start only after the balance is cleared.
4. Doctor signs. The same consultation line becomes rendered.
5. Lab/radiology orders are runnable once their expected amount is paid. Payment is collected on the visit where the order was placed, even if the test is done on a later visit. Lines become rendered when results are released.
6. The receipt is locked only when the cashier clicks **Finalise**, normally after all services are done.

**Data Requirements:**

| Step | Data needed | Source |
|------|-------------|--------|
| 1 | Org payment mode | `organizations.org_payment_method` |
| 2 | Expected due, paid, balance | Derived from `receipt_items` + `payments` |
| 3 | Cleared / exempt | Derived; visit type and active coverage |
| 4 | Pending consultation line | `receipt_items` on visit-level receipt |

### Workflow 2: Postpaid OPD visit

**Trigger:** Patient checks in at a postpaid facility. **Persona:** Receptionist → nurse → doctor → cashier.

1. Check-in creates the registration line (rendered) and the consultation line (pending), exactly as in prepaid. No payment is requested.
2. Intake, consultation and orders proceed without a payment hold.
3. Doctor signs. The same consultation line becomes rendered.
4. Each other service line is rendered at its delivering event.
5. Cashier collects the full patient share at the end.

### Workflow 3: Exempt patients (both modes)

Emergency visits, patients with active non-self-pay coverage, and waiver lines are never held.

## User Stories

### US-1: Configure payment mode

**As a** super admin **I want** to choose prepaid or postpaid **So that** the facility's cash policy is followed.

**Acceptance Criteria:**

- [ ] Org setup shows a Prepaid / Postpaid control under Visit settings.
- [ ] Default for new and existing orgs is `prepaid`.
- [ ] Invalid values are rejected by the API (400) and by a DB CHECK.

**Priority:** Must Have

### US-2: Collect prepaid amount without marking service done

**As a** cashier **I want** to see and collect the expected amount before services happen **So that** I never mark a service rendered just to take money.

**Acceptance Criteria:**

- [ ] Prepaid bill shows the expected amount for pending patient lines (self-pay: line total; insurance: copay).
- [ ] Recording a payment does not change any line's `fulfillment_status`.
- [ ] Recording a payment does not finalize (lock) any receipt.
- [ ] Balance = expected due − paid.

**Priority:** Must Have

### US-3: One consultation line per visit

**As a** cashier **I want** the consultation billed once **So that** the bill is correct.

**Acceptance Criteria:**

- [ ] Both modes: doctor sign updates the check-in consultation line to rendered; no new line.
- [ ] Prepaid and postpaid use the same code path; only the payment hold differs.
- [ ] A replayed sign event adds nothing.

**Priority:** Must Have

### US-4: Services rendered when delivered

**As a** billing lead **I want** lines rendered at the clinical event **So that** bills and claims reflect services actually delivered.

**Acceptance Criteria:**

- [ ] Lab/radiology line → rendered when the order completes.
- [ ] Procedure line → rendered when created by `procedure.performed`.
- [ ] Declined, cancelled and referred-out lines are never changed by these hooks.

**Priority:** Must Have

### US-5: Backend prepaid hold

**As a** facility owner **I want** the prepaid hold enforced by the server **So that** it cannot be bypassed.

**Acceptance Criteria:**

- [ ] Prepaid, non-exempt, balance > 0 → HTTP 402 `PAYMENT_REQUIRED` on intake start, OPD encounter start, and order result/status endpoints.
- [ ] Same requests succeed after payment, in postpaid, for emergency visits, and for insured patients.
- [ ] Ordering and signing are never held.

**Priority:** Must Have

### US-6: Exempt patients never held

**As a** clinician **I want** emergency and insured patients to flow without payment holds **So that** care is not delayed.

**Acceptance Criteria:**

- [ ] Emergency visits are never held (UI or API) in either mode.
- [ ] Patients with active non-self-pay coverage are never held.
- [ ] Waiver lines never count toward the amount due.

**Priority:** Must Have

### US-7: Locked receipts stay locked

**As a** cashier **I want** a finalized receipt to never change on its own **So that** a closed bill stays correct and auditable.

**Acceptance Criteria:**

- [ ] A receipt becomes `finalized` only when the cashier clicks Finalise.
- [ ] No system action (sign, order, result, procedure) adds or changes a line on a non-draft receipt.
- [ ] If such an action is skipped, the bill shows a warning ("Signed, not billed" / "Ordered, not billed") for the cashier to act on.

**Priority:** Must Have

## Scope

### In Scope

- Org setting, shared payment calculation, check-in bill by mode, consultation de-duplication, render-at-delivery hooks (consultation, laboratory, radiology, procedures), receipt lock only by cashier, backend hold, tests.

### Out of Scope

- **Pharmacy.** Pharmacy billing belongs to the separate ERP integration. This feature adds no pharmacy render hook, and pharmacy lines (`category = 'pharmacy'`) are excluded from the amount due and from every payment hold. Whether the existing `prescription.created` handler should keep writing pharmacy lines to HIS receipts is an ERP-integration decision, not part of this feature.
- Refund or credit when a patient pays and leaves without the service. No foundation spec defines this; the balance simply shows negative.
- Any change to visit, encounter, receipt, fulfillment, payer, claim, pre-auth, order or invoice state machines.
- Any change to the `receipt_items_payer_sync` trigger.
- `payment_status` columns, `organizations.billing_rules` JSON, or other UNFUCK §B items.
- Reusing `organizations.billing_mode` (DPC / fee-for-service / hybrid).
- Professional vs technical invoice gate (`charge_category`).
- Per-line or per-receipt payment allocation (`payments.receipt_id`). "Paid" is checked at visit level (DEC-11).

## Edge Cases

| Case | Expected behaviour |
|---|---|
| Coverage or price changes between check-in and sign | Sign re-prices with the same price list and re-adjudicates; balance shows top-up at checkout |
| Re-adjudication moves a prepaid self-pay line to insurance | Patient is overpaid; balance shows negative; no automatic refund (out of scope) |
| Patient pays, leaves before consultation | Balance negative; no automatic refund (out of scope) |
| Order placed Monday, test done Thursday | Payment collected on Monday's visit; order runnable on Thursday |
| Cashier finalizes the receipt before the doctor signs | Sign does not change the locked receipt; bill shows "Signed, not billed" |
| Doctor adds an order after the encounter's receipt was finalized | Line is not added to the locked receipt; bill shows "Ordered, not billed" |
| Legacy visit with rendered check-in consultation or two lines | No data rewrite; new duplicates prevented; listed for manual review |
| Org switches mode mid-day | Applies to new check-ins; holds evaluate the current mode at request time |
| Visit has pharmacy lines on an HIS receipt | Ignored by amount due and holds (ERP owns pharmacy billing) |

## Design references

- Audit: [audit-2026-10-14.md](./audit-2026-10-14.md)
- Governing specs: `his-global-south/docs/Encounter Claims and Billing/` (see technical-design.md §2)

---

## Approval

Plans and PRDs must include this block before implement phase.

- [x] Product — acceptance criteria match Jira/Figma
- [x] Tech — architecture decisions (AD-N) respected; no scope creep
- [x] PS-1 (postpaid runnable rule) and PS-2 (consultation start hold) signed off — Rahul Ranjan, 2026-10-14 (technical-design §1)
- [x] **Approved by:** Rahul Ranjan (product owner)
- [x] **Date:** 2026-10-14

**Agent rule:** Do not implement until all boxes are checked and approver name is filled.
