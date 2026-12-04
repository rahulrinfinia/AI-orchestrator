# Feature plan: HIE emergency claim lifecycle (ECCIF) + protocol billing

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` (code in `projects/his-global-south/`) |
| **Type** | Feature — HIE integration + ED billing + claim submit |
| **Authority** | [Emergency eClaims API](https://hie-docs.dha.go.ke/eclaims/emergency), [Get / Add protocols](https://hie-docs.dha.go.ke/docs/claims/process/emergency/), [Scenario 8 — ECCIF unidentified emergency](https://hie-docs.dha.go.ke/docs/scenarios/scenario-8-eccif-emergency-unidentified) |
| **Hub doc** | Planning only — implement in app repo per slices below |
| **Out of scope** | **SHA matrix seed / `plan_benefits` cleanup** (owner); protocol codes in seed |
| **In scope** | Full DHA emergency flow per Scenario 8 + identified variant; `protocol_code` from GET only |
| **Status** | Draft (post–DHA audit revision) |

---

## 1. Problem (current codebase)

| Today | Issue |
|-------|--------|
| Fake protocol rows `SHA-01-003-01` in seed | Not gazette / not DHA `protocol_code` |
| `syncClaimLines` → `POST /claims/lines` for all visits | Emergency uses **`POST /claims/emergency/protocols`** |
| `provisionEmergencyStabilizationVisitAuth` stub | Not DHA `consent_token` |
| `KenyaShaClaimAdapter` | Requires **discharge OTP** + `syncClaimLines` + elective diagnosis rail — **wrong for ECCIF emergency submit** (Scenario 8: submit **without** patient discharge OTP) |
| No emergency APIs wired | No create / doctor consent / protocols / preview |

---

## 2. DHA target lifecycle (canonical order)

Reference: [Scenario 8 step-by-step](https://hie-docs.dha.go.ke/docs/scenarios/scenario-8-eccif-emergency-unidentified).

```text
0. Auth: POST /tenants/token (existing hie.client)
1. POST /claims/emergency
     → consent_token (response authorization_code)
     → exactly ONE intervention in interventions[] (SHA-01-*)
     → variants: identified (beneficiary_cr_id + patient otp) | unidentified (no CR/otp)
2. POST /claims/doctors (attending doctor on claim, if not fully covered by create)
3. POST /claims/doctor-consent (EMERGENCY_CLAIM_DOCTOR_APPROVAL_REQUEST) + doctor OTP approval
4. GET  /claims/emergency/protocols?intervention_code=&active=true
     → protocolCode, applicableTariff, applicableDocumentTypes
5. POST /claims/emergency/protocols (per performed protocol)
     → prefer combined multipart: diagnoses + attachments (document_type from applicableDocumentTypes)
6. (Optional) POST /claims/emergency — re-post to identify unknown patient (CR id + otp + same consent_token)
7. POST /claims/preview (consent_token)
8. POST /claims/submit
     → consent_token, invoice_number, discharge_reason
     → reason_for_unknown_patient if still unknown (SHA_UNREGISTERED | DECEASED)
     → emergency: NO patient discharge OTP on submit (per Scenario 8)
