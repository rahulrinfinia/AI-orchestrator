# Login Screen & Day/Night Theme Restoration Tracker

**Feature:** Feature 10 (Auth / Login Sign-In Screen Split Layout & Day/Night Theme)  
**Source Baseline:** `develop-l2` / Commits `399d127b`, `8aa92d3c`, `ff35271b` (Authored by Rahul Ranjan)  
**Target Branch:** `l3-Issues-fix-v2`  
**Location:** `/Users/rahulranjan/Desktop/Projects/AI-orchestrator/tracking/LOGIN-AND-THEME-RESTORATION-TRACKER.md`  
**Status:** Completed & Fully Verified  

---

## 1. Objective & Scope

Restore latest polished Split-Screen Auth layout and Day/Night theme:
1. **Latest Split Auth Screen (`/auth` & `/login`):**
   - Brand Panel on left: `AuthSplitBrandPanel` with `FlowMDWordmark`, anchored Mitra comet orb, and `AuthSplitAgentStack` (Doctor Copilot, Clinical Triage, Coding & RCM agents).
   - Sign-In Card on right: `StaffSignInCard` with `AuthSplitField`, secure email/password inputs, and `AuthSplitComplianceBar` (HIPAA/FHIR badges).
   - Theme integration: Adaptive background gradient, `AuthSplitDotMesh` matrix, `AuthThemeBar` floating switcher.
2. **Public Landing page (`/`):**
   - Theme classes, tokens (`landingTheme.ts`), and tile accents (`landingTileLight.ts`).
3. **Route Aliasing:**
   - `/login` seamlessly redirects to `/auth`.

**Architectural Invariant Guarantee:**
- Database Migrations: **0 (Zero)**
- Backend Endpoints: **0 (Zero)**
- State Machine Impact: **0 (Zero)**
- Drift / Contamination: **Zero merge commits from `develop-l2`**

---

## 2. File-by-File Restoration Checklist

| Step | Target File | Source Commit | Action | Status | TSC Status |
|:---:|---|:---:|:---:|:---:|:---:|
| **1** | `src/pages/landing/landingTheme.ts` | `399d127b` | Create | ✅ Completed | PASS |
| **2** | `src/pages/landing/landingTileLight.ts` | `399d127b` | Create | ✅ Completed | PASS |
| **3** | `src/pages/auth/components/AuthThemeBar.tsx` | `399d127b` | Create | ✅ Completed | PASS |
| **4** | `src/pages/auth/components/AuthCard.tsx` | `399d127b` | Update | ✅ Completed | PASS |
| **5** | `src/pages/auth/components/AuthFilmGrain.tsx` | `399d127b` | Update | ✅ Completed | PASS |
| **6** | `src/pages/auth/components/AuthHeader.tsx` | `399d127b` | Update | ✅ Completed | PASS |
| **7** | `src/components/brand/TripleLayerClinicalAI.tsx` | `399d127b` | Update | ✅ Completed | PASS |
| **8** | `src/components/brand/FlowMDWordmark.tsx` | `8aa92d3c` | Update | ✅ Completed | PASS |
| **9** | `src/components/brand/MitraCometField.tsx` | `8aa92d3c` | Update | ✅ Completed | PASS |
| **10** | `src/hooks/useMitraCometCanvas.ts` | `8aa92d3c` | Update | ✅ Completed | PASS |
| **11** | `src/pages/auth/split/*` (8 split layout components) | `ff35271b` | Create | ✅ Completed | PASS |
| **12** | `src/pages/auth/useAuthSignInPage.ts` | `8aa92d3c` | Create | ✅ Completed | PASS |
| **13** | `src/pages/auth/index.tsx` | `ff35271b` | Update | ✅ Completed | PASS |
| **14** | `src/routes/appRoutes.tsx` | `l3-fix` | Add `/login` redirect | ✅ Completed | PASS |

---

## 3. Verification Protocol

- [x] `npx tsc -b` succeeds with 0 errors
- [x] `npm run lint` succeeds with 0 errors (0 errors, 21 existing warnings)
- [x] Dev server serves `/auth` and `/login` (HTTP 200)
- [x] All 142 vitest test suites pass (1237 tests passed)
- [x] Zero Section B bans violated

---

## 4. Git Delivery Record

- **Branch:** `l3-Issues-fix-v2`
- **Commit:** `5362f287` (`feat(auth, ui): restore split-screen login layout and landing day/night theme`)
- **Remote:** `origin/l3-Issues-fix-v2`
- **Working Tree:** Clean
- **Approved By:** Rahul Ranjan (explicit approval)
