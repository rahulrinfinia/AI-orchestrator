# Outbound notifications module — product & technical plan

**Project:** `his-global-south`  
**Repo path (future code):** `projects/his-global-south/backend/src/modules/notifications/`  
**Status:** Plan only — no implementation in this document  
**Next step:** Derive slice-level **implementation plan** from this doc (human approval before code)

**Build focus:** Product scope = **exactly four use cases** (priority order below). **Email** for UC-1–UC-3; **UC-4** adds **SMS** (and email) when appointment reminders ship. **Push** is out of this scope (router stub only). Architecture stays channel-extensible for Kafka/microservice later.

---

## 1.1 In-scope use cases (priority order)

| ID | Use case | Caller module (expected) | Channels | Delivery slice |
|----|----------|--------------------------|----------|----------------|
| **UC-1** | Hospital admin invite (migrate existing SMTP) | `platform/org` (`issueHospitalAdminInvite`) | Email | **S1** |
| **UC-2** | Auth password reset + email verification | `auth/betterAuth` hooks | Email | **S2** |
| **UC-3** | Hospital staff invite (admin invites user + role) | `platform/org` or org invite service (staff path) | Email | **S3** |
| **UC-4** | Appointment reminders (e.g. 24h / 1h before) | `frontdesk` + **scheduler/worker** (not only HTTP) | Email + SMS (product rules) | **S4** |

Everything else (push, payer emails, lab-ready SMS, pre-auth notices) is **out of scope** until these four are done.

---

## 1. Goals

| Goal | Detail |
|------|--------|
| **Single notifications boundary** | UC-1–UC-4 via same publisher; SMS only where UC-4 needs it; push later. |
| **No public send API** | No `POST /mail/send` or similar. Domains express *intent*, not delivery. |
| **No direct mail in domain code** | Org, auth, frontdesk, etc. must not import Nodemailer or channel providers. |
| **Kafka-ready, not Kafka-now** | Transport starts in-process (queue / existing patterns); swap to Kafka without changing call sites. |
| **Microservice-ready** | Later: move consumer + providers to a separate process/service; monolith keeps only `publishNotification`. |

---

## 2. Non-goals (this initiative)

- RabbitMQ or Kafka deployment in phase 1.
- **Push notifications** (FCM/APNs/web) — **not in the four-use-case scope**; stub provider only in router.
- **SMS** — **not** for UC-1–UC-3; **real SMS provider required for UC-4** (appointment reminders). WhatsApp = separate product decision (treat as SMS channel extension later if needed).
- Per-hospital SMTP admin UI or DB-stored credentials (can be a later slice).
- Patient-facing in-app notification center UI (only backend delivery plumbing here).
- Replacing the clinical **orchestration** event bus — clinical events stay separate unless we explicitly bridge.

---

## 2.1 Email-first, channel-extensible (core rule)

Foundation first (P0); then ship **one use case per slice** S1→S4.

| Layer | When | Notes |
|-------|------|--------|
| `publishNotification` + envelope | **P0** | SSOT constants; always `channels[]` + `recipients` |
| `channels/email/` | **P0 + S1** | SMTP live before UC-1 migration |
| `channels/sms/` | **S4** (UC-4) | Real provider + env; not a permanent stub for reminders |
| `channels/push/` | **Stub only** | Out of four-use-case scope |
| UC-1 / UC-2 / UC-3 call sites | **S1–S3** | `[NOTIFICATION_CHANNEL.EMAIL]` only |
| UC-4 | **S4** | `[EMAIL]` and/or `[SMS]` per product rule; same publish, multi-channel OK |

**Why this avoids pain later**

1. **No second “mail module”** when push arrives — add `fcm.provider.ts`, wire env, add template slice under same `templateId`.
2. **Domain code unchanged** — appointment reminder later: same `publishNotification`, change `channels` to `['email','sms']`.
3. **Router is the only place** that knows channel count — consumer and transport stay identical for Kafka/microservice split.
4. **Template registry** is keyed by `(templateId, channel)` from day one — email body today; push title/body tomorrow in the same registry file or split per channel under `templates/`.

**Anti-patterns (do not do in v1)**

