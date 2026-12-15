# Mitra — DOM write-back (extension → EHR tab)

![DOM write-back flow](./mitra-ehr-writeback-architecture.jpg)

**Slide:** `reports/features/mitra-ai-scribe/mitra-ehr-writeback-architecture.jpg`

---

## Single-section Insert (left → right)

```mermaid
flowchart LR
  S1["1 Panel: Finish review + Insert"] --> S2["2 Chart tab + Allow site"]
  S2 --> S3["3 Inject page kit"]
  S3 --> S4["4 Patient match"]
  S4 --> S5["5 Confirm in panel"]
  S5 --> S6["6 chrome.scripting fill"]
  S6 --> S7["7 EHR field"]
  S7 --> S8["8 Doctor Save / Sign in EHR"]

  S1 -.->|"audit section only"| API["Mitra API"]
```

Text = `finalText ?? aiText` (not bullet key points).

---

## Insert all variant (left → right)

```mermaid
flowchart LR
  I1["1 Panel: Insert all"] --> I2["2 Patient match"]
  I2 --> I3["3 scanFields on tab"]
  I3 --> I4["4 Keyword match S/O/A/P"]
  I4 --> I5["5 Batch fill via kit"]
  I5 --> I6["6 EHR fields"]
  I6 --> I7["7 Doctor Save / Sign"]
```

---

## Steps (prose)

1. **Panel** — Approved session; Insert or Insert all.  
2. **Tab** — Clinical EHR tab, optional host permission.  
3. **Kit** — Inject `ehr-page-kit.js` (`allFrames`).  
4. **Patient** — DOM scrape vs session; mismatch → stop.  
5. **Confirm** — Panel card (replace/append); per-section Insert needs prior field click.  
6. **Script** — Fill in correct `tabId` + `frameId`.  
7. **Field** — input / textarea / contenteditable + verify.  
8. **EHR** — Doctor saves/signs; Mitra does not POST note to HMIS REST.

---

## Related

- [mitra-ehr-integration-tiers.md](./mitra-ehr-integration-tiers.md) — Tier 1 / 2 / 3 vs generic DOM  
- [mitra-extension-architecture-for-llm.md](./mitra-extension-architecture-for-llm.md)  
