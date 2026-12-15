# Feature report: Encounter post-sign amendment — CA-2

| Field | Value |
|-------|--------|
| **Plan** | [encounter-post-sign-amendment-slice-CA-2.md](../../../specs/features/his-global-south/encounter-post-sign-amendment-slice-CA-2.md) |
| **Branch** | `feat/encounter-post-sign-amendment-ca-2` |
| **Scope** | Frontend only (depends on CA-0/CA-1 backend) |
| **Stacked on** | [#80](https://github.com/apeiro-care/his-global-south/pull/80) |

## Delivered

- Amendment API client and React Query hooks
- Signed consultation: **Amend note**, **Continue amendment**, note version history
- Amend mode (`?amend=`): SOAP edit, debounced draft save, attest, cancel

## Validation

- `npx tsc -b` — pass
- `amendmentNoteSnapshot.test.ts`, `ConsultationWorkspaceTracer.test.tsx` — pass

## Not in this PR

- CA-3+ (dx/obs, orders, RCM, amend RBAC, regression suite)

## PR

https://github.com/apeiro-care/his-global-south/pull/81 (stacked on #80)
