# Outbound notifications — implementation plan (slice-wise)

**Project:** `his-global-south`  
**Parent plan:** [outbound-notifications-module-plan.md](./outbound-notifications-module-plan.md)  
**Code root:** `projects/his-global-south/`  
**Status:** Implementation in progress — **P0–S4 done** (outbox/Kafka hardening next per cross-cutting).

**P0 completed:** `backend/src/modules/notifications/` + `build-app` plugin register + unit tests + `.env.development` SMTP comments.

**S1 completed:** `issueHospitalAdminInvite` → `publishNotification`; `shared/mail.ts` removed.

**S2 completed:** Better Auth `sendResetPassword` + `emailVerification.sendVerificationEmail` → bridge → `publishNotification`; platform admin `reset_password` calls Better Auth `request-password-reset` (triggers same email path).

**S3 completed:** Migration `063_staff_invites.sql`, `POST /api/platform/organizations/:id/staff-invites`, `STAFF_INVITE` email. **Follow-up:** frontend `/auth/staff-invite` accept flow + DB migrate on deploy.

---

## 0. Summary

| Slice | PR focus | UC |
|-------|----------|-----|
| **P0** | `notifications` module + Resend SMTP + in-process transport | Foundation |
| **S1** | Hospital admin invite migration | UC-1 |
| **S2** | Better Auth reset/verify email | UC-2 |
| **S3** | Staff invite email | UC-3 |
| **S4** | Appointment reminders + SMS provider | UC-4 |

**Suggested branch naming:** `feat/notifications-p0` → merge; then `feat/notifications-s1`, etc. (or one epic branch if team prefers).

**Conventions:** Arrow functions for all new code; SSOT in `notifications.constants.ts`; grep before new domain literals (see hub rules).

---

## 0.1 Email provider — Resend SMTP (ops, not code secrets)

Production/dev should use **environment variables** only. **Do not** commit API keys or paste passwords into this repo.

| Setting | Value for Resend |
|---------|------------------|
| `SMTP_HOST` | `smtp.resend.com` |
| `SMTP_PORT` | `465` |
| `SMTP_SECURE` | `true` (TLS on 465) |
| `SMTP_USER` | `resend` (Resend convention) |
| `SMTP_PASS` | Resend **API key** (set in secret store / `.env` local only) |
| `MAIL_FROM` | `FlowMD.Alert@apeiro.digital` |

**Verify:** Resend dashboard — domain `apeiro.digital` (or sender) verified; otherwise mail bounces.

**Doc updates (chore in P0 or S1):** `docs/platform/PLATFORM-ADMIN-RUNBOOK.md` (or env example) — add Resend block; **never** check in real `SMTP_PASS`.

**Existing code:** `backend/src/config/env.ts` already exposes `SMTP_*` and `MAIL_FROM` — no new env keys required for email in P0–S3 unless SMS adds its own in S4.

### 0.1.1 Configuration source — `.env` only (no hardcoding)

| Rule | Detail |
|------|--------|
| **Where ops sets values** | `projects/his-global-south/backend/.env` (local) or deployment secret store mapped to env vars (staging/prod) |
| **Where code reads** | **Only** `backend/src/config/env.ts` → imported by `channels/email/smtp.provider.ts` (and SMS provider in S4) |
| **Forbidden** | Resend host/key/sender in TS constants, git, or this orchestrator spec — example values in docs use placeholders only |
| **`.env.example`** | Update in P0/S1 with keys below, empty or dummy values for `SMTP_PASS` |

**Example `.env` block (commit `.env.example`, not `.env`):**

```bash
SMTP_HOST=smtp.resend.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=resend
SMTP_PASS=<Resend API key>
MAIL_FROM=FlowMD.Alert@apeiro.digital
```

If any SMTP var missing → provider treats email as **not configured** (same as today: publish may succeed, channel skips or copy-link UX).

**S4 SMS:** same pattern — new `SMS_*` keys in `env.ts` + `.env.example`, read only inside `channels/sms/sms.provider.ts`.

---

## 0.2 Architecture constraints (from parent plan)

