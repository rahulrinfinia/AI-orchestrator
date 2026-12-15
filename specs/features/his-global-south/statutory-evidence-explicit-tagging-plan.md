# Feature plan: Statutory claim evidence — explicit requirement tagging (replace fuzzy matcher)

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Type** | Feature — backend + frontend + migration |
| **Tracks** | PR #133 review (Hemant — fuzzy `isStatutoryDocSatisfied` / statutory readiness) |
| **Related code** | `statutoryDocumentMatcher`, `visitClaimEvidenceGather`, `claimStatutorySubmitGate`, `preAuthStatutorySubmitGate`, `ClaimsForm`, `PreAuthForm`, platform uploads |
| **Doc use** | Hub / personal planning — **not** required to commit into `projects/his-global-south` |
| **Out of scope (this plan)** | SHA seed JSON → stable codes only (follow-up); HIE upstream document-type remapping |
| **Approved deploy** | **M1** — minimal clinical allowlist ships in **Slice 1** with strict matcher (see §5.1) |

---

## 1. Problem

Mandatory **claim** documents come from **`plan_benefits.required_claim_documents`**; mandatory **pre-auth** documents from **`required_preauth_documents`** (same human-readable strings from SHA matrix / seeds).

Today, satisfaction is decided by **`isStatutoryDocSatisfied`** in:

- `projects/his-global-south/backend/src/modules/rcm/shared/statutoryDocumentMatcher.ts`
- `projects/his-global-south/src/utils/statutoryDocumentMatcher.ts` (duplicate)

Both **claim** and **pre-auth** submit gates call **`computeMissingStatutoryDocuments`** (`claimStatutorySubmitGate.ts`, `preAuthStatutorySubmitGate.ts`).  
`claims.service.ts` **no longer** embeds matcher logic (calls `computeMissingStatutoryDocuments` in `getVisitClaimDocuments`). The GitHub thread anchor **~L992 / `isDocSatisfied`** is **outdated**, but **behavior is unchanged** and still risky:

| Issue | Still present? |
|-------|----------------|
| Reverse substring `(titleLower.length > 3 && reqLower.includes(titleLower))` | Yes |
| `cat === 'lab'` satisfies histopath/biopsy/cytology without title proof | Yes |
| `cat === 'imaging'` satisfies MRI/X-ray/ultrasound interchangeably | Yes |
| Raw category strings vs `CLINICAL_DOCUMENT_CATEGORY` | Yes (matcher only) |
| FE + BE duplicate matcher | Yes |
| Explicit statutory label on uploads | No |

**Product risk:** UI and submit gates can show **evidence complete** when the wrong file type is attached (e.g. routine CBC marked as histopath).

---

## 2. Goal

Replace title/category **guessing** with **explicit tagging**:

1. When staff upload via the **statutory checklist** (known requirement label), persist **which requirement** that upload satisfies.
2. **Claim + pre-auth** readiness and submit gates match by **normalized requirement label** (equality), not fuzzy rules (after Slice 1 policy — see §5.0).
3. **Single source of truth:** backend matcher; frontend displays **`missingClaimDocuments`** / server pre-auth missing list (no parallel client heuristic for **blocking** submit).
4. **Clinical auto-sourced** lab/imaging reports satisfy only **allowlisted generic** requirements (Slice 3), not specific lines like `"Histopathology report"` unless tagged or allowlisted.
5. **Multiple uploads** may satisfy the **same** requirement (match if **any** evidence item matches).

---

## 3. Non-goals

- Re-seeding SHA JSON to codes-only catalog (optional follow-up).
- Rewriting Kenya HIE document-type mapping beyond existing upload metadata.
- Removing human-readable filename prefix from checklist UX (`buildStatutoryLabeledUploadFile` may remain).

---

## 4. Target design

### 4.1 Normalization key

```ts
// backend/src/modules/rcm/shared/statutoryRequirementKey.ts (new)
export const normalizeStatutoryRequirementKey = (label: string): string =>
  label
    .replace(/\u00a0/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
```

