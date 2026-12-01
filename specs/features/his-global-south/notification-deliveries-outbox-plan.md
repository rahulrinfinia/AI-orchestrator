# Notification deliveries outbox — implementation plan (v2)

**Project:** `his-global-south`  
**Parent:** [outbound-notifications-module-plan.md](./outbound-notifications-module-plan.md), [outbound-notifications-implementation.md](./outbound-notifications-implementation.md)  
**Code root:** `projects/his-global-south/backend/src/modules/notifications/`  
**Status:** **O1 + O2 implemented** — single migration `064_notification_deliveries.sql` (pre-prod; pgschema for legacy dispatches removed).  
**Supersedes:** v1 of this document (architect audit incorporated)

**Naming:** Physical table **`notification_deliveries`**. Parent plan cross-cutting item **“notification_outbox”** means this same table (outbox pattern, not a second table).

---

## 1. Problem

| Today | Gap |
|-------|-----|
| Sends only in logs | No DB audit / support history |
| `appointment_reminder_dispatches` | Reminder-only dedupe; no unified model |
| In-memory `Set` in `handleNotification` | Lost on restart; not safe multi-replica |
| `publishNotification` `accepted: true` | Means “enqueued”, not “SMTP ok” |
| Publish fails after reminder dispatch insert | Row blocks retry (latent bug) |

**Goals:** One **omnichannel-ready** ledger (email now; SMS/push later). **Unchanged** domain call sites (`publishNotification`). Replace reminder dispatch table after outbox dedupe is proven.

**Non-goals:** Kafka transport, notification microservice, patient inbox UI, default full HTML retention, auto-retry failed sends in v1.

---

## 2. Target design

```text
publishNotification (call sites unchanged)
  → validate envelope (email rules when email ∈ channels)
  → for each channel in channels[]:
        INSERT notification_deliveries (pending)
        ON CONFLICT (idempotency_key) DO NOTHING
  → if zero rows claimed → { accepted: false, reason: duplicate }
  → else enqueue in-process transport (unchanged v1)
        → render template (channel)
        → provider.deliver
        → UPDATE row → sent | failed | skipped_not_configured
        → optional: rendered_subject, rendered_text (not html v1)
```

**One DB row = one channel attempt.**

**Claim before send** — same rule for reminders as for invites (replaces pre-insert in `appointment_reminder_dispatches`).

---

## 3. Idempotency SSOT

### 3.1 Two keys (explicit)

| Key | Scope | Source |
|-----|--------|--------|
| **Envelope** `idempotencyKey` | Caller passes unchanged (tests, logs) | Existing builders / call sites |
| **Outbox** key | **UNIQUE** in DB; **one per channel** | `buildOutboxIdempotencyKey(envelopeKey, channel)` in `notifications.constants.ts` (arrow fn) |

**Pattern:** `{envelopeKey}:{channel}` where `channel` is `NOTIFICATION_CHANNEL.EMAIL` | `SMS` | `PUSH` (SSOT values, not literals in callers).

**Examples (email channel):**

- `hospital_admin_invite:{inviteId}:email`
- `staff_invite:{inviteId}:email`
- `auth_password_reset:{userId}:{token}:email`
- `auth_email_verify:{userId}:{token}:email`
- `appointment_confirmed:{appointmentId}:email`
- `appointment_reminder:{appointmentId}:24h:email`
- `appointment_reminder:{appointmentId}:1h:email`

Envelope keys **stay** as today (`buildAppointmentReminderIdempotencyKey`, etc.) — suffix applied **only inside** notifications module at claim time.

### 3.2 Duplicate semantics

- **DB** is source of truth; **remove** handler in-memory `Set` in slice O1 (not optional cache in v1).
- If **every** channel claim conflicts → `publishNotification` returns `{ accepted: false, reason: NOTIFICATION_PUBLISH_REASON.DUPLICATE }` (new constant in `notifications.constants.ts`).
- If **some** channels claim and **some** conflict (edge: partial — should not happen with same envelope + full channel list); v1: claim all channels in one logical publish atomically — if any conflict on re-publish of same envelope, treat as duplicate for **all** channels (document: callers use stable channel lists per template).

### 3.3 Failed send / retry (v1 policy **A**)

- After claim, SMTP/SMS failure → `status = failed`, `error_message` set.
- **No automatic retry** with same `idempotency_key` (permanent dedupe).
- Ops: manual resend requires **new** business action (new invite row, new token, etc.) or future slice “retry with new key”.

**Reminder job:** On `accepted: false` (validation) or terminal `failed` after send — log warn; **do not** leave a separate orphan ledger row (outbox row reflects truth).

---

## 4. Persisted payload security

Before `INSERT`, build **`payload_json`** via `redactNotificationPayloadForStorage(templateId, payload)`:

| Template family | Redaction |
|-----------------|-----------|
| `AUTH_PASSWORD_RESET`, `AUTH_EMAIL_VERIFY` | Store **no** `resetUrl` / `verifyUrl`; keep `userName`, non-secret fields; `correlation_id` = user id |
| `HOSPITAL_ADMIN_INVITE`, `STAFF_INVITE` | Store **no** `setupUrl` (token in query); keep names, facility display fields, `roleLabel` where applicable |
| Appointment templates | Full operational payload OK (no secrets in URLs today) |

