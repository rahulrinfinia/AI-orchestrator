# Chore: PR #136 — fix plan for ALL review findings

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` (branch `feat/dashboard-hie-registry-and-catalog`, PR #136) |
| **Source** | `reports/code-reviews/pr-136-his-global-south-review-2026-12-09.md` (C-1…C-3, W-1…W-8, pre-existing item, S-1…S-4) |
| **Detailed sub-plan** | C-2 → [his-global-south-pr136-c2-dashboard-section-gating.md](./his-global-south-pr136-c2-dashboard-section-gating.md) |
| **Status** | **IMPLEMENTED and tested (2026-12-09) — working tree only, not committed or pushed.** See the status tracker in `reports/code-reviews/pr-136-his-global-south-review-2026-12-09.md` |

Every fix below is the recommendation from the review. Items marked **Decision** carry a recommended default; "approved" means all defaults are accepted.

## Findings → fixes

| ID | Finding | Recommended fix | Phase |
|----|---------|-----------------|:--:|
| **C-1** | Reset/verify tokens persisted + logged | **Done locally** (key fingerprint, `rendered_text` redaction, tests, live-verified). Remaining: commit + push. **Decision D1:** old rows/logs — *skip purge* (all DBs are dropped and rebuilt; only check log retention) | 0 |
| **C-2** | Dashboard returns finance + patient data to every role | Per-section permission gating, key omitted when not allowed (see sub-plan; D1–D4 already locked) | 1 |
| **W-4** | Fabricated `recent_activity` rows | Delete the synthetic fallback (inside C-2 work) | 1 |
| **W-5** | `console.*` + duplicate logging in dashboard backend | Use shared `logger`, log once (inside C-2 work: controller + `statsPipeline.ts` ×3) | 1 |
| **W-6** | `Record<string, unknown>` DTOs | `recent_activity.details`: **drop from the response** (no frontend reader; it also leaked raw audit details) — inside C-2. Notification payload typing: **Decision D5** — defer (≈20 signatures, separate refactor) | 1 / later |
| **W-8** | 34 queries per call, no cache | Gated groups no longer run their queries (inside C-2). TTL cache: **Decision D5** — defer (new pattern) | 1 / later |
| **W-2** | Staff invite persist is non-atomic; `accepted_at` reused as "superseded" | In `persistAndPublishStaffInvite`: one `db.transaction` that **deletes** the previous open invites for that org+email and inserts the new one; stop writing `accepted_at` for superseded rows. **Decision D2:** delete vs new `superseded_at` column — *delete* (no schema change, unused tokens, S-1 keeps `accepted_at` = real acceptance) | 2 |
| **W-3** | Invite setup URL (raw token) returned on every response | Backend returns `staff_invite_url` / `admin_invite_url` **only when the email was not sent** (`sent === false`); frontend dialogs (`AddClinicalStaffDialog`, `AddPersonnelDialog`, hospital `new`/`edit` pages) show the link only in that case. **Decision D3:** apply to hospital-admin invite too — *yes* | 2 |
| **S-4** | No per-caller rate limit on invite creation | Add `config.rateLimit` (same shape as `setupLimit`, per-user key) to `POST …/staff-invites`, clinical-staff and personnel create routes | 2 |
| **Pre-existing** | `completeHospitalSetup` has the S-1 non-atomic writes | Apply the S-1 pattern (claim + writes in one transaction, compensating Better Auth cleanup, caches after commit) + tests. **Decision D4:** include now — *yes* (pattern already in the codebase) | 2 |
| **C-3** | Migration prefixes 063/064 reused; 065/066 clash with PR #137 | **Final (Option C, 2026-12-09):** this PR's four migrations are **065 `staff_invites`, 066 `notification_deliveries`, 070 `facility_hie_registry_fields`, 071 `practitioner_qualifications_hie_fields`**. PR #137 already uses 067–069, so neither PR needs to renumber the other. Updated the filename mention in `scripts/api-test-appointment-booking-email.ts` and each file's header comment. Verified: #136 + #137 migrations apply together on a fresh scratch DB (063–071, unique prefixes). *(An earlier draft of this plan used 065–068; it collided with #137's 067–069.)* | 3 |
| **W-7** | 8 env vars not in the env templates | Add `MAIL_REPLY_TO`, `FLOWMD_EMAIL_LEGAL_LINE`, `APPOINTMENT_REMINDERS_ENABLED`, `APPOINTMENT_REMINDER_JOB_INTERVAL_MS`, `SMS_PROVIDER`, `SMS_ACCOUNT_SID`, `SMS_AUTH_TOKEN`, `SMS_FROM_NUMBER` (with defaults/comments) to `backend/env.{development,staging,production}.template`; dev and staging templates also lack the whole SMTP block — mirror production's | 3 |
| **W-1** | `hie_verified` and `hie_registry_snapshot` are client-asserted | Server-side verification: when the body claims `hie_verified: true`, the server re-queries the Kenya registry and compares identifier/registration number; on match it stores server-obtained fields (client snapshot ignored), on mismatch `422 HIE_VERIFICATION_MISMATCH`, on registry outage `502 HIE_REGISTRY_UNAVAILABLE` (fail closed — user can save unverified). Platform must not import `hieIntegration` (§1.4) so use the existing injected-hook pattern (`setPasswordResetRequester` style) wired in `orchestration/handlers.ts`. **Decision D7:** do now as the last item, in its own commit (largest piece; can be split into a separate PR) | 4 |
| **S-1** | FE `console.error` in dashboards | Defer (cosmetic) | later |
| **S-2** | Invite blocks emails that already have a login (any org) | Product question — no code change; note in PR description | – |
| **S-3** | PR is 370 files | Not fixable here; mention in PR description | – |

## Phases and commits (one conventional commit per finding group)

0. **Land C-1** — commit + push `fix(auth,notifications): stop persisting and logging Better Auth tokens…`; discard the author's stale pending GitHub review (its 3 comments are already fixed).
1. **C-2 (+W-4, W-5, W-6 dashboard, W-8 partial)** — `fix(platform): gate dashboard stats sections by permission`.
2. **Invites and onboarding** — `fix(platform): make staff invite creation atomic`, `fix(platform): return invite links only when email was not sent` (backend + frontend), `fix(platform): rate-limit invite creation`, `fix(platform): make completeHospitalSetup atomic`.
3. **Housekeeping** — `chore(db): renumber PR #136 migrations to 065, 066, 070, 071`, `chore(config): document mail, SMS and reminder env vars`.
4. **W-1** — `fix(platform): verify HIE registry claims server-side`.
5. **Close-out** — update the review report with per-finding status/evidence; optionally post a summary comment on the PR (only when asked).