Use for **both** plan labels and stored tags (handles SHA `Final\u00a0Invoice` vs UI spacing).

**Matching rule (primary):**

```text
satisfied(req, evidence[]) :=
  ∃ e where normalizeStatutoryRequirementKey(e.statutoryRequirementLabel) === normalizeStatutoryRequirementKey(req)
```

### 4.2 Persistence

Add nullable column on **`public.uploads`**:

| Column | Type | Purpose |
|--------|------|---------|
| `statutory_requirement_label` | `text` NULL | Plan label when uploaded from checklist (e.g. `"Theatre notes"`) |

- Set on **create upload** when client sends `statutoryRequirementLabel` / `statutory_requirement_label`.
- **Do not** overload `document_type` (stays broad storage category: `lab`, `imaging`, `clinical`, …).

**Tag source (required UX rule):** UI must send the **exact string** from API `requiredClaimDocuments` / `requiredPreauthDocuments` for that row (checklist `docName`). Staff must not type free text — avoids `"Claim form"` vs `"Claim Form"` / `"Itemized"` vs `"Itemised"` mismatches (normalization helps spacing/case, not different words).

**Server validation (Slice 1 default):** On **upload**, persist non-empty label (trim, max length e.g. 256). **Do not** reject upload when required list is not yet loaded. On **submit**, gate may reject if a wire label normalizes to a key **not** in the resolved required set for that submit (spoof / stale tag).

### 4.3 Evidence shape

Extend:

```ts
// backend/src/modules/rcm/shared/statutoryEvidence.types.ts
export type StatutoryEvidenceItem = {
  title?: string;
  fileName?: string;
  category?: string;
  statutoryRequirementLabel?: string;
  sourceType?: 'clinical_order' | 'custom_upload';
};
```

- **`VisitClaimDocumentItem`** + **`claims.schema.ts`** (`visitClaimDocumentsResponseSchema`): optional `statutoryRequirementLabel`.
- **Claim submit wire:** extend `ClaimUploadAttachmentDto` / `normalizeClaimUploadWire` with optional `statutoryRequirementLabel` so submit gate sees same-session uploads **before** DB round-trip.

### 4.4 Legacy bridge (filename prefix)

`buildStatutoryLabeledUploadFile` uses Unicode **em dash** between label and original name:

```text
{label} — {originalFileName}
```

Parser must split on **` — `** (U+2014 surrounded by spaces), **not** ASCII `-`.

- Extract `label`; satisfy **only** if `normalizeKey(label) === normalizeKey(req)`.
- Rows with DB column set: **column wins** over filename parse.

### 4.5 Clinical allowlist (Slice 3)

Module: `backend/src/modules/rcm/shared/statutoryClinicalAllowlist.ts` (or entries in `rcm.constants.ts`).

- Keys are **`normalizeStatutoryRequirementKey(planLabel)`** for **generic** requirements only.
- Example entries (normalize before compare; product may extend):

| Normalized key (examples) | Allowed evidence |
|---------------------------|------------------|
| `lab/radiology report` | `sourceType === 'clinical_order'` AND `category` ∈ `{ lab, imaging }` |
| `laboratory/imaging request & reports (conditional)` | same (pre-auth wording) |

- **Explicitly not allowed:** `category === lab` ⇒ satisfy requirements whose key contains `histopath`, `biopsy`, `cytology`, `theatre`, `claim form`, etc.
- **Invoices / discharge / claim form / theatre:** checklist tag or filename prefix only until product defines clinical mappings.

Source of truth for which labels are “generic”: sample from `backend/src/db/seeds-drizzle/data/sha-documents-requirements.json` + allowlist maintained in code (not substring invention at runtime).

### 4.6 Submit wire + pre-auth parity (Slice 1)

