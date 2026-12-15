# CE-6: Defaults, admin hints, docs, hardcoded grep gate

## Purpose

Polish unmapped dept UX, document resolver defaults, prevent regression of hardcoded tariffs.

## User stories

US-5, US-7, US-8

## Scope

### Product UX

- When `resolutionSource === 'catalog_default'` → subtle warning: “Department consult not mapped — using default service”
- REG-FEE + consult total row consistency on registration (edge: follow-up REG-FEE 0)

### Backend

- Structured log when fallback used without dept map
- Document default code chain in `docs/services/his-global-south.md` or feature report

### CI / hygiene

- Add test or script note: fail if `PatientRegister` / `PatientCheckInDialog` reintroduce `PMF-12-001` literals for runtime estimates
- Confirm `shaStatutoryPresets.ts` used only for Payer Master seed UI, not registration runtime

### Out of scope

- Admin UI to configure default chain (future — use constants file v1)

## Acceptance criteria

- [ ] Unmapped dept shows default price + warning copy
- [ ] Hub `reports/features/dept-payer-consult-estimates.md` or changelog entry after implement
- [ ] Full regression: OPD cash check-in + lab order smoke unchanged

## Dependencies

CE-3, CE-4, CE-5 merged

## Modules

Docs hub, optional eslint custom rule (should — if too heavy, document manual review checklist)
