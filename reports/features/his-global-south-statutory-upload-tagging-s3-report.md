# Slice 3 report: Clinical allowlist expansion + sourceType hardening

| Field | Value |
|-------|--------|
| **Plan** | `specs/features/his-global-south/statutory-evidence-explicit-tagging-plan.md` (§ Slice 3) |
| **Date** | 2026-12-02 |

## Summary

Extended SHA generic lab/imaging allowlist from `sha-documents-requirements.json` audit (15 labels). Hardened `sourceType` on wire evidence (default `custom_upload`; explicit `clinical_order` for visit orders / flags).

## Changes

- `statutoryClinicalAllowlist.ts`: exported `STATUTORY_CLINICAL_GENERIC_REQUIREMENT_LABELS` (seed-audited generics only; excluded compound specialty lines).
- `statutoryEvidenceSourceType.ts`: `normalizeStatutoryEvidenceSourceType` — used by wire parser and claim upload normalizer.
- `statutoryEvidenceFromWire.ts`, `claimSubmitAttachments.ts`: always set `sourceType` on DTO/evidence.
- `visitClaimEvidenceGather.ts`: statutory labels on pre-auth attachment rows in visit gather.
- `PreAuthForm.tsx`: submit wire includes `source_type: custom_upload`.
- Tests: matcher allowlist/theatre/histopath guards; sourceType defaults; claim wire sourceType.

## Validation

| Check | Result |
|-------|--------|
| `npm run build` (backend) | Pass |
| Vitest (matcher, sourceType, attachments) | 23 passed |

## Next: Slice 4

Cleanup, confirm no FE satisfaction dead code, resolve Hemant PR #133 thread.