| Path | Must read `statutoryRequirementLabel` |
|------|--------------------------------------|
| `visitClaimEvidenceGather` | From `uploads.statutory_requirement_label` |
| `statutoryEvidenceFromWireUploads` | From claim submit `uploadedFiles[]` |
| `validateClaimStatutoryEvidenceBeforeSubmit` | Merged evidence list |
| `validatePreauthStatutoryEvidenceBeforeSubmit` | Pre-auth **wire uploads only** today (no visit gather — see §4.8) |
| FE `uploadPlatformFile` | Send label on checklist upload |
| FE claim submit payload | Include label on each tagged `uploadedFiles` entry |

---

### 4.7 Encounter-only claim UX (Slice 2)

`ClaimsForm` without `visitId` loads encounter diagnostics locally and **does not** call `getVisitClaimDocuments` → no server `missingClaimDocuments`.

**Pick one (document in implement PR):**

- **A (preferred):** Require `visitId` for statutory-gated claim submit when plan requires docs; show message if only encounter linked.
- **B:** Add API `GET .../encounters/:id/claim-documents` mirroring visit aggregator (larger scope).
- **C:** Keep client fuzzy matcher **only** for encounter-only path until B exists (document exception; still remove for visit path).

Plan default: **A** unless product insists on encounter-only claims with statutory gate.

---

### 4.8 Pre-auth vs claim evidence (asymmetry)

**Today in code:**

- **Claim** submit gate: `gatherVisitClaimEvidenceDocuments` **+** submit wire uploads.
- **Pre-auth** submit gate: **`statutoryEvidenceFromWireUploads` only** — no visit/clinical gather.

This plan adds **`statutory_requirement_label`** to uploads and wire for **both** flows. It does **not** add visit-level pre-auth document aggregation unless product opens a follow-up.

**Implication:** Pre-auth statutory readiness depends on **checklist-tagged uploads** (and filename prefix legacy) on the pre-auth form — not on clinical orders already on the visit (unless wired later).

**Slice 2:** Pre-auth detail today (`preAuthDetailStatutory.ts`) returns **`requiredPreauthDocuments` only** — no `missingPreauthDocuments`. `PreAuthForm` computes missing with **client fuzzy matcher** (~line 1186). Must add server-side missing (detail enrich or submit-preview) before removing FE matcher.

---

## 5. Implementation slices

### 5.0 Fuzzy matcher policy (reviewer alignment)

**Chosen default: Option A (strict matcher in Slice 1).**

| Phase | Matcher behavior |
|-------|------------------|
| **Slice 1** | Satisfy: (1) tag equality, (2) em-dash filename prefix, (3) **minimal clinical allowlist** if **M1/M3-1b** (§5.1); **remove** fuzzy blocks in same slice as strict matcher |
| **Slice 3** | Expand allowlist from seed audit + `sourceType` hardening (optional if M1 shipped full minimal set in S1) |
| **Slice 4** | Delete dead code / duplicate FE matcher; thread resolve |

**UX impact:** Bulk/generic attachments and untagged legacy uploads **stop** satisfying specific statutory lines until user uses checklist or clinical allowlist applies. **Call out in release notes.**

**Option B (defer strict):** Keep fuzzy for untagged until Slice 4 — only if product rejects interim strictness; PR #133 thread stays **open** until Slice 4.

---

### 5.1 Clinical generic requirements — deploy sequencing (pick one at Approval)

**Glossary (easy language):**

| Code | Meaning |
|------|---------|
| **M1** | Same release as strict matcher: also ship a **small fixed list** of “generic” SHA lines (e.g. lab/radiology report) that **visit lab/radiology orders** may satisfy — without bringing back fuzzy histopath/theatre guessing. |
| **M2** | Turn strict matcher on **first**, allowlist **later** → prod must wait or claims look “missing docs” for generics. |
| **M3** | Split work: **1a** = DB + tagging only; **1b** = strict matcher + M1 allowlist (smaller PRs). |

Strict Slice 1 **without** allowlist blocks visit **clinical_order** lab/imaging from satisfying generic lines like `"Lab/Radiology report"` until Slice 3.

