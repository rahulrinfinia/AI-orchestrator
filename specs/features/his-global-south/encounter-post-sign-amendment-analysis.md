# Analysis: Post-sign encounter amendment (full-fledged)

**Project:** `his-global-south`  
**Status:** Analysis only — no application code in this document  
**Date:** 2026-09-25  
**Goal:** Allow doctors to correct signed consultations with **international-standard** audit integrity, **without breaking** existing sign, billing, orchestration, or read-only UX.

---

## 1. Requirement (product)

After **finalize / sign** (`POST /api/clinical/encounters/:id/notes/sign`):

- Doctor gets an explicit **Amend consultation** path (not silent edit).
- **Original signed content is preserved** (immutable snapshot).
- Every change is **audited**: who, when, **reason**, what changed (before/after or version diff).
- Scope is **full-fledged** (not MVP-only SOAP): note, diagnoses, structured observations, and governed post-sign actions for orders/Rx/plan/billing hooks.

---

## 2. International standards alignment (design constraints)

These are the norms the implementation should satisfy (not optional for “full-fledged”):

| Standard / framework | What it requires | How we map it |
|----------------------|------------------|---------------|
| **HL7 FHIR R4** `Composition.status` | `preliminary` → `final` → **`amended`** / `entered-in-error`; do not destroy prior legal content | Note **versions**; v1 stays `final`; amendments are new versions or linked addenda with `relatesTo` semantics |
| **HL7 FHIR** Provenance | Agent, activity, entity, reason on record changes | `encounter_amendments` + optional Provenance-style JSON for exports |
| **ISO 27789** (EHR audit trails) | User identification, timestamp, action, object | Amendment session + field diffs + org Activity feed |
| **IHE / common EHR practice** | Addendum with attribution; original note readable | UI timeline: Version 1 (signed) + Amendment n |
| **Medico-legal (global)** | No backdating signature; corrections documented | Freeze `signed_at` / `signed_by` on **version 1**; each amendment has `attested_at` / `attested_by` |
| **Billing integrity** | Clinical amend ≠ silent claim rewrite | New event **`encounter.amended`**; RCM **adjustment / review queue**, not re-fire `encounter.signed` blindly |

Reference pattern **already in this codebase:** radiology report amendment (`amends_report_id`, original never overwritten) — consultation amendment should mirror this architecture.

---

## 3. Current system behaviour (baseline — must not regress)

### 3.1 Sign / finalize flow

| Step | Behaviour |
|------|-----------|
| API | `POST /api/clinical/encounters/:id/notes/sign` (`CLINICAL_ENCOUNTERS_SIGN`) |
| Service | `signEncounterNote` → `upsertNote` → sets `clinical_notes.is_signed = true`, `signed_at`, transitions encounter → **`signed`** |
| Status matrix | `encounterStatus.ts`: `in_progress` / `awaiting_results` → `signed` → **`locked`** only; **no return to `in_progress`** |
| UI | `consultationWorkspace/index.tsx`: if `clinicalNoteSigned` (`signed`/`locked`) → **`ConsultationClosedView`** (read-only); navigates to `?readOnly=true` |

### 3.2 Locks today

| Write path | After sign |
|------------|------------|
| `upsertNote` / PUT notes | **409 `ENCOUNTER_LOCKED`** if `is_signed` |
| `updateEncounter` with SOAP fields | **409 `ENCOUNTER_LOCKED`** |
| `signEncounterNote` again | **409** already signed |
| `createEncounterDiagnosis` / DELETE diagnosis | **No lock** (gap) |
| `bulkUpsertEncounterObservations` / vitals | **No lock** (gap) |
| `PATCH /encounters/:id` (`patchEncounter`) | **Can set `status` directly** without `transitionEncounterStatus` (gap / risk) |

### 3.3 Downstream effects on sign (must remain idempotent)

| Consumer | Event | Effect |
|----------|-------|--------|
| RCM | `encounter.signed` | Consultation **receipt line** (idempotent: skip if visit already has consultation item or same `source_id`) |
| Orchestration | `encounter.signed` | Prescription fallback via `ensurePrescriptionAfterEncounterSigned` |
| Clinical bus | `CLINICAL_EVENT.ENCOUNTER_SIGNED` | Referrals, follow-up, procedures sweep, justified codes in sign payload |
| Frontend | `runPostSign` / PostSign modal | Pre-auth drafts, prescription summary |

