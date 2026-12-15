# Kenya SHA statutory pre-auth & claims evidence (seed, strict server matcher, gates, FHIR)

## Executive summary

End-to-end **Kenya SHA / POMSF** mandatory document pipeline for **claims** and **pre-authorization**:

- Seeds `required_preauth_documents` and `required_claim_documents` on `plan_benefits` from the official benefits matrix (migration **066** + Drizzle seeds).
- Resolves required lists **server-side** from visit billing lines / pre-auth lines; UI uses `missingClaimDocuments` and `missingPreauthDocuments` from the API (no client-side statutory matcher).
- **Hard submit gates** on claim and pre-auth when statutory evidence is incomplete.
- **Explicit statutory tagging** on uploads (`uploads.statutory_requirement_label`, migration **069**) plus a **strict server-only** `isStatutoryDocSatisfied` (exact label / legacy filename prefix / narrow M1 clinical allowlist for generic lab–imaging matrix strings — **no fuzzy synonym guessing**).
- Serializes visit evidence into **FHIR R4 `Claim.supportingInfo`** with signed file URLs and bundle preview.
- Bundled: **Kenya HIE** facility/staff registry verification (migrations **067–068**).

## Key highlights

1. **SHA matrix seeding** — `required_*_documents` on `plan_benefits`; `sha-documents-requirements.json` + idempotent seed helpers.
2. **Server SSOT** — `GET /api/rcm/claims/visits/:visitId/documents`, pre-auth detail enrichment, submit gates via `computeMissingStatutoryDocuments`.
3. **Explicit upload tagging** — checklist upload sends `statutoryRequirementLabel`; persisted on `uploads.statutory_requirement_label`; auto-title uses requirement label + filename.
4. **Review remediation (`f2a99757`)** — removed **frontend** `statutoryDocumentMatcher.ts`; backend matcher no longer uses reverse substring or category-only lab/imaging satisfaction for arbitrary labels.
5. **FHIR supportingInfo** — clinical orders + tagged uploads on claim wire; dedupe and constants cleanup (`634b4f55`, `cb897682`).
6. **Pre-auth detail API** — `requiredPreauthDocuments` + `missingPreauthDocuments`; Fastify `preauthDetailResponseSchema` on GET `/:id`.

## Statutory satisfaction (current behavior)

| Path | Behavior |
|------|----------|
| Checklist upload | `statutory_requirement_label` column matches plan label (normalized key) |
| Legacy files | Parsed `Title — filename` prefix from upload title/filename |
| Clinical orders | Only for enumerated **generic** lab/imaging requirement strings in matrix; `sourceType === clinical_order` and category lab/imaging |
| **Removed** | FE duplicate matcher; synonym lists; “operatiove note → theatre notes” fuzzy matching |

## Migrations

| Migration | Purpose |
|-----------|---------|
| **066** | `plan_benefits.required_preauth_documents`, `required_claim_documents` |
| **067** | Facility HIE registry / verification fields |
| **068** | Practitioner qualification HIE fields |
| **069** | `uploads.statutory_requirement_label` |

## Commits (recent)

| Commit | Description |
|--------|-------------|
| `f2a99757` | Explicit statutory evidence tagging; strict server matcher; FE matcher removed |
| `634b4f55` | Normalize claim uploads at wire for FHIR supportingInfo |
| `cb897682` | Dedupe FHIR claim supportingInfo; centralize FHIR constants |
| `56bbf708` | Kenya facility and staff credential verify (HIE) |
| `eaada4c2` | `requiredPreauthDocuments` on pre-auth detail GET |
| `76670bda` | Statutory gates on claim and pre-auth submit |
| `0c2d75bd` | Seed SHA statutory document requirements on plan_benefits |

*(See branch history for full list.)*

## Architecture notes

- Statutory requirements driven from **`plan_benefits`** only — no hardcoded checklists in UI.
- Visit vs encounter: document resolution scoped to visit receipts / draft lines per billing model docs.
- Response schemas: visit claim documents, pre-auth detail (new fields), claim submit errors for missing statutory evidence.

## Test plan

- [ ] `npm run lint:backend` + `npx tsc -b` + `npm run build` in `backend/`
- [ ] Backend vitest: `statutoryDocumentMatcher`, `getVisitClaimDocuments`, `claimStatutorySubmitGate`, `preAuthDetailStatutory`
- [ ] Apply migrations **066–069** on dev DB; run SHA doc seed if needed
- [ ] Claim: visit with billed SHA lines → documents tab shows required/missing; tagged upload clears item; submit blocked until complete
- [ ] Pre-auth: detail reload shows `missingPreauthDocuments`; submit blocked when incomplete
- [ ] FHIR bundle preview includes supportingInfo attachments with tokens

## Related

- Hub spec (orchestrator): statutory explicit tagging plan — **Approved M1** (2026-12-02)
- Addresses PR review feedback on fuzzy statutory matching (server strict matcher + explicit tags)