| Option | What | When to use |
|--------|------|-------------|
| **M1 (recommended)** | Ship **minimal clinical allowlist** in **Slice 1** (same PR as strict matcher) — only keys in §4.5 table | Normal rollout; avoids “all generics missing” regression |
| **M2** | Slice 1 strict, allowlist only in Slice 3 | **Do not enable in prod** until Slice 3 merged (same release train or flag) |
| **M3** | Slice **1a** = DB + tag + API + wire (matcher unchanged); **1b** = strict matcher + M1 allowlist | Large PR split for review |

**Approved for implement:** **M1 only** — §4.5 allowlist is **required in Slice 1** (same PR as strict matcher removal). M2/M3 retained in glossary for history; do not implement M2/M3 without new approval.

---

### Slice 1 — DB + upload API + tagged matcher + wire (tracer)

**Branch:** `feat/statutory-upload-tagging-s1`

| Area | Files |
|------|--------|
| Migration | `backend/src/db/migrations/` — `ALTER TABLE public.uploads ADD COLUMN IF NOT EXISTS statutory_requirement_label text;` (+ drizzle meta if repo convention requires) |
| Schema | `backend/src/modules/platform/pgschema/uploads.pgschema.ts` |
| Upload service | `backend/src/modules/platform/org/org.service.ts` (`createUpload`) |
| Upload route | `backend/src/modules/platform/org/org.routes.ts` (`POST ${PLATFORM_API_BASE}/uploads`) |
| Upload handler | `backend/src/modules/platform/org/org.controller.ts` (multipart fields) |
| Org types / payload | `org.types.ts` or upload payload type — `statutoryRequirementLabel?` |
| Fastify schema | org upload request schema if present |
| Matcher | `statutoryDocumentMatcher.ts`, `statutoryRequirementKey.ts`, **`statutoryClinicalAllowlist.ts`**, legacy prefix helper |
| Gather | `visitClaimEvidenceGather.ts` |
| Wire | `statutoryEvidenceFromWire.ts`, `claimSubmitAttachments.ts` |
| Claim gate | `claimStatutorySubmitGate.ts` |
| **Pre-auth gate** | `preAuthStatutorySubmitGate.ts` |
| Types / API schema | `claims.types.ts`, `claims.schema.ts` |
| Pre-auth detail (Slice 2) | `preAuthDetailStatutory.ts`, `rcm.schema.ts` (pre-auth detail), `listMappers.ts` — add `missingPreauthDocuments` when wire/uploads evidence available |
| FE client | `src/services/platformUploads.service.ts` |
| FE claim | `ClaimsForm.tsx` (`handleDirectStatutoryUpload`, submit payload) |
| FE pre-auth | `PreAuthForm.tsx` (checklist upload) |
| Constants | Optional upload category labels — use existing broad categories for `document_type` |

**Matcher (Slice 1 — strict per §5.0 + §5.1 M1 default):**

- `computeMissingStatutoryDocuments`: for each `req`, satisfied if **any** evidence passes (1) tag equality, (2) em-dash filename prefix, (3) **clinical allowlist** per §4.5 (**M1 — required in this slice**).
- Remove fuzzy synonym blocks when strict Option A is active (same PR).
- Add `statutoryClinicalAllowlist.ts` in Slice 1 (required).

**Tests:**

- `statutoryDocumentMatcher.test.ts` — tag match; prefix with ` — `; CBC `lab` **does not** satisfy `"Histopathology report"`; short title `"note"` **does not** satisfy `"Theatre notes"`.
- `claimStatutorySubmitGate.test.ts`, `preAuthStatutorySubmitGate.test.ts` — tagged wire upload satisfies; wrong tag does not.
- `getVisitClaimDocuments.test.ts` — response includes `statutoryRequirementLabel` when set.
- Upload persistence test (unit or integration) — column written.
- Integration mocks: default `uploads` rows include `statutory_requirement_label: null`.

**Gate:** `npm run build` (backend), vitest statutory + both gates + visit claim docs tests.

