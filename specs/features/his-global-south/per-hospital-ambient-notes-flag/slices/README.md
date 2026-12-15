# Per-hospital Ambient Notes flag — slices (MVP)

**Parent spec:** [`../per-hospital-ambient-notes-flag.md`](../per-hospital-ambient-notes-flag.md)  
**Project:** `projects/his-global-south`  
**Goal:** Quick MVP — org flag, admin toggle, UI hide, **API 403** on bypass.

| Slice | Title | ~Effort | PR |
|-------|--------|---------|-----|
| [AN-1](./slice-1.md) | DB + `/me` + API guard + 403 test | 2–3h | Can ship first (secures API) |
| [AN-2](./slice-2.md) | Platform admin checkbox (create/edit) | 1–2h | After AN-1 |
| [AN-3](./slice-3.md) | Consultation UI gate + hook `enabled` | 1–2h | After AN-1 (needs `/me`) |

**Total:** ~4–6h, one branch `feat/per-hospital-ambient-notes-flag` or three small PRs stacked.

Implement with **`implement-slice`** only after parent spec **Approval** is checked.
