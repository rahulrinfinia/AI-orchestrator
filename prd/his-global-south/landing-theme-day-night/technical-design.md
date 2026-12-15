# Technical design — landing day/night theme

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Feature** | `landing-theme-day-night` |
| **PRD** | [prd.md](./prd.md) |
| **Status** | Draft — approve with PRD (G2) |

---

## 1. Architecture

No backend. Frontend-only change inside the existing React + Vite app.

```text
ThemeProvider (App.tsx, attribute="class")
       │
       ▼
html.dark  ◄── next-themes (localStorage.theme)
       │
       ├── Staff routes → token classes (already OK)
       │
       └── Landing routes → MUST use light + dark: Tailwind (this feature)
```

**Constraint:** Do not introduce a second theme state; landing must react to `html.dark` only.

**Dark freeze:** Dark appearance = **copy of current production classes** under `dark:` (same literals). Light = **new** base classes only. No dark retuning.

---

## 2. Implementation strategy

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Styling mechanism | **Light base (new) + `dark:` = existing strings copied verbatim** | Dark stays pixel-identical; Tailwind `darkMode: ["class"]` |
| DRY for landing | `landingTheme.ts` splits **light*** vs **dark*** bundles; dark bundle mirrors today’s file | Prevents accidental dark edits |
| Wordmark | **`dark` → `variant="dark"`, light → `variant="light"`** | Auto must not alter dark hero/footer |
| TripleLayerClinicalAI | Full variant: dark branch = current code; light branch = new | Compact auth unchanged |
| Comet / grain | **No change when `html.dark`** | Light-only opacity tweaks allowed |
| Toggle logic | Prefer `resolvedTheme` | Fixes system-theme edge cases |

---

## 3. File touch list

See [implementation plan](../../../specs/features/his-global-south/landing-theme-day-night.md) — **no additions** without PRD amendment.

---

## 4. Testing

| Layer | What |
|-------|------|
| Manual | PRD workflow 1 checklist |
| Automated | `npm run lint`, `npx tsc -b`, targeted vitest if `landingTheme.test.ts` added |
| Regression | `/auth` compact triple-layer; staff `Header` toggle |

---

## 5. Risks

| Risk | Mitigation |
|------|------------|
| Auth sidebar breaks if full variant classes leak to compact | Separate class paths in `TripleLayerClinicalAI` by `variant` |
| Light mode too low contrast | Product review of screenshots before merge |
| PR scope creep | Single concern; reject unrelated diffs |

---

## Approval

- [ ] Tech — approach accepted
- [ ] **Approved by:** ___
- [ ] **Date:** ___