- A separate `sendEmail()` path that bypasses router/envelope “because we only have email.”
- Defining channel/template strings only in types without `NOTIFICATION_CHANNEL` / `NOTIFICATION_TEMPLATE` in constants.
- Putting Nodemailer in org/auth because “SMS is later anyway.”

---

## 3. Current state (baseline)

| Piece | Location | Behavior |
|-------|----------|----------|
| SMTP config | `backend/src/config/env.ts` | `SMTP_*`, `MAIL_FROM` |
| Send helper | `backend/src/shared/mail.ts` | Nodemailer; `sendHospitalAdminInviteEmail` |
| Caller | `backend/src/modules/platform/org/org.service.ts` | After invite DB write, **awaits** direct email send; `{ sent: false }` → UI copy-link |
| Auth | Better Auth | Email/password; **no** reset/verify email wired (**UC-2**) |
| Staff invite | Platform org / invite APIs | In-app invite; **no** outbound email today (**UC-3**) |
| Appointments | Frontdesk | Comments for SMS/WhatsApp reminders; **no** sender yet (**UC-4**) |
| Async messaging | — | **No Kafka** in repo today |
| Domain bus | `backend/src/modules/orchestration/event-bus.ts` | In-process events; comments describe future Redis Streams / scale-out |

**Doc drift:** Some older docs imply “no outbound email”; code + platform runbook already support optional SMTP for hospital admin invite.

---

## 4. Design principles

1. **One door in** — `publishNotification(...)` from `notifications/publisher/` (only export domain modules should use).
2. **One pipeline out** — Consumer → router → channel providers (email / push / sms).
3. **Stable envelope** — Same JSON shape for in-process queue today and Kafka topic tomorrow.
4. **Fire-and-forget at the edge** — HTTP handlers do not `await` SMTP; they may still return sync data the UI needs (e.g. invite setup URL).
5. **Idempotency** — Every message carries `idempotencyKey`; consumer skips or short-circuits duplicates.
6. **Secrets & links** — Setup URLs and tokens are not logged; Kafka/event payload policy defined per template (see §9).
7. **SSOT constants** — No ad-hoc string literals for channel names, template ids, transport/topic names, or skip reasons in module code; grep repo before adding new values (see §6).

---

## 5. Module structure (target)

```text
backend/src/modules/notifications/
├── notifications.constants.ts   # channels, template ids, message types, topic name (future)
├── notifications.types.ts       # OutboundNotification envelope + channel address types
├── publisher/
│   └── publishNotification.ts   # sole entry for domain modules
├── transport/
│   ├── transport.types.ts       # TransportPort: publish(message)
│   ├── inProcess.transport.ts   # phase 1: queue / defer to consumer
│   └── kafka.transport.ts       # phase 2: stub or implement when Kafka lands
├── consumer/
│   └── notification.consumer.ts   # drain transport → handleNotification
├── router/
│   └── channelRouter.ts         # dispatch by channels[]
├── channels/
│   ├── email/
│   │   ├── smtp.provider.ts     # migrate from shared/mail.ts
│   │   └── email.templates.ts
│   ├── push/
│   │   └── push.provider.ts     # v1: stub (not_configured); later FCM/APNs
│   └── sms/
│       └── sms.provider.ts      # v1: stub (not_configured); later Twilio/regional
├── templates/
│   └── registry.ts              # (templateId, channel) → renderer; v1 only email entries
├── handlers/
│   └── handleNotification.ts    # load template per channel + router
└── index.ts                     # Fastify plugin: start consumer on boot (no public routes)
```

**v1 implementation scope:** Fully implement everything **except** push/SMS provider bodies (stubs are ~10 lines each: implement `ChannelProvider` interface, no-op with metric/log).

**Registration:** `notifications` plugin loads like other modules (`fastify-plugin`); **no** HTTP routes for sending.

**Deprecation:** `shared/mail.ts` → logic moves under `channels/email/`; file removed or thin re-export during migration slice.

---

## 6. Constants & types (SSOT) — no magic strings

All domain comparisons and message fields use **`notifications.constants.ts`** (`as const` + derived types in `notifications.types.ts`). **Do not** scatter channel/template strings as raw literals in org/auth/router.

**Why three keys in `NOTIFICATION_CHANNEL` if only email works today?**

