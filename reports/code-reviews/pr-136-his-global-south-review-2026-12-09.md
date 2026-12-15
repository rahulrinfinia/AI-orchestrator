# Code review — his-global-south PR #136 (second, independent pass)

| Field | Value |
|-------|--------|
| **PR** | [#136](https://github.com/apeiro-care/his-global-south/pull/136) |
| **Title** | `feat(dashboard,hie,sha-seed): dynamic role dashboards, HIE registry verification, and SHA matrix/N:1 lab & surgical mapping fixes` |
| **Author** | `rahulrinfinia` |
| **Base / Head** | `preview` ← `feat/dashboard-hie-registry-and-catalog` (head `6758bf2f`, 76 commits) |
| **Diff scope** | `370 files, +38,926 / −6,261` (>150 files: the guide recommends splitting) |
| **Review depth** | `targeted` |
| **Review standard** | `docs/conventions/pr-review/{guide,checklist}.md`, `backend-coding-rules.md`, `his-implement-before-code`, `his-match-ci-before-done`, `schema-comments`, `AGENTS.md`, foundation-specs gate |
| **Reviewed date** | `2026-12-09` |
| **Verdict** | **All findings fixed in the working tree and tested (2026-12-09) — not yet committed or pushed.** Original verdict: REQUEST CHANGES (`0` BLOCKER, `3` CRITICAL, `8` WARNING) |

> **Independence note.** Several commits on this branch were written in an assistant session with the author (S-1 atomic staff setup, migration comments, scripts cleanup, constants move). The earlier report `pr-136-his-global-south-review.md` was produced by the same workflow, so this pass deliberately re-derives its findings from the code and does not rely on that report's "clean" claims (e.g. it listed the dashboard route auth as fully reviewed).
> Nothing in this file has been posted to GitHub.

## Findings classification

Every finding below was checked against `origin/preview`: all of them are about code **introduced by this PR** unless marked *pre-existing*.

---

## Status tracker (2026-12-09, after implementation — working tree, uncommitted)

| ID | Status | What changed | Evidence |
|----|--------|--------------|----------|
| **C-1** tokens in `notification_deliveries` / logs | **FIXED** | SHA-256 fingerprint in idempotency keys; rendered email body redacted before storing | unit + e2e leak tests, mutation-checked; live: token absent from all 20 columns and logs for reset, verify, hospital-admin and staff invites; reset link still works |
| **C-2** dashboard exposed finance + patient data | **FIXED** | per-section permission gating (`access.ts`), gated queries skipped, key omitted when not allowed; synthetic activity rows removed; frontend executive view hides omitted sections | table-driven role tests + pipeline test (denied callers never query finance/audit/appointment tables); live matrix **9/9 roles** (lab tech / radiologist now get no gated section) |
| **C-3** migration prefixes reused | **FIXED** | renumbered to `065_staff_invites`, `066_notification_deliveries`, `070_facility_hie_registry_fields`, `071_practitioner_qualifications_hie_fields` (Option C: PR #137 already uses 067–069, so no renumber needed there) | live: all 79 migrations apply on a fresh scratch DB; #136 + #137 migrations applied together on a scratch DB (063–071, unique prefixes, all objects present) |
| **W-1** `hie_verified` client-asserted | **FIXED** | server re-checks the claim against the HIE registry through injected verifiers; client snapshot ignored; fail closed (422 not found / mismatch, 502 unreachable, 503 not configured) | unit + HTTP tests; **live against DHA UAT**: bogus facility → 422 and no row stored; genuine registry facility → 201 `hie_verified: true`; ghost practitioner → 422 and no row stored |
| **W-2** staff invite non-atomic | **FIXED** | delete-old + insert-new in one transaction; `accepted_at` no longer written for superseded invites | test (ops only on the tx handle); **live forced failure** (FK violation) leaves the previous invite intact; re-invite leaves exactly one open invite |
| **W-3** invite link in every response | **FIXED** | link returned only when the email was not sent (staff, personnel, clinical staff, hospital admin); UI shows confirmation without link | unit tests; live: `sent=true` → `url=null`, token never in response; frontend panel tests |
| **W-4** fabricated activity rows | **FIXED** | fallback removed | pipeline test (`recent_activity` is `[]`, no synthetic actors) |
| **W-5** `console.*` in dashboard | **FIXED** | shared `logger`, logged once | lint + tests |
| **W-6** `Record<string, unknown>` | **PARTLY** | `recent_activity.details` dropped from the response (was unused by the frontend). Notification payload typing deferred (≈20 signatures) | — |
| **W-7** env vars undocumented | **FIXED** | all 8 vars added to `.env.development.template`, `backend/env.{staging,production}.template`, `env.preview-l2.template` | grep + review |
| **W-8** dashboard cost | **PARTLY** | denied groups no longer run their queries; TTL cache deferred (new pattern) | pipeline test |
| **S-4** invite rate limit | **FIXED** | 20 requests/min per IP on staff-invites, clinical-staff and personnel creation. **Found and fixed a pre-existing bug on the way:** `rateLimitExceededPayload()` had no `statusCode`, so every rate-limited route answered **500 instead of 429** (confirmed on the existing `hospital-setup` limit) | integration test (429 after the limit; fails on the old builder); live: 20 × 400 then 429 with the error payload |
| **Pre-existing** `completeHospitalSetup` non-atomic | **FIXED** | claim + profile + role + demotion in one transaction, Better Auth cleanup on failure, caches after commit | unit tests (mutation-checked); live: admin A → B demotion, single-use link, concurrent race (200 + 409, no orphan) |
| S-1 FE `console.error`, S-2 cross-org invite 409, S-3 PR size | Deferred / n/a | — | — |

### Verification summary

| Check | Result |
|-------|--------|
| Backend `npm run build`, ESLint | pass |
| Backend unit suite | **206 files / 1,616 tests pass** (was 199 / 1,550) |
| Backend integration suite | **31 failures at baseline `6758bf2f` (pre-existing, unrelated: adjudication, org-payer-contract, …) and the same 31 with these changes; 0 new failures**, +5 new passing tests |
| Frontend `tsc -b`, lint | 0 errors (24 warnings, same as before) |
| Frontend suite | **206 files / 1,551 tests pass** |
| Mutation checks | 9 backend + 2 frontend deliberate breakages, all detected by the new tests |
| Live Docker stack (API + Postgres + Redis + DHA UAT) | C-1 17/17 + invite templates 21/21 (earlier), C-2 matrix 9/9, phase-2/4 suite 22/24 on first run (the 2 failures were the S-4 429/500 bug, fixed and re-verified 1/1), C-3 fresh-DB chain pass |

Notes: the frontend tsconfig has `strict: false`, so optional-field changes are not enforced by `tsc`; the executive view was hardened by hand and covered by a render test. All live-test fixtures (throwaway hospitals, users, facilities, deliveries) were removed and leftover counts verified as 0.

## Review coverage

| Area | Depth | Notes |
|------|-------|-------|
| Changed `*.routes.ts` (dashboard, facility, providerMaster, org) | **Full** | Response schemas and auth checked per route |
| Platform dashboard (`statsPipeline.ts`, controller, types) | **Full** for auth, tenant scoping, PHI, logging; SQL semantics not verified |
| Staff invite flow (`staffInvite.service.ts`, `org.service.ts` staff setup) | **Full** | Including the S-1 transaction (reviewed again, not assumed) |
| Notifications module (delivery ledger, publisher, bridge) | **Targeted** | Redaction, idempotency keys, ledger writes; templates not read |
| HIE facility / practitioner verification | **Targeted** | `facilityHieFields.ts`, `practitionerHieFields.ts`, schemas |
| Migrations `063`–`066`, env, helmet | **Full** | |
| SHA seeds (`seeds-drizzle/`, 15 files) | **Grep only** | `item_prices` / `plan_benefits` writers, foundation §B bans |
| Frontend (`src/pages/dashboard` ×82 files, auth, facilityMaster, registryVerify) | **Grep + tests** | Rule greps, lint/tsc, tests; components not read line by line |

## Out of scope (not reviewed)

- Line-by-line logic of the SHA matrix/seed scripts and JSON data (`ke-sha-matrix-clean.json`, `serviceMappings.surgicalMap.ts`, `extract_sha_matrix.py`).
- Dashboard SQL result correctness (only tenant filtering was checked, heuristically: all 34 query starts mention `organization_id`).
- Notification email templates and SMTP provider internals.
- The PR body's live verifications (`db:seed`, SHA API/adjudication suites, 8-area E2E) — not re-run.
- Frontend dashboard views beyond rule greps.

## CI evidence (head `6758bf2f`, local)

| Command | Result | Notes |
|---|---|---|
| `backend` `npm run build` | **PASS** | exit 0 |
| `npx tsc -b` | **PASS** | exit 0 |
| `npm run lint` | **PASS** | 0 errors, 24 warnings |
| `backend` `npx vitest run` | **PASS** | 199 files / 1550 tests (1 file, 2 tests skipped) |
| Frontend tests (dashboard, registryVerify, clinicalStaff, facilityMaster, auth, platform) | **PASS** | 18 files / 75 tests |
| All migrations on a fresh scratch DB | **PASS** (earlier today, after the comment edits) | 79 migrations applied |

`gh pr checks 136` reports no checks (no CI wired on the branch).

---

## Findings

### CRITICAL

**C-1. Password-reset and email-verification tokens are stored in plain text in `notification_deliveries` and written to the application log** · `his-implement-before-code` / `guide.md` (secrets not stored or logged)
`betterAuthNotificationBridge.ts:53` and `:72` build `idempotencyKey` as `…:${user.id}:${token}`. Three things then happen with that value:
- `claimDeliveryRows` persists it verbatim as `envelope_idempotency_key` and (suffixed with `:email`) as the `UNIQUE` `idempotency_key` (`deliveries.service.ts:60, 69`).
- `publishNotification.ts` logs it at `info` level on every accepted publish and on every duplicate (`idempotencyKey: message.idempotencyKey` / `input.idempotencyKey`).
- The transport envelope is built from `...input`, so it carries the same key.
- **Found during live testing:** `finalizeDelivery` also stores the rendered plain-text email body in `notification_deliveries.rendered_text`, and that body contains the full `…?token=<secret>` link. `payloadRedaction.ts` only covered `payload_json`, so the token was persisted there as well (reset, verification, and — by the same code path — hospital-admin and staff invite links).
`payloadRedaction.ts` strips `resetUrl` / `verifyUrl` from `payload_json`, but the same secret is in the key columns and in the logs, so the redaction is defeated: anyone who can read the table, a backup, a BI export or the log stream can complete a password reset or email verification within the token's lifetime.
**Fix:** use a non-secret discriminator in the key (the Better Auth verification row id, a timestamp bucket, or a SHA-256 of the token); add a test asserting no token substring appears in `idempotency_key` / `envelope_idempotency_key` or in the logged fields. Staff and hospital-admin invites already use the invite row id — follow that pattern.

**C-1 fix & verification (done 2026-12-09, working tree only — not committed, not pushed)**

*Changes (3 source files).*
1. `betterAuthNotificationBridge.ts` — both idempotency keys use `tokenFingerprint(token)` (first 32 hex chars of `SHA-256(token)`; arrow function, `node:crypto`, local `TOKEN_FINGERPRINT_LENGTH`) instead of the raw token. Same token → same key (dedupe unchanged); different tokens → different keys.
2. `delivery/payloadRedaction.ts` — new `redactRenderedTextForStorage(templateId, text)` masks `?token=` / `&token=` values (`token=[redacted]`) for the four secret-link templates (password reset, email verify, hospital-admin invite, staff invite); other templates and other query params untouched.
3. `handlers/handleNotification.ts` — applies it to `renderedText` before `finalizeDelivery`.
The Better Auth token itself is unchanged and still goes into the email link.

*Automated tests (all new tests were also run against the old code and fail there).*
- `betterAuthNotificationBridge.test.ts`: the old assertion `'auth_password_reset:u1:abc'` (which locked the bug in) now expects the fingerprint; added tests that keys never contain the token (reset + verify), equal `sha256(token)[0..32]`, are stable for the same token and distinct for different tokens.
- `betterAuthNotificationBridge.noTokenLeak.test.ts` (new): real bridge → `publishNotification` → `claimDeliveryRows` with only DB, logger and transport mocked; token absent from insert values, `payload_json`, every logger call (incl. the duplicate-publish line) and the envelope key; email payload still has the link; duplicate publish still rejected.
- `payloadRedaction.test.ts` (+6 tests across the four templates, param position, repeated links, case-insensitive name, non-secret templates untouched, undefined/empty) and `handleNotification.redaction.test.ts` (new): the handler stores the masked body and keeps status/subject.
- Mutation checks: with the bridge fix stashed 6 tests fail (including the log-leak assertion); with the redaction + handler change stashed the redaction tests fail; all pass with the fixes restored.
- `npm run build` pass; ESLint on the touched folders clean; full backend suite **201 files / 1,567 tests pass** (was 1,550; +17 new).

*Live end-to-end test on the running stack (Docker API + Postgres + Redis, API container runs the working-tree code via `tsx watch`).* A throwaway user was created, a real password reset and a real verification email were triggered through the Better Auth endpoints, and the real token was read from Better Auth's own store (Redis, `better-auth:verification:reset-password:<token>`). **17/17 checks passed:**
- `idempotency_key` / `envelope_idempotency_key` are `…:<32 hex>` fingerprints (reset and verify);
- the real token appears in **none of the 20 columns** of the delivery row and not in the API container logs;
- the stored email body shows `…/auth/reset-password?token=[redacted]` and `…/verify-email?token=[redacted]&callbackURL=…` (other params preserved);
- the redacted link did not break the feature: `POST /reset-password` with the real token returned 200 and signing in with the new password returned 200;
- the first live run (before the `rendered_text` redaction) correctly **failed**, which is how the fourth leak location was found.
Cleanup: throwaway users, delivery rows and leftover Redis reset keys were deleted (0 left).

*Live test of the invite emails (also 2026-12-09, same stack).* Signed in as the seeded platform admin, created a throwaway hospital through `POST /api/platform/organizations` (this issues the hospital-admin invite) and then a staff invite through `POST /api/platform/organizations/:id/staff-invites`, taking the real tokens from the API responses. **21/21 checks passed:**
- `hospital_admin_invite` and `staff_invite` delivery rows: keys are `<template>:<invite row id>:email`; the real token appears in **none of the 20 columns** and not in the container logs; the stored body shows `…/auth/hospital-setup?token=[redacted]` and `…/auth/staff-invite?token=[redacted]`; none of the 3 delivery rows created by the run contains any of the 3 tokens.
- The links still work: `GET /hospital-setup` preview 200; `GET /staff-setup` preview 200; `POST /staff-setup` 200 created exactly 1 user, 1 profile, 1 `receptionist` role and marked the invite accepted; reusing the link returned 404.
- Live S-1 check on real Postgres + real Better Auth: two simultaneous `POST /staff-setup` on one invite returned `200` and `409` (`User already exists`), leaving exactly 1 user, 1 profile and 1 role (no orphan). Note: in this run the second request was stopped by Better Auth's unique-email rule before reaching the invite-claim transaction, so the claim/compensating-delete branch itself is still only covered by the unit tests and the earlier forced real-DB test.
- Cleanup verified: throwaway hospital (cascade), its invites, profiles, roles, delivery rows and both staff users removed; admin session signed out; no leftovers.

*What this does not cover.* (1) Rows and logs already written before the fix still contain raw tokens — if any environment holds real data, null/purge `idempotency_key`, `envelope_idempotency_key` and `rendered_text` for `auth_password_reset`, `auth_email_verify`, `hospital_admin_invite` and `staff_invite` rows, and check log retention. (3) The change must still be committed and pushed to land on PR #136.

**C-2. `GET /api/platform/dashboard/stats` returns org-wide financial and patient-identifiable data to every role** · least privilege, `guide.md` (PHI), PR claims "role-scoped station views"
`dashboard.routes.ts:16–21` guards the route with `PLATFORM_API_MEMBER`, and `rbac.service.ts:335` adds that permission to **any user who has at least one role**. The payload includes `revenue_claims_overview`, `payment_methods`, department revenue, doctor workload and `recent_activity`; the fallback branch of `recent_activity` joins `patients` and writes patient names and patient numbers into the description (`statsPipeline.ts:1098–1160`). The role-specific views are frontend-only, so a receptionist, nurse or pharmacist can call the API directly and read billing totals and patient names. The new RBAC tests only assert the `withPermission` wiring.
**Fix:** gate each section on a domain permission (e.g. billing read for revenue, clinical read for doctor workload) or split the endpoint per station, and drop patient identifiers from the feed (or require a clinical permission for it). Add a test per role proving what it can and cannot see.

**C-3. Migration prefixes `063` and `064` are reused** · foundation §C ("never reuse a prefix", UNFUCK A7)
`063_staff_invites.sql` / `064_notification_deliveries.sql` share prefixes with `preview`'s `063_hie_elective_preauth_and_gating.sql` / `064_hie_visit_entitlements.sql`. `065` / `066` here also collide with PR #137's `065` / `066` (`065_hie_previsit_sub_benefits_cache`, `066_hie_intervention_required_documents`). The runner is filename-based, so it works, but the rule is explicit. **Fix:** agree one numbering order with PR #137 before either merges.

### WARNING

**W-1. `hie_verified` is a client-asserted flag with a server timestamp** · trust-the-client
`facility.schema.ts:147, 163` makes `hie_verified`, `hie_verified_identifier` and `hie_verified_identifier_type` writable in the create/update body; `facilityHieFields.ts:41–90` simply believes `hie_verified: true`, stamps `hie_verified_at = now()` and stores the client's identifier — no registry call or comparison on save. The migration comment says "confirmed via Kenya HIE facility search". Practitioners are worse: `practitionerHieFields.ts:92` also accepts a client-supplied `hie_registry_snapshot` (documented as an audit snapshot at verification time). Nothing outside the platform module reads these flags today, so the impact is limited, but any future gate on `hie_verified` would be bypassable by a crafted request. **Fix:** re-run the registry lookup on save and compare (or store `verified_by_client` honestly and don't present it as an HIE attestation); don't accept the snapshot from the client.

**W-2. Staff invite persistence is not atomic and reuses `accepted_at` to mean "superseded"** · `backend-coding-rules §2.3`
`staffInvite.service.ts:95–118`: the previous open invites for the email are first marked `accepted_at = now()`, then the new row is inserted — two writes outside `db.transaction`. If the insert fails, the old invite is already dead; and superseded invites look *accepted* in the table (the S-1 fix in `completeStaffSetup` relies on `accepted_at IS NULL` as the single-use guard, so the column's meaning matters). Use one transaction and a separate `revoked_at` / `superseded_at`, or delete the old rows.

**W-3. The setup URL (with the raw token) is returned on every invite response** · account-takeover surface
`org.service.ts:788` returns `staff_invite_url` even when the email was sent (`staff_invite_sent: true`). The inviting admin (and anything that logs the response) can open the link and set the invitee's password. Return the URL only when `sent === false`, or not at all.

**W-4. Dashboard "recent activity" fabricates rows** · data integrity
When `audit_events` has fewer than four rows (`statsPipeline.ts:1098`), the feed is padded with synthetic items using hard-coded actors (`'Reception'` at `:1156`, `'Attending Clinician'`, `'Billing Cashier'`) and invented `event_type`s (`visit.status_changed`, `payment.received`). In an audit-like feed these look like real events by real actors. Remove the fallback or label the items as derived.

**W-5. `console.*` in backend code and duplicate error logging** · logging convention
`dashboard.controller.ts:33` (logs the raw error object, then `request.log.error` again), `statsPipeline.ts:362, 614, 1195`. Use the shared `logger` with structured fields and log once.

**W-6. `Record<string, unknown>` DTOs** · `his-implement-before-code`
`dashboard.types.ts:85` (`RecentActivityItemDTO.details`) leaks arbitrary audit details to every caller (see C-2); `notifications.types.ts:33, 80` and ~20 template/validation signatures use an untyped payload. A discriminated union keyed by `templateId` would give compile-time checks for each template.

**W-7. Eight new environment variables are missing from the env templates** · checklist §0.3 (env in `.env.example`)
`APPOINTMENT_REMINDERS_ENABLED`, `APPOINTMENT_REMINDER_JOB_INTERVAL_MS`, `FLOWMD_EMAIL_LEGAL_LINE`, `MAIL_REPLY_TO`, `SMS_PROVIDER`, `SMS_ACCOUNT_SID`, `SMS_AUTH_TOKEN`, `SMS_FROM_NUMBER` are read in `config/env.ts` but only `MAIL_REPLY_TO` is documented, and only in the email README — not in `backend/env.{development,staging,production}.template`.

**W-8. Dashboard cost: 34 aggregate queries per request, no cache, all stations computed for every caller** · performance
`statsPipeline.ts` (1,385 lines) runs ~34 queries (`Promise.all` ×4) on each call with no TTL cache and no per-role short-circuit. Fine for a demo org, risky as tables grow. Once C-2 splits the sections by permission, compute only what the caller may see, and add a short TTL cache keyed by `(org, range, section)`.

### Pre-existing (not introduced by this PR)

- `completeHospitalSetup` (`org.service.ts:834`) still performs the same non-atomic multi-table writes that S-1 fixed for staff setup. Track as a follow-up chore.

### SUGGESTION / QUESTION

- **S-1.** Frontend dashboards use `console.error` in several views; foundation §F prefers `useQueryErrorToast` / `showApiErrorToast`.
- **S-2.** `inviteStaffToOrganization` returns `409 That email already has a login` for any existing user — with a single global `users` table this blocks inviting someone who already works at another hospital. Intended?
- **S-3.** The PR is 370 files / 76 commits; the guide recommends splitting above 150 files (dashboards, notifications, HIE registry, SHA seeds are four independent features).
- **S-4.** The invite endpoints have no per-caller rate limit (only the public setup routes do); an authenticated admin can trigger unlimited emails.

---

## What went well

- Every new or changed route in `facility`, `providerMaster`, `org` (staff setup/invites) and `dashboard` declares `response` for success **and** 4xx/5xx, and uses permission middleware; `staff-setup` and `hospital-setup` are rate-limited.
- The invite API blocks `hospital_admin` / `platform_admin` roles (`validateStaffInviteRoleForPolicy`); invite tokens are HMAC-hashed and never stored raw; staff and hospital invites use the row id for idempotency.
- `completeStaffSetup` is now atomic (invite claim + profile + role in one transaction, compensating Better Auth cleanup, caches invalidated after commit) with unit tests, and it was verified against real Postgres including a concurrent-claim race.
- Notification module: delivery ledger with idempotent claims, payload redaction for URL fields, helmet configuration with tests.
- All 34 dashboard queries mention `organization_id`; migrations `063`–`066` and the earlier `004/051/058` now carry `COMMENT ON` for every new table and column; the full 79-migration chain applies on a fresh DB.
- Build, `tsc -b`, lint (0 errors), 1,550 backend tests and the frontend dashboard/HIE tests pass.

## Resolved since the unsubmitted review comments

The three comments in the author's pending review are already addressed on the branch: unused scripts removed (`20c809dd`), `COMMENT ON` added to `004/051/058/063/064` (`f50255a1`), and `RESET_PASSWORD_PATH` moved into `auth.constants.ts` (`6758bf2f`).

## Recommended author actions

1. ~~Remove the token from the notification idempotency keys and stored email bodies (`C-1`).~~ **Done and verified live** — commit and push it, then decide whether to purge old rows/logs.
2. Gate dashboard sections by domain permission, drop patient identifiers from the activity feed, and add per-role tests (`C-2`).
3. Decide the migration numbering with PR #137 (`C-3`).
4. Make staff-invite creation atomic with a dedicated superseded marker, and stop returning the setup URL when the email was sent (`W-2`, `W-3`).
5. Verify HIE flags server-side or stop calling them verification (`W-1`).
6. Smaller items: `W-4` to `W-8`, then the pre-existing `completeHospitalSetup` follow-up.
