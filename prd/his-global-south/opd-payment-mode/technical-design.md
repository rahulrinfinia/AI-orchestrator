# Technical Design: Configurable OPD payment mode

| Field | Value |
|---|---|
| **Feature key** | `opd-payment-mode` |
| **PRD** | [prd.md](./prd.md) |
| **Slices** | [slices/README.md](./slices/README.md) |
| **Audit** | [audit-2026-10-14.md](./audit-2026-10-14.md) |
| **Date** | 2026-10-14 (rev 2 — audit findings applied) |
| **Status** | Approved — implementing |
| **Code baseline** | `his-global-south` @ `0711346d` on `l3-Issues-fix-v2` |
| **Gate** | `his-global-south/docs/conventions/billing-foundation-specs-2026-10-14.md` |

Paths are relative to `his-global-south/backend/src/modules/` unless they start with `src/` or `backend/`.

---

## 1. Decisions recorded

| ID | Decision | Source |
|---|---|---|
| DEC-1 | Payment timing is configurable per organisation: `prepaid` or `postpaid`. | Product owner |
| DEC-2 | Default is `prepaid` (current behaviour). | Product owner |
| DEC-3 | Both modes use the **same billing code path**: check-in creates the registration line (rendered) and the consultation line (pending); doctor sign renders that same consultation line. The only difference between modes is payment timing: prepaid holds until paid, postpaid collects at the end. | Product owner |
| DEC-4 | The prepaid hold is enforced by the backend. | Product owner |
| DEC-5 | The rule applies to consultation, laboratory, radiology and procedure lines. | Product owner |
| DEC-6 | Refund / credit for "paid but left without service" is out of scope. | Product owner |
| DEC-7 | No state machine, status value, transition rule, trigger or foundation spec changes. | Product owner |
| DEC-8 | Pharmacy is out of scope: its billing is handled by the separate ERP integration. Pharmacy lines are excluded from amount due and holds; no pharmacy render hook. | Product owner |
| DEC-9 | In prepaid mode, money is collected against the estimate before the service. This is a deliberate product decision. Roadmap Gate 1 ("no money changes hands" at estimate) describes the default flow; UNFUCK §B6, which wins on L3 billing, already allows an order to run once "the receipt line is paid", which presumes payment before service. Resolves AU-3. | Product owner + precedence rule |
| DEC-10 | Prepaid payment for an order is collected on the **visit where the order was placed** (the visit that owns its receipt line), before the order runs. If the patient returns on a later visit without having paid, the cashier collects against the ordering visit. Resolves AU-2. | Product owner |
| DEC-11 | "Paid" is evaluated at **visit level** (visit payments vs visit amount due), not per line. In prepaid all patient-pay lines are collected up front, so the visit-level check gives the same result as a per-line check in the normal flow. Resolves AU-4. | Product owner |
| DEC-12 | A receipt is locked (`finalized`) only when the cashier clicks **Finalise**. Recording a payment never finalizes a receipt. The system never adds or changes a line on a non-draft receipt; it surfaces a warning instead. Resolves AU-1 and F-11, F-12. | Product owner; billing-statuses §1 |
| DEC-13 | The setting is stored as `organizations.org_payment_method` (one value per hospital) but **applies to OPD flows only**. Emergency, IPD, daycare and maternity visits are never held: IPD/daycare/maternity use deposit and final-bill payment, which this feature does not model. | Product owner |

### Sign-offs

| ID | Item | Why it needed sign-off | Status |
|---|---|---|---|
| PS-1 | Postpaid makes every order runnable. This adds a fifth "runnable" condition to the four in UNFUCK §B6. (AU-5) | Extends a foundation-spec rule. | Signed off — Rahul Ranjan (product owner), 2026-10-14 |
| PS-2 | Prepaid holds the doctor starting an OPD consultation (`POST /api/clinical/encounters`) until paid. (AU-8) | POS §2 says clinicians are not financial gatekeepers. Ordering and signing are never held; this is a front-desk policy hold. | Signed off — Rahul Ranjan (product owner), 2026-10-14 |

## 2. Governing specs

Files in `his-global-south/docs/Encounter Claims and Billing/`.