| Concept | Meaning |
|---------|---------|
| **`NOTIFICATION_CHANNEL`** | Full **vocabulary** (EMAIL, PUSH, SMS) — types, router keys, Kafka JSON. |
| **`NOTIFICATION_CHANNEL_ENABLED_V1`** | **What actually sends in v1** — only `EMAIL`. Push/SMS = stub / `SKIPPED_NOT_CONFIGURED`. |
| **Call sites in v1** | `channels: [NOTIFICATION_CHANNEL.EMAIL]` — never “all three” by default. |

Teen values = **allowed channel names for the platform**, not “teen channels live abhi.”

**Conceptual constants (implementation):**

```ts
// notifications.constants.ts

export const NOTIFICATION_CHANNEL = {
  EMAIL: 'email',
  PUSH: 'push',
  SMS: 'sms',
} as const;

export const NOTIFICATION_CHANNEL_ENABLED_V1 = [
  NOTIFICATION_CHANNEL.EMAIL,
] as const;

export const NOTIFICATION_TEMPLATE = {
  HOSPITAL_ADMIN_INVITE: 'hospital_admin_invite',
  AUTH_PASSWORD_RESET: 'auth_password_reset',
  AUTH_EMAIL_VERIFY: 'auth_email_verify',
  STAFF_INVITE: 'staff_invite',
  APPOINTMENT_REMINDER: 'appointment_reminder',
} as const;

/** Maps product use cases to template ids — grep before adding literals */
export const NOTIFICATION_USE_CASE = {
  UC1_HOSPITAL_ADMIN_INVITE: NOTIFICATION_TEMPLATE.HOSPITAL_ADMIN_INVITE,
  UC2_AUTH_PASSWORD_RESET: NOTIFICATION_TEMPLATE.AUTH_PASSWORD_RESET,
  UC2_AUTH_EMAIL_VERIFY: NOTIFICATION_TEMPLATE.AUTH_EMAIL_VERIFY,
  UC3_STAFF_INVITE: NOTIFICATION_TEMPLATE.STAFF_INVITE,
  UC4_APPOINTMENT_REMINDER: NOTIFICATION_TEMPLATE.APPOINTMENT_REMINDER,
} as const;

export const NOTIFICATION_DELIVERY_STATUS = {
  SENT: 'sent',
  SKIPPED_NOT_CONFIGURED: 'skipped_not_configured',
  FAILED: 'failed',
} as const;

export const NOTIFICATION_KAFKA_TOPIC = {
  OUTBOUND: 'his.notifications.outbound',
} as const;
```

```ts
// notifications.types.ts — types derived from constants only

export type NotificationChannel =
  (typeof NOTIFICATION_CHANNEL)[keyof typeof NOTIFICATION_CHANNEL];

export type NotificationTemplateId =
  (typeof NOTIFICATION_TEMPLATE)[keyof typeof NOTIFICATION_TEMPLATE];
```

**Publisher helper (optional):** `channelsForEmailOnly()` → `[NOTIFICATION_CHANNEL.EMAIL]`.

**Anti-pattern:** `if (channel === 'email')` — use `NOTIFICATION_CHANNEL.EMAIL`.

---

## 7. Message contract (`OutboundNotification`)

All producers and consumers use this shape (versioned when needed). **Field values** use SSOT from §6.

```ts
// Conceptual — NotificationChannel / NotificationTemplateId from §6

type OutboundNotification = {
  schemaVersion: 1;
  idempotencyKey: string;
  correlationId?: string;
  organizationId?: string;
  templateId: NotificationTemplateId;
  channels: NotificationChannel[];
  recipients: {
    email?: string;
    phone?: string;
    userId?: string;
    deviceTokens?: string[];
  };
  payload: Record<string, unknown>;
  metadata?: {
    sourceModule: string;
    locale?: string;
  };
};
```

**Example (org invite, v1):**

```ts
publishNotification({
  templateId: NOTIFICATION_TEMPLATE.HOSPITAL_ADMIN_INVITE,
  channels: [NOTIFICATION_CHANNEL.EMAIL],
  recipients: { email: input.email },
  payload: { hospitalName, setupUrl },
  idempotencyKey: `invite:${inviteRowId}`,
  metadata: { sourceModule: 'platform.org' },
});
```

**Multi-channel:** One publish may list multiple `NOTIFICATION_CHANNEL.*` values → router invokes each provider. v1 callers only pass **EMAIL**; push/SMS in `channels[]` hit stub providers until enabled. Failures per channel recorded independently (retry/DLQ later).

