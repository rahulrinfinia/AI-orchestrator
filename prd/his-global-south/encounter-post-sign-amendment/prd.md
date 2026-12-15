# PRD: Post-sign encounter amendment (consultation)

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Feature key** | `encounter-post-sign-amendment` |
| **Product** | flowMD |
| **Version** | **1.0 draft** |
| **Date** | 2026-09-25 |
| **Status** | Draft — **Gate G1 pending** (product + clinical + compliance review) |
| **Related** | [Analysis](../../../specs/features/his-global-south/encounter-post-sign-amendment-analysis.md) · [Encounter lab/radiology reports PRD](../encounter-lab-radiology-reports/prd.md) · [Radiology report entry PRD](../radiology-report-entry/prd.md) (amendment precedent) |
| **Depends on** | Existing consultation sign flow (`POST .../notes/sign`); encounter read-only chart |
| **Blocks** | None |

---

## 1. Summary

After a doctor **signs / finalizes** an OPD consultation, the clinical note is **immutable** today: the UI becomes read-only and direct API writes return **`ENCOUNTER_LOCKED`**. That protects billing and medico-legal integrity but blocks legitimate corrections (typos, late diagnosis refinement, coding fixes) unless staff work outside the system.

This feature adds **full-fledged post-sign amendment**: an explicit **Amend consultation** workflow with **versioned note content**, **mandatory reason**, **field-level audit**, governed changes to diagnoses and structured chart data, and **cancel/new** patterns for orders and prescriptions—aligned with **HL7 FHIR amended documentation** practice and the product’s existing **radiology report amendment** model (`amends_report_id`, original never overwritten).

**Non-negotiable:** First-time sign, **`encounter.signed`** billing idempotency, pharmacy post-sign orchestration, and read-only behaviour for users **without** amend permission remain **unchanged**. Amendments use **new APIs and `encounter.amended`**; they do **not** re-fire `encounter.signed` or allow silent overwrite of the original signed snapshot.

---

## 2. Background & problem

| Symptom | Root cause |
|---------|------------|
| Doctor cannot fix SOAP after sign | `clinical_notes.is_signed` blocks `upsertNote` / SOAP on `updateEncounter` |
| No audit of “what changed” | Single note row; only `updated_at`, no version history |
| Inconsistent integrity | Diagnoses and observations can still change after sign **without** amendment audit (gap) |
| User expectation vs product | Hospitals expect **addendum/amendment** with trail; app only offers read-only chart |
| Billing fear of double charge | Team avoids loosening lock without a governed amend path |

**Current sign contract (must not regress):**

- `signEncounterNote` → status **`signed`**, emits **`encounter.signed`** (RCM consult line, orchestration Rx fallback, clinical event sweep).
- Consultation workspace navigates to **`?readOnly=true`** when note is signed.
- Tests expect **`ENCOUNTER_LOCKED`** on duplicate sign / direct note edit.

---

## 3. Goals & success metrics

| Goal | Metric | Target |
|------|--------|--------|
| Authorized doctor can amend signed consultation with reason | Amend draft → attest → new version visible | 100% QA on happy path |
| Original signed content preserved | Version 1 readable; never overwritten in DB | 100%; audit review |
| Full audit trail | Every attested amendment stores who, when, reason, diffs | 100% of attest events |
| No duplicate consultation billing on amend | No second consult receipt line from amend | CI + manual RCM check |
| No regression on first sign | Existing sign + `eventBusDomainEvents` tests green | CI green |
| Standards alignment | FHIR-style final → amended; ISO-style audit fields | Clinical/compliance sign-off |
| Locked encounter policy | Org-configurable window + supervisor amend on `locked` | Config tested |

---

## 4. User personas

- **Attending / consulting doctor (OPD)** — primary amender; corrects own signed note.
- **Supervisor / HOD** — amends another doctor’s note or **`locked`** encounter (policy permitting).
- **Nurse / front desk** — **no** SOAP amend; continues read-only consultation view unless future nursing addendum (out of scope v1).
- **Hospital admin / compliance** — configures amendment window, reviews Activity / amendment history.
- **Billing / RCM staff** — sees **`needs_clinical_review`** when amend affects claim-relevant data (no silent claim rewrite).