**Critical non-breaking rule:** Amendment **must not** re-emit `encounter.signed` in a way that duplicates consult charges or prescriptions. Use **`encounter.amended`** with explicit RCM rules.

### 3.4 Tests that encode current contract

- `consultationWorkflow.test.ts` — expects **ENCOUNTER_LOCKED** on second sign / locked upsert  
- `eventBusDomainEvents.test.ts` — **`encounter.signed`** payload and billing split  
- `patternSuggestionAcceptances.test.ts` — sign idempotency expectations  
- Integration tests assume **one signed snapshot** per encounter note row  

Any amendment feature must **add** tests; existing tests must **pass unchanged** unless explicitly migrating contract (with approval).

---

## 4. Gaps vs desired full-fledged product

1. **No note versioning** — single `clinical_notes` row; sign is one-way flag.  
2. **No amendment audit table** — only `updated_at` on note (insufficient for legal audit).  
3. **Inconsistent lock** — diagnoses/observations editable after sign without audit.  
4. **`patchEncounter` bypass** — status changes without state machine (should be hardened in same programme).  
5. **UI** — no amend mode; signed = full workspace block.  
6. **Billing** — no clinical-amendment → claim review linkage.

Full-fledged delivery **closes gaps 1–6** deliberately; does not “open” raw PUT notes on signed rows.

---

## 5. Target architecture (additive, non-breaking)

### 5.1 Principle: new paths, frozen old contracts

| Keep unchanged | Add new |
|----------------|---------|
| `notes/sign` first-time sign | `POST .../amendments` → draft → `POST .../amendments/:id/attest` |
| `ENCOUNTER_LOCKED` on direct `upsertNote` when signed | Amend writes only through amendment service |
| `encounter.signed` listeners & idempotency | `encounter.amended` listeners |
| GET encounter default for legacy clients | `?include=noteVersions` or sub-resource `/notes/versions` |

### 5.2 Data model (proposed)

- **`clinical_note_versions`** — immutable snapshots (SOAP, plan items, narrative, confidence, `version_number`, `supersedes_version_id`, `attested_by`, `attested_at`, `amendment_reason_code`, `amendment_reason_text`).  
- **`encounter_amendments`** — session wrapper (status: `draft` | `attested` | `cancelled`, links to version ids).  
- **`encounter_amendment_changes`** — optional normalized diffs `{ field_path, old_value, new_value }`.  
- **`encounter_diagnosis_amendments`** — link dx changes to `amendment_id` (or store dx snapshot per version).  
- **`encounters`** — `current_note_version_id`, `amendment_count`, `last_amended_at` (nullable; backfill v1 from current note on migration).  

**Do not** remove `clinical_notes.is_signed` in v1 of feature — keep for backward compatibility; version table becomes source of truth for display.

### 5.3 Status model

Recommended (minimal break to enum):

- Encounter stays **`signed`** after amendment (optionally sub-state via `amendment_count > 0` or `has_amendments` flag).  
- Optional: `signed` → `locked` when visit **completed** / checkout (admin lock).  
- **`locked`**: amend only with **`clinical:encounter:amend:locked`** or supervisor break-glass.

Do **not** reintroduce `signed` → `in_progress` for the whole workspace (confuses billing and visit queues); use **amendment draft mode** instead.

### 5.4 Full scope (amendable domains)

| Domain | Full-fledged behaviour |
|--------|------------------------|
| SOAP + manual narrative + ambient transcript | Versioned; diff in audit |
| Selected plan items (JSON) | Versioned with note |
| Diagnoses | Snapshot per version; soft-supersede; no hard delete of historical dx on signed encounter |
| Observations / vitals / exam | Amendment chain (new row or `amends_observation_id`); align with lab/radiology amend philosophy |
| Orders | No in-place edit; **cancel + reason + new order** logged under amendment session |
| Prescriptions | Discontinue + new Rx; link to amendment id |
| Justified codes | Re-run or append on attest; store delta |
| Visit plan (referral/follow-up from sign sweep) | New events or supersede with audit |
| Certificates / read-only embeds | Read **current version**; PDF shows all versions |

### 5.5 RBAC & org policy

- New permissions: `clinical:encounter:amend`, optional `clinical:encounter:amend:locked`, `clinical:encounter:amend:other_author`.  
- Org settings: amendment window (hours), require reason, require co-sign if not original signer, block if claim submitted (or flag for RCM review).

