# Extension performance — slices

**Parent spec:** [`../extension-performance.md`](../extension-performance.md)  
**Project:** `projects/mitra-ai-scribe`  
**Goal:** Snappy side panel, smooth recording, small pipeline polls.

| Slice | Title | ~Effort | PR |
|-------|--------|---------|-----|
| [EP-1](./slice-ep-1.md) | Recording runtime (visualizer + orb) | 3–4h | Extension-only; ship first for recording feel |
| [EP-2](./slice-ep-2.md) | Cold start (lazy + fonts + Vite chunks) | 3–4h | Extension-only; can parallel EP-1 |
| [EP-3](./slice-ep-3.md) | `GET /v1/sessions/:id/status` + poll hook | 3–5h | Backend + extension |
| [EP-4](./slice-ep-4.md) | Review memo + transcript UX + lucide/chunk hygiene | 2–3h | After EP-3 |

**Total:** ~12–16h, one branch `feat/extension-performance` or four stacked PRs.

Implement with **`implement-slice`** only after parent spec **Approval** is checked.

**Status tracking:** [`status.yaml`](./status.yaml)