---

## 5. User workflows

### Workflow 1: Amend signed consultation (primary)

**Trigger:** Doctor opens signed/read-only consultation and needs a clinical correction.  
**Persona:** Doctor (with `clinical:encounter:amend`)

1. Open consultation chart (signed or read-only).
2. Click **Amend consultation** (hidden if no permission or policy blocks).
3. Enter **mandatory reason** (code + text): e.g. coding correction, clinical correction, typo.
4. Enter **amendment draft** — same workspace sections (SOAP, plan items, diagnoses, relevant observations) scoped to draft; banner shows *original signed content preserved*.
5. Save draft (autosave optional; does not affect legal record until attest).
6. **Attest amendment** — confirm; system creates **version n+1**, stores diffs, emits **`encounter.amended`**.
7. Chart shows **current version** for care + **Amendment history** timeline (v1 + amendments).

**Data requirements:**

| Step | Data | Source |
|------|------|--------|
| Original snapshot | SOAP, plan items, dx list at sign | Version 1 from migration/backfill or first attest |
| Draft | Working copy | Amendment draft API |
| Attested version | Immutable snapshot + metadata | `clinical_note_versions`, `encounter_amendments` |
| Audit | Field diffs, reason, actors | `encounter_amendment_changes`, Activity feed |

### Workflow 2: Correct orders after sign (not in-place edit)

**Trigger:** Wrong lab/rad ordered at sign; doctor needs correction after sign.  
**Persona:** Doctor

1. Start or continue amendment session (Workflow 1).
2. From **Order corrections**: **cancel** incorrect order with reason → **place new order** (existing order APIs).
3. Actions linked to `amendment_id` in audit log; original order rows preserved (cancelled state).

### Workflow 3: Correct prescription after sign

**Trigger:** Dose/error after sign.  
**Persona:** Doctor

1. Within amendment context (or linked post-sign Rx flow): **discontinue** prior Rx line + **new prescription** (existing Rx modules).
2. Do **not** re-run full `signEncounterNote` sweep; no duplicate Rx from `encounter.signed`.

### Workflow 4: View amendment history (compliance)

**Trigger:** Audit, medico-legal request, peer review.  
**Persona:** Doctor, admin (read)

1. Open **Amendment history** on encounter.
2. View version list: signer, attester, timestamps, reasons.
3. Compare versions (section diff highlight).
4. Print / export PDF including **all versions and amendment reasons** (legal chart copy).

### Workflow 5: Billing review after amend

**Trigger:** Amendment attested; diagnosis or service codes affecting claim changed.  
**Persona:** RCM (system + human)

1. System sets claim/receipt **clinical review** flag via **`encounter.amended`** handler rules.
2. Biller reviews; manual adjust / supplemental claim as per hospital process (no automatic silent rewrite in v1).

---

## 6. User stories

### US-1: Start amendment on signed encounter

**As a** doctor, **I want** to start an amendment on a signed consultation with a documented reason **so that** corrections are authorized and auditable.

**Acceptance criteria:**

- [ ] **Amend consultation** visible only with amend permission and when policy allows (window, lock level).
- [ ] Reason code + text required before draft editing.
- [ ] Direct PUT note on signed encounter still returns **`ENCOUNTER_LOCKED`** (legacy path unchanged).

**Priority:** Must Have

### US-2: Versioned clinical note (no overwrite)

**As a** doctor, **I want** my first signed note preserved while a new amended version becomes current **so that** medico-legal record matches international EHR practice.

**Acceptance criteria:**

- [ ] Version 1 retains original `signed_at` / signer attribution (frozen).
- [ ] Each attested amendment creates a new immutable version; prior versions readable.
- [ ] UI defaults to **current version**; history shows all versions.

**Priority:** Must Have

### US-3: Field-level audit trail

**As a** hospital compliance officer, **I want** who changed what and why **so that** audits satisfy ISO-style EHR audit expectations.

