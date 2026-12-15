# Slices — encounter-post-sign-amendment

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Feature** | `encounter-post-sign-amendment` |
| **PRD** | [../prd.md](../prd.md) |
| **Technical design** | [../technical-design.md](../technical-design.md) |
| **Status** | **Awaiting approval** — no implement until PRD (G1) + TD (G2) + slices (G3) |

---

## Overview

| Slice | Title | User capability after merge |
|-------|--------|-----------------------------|
| **CA-0** | Post-sign integrity hardening | Dx/observation/status cannot change silently after sign; PATCH uses state machine |
| **CA-1** | Tracer: version v1 on sign + amend draft/attest API | Backend: start amend → save draft → attest v2; v1 preserved; `encounter.amended` emitted |
| **CA-2** | Consultation UI: Amend + history timeline | Doctor amends SOAP from signed chart; sees version history |
| **CA-3** | Diagnosis & observation amendments | Dx/obs changes only via amend; snapshots + diffs |
| **CA-4** | Order & Rx corrections under amend | Cancel/new order and Rx linked to amendment audit |
| **CA-5** | RCM: `encounter.amended` + review flags | No duplicate consult charge; billing review when dx/code changes |
| **CA-6** | RBAC, org policy, Activity, print/PDF | Permissions, windows, compliance feed, legal print all versions |
| **CA-7** | Regression & contract tests | Sign/billing suite green; amend integration coverage |

---

## Dependency graph

```mermaid
flowchart TD
  CA0[CA-0: Integrity hardening]
  CA1[CA-1: Tracer API + v1 on sign]
  CA2[CA-2: Amend UI + history]
  CA3[CA-3: Dx + observations]
  CA4[CA-4: Orders + Rx]
  CA5[CA-5: RCM amended event]
  CA6[CA-6: RBAC Activity PDF]
  CA7[CA-7: Regression suite]

  CA0 --> CA1
  CA1 --> CA2
  CA1 --> CA3
  CA2 --> CA4
  CA3 --> CA5
  CA4 --> CA5
  CA2 --> CA6
  CA5 --> CA7
  CA6 --> CA7
```

**Critical path:** CA-0 → CA-1 → CA-2 → CA-5 → CA-7 (minimum shippable amend for SOAP)  
**Parallel after CA-1:** CA-3 can run with CA-2; CA-4 after CA-2; CA-6 overlaps CA-5.

---

## PRD user story coverage

| Story | Slices |
|-------|--------|
| US-1 Start amendment | CA-1, CA-2 |
| US-2 Versioned note | CA-1, CA-2 |
| US-3 Audit trail | CA-1, CA-3, CA-6 |
| US-4 Diagnoses | CA-3 |
| US-5 Observations | CA-3 |
| US-6 Orders/Rx | CA-4 |
| US-7 Billing integrity | CA-5 |
| US-8 Locked amend | CA-6 |
| US-9 Other author | CA-6 |
| US-10 PDF | CA-6 |
| US-11 ELR embed | CA-2 (read current version) |

---

## Implementation repo

All code: `projects/his-global-south/` — one vertical slice = one PR (backend + frontend + migration + tests when applicable).

After each slice: `specs/features/his-global-south/encounter-post-sign-amendment/slice-CA-N-*.md` (plan-slice skill) → implement-slice → pre-review → PR.

**Full PRD completion (remaining work):** [encounter-post-sign-amendment-completion-plan.md](../../../specs/features/his-global-south/encounter-post-sign-amendment-completion-plan.md) — phases A→F after open PR stack merges.

---

## Estimated sequencing (calendar order)

1. **Week 1:** CA-0 + CA-1 (DB, APIs, sign v1 backfill, integration test attest v2)  
2. **Week 2:** CA-2 (UI tracer)  
3. **Week 3:** CA-3 + CA-4 (parallel where possible)  
4. **Week 4:** CA-5 + CA-6  
5. **Week 5:** CA-7 + UAT  

Adjust after slice-1 actuals.