```

**Product rules (DHA):** ECCIF emergency; **submit within 24 hours**; **one intervention per emergency claim**.

**Not used on emergency protocol rail:** `POST /claims/lines`, elective `POST /claims/interventions` (intervention is set at **create**, not added via elective path).

**Non-emergency visits:** unchanged — `/claims/visit`, `/claims/lines`, elective submit with discharge OTP.

---

## 3. DHA API contracts (implement against)

| Step | Method | Path | Key request |
|------|--------|------|-------------|
| Create | POST | `/claims/emergency` | `interventions`, `mode_of_arrival`, `brought_by`, `reference_number`, practitioner ids, identified: `beneficiary_cr_id` + `otp` |
| Doctors | POST | `/claims/doctors` | `consent_token`, practitioner identification |
| Doctor consent | POST | `/claims/doctor-consent` | `consent_token`, `intervention_code`, `request_type: EMERGENCY_CLAIM_DOCTOR_APPROVAL_REQUEST`, … |
| List protocols | GET | `/claims/emergency/protocols` | `intervention_code`, `active=true` |
| Bill protocol | POST | `/claims/emergency/protocols` | `consent_token`, `protocol_code`, `intervention_code`, `unit_price`, `quantity`; multipart: `diagnoses`, `attachments` |
| Identify patient | POST | `/claims/emergency` | Same unidentified payload + `beneficiary_cr_id` + `otp` + existing `consent_token` |
| Preview | POST | `/claims/preview` | `consent_token` |
| Submit | POST | `/claims/submit` | `consent_token`, `invoice_number`, `discharge_reason`, optional `reason_for_unknown_patient`, **no `otp` for emergency path (UAT confirm identified variant)** |

**Protocol-only JSON example (minimal):**

```json
{
  "consent_token": "K5HLPJVDNV",
  "protocol_code": "<from GET protocolCode>",
  "intervention_code": "SHA-01-003",
  "unit_price": "333",
  "quantity": "1"
}
```

**Headers:** `Authorization`, `X-Facility-Id`, `X-Facility-Id-Type: fr-code`.

**GET protocols:** does **not** require `consent_token` (query only). **POST protocols** requires `consent_token`.

---

## 4. Code map

| Area | Path | Action |
|------|------|--------|
| Constants | `hieIntegration.constants.ts` | `HIE_SYNC_KIND.EMERGENCY_PROTOCOL`, `HIE_EMERGENCY_DOCTOR_CONSENT_REQUEST_TYPE`, route paths |
| Emergency claim | `claims/services/emergencyClaim.service.ts` | **New** — create + identify-unknown re-post |
| Doctor / consent | `claims/services/emergencyDoctor.service.ts` | **New** — `/claims/doctors`, `/claims/doctor-consent` |
| Protocols | `claims/services/emergencyProtocols.service.ts` | **New** — GET + POST (+ multipart helper) |
| Protocol sync | `claims/services/syncEmergencyProtocols.service.ts` | **New** — outbox → POST protocols |
| Emergency submit | `claims/services/emergencyClaimClose.service.ts` | **New** — `postEmergencyClaimPreview`, `postEmergencyClaimSubmit` (no discharge OTP) |
| Visit auth branch | `claims/visitAuth.service.ts` | ECCIF / `HIE_OPD_SCENARIO.ECCIF_EMERGENCY` → **emergency create**, not elective `/claims/visit` only |
| Adapter | `claims/adapters/kenyaShaClaim.adapter.ts` | If `EMERGENCY`: skip `syncClaimLines` + elective diagnosis path where DHA uses protocol POST; call emergency preview/submit |
| Elective close | `claims/services/claimClose.service.ts` | **Do not** use `postClaimToDha` with `otp` for `service_type === EMERGENCY` |
| Routes | `hieIntegration/claims/*.routes.ts` | create, consent status, GET protocols, identify, preview, submit |
| Outbox | `hie_claim_sync_items` | `kind: emergency_protocol` |
| FE ED | Emergency registration + billing + submit | Scenario-driven UI |
| Tests | `__tests__/emergency*.test.ts` | Mock full slice chain |

**Emergency local state:** persist `intervention_code` from create on `hie_visit_authorizations` + `hie_visit_interventions` — **do not** call elective `POST /claims/interventions` unless UAT proves required.

---

## 5. Data model

### 5.1 `hie_visit_authorizations` (extend usage)

| Field / usage | Notes |
|---------------|--------|
| `consent_token` | From DHA create (not `EMERGENCY-STAB-` stub in prod) |
| `service_type` | `EMERGENCY` |
| `raw_response` | Store create response; `initial_intervention` if returned |
| `emergency_submitted_at` | For 24h SLA |
| `patient_identified_at` | Optional — after identify re-post |

### 5.2 Outbox payload (`emergency_protocol`)

`intervention_code`, `protocol_code`, `unit_price`, `quantity`, optional `diagnosis_codes[]`, attachment refs, `multipart: true`.

### 5.3 Optional cache

`hie_emergency_protocol_cache(intervention_code, protocols_jsonb, fetched_at)` — UI speed only; POST still validates live.

### 5.4 Receipt lines

Internal hospital code optional; **required for HIE:** `intervention_code`, `dha_protocol_code`, price ≤ tariff.

**Do not** store `protocol_code` on `plan_benefits`.

---

## 6. Implementation slices (DHA order)

### Slice 1 — Emergency claim create (foundation)

**Goal:** Real `consent_token`; branch off stub.

- [ ] `emergencyClaim.service.ts`: identified + unidentified `POST /claims/emergency`
- [ ] Map ED registration → DHA body (`reference_number` = visit ref, single `interventions[]`)
- [ ] Persist `consent_token`, `service_type: EMERGENCY`, intervention on auth + `hie_visit_interventions` (local only)
- [ ] Feature flag: disable `HIE_EMERGENCY_STABILIZATION_CONSENT_PREFIX` stub when HIE emergency enabled
- [ ] **`visitAuth` / registration:** if `ECCIF_EMERGENCY`, call Slice 1 — **not** elective-only `/claims/visit` without emergency create
- [ ] Tests + route response schemas

**Done when:** UAT create returns `consent_token`; DB auth row has real token.

---

### Slice 2 — Doctor on claim + doctor consent

**Goal:** DHA Phase 3 (Scenario 8 steps 3 / 3b).

- [ ] `POST /claims/doctors` with attending practitioner from visit snapshot
- [ ] `POST /claims/doctor-consent` resend path; track consent state on auth
- [ ] FE: show pending / approved doctor consent before billing (product)
- [ ] Block protocol POST until consent approved (configurable if UAT allows earlier)

**Done when:** Doctor consent flow completes on UAT for test emergency claim.

---

### Slice 3 — GET protocols + cache + API for UI

**Goal:** DHA step 4 — after Slice 1 (POST protocols need `consent_token` from Slice 1).

- [ ] `fetchEmergencyProtocols(interventionCode)`
- [ ] `GET .../visits/:visitId/emergency-protocols?intervention_code=` (validates visit emergency auth)
- [ ] Optional cache table + TTL
- [ ] Tests

**Done when:** UI/API returns protocol list with `protocolCode` + `applicableTariff` for `SHA-01-003`.

---

### Slice 4 — Billing UI + outbox + POST protocols

**Goal:** DHA step 5.

- [ ] `HIE_SYNC_KIND.EMERGENCY_PROTOCOL`
- [ ] ED billing: pick from GET list → receipt line stores `protocol_code` + price
- [ ] `syncEmergencyProtocols.service.ts` — POST JSON or **multipart combined** when diagnoses/attachments present
- [ ] Attachment `document_type` ∈ `applicableDocumentTypes` from GET
- [ ] `syncClaimLines`: **no-op / skip** for `service_type === EMERGENCY` protocol items
- [ ] **Do not** run elective `syncEncounterDiagnoses` when diagnoses sent on protocol POST (avoid duplicate — UAT confirm)

**Done when:** Mocked/UAT protocol lines `SENT` on outbox.

---

### Slice 5 — Identify unknown patient (Scenario 8 Phase 5)

**Goal:** Optional identify before submit.

- [ ] `emergencyClaim.service.identifyUnknownPatient` — re-`POST /claims/emergency` with CR + otp + existing `consent_token`
- [ ] FE: link patient mid-visit
- [ ] Protocols already added remain (DHA note)

**Done when:** UAT identify flow succeeds; claim linked to beneficiary.

---

### Slice 6 — Preview + emergency submit

**Goal:** DHA steps 7–8; production-close.

- [ ] `postEmergencyClaimPreview(consent_token)`
- [ ] `postEmergencyClaimSubmit({ consent_token, invoice_number, discharge_reason, reason_for_unknown_patient? })` — **omit `otp`**
- [ ] `KenyaShaClaimAdapter` branch: emergency → `syncEmergencyProtocols` → preview → submit; **reject discharge OTP requirement** for emergency
- [ ] Keep elective adapter path unchanged
- [ ] 24h SLA: warn/block submit UI if `created_at` + 24h exceeded (product)

**Done when:** Scenario 8 happy path on UAT through submit; no `/claims/lines` on emergency visit.

---

### Slice 7 — Hardening + regression

- [ ] Scenario matrix: identified emergency create (CR + otp at step 1) — UAT script until DHA publishes sibling scenario doc
- [ ] Integration tests full chain (mocked)
- [ ] Docs/runbook for support

**Parallel (owner):** seed — interventions only; remove 4-part protocol `plan_benefits`.

---

## 7. Seeding (out of scope — owner)

- Packages `SHA-01`…`SHA-20`; **3-part interventions** only for A&E Protocol conditions
- Deactivate `SHA-01-003-xx` payer codes
- Hospital `LAB-EMERG-*` = internal charge only

---

## 8. Testing & UAT checklist

| # | Check |
|---|--------|
| 1 | Create emergency (unidentified) → `consent_token` |
| 2 | Doctor consent completes |
| 3 | GET protocols for chosen `SHA-01-003` |
| 4 | POST two protocols → only performed; tariff enforced |
| 5 | Combined multipart attachment types accepted |
| 6 | Identify unknown (optional path) |
| 7 | Preview returns no blocking errors |
| 8 | Submit **without** discharge OTP; `reason_for_unknown_patient` when applicable |
| 9 | Elective visit still uses `/claims/lines` + discharge OTP submit |
| 10 | Submit within 24h rule exercised in UI |
| 11 | ECCIF / `SHA-01` intervention prefix on claim |

---

## 9. Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Identified emergency submit needs otp | UAT Slice 7; branch submit body |
| Diagnosis double-post | Emergency: diagnoses on protocol POST OR `/claims/diagnoses`, not both — UAT pick one |
| Stub consent in prod | Feature flag |
| Dual rail lines + protocols | Hard EMERGENCY branch |
| 24h miss | SLA UI + reporting |
| Tariff drift vs Excel | Always show DHA `applicableTariff` |

---

## 10. Commands

```bash
cd projects/his-global-south/backend
npm run lint && npm run build && npm test
npm test -- emergency
```

---

## 11. Revision history

| Date | Change |
|------|--------|
| 2026-12-03 | Initial plan (protocol-focused) |
| 2026-12-03 | **DHA audit integrated:** slice reorder (create first), doctor consent, identify-unknown, preview, emergency submit without discharge OTP, no elective `/claims/interventions` for emergency, combined protocol POST default |
| 2026-12-03 | **Audit #2:** see §12 — entitlements/visit-auth conflict, identify OTP step, attachment dedupe, DB migrations |

---

## 12. DHA alignment audit #2 (post-revision)

**Verdict:** **Ready for implementation planning** — lifecycle, slice order, and APIs match [Scenario 8](https://hie-docs.dha.go.ke/docs/scenarios/scenario-8-eccif-emergency-unidentified) and [Emergency eClaims](https://hie-docs.dha.go.ke/eclaims/emergency). Fix **§12.2** items during Slice 1/2/5/6 (do not block approval).

### 12.1 Aligned

| Topic | Status |
|--------|--------|
| Slice order (create → doctor → GET → POST protocols → identify → preview → submit) | OK |
| One intervention per emergency claim | OK |
| `protocol_code` from GET only | OK |
| No `/claims/lines` on emergency protocol billing | OK |
| No elective `POST /claims/interventions` for emergency | OK |
| Submit without patient discharge OTP (Scenario 8) | OK (UAT for identified variant) |
| `authorization_code` → store as `consent_token` | Add explicit map in Slice 1 |
| 24h submit SLA | OK |
| Combined multipart protocol POST as default | OK |

### 12.2 Remaining gaps (add to slices)

| ID | Gap | DHA / code reality | Action |
|----|-----|-------------------|--------|
| A | **ED still uses `/claims/visit`** | `visitAuth.service.ts` sets `EMERGENCY` but calls `hiePost('/claims/visit', …)` not `/claims/emergency` | Slice 1: **replace** this path when `ECCIF_EMERGENCY` / emergency registration — do not dual-run both |
| B | **`ensureVisitEntitlementsForAuth` on emergency** | Elective bootstrap after visit auth may not match ECCIF protocol FFS | Slice 1: document **skip or slim entitlements** for emergency create path; UAT |
| C | **Identify patient OTP** | Scenario 8 step 7: `POST /claims/otp` before re-create | Slice 5: add **send patient OTP** + `POST /claims/otp` before identify re-post |
| D | **Create vs doctors** | Create body includes practitioner; Scenario also has `POST /claims/doctors` | Slice 2: UAT whether create alone suffices; call `/claims/doctors` only if required |
| E | **`syncPendingClaimAttachments`** | Adapter today syncs attachments separately | Slice 4/6: if multipart protocol POST carries files, **skip** duplicate attachment sync for emergency |
| F | **`KenyaShaClaimAdapter` ICD-11 gate** | Submit throws if `syncEncounterDiagnoses` empty | Slice 6: emergency branch **skip elective diagnosis sync**; require ICD on protocol POST or preview rules per UAT |
| G | **DB columns** | `emergency_submitted_at`, `patient_identified_at` in §5.1 | Add migration task to Slice 1 or 6 |
| H | **RCM submit entry** | Cashier uses `/api/rcm/claims/submit` | Slice 6: branch **RCM** layer to allow emergency submit **without** `dischargeOtp` when `EMERGENCY` |
| I | **Enum mapping** | `mode_of_arrival`, `brought_by` required enums on create | Slice 1: map from ED registration constants (no magic strings) |
| J | **Identified emergency scenario doc** | DHA Scenario 7 URL 404 | Slice 7 UAT script covers identified create with `beneficiary_cr_id` + `otp` at step 1 |

### 12.3 Not required (optional / later)

- `DELETE /claims/doctors` — only if product supports doctor swap mid-claim  
- Separate **Scenario 7** doc — until published, Scenario 8 + UAT matrix is enough  

---

## Approval

| Field | Value |
|-------|--------|
| **Status** | Draft |
| **Approver** | — |
| **Date** | — |
| **Start slice** | **Slice 1** (emergency claim create) |

**Implement:** `implement-slice` in `projects/his-global-south` after approval. Seeding tracked separately by owner.