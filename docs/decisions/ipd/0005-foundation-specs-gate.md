# 0005. Foundation specs gate before any his-global-south development

Date: 2026-10-14
Status: Accepted

**Full rule (canonical checklist):** `projects/his-global-south/docs/conventions/billing-foundation-specs-2026-10-14.md`

## Context

`his-global-south` has 13 foundation documents: the repo `AGENTS.md` plus 12 specs in `docs/Encounter Claims and Billing/`. Together they define the billing axes, the clinical/billing/claims state machines, the visit vs encounter model, the payer catalog vs org layer, point-of-service adjudication, and the L3 rebuild (`UNFUCK-L2-BILLING-PRICE-PATH-2026-10-10.md`). The L2 line drifted from them. It ended up with duplicate data homes (two admission tables, two form engines, vitals on triage) and a second price path (profile fees, `care_setting`, contract discounts, `updateContractTariffMatrix`), which L3 is now unwinding by hand.

## Decision

Before any code change in `his-global-south`, check the plan against the foundation specs. The approval plan names the governing spec section and confirms compliance. A change that conflicts with a spec is raised with the user, not implemented.

The key invariants (the full list is in the canonical checklist):

- **One writer each.** Enrol is the only writer of `item_prices`. The payer catalog is the only writer of `plan_benefits`.
- **UNFUCK section B is banned on L3.** That covers doctor fees on `profiles`, `item_prices.care_setting`, `discount_percent` / `use_standard_cash_tariff`, `billing_rules` and `payment_status`, `contract_rules`, `payer_service_code`, and the tariff matrix.
- **One home per fact:** `visit_admissions`, `patient_coverage`, `patients.identifiers`, `patient_related_persons`, the `assessment_*` engine, and vitals in `intake` / `clinical_observations`.
- **Receipt status, fulfillment, and payer type are independent axes.** Only `rendered` lines count. Money columns come from the trigger.
- **Doctor sign never closes the visit.** `closeVisit()` runs on checkout or `invoice.issued`. A child encounter never crosses a visit boundary.
- **`assessCoverage()` is advisory at order time and authoritative at billing.** Eligibility is checked before PA, limits after PA. Cost share is read from `plan_cost_sharing` only.
- **The platform payer catalog has no `organization_id`.** Org acceptance goes through `org_payer_contracts`.
- **Migrations are never renamed or reused.** Every new object gets `COMMENT ON`.

Precedence: UNFUCK (2026-10-10) wins for L3 data homes. After that, the newer spec wins where it explicitly supersedes an older one. If it is still unclear, ask.

## Consequences

### Positive

- Agents and engineers have one checklist to run before planning, instead of 7,300 lines of specs.
- It prevents L2-style regressions (second stores, a second price path) on L3.

### Negative

- Each plan carries a little more overhead, because it must cite a spec section.
- The checklist must be kept in sync when a spec changes.

### Neutral

- This is project-specific (`ipd` key = `his-global-south`; see the naming note in `docs/AI_PROJECT_CONTEXT.md` §2). It does not apply to other projects.
- Enforced for Cursor by `projects/his-global-south/.cursor/rules/his-foundation-specs-gate.mdc` (`alwaysApply: true`), added with user approval on 2026-10-14.
