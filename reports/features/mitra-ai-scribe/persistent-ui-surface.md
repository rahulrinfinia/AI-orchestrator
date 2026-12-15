# Persistent Mitra UI (no action popup) — report

## Problem

Toolbar **popup** closed on blur when the doctor clicked the EHR tab, which stopped recording and hid review/insert UI.

## Solution

| Browser | How Mitra opens | Manifest |
|---------|-----------------|----------|
| **Chrome / Edge / Brave** | **Side panel** — `side_panel.default_path` + `sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` in service worker. No `action.default_popup`. | `manifests/chromium.json` |
| **Firefox** | **Sidebar** — `sidebar_action.default_panel` + toolbar click toggles sidebar via `action.onClicked` → `sidebarAction.toggle()`. No popup. | `manifests/firefox.json` |
| **Safari / Opera / others** | **Side panel** when API exists; else **detached window** (`windows.create` popup, then normal window) reusing one window id in session storage. | `safari.json` / runtime fallback |

Same React app (`App`) from `sidepanel/panel.html` (Firefox: copied to `sidebar/panel.html`).

## Tab targeting

- Chart tab tracking ignores extension pages (`ui-surface.isMitraExtensionPageUrl`).
- When Mitra detached window has focus, Insert / read patient use **last chart tab** or clinical tabs in **normal browser windows**, not the Mitra window (`tabs.ts`).

## Microphone

- Side panel / sidebar cannot reliably show the mic prompt → **Allow microphone** opens `mic-permission/panel.html` in a **tab** with an explicit message in `StartRecordingPanel`.

## Files changed

| File | Change |
|------|--------|
| `manifests/chromium.json` | No popup; `windows` permission; v0.2.2 |
| `manifests/firefox.json` | `sidebar_action`; removed `default_popup`; `windows` |
| `manifests/safari.json` | `tabs`, `scripting`, `windows` for parity |
| `scripts/build.mjs` | Firefox `sidebar/` bundle from shared Vite sidepanel build |
| `src/browser/ui-surface.ts` | **New** — capability detection, extension URL helper |
| `src/browser/panel-behavior.ts` | Side panel config, sidebar toggle, detached window reuse |
| `src/browser/session-keys.ts` | `MITRA_UI_WINDOW_ID` |
| `src/browser/tabs.ts` | EHR tab resolution skips Mitra UI window |
| `src/background/service-worker.ts` | `configureExtensionUiSurface()` |
| `src/browser/mic-permission.ts` | `micPermissionNeedsSeparateTab()` |
| `src/features/recording/components/StartRecordingPanel.tsx` | Side panel mic copy |
| `src/browser/__tests__/ui-surface.test.ts` | **New** unit test |

## Verification

```bash
cd extension
npm run lint && npm run typecheck && npm test && npm run build && npm run validate:manifest
```

All passed (10 tests). **Not pushed.**

## Manual check

1. **Chrome:** Reload `dist/chromium` → icon opens **side panel** (not popup). Record → click mock EHR → panel stays open; recording continues.
2. **Firefox:** Load `dist/firefox` → icon toggles **sidebar**; same record + EHR test.
3. Insert / Insert all still target chart tab, not Mitra UI.
