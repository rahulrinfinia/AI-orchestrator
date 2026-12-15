# Mitra extension-only scribe — inputs for EHR write-back

> **Superseded for “writing into EHR”:** use [mitra-ehr-writeback-architecture.jpg](./mitra-ehr-writeback-architecture.jpg) + [mitra-ehr-writeback-architecture.md](./mitra-ehr-writeback-architecture.md).  
> This file/image was a misread of “inputs”; your ask was **write-back flow**.

**Archive — “what data sources exist” (not the write path diagram you wanted):**

![Inputs architecture](./mitra-extension-only-inputs-architecture.jpg)

**Open:** `reports/features/mitra-ai-scribe/mitra-extension-only-inputs-architecture.jpg`

---

## Inputs (short)

| Source | Kya milta hai | EHR mein jata hai? |
|--------|----------------|-------------------|
| **Mitra API** | Draft `finalText`, session patient, diagnoses | **Text** insert hota hai; rest Mitra DB mein |
| **EHR DOM (page kit)** | Patient scrape, focused field, scan labels, frame id | Fill target + patient verify |
| **Doctor** | Allow site, edit, Finish review, click field, confirm | Gate + permission |
| **Org / adapter (future)** | `ehrProfileId`, field map, origins | Kaun sa recipe / kahan likhna |
| **Not to EHR** | `aiKeyPoints`, full transcript auto | Review / storage only |

---

## Requirement (1) — test kahan karein

See [ehr-adapter-tier2-architecture.md](./ehr-adapter-tier2-architecture.md) § “Where you can test today” and `extension/docs/mock-ehr.md`.

---

## Related

- [mitra-system-architecture.jpg](./mitra-system-architecture.jpg) — full stack  
- [ehr-adapter-tier2-architecture.jpg](./ehr-adapter-tier2-architecture.jpg) — adapter profile flow (separate concern)  
