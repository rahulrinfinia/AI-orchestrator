# PRD: Public landing — day/night theme

| Field | Value |
|-------|--------|
| **Project** | `his-global-south` |
| **Feature key** | `landing-theme-day-night` |
| **Product** | FlowMD |
| **Version** | **1.0** |
| **Date** | 2026-10-01 |
| **Status** | **Draft — awaiting approval (G1)** |
| **Related** | [Implementation plan](../../../specs/features/his-global-south/landing-theme-day-night.md) · [Slices](./slices/README.md) · [Technical design](./technical-design.md) |
| **Depends on** | Existing `next-themes` + `ThemeProvider` (`App.tsx`); Tailwind `darkMode: ["class"]` |
| **Blocks** | None |

---

## 1. Summary

Visitors on the **public marketing landing page** (`/` when logged out, and `/landing`) can use the **sun/moon control** in the top nav, but the page **stays visually dark** because sections use fixed hex and `text-white` styles. Theme state updates in the browser; the UI does not reflect light mode.

**v1:** Add a **working light (day) theme** on landing. **Dark mode is frozen** — it must look **identical to today** (same colors, glass, comet, grain, wordmark treatment). Implementation only **adds** light styles; it must **not** redesign, retune, or “token-ify” the dark experience. One frontend PR; no API or data changes.

---

## 2. Background & problem

| Symptom | Root cause |
|---------|------------|
| Clicking theme on `/` does not brighten the page | Landing root uses `bg-[#03060f] text-white` regardless of `html.dark` |
| Only the nav icon changes (Sun ↔ Moon) | `isDark` drives icon + `setTheme`, not section classNames |
| Staff app theme toggle “works” but landing does not | Header uses design tokens (`bg-background`); landing does not |
| Perceived regression after branch switch | Landing has been hardcoded dark since component split; fix was never merged or was local-only |

**Who is affected:** Prospects and staff hitting the public root before sign-in; anyone demoing FlowMD at `localhost:8080/` or production `/`.

---

## 3. Goals & success metrics

| Goal | Metric | Target |
|------|--------|--------|
| Landing visibly switches light/dark | Manual QA on `/` and `/landing` | 100% sections readable in both modes |
| Preference persists | Refresh after toggle | Same theme after reload |
| Dark mode **unchanged** | Side-by-side screenshot: dark landing before vs after PR | **Pixel-level parity** (product sign-off); any visible dark diff = reject |
| No scope creep | PR file list vs PRD | Only landing + listed shared components |
| Staff app unaffected | Header toggle on dashboard | Pass regression smoke |

---

## 4. User personas

- **Visitor / prospect** — opens marketing site; may prefer light mode or system contrast.
- **Hospital staff (logged out)** — lands on `/` before Sign In; expects theme control to match rest of product behavior.
- **Implementer / demo host** — switches theme during sales or UAT on landing.

---

## 5. User workflows

### Workflow 1: Toggle theme on public home

**Trigger:** User opens `https://…/` or `/landing` without a session.  
**Persona:** Visitor

1. Page loads (default dark acceptable).
2. User clicks **theme** in top-right nav.
3. Page transitions to **light** (background, hero, sections, footer—not icon only).
4. User clicks again → returns to **dark** cinematic layout.
5. User refreshes → last choice remains (`localStorage.theme`).

### Workflow 2: Sign in after choosing light

**Trigger:** Visitor set light on landing, then Sign In.  
**Persona:** Staff

1. Theme preference carries via `next-themes` (same app shell).
2. Staff dashboard/header respects theme (existing behavior).

### Workflow 3: Logged-in user at `/`

**Trigger:** Authenticated user navigates to `/`.  
**Persona:** Staff

1. User sees **RootLanding** (dashboard / redirect)—**not** marketing landing.
2. Theme via **header** `ThemeToggle` (unchanged scope).

---

## 6. User stories

| ID | Story | Priority |
|----|-------|----------|
| LT-1 | As a visitor, I want the landing page to switch to a readable **light** theme when I choose day mode, so I can use the site in bright environments. | Must |
| LT-2 | As a visitor, I want **dark** mode to be **exactly** today’s marketing page (no visual changes), so brand identity and demos are untouched. | Must |
| LT-3 | As a visitor, I want my theme choice to **persist** across refresh on the landing routes. | Must |
| LT-4 | As staff, I want the header theme toggle to behave consistently with landing (no “system” edge-case flip bugs). | Should |
| LT-5 | As a visitor on `/auth`, I want login to remain usable (no regression from shared brand components). | Must |

