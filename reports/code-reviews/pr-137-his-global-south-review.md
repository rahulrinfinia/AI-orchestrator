# Code review — his-global-south PR #137

| Field | Value |
|-------|--------|
| **PR** | [#137](https://github.com/apeiro-care/his-global-south/pull/137) |
| **Title** | `HIE pre-auth, visit package resolution, and consultPreauthPayer` |
| **Author** | `hemantinfinia` |
| **Base / Head** | `preview` ← `hie-preauth-implementation` (head `7b8a0763`, 12 commits) |
| **Diff scope** | `173 files changed, +10,297 / −2,019` (PR body still says "~107 files") |
| **Review depth** | `targeted` (>80 files; >150 files → split recommended per `docs/conventions/pr-review/guide.md`) |
| **Review standard** | `docs/conventions/pr-review/checklist.md` + `guide.md`, `.agents/rules/backend-coding-rules.md`, `.cursor/rules/his-implement-before-code.mdc`, `his-match-ci-before-done.mdc`, `schema-comments.mdc`, `docs/conventions/billing-foundation-specs-2026-10-14.md`, repo `AGENTS.md` (arrow functions) |
| **Reviewed date** | `2026-12-09` |
| **Verdict** | **REQUEST CHANGES** — `0` BLOCKER, `4` CRITICAL, `21` WARNING (second pass added `C-4`, `W-15`–`W-21`); 22 of the 52 posted comments concern pre-existing code and are marked as such |

> Nothing was posted to GitHub. This file is local only.

---

## Review coverage

| Area | Depth | Notes |
|------|-------|-------|
| Backend routes / schemas (`claims`, `scenarios`, `catalogs`, `rcm/preAuth`) | **Full** | Every changed `*.routes.ts` diff read; response schemas verified on the two **new** routes |
| Migrations `055`, `065`–`067` | **Full** | Read in full; numbering checked against `preview` and PR #136 |
| `visitPackageResolution.helper.ts` (new, 210 lines) | **Full** | Read in full |
| `visitAuth.service.ts` (+657/−132) | **Full for the new flow** | `loadDepartmentPackageCandidates`, `resolveVisitPackageOptions`, `resolveVisitPackageFromEntitlements`, `sendVisitOtp`, `startVisitAuthorization` (lines 608–~870) and the start of `getVisitAuthorization` read line by line; the remaining ~600 lines (adding interventions, retire, discharge) not read |
| `visitEntitlements.service.ts` | **Targeted** | `savePreVisitSubBenefitsCache`, `upsertSubBenefitRow`, `promotePreVisitSubBenefitsToVisit` read |
| `rcm/shared/adjudication.ts`, `benefitResolution.ts` | **Targeted** | Diff read with and without whitespace |
| `kenyaShaPreAuth.adapter.ts` (719 lines), `preauthPoll.worker.ts` (341 lines) | **Full** | Read line by line in the second pass; RCM `HIE_PREAUTH_UPSTREAM_DECIDED` handler read to check idempotency |
| `preauths.service.ts`, `hie.client.ts`, `claimLines.service.ts` | **Grep + spot** | Logging, `Record<string, unknown>`, raw strings; logic not traced end to end |
| Frontend — `hieVisitAuth/{index.tsx (lines 20–330), resolvePackageForAuthorize.ts, hieScheme.utils.ts}`, `checkInPayer/.../ShaCheckInVerifier.tsx (60–300)`, `consultPreauthPayer/.../ShaConsultationPreAuthSheet.tsx (196–260, 330–440)`, `.../consultation/api.ts` | **Read** | Logic read line by line for the listed ranges |
| Frontend — everything else under `src/components/**`, `pages/patients/**` | **Grep + CI** | Rule greps + lint/tsc/tests only |
| Tests | **Run** | Full backend suite + the PR's frontend test plan |

## Out of scope (not reviewed)

- The remaining ~600 lines of `visitAuth.service.ts`, `preauths.service.ts`, `hie.client.ts`, `claimLines.service.ts` logic.
- Frontend files not listed in *Review coverage* (rest of `ShaConsultationPreAuthSheet.tsx`, `VisitAuthModal.tsx`, `ShaEligibilitySection.tsx`, `rcmPreAuthPayer/**`, `PatientRegister.tsx`, …): rule greps and automated checks only.
- **PR manual test plan and DHA UAT: not run.** They need a running API + frontend, a seeded org, the facility's DHA UAT credentials (`facility_integrations`) and real beneficiary data — OTPs go to real phones. Local Postgres (`127.0.0.1:5436`) was also not reachable. Not something a read-only review should trigger.
- POS §8.3 Scenario B (not run).
- **Migration apply on a fresh DB: NOT RUN** — local Postgres was not reachable when attempted.
- `docs/schema/public.*.md` (deleted per `schema-comments.mdc`; foundation §C item is obsolete).

## Spec traceability

| Requirement (PR "Goals") | Met? | Evidence |
|--------------------------|------|----------|
| 1. Scheme/package from `hie_service_mappings`, no `GLOBAL`, no prefix guessing | Mostly | `loadDepartmentPackageCandidates` joins mapping ∩ patient packages ∩ interventions. `hie_service_mappings` is platform-wide (no `organization_id`), so no tenant leak |
| 2. Single statutory priority PHC → SHIF → ECCIF → POMSF | Yes | `KENYA_STATUTORY_FUND_RESOLUTION_ORDER` in `shared/constants/kenyaHie.constants.ts`; `schemePriorityRank` sorts candidates. Source of the order change is not cited (see Q-1) |
| 3. Persist check-in context on the visit | Yes | Migration `067`, `scheme_code` + `eligible_schemes` |
| 4. Consultation pre-auth thin core + Kenya adapter | Yes (structure) | `consultPreauthPayer/` split; not verified behaviourally |
| 5. Fail first — no hardcoded PHC preload | Partly | Preload removed; but see `W-8` (fail-open helpers) |
| Foundation specs gate (plan must cite governing spec) | **No** | PR body cites none; `adjudication.ts` changed (see `C-3`) |

## CI evidence

Run on a clean worktree of `pr-137` (`7b8a0763`); `gh pr checks 137` → *no checks reported* (no CI wired on this branch).

| Command | Result | Notes |
|---------|--------|-------|
| `backend` `npm run build` | **PASS** | exit 0 |
| `npx tsc -b` (frontend) | **PASS** | exit 0 |
| `npm run lint` | **PASS** | 0 errors, 30 warnings (mostly `no-restricted-imports` already in the codebase) |
| `backend` `npx vitest run` (full) | **FAIL** | **3 files failed, 17 tests failed**, 164 files / 1464 tests passed |
| Frontend tests (PR's test plan + `pages/patients`, `encounters`, `ClinicalComponents`) | **PASS** | 27 files, 138 tests |
| Migrations apply on fresh DB | **NOT RUN** | DB unreachable |

---

## Summary

A large, well-structured feature: shared Kenya fund constants, a new resolve-package route with proper response schemas, fail-first entitlement bootstrap, and a clean consultation/RCM pre-auth split on the frontend. The build, type-check, lint and frontend tests are green. A second, line-by-line pass over the pre-auth adapter, the poll worker, `startVisitAuthorization` and the main check-in / OTP / consultation components added a tenant-isolation finding (`C-4`) and seven warnings. It is **not mergeable yet**: 17 backend tests in the PR's own HIE files fail (two of those files are in the author's stated test plan), the new migrations collide in numbering with PR #136, and a foundation-spec-governed file (`adjudication.ts`) changed semantically with no spec citation or Scenario B evidence. The rest are convention gaps that are cheap to fix.

## Introduced by this PR vs pre-existing

Checked after posting: each comment's anchor text was matched (whitespace-insensitive) against the `preview` version of the file (following renames, e.g. `consultation/ConsultationPreAuthSheet.tsx` → `consultPreauthPayer/.../ShaConsultationPreAuthSheet.tsx`).

| | Count | Meaning |
|---|---|---|
| About code this PR adds or changes | **30** | Blocking items: `C-1`, `C-2`, `C-3`, the new-code part of `C-4`, plus the new-code warnings |
| About code already on `preview` | **22** | Posted on the PR with a *Pre-existing* note; track as follow-ups |

Pre-existing (not introduced by this PR):

| Finding | Where |
|---|---|
| `C-4` missing visit/patient ownership check; unscoped `visit_id` lookups | `visitAuth.service.ts` (`startVisitAuthorization`), `visitEntitlements.service.ts` (`upsertSubBenefitRow`, `upsertInterventionRows`) — this PR adds more visit-scoped writes on top |
| `W-4` raw error codes | `visitAuth.service.ts:203` (the PR adds most of the other codes → in scope) |
| `W-15` poll worker: newest-first window, `SENT` before emit, errors not logged | `preauthPoll.worker.ts:105, :224, :289` |
| `W-16` adapter: generic `Error`, attachment buffering, `extra` casts, `onCommitted`, raw `'primary'` | `kenyaShaPreAuth.adapter.ts:382, 478, 543, 605, 645` |
| `W-19` / `W-19b` `patientId` as CR ID; OTP returned and auto-filled | `hieVisitAuth/index.tsx:73, :323`, `visitAuth.service.ts:589` |
| `W-20` hard-coded `'national_id'` | `ShaCheckInVerifier.tsx:156` |
| `W-21` client price trusted; `Record<string, unknown>` payload; UTC date; `!.trim()`; raw query keys | `ShaConsultationPreAuthSheet.tsx` ×5, `rcm/preAuth/preAuth.service.ts:111` |

Caused by this PR even though the anchor line is old: `C-1` (3 failing test files), `W-1` (edit to applied migration `055`), `W-13` (whitespace churn in `adjudication.ts`).

## What went well

- New routes `GET /resolve-package` and `GET /visit-service` declare `response` for `200/400/422/(502/503)` and use `withAnyPermission` (`claims.routes.ts`, `scenarios.schema.ts`); `catalogs.routes.ts` adds `422/502/503` to the resolve route.
- `savePreVisitSubBenefitsCache` replaces the cache atomically in one `db.transaction` (`visitEntitlements.service.ts:59`).
- Pre-visit cache is keyed by `(organization_id, beneficiary_cr_id)` — tenant-scoped.
- Migrations `066` / `067` carry `COMMENT ON` for every new column.
- Removes the hardcoded `SHA-12-SC-01` preload; fund aliases are centralised instead of scattered.
- ~2,500 lines of new backend tests and a documented frontend architecture (`consultation/README.md`).
- PR body has a clear behaviour-change table and deployment notes.
- `startVisitAuthorization` expires the previous active token and inserts the new authorization + intervention in one `db.transaction`, and rolls the authorization back to `EXPIRED` if entitlement bootstrap fails (`visitAuth.service.ts:~786–864`).
- Pre-auth adapter checks required documents, mixed schemes and mixed interventions before calling DHA; poll worker matches decisions by exact `paNumber` only (no guessing), and the RCM handler is idempotent for duplicate decisions (`rcm/shared/handlers.ts:~1240`).

---

## Findings

### BLOCKER
_None._ No auth bypass, secret, or data-loss path found in the reviewed code.

### CRITICAL

**C-1. 17 backend tests fail on the PR head — CI would be red** · `his-match-ci-before-done`, `checklist.md §1`
Reproduced in the full suite **and** in isolation (3 files, 17 failed / 50 passed). Two of the three files are in the PR's own "Test plan".
- `backend/src/modules/hieIntegration/__tests__/claimLines.service.test.ts` — 9 failed: `db.select(...).from(...).where(...).limit is not a function`. New code calls `.limit(1)` at `claims/services/claimLines.service.ts:326`; the mock chain was not extended.
- `backend/src/modules/hieIntegration/__tests__/kenyaShaPreAuth.adapter.test.ts` — 4 failed: `Cannot read properties of undefined (reading 'trim')` at `entitlements/visitEntitlements.mapping.ts:14` (`row.intervention_code`), reached from `kenyaShaPreAuth.adapter.ts:96` `readCached` — the mocked coverage row has no `intervention_code`.
- `backend/src/modules/hieIntegration/__tests__/visitAuth.service.test.ts` — 4 failed: 3× `HieCredentialsProvider is not registered` (a test path reaches the real DHA client) and 1 assertion expecting `422` but getting the wrapped `502 DHA_ENTITLEMENT_FETCH_FAILED`.
**Fix:** update the mocks to the new call shapes (`checklist §2a.5`), mock `getFreshSubBenefitsForAuth` / `getPatientSubBenefits` in `visitAuth.service.test.ts`, then re-run the PR's own test plan.

**C-2. Migration numbering collides with PR #136 and reuses prefixes** · foundation §C ("never reuse a prefix", UNFUCK A7)
`065_hie_previsit_sub_benefits_cache`, `066_hie_intervention_required_documents`, `067_hie_visit_auth_schemes` (this PR) vs `065_facility_hie_registry_fields`, `066_practitioner_qualifications_hie_fields` (PR #136), both based on `preview`. The runner sorts by filename and the ledger is by filename, so nothing breaks at runtime, but the rule is violated and whichever PR merges second has to renumber. Note: PR #136 has the same issue with `063_*` / `064_*` against `preview`'s `063_hie_*` / `064_hie_*`. **Fix:** agree one numbering order across both PRs before either merges (next free numbers, no shared prefix).

**C-3. Foundation-spec gate not satisfied for `assessCoverage` changes** · `billing-foundation-specs-2026-10-14.md §H`
`rcm/shared/adjudication.ts` changes behaviour in `assessCoverageCore`: the overlay now receives `overlayServiceCode = params.serviceCode || hospitalServiceCode`, `flagged` now also becomes true on `overlayDecision.requiresDoctorApproval`, and three `statutory*` fields are added to the result. §H states any change to `assessCoverage()` "must re-run POS §8.3 Scenario B before merge". The PR body cites no spec section and no Scenario B result. **Fix:** cite the governing spec section in the PR body and attach Scenario B evidence (or explain why it is unaffected).


**C-4. Visit / patient ownership is never checked — cross-tenant write path in the entitlement cache** · `backend-coding-rules §2.3` (multi-tenancy), checklist "org/patient scope — no IDOR"
`visitAuth.service.ts` does not import the `visits` table at all (also true on `preview`), so `visitId` and `patientId` from the request are never confirmed to belong to `orgId`:
- `startVisitAuthorization` calls DHA `POST /claims/visit` (`:765`, consumes the OTP) **before** any ownership check, then inserts `hie_visit_authorizations` with the caller's `organization_id` and the foreign `visit_id` (`:786`). Only a Postgres FK error (`23503`) maps to `VISIT_NOT_FOUND`, which passes for a visit that exists in *another* org.
- `visitEntitlements.service.ts` `upsertSubBenefitRow` (`:94–143`) and `upsertInterventionRows` (`:145–192`) find the existing row by `visit_id` (+ code) **without** an `organization_id` filter and then `UPDATE … SET values` where `values` includes the caller's `organization_id` (`visitEntitlements.mapping.ts:55`). With a foreign visit UUID, org A can overwrite org B's cached entitlement rows and move them to org A.
**Scope:** the missing ownership check and the unscoped lookups already exist on `preview`; this PR adds more visit-scoped writes on top. Ask the author to fix the paths this PR adds/changes and to track the pre-existing gap separately. Exploitation needs a foreign visit UUID (not guessable), so this is not rated BLOCKER, but it is a real tenant-isolation gap that the PR widens (`promotePreVisitSubBenefitsToVisit`, `ensureVisitEntitlementsForAuth` add more visit-scoped writes). **Fix:** at the top of `sendVisitOtp`, `startVisitAuthorization` and every entry point that takes a `visitId`, load the visit with `eq(visits.organization_id, orgId)` and 404 otherwise; add `eq(…organization_id, orgId)` to both upsert lookups and updates; add a test where the visit belongs to another org.

### WARNING

**W-1. Applied migration `055` edited in place** · foundation §C
`055_hie_consultation_and_claims.sql` drops `scheme_code` from `hie_service_mappings` (and its `COMMENT`). Any DB that already applied `055` keeps the column while the pgschema no longer has it. **Fix:** add a forward `ALTER TABLE ... DROP COLUMN IF EXISTS scheme_code`, or state in the PR that all DBs must be rebuilt.

**W-2. `065` has no `COMMENT ON`, and can fail on existing duplicates** · `schema-comments.mdc`
Creates a partial `UNIQUE INDEX` and a lookup index on `hie_visit_sub_benefits`; no comment for either. `CREATE UNIQUE INDEX` fails if any DB already holds duplicate pre-visit rows `(organization_id, beneficiary_cr_id, sub_benefit_code)` — there is no de-duplication step first.

**W-3. `067` stores scheme codes as free text / JSONB** · `his-implement-before-code` (CHECKs from constants), foundation §H ("no JSONB revival")
`scheme_code TEXT` has no CHECK against `HIE_FUND` values; `eligible_schemes JSONB` is an array of fund codes. Consider a CHECK from constants and justify JSONB (or use a child table).

**W-4. Closed-set error codes are raw strings** · `his-implement-before-code` ("never hardcode closed sets")
`visitAuth.service.ts:203, 258, 432, 457, 468, 498, 518` and `visitPackageResolution.helper.ts:112–208` return ~14 literal codes (`NO_PATIENT_PACKAGES`, `FACILITY_CONTRACT_MISMATCH`, `ELIGIBLE_SCHEME_MISMATCH`, …). `failureCode` is `string` end to end (`hie.types.ts:83`, `failureCode?: string | null`) and the frontend test already hard-codes `'FACILITY_CONTRACT_MISMATCH'`. **Fix:** a `HIE_*_CODE` const + `*_VALUES`, an `enum` in the response schema, and a union type.

**W-5. Raw fund/alias strings in closed-set comparisons** · same rule
`shared/constants/kenyaHie.constants.ts:32–34` compares to `'SHA'`, `'PMF'`, `'NHIF'`; `scenarios/scenarios.service.ts:135` has `fund === 'PMF'`; `visitPackageResolution.helper.ts:44` has `'ER'`. Put the aliases in a constant map.

**W-6. Types exported from non-types files** · `backend-coding-rules §1.5`, `his-implement-before-code`
Backend: `visitPackageResolution.helper.ts:68, 74` (`VisitPackageSchemeBlock`, `VisitPackageResolveTrace`). Frontend: `ShaConsultationPreAuthDoctorConsentButton.tsx:10` (component props), `consultPreauthPayer/kenya/sha/consultation/api.ts:4` (`ConsultationPreauthRefreshOneResult`). `consultation.types.ts:40` also hard-codes `'laboratory' | 'radiology' | 'service'` instead of deriving from a constant.

**W-7. `Record<string, unknown>` in a response DTO** · `his-implement-before-code`
`hieIntegration/hieIntegration.types.ts:697` — `HiePreauthStatusItem.payerResponse`. Type it, or document why the upstream payload is opaque.

**W-8. Fail-open helpers contradict the "fail first" goal** · PR Goal 5
`visitPackageResolution.helper.ts:30` — an empty facility-contract set means *every* scheme is "contracted"; `:64` — a missing access point means the intervention matches any visit; `:39–52` — anything that is not the emergency department is treated as outpatient (IPD, maternity, …). Decide explicitly which of these may be permissive, and test them.

**W-9. Pre-visit promotion is not atomic and the upsert races the new unique index** · `backend-coding-rules §2.3`
`visitEntitlements.service.ts:382–441` `promotePreVisitSubBenefitsToVisit` copies rows in a sequential loop and then deletes the pre-visit rows, outside `db.transaction`. `upsertSubBenefitRow` (`:94–143`) is select-then-insert/update; with the new partial unique index from `065`, two concurrent calls can raise a unique violation. **Fix:** one transaction, and `onConflictDoUpdate` on the index.

**W-10. National registry ID in logs** · `guide.md` (PHI not in logs)
`hieIntegration/patients/patients.service.ts:113` logs `{ syncErr, crId, organizationId }`. `crId` is the Client Registry (national) ID. Log a hashed/truncated value or the internal `patientId`.

**W-11. New `function` declaration** · `AGENTS.md` ("all new functions MUST be arrow functions")
`platform/catalogs/catalogs.service.ts:160` — `export function parseLimitOffsetQuery(`.

**W-12. Optional organization on tenant-sensitive paths** · `backend-coding-rules §2.3`
`resolveVisitPackageOptions(query, organizationId?)` and `sendVisitOtp(input, organizationId?)` accept an optional org; the controller passes `request.auth?.organizationId ?? undefined` (`claims.controller.ts:45, 59`). With no org, `visitAuth.service.ts:198` falls back to `getPatientSubBenefits(crId)` — the un-scoped, un-cached path. Routes are permission-guarded so this is probably unreachable, but make `organizationId` required.

**W-13. `adjudication.ts` diff is mostly whitespace and left malformed code** · reviewability
391 changed lines, only 101 ignoring whitespace. A mechanical `function` → arrow conversion left misindented bodies, a stray `};` at column 0 (`adjudication.ts:~114`) and `import { … } from './benefitResolution.js'` / `export { … }` in the middle of the file (`:116–130`). The `AGENTS.md` rule is for **new** functions; converting existing ones inside a spec-governed file hides the real change (see `C-3`). Revert the churn or move it to its own commit.

**W-14. PR description is stale and the PR is too large** · `guide.md`, `pr-description-template.md`
Says "~107 files" (actual 173) and lists a test plan that currently fails (`C-1`). >150 files: the guide recommends splitting (e.g. backend HIE / RCM adjudication / frontend consultPreauthPayer).

**W-15. Poll worker: starvation, lost decisions, broken formatting** · `preauthPoll.worker.ts`
- `:84–139` two queries each `ORDER BY created_at DESC LIMIT n` (n ≤ 100). Rows that can never match stay `PENDING` forever — a DHA response without `paNumber`, or `upstream_ref` still `NULL` (the adapter itself logs "kept as PENDING", `kenyaShaPreAuth.adapter.ts:706`) — and the strict exact-match rule (`:52–61`) never resolves them. They occupy the newest-first window and starve older legitimate rows. Add ageing/expiry or a manual resolve path, and order oldest-first or by `last_polled_at`.
- `:221–253` the sync row is set to `SENT` **before** `serverEventBus.emit`; handler errors are swallowed (`rcm/shared/handlers.ts:1312`), so a failed RCM reconcile leaves a `SENT` row that is never retried — the decision is lost. Emit first / use an outbox flag, or have the RCM handler throw to a retry queue.
- `:221–234, :263–274` updates have no `status = PENDING` guard; two concurrent manual polls (`POST` poll endpoint) both process the same rows. Impact is limited because the RCM handler skips already-decided PAs, but the counters and `preauth_number` writes still double up.
- `:186–292` the body of the `try` is indented two levels too deep (looks like an editing accident). It compiles but is hard to review; run the formatter.
- `:287–290` poll errors are only collected in the result — nothing is logged, so a cron/adapter that ignores `result.errors` loses them.

**W-16. Kenya SHA pre-auth adapter** · `kenyaShaPreAuth.adapter.ts`
- `:150–156` an explicit `interventionCode` (from `context` or `extraParams`) returns immediately, skipping the entitlement, `needsPreauth` and required-documents checks that every other path performs. Validate it against the visit's cached entitlements too.
- `:605–633` ~28 `extra['x'] ?? extra['x_snake'] as string | number | …` casts forward unvalidated, loosely-typed input to DHA, duplicating camel/snake aliases per field. Define a typed `extraParams` shape (or an AJV schema) and normalise once.
- `:535–586` every attachment is read fully into memory (`Buffer.concat`, base64 decode) with no per-file or total size/count limit.
- `:645–715` the `onCommitted` outbox write is duplicated for visit/elective flows and any failure is only `logger.warn`'d. If it fails after DHA accepted the PA, there is no sync row and the poll worker will never track that PA (see `W-15`).
- `:382, :489, :493, :523, :550, :562` client-fixable validation (`price must be > 0`, missing diagnosis, missing filename/MIME, empty attachment) throws a plain `Error` (→ HTTP 500) while sibling checks use `HieIntegrationError(4xx)`.
- `:478, :659` raw `'primary'` and `'PENDING'` instead of `HIE_INTERVENTION_ROLE.PRIMARY` / `HIE_SYNC_STATUS.PENDING`; `:37` mis-indented import. (`getUploadFileStream` imported from `platform/org/org.service.js` at `:24` is a cross-module service import (§1.4) but already exists on `preview`.)

**W-17. `startVisitAuthorization` ordering and idempotency** · `visitAuth.service.ts:608–870`
The DHA authorization is created at `:765` before DB-side validation. If `ensureVisitEntitlementsForAuth` then fails, the local row is set to `EXPIRED` (`:849–864`) but the DHA token stays valid — an orphan upstream consent the user must redo with a fresh OTP. There is also no idempotency key: a double-click creates two upstream authorizations (the second expires the first locally). `consent_token` and the full `raw_response` are stored in plain text.

**W-18. Payer identified by name; unknown scheme silently becomes UHC** · foundation §I ("every payer is data, not code"), PR Goal 5
`kenyaHie.constants.ts:88` `resolveKenyaStatutorySchemeForPaInsurer` defaults to `HIE_FUND.UHC` when nothing matches; `isKenyaShaPayerName` (`:223–235`) decides "is this Kenya SHA?" from substrings ("social health authority", `sha-`/`shif-`/`nhif-` prefixes). `normalizeRcmInsurerForStorage` now writes fund codes (`'PHC'`/`'UHC'`) into `pre_authorizations.insurer` instead of the payer name, while existing rows keep names like `'SHA'`, and `canonicalizeKenyaStatutoryFund` maps `SHA/UHC → PHC` but storage maps `SHA → UHC`. Decide one canonical value, migrate/accept legacy rows, and resolve the payer from `insurers` / `org_payer_contracts` where possible.

**W-19. `HieVisitAuthModal` (`hieVisitAuth/index.tsx`)**
- `:72` `resolvedCrId = nationalHealthId || memberNumber || patientId` — with neither, the internal patient UUID is sent to DHA as the CR ID (wrong identity, internal id leaves the system). Block instead. (Already on `preview`.)
- `:323` the OTP returned by `POST /otp` is auto-filled into the input. The backend extracts any 6-digit number from DHA's `message` regardless of environment (`visitAuth.service.ts:~589`), which only makes sense in UAT. Gate it behind an explicit non-production flag; in production the OTP must come only from the patient's phone. (Already on `preview`.)
- `:206–217` the effect depends on raw `facilityContracts` and `initialPackageResolution` identity. A parent that passes a new array/object each render resets `otp` / `otpSent` and re-calls `resolve-package` and `contacts` on DHA every render. Use the memoised `normalizedFacilityContracts`.
- `typeof resolveVisitPackage === 'function'` guards (also in `ShaCheckInVerifier.tsx`) are test-mock accommodations in production code; fix the mocks instead.

**W-20. `ShaCheckInVerifier`** · `checkInPayer/kenya/sha/ShaCheckInVerifier.tsx`
- `:192` `resolveVisitPackage(...).catch(() => null)` then falls through to the "SHA Eligible" success toast and applies the first scheme — a DHA outage looks like a successful verification (contradicts fail-first).
- `:178` raw `'OPD'` default department; `:156` hard-coded `identificationType: 'national_id'` (`his-implement-before-code`: identity types come from the org identity profile).
- `:248–294` the `[departmentCode]` effect is `eslint-disable`d and reads stale `activeSchemes` / `selectedSchemeName` / `applySchemeSelection`, so the `recCode !== selectedSchemeName` check can compare against an old value.
- `patchPatientCoverage` runs as a side effect of verification (before OTP/authorization) and can repeat, because `isShaOnFile` is not refreshed; failures are only `console.error`'d.

**W-21. `ShaConsultationPreAuthSheet`** · `consultPreauthPayer/kenya/sha/consultation/ShaConsultationPreAuthSheet.tsx`
- `:377–384` the client computes `unitPrice` / `totalAmount` and submits them; `rcm/preAuth/preAuth.service.ts:110–145` only calls `resolveCatalogItemPrice` when the client price is `≤ 0` and trusts `body.totalAmount`, and the adapter forwards `unitPrice` to DHA as `unit_price`. Prices must be resolved server-side from the rate card (foundation §B "Rate / price" / UNFUCK). (Server trust is on `preview`; this sheet makes it the primary path.)
- `:361` payload typed `Record<string, unknown>` (`his-implement-before-code`); `:380` `serviceDate` from `new Date().toISOString()` is the UTC date — between 00:00 and 03:00 EAT it is yesterday; `:356` `f.file?.type!.trim()` throws when `f.file` is undefined (the code just above supports a `title`-only file).
- `:406–411` raw query keys `['diagnostic-orders']`, `['visit-procedures']` next to `queryKeys.orderCoverage.all`; raw `'primary' | 'secondary'`, `'ICD-11' | 'ICD-10'`.

### SUGGESTION / QUESTION

- **Q-1.** What is the source for changing the auto-priority to **PHC → SHIF → ECCIF → POMSF**? Cite the DHA/product doc in `kenyaHie.constants.ts`.
- **Q-2.** `GenericConsultationPreAuthSheet` now renders `null` for non-Kenya-SHA payers. Is a silent no-UI path acceptable for UAE/other jurisdictions?
- **S-1.** User-facing messages expose internal names (`'Configure hie_service_mappings …'` in `visitPackageResolution.helper.ts:125`).
- **S-2.** Frontend API paths are hard-coded in `hieVisitAuth/hie.service.ts` and `consultPreauthPayer/.../api.ts`; fine if that matches the existing services, otherwise use a shared base constant.
- **S-3.** Two `eslint-disable react-hooks/exhaustive-deps` (`ShaCheckInVerifier.tsx:291`, `ShaConsultationPreAuthSheet.tsx:143`); the second has a reason, the first does not.
- **S-4.** `console.error/warn` in several new components (`ShaCheckInVerifier.tsx`, `ShaConsultationPreAuthSheet.tsx`, `hieVisitAuth/index.tsx`); the foundation spec §F prefers `showApiErrorToast` / `useQueryErrorToast` for user-initiated errors.

---

## Recommended author actions (in order)

1. Fix the 17 failing tests (`C-1`) and re-run the PR's own test plan.
2. Agree migration numbering with PR #136 (`C-2`); add forward DDL or a rebuild note for `055` (`W-1`); add comments and a de-dupe step to `065` (`W-2`).
3. Cite the governing spec in the PR body and attach Scenario B evidence for the `adjudication.ts` change (`C-3`); drop or separate the whitespace/arrow churn (`W-13`).
4. Introduce `HIE_*_CODE` constants and move the raw fund aliases into constants (`W-4`, `W-5`); move exported types to `*.types.ts` (`W-6`).
5. Make `organizationId` required (`W-12`), wrap the promotion in a transaction with `onConflictDoUpdate` (`W-9`), and decide the intended fail-open behaviour (`W-8`).
6. Verify visit/patient ownership and add the org filters (`C-4`) — highest priority after the failing tests.
7. Poll worker and adapter hardening (`W-15`, `W-16`, `W-17`), payer resolution (`W-18`).
8. Frontend: stop sending `patientId` as CR ID, gate OTP auto-fill, stop swallowing resolve errors, server-side pricing (`W-19`–`W-21`).
9. Smaller items: `W-3`, `W-7`, `W-10`, `W-11`, `W-14`.
