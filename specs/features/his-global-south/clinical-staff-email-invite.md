# Clinical & personnel onboarding — email invite from roster UI

**Project:** `his-global-south`  
**Parent:** [outbound-notifications-implementation.md](./outbound-notifications-implementation.md) (UC-3 `staff_invite`), [outbound-notifications-module-plan.md](./outbound-notifications-module-plan.md)  
**Code roots:**  
- Backend: `projects/his-global-south/backend/src/modules/platform/org/`, `.../providerMaster/`  
- Frontend: `projects/his-global-south/src/components/clinicalStaff/`, `.../personnel/`, `projects/his-global-south/src/pages/auth/StaffSetup.tsx`  
**Status:** Implemented (see `feat/clinical-staff-email-invite` / local branch)  
**Branch (implement):** `feat/clinical-staff-email-invite` (suggested)

---

## Approval

| Role | Name | Date | Approved |
|------|------|------|----------|
| Product / requester | Rahul | 2026-12-03 | ☑ (implement requested) |
| Engineering | Cursor agent | 2026-12-03 | ☑ |

**Do not implement until the Approval table has at least one checked approver.**

---

## 1. Problem

| Today | Gap |
|-------|-----|
| **Clinical Staff → Add → New account** | Hospital admin types **password**; direct Better Auth sign-up; **no email** |
| **Personnel → Add → New account** | Same admin-password pattern |
| **`POST .../staff-invites`** + `/auth/staff-invite` | Works (email + self-service password) but **no hospital-admin UI**; duplicates roster “create” |
| Hospital admin onboarding | **Platform → Add hospital** already uses invite + `/auth/hospital-setup` — good reference UX |

**User expectation:** When adding new staff from **Clinical Staff** (or **Personnel**), send an **invite email** (or show setup link); staff sets password on **`/auth/staff-invite`**; daily login stays **`/auth`**. Admin never sets staff password.

**Goals**

- One onboarding mechanism for “new login from roster”: `staff_invites` + `publishNotification` (`staff_invite`).
- Hospital admin discovers flow **only** from roster dialogs (no orphan API-only path required for product).
- Department / specialty (clinical) preserved from invite through accept.

**Non-goals (this slice)**

- Pending-invites table in Clinical Staff UI (v1.1 optional).
- Replacing **Promote existing user** tabs.
- Changing hospital admin (platform create) flow.
- Auto-retry / resend-invite UI (v1.1).

---

## 2. Target UX

### 2.1 Clinical Staff — Add clinical staff → **New account**

1. Admin enters: email, first name, last name (optional), clinical role, department, specialty.
2. **No password field.**
3. Submit → toast + success panel (mirror `platform/pages/hospitals/new.tsx`):
   - If `staffInviteSent`: “Email sent to …”
   - Else: “Email not configured — copy setup link”
   - Read-only `staffInviteUrl`, **Copy link** button.
4. Invitee opens link → `/auth/staff-invite` → password → redirect `/auth`.
5. After accept, user appears on **Clinical Staff** roster (credentialed role + dept/specialty).

### 2.2 Personnel — Add → **New account**

Same pattern; personnel roles only; no specialty field; department optional.

### 2.3 Promote existing user

Unchanged on both screens.

### 2.4 Flow (mermaid)

```mermaid
sequenceDiagram
  participant Admin as Hospital admin
  participant UI as Clinical Staff dialog
  participant API as POST /clinical-staff
  participant Org as issueStaffInvite
  participant Mail as publishNotification
  participant Staff as Invitee
  participant Setup as /auth/staff-invite

  Admin->>UI: New account (no password)
  UI->>API: action create + role/dept/specialty
  API->>Org: staff_invites row + email
  Org->>Mail: staff_invite template
  Mail->>Staff: Email + link
  Staff->>Setup: Set password
  Setup->>API: completeStaffSetup
  API-->>Admin: User on roster after refresh
```

---

## 3. Design constraints

- Reuse existing **`issueStaffInvite`** / **`completeStaffSetup`** / **`StaffSetup.tsx`** — do not add a second setup route.
- **Role gates by entrypoint** (see §7).
- **Shared helper** so `org.service` (`staff-invites` API) and `providerMaster` (`clinical-staff` / `personnel` POST) do not fork invite logic.
- Arrow functions for **new** functions (workspace rule).
- Constants for domain strings (role policies, response fields) — no scattered literals.

---

## 4. Data model

### 4.1 Migration `063_staff_invites.sql`

`staff_invites` table (includes optional roster context on the invite row):

