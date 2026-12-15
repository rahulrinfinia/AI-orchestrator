# OPM-1: Org payment mode setting

## Purpose

Add the per-organisation setting `org_payment_method` (`prepaid` | `postpaid`, default `prepaid`). Design: AD-6.

## User stories

US-1

## Scope

### Backend

- Migration `backend/src/db/migrations/038_organizations_org_payment_method.sql`:
  - `ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS org_payment_method text NOT NULL DEFAULT 'prepaid'`
  - `CHECK (org_payment_method IN ('prepaid','postpaid'))` named `organizations_org_payment_method_check`
  - `COMMENT ON COLUMN` citing UNFUCK §B6 and this feature
- `platform/pgschema/organizations.pgschema.ts`: column + CHECK.
- `platform/org/org.constants.ts`: `ORG_PAYMENT_METHOD`, `ORG_PAYMENT_METHOD_VALUES`, `ORG_DEFAULT.ORG_PAYMENT_METHOD`.
- `platform/org/org.schema.ts`: patch body enum; row response field.
- `platform/org/org.types.ts`: optional `org_payment_method` on patch/create types.
- `platform/org/org.service.ts`: `patchOrganization` sets the column when provided (same pattern as `followup_grace_days`).

### Frontend

- `src/pages/admin/types.ts`: `VisitSettingsForm.orgPaymentMethod`.
- `src/services/admin.service.ts`: `visitSettingsFromOrg` maps the field.
- `src/pages/admin/components/VisitSettingsSection.tsx`: Prepaid / Postpaid select.
- `src/pages/admin/index.tsx`: save sends `org_payment_method`.

### Docs

- `docs/schema/public.organizations.md`.

### Out of scope this slice

- Any behaviour change based on the mode (OPM-2 onward).

## Acceptance criteria

- [ ] Migration applies on an existing DB; every existing org reads `prepaid`.
- [ ] `PATCH /api/platform/organizations/:id` with `org_payment_method: 'postpaid'` persists and is returned by `GET`.
- [ ] Invalid value → 400 from the API; direct SQL insert of an invalid value fails the CHECK.
- [ ] Org setup shows and saves the control.

## Test cases

| ID | Given | When | Then |
|---|---|---|---|
| TC-1.1 | Existing org, migration 038 applied | `GET` organization | `org_payment_method = 'prepaid'` |
| TC-1.2 | Org admin | `PATCH` with `postpaid` | 200; `GET` returns `postpaid` |
| TC-1.3 | Org admin | `PATCH` with `monthly` | 400 validation error |
| TC-1.4 | DB | `UPDATE organizations SET org_payment_method='x'` | CHECK violation |

## Specs

SP-6, SP-10
