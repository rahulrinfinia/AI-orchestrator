# Code review — his-global-south PR #133

| Field | Value |
|-------|--------|
| **PR** | [#133](https://github.com/apeiro-care/his-global-south/pull/133) |
| **Title** | Kenya SHA Statutory Pre-Authorization & Claims Evidence Seeding… (title still mentions clinical synonym engine) |
| **Base** | `preview` |
| **Head** | `feat/sha-claim-preauth-documents-seed` |
| **Author** | rahulrinfinia |
| **Reviewer** | AI orchestrator (HIS checklist + `his-pr-review-lessons`) |
| **Review depth** | **Targeted** (108 files, +20,341 / −405) |
| **Latest reviewed commit** | `f2a99757` — `feat(rcm): explicit statutory evidence tagging and strict server matcher` |
| **Hub spec** | `specs/features/his-global-south/statutory-evidence-explicit-tagging-plan.md` — **Approval: Approved (2026-12-02, M1)** |
| **Verdict** | **APPROVE** (no open BLOCKER/CRITICAL on reviewed scope; follow-up WARNINGs below) |

---

## Review coverage

| Area | Depth | Notes |
|------|--------|--------|
| RCM statutory matcher / evidence | **Full** | `statutoryDocumentMatcher.ts`, `statutoryRequirementKey.ts`, `statutoryClinicalAllowlist.ts`, `statutoryEvidenceFromWire.ts`, gates, gather |
| Platform uploads tagging | **Partial** | `org.controller.ts` multipart `statutoryRequirementLabel`; migration `069` |
| Claims visit documents API | **Full** | `claims.routes.ts` GET `visits/:visitId/documents`, `claims.schema.ts`, service + unit tests |
| Pre-auth detail enrichment | **Full** | `preAuthDetailStatutory.ts`, `preauthDetailResponseSchema`, route response wire-up |
| SHA seeds / migration 066 | **Partial** | Schema + COMMENT ON; not line-by-line JSON |
| FHIR supportingInfo / attachments | **Partial** | Tests spot-checked; not full bundle UI |
| HIE facility/staff (067–068) | **None** | Bundled in PR; separate product surface — defer dedicated review |
| Frontend claims/preauth UI | **Partial** | Gating relies on API lists; `ClaimsForm.tsx` size only noted |
| Integration / E2E full suite | **None** | Subset of statutory vitest only |

## Out of scope (this review)

- Full read of `sha-documents-requirements.json` and seed diff (~bulk data).
- HIE registry UX (`hieVisitAuth`, facility create HIE, practitioner qualification fields).
- Every legacy `preAuth.routes.ts` endpoint still lacking `response:` (pre-existing debt outside this PR’s diff hunk).
- GitHub Actions / `gh pr checks` (none reported for head branch at review time).

---

## Spec traceability

| Acceptance / intent | Status | Evidence |
|---------------------|--------|----------|
| Replace fuzzy FE+BE statutory matcher with explicit tagging | **Met** | FE `statutoryDocumentMatcher.ts` **removed**; BE matcher is tag / em-dash prefix / **M1 clinical allowlist** only (`statutoryDocumentMatcher.ts`) |
| Server computes `missingClaimDocuments` / `missingPreauthDocuments` | **Met** | `getVisitClaimDocuments`, `enrichPreAuthDetailWithStatutoryDocuments`, submit gates call `computeMissingStatutoryDocuments` |
| Persist statutory label on uploads | **Met** | `069_uploads_statutory_requirement_label.sql`, org upload handler |
| Hard submit gates | **Met** | `claimStatutorySubmitGate.ts`, pre-auth gate + FE uses API missing lists |
| Fastify response schemas for **new** handler fields | **Met** | `preauthDetailResponseSchema` + GET detail `response:`; visit documents schema includes `statutoryRequirementLabel`, `missingClaimDocuments` |
| SHA matrix seed on `plan_benefits` | **Met** | Migration `066`, seed modules (not re-validated row counts in this review) |

---

## CI evidence (local, PR branch, clean tree)

| Check | Result |
|-------|--------|
| `npm run lint:backend` | Pass |
| `npx tsc -b` (repo root) | Pass |
| `npm run build` (`backend/`) | Pass |
| Vitest statutory subset | Pass — matcher (11), preAuth detail (2), visit statutory (5), getVisitClaimDocuments (7), claim gate (4), sourceType (4) |
| `gh pr checks 133` | **No checks reported** on head branch |

---

## What went well

1. **Hemant thread (fuzzy matcher)** — `isStatutoryDocSatisfied` no longer uses reverse substring or category-only lab/imaging guessing for arbitrary labels; satisfaction is **deterministic** with explicit `uploads.statutory_requirement_label`, legacy filename prefix parsing, and a **narrow** clinical allowlist for generic lab/imaging matrix strings (`statutoryClinicalAllowlist.ts`).
2. **Single server source of truth** — FE deleted duplicate matcher; UI gates consume `missingClaimDocuments` / `missingPreauthDocuments` from API.
3. **PR #47 bar on changed detail route** — GET `/api/rcm/pre-authorizations/:id` now declares `preauthDetailResponseSchema` / `404` (`preAuth.routes.ts`).
4. **Migrations** — `066`, `069` include `COMMENT ON`; `069` is additive nullable column (safe rollout).
5. **Tests** — Good unit coverage around matcher, visit documents, submit gate, and pre-auth detail enrichment.

---

## Findings

### WARNING

1. **PR description and title are stale vs `f2a99757`**  
   Body still documents **frontend** `statutoryDocumentMatcher.ts`, “clinical synonym matching,” and Operative Notes → Theatre Notes examples. Implementation is **strict server matcher + explicit upload tagging** (allowlist only for enumerated generic lab/imaging labels).  
   **Action:** Update PR title/body and commit table to include `f2a99757` before merge so reviewers and release notes match shipped behavior.

2. **Mega-PR composition**  
   Statutory/SHA seeds, FHIR wire, and **HIE facility/staff** changes ship together. Raises regression risk and made this review targeted. Prefer follow-up PRs or a short “module map” in the PR body.

3. **File size limits (Part K)**  
   `ClaimsForm.tsx` (~2149 lines) and `claims.service.ts` (~917 lines) far exceed handbook limits. Not introduced entirely by this PR but grew with feature work. **Fast follow:** extract statutory checklist + upload subcomponents and visit-document service helpers.

4. **No CI signal on branch**  
   `gh pr checks 133` returned no checks. Confirm `preview` pipeline runs on the PR before merge.

5. **Pre-auth routes — remaining response gaps (legacy)**  
   This PR only adds `response:` to GET detail. Other routes in `preAuth.routes.ts` (e.g. draft PATCH, list, letter) remain body/params-only. Track as tech debt; not a regression from this diff hunk.

### SUGGESTION

1. **404 on GET pre-auth detail** — Confirm handler never returns other statuses without schema entries (e.g. 403) or extend `response` map.
2. **Hub-only smoke scripts** — `backend/scripts/smoke-visit-statutory-plan-scope.mts` / `verify-statutory-plan-scope.mts` are useful; commit or document in runbook if meant for QA.

### QUESTION

1. **HIE bundle (067–068)** — Is Kenya HIE verification required for statutory go-live on `preview`, or can it merge independently? Affects rollback story.

---

## Security checklist (reviewed paths)

| Item | OK? |
|------|-----|
| RCM read/write permissions on claims/preauth routes | Yes |
| Visit documents handler org-scoped queries | Yes (existing pattern + tests) |
| Parameterized SQL for plan_benefits resolution | Yes (`inArray` + `UPPER(TRIM(...))`) |
| PHI in logs | Not observed in reviewed statutory paths |
| Upload statutory label from client | Accepted field — trust boundary is org-authenticated upload; label sanitized server-side in matcher key helpers |
| Secrets in diff | No |

---

## Route response-schema audit (§0.1)

| File | Changed in PR? | `response:` on touched routes |
|------|----------------|--------------------------------|
| `preAuth/preAuth.routes.ts` | Yes | GET `/:id` — **added** 200/404 |
| `claims/claims.routes.ts` | No (vs preview) | GET visit documents already has 200/400/403 |

No **CRITICAL** “changed routes file without any response” for this PR’s sole routes diff.

---

## Recommendation

**Approve** for merge into `preview` after:

1. Updating PR description/title to reflect **explicit tagging + strict server matcher** (post–`f2a99757`).
2. Confirming CI green when checks attach to the PR.

Statutory remediation for review comment on fuzzy matching is **addressed in code**; remaining risk is mostly **documentation drift** and **PR size**, not core correctness of the new matcher.

---

*Generated per `docs/templates/his-pr-review-checklist.md` and `.cursor/skills/code-review/SKILL.md`.*