## Verification standard (same bar as C-1, per finding)

- Unit tests + at least one test that **fails on the old code** (mutation check).
- `npm run build`, `npx tsc -b`, `npm run lint`, full backend and relevant frontend suites.
- **Live test on the Docker stack** (API + Postgres + Redis) with seeded users where the change is observable: C-2 role matrix (`lab.tech`, `opd.nurse`, doctor, receptionist, biller, admin); W-2/W-3/S-4/`completeHospitalSetup` via the real invite endpoints (link hidden when sent, link shown when SMTP fails, atomicity by forcing a failure, 429 after the limit); W-1 against the seeded Kenya UAT integration (match, mismatch, outage); C-3/W-7 by applying the full migration chain on a fresh scratch database.
- Cleanup after every live test (throwaway users, orgs, deliveries) with leftover counts printed.

## Out of scope / deferred

Notification payload discriminated union (W-6 notifications part), dashboard TTL cache (W-8 remainder), masking patient names to initials for clinical viewers, frontend `console.error` cleanup (S-1), a dedicated finance permission.

## Risks

- **C-3** changes migration filenames: any DB that applied the old names would re-run them (all statements are `IF NOT EXISTS`/idempotent), and the team already drops and recreates databases; PR #137 must renumber too.
- **W-3** changes the invite API response and two frontend dialogs; if SMTP is not configured the admin still gets the link (that is the intended fallback).
- **W-1** depends on DHA availability; fail-closed means a facility/practitioner cannot be saved as *verified* during a DHA outage (it can still be saved unverified).
- **C-2** is an API contract change (sections omitted) on an endpoint introduced in this PR.

## Decisions (defaults = recommendation)

| # | Decision | Default |
|---|----------|---------|
| D1 | Purge old token rows/logs after C-1 | Skip (DBs are rebuilt); check log retention only |
| D2 | Superseded staff invites | Delete in the same transaction (no new column) |
| D3 | Hide invite URL when email sent — also for hospital-admin invite | Yes, both |
| D4 | Make `completeHospitalSetup` atomic now | Yes |
| D5 | Defer notification payload typing, dashboard cache, FE `console.error` | Defer |
| D6 | Migration numbering — superseded by Option C: #136 uses 065, 066, 070, 071; #137 keeps 067–069; merge order no longer matters | Done |
| D7 | W-1 server-side verification now (last, own commit) | Yes |

C-2 decisions (D1–D4 in its own plan) are already locked and unchanged.

## Approval

**Status: APPROVED by the author on 2026-12-09 and implemented** (decisions D1–D7 as recommended).
