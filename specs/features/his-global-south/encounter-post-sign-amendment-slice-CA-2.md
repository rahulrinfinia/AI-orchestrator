# Slice plan: Encounter post-sign amendment — CA-2

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Feature** | `encounter-post-sign-amendment` |
| **Slice** | CA-2 — Consultation UI amend + history |
| **Depends on** | CA-1 (amend APIs) |
| **PRD** | [prd.md](../../../prd/his-global-south/encounter-post-sign-amendment/prd.md) |
| **Technical design** | [technical-design.md](../../../prd/his-global-south/encounter-post-sign-amendment/technical-design.md) §4 |

## Goal

Doctor can start an amendment from the signed consultation workspace, edit SOAP in amend mode, attest or cancel, and see note version history on the closed view.

## Scope

### In

- FE service + React Query hooks for amendment and version APIs
- `ConsultationClosedView`: Amend / Continue draft, version history panel
- `?amend=<amendmentId>` amend mode with debounced draft save, attest, cancel
- Permission gate: `clinical:access:write` (aligns with current backend routes)
- Unit test: amendment snapshot ↔ SOAP mapping

### Out

- Dx/obs amend (CA-3), orders/Rx (CA-4), RCM (CA-5), dedicated amend RBAC (CA-6)
- ELR read path migration to `currentNoteVersion` (follow-up)

## Files

| Area | Path |
|------|------|
| Constants | `src/clinical/constants/encounterAmendment.constants.ts` |
| Service | `src/services/encounterAmendment.service.ts` |
| Hooks | `src/hooks/queries/useEncounterAmendment.ts` |
| Workspace | `src/pages/consultationWorkspace/index.tsx`, components under `components/` |
| Utils | `src/pages/consultationWorkspace/utils/amendmentNoteSnapshot.ts` |

## Test plan

- [ ] Sign encounter → closed view shows **Amend note**
- [ ] Start amend → URL `?amend=` → edit assessment → attest → version history shows v2
- [ ] Cancel draft returns to closed view without new version
- [ ] `npm run lint`, `npx tsc -b`, vitest snapshot + ConsultationWorkspaceTracer

## Approval

- **Approved by:** Rahul (via chat)
- **Date:** 2026-09-25
