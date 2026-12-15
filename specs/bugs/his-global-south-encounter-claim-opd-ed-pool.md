# Bug fix plan: Encounter claim — OPD ownership vs ED pool

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Type** | Bug (domain / clinical ownership) |
| **Introduced in** | PR #120 branch `l3-Issues-fix-v2-backup` (`createEncounter` claim path) |
| **Related PR** | [apeiro-care/his-global-south#120](https://github.com/apeiro-care/his-global-south/pull/120) |
| **Foundation docs** | `docs/Encounter Claims and Billing/VISIT-ENCOUNTER-MODEL-REDESIGN-2026-06-14.md` (intake vs encounter timing); UNFUCK doc — **no Section B pricing changes** in this fix |
| **Branch base** | Current integration branch at implement time (e.g. `l3-Issues-fix-v2-backup` or `preview` after #120 merge) |

---

## Bug description

**Symptom:** After the ED “open encounter” fix, a second clinician can **take over** an `in_progress` encounter that already belongs to another **assigned physician**, especially on **OPD** visits.

**Expected:**

| Scenario | Expected behavior |
|----------|-------------------|
| OPD — Doctor A started encounter | Doctor B opening same visit → **409** `ENCOUNTER_ALREADY_IN_PROGRESS` |
| ED — check-in auto-created shell (no real attending) | First ED doctor opening chart → **claim** (set `attending_provider_id` / `provider_id`) |
| ED — legacy rows with front desk mistakenly set as provider | ED doctor opening → **claim** (same as pool) |
| ED — Doctor A already claimed | Doctor B → **409** |

**Actual (buggy):** Claim runs when `attending_provider_id === created_by && provider_id === created_by`. That pattern matches **normal doctor-started OPD encounters** (all three UUIDs = Doctor A), so Doctor B **claims** instead of getting **409**.

---

## Reproduction steps

### OPD regression (primary)

1. Register/check-in patient for **OPD** visit.
2. **Doctor A** — Start consultation (`startConsultationSession` → `createEncounter`).
3. Confirm DB: `encounters.attending_provider_id = A`, `provider_id = A`, `created_by = A`, `status = in_progress`, `encounter_type = opd`.
4. **Doctor B** — Same visit, `POST /api/clinical/encounters` with `visit_id`.
5. **Bug:** B succeeds; providers updated to B. **Expected:** **409**.

### ED happy path (must keep working)

1. Emergency check-in (front desk).
2. Event handler runs `createEncounter(..., { deferProviderAssignment: true })`.
3. Confirm: providers **null**, `encounter_type = emergency`, `in_progress`.
4. **ED doctor** opens encounter → claim → providers set to doctor.

### Legacy ED (must keep working)

1. Row: `encounter_type = emergency`, `attending_provider_id = receptionist`, `provider_id = receptionist`, `created_by = receptionist` (pre-defer data).
2. ED doctor opens → claim → providers set to doctor.

---

## Root cause analysis

1. **Wrong proxy for “front desk shell”:** `isCheckInShellOwnerMismatch` treats **any** row where provider fields equal `created_by` as claimable. Legitimate OPD creates **always** set all three to the opening clinician.

2. **Tests mask production:** The existing **409 unit test** mocks existing encounter **without** `created_by`, so shell rule is false in tests but **true** in DB (`created_by` is `NOT NULL` on `encounters`).

3. **Domain mix-up:** **Claim** is an **ED pool** concept (encounter exists before attending physician). **OPD** assigns attending at create time — no claim path for cross-doctor takeover without explicit product handoff (out of scope).

4. **Correct ED fix already exists:** `deferProviderAssignment` + null providers on emergency check-in is the right model; claim should key off **unassigned / non-physician attending on emergency only**, not `created_by === provider`.

---

## Fix strategy (proper — not a narrow patch)

### Design principles

1. **Separate lifecycles:** OPD = assigned at start; ED = pool until physician claims.
2. **Remove** `isCheckInShellOwnerMismatch` (the `created_by === provider` heuristic).
3. **Claim allowed only when** `encounter_type === emergency` **AND** encounter is in **pool state** (see below).
4. **Non-emergency:** If any provider field is set and caller ≠ that provider → **409** (no claim).
5. **No UNFUCK Section B changes** — no new billing columns, `payment_status`, or pricing writers.

### Pool state (claim eligibility) — Phase 1 (no migration)

An emergency `in_progress` encounter is **claimable** iff **either**:

| Condition | Meaning |
|-----------|---------|
| **A. Unassigned** | `attending_provider_id` IS NULL **and** `provider_id` IS NULL |
| **B. Legacy pseudo-assigned** | Provider IDs set, but assigned profile is **not** an **attending physician** (see role set below) |

**Attending physician roles (SSOT):** Add `ATTENDING_PHYSICIAN_ROLES` (or reuse/extend existing clinical constants) — at minimum:

- `doctor`, `ed_doctor`, `nurse_practitioner`, `physician_assistant`
- Document whether `ed_nurse` may claim (product default: **no** — only physicians claim attending; adjust if triage policy says otherwise)

**Non-physician assignees (legacy pool):** e.g. `receptionist`, `biller` → treat as pool on **emergency only**.

Implementation helper (pure + testable):

- `isEncounterInEdPool(encounter, visitTypeOrEncounterType)` → boolean
- `isAttendingPhysicianProfile(profileId, orgId)` → async boolean (role lookup via existing auth/profile services — **one query only on emergency claim branch**)

**OPD / follow-up / other non-emergency types:** `isEncounterInEdPool` → **always false** → existing collision → **409**.

### Phase 2 (optional follow-up — explicit state, recommended for clarity)

Not required to fix the bug; schedule as separate chore if team wants explicit queue semantics.

- Migration: `encounters.awaiting_attending_assignment boolean NOT NULL DEFAULT false`
- Set `true` only on insert when `deferProviderAssignment === true`
- Set `false` on successful claim and on any normal assigned create
- Claim rule: `emergency && (awaiting_attending_assignment || unassigned)`; backfill legacy ED pool rows once
- **Do not block Phase 1 merge on Phase 2**

---

## Files to change (`projects/his-global-south/`)

| File | Change |
|------|--------|
| `backend/src/modules/clinical/encounters/encounters.service.ts` | Replace claim eligibility; remove `isCheckInShellOwnerMismatch`; gate claim on ED pool rules; optional transactional claim |
| `backend/src/modules/clinical/clinical.constants.ts` (or `encounters.constants.ts` if exists) | `ATTENDING_PHYSICIAN_ROLES` SSOT |
| `backend/src/modules/clinical/encounters/encounters.types.ts` | Types for claim options if needed |
| `backend/src/modules/clinical/encounters/__tests__/encounters.service.test.ts` | Fix 409 mock (`created_by`); add OPD/ED/legacy/race cases |
| `backend/src/modules/auth/auth.constants.ts` | Only if re-exporting role set — prefer clinical owns attending set, imports `ROLE.*` |
| New: `backend/src/modules/clinical/encounters/encounterProviderAssignment.ts` (recommended) | Pure helpers: `isEncounterProviderUnassigned`, `isEncounterInEdPool`, role check wrapper — keeps service thin |
| New: `backend/src/modules/clinical/encounters/__tests__/encounterProviderAssignment.test.ts` | Unit tests for helpers without DB |
| `backend/src/modules/clinical/handlers.ts` | **No behavior change** — verify still passes `deferProviderAssignment` on ED check-in |
| `backend/src/modules/orchestration/consultation.orchestrator.ts` | **No change** — OPD still calls `createEncounter` without defer |

**Do not change** (unless regression found):

- `encounterStatus.ts` transition matrix
- Visit state machine in `visits.service.ts`
- ABAC `abacGuard.ts` (optional future: assert claimer on ED encounter — not required for this bug)

---

## Implementation steps (Phase 1)

### Step 1 — Constants & helpers

1. Define `ATTENDING_PHYSICIAN_ROLES` as `as const` + type in clinical constants.
2. Add `encounterProviderAssignment.ts`:
   - `isEncounterProviderUnassigned(enc)` — keep current null check
   - `canClaimEmergencyEncounter(enc, encounterType)` — emergency type + (unassigned OR needs role check flag)
   - `isNonPhysicianAttending(attendingProviderId, orgId)` — async; returns true if profile missing roles or only non-physician roles
3. **Delete** `isCheckInShellOwnerMismatch`.

### Step 2 — `createEncounter` collision branch

Order of checks when existing `in_progress` row found (unchanged defer early return):

1. `deferProviderAssignment` → return existing (unchanged).
2. Same `profileId` as attending or provider → return existing (unchanged).
3. Resolve `encounter_type` from existing row (or visit row).
4. If **not** emergency → **409** (do not claim).
5. If emergency:
   - If unassigned → `claimEncounterProviders(...)`
   - Else if assigned and attending is physician → **409**
   - Else if assigned and attending is **non-physician** → claim (legacy)
   - Else → **409**
6. Remove any path that claims on OPD.

### Step 3 — Harden `claimEncounterProviders`

1. Re-read encounter inside transaction; verify still `in_progress` and still claimable (pool).
2. `UPDATE ... WHERE id = ? AND organization_id = ? AND status = in_progress AND (providers null OR awaiting legacy rule)` — use conditional WHERE to reduce double-claim race; if 0 rows updated → **409** “already claimed”.
3. Keep `transitionEncounterVisitStatus` to `IN_PROGRESS` with `providerId` — idempotent when visit already `in_progress` (visit layer already noops `from === to`).

### Step 4 — Profile role lookup

1. Reuse existing pattern from RBAC/profile queries elsewhere in clinical module (grep `user_roles` / profile roles in encounters or auth).
2. Avoid N+1: single query for `attending_provider_id` roles when legacy branch needed.
3. Cache not required for v1.

### Step 5 — Tests (mandatory)

Update/add in `encounters.service.test.ts`:

| # | Test name (intent) | Mock highlights |
|---|-------------------|-----------------|
| 1 | OPD second doctor 409 | `encounter_type: opd`, providers A, **`created_by: A`**, caller B → **409**, no `updateMock` |
| 2 | OPD same doctor idempotent | unchanged |
| 3 | ED unassigned claim | null providers, `emergency`, `created_by: frontDesk` → claim |
| 4 | ED legacy receptionist provider | providers = receptionist, roles mock receptionist only → claim |
| 5 | ED physician assigned 409 | providers = drA, drA has doctor role, caller drB → **409** |
| 6 | Non-emergency unassigned (edge) | e.g. `opd` + null providers — define product rule: **insert new** vs claim; default **no claim**, allow create only if no row (document in test) |

Add `encounterProviderAssignment.test.ts` for pure role/type logic.

Optional integration test (if suite stable): one HTTP flow OPD two-doctor 409.

### Step 6 — Fix existing test data

- Add `created_by: drRahulId` to collision test mock so it would fail without the fix (proves regression guard).

---

## Edge cases & decisions (do not miss)

| Case | Decision |
|------|----------|
| Hospital admin checks in ED | `deferProviderAssignment` → null providers → claim by ED doctor ✅ |
| ED doctor A claimed; ED doctor B opens | **409** ✅ |
| OPD doctor A; doctor B | **409** ✅ |
| Legacy ED front desk as provider | Claim via non-physician attending rule ✅ |
| `encounter_type` emergency but visit_type mismatch | Trust **`encounters.encounter_type`** on existing row for claim gate |
| Multiple `in_progress` rows same visit (bad data) | Keep `orderBy desc created_at limit 1`; log warning if count > 1 (optional, no scope creep) |
| Claim without visit_id | N/A — claim path requires `body.visit_id` today |
| Pharmacist / lab on `createEncounter` | Non-emergency → normal 409 rules |
| Supervisory override to reassign encounter | **Out of scope** — no “take over” API; admin would need future explicit handoff |
| ABAC after claim | New owner passes attending checks; document in PR |
| Concurrent double claim | Transactional UPDATE with claimable WHERE → one wins, one 409 |

---

## What NOT to do

- Do **not** keep `created_by === provider` as claim signal.
- Do **not** allow claim on `opd` / `followup` when a physician is already assigned.
- Do **not** add `payment_status`, `billing_rules`, or doctor fee columns (UNFUCK B6/B2).
- Do **not** insert a second `in_progress` encounter when one already exists for the visit.
- Do **not** weaken the existing **409** test by omitting `created_by`.

---

## Testing strategy

| Layer | Scope |
|-------|--------|
| Unit | `encounterProviderAssignment.test.ts` — all role/type combinations |
| Unit | `encounters.service.test.ts` — six cases above + mock `updateMock` assert |
| Manual | OPD two-doctor; ED check-in → triage queue → doctor open; legacy DB row if available |
| CI | `cd backend && npm run build && npm test -- encounters.service` |

---

## Validation commands

```bash
cd projects/his-global-south/backend
npm run build
npm test -- src/modules/clinical/encounters/__tests__/encounters.service.test.ts
npm test -- src/modules/clinical/encounters/__tests__/encounterProviderAssignment.test.ts
npm run lint
```

Frontend: no change expected; smoke Start consultation + ED triage if time permits.

---

## PR / merge checklist

- [ ] Root cause and OPD 409 test with `created_by` populated
- [ ] ED unassigned + legacy receptionist tests green
- [ ] `isCheckInShellOwnerMismatch` removed
- [ ] PR #120 description updated if claim behavior called out
- [ ] Report: `reports/bugs/his-global-south-encounter-claim-opd-ed-pool.md` after implement

---

## Approval

Plans and PRDs must include this block before implement phase.

- [ ] Product — OPD no takeover; ED pool claim OK; legacy ED OK; no explicit handoff in v1
- [ ] Tech — VISIT-ENCOUNTER timing respected; no billing schema changes; Phase 2 flag optional
- [ ] **Approved by:** ___
- [ ] **Date:** YYYY-MM-DD

**Agent rule:** Do not implement until all boxes are checked and approver name is filled.