### LT-1 acceptance criteria (representative)

- [ ] Logged out: `/` — full page background and body text change when toggling.
- [ ] `/landing` — same behavior.
- [ ] `<html>` loses/gains `class="dark"` when toggling.
- [ ] **Dark mode screenshot matches pre-change baseline** (same route, same viewport).
- [ ] Light mode only: hero/footer wordmark uses **`variant="light"`**; dark keeps **`variant="dark"`** (do not alter dark wordmark).

---

## 6.1 Dark mode freeze (non-negotiable)

| Rule | Detail |
|------|--------|
| **Do not mess with dark** | Current dark landing is the reference; dark after PR must be indistinguishable in normal review. |
| **How to implement** | Take **existing** class strings (e.g. `bg-[#03060f]`, `text-white/95`, borders, gradients) and scope them under **`dark:`** unchanged. Add **new** light-only base classes for when `html` is not `.dark`. |
| **Forbidden** | Replacing dark hex with tokens “for consistency”, changing opacity steps, comet/grain behavior, section spacing, or copy on dark. |
| **Shared components** | `TripleLayerClinicalAI` **full** variant: dark branch = **today’s** classes verbatim; light branch = new only. **Compact** (auth): untouched. |
| **Verification** | PR must include **before/after dark** screenshots at 1440px and 390px; reviewer compares to baseline branch. |

---

## 7. Scope

### In scope

- Public routes: **`/`** (unauthenticated → `Landing` via `ProtectedRoute`) and **`/landing`**
- All components under `src/pages/landing/`
- Shared **TripleLayerClinicalAI** full variant (landing section)
- Minor **ThemeToggle** parity (`resolvedTheme`)
- Optional: film grain / comet visual weight in light mode (minimal)
- Frontend tests only if low-cost (e.g. `landingTheme` class guard)

### Out of scope

- **`/auth`** full light/dark redesign (follow-up feature)
- Registration, billing, payer, RBAC, backend, migrations, seeds
- Changing default theme product policy (`defaultTheme="dark"`) unless required for a defect
- Mitra comet physics / algorithm changes beyond opacity/class tweaks

---

## 8. UX & design notes

- **Dark mode:** **Frozen.** No UX or visual changes—only structural class scoping (`dark:`) if needed so light can exist. Baseline = current `develop-l2-bug-fixes` landing.
- **Light mode (new):** Clean clinical feel—app tokens (`background`, `foreground`, `muted`, `border`); cards use solid surfaces + subtle shadow (not glass-on-navy). Must not look like a half-inverted dark page.
- **Toggle:** Keep control in `LandingNav` (top-right); no new settings page.
- **Accessibility:** Contrast WCAG AA for **light** body text; dark unchanged.
- **Wordmark:** `variant="dark"` on dark landing; `variant="light"` on light landing—**not** `auto` on hero/footer if it would shift dark pixels.

**Figma:** None — dark from current code; light from tokens + product review.

**PR screenshots:** Required—**dark before vs after (must match)**, plus **light** new design.

---

## 9. Edge cases

| Case | Expected behavior |
|------|-------------------|
| First paint before hydration | Avoid wrong icon flash (`mounted` guard on nav) |
| `theme: system` + OS dark | Landing follows resolved theme; toggle sets explicit `light`/`dark` |
| Logged-in `/` | Marketing toggle N/A; staff header toggle only |
| Mobile narrow width | Nav + hero readable in both themes |
| `TripleLayerClinicalAI` on auth (compact) | Visually unchanged on dark auth sidebar |

---

## 10. Delivery

| Artifact | Location |
|----------|----------|
| Slices | [slices/README.md](./slices/README.md) — **one tracer slice (LT-1)** |
| Tech design | [technical-design.md](./technical-design.md) |
| Implement plan | [specs/features/.../landing-theme-day-night.md](../../../specs/features/his-global-south/landing-theme-day-night.md) |
| Post-merge report | `reports/features/his-global-south/landing-theme-day-night.md` |

**Release:** Single PR to integration branch; no feature flag; frontend-only deploy.

---

## Approval

Plans and PRDs must include this block before implement phase.

- [ ] Product — acceptance criteria match intent
- [ ] Tech — no scope creep; shared-component risk (auth compact) acknowledged
- [ ] **Approved by:** ___
- [ ] **Date:** YYYY-MM-DD

**Agent rule:** Do not implement until all boxes are checked and approver name is filled.