| Constraint | Implementation |
|------------|----------------|
| Single entry | Domain modules call `publishNotification` only |
| No public mail API | No routes under `/api/.../send-email` |
| Kafka later | `transport/inProcess.transport.ts` first; `kafka.transport.ts` interface-ready |
| Clinical event bus | No mail **listeners** on `orchestration/event-bus`; all outbound mail via `publishNotification` / `publishAppointmentConfirmed` |
| UC scope | Only UC-1–UC-4; push = stub |

---

## P0 — Foundation

**Goal:** Runnable notifications plugin, email sends in dev with Resend env, consumer drains in-process queue.

### P0.1 New files (`backend/src/modules/notifications/`)

| File | Purpose |
|------|---------|
| `notifications.constants.ts` | `NOTIFICATION_CHANNEL`, `NOTIFICATION_TEMPLATE`, `NOTIFICATION_USE_CASE`, `NOTIFICATION_DELIVERY_STATUS`, `NOTIFICATION_KAFKA_TOPIC`, appointment reminder offsets (when needed in S4) |
| `notifications.types.ts` | `OutboundNotification`, `NotificationChannel`, `NotificationTemplateId`, `ChannelProvider`, transport port types |
| `publisher/publishNotification.ts` | Validate envelope; delegate to transport |
| `transport/transport.types.ts` | `NotificationTransportPort` |
| `transport/inProcess.transport.ts` | Queue + schedule consumer tick (setImmediate / microtask) |
| `transport/kafka.transport.ts` | **Stub** throwing or no-op with log `not_implemented` |
| `consumer/notification.consumer.ts` | Dequeue; call `handleNotification` |
| `handlers/handleNotification.ts` | Idempotency cache (in-memory v1); template load; router |
| `router/channelRouter.ts` | Map `NOTIFICATION_CHANNEL.*` → provider |
| `channels/email/smtp.provider.ts` | Nodemailer; port logic from `shared/mail.ts` |
| `channels/push/push.provider.ts` | Return `SKIPPED_NOT_CONFIGURED` |
| `channels/sms/sms.provider.ts` | **Stub** until S4 |
| `templates/registry.ts` | `(templateId, channel)` → render fn; P0: empty or test template only |
| `templates/email/hospitalAdminInvite.ts` | Move text body from `mail.ts` (used in S1) |
| `index.ts` | `fp` plugin: start consumer, register nothing HTTP |
| `__tests__/publishNotification.test.ts` | Mock transport |
| `__tests__/channelRouter.test.ts` | Email vs stub push/sms |
| `__tests__/smtp.provider.test.ts` | Mock nodemailer |

### P0.2 Modify

| File | Change |
|------|--------|
| `backend/src/app.ts` or module registrar (grep `register.*Plugin`) | `await fastify.register(notificationsPlugin)` |
| `backend/src/shared/mail.ts` | **No delete in P0** — S1 migrates callers first |

### P0.3 Idempotency (P0 minimal)

- In-process `Set` or LRU keyed by `idempotencyKey` for duplicate publishes in same process (document limitation).
- S4+ / outbox can harden.

### P0.4 P0 acceptance

| # | Criterion | Validation |
|---|-----------|------------|
| 1 | Plugin boots without SMTP | Integration smoke: server start |
| 2 | With Resend env, test publish delivers email | Manual or integration test with mocked transport in CI; optional manual staging |
| 3 | Push/SMS channels do not throw on router | Unit test |
| 4 | `npm run build` + notifications unit tests pass | CI |

### P0.5 Commands

```bash
cd projects/his-global-south/backend
npm run build
npm run test -- --testPathPattern=notifications
npm run lint
```

---

## S1 — UC-1 Hospital admin invite

**Goal:** `issueHospitalAdminInvite` uses `publishNotification`; remove direct `sendHospitalAdminInviteEmail` await for SMTP.

### S1.0 Discovery (start of slice)

- Confirm `org.service.ts` → `issueHospitalAdminInvite` line refs `sendHospitalAdminInviteEmail`.
- Confirm API response shape `{ url, sent }` for platform UI; agree `sent` = publish accepted (parent plan).

### S1.1 Modify

| File | Change |
|------|---------|
| `backend/src/modules/platform/org/org.service.ts` | After DB + `setupUrl`, `publishNotification({ templateId: NOTIFICATION_TEMPLATE.HOSPITAL_ADMIN_INVITE, channels: [NOTIFICATION_CHANNEL.EMAIL], ... })`; import from notifications publisher only |
| `backend/src/shared/mail.ts` | Delete or re-export deprecated shim → remove in same PR if nothing else imports |
| Platform org tests | Update mocks: expect publish, not direct mail |