| Ref | Spec and clause | Requirement |
|---|---|---|
| SP-1 | billing-statuses-and-workflow-2026-04-01 §2 | Lines start `pending`; `rendered` = service delivered; only rendered lines count in totals and claims |
| SP-2 | billing-statuses §1 | Payment may be collected while receipt is `draft`; once `finalized`/`invoiced`, fulfillment and payer are locked |
| SP-3 | billing-statuses §3 | `patient_amount` / `claimed_amount` / `waived_amount` computed only by trigger `receipt_items_payer_sync` |
| SP-4 | clinical-workflow roadmap §2 Gate 2 | Rendered when service happens (result entered, imaging done) |
| SP-5 | roadmap §2 Gate 3 | Consultation billable on doctor sign |
| SP-6 | UNFUCK-L2-BILLING-PRICE-PATH-2026-10-10 §B6 | No `payment_status`; no JSON policy bag; org switches are real columns; order runnable if emergency / non-self-pay coverage / line paid / waiver |
| SP-7 | UNFUCK §B11 | Emergency orders never held; estimate and receipt use the same price function |
| SP-8 | POINT-OF-SERVICE-ADJUDICATION §1, §3 | Billing-time adjudication is authoritative and re-reads the DB; limits counted on rendered lines |
| SP-9 | VISIT-ENCOUNTER-MODEL-REDESIGN §2, §7, §7b, §7c | Error-toast rules; fixed visit/encounter status sets; derived queue labels; closure does not require payment; deferred services |
| SP-10 | UNFUCK §A7; `schema-comments` rule | Next free migration number, never renamed; `COMMENT ON` for new columns |
| SP-11 | POINT-OF-SERVICE-ADJUDICATION §8.9 | Changes to receipt adjudication re-run Scenario B (§8.3) before merge |

## 3. Findings (current code @ `0711346d`)

| ID | Finding | Evidence | Violates | State |
|---|---|---|---|---|
| F-1 | Check-in marked consultation `rendered` | `rcm/billing/receipts/receipts.service.ts` L109–126 | SP-1, SP-5 | Fixed in `0711346d` |
| F-2 | Duplicate consultation: check-in line on visit-level receipt (`encounter_id` NULL); sign adds a line on an encounter receipt; duplicate check only looks at encounter receipt with `source_type='encounter'` | `rcm/shared/handlers.ts` L144, L194, L358–369 | SP-1 | Open |
| F-3 | Cashier balance counts rendered lines only; trigger zeroes pending `patient_amount` | `receipts.service.ts` L201–204, L282; `backend/src/db/migrations/001_baseline_from_pgschema.sql` (`receipt_items_payer_sync`) | forces SP-1 breach | Open |
| F-4 | Visit clearance sums `patient_amount` (0 when pending) and checks `receipts.status='paid'`, which `receipts_status_check` forbids | `frontdesk/visits/visits.service.ts` (`isVisitPaymentCleared`, `bill_stat`); `rcm/pgschema/receipts.pgschema.ts` L62 | SP-6 | Open |
| F-5 | `isRunnableSql` treats `rendered` or receipt `paid`/`finalized`/`invoiced` as paid | `clinical/orders/orders.service.ts` L402–439 | SP-1, SP-2, SP-6 | Open |
| F-6 | No automatic render on result / procedure; `addReceiptItem` inserts default `pending` | `handlers.ts` L309–326; `orders.service.ts` L579; `handlers.ts` L593 | SP-4, SP-5 | Open |
| F-7 | Prepaid hold UI-only | `src/pages/visits/components/VisitRow.tsx`; `src/components/orders/LabOrderTracker.tsx`, `RadiologyOrderTracker.tsx` | DEC-4 | Open |
| F-8 | Check-in lines skip adjudication and hand-write money columns | `receipts.service.ts` L92–126 | SP-3, SP-8 | Open |
| F-9 | Payments are visit-level; invoice `paid_amount` already sums all visit payments | `rcm/pgschema/payments.pgschema.ts`; `rcm/billing/invoices/invoices.service.ts` | none | Constraint |
| F-10 | `prescription.created` handler still writes pharmacy lines (`category='pharmacy'`) to HIS receipts; 8 such lines in local DB (latest 2026-06-27). Pharmacy billing is owned by ERP integration | `rcm/shared/handlers.ts` L487 | — | Out of scope (DEC-8) |
| F-11 | `recordPayment` auto-finalizes **all** draft receipts of the visit once visit payments ≥ the sum of receipt `total_amount`. `total_amount` includes pending, declined and insurer-paid amounts. Added in `378ebf56` (13 Oct). Effect: a prepaid payment locks the check-in receipt before the doctor signs; "finalized" is used as a paid flag and never reverses. | `rcm/billing/invoices/invoices.service.ts` L633–651; `handlers.ts` L64–74 | SP-2, SP-6 | Open |
| F-12 | `getOrCreateReceipt` returns an existing receipt even when `finalized`, and `addReceiptItem` does not check receipt status, so new order / procedure lines are silently inserted into locked receipts. | `handlers.ts` L144–164, L309–326 | SP-2 | Open |
| F-13 | Check-in estimate prices the consultation with the contract's price list; the sign handler calls the same function without it, so prices can differ. | `rcm/shared/consultEstimate/consultEstimate.service.ts` L53–57; `handlers.ts` L371 | SP-7 | Open |