| Column | Type | Purpose |
|--------|------|---------|
| `department` | `text` NULL | Applied to `profiles.department` on accept |
| `specialty` | `text` NULL | Applied to `profiles.specialty` on accept (clinical) |
| `invite_source` | `text` NULL | `clinical` \| `personnel` \| `org_api` (audit; optional in API responses) |

Keep `staff-invites.pgschema.ts` in sync with this migration.

### 4.2 On accept

In `completeStaffSetup` → `attachInvitedStaffMember` (or immediately after profile upsert):

- Set `profiles.department` / `profiles.specialty` from invite row when non-null.
- Existing role assignment unchanged.

---

## 5. Backend changes

### 5.1 New module helper (suggested path)

`backend/src/modules/platform/org/staffInvite.service.ts` (or extract from `org.service.ts` if small):

```text
issueStaffInviteForOrg(input: {
  callerUserId: string;
  orgId: string;
  email, firstName, lastName?, role,
  department?, specialty?, inviteSource?,
  rolePolicy: 'clinical' | 'personnel' | 'invite_api',
}): Promise<{ url: string; sent: boolean; inviteId: string }>
```

**`rolePolicy` validation**

| Policy | Allowed roles |
|--------|----------------|
| `clinical` | `CREDENTIALED_CLINICAL_ROLES` (SSOT from platform constants / shared) |
| `personnel` | `PERSONNEL_ROLES` (non-clinical roster) |
| `invite_api` | `INVITE_ROLES`; reject `hospital_admin`, `platform_admin` (current rules) |

**Authorization**

| Caller route | Auth rule |
|--------------|-----------|
| `POST /api/platform/clinical-staff` (`action: create`) | `assertHospitalAdmin(caller)` (unchanged) |
| `POST /api/platform/personnel` (`action: create`) | Same |
| `POST .../staff-invites` | `platform:roles:manage` + org scope (unchanged) |

Refactor `inviteStaffToOrganization` to call `issueStaffInviteForOrg` with `invite_api` policy.

### 5.2 `postClinicalStaff` — `action: 'create'`

**Remove:** password requirement, Better Auth `sign-up/email` block.

**Add:**

- Validate email, firstName, role via `rolePolicy: 'clinical'`.
- Call `issueStaffInviteForOrg` with department, specialty, `inviteSource: 'clinical'`.
- **409** if email already has login (unchanged semantics from invite flow).

**Response (success 200 or 201 — match existing `sendResult` pattern):**

```json
{
  "success": true,
  "email": "...",
  "role": "...",
  "staffInviteUrl": "https://.../auth/staff-invite?token=...",
  "staffInviteSent": true
}
```

Update Fastify **response schema** for clinical-staff POST (required fields for create path; promote path unchanged).

### 5.3 `postPersonnel` — `action: 'create'`

Same as clinical; `rolePolicy: 'personnel'`; no specialty; `inviteSource: 'personnel'`.

### 5.4 `org.service` — `issueStaffInvite`

Thin wrapper: map to `issueStaffInviteForOrg`; persist new columns on insert.

### 5.5 Notifications

No template change. Idempotency: `staff_invite:{inviteId}` + channel suffix per outbox plan (unchanged).

---

## 6. Frontend changes

### 6.1 Shared success UI (recommended)

Extract small component from hospital new flow pattern, e.g. `StaffInviteLinkPanel.tsx`:

- Props: `email`, `inviteUrl`, `inviteSent`, `onDone`
- Copy used in Clinical Staff dialog **and** Personnel dialog (and optionally leave hospital page as-is).

### 6.2 `AddClinicalStaffDialog.tsx`

- Remove password state / inputs / validation.
- Update description: staff sets password via emailed link (72h, single use).
- Button label: **Send invite** (create tab).
- On success: close form **or** switch to inline `StaffInviteLinkPanel` (prefer inline panel like hospital create second step).
- Handle **409**: toast → suggest **Existing user** tab.

### 6.3 `AddPersonnelDialog.tsx`

Mirror clinical changes.

### 6.4 `clinicalStaffRoster.service.ts` / personnel service

- `CreateClinicalStaffInput`: remove `password`.
- `createClinicalStaffAccount`: parse response `{ staffInviteUrl, staffInviteSent, email, role }`.
- Types exported for dialog success state.

### 6.5 Tests (frontend)

- Component test: create tab has no password field; submit calls API without password (mock).

---

## 7. Risks and mitigations

