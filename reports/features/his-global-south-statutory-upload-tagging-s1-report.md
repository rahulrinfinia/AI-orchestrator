# Slice 1 report: Statutory evidence explicit tagging (M1)

| Field | Value |
|-------|--------|
| **Plan** | `specs/features/his-global-south/statutory-evidence-explicit-tagging-plan.md` |
| **Branch (plan)** | `feat/statutory-upload-tagging-s1` |
| **Working branch** | `feat/sha-claim-preauth-documents-seed` (local uncommitted changes) |
| **PR** | Not opened (no commit/push this session) |
| **Date** | 2026-12-02 |

## Summary

Slice 1 implements **M1**: DB column + upload API for `statutory_requirement_label`, strict backend matcher (tag equality, em-dash filename prefix, minimal clinical allowlist), wire/gather propagation, and FE checklist uploads for claims + pre-auth submit payloads.

## Files touched (app repo)

- Migration: `backend/src/db/migrations/069_uploads_statutory_requirement_label.sql`
- Platform: `uploads.pgschema.ts`, `org.controller.ts`, `org.service.ts`
- RCM: `statutoryDocumentMatcher.ts`, `statutoryRequirementKey.ts`, `statutoryClinicalAllowlist.ts`, `statutoryEvidence.types.ts`, `statutoryEvidenceFromWire.ts`, `claimSubmitAttachments.ts`, `visitClaimEvidenceGather.ts`, `claims.types.ts`, `claims.schema.ts`
- FE: `platformUploads.service.ts`, `ClaimsForm.tsx`, `PreAuthForm.tsx`, `healthcare.ts`
- Tests: matcher, gates, visit docs, claim attachments, `shaDocumentsFunctional.test.ts`

**Excluded (untracked):** `backend/scripts/smoke-visit-statutory-plan-scope.mts`, `verify-statutory-plan-scope.mts`

## Validation

| Check | Result |
|-------|--------|
| `npm run build` (backend) | Pass |
| `npm run lint:backend` | Pass |
| Vitest: matcher, claim/pre-auth gates, visit docs, attachments | Pass (28) |
| Vitest: `shaDocumentsFunctional.test.ts` | Pass (3) after strict-matcher mock updates |
| `npx tsc -b` (frontend) | Fail — pre-existing `PreAuthForm` → `RcmPreAuthDocumentsSlot` props (`requiredDocumentNames`) not in slot types |

## Deploy note

Apply migration **069** on dev/CI DB before relying on `statutory_requirement_label` in production paths.

## Convention

- New backend helpers use arrow functions where added in this slice.
- Response schemas extended for optional `statutoryRequirementLabel` on visit claim documents.

## Not in Slice 1 (per plan)

- Slice 2: server-only missing lists; remove FE fuzzy `useEffect` in `ClaimsForm`; pre-auth `missingPreauthDocuments`
- Slice 4: resolve Hemant fuzzy PR thread; delete `src/utils/statutoryDocumentMatcher.ts`

## Next steps

1. Commit on `feat/statutory-upload-tagging-s1` or stack on current PR branch.
2. Push and open/update PR; note partial statutory fix (thread resolve in Slice 4).
3. Run full backend test suite in CI.
4. Proceed Slice 2 when ready.