# Slice 2 report: Statutory evidence — server-only readiness (FE)

| Field | Value |
|-------|--------|
| **Plan** | `specs/features/his-global-south/statutory-evidence-explicit-tagging-plan.md` (§ Slice 2) |
| **Depends on** | Slice 1 (local, uncommitted) |
| **Date** | 2026-12-02 |

## Summary

Claims and pre-auth UIs now use **server-derived** missing statutory lists. Client fuzzy `isStatutoryDocSatisfied` removed from the FE utility; satisfaction remains backend-only.

## Changes

### Backend
- `preAuthDetailStatutory.ts`: `missingPreauthDocuments` via `computeMissingStatutoryDocuments` on stored `documents`.
- `preAuth.service.ts`: passes `row.documents` into enrich.
- `listMappers.ts` + `rcm.schema.ts`: `missingPreauthDocuments` on pre-auth detail DTO/schema.
- `preAuthDetailStatutory.test.ts`: tagged upload missing-list assertion.

### Frontend
- `statutoryDocumentMatcher.ts`: **dedupe only** (satisfaction deleted).
- `ClaimsForm.tsx`: removed fuzzy `useEffect`; checklist from API `missingClaimDocuments`; refetch after statutory upload; §4.7 **A** visit required when statutory gate applies.
- `PreAuthForm.tsx`: `missingPreauthDocuments` state from GET detail; submit gate uses server list; `PreAuthPayerDocuments` + `missingDocumentNames`.
- `ShaPreAuthDocuments.tsx`: server missing set + tagged upload display.
- `claims.service.ts`: optional `statutoryRequirementLabel` on visit doc items.

## Validation

| Check | Result |
|-------|--------|
| `npx tsc -b` | Pass |
| FE vitest (matcher dedupe, ShaPreAuthDocuments) | Pass |
| `npm run build` (backend) | Pass |
| `preAuthDetailStatutory.test.ts` | Pass |

## Still Slice 3 / 4

- Allowlist expansion + `sourceType` hardening (Slice 3).
- Delete any remaining deprecated helpers; resolve Hemant PR thread (Slice 4).

## Next steps

Commit Slice 1+2 together or stacked PR; smoke visit claim Documents tab + pre-auth draft statutory upload.