Rendering uses **in-memory envelope payload** (full) in the same request; DB copy is audit-only.

**Tests (O1):** assert stored JSON does not contain `token=`, `setupUrl`, `resetUrl`, `verifyUrl` for auth/invite templates.

---

## 5. Table: `notification_deliveries`

**Migration:** `064_notification_deliveries.sql` + `notifications/pgschema/notification-deliveries.pgschema.ts`.

| Column | Type | Notes |
|--------|------|--------|
| `id` | `uuid` PK | |
| `organization_id` | `uuid` NULL | FK `organizations(id)` ON DELETE SET NULL optional v1 |
| `channel` | `text` NOT NULL | App-enforced `NOTIFICATION_CHANNEL` |
| `template_id` | `text` NOT NULL | App-enforced `NOTIFICATION_TEMPLATE` |
| `status` | `text` NOT NULL | `NOTIFICATION_DELIVERY_STATUS.*` including new **`PENDING`** |
| `idempotency_key` | `text` NOT NULL UNIQUE | Outbox key (§3) |
| `envelope_idempotency_key` | `text` NOT NULL | Caller envelope key (debug) |
| `correlation_id` | `text` NULL | From `OutboundNotification.correlationId` |
| `recipient_email` | `text` NULL | |
| `recipient_phone` | `text` NULL | |
| `recipient_user_id` | `text` NULL | Push future |
| `payload_json` | `jsonb` NOT NULL | **Redacted** (§4) |
| `rendered_subject` | `text` NULL | After successful render |
| `rendered_text` | `text` NULL | v1 snapshot; **no `rendered_html` column in v1** |
| `provider_message_id` | `text` NULL | When SMTP returns messageId |
| `error_message` | `text` NULL | |
| `source_module` | `text` NULL | `metadata.sourceModule` |
| `schema_version` | `smallint` NOT NULL DEFAULT 1 | |
| `created_at` | `timestamptz` NOT NULL DEFAULT now() | |
| `sent_at` | `timestamptz` NULL | On `sent` or terminal `skipped_not_configured` |

**Indexes:**

- `UNIQUE (idempotency_key)`
- `idx_notification_deliveries_org_created ON (organization_id, created_at DESC)`
- `idx_notification_deliveries_correlation ON (correlation_id) WHERE correlation_id IS NOT NULL`
- `idx_notification_deliveries_template_status ON (template_id, status, created_at)`

DB check constraints: **defer to app SSOT v1** (same pattern as many HIS tables).

---

## 6. `publishNotification` contract (clarified)

| Result | Meaning |
|--------|---------|
| `accepted: true` | At least one outbox row **claimed** and message **enqueued** to transport (not SMTP guarantee) |
| `accepted: false`, `duplicate` | All channel claims conflicted |
| `accepted: false`, other | Validation / transport enqueue error (unchanged reasons) |

**Org invite `sent` flag:** Still “pipeline accepted” unless product changes UX to read outbox `status` — document in O1 PR; optional follow-up: set `sent` only when row reaches `sent`.

**Wire always:** `correlationId` → `correlation_id`; `organizationId` → `organization_id` (nullable for auth).

---

## 7. Code map (new / changed)

| Piece | Path | Notes |
|-------|------|--------|
| Constants | `notifications.constants.ts` | `PENDING`, `NOTIFICATION_PUBLISH_REASON`, `buildOutboxIdempotencyKey` |
| Redaction | `delivery/payloadRedaction.ts` | Arrow fns per template |
| Ledger service | `delivery/deliveries.service.ts` | `claimDeliveryRows`, `finalizeDelivery` — **no** `notificationDeliveries.service` prefix |
| Publisher | `publisher/publishNotification.ts` | Claim → duplicate short-circuit → transport |
| Handler | `handlers/handleNotification.ts` | Drop `Set`; finalize via `deliveryIdsByChannel` (§7.1) |
| Router | `router/channelRouter.ts` | Per-channel results → `finalizeDelivery(deliveryId, …)` |
| Reminder job | `scheduler/appointmentReminder.service.ts` | **Remove** `appointment_reminder_dispatches` insert; only `publishNotification` |
| Legacy drop | `DROP` in `064_notification_deliveries.sql` (pre-prod squash; never shipped old 064/066) | — |

**Validation:** Keep `validateNotificationEmailPayload` when `EMAIL ∈ channels`. O4 adds SMS validator — out of O1 scope.

**Call sites:** `org.service`, `betterAuthNotificationBridge`, `appointmentScheduled.subscriber` — **no `publishNotification` signature changes**. Auth bridge **may** set `correlationId: user.id` on the envelope (optional field only).

**Conventions:** All new functions arrow functions; status strings from `NOTIFICATION_DELIVERY_STATUS` only.

### 7.1 Implementation clarifications (re-audit — do this in O1)

**1. Multi-channel claim = one database transaction**

