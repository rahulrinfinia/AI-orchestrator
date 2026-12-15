# S0 — Live Verification Probes

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | None |
| **Goal** | Probe live Whisper and Gemma 31B APIs to verify timestamp shapes and anti-hallucination guardrail before writing pipeline code |

## Scope
- Create `scripts/test-whisper-probe.ts` calling `transcribeWhisper` with sample audio to inspect raw segment output.
- Create `scripts/ambient-prompt-check.ts` calling `callAI` with a consultation missing an exam to verify `"isNotDiscussed": true` and `"content": null`.

## Safety & Invariants
- Standalone test scripts outside application runtime; zero production code modified.

## Acceptance
- [ ] `npx tsx scripts/test-whisper-probe.ts` returns text and segments without error.
- [ ] `npx tsx scripts/ambient-prompt-check.ts` returns expected JSON structure with `"isNotDiscussed": true`.

## Rollback
- `git rm scripts/test-whisper-probe.ts scripts/ambient-prompt-check.ts`
