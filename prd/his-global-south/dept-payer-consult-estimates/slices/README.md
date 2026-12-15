# Slices — dept-payer-consult-estimates

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Feature** | `dept-payer-consult-estimates` |
| **PRD** | [../prd.md](../prd.md) |
| **Technical design** | [../technical-design.md](../technical-design.md) |
| **Status** | **Awaiting human approval** — no implement until PRD + TD + slices approved |

---

## Overview

| Slice | Title | User capability after merge |
|-------|--------|---------------------------|
| **CE-1** | Unified consult estimate API (plan + dept + visit type) | Backend returns org code, payer code, tariff, resolution source; registration API accepts `department` |
| **CE-2** | Resolver alignment + PMF fallback fix | Receipt and estimate share rules; mapped dept beats generic PMF |
| **CE-3** | New Registration dynamic preview | ENT + SHA shows ENT-Consult / SHA-ENT-CONSULT / contract price; no hardcoded PMF/1200 |
| **CE-4** | Check-in dynamic preview + co-pay | Insured breakdown matches API; remove fixed 500 co-pay |
| **CE-5** | Patient-scoped estimate + receipt parity tests | Check-in uses patient contract; integration proves preview = receipt |
| **CE-6** | Defaults, warnings, docs & regression | Unmapped dept messaging; OPD cash regression; grep gate for hardcoded tariffs |

---

## Dependency graph

```mermaid
flowchart TD
  CE1[CE-1: Estimate API + response shape]
  CE2[CE-2: Resolver / PMF fix]
  CE3[CE-3: Registration UI]
  CE4[CE-4: Check-in UI]
  CE5[CE-5: Patient estimate + E2E]
  CE6[CE-6: Defaults + docs]

  CE1 --> CE2
  CE2 --> CE3
  CE2 --> CE4
  CE1 --> CE5
  CE2 --> CE5
  CE3 --> CE6
  CE4 --> CE6
  CE5 --> CE6
```

**Critical path:** CE-1 → CE-2 → CE-3 → CE-6 (minimum shippable for registration bug)  
**Parallel after CE-2:** CE-3 and CE-4 can proceed in parallel; CE-5 after CE-1.

---

## User story coverage

| Story | Slices |
|-------|--------|
| US-1 Registration dept + insured | CE-1, CE-2, CE-3 |
| US-2 Visit type | CE-1, CE-3, CE-4 |
| US-3 Check-in parity | CE-4, CE-5 |
| US-4 All insurers | CE-1, CE-2, CE-3, CE-4 |
| US-5 Defaults | CE-2, CE-6 |
| US-6 Receipt alignment | CE-2, CE-5 |
| US-7 REG-FEE coordination | CE-3, CE-6 |
| US-8 Observability | CE-1, CE-6 |

---

## Preserve (every slice)

- OPD self-pay consult regression
- Existing lab/rad `order.created` billing untouched
- Facility Master dept map schema unchanged (consume only)
- Fastify response schemas + integration test patterns per hub rules

---

## Out of slice scope

- Lab/radiology registration estimates
- Payer Master matrix UI redesign
- New price list types or migration

---

## Status

Update [status.yaml](./status.yaml) when slices are approved and implemented.
