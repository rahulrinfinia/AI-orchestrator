# Slice LT-1 — Landing theme-aware UI (light + dark)

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Feature** | `landing-theme-day-night` |
| **Slice** | LT-1 (tracer — full feature) |
| **PRD** | [../prd.md](../prd.md) |
| **Plan** | [landing-theme-day-night.md](../../../../specs/features/his-global-south/landing-theme-day-night.md) |

---

## Outcome

After merge, unauthenticated users on **`/`** and **`/landing`** see a full **light** theme when choosing day mode; **dark mode is unchanged from today** (frozen baseline); theme persists on refresh.

---

## Scope (this slice only)

- Add `src/pages/landing/landingTheme.ts`
- Update all `src/pages/landing/**` components per plan
- Update `TripleLayerClinicalAI` (full variant) + `ThemeToggle` parity
- Optional film grain / comet light tweaks
- Report: `reports/features/his-global-south/landing-theme-day-night.md`

**Excluded:** `/auth` restyle, backend, billing, RBAC, any file not in implement plan.

---

## Tasks

1. Foundation — shell + `landingTheme.ts`
2. Section pass — all landing components + wordmark `auto`
3. Shared — `TripleLayerClinicalAI` full variant; `ThemeToggle`; nav hydration
4. Validate — lint, tsc, manual checklist; PR screenshots

---

## Acceptance

All items in PRD §6 (LT-1–LT-5) and implement plan acceptance criteria.

---

## PR

- **Branch:** `fix/landing-theme-day-night` (from current integration branch)
- **Title:** `fix(landing): respect day/night theme on public marketing page`

---

## Approval (slice plan)

- [ ] Ready for `plan-slice` / `implement-slice`
- [ ] **Approved by:** ___
- [ ] **Date:** ___
