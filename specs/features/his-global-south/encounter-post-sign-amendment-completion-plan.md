# Completion plan: Encounter post-sign amendment (full PRD)

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Feature** | `encounter-post-sign-amendment` |
| **PRD** | [prd.md](../../../prd/his-global-south/encounter-post-sign-amendment/prd.md) |
| **Technical design** | [technical-design.md](../../../prd/his-global-south/encounter-post-sign-amendment/technical-design.md) |
| **Backlog index** | [FULL_COMPLETION_BACKLOG.md](../../../prd/his-global-south/encounter-post-sign-amendment/FULL_COMPLETION_BACKLOG.md) |
| **Scope** | All **Must Have** + **Should Have** (US-1–US-11, CA-0–CA-7). **Could Have** out of v1. |
| **Repo** | `projects/his-global-south/` |

## Executive summary

**Today (~55% full PRD acceptance):** Core amend (SOAP, versions, attest, billing event, partial dx/orders/Rx/PDF) exists on PRs **#80–#82** plus **uncommitted** work on `feat/encounter-post-sign-amendment-ca-3-7`. Nothing merged to `develop-l2` yet.

**Target (100%):** Every acceptance bullet in PRD §6 checkable in QA; CA-0–CA-7 merged; Activity live; dx/obs version integrity; structured billing review; regression in CI.

**Delivery shape:** **6 implementation phases (A→F)** after this plan is approved — each phase = **one PR** (max two if size forces split). Merge order preserved: finish open stack first, then stack on `develop-l2`.

---

## Architecture constraints (immutable — TD AD-1–AD-7)

| AD | Constraint | Plan rule |
|----|------------|-----------|
| AD-1 | Legacy sign frozen; `ENCOUNTER_LOCKED` on direct note PUT | No change to `signEncounterNote` semantics |
| AD-2 | `clinical_note_versions` + `current_note_version_id`; `clinical_notes` compat | Extend snapshots (dx) on version rows |
| AD-3 | One draft per encounter; attest → v(n+1); no signed→in_progress | Keep state machine |
| AD-4 | `encounter.signed` once; `encounter.amended` on attest | RCM listens only to amended for review |
| AD-5 | Immutable versions; optional `amends_*` chain for obs | Migration + write path in Phase B |
| AD-6 | Post-sign clinical writes only via amend header | All new routes respect lock |
| AD-7 | RBAC `clinical:encounter:amend` (+ locked / other_author) | Phase A tightens routes; Phase E adds UI policy |

---

## Current code baseline (verify before each phase)

| Capability | Location (indicative) |
|------------|------------------------|
| CA-0/1 APIs, migration 047 | `backend/.../encounterAmendment.*`, `encounters.service.ts` |
| CA-2 UI | `src/pages/consultationWorkspace/`, `encounterAmendment.service.ts` |
| CA-3–7 partial | Same branch + local: policy, PDF, panels, RCM handler, orders/Rx gates |
| Integration tests | `backend/src/__tests__/integration/encounter-amendment.integration.test.ts` (excluded from default vitest) |

---

## Phase A — Close the open stack (ship foundation)

**Goal:** All existing amend work on remote; CI green; merged to `develop-l2`.

**Branch:** `feat/encounter-post-sign-amendment-ca-3-7` → PR **#82** (stacked on #81 → #80).

### Tasks

| ID | Task | Validation |
|----|------|------------|
| A.1 | Commit + push uncommitted tranche (policy, PDF, panels, audit, pdfkit dep) | `git status` clean on branch |
| A.2 | Backend: `npm run build`; `npm run test`; fix failures | CI backend job |
| A.3 | Frontend: `npm run lint`; `npx tsc -b`; targeted vitest | CI frontend job |
| A.4 | **pre-review** skill on diff; fix conventions (arrow fns, constants, response schemas) | Report in `reports/` |
| A.5 | Merge **#80 → #81 → #82** in order; resolve conflicts | `develop-l2` contains migration 047 + amend routes |
| A.6 | Hub: mark CA-0–CA-2 **merged** in [status.yaml](../../../prd/his-global-south/encounter-post-sign-amendment/slices/status.yaml); CA-3–7 **in_review** until later phases |
| A.7 | Interim report: `reports/features/his-global-south/encounter-post-sign-amendment-phase-a.md` | Links to PRs |

### Phase A acceptance

- [ ] Doctor can sign → amend SOAP → attest → see version history on preview env built from `develop-l2`
- [ ] Direct note PUT on signed encounter returns `ENCOUNTER_LOCKED`
- [ ] `encounter.amended` fires; no second consult receipt line (existing handler tests)

**Spec files to add (hub only):** `encounter-post-sign-amendment-slice-CA-3.md` … `CA-7.md` stubs pointing to phases B–F below.

---

## Phase B — CA-3 full: Diagnoses & observations (US-4, US-5)

**Goal:** Versioned dx snapshots; observation amend chain; amend UI for structured chart data.

**Branch:** `feat/encounter-amendment-ca3-full` from `develop-l2`.

### Foundation (migration)

