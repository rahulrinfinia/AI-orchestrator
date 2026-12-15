# Feature report: Department- & payer-aware consultation estimates

**Project:** `his-global-south`  
**Branch:** `feat/consult-estimate-ce-1` (CE-1 … CE-6)  
**PRD:** `prd/his-global-south/dept-payer-consult-estimates/`  
**Date:** 2026-09-22  

---

## Summary

Registration and check-in consultation previews now use the same backend resolver as visit billing. Department mappings (e.g. ENT → `ENT-Consult`) win over generic insured fallbacks such as `PMF-12-001`. Insured previews expose payer service codes, contract tariff, patient due, and claim amount.

---

## Slices delivered

| Slice | Outcome |
|-------|---------|
| CE-1 | Plan-scoped estimate API + rich response + `useConsultationEstimate` (plan mode) |
| CE-2 | `resolveConsultationFee` dept-before-PMF; shared `resolveConsultationEstimate` |
| CE-3 | `PatientRegister` wired to API with department/doctor |
| CE-4 | `PatientCheckInDialog` patient-mode estimate; co-pay from `patientDue` |
| CE-5 | `GET /api/frontdesk/patients/:id/consultation-estimate` + parity tests |
| CE-6 | Unmapped-dept UX hints, structured fallback logging, hardcode guard test |

---

## API surface

| Method | Path | Use |
|--------|------|-----|
| GET | `/api/platform/insurer-plans/:planId/consultation-estimate` | Registration (no patient yet) |
| GET | `/api/frontdesk/patients/:id/consultation-estimate` | Check-in (active coverage) |
| GET | `/api/v1/frontdesk/patients/:id/consultation-estimate` | Alias |

Query: `category`, `department`, optional `doctorId`.

---

## Resolver order (consultation)

1. Doctor fee override (self-pay / when not skipped for insured)  
2. Department mapped service via `resolveCatalogPriceByServiceId` (no PMF fall-through when map exists)  
3. Insured catalog default chain from `buildConsultCatalogFallbackCodes` in `backend/src/modules/rcm/rcm.constants.ts` (`INSURED_CONSULT_FALLBACK.OPD_PRIMARY` = `PMF-12-001` only when no dept map)

Structured log: `[Billing] resolveConsultationFee: catalog default fallback chain`.

---

## Frontend guard

`src/__tests__/consultEstimateHardcode.guard.test.ts` fails if `PatientRegister` or `PatientCheckInDialog` reintroduce `PMF-12-001` or legacy `fallbackSha*` estimate literals.

`shaStatutoryPresets.ts` is **Payer Master seed UI only** — not used for registration/check-in runtime.

---

## Manual verification checklist

- [ ] SHA L2 + ENT on **New Registration** → `SHA-ENT-CONSULT` / contract price (not PMF @ 1,200)  
- [ ] Same patient **Check-in** preview matches registration estimate  
- [ ] Unmapped dept + insured → amber “not mapped” hint + default chain price  
- [ ] Cash OPD check-in unchanged (STANDARD dept tariff)  
- [ ] Service-line visit types (lab/rad) still skip consult estimate  

---

## Follow-ups (out of scope)

- Admin UI to configure org default consult code chain (v1 uses `rcm.constants.ts`)  
- Triage fee on patient estimate API  
- Full co-pay adjudication dry-run on estimate (v1: `patientDue` from insured = 0 unless extended)
