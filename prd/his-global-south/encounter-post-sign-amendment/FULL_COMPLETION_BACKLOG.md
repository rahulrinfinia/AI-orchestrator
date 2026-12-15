# Full completion backlog — encounter-post-sign-amendment

**Master plan (tasks, PRs, acceptance):** [specs/features/his-global-south/encounter-post-sign-amendment-completion-plan.md](../../../specs/features/his-global-south/encounter-post-sign-amendment-completion-plan.md)

**Scope:** All PRD **Must Have** + **Should Have** (US-1–US-11, CA-0–CA-7). **Could Have** (FHIR Provenance, nursing addendum, patient portal) is **out of v1** unless product expands scope.

**Not MVP:** Every acceptance bullet in [prd.md](./prd.md) §6 must be checkable in QA.

---

## Current baseline (before this backlog)

| Area | State |
|------|--------|
| PR stack | #80 (CA-0/1), #81 (CA-2), #82 (CA-3–7 partial) — **in_review**, not merged |
| Local branch | `feat/encounter-post-sign-amendment-ca-3-7` — **uncommitted** tranche (policy, PDF, partial CA-3/4/6, audit) |
| Hub | PRD/TD/slices **G1–G3 not formally approved**; CA-3–7 **no slice spec files** |

---

## Tranche A — Ship + stabilize (merge path)

| # | Deliverable | Closes |
|---|-------------|--------|
| A1 | Commit + push local work; CI green on #82 | — |
| A2 | Merge **#80 → #81 → #82** to `develop-l2` | CA-0, CA-1, CA-2 (core) |
| A3 | **pre-review** + **code-review** on merged stack; fix findings | Quality gate |
| A4 | Hub: approve PRD/TD/slices; fill `status.yaml` specs for CA-3–7 | G1–G3 |
| A5 | Feature report `reports/features/his-global-south/encounter-post-sign-amendment.md` | Orchestrator |

---

## Tranche B — CA-3 full (US-4, US-5)

| # | Deliverable | PRD |
|---|-------------|-----|
| B1 | Migration: `clinical_note_versions.diagnoses_snapshot` jsonb (or `encounter_note_version_diagnoses` join table) | US-4 |
| B2 | On **first sign** + **each attest**: persist dx snapshot on version row | US-4 |
| B3 | API: version detail includes dx snapshot; history UI shows **dx per version** (read-only on v1) | US-4 |
| B4 | Migration: `clinical_observations.amends_observation_id` uuid nullable FK | US-5 |
| B5 | Amend obs writes: new row + `amends_observation_id` when correcting signed-era obs (no silent UPDATE of attested rows) | US-5 |
| B6 | Amendment history / version panel: list **material obs changes** linked to amendment | US-5 |
| B7 | Amend UI: structured tabs parity (vitals/ROS/exam) beyond summary textareas — reuse workspace components where possible | US-5 |
| B8 | Unit + integration tests for dx snapshot + obs chain | CA-7 |

**Branch suggestion:** `feat/encounter-amendment-ca3-full` (stack on develop-l2 after A2).

---

## Tranche C — CA-4 full (US-6)

| # | Deliverable | PRD |
|---|-------------|-----|
| C1 | Amend mode: **full order composer** (catalog search, same as consult orders tab) with `x-amendment-id` | US-6 |
| C2 | Rx: **discontinue + new Rx** flow (not only line stop); handle non-draft Rx policy with pharmacy module | US-6 |
| C3 | Block in-place edit of completed/cancelled order lines; only cancel + new | US-6 |
| C4 | Integration tests: order create + cancel under amend audit | CA-7 |

---

## Tranche D — CA-5 full (US-7)

| # | Deliverable | PRD |
|---|-------------|-----|
| D1 | Schema: `receipts.needs_clinical_review` boolean (and/or `claim_drafts.needs_clinical_review`) + migration | US-7 |
| D2 | `encounter.amended` handler: set flag **only** when amendment diffs include billing-relevant fields (dx codes, `selected_plan_items`, diagnosis snapshot delta) — not every SOAP typo | US-7 |
| D3 | Cashier/RCM UI: surface “needs clinical review” on receipt/claim draft list | US-7 |
| D4 | Tests: amend with assessment-only change → no flag; dx change → flag set; no second consult line | CA-7 |

---

## Tranche E — CA-6 full (US-3, US-8, US-9, US-10, org policy)

| # | Deliverable | PRD |
|---|-------------|-----|
| E1 | **GET /api/platform/activity** (or org-scoped) listing `audit_events` with human `outcome_desc`, pagination, filters | US-3 |
| E2 | Wire **Activity** page to live API (replace `recentActivities` mock) | US-3 |
| E3 | Org admin UI: edit `billing_rules.clinical_amendment` (window, allow non-author) | US-8/9 |
| E4 | Version history: **original signer** vs **amended_by**; badge for **locked amend** / **other-author amend** | US-8, US-9 |
| E5 | Optional **co_sign_required** on attest when amending another author’s note (org policy) | US-9 |
| E6 | PDF/HTML: **attester display names** from `profiles`; optional org logo from org settings | US-10 |
| E7 | **Version compare** UI (section diff highlight between two selected versions) | PRD workflow 4 |

---

## Tranche F — CA-7 + US-11 (regression & embeds)

| # | Deliverable | PRD |
|---|-------------|-----|
| F1 | Include amend integration tests in **CI** (`test:all` or dedicated job) | CA-7 |
| F2 | `eventBusDomainEvents` (or equivalent): sign → one consult fee; amend → none | CA-7 |
| F3 | OpenAPI/response schema sweep for all amend routes | CA-7 |
| F4 | FE integration: `consultationWorkflow` + amend attest smoke | CA-7 |
| F5 | Test/fix: ELR **Reports & Documents** + certificates after amend (current version) | US-11 |
| F6 | E2E (optional): sign → amend → attest → PDF download | US-10, US-2 |

---

## Definition of done (feature complete)

- [ ] All **Must Have** bullets in PRD §7 checked in QA
- [ ] All **Should Have** bullets in PRD §7 checked in QA
- [ ] CA-0–CA-7 `status: merged` in [slices/status.yaml](./slices/status.yaml)
- [ ] Slice spec files exist for CA-3–CA-7 under `specs/features/his-global-south/`
- [ ] No known **Fix Required** from code-review on amendment surface
- [ ] `npm run test:all` (or CI equivalent) green on `develop-l2`

---

## Suggested calendar (after Tranche A merge)

| Week | Tranches |
|------|----------|
| 1 | B (CA-3 data + UI) |
| 2 | C + D (orders/Rx + RCM flags) |
| 3 | E (Activity, policy UI, compare, PDF polish) |
| 4 | F (CI, regression, UAT sign-off) |

Adjust after Tranche A merge and review load.

---

## Agent execution order (when user says “complete all”)

1. **Tranche A** — commit local, push, PR hygiene, merge coordination  
2. **Tranche B** — migrations + CA-3 backend/FE  
3. **Tranche C** — CA-4 UX  
4. **Tranche D** — CA-5 structured billing review  
5. **Tranche E** — CA-6 compliance surface  
6. **Tranche F** — CA-7 + US-11 hardening  

Each tranche = **one PR** (or two if size > ~800 lines), with slice spec + report updated in hub.