| ID | Task | Files |
|----|------|-------|
| B.1 | Migration `048_encounter_amendment_dx_obs.sql`: `clinical_note_versions.diagnoses_snapshot jsonb`; `clinical_observations.amends_observation_id uuid` FK self | `backend/src/db/migrations/` |
| B.2 | Update Drizzle pgschema + COMMENT ON migration script if used | `clinical-note-versions.pgschema.ts`, `clinical-observations.pgschema.ts` |

### Backend

| ID | Task | Files |
|----|------|-------|
| B.3 | On `createInitialNoteVersionOnSign` + `attestEncounterAmendment`: copy `encounter_diagnoses` into `diagnoses_snapshot` | `encounterAmendment.service.ts`, `encounters.service.ts` (sign) |
| B.4 | Version GET/list response schemas include `diagnoses_snapshot` | `encounterAmendment.schema.ts`, routes |
| B.5 | Amend obs: when signed + amend header, **insert** new row with `amends_observation_id` instead of upsert-in-place for attested-era types (define type set in constants) | `encounters.service.ts` bulk upsert |
| B.6 | Record material obs changes on `encounter_amendment_changes` with field paths | `encounterAmendment.constants.ts` audit fields |
| B.7 | API: `GET .../amendments/:id/changes` or extend list to expose obs/dx change summary for history UI | `encounterAmendment.service.ts` |

### Frontend

| ID | Task | Files |
|----|------|-------|
| B.8 | Version history: expandable **Diagnoses at this version** (read-only) | `NoteVersionHistoryPanel.tsx` |
| B.9 | Replace minimal ROS/exam textareas with reuse of workspace obs components (vitals/ROS) passing `amendmentId` | `AmendObservationsPanel.tsx`, consultation workspace components |
| B.10 | Show **observation amendments** in history from amendment changes API | New small panel or extend history |

### Tests

| ID | Task |
|----|------|
| B.11 | Unit: snapshot dx on attest; obs chain creates new row + FK |
| B.12 | Integration: attest → version 2 has different `diagnoses_snapshot`; obs amend linked |

### Phase B acceptance (PRD)

- [ ] US-4: v1 dx frozen in version history; post-amend dx on v2 snapshot
- [ ] US-5: Material obs change creates amend-linked row; visible in amendment history

---

## Phase C — CA-4 full: Orders & Rx (US-6)

**Goal:** Production-grade order/Rx correction UX under amend session.

**Branch:** `feat/encounter-amendment-ca4-full` from `develop-l2` (after B merged).

| ID | Task | Files |
|----|------|-------|
| C.1 | Embed **order composer** (catalog search, multi-item) in amend view with `x-amendment-id` | Reuse orders tab components; `ConsultationAmendView` or sub-route |
| C.2 | Rx: **Discontinue prescription** (header-level or all active lines) + **new prescription** wizard; document rules for draft vs signed Rx with pharmacy | `prescriptions.service.ts`, amend UI |
| C.3 | Confirm backend rejects in-place mutation of terminal order states without cancel+new | `orders.service.ts` guards |
| C.4 | Integration tests: order create/cancel + Rx under amend audit fields | `encounter-amendment.integration.test.ts` |

### Phase C acceptance

- [ ] US-6: Cancel wrong order + place new from amend UI; Rx correct via discontinue + new; audit links to `amendment_id`

---

## Phase D — CA-5 full: Billing review (US-7)

**Goal:** Structured “needs clinical review” when billing-relevant data changes.

**Branch:** `feat/encounter-amendment-ca5-rcm` from `develop-l2`.

| ID | Task | Files |
|----|------|-------|
| D.1 | Migration: `receipts.needs_clinical_review boolean default false`; same on `claim_drafts` if product confirms | migration + pgschema |
| D.2 | `encounterAmendment.service`: export `amendmentAffectsBilling(diffs, dxSnapshotBefore, dxSnapshotAfter)` | new helper or in service |
| D.3 | RCM handler: set flag + notes only when helper true; still never add consult line | `rcm/shared/handlers.ts` |
| D.4 | RCM/cashier UI badge on receipt list + claim draft list | frontend RCM modules |
| D.5 | Tests: typo-only amend → flag false; dx/icd change → flag true | `handlers.test.ts` + integration |

### Phase D acceptance

- [ ] US-7: All three bullets — event type, no duplicate consult, **structured** review flag when codes/dx/plan billing-relevant

---

## Phase E — CA-6 full: Compliance surface (US-3, US-8, US-9, US-10)

**Goal:** Activity feed, org policy UI, attribution, compare, PDF polish.

**Branch:** `feat/encounter-amendment-ca6-compliance` from `develop-l2`.