**Acceptance criteria:**

- [ ] Attest stores actor, timestamp, reason, and section/field diffs (SOAP, plan items, narrative).
- [ ] Amendment events appear on org **Activity** feed (human-readable summary).

**Priority:** Must Have

### US-4: Amend diagnoses under amendment session

**As a** doctor, **I want** to add or correct diagnoses after sign within an amendment **so that** the problem list and coding match the attested note.

**Acceptance criteria:**

- [ ] Post-sign diagnosis changes outside an active amendment draft are **blocked** (closes current gap).
- [ ] Diagnosis snapshot per note version; historical dx on v1 unchanged in history view.

**Priority:** Must Have

### US-5: Amend structured observations / vitals (governed)

**As a** doctor, **I want** to correct exam/vital documentation after sign via amendment **so that** structured chart matches amended narrative.

**Acceptance criteria:**

- [ ] Observation changes use amend chain (new row or amend link), not silent update of signed-era rows without audit.
- [ ] Diff or amend reference visible in history for material changes.

**Priority:** Must Have

### US-6: Order and Rx correction (cancel/new)

**As a** doctor, **I want** to cancel wrong orders and issue corrected orders/Rx after sign **so that** clinical actions stay accurate without editing history silently.

**Acceptance criteria:**

- [ ] No in-place edit of completed/signed-era order lines; cancel + new with reason.
- [ ] Amendment audit links order cancel/create to amendment session.

**Priority:** Must Have

### US-7: Billing integrity on amend

**As a** billing lead, **I want** amendments not to duplicate consultation charges **so that** revenue integrity is maintained.

**Acceptance criteria:**

- [ ] Attest amendment emits **`encounter.amended`**, not **`encounter.signed`**.
- [ ] RCM handler does **not** add a second consultation line for the same visit/encounter source.
- [ ] Claim-relevant changes set **needs clinical review** (or equivalent flag) for staff follow-up.

**Priority:** Must Have

### US-8: Amend locked encounter (supervisor)

**As a** medical director, **I want** to amend a **locked** encounter with elevated permission **so that** rare corrections remain possible with stronger audit.

**Acceptance criteria:**

- [ ] `locked` encounters block standard amend unless `clinical:encounter:amend:locked` (or break-glass policy).
- [ ] Supervisor amend requires reason + appears distinctly in history.

**Priority:** Should Have

### US-9: Amend another author’s note (policy)

**As a** HOD, **I want** to amend a colleague’s signed note when policy allows **so that** coverage corrections can occur with co-sign attribution.

**Acceptance criteria:**

- [ ] Org setting: allow / deny amend by non-original signer.
- [ ] If allowed, attestation records **amended_by** vs **original_signed_by**; optional co-sign flag.

**Priority:** Should Have

### US-10: Legal PDF / print with full history

**As a** doctor, **I want** printed consultation record to include amendments and reasons **so that** discharge/legal copies are complete.

**Acceptance criteria:**

- [ ] Print/PDF includes version 1 + amendments with timestamps, authors, reasons.
- [ ] Footer indicates document contains post-sign amendments when applicable.

**Priority:** Should Have

### US-11: Read-only embeds use current version

**As a** doctor, **I want** signed encounter **Reports & Documents** and certificates to reflect **current** clinical context **so that** post-amend chart is coherent.

**Acceptance criteria:**

- [ ] ELR tab and certificate eligibility use current encounter/note version metadata (no regression to report viewing).
- [ ] Lab/rad **results** still governed by release workflow—not rewritten by note amend.

**Priority:** Must Have

---

## 7. Requirements summary

### Must Have

- Amendment session: draft → attest → cancel.
- `clinical_note_versions` + `encounter_amendments` + diff/audit storage.
- Mandatory amendment reason (code + text).
- New REST APIs only; **`ENCOUNTER_LOCKED`** preserved on legacy write paths.
- **`encounter.amended`** event; **no** duplicate consult billing from amend.
- UI: Amend button, amend mode, history timeline on signed chart.
- Block un audited post-sign dx/observation writes (align with amendment).
- RBAC: `clinical:encounter:amend` minimum.
- Regression: existing sign, billing, consultation read-only tests pass.