**Channel provider interface (conceptual):** Each of `email`, `push`, `sms` implements the same `deliver(renderedContent, recipients)` contract so adding SMS is a new file + registry entry, not a pipeline change.

**Kafka topic (future):** e.g. `his.notifications.outbound` — value = JSON `OutboundNotification`; key = `organizationId` or `idempotencyKey` for partitioning.

---

## 8. How domain code “calls” (no mail API)

| Pattern | Allowed? |
|---------|----------|
| REST API to send email | **No** |
| `sendHospitalAdminInviteEmail()` from org | **No** (remove after migration) |
| `publishNotification({ ... })` | **Yes** — only this |

**Today (phase 1 transport):** `publishNotification` → `InProcessTransport` (in-memory queue or microtask) → same-process consumer.

**Tomorrow (Kafka):** `publishNotification` → `KafkaTransport.produce` — **same function signature** for domain modules.

**Microservice split:** Monolith: `publishNotification` → Kafka. Separate **notification-service**: Kafka consumer only + all `channels/*` providers. Monolith **drops** consumer and SMTP env (optional: keep only producer client).

---

## 9. Use case details (UC-1 – UC-4)

### UC-1 — Hospital admin invite (S1)

**Trigger:** `issueHospitalAdminInvite` (`platform/org`).

1. DB unchanged (invite row, token hash, expiry).
2. `setupUrl` still returned for copy-link UI.
3. `publishNotification`: `NOTIFICATION_TEMPLATE.HOSPITAL_ADMIN_INVITE`, `[NOTIFICATION_CHANNEL.EMAIL]`, payload `{ hospitalName, setupUrl }`, idempotency per invite row.
4. `sent` = published to notifications pipeline, not SMTP ack.

**Invite URL on bus:** Prefer Option A (`setupUrl` in payload) with no URL logging; Option B if security requires before Kafka.

---

### UC-2 — Auth reset & verify (S2)

**Trigger:** Better Auth flows when product enables reset/verify email.

1. Wire Better Auth callbacks (e.g. `sendResetPassword`, verification send) → **`publishNotification` only** — no inline SMTP in `betterAuth.service`.
2. Templates: `AUTH_PASSWORD_RESET`, `AUTH_EMAIL_VERIFY`.
3. Channels: `[NOTIFICATION_CHANNEL.EMAIL]`; payload: action link + expiry (same secret-handling rules as UC-1 links).
4. `requireEmailVerification` product flag: if off, only implement plumbing + tests behind flag until enabled.

---

### UC-3 — Hospital staff invite (S3)

**Trigger:** Hospital admin invites staff (role on invite — pathologist, nurse, etc.).

1. Discover / align with existing org invite API + DB (distinct from `hospital_admin_invites` if separate table).
2. After invite persisted: `STAFF_INVITE` template, email channel, payload: org name, role label, accept/setup link, inviter name (if available).
3. UI: copy-link fallback same pattern as UC-1 when SMTP off or publish fails.
4. Idempotency: per staff-invite row id.

**Note:** UC-1 = **platform** hospital admin; UC-3 = **tenant** staff — same module, different template + caller path.

---

### UC-4 — Appointment reminders (S4)

**Trigger:** **Time-based**, not only user click — cron/scheduler/worker scans upcoming appointments (e.g. 24h and 1h windows).

1. Caller: `frontdesk` (query) + notifications **scheduler** or shared job runner emits `publishNotification`.
2. Template: `APPOINTMENT_REMINDER`; payload: patient name, time, location/dept, reminder offset (`24h` | `1h` — SSOT constant for offsets, not raw strings).
3. Channels (product):
   - Email if patient email on file.
   - SMS if phone on file.
   - May be **one publish with `[EMAIL, SMS]`** or two publishes — pick one rule in implementation plan; idempotency = `appointmentId:offset:channel`.
4. **SMS provider goes live here** (env e.g. regional SMS gateway); email reuses SMTP from P0.
5. Dedup: do not re-send if same idempotency key already processed.

---

## 10. Channel roadmap (scoped to four use cases)