## 4. Architecture decisions

### AD-1 — Payment and fulfillment are independent

Recording a payment never changes `fulfillment_status` or receipt `status`. `rendered` is set only by the delivering clinical event (SP-1, SP-4, SP-5; DEC-12).

### AD-2 — "Paid" is derived, never stored

Computed from `payments` and `receipt_items`. No `payment_status` column, and receipt `status` is not used as a paid flag (SP-6; F-5, F-11).

### AD-3 — Single payment-position function (visit level)

`getVisitPaymentPosition(orgId, visitId)` → `{ mode, exempt, expectedDue, paid, balance, cleared }`, plus an equivalent SQL fragment for list/queue queries. All consumers use it: cashier bill, visit queue badge, order runnable rule, backend hold (DEC-11).

**Expected due per line (non-void receipts of the visit):**

| Line condition | Contribution |
|---|---|
| `category = 'pharmacy'` (ERP-owned, DEC-8) | 0 |
| `fulfillment_status` ∈ {`declined`, `referred_out`, `cancelled`} | 0 |
| `payer_type = 'waiver'` | 0 |
| `rendered` | `patient_amount` (trigger value) |
| `pending`, payer `patient` or `pending_auth` | `line_total` |
| `pending`, payer `insurance` | `copay_amount` |

`paid = SUM(payments.amount)` for the visit. `balance = expectedDue − paid`.

`cleared = mode = 'postpaid' OR exempt OR balance <= 0`.

`exempt = visit_type IN ('emergency','ipd','daycare','maternity') OR active patient_coverage (not expired) with insurer_type <> 'self_pay'` (DEC-13; constant `NEVER_HELD_VISIT_TYPES`).

**Order → visit:** an order is evaluated against the visit that owns its receipt line, i.e. the ordering visit (DEC-10), even when it is performed on a later visit (`fulfilling_visit_id`).

### AD-4 — Money columns stay trigger-owned

Expected amounts for pending lines are computed at read time for display and gating only (SP-3). The trigger is not modified.

### AD-5 — Holds delay transitions; they never add states

A hold returns HTTP 402 and the existing transition simply does not happen yet (SP-9).

### AD-6 — Org setting is a typed column

`organizations.org_payment_method text NOT NULL DEFAULT 'prepaid' CHECK (org_payment_method IN ('prepaid','postpaid'))`, migration `038`, with `COMMENT ON` (SP-6, SP-10). Separate from `billing_mode`, and unrelated to `payments.payment_method` (cash / M-Pesa / card). Org-wide value, OPD scope (DEC-13). Editable by roles allowed by `patchOrganization` today: platform admin or `super_admin`.

### AD-7 — Consultation line identity and price

The prepaid check-in consultation line lives on the visit-level receipt. On sign, if that receipt is `draft`:

1. Re-resolve code and price with `resolveConsultationFee` using the **same arguments as check-in** (contract price list via `org_payer_contracts`, same visit category) (SP-7; F-13).
2. Update the line in place: `unit_price`, `service_code`, `fulfillment_status='rendered'`, `rendered_at`, `rendered_by`, `source_type='encounter'`, `source_id=<encounterId>`.
3. Re-adjudicate and update `payer_type`, `copay_amount`, `plan_benefit_id`, `insurance_plan`, `adjudication_error` (SP-8).

The duplicate guard searches all non-void receipts of the visit. If no pending line exists (fallback only: legacy visits, or no consultation price at check-in), a new line is inserted as `rendered`.

### AD-8 — Hold points and visit types

| Endpoint | Held when | Never held |
|---|---|---|
| `POST /api/frontdesk/visits/:visitId/intake` | prepaid, not exempt, balance > 0 | postpaid, emergency, insured |
| `POST /api/clinical/encounters` | prepaid, not exempt, balance > 0, visit type `opd` or `followup` (PS-2) | emergency auto-open (`clinical/handlers.ts`), postpaid, insured |
| `POST /api/clinical/orders/:id/results`, `PUT /api/clinical/orders/:id`, `POST /api/clinical/orders/items/:itemId/status` | order not runnable (AD-3) | emergency, insured, waiver, postpaid |
| Order placement, encounter sign, intake `PATCH` | never | — |

