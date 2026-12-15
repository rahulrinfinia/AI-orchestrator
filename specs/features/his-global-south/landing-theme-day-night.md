# Landing page day/night theme — implementation plan

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Type** | Small UI fix (single PR) |
| **Branch base** | `develop-l2-bug-fixes` (or current integration branch at implement time) |
| **Scope** | Public marketing landing theme only |
| **PRD** | [prd.md](../../../prd/his-global-south/landing-theme-day-night/prd.md) |
| **Slices** | [LT-1 only](../../../prd/his-global-south/landing-theme-day-night/slices/README.md) |

---

## Problem

On `http://localhost:8080/` (logged out) and `/landing`, the nav theme control calls `next-themes` (`setTheme` / `resolvedTheme`) but the page **looks permanently dark** because layouts use hardcoded colors (`#03060f`, `text-white/*`) instead of theme-aware classes.

Global theme plumbing is already correct (`ThemeProvider` in `App.tsx`, Tailwind `darkMode: ["class"]`). Staff app header toggle works on design tokens; landing does not.

---

## Solution (summary)

Add **light (day) styles only**. **Dark landing is frozen** — move today’s class strings under `dark:` **unchanged**; do not retune colors, glass, comet, or grain in dark. Add small toggle polish (hydration, staff `ThemeToggle` parity).

**Do not** change routing, auth flows, payer/billing, RBAC, Docker, or backend.

---

## In scope

| Area | What |
|------|------|
| Landing route UI | `/` when unauthenticated (via `ProtectedRoute` → `Landing`) and `/landing` |
| Landing components | All files under `src/pages/landing/` |
| Shared block on landing | `TripleLayerClinicalAI` **full** variant (used on landing; verify auth **compact** unchanged visually) |
| Toggle UX | Landing nav icon hydration; optional `ThemeToggle` `resolvedTheme` fix |
| Tests | Light guard or single component test if cheap; manual checklist required |

---

## Out of scope (do not mix)

- `/auth` page restyle (separate follow-up)
- Staff dashboard, sidebar, encounters, registration, payer catalog
- `App.tsx` product default (`defaultTheme` / `enableSystem`) unless required for a bug — document decision in PR if changed
- Mitra comet canvas algorithm changes (opacity tweak for light mode is OK if minimal)
- Hub docs, PRD pipeline, seeds, migrations

---

## Technical approach

### Pattern (dark freeze)

1. For each element: **`cn(lightShellClasses, existingDarkClassesAsDarkVariant)`** — dark literals copied **exactly** from current code into `dark:…` (or keep single class string that only applies under `.dark` via unchanged markup when already dark-only).
2. `landingTheme.ts`: export **`landingLight*`** (new) and **`landingDark*`** (mirrors current landing; edit forbidden except copy-from-baseline).
3. Wordmark: **`variant="light"`** when not dark; **`variant="dark"`** when dark — hero/footer unchanged in dark.
4. `TripleLayerClinicalAI` full: dark path = **today’s** markup/classes; light path = new only. Compact auth: **no edits**.

### Optional polish (light only)

- `LandingFilmGrain`: lower opacity **without `dark:`** (light base only).
- `MitraCometField` on landing: reduce weight **only when not `.dark`**.
- `landing/index.tsx`: `mounted` flag before relying on `resolvedTheme` for nav icons.

### Files to modify

**New**

- `projects/his-global-south/src/pages/landing/landingTheme.ts`

**Edit — landing**

- `src/pages/landing/index.tsx`
- `src/pages/landing/components/LandingNav.tsx`
- `src/pages/landing/components/LandingHeroSection.tsx`
- `src/pages/landing/components/LandingStatsBand.tsx`
- `src/pages/landing/components/LandingFeatureGrid.tsx`
- `src/pages/landing/components/LandingMitraHighlight.tsx`
- `src/pages/landing/components/LandingRcmHighlight.tsx`
- `src/pages/landing/components/LandingComplianceSection.tsx`
- `src/pages/landing/components/LandingCtaSection.tsx`
- `src/pages/landing/components/LandingFooter.tsx`
- `src/pages/landing/components/LandingFilmGrain.tsx` (optional)

**Edit — shared (landing-driven)**

- `src/components/brand/TripleLayerClinicalAI.tsx`
- `src/components/theme/ThemeToggle.tsx` (small parity fix)

**Do not touch** unless a linter forces import path: `ProtectedRoute`, `appRoutes`, RCM, platform, backend.

---

## Implementation phases

### Phase 1 — Foundation

1. Add `landingTheme.ts` with documented class bundles.
2. Update `landing/index.tsx` shell + section wrapper classes; wire `TripleLayerClinicalAI` className through tokens.

### Phase 2 — Section pass

3. Update each landing component: replace hardcoded `#03060f` / `text-white/*` with token + `dark:` pairs.
4. Hero + footer: wordmark `auto`.

### Phase 3 — Shared component + toggle

5. `TripleLayerClinicalAI` full variant dual-theme classes.
6. `ThemeToggle`: use `resolvedTheme` for toggle direction (handle `system` consistently with landing).
7. Landing nav: mounted guard for icon state.

### Phase 4 — Validate

8. Run frontend validation (below).
9. Manual checklist (below).
10. Report: `reports/features/his-global-south/landing-theme-day-night.md` after merge-ready PR.

---

## Acceptance criteria

1. Logged **out**, visit `/` — toggle switches visible **page background and text** between light and dark (not icon only).
2. Same behavior on `/landing`.
3. `<html>` class toggles `dark`; `localStorage.theme` is `light` or `dark` after toggle.
4. Refresh preserves selected theme.
5. **Dark mode** is **pixel-identical** to pre-PR baseline (before/after dark screenshots in PR).
6. Logged **in** staff app: header `ThemeToggle` still works on dashboard/encounters.
7. `/auth` login page: no obvious layout break from `TripleLayerClinicalAI` compact variant.
8. No changes outside files listed in this plan (PR diff review).

---

## Manual test checklist

- [ ] `/` logged out — light
- [ ] `/` logged out — dark
- [ ] `/landing` — both themes
- [ ] Hard refresh on light and dark
- [ ] Narrow viewport (nav + hero readable)
- [ ] Sign in → staff header theme toggle
- [ ] `/auth` — compact triple-layer sidebar still OK

---

## Validation commands

```bash
cd projects/his-global-south
npm run lint
npx tsc -b
npm run test -- --run src/components/theme src/pages/landing 2>/dev/null || npm run test -- --run
```

(Add a focused test file only if added in Phase 3 — e.g. `landingTheme.test.ts` asserting shell classes contain `dark:`).

---

## PR guidelines

- **Title:** `fix(landing): respect day/night theme on public marketing page`
- **Single concern:** landing theme only; reject drive-by refactors.
- **Screenshots:** `/` light + dark in PR description.

---

## Rollback

Revert the single PR; no DB or API impact.

---

## Approval

Implement only after this section is filled:

| Reviewer | Decision | Date |
|----------|----------|------|
| | Approved / Changes requested | |

**Approved by:** Rahul (proceed step-by-step in session)

**Notes:** Dark frozen per PRD §6.1; implement on branch `fix/landing-theme-day-night`.

---
