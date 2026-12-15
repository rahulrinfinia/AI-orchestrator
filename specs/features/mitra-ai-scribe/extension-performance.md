# Extension performance — side panel snappiness & lean polling

| Field | Value |
|-------|--------|
| **Project** | `mitra-ai-scribe` |
| **Feature** | `extension-performance` |
| **Related** | `prd/mitra-ai-scribe/conceptual-architecture.md` (product context only) |
| **Scope** | Extension UX + one lightweight sessions API; **not** AI pipeline latency |
| **Status** | Draft — awaiting approval |
| **Target repo** | `projects/mitra-ai-scribe` |
| **Suggested branch** | `feat/extension-performance` (stacked PRs per slice OK) |
| **Slices** | [`extension-performance/slices/README.md`](./extension-performance/slices/README.md) — **EP-1 → EP-2 → EP-3 → EP-4** |

### User story

As a **doctor** using the Mitra side panel, I want the UI to **open quickly**, stay **smooth while recording**, and **poll the pipeline without lag** — so I can focus on the visit, not the extension.

---

## 1. Problem

Current implementation (baseline ~Sep 2026 build):

| Area | Symptom | Root cause (code) |
|------|---------|-------------------|
| Recording | Jank / fan spin | `useAudioRecorder` calls `setAudioBands` every `requestAnimationFrame` → re-renders `RecordingShell` + children |
| Side panel open | Slow first paint | Eager imports: `AuthShell` → `RecordingShell` → `DraftsPanel` / review stack in one chunk (~100 KB JS + ~37 KB CSS) |
| Fonts | Extra network + FOIT | `@import` Fontshare URL in `extension/src/styles/globals.css` |
| Orb | Heavy DOM + CSS animations | `MitraOrb`: 32 particles + 5 ring layers during recording |
| Pipeline wait | Large poll payloads | `useSessionPipelinePoll` → `getSession` every 2s returns **full** `diarizedTranscript` + **all drafts** |
| Mic permission page | Bloated bundle | Shared Vite chunk pulls full app graph (~362 KB observed for mic-permission entry) |

**Out of scope for this feature:** shortening transcribe/label/draft **worker** time (separate backend pipeline epic).

---

## 2. Goals & metrics

Measure **before EP-1** and re-check after **EP-4**.

| Metric | Target | How to validate |
|--------|--------|-----------------|
| Side panel time-to-interactive (cached token) | &lt; 300 ms on mid laptop | Chrome Performance on side panel load |
| Recording long tasks | No sustained &gt; 50 ms tasks from React | Performance profile while recording 30s |
| Poll JSON size (non-terminal status) | &lt; 2 KB typical | Network tab on `GET .../status` |
| Side panel JS (logged-in path, after EP-2) | Meaningful drop vs baseline | `ls -lh extension/dist/chromium/chunks/` |
| Pipeline poll stops when panel hidden | No interval while `document.hidden` | Manual: open panel, start processing, switch tab |

---

## 3. Architecture constraints

| ID | Constraint |
|----|------------|
| C-1 | Mitra wire format: **camelCase** JSON; no HIS snake_case mappers |
| C-2 | New Fastify routes: TypeBox in `*.schema.ts`, full `schema.response` (success + errors) |
| C-3 | API paths from `SESSIONS_ROUTES` / `EXTENSION_API_ROUTES` — no duplicated path strings |
| C-4 | **Arrow functions only** for new code (components, hooks, handlers) |
| C-5 | Domain status strings from `SESSION_STATUS` / constants — no raw `'ready'` in new code unless already in same file’s constants |

---

## 4. Slice map

| Slice | Title | Repo areas | Depends on |
|-------|--------|------------|------------|
| [EP-1](./extension-performance/slices/slice-ep-1.md) | Recording runtime (visualizer + orb) | Extension only | — |
| [EP-2](./extension-performance/slices/slice-ep-2.md) | Cold start (lazy + fonts + chunks) | Extension only | — |
| [EP-3](./extension-performance/slices/slice-ep-3.md) | Lean poll API + hook | Backend + extension | — |
| [EP-4](./extension-performance/slices/slice-ep-4.md) | Review UI + bundle hygiene | Extension only | EP-3 (poll uses full fetch at `ready`) |

**Recommended order:** EP-1 and EP-2 in parallel PRs; EP-3 before EP-4; EP-4 last.

---

## 5. Validation (whole feature)

```bash
# Extension
cd projects/mitra-ai-scribe/extension
npm run lint && npm run typecheck && npm run build

# Backend (after EP-3)
cd projects/mitra-ai-scribe/backend
npm run lint && npm run typecheck && npm run build
npm run test
```

Manual smoke: load extension → sign in → record 10s → finish → confirm pipeline UI updates → review SOAP → edit section → copy.

---

## 6. Future work (not in slices)

- TanStack Query for session/draft cache (optional after EP-3)
- Backend pipeline parallelism / faster models
- Automated perf budget in CI (bundle size gate)

---

## Approval

Plans and PRDs must include this block before implement phase.

- [ ] Product — acceptance criteria match intent (snappy panel + lean poll)
- [ ] Tech — architecture constraints (C-1–C-5) respected; no scope creep into pipeline ML
- [ ] **Approved by:** ___
- [ ] **Date:** YYYY-MM-DD

**Agent rule:** Do not implement until all boxes are checked and approver name is filled.