**PR messaging:** Partial fix for Hemant thread — strict matching for tagged/path evidence; clinical generics covered if M1; **resolve thread in Slice 4** only.

---

Slice 1 file list must include **`statutoryClinicalAllowlist.ts`** (not deferred to Slice 3 under M1).

### Slice 2 — Server-only readiness (FE)

**Depends on:** Slice 1 merged; refetch after upload works.

| Change | Detail |
|--------|--------|
| `ClaimsForm.tsx` | Remove `useEffect` recomputing missing via `isStatutoryDocSatisfied` (~749–757). Use API `missingClaimDocuments`; **refetch** `getVisitClaimDocuments` after checklist upload (remove manual `setStatutoryMissingDocs` filter ~828). |
| Encounter-only | Implement §4.7 choice (default A). |
| `statutoryDocumentMatcher.ts` (FE) | Remove satisfaction used for gating; keep `deduplicateDocumentRequirements` only. |
| Submit block | Use server-derived missing list only on visit path. |
| Pre-auth | Extend `enrichPreAuthDetailWithStatutoryDocuments` (or draft save payload) to return **`missingPreauthDocuments`** via `computeMissingStatutoryDocuments` on current uploads; `PreAuthForm` stops using `isStatutoryDocSatisfied` (~1186). |
| `preAuthDetailStatutory.test.ts` | Assert missing list when uploads tagged |

**Tests:** FE matcher tests → dedupe only; backend owns satisfaction tests.

**Gate:** `npm run lint`, `npx tsc -b`, manual smoke Documents tab + submit disabled when API reports missing.

---

### Slice 3 — Clinical allowlist expansion (+ evidence `sourceType` hardening)

**Depends on:** Slice 2. **Skip as separate slice if M1** (allowlist already in Slice 1); use Slice 3 to **extend** §4.5 from seed audit + harden `sourceType` on every evidence path.

| Change | Detail |
|--------|--------|
| Allowlist module | Add keys discovered from SHA JSON audit; invoice/discharge only if product defines clinical/billing mapping |
| Evidence | Ensure `sourceType` on all paths into `StatutoryEvidenceItem` (including wire + gather) |
| Gates | Claim + pre-auth use same matcher |

**Tests:** Clinical lab satisfies generic lab/radiology req only; theatre/histopath unsatisfied with untagged CBC/MRI clinical row.

---

### Slice 4 — Cleanup + review closure

- Remove any remaining deprecated helpers.
- Delete FE duplicate satisfaction logic.
- Reply + **resolve** PR #133 fuzzy-matcher thread with full slice range.

---

## 6. API contract

**POST `/api/platform/uploads`** (multipart + query mirrors today)  
Handler: `org.controller` → `createUpload` in `org.service.ts`.

| Field | Required | Notes |
|-------|----------|-------|
| `file` | yes | |
| `category` | yes | → `uploads.document_type` |
| `claimDraftId` | optional | |
| `visitId` | optional | |
| `statutoryRequirementLabel` | optional | checklist — exact display string from required list |

**Claim submit body:** `uploaded_files[]` may include `statutory_requirement_label` / `statutoryRequirementLabel` per wire normalizer.

**GET visit claim documents** — document object optional:

```json
"statutoryRequirementLabel": "Theatre notes"
```

---

## 7. Product / UX notes

- **Checklist upload** → tagged → satisfies that line deterministically.
- **Generic “add attachment”** → no tag → does **not** satisfy specific SHA lines (strict mode).
- Staff may see **more** missing items until they use per-requirement upload buttons — expected.

---

## 8. Verification (pre-PR)

1. `npm run lint` + `npx tsc -b` (frontend)
2. `npm run build` (backend)
3. Vitest:
   - `backend/src/modules/rcm/shared/__tests__/statutoryDocumentMatcher.test.ts`
   - `backend/src/modules/rcm/claims/__tests__/claimStatutorySubmitGate.test.ts`
   - `backend/src/modules/rcm/preAuth/__tests__/preAuthStatutorySubmitGate.test.ts`
   - `backend/src/modules/rcm/claims/__tests__/getVisitClaimDocuments.test.ts`
   - `src/utils/__tests__/statutoryUpload.test.ts`