| Risk | Mitigation |
|------|------------|
| Wrong role via wrong API | `rolePolicy` in shared helper; integration tests per entrypoint |
| Duplicate users / double create | Remove password sign-up; 409 + UI copy; re-invite invalidates pending same email/org |
| Dept/specialty lost | Migration + apply on `completeStaffSetup` |
| Permission mismatch | Roster POST stays hospital_admin; document that raw `staff-invites` is optional advanced API |
| Email failed, admin unaware | Always return `staffInviteUrl`; UI warning when `!staffInviteSent` |
| User not on roster after accept | E2E test: invite → setup → `GET clinical-staff` contains row with role/dept |

---

## 8. Test plan

### 8.1 Backend unit / integration

| Test | Assertion |
|------|-----------|
| `postClinicalStaff` create with valid role | `staff_invites` row + dept/specialty; `publishNotification` called (mock SMTP) |
| `postClinicalStaff` create with `receptionist` | 422 validation |
| `postPersonnel` create with `doctor` | 422 |
| `completeStaffSetup` with invite carrying dept/specialty | profile fields set |
| Existing user email | 409 |
| `staff-invites` API still works | regression smoke |

### 8.2 Manual QA

1. Hospital admin → Clinical Staff → New account → Yopmail → email + link → setup → login → roster.
2. SMTP off → copy link path works.
3. Personnel new account for `receptionist`.
4. Promote tab regression.

### 8.3 CI

- `npm run lint`, `npx tsc -b` (frontend), `npm run build` + affected backend tests.

---

## 9. Implementation phases

### Phase A — Backend (can ship behind unchanged UI briefly)

| # | Task |
|---|------|
| A1 | Migration `065` + pgschema |
| A2 | `staffInvite.service.ts` + refactor `org.service` |
| A3 | `completeStaffSetup` profile dept/specialty |
| A4 | `postClinicalStaff` / `postPersonnel` create → invite |
| A5 | Response schemas + integration tests |

### Phase B — Frontend

| # | Task |
|---|------|
| B1 | Service types + API response mapping |
| B2 | `StaffInviteLinkPanel` (optional extract) |
| B3 | `AddClinicalStaffDialog` + `AddPersonnelDialog` |
| B4 | Component tests |

### Phase C — Docs

| # | Task |
|---|------|
| C1 | Update `outbound-notifications-implementation.md` UC-3 trigger: roster create |
| C2 | Short note in `docs/services/` or platform runbook if exists |

**Suggested PR strategy:** one vertical PR (A+B) or A then B in same branch before merge.

---

## 10. File checklist

| Area | Files (expected touch) |
|------|----------------------|
| DB | `backend/src/db/migrations/063_staff_invites.sql` |
| pgschema | `backend/src/modules/platform/pgschema/staff-invites.pgschema.ts` |
| Invite core | `org.service.ts`, new `staffInvite.service.ts`, `org.schema.ts` (if staff-invites body extends) |
| Setup complete | `org.service.ts` (`completeStaffSetup`, `attachInvitedStaffMember`) |
| Roster API | `providerMaster.service.ts`, `providerMaster.schema.ts` (if exists) |
| Tests | `providerMaster` or org `__tests__`, new integration test file |
| FE dialogs | `AddClinicalStaffDialog.tsx`, `AddPersonnelDialog.tsx` |
| FE API | `clinicalStaffRoster.service.ts`, personnel service + hooks |
| FE shared | `StaffInviteLinkPanel.tsx` (new, optional) |
| Spec | this file |

---

## 11. Rollout / compatibility

- **Breaking API:** `POST /api/platform/clinical-staff` and `POST /api/platform/personnel` with `action: create` will **reject** `password` (remove from schema) or ignore with 422 — prefer **remove from schema** and document in PR.
- No feature flag required if hospital admin-only.
- Preview/staging: ensure SMTP + migration 065 applied.

---

## 12. v1.1 backlog (optional)

- Clinical Staff list: **Pending invites** section (`accepted_at IS NULL`, not expired).
- Resend invite from roster row.
- Wire Org setup “Invite staff” only if product still wants a second entry (prefer not duplicating).

---

## 13. Success criteria (definition of done)

- [ ] Hospital admin can add new clinical staff **without entering a password**.
- [ ] Invitee completes `/auth/staff-invite` and logs in at `/auth`.
- [ ] Clinical roster shows user with correct role, department, specialty.
- [ ] Personnel new account behaves the same for non-clinical roles.
- [ ] Invite email uses existing `staff_invite` template; delivery recorded in `notification_deliveries` when outbox enabled.
- [ ] All tests in §8 pass; CI green.