### S1.2 Templates

- Register `(HOSPITAL_ADMIN_INVITE, EMAIL)` in `templates/registry.ts`.
- Subject/body match current `mail.ts` (no setup URL in logs).

### S1.3 S1 acceptance

| # | Criterion | Validation |
|---|-----------|------------|
| 1 | No `sendHospitalAdminInviteEmail` in org module | `rg sendHospitalAdminInviteEmail` |
| 2 | Invite API still returns `url` | Existing integration test |
| 3 | `sent` reflects publish success | Unit/integration |
| 4 | SMTP failure does not break invite row | Test: transport throws → DB committed, `sent: false` or equivalent |

### S1.4 PR boundary

Single PR: P0 can merge first, or **P0+S1** if team wants one tracer. Prefer **P0 then S1** for smaller review.

---

## S2 — UC-2 Auth password reset & email verify

**Goal:** Better Auth sends via `publishNotification`.

### S2.0 Discovery

- Read `backend/src/modules/auth/betterAuth/betterAuth.service.ts` — which options exist for custom email (`emailAndPassword`, plugins).
- Check `requireEmailVerification` flag in env; implement hooks even if flag off, gated in hook body.

### S2.1 Implement

| File | Change |
|------|---------|
| `betterAuth.service.ts` (or small `betterAuth.emailBridge.ts`) | On reset/verify URL generation → `publishNotification` with `AUTH_PASSWORD_RESET` / `AUTH_EMAIL_VERIFY` |
| `templates/email/authPasswordReset.ts` | New |
| `templates/email/authEmailVerify.ts` | New |
| `notifications.constants.ts` | Ensure templates exist (from P0) |

**Rules:** No nodemailer in auth module; links not logged.

### S2.2 Feature flags

- If product keeps `requireEmailVerification: false`, hook still unit-tested with mock publisher; E2E when flag on.

### S2.3 Tests

- Unit: bridge called with correct `templateId` and `idempotencyKey` (e.g. user id + token id).
- Integration (optional): mock Better Auth flow.

### S2.4 S2 acceptance

| # | Criterion | Validation |
|---|-----------|------------|
| 1 | Reset flow triggers publish when enabled | Manual / test |
| 2 | Auth module has no SMTP imports | `rg nodemailer auth/` |
| 3 | Lint + build | CI |

---

## S3 — UC-3 Hospital staff invite

**Goal:** Tenant admin invite staff by role → email with accept link.

### S3.0 Discovery (mandatory before coding)

| Question | Where to look |
|----------|----------------|
| Staff invite API handler | `backend/src/modules/platform/org/` or `auth/rbac/` |
| DB table / token pattern | migrations `*invite*` |
| Frontend copy-link? | platform org setup UI |

**Output:** Add 3–5 lines to PR description: table name, handler fn, URL builder.

### S3.1 Implement

| File | Change |
|------|---------|
| Staff invite service (discovered path) | After persist → `publishNotification` + `STAFF_INVITE` |
| `templates/email/staffInvite.ts` | Org name, role, link, inviter |
| Org/platform tests | Publish asserted |

### S3.2 Differentiate UC-1 vs UC-3

- `idempotencyKey` prefix: `hospital_admin_invite:` vs `staff_invite:` (constants in `notifications.constants.ts`).

### S3.3 S3 acceptance

| # | Criterion | Validation |
|---|-----------|------------|
| 1 | Staff invite path publishes `STAFF_INVITE` | Integration |
| 2 | UC-1 unchanged | Regression org tests |
| 3 | Copy-link fallback if publish/SMTP off | Same pattern as UC-1 |

---

## S4 — UC-4 Appointment reminders (email + SMS)

**Goal:** Scheduled job finds appointments in 24h / 1h windows; multi-channel publish.

### S4.0 Discovery

| Question | Where |
|----------|--------|
| Appointment table & status filters | `frontdesk` module, schema |
| Patient email/phone fields | patient / visit tables |
| Existing reminder comment | `frontdesk/handlers.ts` |

