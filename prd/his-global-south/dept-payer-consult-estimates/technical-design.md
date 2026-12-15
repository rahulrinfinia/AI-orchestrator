# Technical design: Department- and payer-aware consultation estimates

| Field | Value |
|-------|--------|
| **Feature** | `dept-payer-consult-estimates` |
| **PRD** | [prd.md](./prd.md) |
| **Project** | `his-global-south` |
| **Status** | Draft — **Gate G2 pending** |

---

## 1. Architecture decisions

### AD-1: Single resolver for preview and billing

**Decision:** All consultation preview and check-in posting use one function surface:

`resolveConsultationFee(organizationId, visitCategory, opts)` with required opts:

- `departmentId` — dept UUID **or** code/name string (existing matcher)
- `careSetting` — `opd` | `emergency` | `ipd`
- `targetPriceListId` — null for cash/STANDARD-only resolution
- `doctorId`, `skipDoctorOverride` — unchanged semantics

**New wrapper for API:** `resolveConsultationEstimate(input)` returns:

```ts
{
  unitPrice: number;
  description: string;
  serviceCode: string;           // org / catalog code on receipt
  serviceCatalogId: string | null;
  payerServiceCode: string | null;  // plan_benefits.payer_service_code
  patientDue: number;               // after cost-sharing preview (optional v1: 0 for national w/o copay)
  claimAmount: number;              // unitPrice - patientDue (insured)
  resolutionSource: 'department_map' | 'doctor_override' | 'catalog_default' | 'unpriced';
}
```

**Rationale:** Eliminates registration vs receipt drift.

---

### AD-2: Estimate API — extend, do not duplicate

**Endpoints:**

| Method | Path | When |
|--------|------|------|
| GET | `/api/platform/insurer-plans/:planId/consultation-estimate` | Registration (no patient yet) |
| GET | `/api/v1/frontdesk/patients/:patientId/consultation-estimate` | Check-in (preferred) **or** extend plan endpoint with optional `patientId` query |

**Query params (both):**

- `category` — `opd` | `emergency` | `followup` (required)
- `department` — dept code or id (optional)
- `doctorId` — optional UUID
- `followupGraceWaived` — optional boolean (check-in grace toggle)

**Auth:** Same as existing registration estimate (`withOrgAuth`); check-in route uses frontdesk auth + patient org scope.

**Implementation:** Refactor `getPlanConsultationEstimate` in `payerCatalog.service.ts` to pass `departmentId: department` into resolver; add `lookupPayerServiceCode(planId, serviceCode, serviceCatalogId)`.

---

### AD-3: Fallback order (insured) — dept before PMF

**Decision:** When `departmentId` provided and dept row found:

1. Visit category selects service field (follow-up / consult / triage rules per PRD).
2. `resolveCatalogPriceByServiceId` on **contract price list** (+ STANDARD join as today).
3. If `unitPrice > 0` → return (**do not** fall through to PMF).
4. If mapped but unpriced → try STANDARD; if still 0 → `unpriced` with catalog id preserved.

**Only when** no dept or no map:

- Use **catalog default chain** from `rcm.constants` or org billing policy config (new constant object, not React) — e.g. try `CONSULT-NEW`, then insured-specific defaults **from DB seed**, not `PMF-12-001` hardcoded in TS for UI.

**Change:** Remove insured-first `['PMF-12-001', primaryCode]` as first hop when department was supplied and map exists (even if price 0 — surface unpriced instead of silent PMF).

---

### AD-4: Frontend — one hook, shared types

**New:** `src/hooks/queries/useConsultationEstimate.ts`

- Params: `{ mode: 'plan' | 'patient', planId?, patientId?, category, department, doctorId?, enabled }`
- Query key includes **all** params.
- Used by `PatientRegister.tsx` and `PatientCheckInDialog.tsx`.

**Remove from PatientRegister:**

- `fallbackShaClaimCode`, `fallbackShaConsultTariff`
- Display `shaClaimCode` from API `payerServiceCode ?? serviceCode`

**Remove from PatientCheckInDialog:**

- Hardcoded `copayAmount = 500` for private — use API `patientDue` or mini adjudication preview endpoint (v1: extend estimate response with `patientDue` from `plan_cost_sharing` when cheap, else dedicated field from adjudication dry-run).

**Pragmatic v1 for co-pay:** Call same adjudication helper used in `addReceiptItem` with gross = unitPrice (read-only) — **or** add `patientDue` to estimate response computed server-side.

---

## 2. Module touch map

| Area | Files |
|------|--------|
| API | `backend/src/modules/payerCatalog/payerCatalog.service.ts`, `payerCatalog.controller.ts`, `payerCatalog.routes.ts`, `payerCatalog.schema.ts` |
| RCM | `backend/src/modules/rcm/shared/handlers.ts` (`resolveConsultationFee`), optional `consultEstimate.service.ts` |
| Frontdesk | New route module or extend `visits` / `patients` routes for patient-scoped estimate |
| Frontend | `PatientRegister.tsx`, `PatientCheckInDialog.tsx`, `orgPayerContracts.service.ts`, new hook |
| Tests | `payerCatalog` unit, `department-service-mapping` integration extend, frontend register/check-in tests |
| Constants | Deprecate UI use of `shaStatutoryPresets` for **runtime** estimates (keep for Payer Master seed buttons only) |

---

## 3. Data flow (mermaid)

```mermaid
flowchart LR
  subgraph UI
    REG[PatientRegister]
    CI[PatientCheckInDialog]
    HOOK[useConsultationEstimate]
  end
  subgraph API
    EST[consultation-estimate]
    RES[resolveConsultationEstimate]
  end
  subgraph Data
    DEPT[departments map]
    PL[item_prices + price_lists]
    PB[plan_benefits]
    OC[org_payer_contracts]
  end
  subgraph Bill
    VCI[visit.checked_in]
  end
  REG --> HOOK
  CI --> HOOK
  HOOK --> EST
  EST --> RES
  RES --> DEPT
  RES --> PL
  RES --> PB
  RES --> OC
  VCI --> RES
```

---

## 4. REG-FEE

No change to REG-FEE resolution logic. Registration continues `getPlanRegFeeEstimate(planId)` in parallel. Ensure consult + REG-FEE totals in UI recompute when plan changes.

---

## 5. Testing matrix (QA + automated)

| # | Plan | Dept | Visit | Expect org code | Expect payer code | Price list |
|---|------|------|-------|-----------------|-------------------|------------|
| T1 | SHA L2 | ENT mapped | OPD | ENT-Consult | SHA-ENT-CONSULT | SHA-L2 |
| T2 | SHA L2 | None | OPD | default chain | per benefit | SHA-L2 |
| T3 | SHA L2 | ENT | follow-up free | ENT-Followup or grace | mapped | 0 |
| T4 | Self-pay | ENT | OPD | ENT-Consult | — | STANDARD |
| T5 | Private | ENT | OPD | ENT-Consult | plan-specific | contract |
| T6 | SHA L2 | ENT | OPD | same at check-in receipt | same | same |

---

## 6. Rollout

- Feature flag optional: `consult_estimate_v2` env — default on in dev.
- No migration required for v1.
- Deploy: backend first (extended API backward compatible if department optional), then frontend.

---

## Approval

- [ ] Tech lead — AD-1–AD-4 accepted
- [ ] **Approved by:** ___
- [ ] **Date:** YYYY-MM-DD
