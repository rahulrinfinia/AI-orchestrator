# Ambient AI Scribe — Slices

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **PRD / Implementation Plan** | [../IMPLEMENTATION_PLAN.md](../IMPLEMENTATION_PLAN.md) |
| **Technical design** | [../technical-design.md](../technical-design.md) |
| **Full Slices Specification** | [../SLICES.md](../SLICES.md) |
| **Status** | Planned — Ready for execution |

---

## Vertical Slices (Tracer Order)

```text
S0 (Probes)
  ↓
S1 (DB Schema) → S2 (Storage Driver) → S3 (Types/Prompts)
  ↓
S4 (AI Services) → S5 (Pipeline Orchestrator) → S6 (Fastify Mount) → S7 (Legacy Gating)
  ↓
S8 (Frontend Client/Recorder) → S9 (Scribe Hook) → S10 (Consent/Widget UI) → S11 (Review Panel UI)
  ↓
S12 (Guard Tests) → S13 (Append Merge Rule) → S14 (Header Button) → S15 (Workspace Embed)
  ↓
S16 (Legal Note Linkage) → S17 (E2E Verification & Flag Flip)
```

| Slice | Title | Key Output | Risk |
| :--- | :--- | :--- | :--- |
| **S0** | Verification Probes | Live API probe scripts for Whisper & Gemma 31B | Low |
| **S1** | Database Migration | Tables `ambient_sessions`, `ambient_drafts`, `clinical_notes.ambient_session_id` | Low |
| **S2** | Storage Driver | Local disk storage (`0o600`, path traversal guard) | Low |
| **S3** | Contract Definitions | Fastify schemas, TypeScript DTOs, prompts (`soap.v1`, `labeling.v1`) | Low |
| **S4** | Domain AI Services | `ambient-stt.service`, `ambient-labeling.service`, `ambient-scribe.service` | Low |
| **S5** | Pipeline & Controller | Orchestrator state machine, cancel rules, retry points, controller | Med |
| **S6** | Fastify Route Mount | Mount `/api/clinical/ambient/*` + backend integration tests | Med |
| **S7** | Legacy AI Gating | Gating legacy `ambient-notes` action in `ai.controller.ts` | Low |
| **S8** | Client & Recorder Hook | `ambient.service.ts`, `useAudioRecorder.ts` (`MediaRecorder`) | Low |
| **S9** | Scribe Workflow Hook | `useAmbientScribe.ts` state machine & status polling | Low |
| **S10** | Recording & Consent UI | `<AmbientConsentModal />`, `<AmbientRecordingWidget />` | Low |
| **S11** | Review Panel UI | `<AmbientDraftPanel />` (dock, drawer, allergy warnings, retry trigger) | Low |
| **S12** | Guard Tests | Snapshot tests for `buildEffectiveSoap.ts` | Low |
| **S13** | Append Merge Rule | Single append merge rule under `AI-assisted (reviewed):` with deduplication | Med |
| **S14** | PatientHeader Trigger | Wire Ambient button in `PatientHeader.tsx` | Med |
| **S15** | Workspace Integration | Embed review panel in `consultationWorkspace/index.tsx` & rehydrate drafts | Med |
| **S16** | Note Signature Linkage | Link `ambient_session_id` on note sign in `encounters.service.ts` | Med |
| **S17** | E2E & Flag Flip | End-to-end smoke test script and flip default `AMBIENT_MODE = 'v2'` | Low |

---

## Status Tracking
See [status.yaml](./status.yaml) for tracking progress across slices.