| Channel | When | What to ship |
|---------|------|----------------|
| **Email** | **P0 + S1–S4** | SMTP + templates for all four use cases |
| **SMS** | **S4 (UC-4 only)** | Real `sms.provider.ts` + env; appointment reminders |
| **Push** | **Out of scope** | Stub only until a future initiative |

**Adding push or SMS later (checklist — should stay true after v1):**

1. New provider under `channels/<name>/`.
2. Register provider in `channelRouter` map (or auto-discover from constants).
3. Add `(templateId, channel)` renderers in template registry.
4. Domain (or product) sets `channels` and fills `recipients.phone` / `userId` / `deviceTokens` as needed.
5. Optional: new env vars only on notification worker — monolith still only calls `publishNotification`.

Template registry: **`(templateId, channel)`** — v1 registry rows only where `channel === NOTIFICATION_CHANNEL.EMAIL`; push/SMS rows added later without changing envelope unless new fields require `schemaVersion` bump.

---

## 11. Reliability (phased)

| Phase | Mechanism |
|-------|-----------|
| **1** | In-process queue; best-effort retry in consumer; invite copy-link fallback |
| **2** | **Outbox table** — same DB transaction as business write + relay job to transport (recommended before Kafka prod) |
| **3** | Kafka + consumer group + DLQ topic; at-least-once + idempotency |

Orchestration `event-bus` Redis/Kafka notes remain valid for **clinical** events; notifications may **share infrastructure** later but should keep a **dedicated topic** and consumer group for clarity and microservice extraction.

---

## 12. Config & security

| Concern | Approach |
|---------|----------|
| SMTP secrets | Env on consumer process (`SMTP_*`, `MAIL_FROM`) |
| No URL in logs | Enforce in email provider + consumer (existing mail.ts behavior) |
| PII on Kafka | Encrypt in transit; minimize payload; retention policy |
| Auth emails | **UC-2** — Better Auth hooks → `publishNotification` (SSOT templates) |
| SMS secrets | **UC-4** — env on consumer only; no keys in domain modules |

---

## 13. Testing strategy (when implementing)

- Unit: router, templates, idempotency skip, SMTP provider mocked.
- Integration per slice: UC-1 org invite; UC-2 auth hooks (mocked); UC-3 staff invite; UC-4 scheduler + one appointment fixture.
- No new public route contract tests — publisher is internal.

---

## 14. Delivery phases (four use cases only)

| Phase | Deliverable | Use case |
|-------|-------------|----------|
| **P0 — Foundation** | `notifications` module, SSOT constants (incl. five templates), publisher, in-process transport, consumer, router, **email SMTP live**, push stub, **sms stub** until S4 | — |
| **S1** | Remove `shared/mail` direct usage; UC-1 hospital admin invite via `publishNotification` | UC-1 |
| **S2** | Better Auth hooks; `AUTH_*` templates | UC-2 |
| **S3** | Staff invite path + `STAFF_INVITE` template + tests | UC-3 |
| **S4** | SMS provider live; appointment reminder scheduler/worker; `APPOINTMENT_REMINDER` email + SMS templates | UC-4 |

**Cross-cutting (after S1 or before Kafka prod):** outbox + relay (§11); **Kafka transport** when platform adds Kafka — no change to UC-1–UC-4 call sites.

**Not in this plan’s phases:** push, payer mail, lab alerts, generic “notification center”.

**Implementation plan (slice-wise):** [outbound-notifications-implementation.md](./outbound-notifications-implementation.md) — fill **Approval** there before code.

---

## 15. Related references

- `projects/his-global-south/backend/src/shared/mail.ts` — migrate source
- `projects/his-global-south/backend/src/modules/platform/org/org.service.ts` — UC-1; UC-3 staff invite path TBD in discovery
- `projects/his-global-south/backend/src/modules/auth/betterAuth/` — UC-2
- `projects/his-global-south/backend/src/modules/frontdesk/` — UC-4 queries + reminder hooks
- `projects/his-global-south/backend/src/modules/orchestration/event-bus.ts` — separate concern; do not overload for outbound mail
- Platform runbook — SMTP env for invites

---

## Approval

| Role | Status | Date |
|------|--------|------|
| Product / owner | _Pending_ | |
| Engineering | _Pending_ | |

**Approved for implementation planning:** _No_ — update when human approves; then run `plan-slice` / implementation spec from this document.