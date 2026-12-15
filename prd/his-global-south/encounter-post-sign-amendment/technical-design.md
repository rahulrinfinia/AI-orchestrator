# Technical design: Post-sign encounter amendment

| Field | Value |
|-------|--------|
| **Feature** | `encounter-post-sign-amendment` |
| **PRD** | [prd.md](./prd.md) |
| **Analysis** | [specs/features/his-global-south/encounter-post-sign-amendment-analysis.md](../../../specs/features/his-global-south/encounter-post-sign-amendment-analysis.md) |
| **Project** | `his-global-south` |
| **Status** | Draft — **Gate G2 pending** (after PRD G1) |

---

## 1. Architecture decisions

### AD-1: Additive APIs only — legacy sign path frozen

**Decision:** Do not change `signEncounterNote` success semantics. Keep `ENCOUNTER_LOCKED` on `upsertNote` / SOAP `updateEncounter` when `clinical_notes.is_signed === true`.

All post-sign clinical writes go through **`encounterAmendment.service.ts`** (new) under `backend/src/modules/clinical/encounters/`.

**Rationale:** Preserves integration test contract and prevents silent overwrite.

---

### AD-2: Version table is source of truth for display; keep `clinical_notes` for compat

**Decision:**

- On **first sign**, backfill or insert **`clinical_note_versions` v1** (snapshot of note at attest).
- **`encounters.current_note_version_id`** points to latest attested version.
- **`clinical_notes`** row remains; after v1 sign, `is_signed` stays true; **display layer** reads from `current_note_version_id` (fallback to `clinical_notes` for unmigrated rows).

**Rationale:** Avoid breaking APIs that still return `clinical_notes` shape; migrate read path incrementally in CA-2.

---

### AD-3: Amendment session state machine

```text
(none) → draft → attested | cancelled
```

- One **active draft** per encounter (409 if second `POST .../amendments` without cancel).
- **Attest** creates immutable version n+1, writes diffs, sets `current_note_version_id`, emits **`encounter.amended`**.

**Do not** transition encounter `signed` → `in_progress`.

---

### AD-4: Events — never re-emit `encounter.signed` on amend

| Event | When |
|-------|------|
| `encounter.signed` | Unchanged — first sign only |
| `encounter.amended` | After each attested amendment |

RCM listener for `encounter.amended`: flag claim/receipt review if dx/service codes in diff affect billing; **no** `addReceiptItem` for consultation category.

Orchestration: **no** full `signEncounterNote` sweep on amend; order/Rx corrections use existing modules with `amendment_id` in audit only.

---

### AD-5: Mirror radiology amendment pattern

**Decision:** Immutable versions + `supersedes_version_id` (note) and optional `amends_observation_id` (observations). Original rows never UPDATE for attested content (draft may UPDATE draft snapshot table only).

Reference: `radiology_reports.amends_report_id` + transaction rules in radiology PRD.

---

### AD-6: Integrity hardening (CA-0) before amend UX

**Decision:** Before or in parallel with CA-1:

- `patchEncounter`: route `status` changes through `transitionEncounterStatus`.
- Block `createEncounterDiagnosis` / `deleteEncounterDiagnosis` / observation bulk upsert when note signed **unless** `amendmentId` header or body ties to active draft.

**Rationale:** Closes current gaps so amend is the only post-sign clinical write path.

---

### AD-7: RBAC

New permission codes in `auth.constants.ts`:

- `clinical:encounter:amend`
- `clinical:encounter:amend:locked`
- `clinical:encounter:amend:other_author` (optional org policy)

Sign remains `clinical:encounters:sign`.

---

## 2. Data model

### New tables

**`clinical_note_versions`**

| Column | Notes |
|--------|--------|
| id | PK |
| encounter_id, organization_id | FK / scope |
| version_number | 1, 2, 3… unique per encounter |
| supersedes_version_id | nullable FK self |
| subjective, objective, assessment, plan, manual_narrative, ambient_transcript | snapshot |
| selected_plan_items | jsonb |
| confidence fields | optional snapshot |
| attested_by, attested_at | profile + timestamptz |
| amendment_reason_code, amendment_reason_text | required for v2+ |
| created_at | |

**`encounter_amendments`**

| Column | Notes |
|--------|--------|
| id | PK |
| encounter_id, organization_id | |
| status | draft \| attested \| cancelled |
| from_version_id, to_version_id | set on attest |
| started_by, started_at, completed_by, completed_at | |
| reason_code, reason_text | copied to version on attest |

**`encounter_amendment_changes`**

| Column | Notes |
|--------|--------|
| amendment_id | FK |
| field_path | e.g. `assessment` |
| old_value, new_value | jsonb or text |

**`encounters`** (columns)

- `current_note_version_id` uuid nullable
- `amendment_count` int default 0
- `last_amended_at` timestamptz nullable

### Migration

- Backfill v1 for encounters where `clinical_notes.is_signed = true`.
- Index: `(encounter_id, version_number)` unique.

---

## 3. API (new routes)

Base: `/api/clinical/encounters/:encounterId`

| Method | Path | Auth |
|--------|------|------|
| POST | `/amendments` | amend |
| GET | `/amendments` | read |
| PUT | `/amendments/:amendmentId` | amend (draft save) |
| POST | `/amendments/:amendmentId/attest` | amend |
| POST | `/amendments/:amendmentId/cancel` | amend |
| GET | `/notes/versions` | read |
| GET | `/notes/versions/:versionId` | read |
| POST | `/amendments/:amendmentId/order-corrections` | amend (CA-4) |

Fastify: full `schema.response` + error schemas; human-readable AJV messages.

---

## 4. Frontend modules

| Area | Change |
|------|--------|
| `consultationWorkspace` | Amend entry from `ConsultationClosedView`; amend mode route or query `?amend=<id>` |
| New hooks | `useEncounterAmendments`, `useNoteVersions` |
| Services | `encounterAmendment.service.ts` |
| Activity | Emit readable line on attest (CA-6) |

Read path: encounter detail includes `currentNoteVersion`, `amendmentCount`.

---

## 5. Non-regression checklist (every slice PR)

- [ ] `consultationWorkflow.test.ts` — ENCOUNTER_LOCKED unchanged
- [ ] `eventBusDomainEvents.test.ts` — single consult fee on sign
- [ ] `patternSuggestionAcceptances.test.ts` — sign idempotency
- [ ] Manual: sign → read-only without amend permission

---

## 6. Open items (resolve in G2)

1. Draft concurrency: DB unique partial index on `(encounter_id) WHERE status = 'draft'`.
2. Org policy storage: `organizations.settings` json vs dedicated table (prefer existing org settings pattern if present).

---

## Approval

- [ ] Tech — AD-1…AD-7 accepted
- [ ] Clinical — version/amend model accepted
- [ ] **Approved by:** ___
- [ ] **Date:** ___

**Agent rule:** No implement until PRD G1 + this G2 + slices G3 approved.