4. `claims.schema.ts` — response schema for new field; `additionalProperties: false` on nested objects per Rule 3.4 where applicable
5. OpenAPI get-sweep / integration mocks if upload table shape changes

---

## 9. Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Old uploads lack column | Em-dash filename parser; optional backfill script (not Slice 1) |
| Label casing / nbsp drift | `normalizeStatutoryRequirementKey` |
| Bulk upload without checklist | Expected stricter missing state; educate users |
| FE/server drift | Slice 2 |
| Encounter-only claims | §4.7 |
| Invalid tag spoofing | Server validate against required set when possible |
| Pre-auth forgotten | Slice 1 includes both gates explicitly |
| Strict S1 without allowlist (M2) | Block prod until Slice 3 or use M1 |
| Pre-auth no visit gather | §4.8 — checklist uploads only |
| Synonym labels in seed (`Itemized` / `Itemised`) | Tag must be API requirement string, not guessed |

---

## 10. Acceptance criteria (feature complete = Slice 4)

- [ ] Checklist upload persists `statutory_requirement_label` (claim + pre-auth).
- [ ] Submit wire carries label; gates + `getVisitClaimDocuments` agree on missing lists.
- [ ] No reverse-substring or category-bucket satisfaction in production matcher.
- [ ] FE does not block submit using duplicate fuzzy matcher (claim visit path + pre-auth).
- [ ] Pre-auth detail (or equivalent) exposes **`missingPreauthDocuments`** from server matcher.
- [ ] Tests: false positives (CBC ≠ histopath; `"note"` ≠ theatre).
- [ ] Clinical allowlist only for defined generic labels.
- [ ] PR #133 statutory-fuzzy thread **resolved** after Slice 4 (not Slice 1 alone).

---

## 11. Audit log (plan revisions)

| Date | Change |
|------|--------|
| 2026-12-02 | Initial plan |
| 2026-12-02 | Senior audit: pre-auth + submit wire, em dash, encounter path, strict Slice 1 default, concrete routes, PR resolve timing, UX note |
| 2026-12-02 | Second audit: §4.8 pre-auth asymmetry, §5.1 M1/M2/M3 sequencing, tag-from-API, upload vs submit validation, M1 merges allowlist into Slice 1 |
| 2026-12-02 | Third audit: §5.1 glossary; pre-auth missing list gap (`preAuthDetailStatutory` / `PreAuthForm` ~1186) |
| 2026-12-02 | Approval locked **M1**; Slice 1 requires `statutoryClinicalAllowlist.ts`; implement unblocked |

---

## 12. Third audit summary (senior engineer)

| Item | Status |
|------|--------|
| Problem, tagging design, strict matcher | **Ready** |
| M1 default + glossary | **Clear** — use **M1** unless you accept M2 prod freeze |
| Claim visit path | **Ready** (`getVisitClaimDocuments`) |
| Pre-auth UX | **Was gap** — now requires `missingPreauthDocuments` in Slice 2 (patched above) |
| Hemant fuzzy thread | Resolve Slice 4; honest partial PR text on Slice 1 |
| Invoice/discharge auto evidence | Still manual tag / future Slice 3 product rules — OK |

**Verdict:** **Approved — M1.** Implement Slice 1 → 2 → 3 → 4 per this doc.

---

## Approval

| Field | Value |
|-------|--------|
| **Status** | **Approved** |
| **Approver** | User (chat) |
| **Date** | 2026-12-02 |
| **Clinical deploy option** | **M1** — minimal clinical allowlist in Slice 1 with strict matcher |

**Implement:** `implement-slice` / manual work may start at **Slice 1** (`feat/statutory-upload-tagging-s1`). Hub doc only — no requirement to commit this file into `projects/his-global-south`.