`claimDeliveryRows` inserts **one row per channel** in a **single transaction**. Either **all** channel rows are created, or **none** (rollback on any `ON CONFLICT` / error). Then: if nothing claimed → `duplicate`; never leave “half claimed” email+SMS rows (needed before O4 omnichannel).

**2. Finalizing rows after send — chosen approach**

After claim, attach **`deliveryIdsByChannel: Record<NotificationChannel, string>`** (delivery row `uuid`s) on the in-process message passed to the handler (internal to notifications module — not part of public Kafka envelope until a future `schemaVersion` bump).

- `routeNotificationToChannels` returns per-channel results; `finalizeDelivery(deliveryId, result)` updates by **id**.
- **Do not** rely on a second lookup by outbox key in v1 (simpler handler, fewer races).

**3. Auth emails — `correlation_id` for support**

In `betterAuthNotificationBridge`, set `correlationId: input.user.id` on both password-reset and email-verify publishes. Keeps `organization_id` null; support can query `WHERE correlation_id = :userId`.

**4. Terminal status when SMTP is off**

O1 acceptance includes: provider returns `skipped_not_configured` → row status `skipped_not_configured` + `sent_at` set (terminal), not left `pending`.

---

## 8. Slices (revised)

### O1 — Outbox + all email paths (includes reminder dedupe migration)

**Single PR preferred** (avoids triple dedupe: dispatch table + outbox + Set).

**Includes:**

1. Migration `064_notification_deliveries.sql` + pgschema.
2. Claim/finalize on every `publishNotification`.
3. Payload redaction.
4. Reminder job: delete `appointment_reminder_dispatches` usage.
5. Remove handler in-memory dedupe.
6. §7.1 clarifications (transaction claim, `deliveryIdsByChannel`, auth `correlationId`, skipped SMTP status).

**Acceptance:**

1. All **6** templates create `pending` → terminal status on mock SMTP (`sent`, `failed`, or `skipped_not_configured`).
2. Duplicate envelope publish → `duplicate`, no second provider call.
3. Auth row: `organization_id` null; `correlation_id` when provided.
4. Stored payload redaction tests pass (§4).
5. Reminder tick: at most **one** email per `(appointment, offset)`; concurrent claim test (two parallel claims → one row).
6. `npm run lint`, `npm run build`, `npm run test -- src/modules/notifications` green; touch org tests if invite assertions change.

---

### O2 — Drop legacy reminder table (**done**, squashed)

**Scope:** One migration `064_notification_deliveries.sql` (DROP legacy table if any + CREATE ledger); old reminder-dispatch migration files never shipped.

**Local ledger cleanup** (only if you ran deleted filenames): align filename to `064_notification_deliveries.sql` or delete orphan rows — see below.

---

### O3 — Hardening (optional, separate)

- Stuck `pending` > N minutes metric / log alert.
- `provider_message_id` from Nodemailer response when available.
- Doc: update [outbound-notifications-implementation.md](./outbound-notifications-implementation.md) cross-cutting row to `notification_deliveries`.

---

### O4 — Omnichannel

- SMS rows; channel-aware validation; `rendered_text` for SMS body snapshot.
- Push `skipped_not_configured` rows.

---

### O5 — Kafka (parent plan)

- Transport reads/writes same table; call sites unchanged.

---

## 9. Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Multi-replica double send | UNIQUE `idempotency_key`; claim before enqueue; concurrent test in O1 |
| Stuck `pending` | O3 metric; manual UPDATE policy in runbook |
| PHI in `payload_json` | Redact URLs; no html column v1 |
| Invite `sent` vs SMTP | Document; optional UI read outbox later |
| SMS without validator | O4 only |

---

## 10. Validation commands

```bash
cd projects/his-global-south/backend && npm run lint && npm run build
cd projects/his-global-south/backend && npm run test -- src/modules/notifications
cd projects/his-global-south/backend && npm run test -- src/modules/platform/org
```

---

## 11. Rollout

1. **O1** → smoke: invite + password reset + book appointment → rows in `notification_deliveries`.
2. **O2** → drop old table after soak.
3. Monitor stuck `pending` in Loki.

---

## 12. Architect audit — resolved in v2

| Finding | Resolution |
|---------|------------|
| Dual idempotency confusion | §3.1 envelope vs outbox; DB only |
| `accepted` meaning | §6 |
| URL/token in DB | §4 redaction |
| Reminder orphan dispatch | O1 removes dispatch insert; failure → `failed` row §3.3 |
| O1/O2 overlap | Merged reminder work into **O1** |
| Handler `Set` | Removed in O1 |
| `notification_outbox` vs `notification_deliveries` | § header alias |
| Service naming | `delivery/deliveries.service.ts` |
| Multi-replica | O1 concurrent claim test |
| `correlation_id` | §6 wire |
| Partial multi-channel claim | §7.1 transaction |
| Finalize which row | §7.1 `deliveryIdsByChannel` |
| Auth support queries | §7.1 `correlationId: user.id` |

---

## Approval

**Human approval required before implement-slice / coding.**

| Role | Name | Date | Approved |
|------|------|------|----------|
| Product / owner | | | ☐ |
| Engineering | | | ☐ |

**Notes after review:**

- (empty)