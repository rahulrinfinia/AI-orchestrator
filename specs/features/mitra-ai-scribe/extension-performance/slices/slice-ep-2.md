# EP-2: Cold start (lazy load + fonts + Vite chunks)

## Purpose

Reduce **initial JS/CSS** and **font blocking** for side panel and mic-permission entry points.

## User story

As a doctor, when I open the side panel (already signed in), the recording UI should appear quickly without downloading review-only code or external fonts first.

## Scope

### In scope

1. **Code-split** authenticated shell and draft review
2. **Self-hosted or system fonts** (remove Fontshare `@import`)
3. **Vite `manualChunks`** to isolate React vendor, recording, draft-review
4. Loading fallbacks (`Suspense`) using existing `ExtensionLoadingState` or minimal spinner

### Out of scope

- TanStack Query (optional later)
- Backend changes

---

## Design

### A. Lazy routes in auth shell

`extension/src/features/auth/AuthShell.tsx`:

- Replace static `import { RecordingShell }` with:
  - `const RecordingShell = lazy(() => import('...RecordingShell.js').then(m => ({ default: m.RecordingShell })))`
- Wrap authenticated branch in `<Suspense fallback={<ExtensionLoadingState />}>`.

`extension/src/features/recording/RecordingShell.tsx`:

- Lazy `DraftsPanel` only when `flow.step === 'processing' | review states` **or** lazy `DraftReviewPanel` inside `DraftsPanel` when `showReview`.

Prefer **lazy `DraftsPanel`** import in `RecordingShell` to keep recording start path smaller.

### B. Fonts

`extension/src/styles/globals.css`:

- Remove `@import url('https://api.fontshare.com/...')`.
- Option A (recommended MVP): `--font-body: system-ui, -apple-system, 'Segoe UI', sans-serif`.
- Option B: add `extension/public/fonts/satoshi-subset.woff2` + `@font-face` with `font-display: swap`.

Update `tailwind.config.ts` `fontFamily.sans` if it references Satoshi only.

### C. Vite build splits

`extension/vite.config.ts` — `build.rollupOptions.output.manualChunks`:

| Chunk | Modules |
|-------|---------|
| `vendor-react` | `react`, `react-dom` |
| `feature-recording` | `features/recording/**` (except shared) |
| `feature-drafts-review` | `features/drafts/components/review/**`, `DraftsPanel` |

Ensure mic-permission entry (`src/app/mic-permission/main.tsx`) does **not** statically import full `App` if it only needs permission UI — **audit entry**; split mic page to minimal tree if it currently pulls `App-*.js` shared chunk.

Document post-build sizes in PR description (`sidepanel/panel.js`, `chunks/*`).

---

## Files

| Action | Path |
|--------|------|
| Modify | `extension/src/features/auth/AuthShell.tsx` |
| Modify | `extension/src/features/recording/RecordingShell.tsx` |
| Modify | `extension/src/features/drafts/DraftsPanel.tsx` (optional lazy review import) |
| Modify | `extension/src/styles/globals.css` |
| Modify | `extension/tailwind.config.ts` |
| Modify | `extension/vite.config.ts` |
| Audit | `extension/src/app/mic-permission/main.tsx`, `extension/scripts/build.mjs` |

---

## Tasks (ordered)

1. Capture baseline chunk sizes (`npm run build` + `ls -lh dist/chromium/chunks`).
2. Implement lazy `RecordingShell` + Suspense in `AuthShell`.
3. Lazy `DraftsPanel` (or review subtree) from `RecordingShell`.
4. Remove Fontshare import; apply system font or bundled woff2.
5. Add `manualChunks`; rebuild; verify sidepanel HTML still resolves `./panel.js` and `../chunks/*`.
6. Reload unpacked extension; cold open side panel twice (hard refresh) — no fontshare request in Network tab.

---

## Acceptance criteria

| # | Criterion | Validation |
|---|-----------|------------|
| 1 | No request to `fontshare.com` on side panel load | Network tab |
| 2 | Authenticated load does not synchronously import draft review in entry chunk | Build analyzer or inspect lazy boundaries in source |
| 3 | Mic-permission page JS size reduced vs baseline OR documented reason if shared vendor only | `ls -lh` compare |
| 4 | Login + record smoke still works | Manual |
| 5 | `lint`, `typecheck`, `build` pass | CI commands |

---

## Validation

```bash
cd projects/mitra-ai-scribe/extension
npm run lint && npm run typecheck && npm run build
ls -lh dist/chromium/sidepanel dist/chromium/chunks
```

---

## Approval (slice)

Parent [`extension-performance.md`](../extension-performance.md) must be approved before implement.
