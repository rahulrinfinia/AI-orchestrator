# Mitra — EHR write-back integration tiers

![Integration tiers](./mitra-ehr-integration-tiers.jpg)

**Slide:** `reports/features/mitra-ai-scribe/mitra-ehr-integration-tiers.jpg`  
**Accurate arrows:** open this file in **Markdown Preview** — Mermaid below.

---

## Who lives where (fix: not one vague “cloud”)

| Zone | What it is | What it is **not** |
|------|------------|---------------------|
| **Doctor browser** | **EHR chart tab** (hospital website) + **Mitra side panel** (extension) + **service worker / page kit** (injects into chart tab only) | Mitra does not host the chart page |
| **Mitra stack** | **Mitra API**, **PostgreSQL** (sessions, drafts, audit), **MinIO** (audio), **Redis** (auth) | Not the hospital EMR database |
| **Hospital EHR** | **EHR web app** (serves chart UI) + **REST/FHIR API** (legal chart write) | Not part of Mitra product deploy |

**Scribe PHI path:** Side panel ↔ **Mitra API** (record, upload audio, GET drafts, approve, ehr-insert audit).  
**Chart UI path:** Doctor opens **EHR tab** → hospital origin.  
**DOM write (Tier 2 / generic):** Extension **scripting** → EHR tab fields (text already loaded in panel from Mitra API).  
**API write (Tier 1):** Side panel **Apply** → **Mitra API** → **Hospital EHR API** → chart DB → doctor still sees/ saves in EHR tab.

---

## Context diagram (Mermaid)

```mermaid
flowchart LR
  subgraph browser["Doctor browser"]
    direction TB
    Panel["Mitra side panel"]
    SW["Service worker + page kit"]
    Tab["EHR chart tab\n(hospital origin)"]
    Panel --> SW
    SW -->|"chrome.scripting\nTier 2 / Generic"| Tab
  end

  subgraph mitra["Mitra stack"]
    direction TB
    API["Mitra Fastify API"]
    PG[("PostgreSQL")]
    S3[("MinIO audio")]
    API --> PG
    API --> S3
  end

  subgraph hospital["Hospital EHR external"]
    direction TB
    WEB["EHR web app"]
    HAPI["REST / FHIR API"]
    HAPI --> WEB
  end

  Panel -->|"HTTPS\nsessions · drafts · audit"| API
  WEB -->|"HTML/JS\n doctor navigates"| Tab
  API -->|"Tier 1 Apply\nserver write"| HAPI
```

---

## Write-back tiers (each lane → left to right)

```mermaid
flowchart TB
  subgraph t1["Tier 1 — API write-back"]
    direction LR
    T1A["Panel: Apply"] --> T1B["Mitra API"]
    T1B --> T1C["Hospital EHR API"]
    T1C --> T1D["Chart record"]
  end

  subgraph t2["Tier 2 — DOM adapter"]
    direction LR
    T2A["Panel: Insert all"] --> T2B["Profile + page kit"]
    T2B --> T2C["EHR tab fields"]
  end

  subgraph gen["Generic DOM insert"]
    direction LR
    G1["Panel: Insert"] --> G2["Page kit"]
    G2 --> G3["EHR tab fields"]
  end

  subgraph t3["Tier 3 — Copy"]
    direction LR
    D1["Panel: Copy"] --> D2["Clipboard"]
    D2 --> D3["Doctor paste"]
    D3 --> D4["EHR tab fields"]
  end
```

| Tier | Starts | Ends | Never |
|------|--------|------|--------|
| **1** | Panel Apply | Hospital API → chart | Extension typing into DOM for note body |
| **2 / Generic** | Panel (draft from Mitra API) | EHR tab DOM | Mitra API POST to HMIS note (today) |
| **3** | Panel Copy | Doctor paste in tab | Automation |

---

## Tier table

| Tier | What | How |
|------|------|-----|
| **Tier 1 — API** | Server-side chart write | Mitra API → hospital REST/FHIR |
| **Tier 2 — DOM adapter** | Profile-driven fill | Profile → scripting → EHR DOM |
| **Generic DOM** | Today’s insert | Page kit + click / keywords |
| **Tier 3 — Copy** | Manual | Clipboard → doctor paste |

**Rule:** Copy everywhere • Profile-based DOM • API where enabled.

---

## Related

- [mitra-system-architecture.md](./mitra-system-architecture.md) — full scribe + AI pipeline  
- [mitra-ehr-writeback-architecture.md](./mitra-ehr-writeback-architecture.md) — generic DOM steps  
