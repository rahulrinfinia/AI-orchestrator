# EHR insert — E1 through E5 (extension MVP)

**Branch:** `feat/ehr-insert-e0`  
**Design:** `projects/mitra-ai-scribe/docs/ehr-insert-solution.md` §13

## E1 — Messaging + permission on connect

- Dynamic content script `content/ehr-bridge.js` via `scripting.registerContentScripts`
- Optional origin request on **Connect EHR tab (ping)** (not on load)
- Panel ↔ tab **ping/pong** with route id
- Denied permission → insert UI stays off; **manual copy unchanged**
- Manifest still has **no** `<all_urls>` (validate:manifest)

## E2 — Fill engine + read-back + undo

- `ehr/fill-engine.ts` — native value setter, read-back verify, snapshot/restore
- Content script handles `FILL_SECTION`, `SNAPSHOT_FIELDS`, `RESTORE_SNAPSHOT`
- Mock **Type A/B** fields on `mock-ehr/soap-chart.html`
- Per-section **Filled / Failed** status in panel; failed → manual copy that section

## E3 — Type B checklist + route + re-verify

- `mock-soap-v1` adapter: hash routes (`#subjective`, …)
- Checklist shows which section matches **this tab**
- **Insert here** only when active route matches selected section
- Patient **re-verify** via `@mitra/patient-match` + scrape (block → no insert)

## E4 — Replace/append + assessment ICD lines

- Replace vs Append selector before insert
- Assessment insert appends validated **diagnosis lines** (ICD display + description from E0c)
- Invalid ICD never inserted as codes (server already stripped on GET)

## E5 — Remote registry (partial)

- `adapter-validation.ts` — bundled JSON guard; **stub** `acceptRemoteAdapterProfile` (signature prefix check)
- **Not shipped:** signed remote download, org-scoped registry API, FlowMD Tier-1 API path

## Manual test path

1. `npx serve mock-ehr -l 5180`
2. Record with patient context matching mock MRN/name/DOB
3. After pipeline → approve → **Connect EHR tab** on `soap-chart.html#subjective`
4. Insert subjective → switch hash tab → insert other sections
5. **Undo insert** after a fill

## Next production gaps

- API audit events for insert (`ehr_insert_attempt`, per-section filled/failed)
- Full CMS import script (tabular XML parser)
- React/RTE-specific adapters + Save-detection heuristic for undo window
- E5 remote profile registry + FlowMD API integration
