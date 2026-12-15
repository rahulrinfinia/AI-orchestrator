# Slices — landing-theme-day-night

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Feature** | `landing-theme-day-night` |
| **PRD** | [../prd.md](../prd.md) |
| **Technical design** | [../technical-design.md](../technical-design.md) |
| **Implement plan** | [specs/features/.../landing-theme-day-night.md](../../../../specs/features/his-global-south/landing-theme-day-night.md) |
| **Status** | **Awaiting human approval** — no implement until PRD + TD + slices approved |

---

## Overview

Single tracer slice — entire feature ships in **one PR** (no stacked PRs).

| Slice | Title | User capability after merge |
|-------|--------|---------------------------|
| **LT-1** | Landing theme-aware UI (light + dark) | Public `/` and `/landing` visibly switch day/night; dark preserves current brand; staff/auth smoke OK |

---

## Dependency graph

```text
LT-1 (only slice) → done
```

---

## Slice files

| Slice | Spec |
|-------|------|
| LT-1 | [slice-1.md](./slice-1.md) |

---

## Approval

- [ ] Slices approved as single-PR scope
- [ ] **Approved by:** ___
- [ ] **Date:** ___
