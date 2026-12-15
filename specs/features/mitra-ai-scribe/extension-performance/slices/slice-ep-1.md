# EP-1: Recording runtime (visualizer + orb)

## Purpose

**Tracer for “feels fast while recording”:** decouple audio visualizer updates from React render tree; reduce Mitra orb cost during active recording.

## User story

As a doctor, while recording I need the side panel to stay responsive (no stutter) when the level meter animates.

## Scope

### In scope

1. **Visualizer without 60 Hz React state**
2. **`MitraOrb` lite mode** for recording + reduced motion
3. **Optional:** unit test for band math helper if extracted

### Out of scope

- Lazy loading (EP-2)
- Poll API (EP-3)
- Changing MediaRecorder / upload flow

---

## Current behavior (reference)

- `extension/src/features/recording/hooks/useAudioRecorder.ts` — `setAudioBands(bands)` inside `requestAnimationFrame` loop (~60/s).
- `RecordingShell` passes `audioBands` → `RecordingActivePanel` → bar UI.
- `extension/src/components/brand/MitraOrb.tsx` — heavy particle + ring DOM.

---

## Design

### A. Canvas (or ref-driven) visualizer component

Add `extension/src/features/recording/components/AudioLevelVisualizer.tsx`:

- Props: `stream: MediaStream | null`, `paused: boolean`, `bandCount` (default 20).
- Internally: `AudioContext` + `AnalyserNode` + rAF; draw to `<canvas>` **or** update CSS custom properties on a ref — **no** `useState` per frame.
- Cleanup on unmount / when `stream` null / when `paused`.

Refactor `useAudioRecorder`:

- Remove `audioBands` state and `setAudioBands` from rAF loop.
- Keep `startVisualizer` / `stopVisualizer` **or** move visualizer entirely into the component (preferred: component owns analyser when given `streamRef` or stream from parent).
- Parent passes `mediaStreamRef` or stream only while `step === 'recording' && !isPaused`.

Update `RecordingActivePanel`:

- Replace band array UI with `<AudioLevelVisualizer stream={...} paused={isPaused} />`.
- Remove `audioBands` prop from panel + `RecordingShell` + `useRecordingFlow` if it only forwarded bands.

### B. Mitra orb variants

Extend `MitraOrb` props:

```ts
variant?: 'full' | 'lite' | 'static';
```

| Context | Variant |
|---------|---------|
| `RecordingActivePanel` | `lite` — core gradient only, **no** particles/rings |
| Processing / draft header | `full` (current) |
| `prefers-reduced-motion: reduce` | `static` — no CSS animations |

Implement via conditional render in `MitraOrb.tsx` (fewer DOM nodes), not duplicate components.

---

## Files

| Action | Path |
|--------|------|
| Modify | `extension/src/features/recording/hooks/useAudioRecorder.ts` |
| Modify | `extension/src/features/recording/hooks/useRecordingFlow.ts` (drop `audioBands` if present) |
| Modify | `extension/src/features/recording/RecordingShell.tsx` |
| Modify | `extension/src/features/recording/components/RecordingActivePanel.tsx` |
| **New** | `extension/src/features/recording/components/AudioLevelVisualizer.tsx` |
| Modify | `extension/src/components/brand/MitraOrb.tsx` |

---

## Tasks (ordered)

1. Add `AudioLevelVisualizer` with rAF loop and canvas bars matching current aesthetic (min height ~8%, max 100%).
2. Wire stream from recorder: expose `getActiveStream(): MediaStream | null` from hook **or** hold stream in ref passed to visualizer on record start.
3. Remove `audioBands` from hook public API; update all call sites.
4. Add `variant` to `MitraOrb`; use `lite` in `RecordingActivePanel`; honor `prefers-reduced-motion`.
5. Manual: record 30s, verify bars move, pause stops animation, finish still uploads.

---

## Acceptance criteria

| # | Criterion | Validation |
|---|-----------|------------|
| 1 | No React state updates on audio rAF path | Grep `setAudioBands` removed; Profiler shows recording component not re-rendering every frame |
| 2 | Level meter visible while recording, idle when paused | Manual |
| 3 | Recording orb uses `lite` or `static` under reduced motion | Manual + inspect DOM node count |
| 4 | `npm run lint`, `typecheck`, `build` pass | Commands below |

---

## Validation

```bash
cd projects/mitra-ai-scribe/extension
npm run lint && npm run typecheck && npm run build
```

Chrome → side panel → Performance: record 30s; confirm main thread not dominated by React commit from extension bundle.

---

## Approval (slice)

Parent [`extension-performance.md`](../extension-performance.md) must be approved before implement.