| ID | Task | Files |
|----|------|-------|
| E.1 | **GET `/api/platform/activity`** (org-scoped, paginated `audit_events`, filter by event_type) | new module or extend platform/org routes |
| E.2 | Wire `src/pages/activity` to API; map icons by event_type | Activity components |
| E.3 | Org settings UI: `billing_rules.clinical_amendment` (window days, allow non-author) | platform org admin |
| E.4 | Version history: show **original attested_by** vs **amended_by** (join profiles); badges: locked amend, other-author | `NoteVersionHistoryPanel`, amendment list API enrich |
| E.5 | Optional co-sign attest when org allows other-author (store on version or amendment row) | schema + attest flow if required by product |
| E.6 | PDF/HTML: profile names for attested_by; org logo if available in org record | `encounterNoteVersionsPdf.service.ts` |
| E.7 | **Compare versions** UI: pick v1 vs v2, highlight SOAP diff (reuse `computeNoteFieldDiffs` logic on FE or API) | new component |

### Phase E acceptance

- [ ] US-3: Activity page shows real “Consultation note amended …” lines
- [ ] US-8/9: Policy UI + visible attribution in history
- [ ] US-10: PDF includes names; footer when amended
- [ ] PRD workflow 4: compare versions

---

## Phase F — CA-7 + US-11: Regression & embeds

**Goal:** CI proves non-regression; ELR/certs verified.

**Branch:** `feat/encounter-amendment-ca7-regression` from `develop-l2`.

| ID | Task |
|----|------|
| F.1 | CI: run `npm run test:integration` (or dedicated workflow job) including `encounter-amendment.integration.test.ts` |
| F.2 | Add/update **event bus** test: one `encounter.signed` consult fee; `encounter.amended` adds none |
| F.3 | OpenAPI / response schema sweep for all amend + activity routes |
| F.4 | FE: extend `consultationWorkflow.test.ts` + smoke attest path |
| F.5 | Integration or e2e: after amend attest, **Reports & Documents** + certificate eligibility unchanged (US-11) |
| F.6 | Final feature report + hub `status.yaml` all slices **merged** |

### Phase F acceptance

- [ ] CA-7 checklist in TD §5 all checked
- [ ] US-11: QA script passes on preview

---

## PR & branch sequence (summary)

```text
develop-l2
  ← merge #80 (CA-0/1)
  ← merge #81 (CA-2)
  ← merge #82 + Phase A local (CA-3–7 partial)
  ← PR Phase B (CA-3 full)
  ← PR Phase C (CA-4 full)
  ← PR Phase D (CA-5)
  ← PR Phase E (CA-6)
  ← PR Phase F (CA-7)
```

**Rule:** One vertical slice per PR; each PR updates hub slice spec + `status.yaml` + short report under `reports/features/his-global-south/`.

---

## Validation commands (every PR)

```text
# Backend (projects/his-global-south/backend)
npm run build
npm run test
npm run test:integration   # required from Phase F onward; recommended from Phase B

# Frontend (projects/his-global-south)
npm run lint
npx tsc -b
npm run test -- --run src/pages/consultationWorkspace  # or targeted paths
```

---

## PRD traceability matrix (definition of done)

| Story | Phase(s) | Sign-off test |
|-------|----------|----------------|
| US-1 | A, E | Start amend blocked/allowed per policy + permission |
| US-2 | A, E | v1/v2 history; compare in E |
| US-3 | A (audit), E (Activity UI) | Activity shows amend line |
| US-4 | B | Dx snapshot per version |
| US-5 | B | Obs amend chain + history |
| US-6 | A partial, C | Full order/Rx UX |
| US-7 | A partial, D | Structured review flag |
| US-8 | A, E | Locked amend + badge |
| US-9 | A, E | Other-author policy + attribution |
| US-10 | A, E | PDF names + footer |
| US-11 | A, F | ELR/cert QA script |

---

## Estimated effort (engineering order-of-magnitude)

| Phase | Focus | Indicative size |
|-------|--------|-----------------|
| A | Ship stack | 0.5–1 day (process + CI) |
| B | Data model + CA-3 | 3–5 days |
| C | CA-4 UX | 2–4 days |
| D | CA-5 RCM | 1–2 days |
| E | CA-6 compliance UI | 3–5 days |
| F | CA-7 CI/QA | 2–3 days |

**Total:** ~2–3 weeks single developer, assuming reviews parallelized.

---

## Human QA script (final sign-off)

1. Sign OPD consult → closed view → **Amend note** → reason → edit Assessment + add dx → attest.
2. Version history shows v1 and v2; **Download PDF**; v1 dx unchanged in history.
3. Amend again: cancel lab order, place new test; discontinue Rx line, new Rx.
4. Cashier: receipt shows **needs clinical review** only when dx/code changed (not typo-only amend).
5. Admin **Activity**: readable amend entry.
6. Reports & Documents tab still loads; issue certificate if eligible.
7. Direct PUT note without amend → **409 ENCOUNTER_LOCKED**.

---

## Approval

Plans and PRDs must include this block before implement phase.

- [ ] Product — acceptance criteria match PRD §6 (Must + Should)
- [ ] Tech — AD-1–AD-7 respected; phase order accepted
- [ ] **Approved by:** ___
- [ ] **Date:** YYYY-MM-DD

**Agent rule:** Do not start **Phase B** until Phase A merged and this approval is filled. Phase A (commit/push/merge) may proceed when user explicitly requests ship work.
