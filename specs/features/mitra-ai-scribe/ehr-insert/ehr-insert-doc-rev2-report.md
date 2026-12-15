# EHR insert doc rev 2 — change report (documentation only)

**Date:** 2026-09-29  
**Updated:** `projects/mitra-ai-scribe/docs/ehr-insert-solution.md`, `specs/features/mitra-ai-scribe/ehr-insert/ehr-insert-e0.md`

## Kya hataaya (dono docs se)

- Hand-written **bundled adapter JSON/YAML** examples aur `matchUrls`-based profile lookup
- **§7 Adapter profiles** (bundled POC + remote signed registry as old mechanism)
- References: `mock-patient-v1.json`, adapter profile as primary integration model
- Phase table entries for bundled Type A POC profile, remote registry E5, old E1 ping-only / E2 fill-with-bundled-profile wording
- Idea ke mock EHR ko **alag profile** se test karna

## Kya add / replace kiya

- **Runtime priority:** D (FHIR) → C (taught profile) → A (cursor) + B (patient); manual copy hamesha
- **Method A** — insert at cursor, focus + re-verify prompt
- **Method B** — auto-detect patient labels (E0a)
- **Method C** — teach mode, org API, no PHI in stored profile
- **Method D** — FHIR/SMART (E5)
- **Permissions** — button click, exact origin; `optional_host_permissions` patterns; install par kuch nahi
- **Phases E0–E5** realigned to solution doc §13
- Mock EHR = **same methods as real hospital**, no special mock adapter

## Unchanged (explicitly kept)

- Patient matching rules + decision table (`shared/patient-match`)
- PHI / audit rules
- ICD-10-CM rules (E0c)
- Approval + re-approve on diagnosis edit
- No auto EHR Save/Sign; no auto-navigation
- Fill engine + read-back + undo memory principles

---

## Code to delete (future implementation PR — **not deleted in this task**)

Purana **hand-written bundled adapter** approach; replace with Method B / A / C / D.

### Delete (files)

| Path |
|------|
| `extension/src/ehr/adapters/mock-patient-v1.json` |
| `extension/src/ehr/adapters/mock-soap-v1.json` |
| `extension/src/ehr/adapters/mock-soap-single-v1.json` |
| `extension/src/ehr/adapter-registry.ts` |
| `extension/src/ehr/insert-adapters.ts` |
| `extension/src/ehr/adapter-validation.ts` (or repurpose only for taught-profile schema validation) |
| `extension/src/ehr/scrape-patient-context.ts` (if fully replaced by Method B detect) |

### Refactor heavily / likely merge-delete

| Path | Why |
|------|-----|
| `extension/src/ehr/read-patient-context.ts` | Remove adapter coupling; Method B + permission only |
| `extension/src/ehr/ehr-insert.service.ts` | Replace connect/ping/profile checklist with runtime priority A/C/D |
| `extension/src/ehr/ehr.constants.ts` | Drop mock adapter ids if unused |
| `extension/src/content/ehr-bridge.ts` | Rework for Method A focus insert + Method C fills (not profile-id ping only) |
| `extension/src/browser/content-scripts.ts` | Register scripts per granted origin without bundled profile id |
| `extension/src/features/drafts/components/review/EhrInsertPanel.tsx` | UX per §11 (Insert section at cursor + taught checklist) |

### Keep (reuse)

| Path |
|------|
| `extension/src/ehr/fill-engine.ts` |
| `extension/src/ehr/ehr-messaging.constants.ts` (message types may change) |
| `extension/src/browser/permissions.ts`, `messaging.ts`, `scripting.ts`, `tabs.ts` |
| `shared/patient-match/` |

### Docs to update when code migrates

| Path |
|------|
| `extension/docs/mock-ehr.md` (remove adapter file references; Method B/A testing steps) |

---

## Next implementation order (reminder)

1. E0a — Method B patient detect (drop adapter read path)  
2. E1 — Method A cursor insert  
3. E2 — Teach mode + API  
4. E3 — Taught profile fill  
5. E4 — ICD insert modes  
6. E5 — FHIR/SMART  