### 5.6 Events

| Event | Purpose |
|-------|---------|
| `encounter.amended` | Activity feed, RCM review, analytics |
| **Not** duplicate `encounter.signed` | Preserves consult fee idempotency |

RCM handler for `encounter.amended`: if diagnosis/codes affecting claim → `needs_clinical_review` on draft/submitted claim; **no automatic second consult line**.

---

## 6. Regression matrix (existing functionality)

| Area | Risk if done wrong | Mitigation |
|------|-------------------|------------|
| First sign | Broken or double charge | Do not change `signEncounterNote` success path; amend is separate API |
| Read-only chart | Accidental edit | Keep `ENCOUNTER_LOCKED` on legacy PUT; amend only via new routes |
| Post-sign lab/rad tab (ELR) | Broken embed | Signed encounter views read **current version** + orders unchanged |
| Pharmacy / FLMIS | Duplicate Rx | Do not re-run full sign sweep; Rx changes via existing discontinue/create |
| Claims / receipts | Duplicate consult | Never emit `encounter.signed` on amend; idempotent guards stay |
| Nurse read-only consultation | Broken | Amend button only for roles with amend permission |
| `patchEncounter` status hack | Worse integrity | Harden PATCH to use `transitionEncounterStatus` (separate hardening slice) |
| Diagnosis API today | Silent post-sign edits | Route post-sign dx changes through amendment only |

---

## 7. API surface (new only — existing routes unchanged)

| Method | Path | Role |
|--------|------|------|
| POST | `/api/clinical/encounters/:id/amendments` | Start draft (reason required) |
| GET | `/api/clinical/encounters/:id/amendments` | List sessions |
| GET | `/api/clinical/encounters/:id/notes/versions` | All versions |
| GET | `/api/clinical/encounters/:id/notes/versions/:versionId` | One snapshot |
| PUT | `/api/clinical/encounters/:id/amendments/:aid` | Save draft content |
| POST | `/api/clinical/encounters/:id/amendments/:aid/attest` | Publish version n+1 |
| POST | `/api/clinical/encounters/:id/amendments/:aid/cancel` | Discard draft |
| POST | `/api/clinical/encounters/:id/amendments/:aid/order-corrections` | Cancel/new order with audit |

Response schemas required (Fastify) for all success/error codes per HIS review lessons.

---

## 8. UI (additive)

- **ConsultationClosedView:** “Amend consultation” + “Amendment history”.  
- **Amend mode:** banner, reason captured upfront, same tabs but saves to **draft amendment** only.  
- **Attest amendment:** mirrors sign UX (confirmation).  
- **Timeline:** v1 original sign + v2+ amendments with diff highlights.  
- **Print/legal PDF:** all versions + amendment reasons (international discharge summary practice).

Default after sign for users **without** amend permission: **unchanged** (read-only).

---

## 9. Suggested delivery slices (implementation phase — after PRD approval)

| ID | Scope |
|----|--------|
| CA-0 | Harden `patchEncounter` + lock diagnosis/observation writes when signed (parity until amend API exists) |
| CA-1 | Migrations + version model + amend draft/attest APIs |
| CA-2 | UI amend mode + history (consultation workspace) |
| CA-3 | Diagnosis & observation amendment chains + diffs |
| CA-4 | Order/Rx correction flows under amendment |
| CA-5 | `encounter.amended` + RCM review flags |
| CA-6 | Activity/RBAC/org policies + PDF |
| CA-7 | Contract + integration tests; regression suite for sign/billing |

---

## 10. Approval gates (orchestrator)

Before code in `projects/his-global-south`:

1. **Human approves** this analysis → PRD (`prd/his-global-south/encounter-post-sign-amendment/prd.md`).  
2. **Human approves** technical design (tables, events, non-breaking contract).  
3. **Human approves** slices → per-slice plans → implement.

---

## 11. Summary

| Question | Answer |
|----------|--------|
| Is post-sign amend internationally acceptable? | **Yes**, as **amendment with audit**, not overwrite |
| Does current app support it? | **No** — by design (lock) |
| Can we add full-fledged without breaking sign/billing? | **Yes**, if **additive APIs + versioning + `encounter.amended`**; keep `ENCOUNTER_LOCKED` on legacy write paths |
| In-repo precedent | Radiology **`amends_report_id`** amendment chain |

**No application code changes are included in this analysis document.**