| `visit_type` | Intake / encounter hold | Order hold |
|---|---|---|
| `opd`, `followup` (check-in stores follow-up visits as `visit_type = 'followup'`) | Yes (prepaid) | Yes (prepaid) |
| `emergency` | Never | Never |
| `ipd`, `daycare`, `maternity` | Never (DEC-13) | Never (DEC-13) |
| `laboratory`, `radiology` | No intake/encounter hold | Yes (prepaid), via order rule |
| `nursing`, `tele` | No | Yes (prepaid), via order rule |
| `pharmacy` | Out of scope (DEC-8) | Out of scope |

Error body: `{ code: 'PAYMENT_REQUIRED', message }`, status 402, defined in `backend/src/shared/http-errors.ts`. Frontend shows it with `showApiErrorToast` (user-initiated actions, SP-9 §2).

### AD-9 — Receipt lock is cashier-only and respected everywhere

- Remove the auto-finalize block from `recordPayment` (`invoices.service.ts` L633–651). Payment still updates `invoices.paid_amount` / `balance` / `status` as today (F-9).
- Any write that adds or changes a line (`addReceiptItem`, AD-7 sign update, AD-10 render) first checks the target receipt. If it is not `draft`, the write is skipped and logged.
- Skipped writes surface on the bill as a **derived** warning (no new column):
  - "Signed, not billed": encounter signed but its consultation line is still pending on a locked receipt.
  - "Ordered, not billed": a diagnostic order or procedure on the visit has no receipt line.
- The cashier resolves the warning manually (for example, by re-opening through existing flows). No automatic unlock.

### AD-10 — Render at the delivering event, with re-adjudication

`markReceiptLinesRendered(orgId, sourceType, sourceId, userId)` updates only `pending` lines on `draft` receipts to `rendered`, re-running adjudication for each (SP-8). Called on lab/radiology order completion. Procedure lines are inserted as `rendered`.

## 5. State machine impact

| Machine | Source | Interaction | Changed |
|---|---|---|---|
| Visit status | VISIT-ENCOUNTER §7 | `checked_in → intake_in_progress` delayed until cleared; via `transitionVisitStatus` | No |
| Encounter status | VISIT-ENCOUNTER §7 | creation delayed (prepaid, held visit types); lifecycle untouched | No |
| Receipt status | billing-statuses §1 | values unchanged; `finalized` now set only by the cashier, as the spec describes | No |
| Line fulfillment | billing-statuses §2 | existing values; rendered set at delivering event | No |
| Payer type | billing-statuses §3 | set by adjudication | No |
| Claims | roadmap §1 | `claimable_receipt_items` unchanged | No |
| Pre-authorisation | POS §5 | none | No |
| Diagnostic order | VISIT-ENCOUNTER §12.6 | status advance held while not runnable | No |
| Invoice | billing-statuses §5 | `paid_amount` / `balance` updated on payment as today | No |
| Visit closure | VISIT-ENCOUNTER §7b | preconditions unchanged | No |
| Notes / addenda | ENCOUNTER-ADDENDUM | none | No |
| Trigger `receipt_items_payer_sync` | billing-statuses §3 | not modified | No |

## 6. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Migration `038` taken on another branch | Check before commit; renumber only while unapplied |
| Estimate ≠ amount at sign | Same price arguments at sign (AD-7); balance shows top-up |
| Re-adjudication moves a prepaid self-pay line to insurance → patient overpaid | Balance shows negative; no automatic refund (DEC-6) |
| Cashier finalizes early | Writes skip locked receipts; derived warning on the bill (AD-9) |
| Legacy visits already auto-finalized or with duplicate consultation lines | No data rewrite; read-only report for manual review (OPM-8) |
| Pharmacy lines on HIS receipts hold a patient | Excluded from amount due (AD-3, DEC-8); TC-2.10 |
| 402 blocks a legitimate clinical action | Holds limited to AD-8; exemptions fixed; ordering and signing never held; PS-2 sign-off |
| UI and API disagree on "cleared" | Both use AD-3; tests run the same fixture through both |

## 7. Coding standards (all slices)

Arrow functions for new and substantially changed code; `COMMENT ON` for every new column; business calculations in the backend, not the frontend; structured `{ code, message }` errors.

## 8. Verification commands (CI parity)

```bash
npm run lint                 # his-global-south root (src/** changed)
npx tsc -b                   # his-global-south root
cd backend && npm run build
# backend integration tests (route / schema / DB changes)
# POS §8.3 Scenario B (SP-11)
```

---

## Approval

- [x] Product — acceptance criteria match Jira/Figma
- [x] Tech — architecture decisions (AD-N) respected; no scope creep
- [x] PS-1 and PS-2 signed off (Rahul Ranjan, 2026-10-14)
- [x] **Approved by:** Rahul Ranjan (product owner)
- [x] **Date:** 2026-10-14

**Agent rule:** Do not implement until all boxes are checked and approver name is filled.