### S4.1 New / modify

| File | Purpose |
|------|---------|
| `notifications.constants.ts` | `APPOINTMENT_REMINDER_OFFSET` — `H24`, `H1` (SSOT) |
| `channels/sms/sms.provider.ts` | Real provider (Twilio / regional — **product pick**; env `SMS_*`) |
| `templates/email/appointmentReminder.ts` | |
| `templates/sms/appointmentReminder.ts` | Short text |
| `scheduler/appointmentReminder.job.ts` (or under `frontdesk/jobs/`) | Cron entry; queries DB; publishes per rules |
| App bootstrap | Register cron only if env `APPOINTMENT_REMINDERS_ENABLED=true` |

### S4.2 Channel rules (default for implement unless product changes)

- If patient has email → include `NOTIFICATION_CHANNEL.EMAIL`.
- If patient has phone → include `NOTIFICATION_CHANNEL.SMS`.
- One `publishNotification` per appointment per offset with `channels: [...]` array.
- `idempotencyKey`: `appointment_reminder:{appointmentId}:{offset}:{channel}` or single key per offset if multi-channel atomic — **pick one in PR**; document in constants.

### S4.3 SMS env (SSOT names — values in secret store)

```text
SMS_PROVIDER=...        # e.g. twilio
SMS_ACCOUNT_SID=...
SMS_AUTH_TOKEN=...
SMS_FROM_NUMBER=...
```

(Exact names aligned with chosen provider in S4 PR.)

### S4.4 S4 acceptance

| # | Criterion | Validation |
|---|-----------|------------|
| 1 | Job does not double-send same idempotency key | Unit |
| 2 | Email path uses Resend SMTP | Integration mock |
| 3 | SMS called when phone present | Unit mock provider |
| 4 | No HTTP endpoint for reminders | grep routes |

---

## Cross-cutting (any slice after S1)

| Item | When | Notes |
|------|------|-------|
| **Outbox table** | Before Kafka prod | Table `notification_deliveries` — [notification-deliveries-outbox-plan.md](./notification-deliveries-outbox-plan.md) v2 |
| **Kafka transport** | Platform Kafka ready | Implement `kafka.transport.ts`; consumer optional second process |
| **Remove in-memory idempotency** | With outbox | DB unique on `notification_deliveries.idempotency_key` |

---

## Testing matrix (all slices)

| Layer | Path pattern |
|-------|----------------|
| Unit | `backend/src/modules/notifications/__tests__/*.test.ts` |
| Platform org | existing org integration tests updated S1/S3 |
| Auth | `backend/src/modules/auth/betterAuth/__tests__/` S2 |
| Frontdesk | new job tests S4 |

**Regression:** After each slice, run platform hospital create + invite smoke if available.

---

## Validation (full stack before each PR)

```bash
cd projects/his-global-south/backend && npm run build && npm run lint
cd projects/his-global-south/backend && npm run test -- --testPathPattern='notifications|org.*invite|betterAuth'
cd projects/his-global-south && npx tsc -b   # if monolith root script
```

---

## Risk register

| Risk | Mitigation |
|------|------------|
| Resend domain/sender not verified | Verify in Resend before S1 staging test |
| `setupUrl` on in-process queue | No logging; Kafka later uses same rule |
| UC-3 wrong handler | S3 discovery gate |
| Appointment job load | Batch query + limit; feature flag |
| User pasted API key in chat | Rotate key in Resend; use env only |

---

## 8. Approval

Plans and PRDs must include this block before implement phase.

- [ ] Product — UC-1–UC-4 acceptance matches scope; SMS vendor for S4 agreed
- [ ] Tech — parent plan + AD constraints; Resend via existing `SMTP_*` env
- [ ] Ops — Resend API key in secret store; `MAIL_FROM=FlowMD.Alert@apeiro.digital` allowed
- [ ] **Approved by:** ___
- [ ] **Date:** YYYY-MM-DD

**Agent rule:** Do not implement until all boxes are checked and approver name is filled.

---

## References

- [outbound-notifications-module-plan.md](./outbound-notifications-module-plan.md)
- `projects/his-global-south/backend/src/shared/mail.ts` (S1 remove)
- `projects/his-global-south/backend/src/config/env.ts`