### Should Have

- Org policies: time window, non-author amend, locked amend.
- RCM clinical review flag on claim-affecting diffs.
- Order/Rx correction UX under amendment.
- Activity feed entries.
- Print/PDF all versions.

### Could Have (later)

- FHIR Provenance export bundle.
- Nursing addendum note type (separate from physician amend).
- Patient portal “record amended” notification.

---

## 8. Scope

### In scope

- OPD / emergency **consultation encounters** using `signEncounterNote` flow.
- Full note versioning and amendment audit (SOAP, narrative, plan items, diagnoses, material observations).
- Governed post-sign order cancel/new and Rx discontinue/new linked to amendment.
- **`encounter.amended`** + RCM review hooks.
- Consultation workspace + signed/read-only chart UX.
- Hardening **`patchEncounter`** status updates via state machine (integrity slice).
- Backfill version 1 from existing signed notes on migration.
- Integration and contract tests for amend + sign regression.

### Out of scope

- Reopening encounter to **`in_progress`** for whole workspace (use amend draft mode instead).
- Silent overwrite of version 1 or changing original `signed_at` / `signed_by`.
- Re-emitting **`encounter.signed`** on amend.
- IPD inpatient daily note amendment (separate PRD unless same module reused later).
- Lab/radiology **result** amendment (already covered by diagnostic/radiology PRDs).
- Automatic claim resubmission to payer APIs (human/process step in v1).
- AI auto-rewrite of signed note without human attest.

---

## 9. Edge cases

| Case | Expected behaviour |
|------|---------------------|
| Second amend on same encounter | Creates version 3, 4, …; all history retained |
| Draft abandoned | Cancel amendment; no new version; v1/current unchanged |
| Amend while visit still open vs visit completed | Allowed per org window; **`locked`** needs elevated permission |
| Claim already submitted | Amend allowed clinically; billing flagged for review; no auto payer void |
| Two users open amend draft | Last-write-wins or lock on draft session (TBD in technical design)—must not corrupt attested versions |
| Partial autosave on draft | Only attest publishes legal version |
| Nurse opens signed consult | Read-only unchanged; no Amend button |
| ELR: result pending approval | Unchanged; note amend does not release lab/rad results |
| Original signer left hospital | Supervisor amend per policy |
| Encounter with no note row yet | Amend N/A; sign path unchanged |

---

## 10. Design references

- No Figma yet.
- UX reference: radiology amend workflow; consultation `ConsultationClosedView` / read-only workspace.
- Analysis: [encounter-post-sign-amendment-analysis.md](../../../specs/features/his-global-south/encounter-post-sign-amendment-analysis.md)

---

## 11. Open questions (resolve at G1 / technical design)

1. **Draft concurrency:** pessimistic lock on amendment session vs optimistic with conflict UI?
2. **Co-sign:** required for all non-author amends or org toggle only?
3. **Default amendment window:** unlimited vs 72h vs same-day only?
4. **Justified codes on amend:** full re-run vs delta append only?
5. **Certificates already issued:** re-issue only, or block amend if certificate printed?

---

## 12. Success criteria for Gate G1 exit

- [ ] Clinical lead accepts amendment/addendum model (not raw edit).
- [ ] Compliance accepts audit fields (reason, diff, immutable v1).
- [ ] RCM accepts `encounter.amended` vs `encounter.signed` split.
- [ ] Engineering confirms non-breaking contract with existing sign/billing tests.

---

## Approval

Plans and PRDs must include this block before implement phase.

- [ ] Product — acceptance criteria match intended UX and personas
- [ ] Clinical — amendment scope matches hospital medico-legal policy
- [ ] Tech — non-breaking sign/billing contract acknowledged; ready for technical design
- [ ] **Approved by:** ___
- [ ] **Date:** YYYY-MM-DD

**Agent rule:** Do not implement until all boxes are checked and approver name is filled.
