# Mitra — Tier 2 EHR adapter (inputs & flow)

**Product:** Extension-only scribe (side panel + Mitra API).  
**Tier 2:** DOM write via **versioned adapter profile** per EHR / hospital / UI version.  
**Visual (open in Preview):**

![EHR adapter Tier 2 architecture](./ehr-adapter-tier2-architecture.jpg)

| File | Use |
|------|-----|
| `ehr-adapter-tier2-architecture.jpg` | Slide / share |
| `ehr-adapter-tier2-architecture.md` | This doc + ASCII flow |

---

## Where you can test **today** (no adapter JSON in repo yet)

These exercise the **same page kit + insert** path an adapter will later **configure**. Generic keyword rules today; adapter = explicit profile tomorrow.

| Place | Command / URL | What it proves |
|--------|----------------|----------------|
| **Mock SOAP (happy path)** | Repo root: `npx serve mock-ehr -l 5180` → [soap-chart-single.html](http://localhost:5180/soap-chart-single.html) | Labelled S/O/A/P fields, **same-origin iframe** (Plan), patient MRN/Name/DOB, Insert + **Insert all** |
| **Mock SOAP (weak labels)** | [soap-chart-odd-labels.html](http://localhost:5180/soap-chart-odd-labels.html) | Generic labels → **Not matched** (why you need a field map in adapter) |
| **Patient read** | [patient-context.html](http://localhost:5180/patient-context.html) | Method B patient banner for recording |
| **Multi-tab demo** | `soap-chart.html` | Multi-route EHR; insert all = **one tab at a time** |
| **FlowMD encounter (dogfood)** | `his-global-south` UI ~`:8080` consultation | Real complex UI; per-section insert often OK, insert-all weak — **source material for first real adapter profile** |

**Extension:** `cd projects/mitra-ai-scribe/extension && npm run build` → load `dist/chromium`. Allow `http://localhost:5180/*` when prompted.  
**Details:** `projects/mitra-ai-scribe/extension/docs/mock-ehr.md`

---

## Main **inputs** the adapter uses (kya “input lete hain”)

| Input | Source | Adapter uses it for |
|--------|--------|----------------------|
| **Which recipe?** | URL + optional org `ehrProfileId` (Mitra API) | Load `flowmd-encounter-v1.json` vs `acme-v1.json` |
| **Profile file** | Shipped with extension or fetched from Mitra | `matchUrls`, `origins`, `fieldMap`, `patientScrape`, `limits` |
| **Site permission** | User “Allow” in Chrome | `optional_host_permissions` per **origin** (top + inner chart if cross-origin) |
| **Draft text** | Mitra API → panel | `finalText` / `aiText` per section (what gets typed) |
| **Session patient** | Mitra session at record start | Compare to **page** patient (block mismatch) |
| **Page patient** | Page kit `readPatient` (+ future: profile selectors / frame) | Confirm card in panel |
| **Target field** | Doctor **click** (Method A) and/or profile **field map** + scan | Where to `fill` |
| **Frame id** | Chrome `allFrames` injection | Iframe vs main document |
| **Doctor confirm** | Side panel card | Replace/append, patient OK |

**Not adapter inputs for EHR storage:** `aiKeyPoints` bullets (review-only in Mitra DB unless product merges them later).

---

## How it **works** (step flow)

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ INPUTS                                                                    │
│  • Org: ehrProfileId          • Adapter JSON (urls, map, scrape, limits)   │
│  • Tab URL / route            • Session: drafts + patientContext           │
│  • User: Allow origin, click field, Insert / Insert all                    │
└────────────────────────────────┬─────────────────────────────────────────┘
                                 ▼
                    ┌────────────────────────────┐
                    │ Side panel + Adapter engine │
                    │ 1. Match profile by URL     │
                    │ 2. Request origins if needed│
                    │ 3. Inject page kit (frames) │
                    │ 4. Patient match            │
                    │ 5. Resolve field (map/focus)│
                    │ 6. Audit → Mitra API        │
                    └─────────────┬──────────────┘
                                  │ chrome.scripting
                                  ▼
                    ┌────────────────────────────┐
                    │ EHR chart tab (DOM only)    │
                    │ textarea / contenteditable  │
                    │ (+ same-origin iframes)     │
                    └─────────────┬──────────────┘
                                  ▼
                    Doctor Save / Sign in EHR (Mitra does not submit)
```

**Mitra API path (parallel):** record → pipeline → drafts in Postgres; insert logs **audit** only, not HMIS REST.

---

## Adapter profile — minimal shape (example, not implemented yet)

Illustrates **what you will ship** per EHR; engine reads this later.

```json
{
  "id": "mock-soap-v1",
  "matchUrls": ["http://localhost:5180/soap-chart-single.html"],
  "origins": ["http://localhost:5180/*"],
  "patientScrape": { "frame": 0, "strategy": "label_scan_mrn_name_dob" },
  "fieldMap": {
    "subjective": { "prefer": ["#field-subjective", "label:History of present illness"] },
    "plan": { "frameHint": "iframe", "prefer": ["label:Treatment plan"] }
  },
  "limits": {
    "assessment_diagnoses": "text_only_focused_field",
    "insertAll": "enabled"
  }
}
```

`soap-chart-single.html` already matches this **conceptually** (see mock-ehr field table); Tier 2 work = **formal profile + engine**, not new mock pages required for first learning.

---

## Today vs Tier 2

| | **Today (feat/ehr-insert-v2)** | **Tier 2 adapter** |
|--|-------------------------------|---------------------|
| URL rules | Implicit (any allowed origin) | Explicit `matchUrls` + profile id |
| Fields | Click focus + keyword Insert all | Profile `fieldMap` first, keywords fallback |
| Patient | Main frame label scan | Profile `patientScrape` + frames |
| ICD / grids | Text paste only | Profile `limits` documented per site |

---

## Related

- [mitra-system-architecture.md](./mitra-system-architecture.md) — full scribe stack  
- [mitra-extension-architecture-for-llm.md](./mitra-extension-architecture-for-llm.md) — insert Method A / matrix  
- [persistent-ui-surface.md](./persistent-ui-surface.md) — side panel behaviour  
