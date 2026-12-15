# AN-3: Consultation UI — hide Ambient when disabled

## Purpose

Doctors do not see the Ambient mic when the org flag is off; recorder does not run when disabled.

## User story

As a **doctor**, I only see **Ambient** in the consultation header when my hospital has ambient enabled (from `/me`).

## Scope

### Backend

- None (relies on AN-1 `/me`)

### Frontend

1. **`src/clinical/ambientNotesFeature.ts`**
   - `isAmbientNotesEnabled(profile)` — **false** when profile null/loading
2. **`useAmbientRecorder`** (`AmbientRecorder.tsx`)
   - Add optional `enabled?: boolean` (default `true`)
   - When `enabled === false`: noop `toggleRecording`, `isRecording`/`isProcessing` false, no STT/AI calls
3. **`PatientHeader.tsx`**
   - Prop `ambientNotesEnabled?: boolean`
   - Render Ambient button block **only when true**
4. **`consultationWorkspace/index.tsx`**
   - `const ambientOn = isAmbientNotesEnabled(profile)` from `useAuth()`
   - Pass `ambientNotesEnabled={ambientOn}` to header
   - Pass `enabled: ambientOn` into `useAmbientRecorder`
5. **Tests**
   - `ConsultationWorkspaceTracer.test.tsx`: `ambientNotesEnabled: false` → no Ambient control (query by label/text)
   - Existing tests: mock profile `ambientNotesEnabled: true`

### Out of scope

- `reloadProfile()` on admin toggle (user refresh OK)
- Hiding historical `ambient_transcript` on signed notes
- Copilot / other AI

## Acceptance criteria

- [ ] Profile loading: no mic flash (treat as disabled until profile loaded)
- [ ] Flag off on org → no Ambient button in consultation workspace
- [ ] Flag on → behavior unchanged vs today
- [ ] Vitest consultation tracer passes (true + false cases)

## Validation

```bash
cd projects/his-global-south
npx vitest run src/pages/__tests__/ConsultationWorkspaceTracer.test.tsx
npm run lint && npx tsc -b
```

Manual (with AN-2): disable hospital → doctor refresh → open encounter → no mic; enable → mic back.

## Dependencies

- **AN-1** (`ambientNotesEnabled` on `/me`)
- **AN-2** recommended so admin can toggle without SQL (AN-3 can be tested via DB/mock if AN-2 not merged yet)

## Modules / files (primary)

`src/clinical/ambientNotesFeature.ts`, `AmbientRecorder.tsx`, `PatientHeader.tsx`, `consultationWorkspace/index.tsx`
