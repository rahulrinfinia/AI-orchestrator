# EP-3: Lean session poll API + extension hook

## Purpose

While the AI pipeline runs, poll **status only** (small JSON). Fetch **full session** once when status reaches `ready`, `failed`, or `cancelled`.

## User story

As a doctor waiting for SOAP drafts, the extension should update pipeline steps without downloading the full transcript and drafts every two seconds.

## Scope

### Backend

1. New route **`GET /v1/sessions/:sessionId/status`**
2. Service method that loads session row **without** `loadDraftsForSession` and **without** building `diarizedTranscript` array in response (omit heavy fields entirely)
3. TypeBox schemas + controller + tests

### Extension

1. `getSessionStatus` in `sessions-api.ts`
2. Refactor `useSessionPipelinePoll` to poll status endpoint
3. On terminal status → single `getSession` for `DraftsPanel`
4. Poll backoff + pause when document hidden

### Out of scope

- Separate transcript endpoint (EP-4 uses full session after ready)
- WebSockets / SSE

---

## API design

### Route

Add to `backend/src/modules/sessions/sessions.constants.ts`:

```ts
SESSION_STATUS_BY_ID: `${SESSIONS_API_PREFIX}/sessions/:sessionId/status`,
```

Add to `extension/src/lib/api.constants.ts`:

```ts
status: (sessionId: string) => `/v1/sessions/${sessionId}/status`,
```

### Response shape (`sessionStatusResponseSchema`)

| Field | Type | Notes |
|-------|------|--------|
| `id` | string (uuid) | |
| `status` | string | From `SESSION_STATUS` values |
| `failedStage` | string \| null | |
| `errorMessage` | string \| null | |
| `updatedAt` | string (date-time) | |

**No** `drafts`, **no** `diarizedTranscript`, **no** allergy list on this route.

### Errors

Same as `GET session`: 401, 403, 404 with existing `errorResponseSchema`.

---

## Backend tasks

1. `sessions.schema.ts` — `sessionStatusResponseSchema`, reuse `sessionIdParamsSchema`.
2. `sessions.service.ts` — `getSessionStatus(db, auth, sessionId)` using `loadSessionForAuth` + `assertSessionAccess`; map minimal fields from row.
3. `sessions.controller.ts` — `getSessionStatusController`.
4. `sessions.routes.ts` — register GET with full response schema.
5. **Test** — add `backend/test/sessions-status.test.ts` (or extend existing sessions test): authenticated GET returns 200 with only status fields; 404 unknown id.

Follow Mitra conventions: arrow handlers, constants for routes.

---

## Extension tasks

1. `sessions-api.ts` — `SessionStatusResponse` type + `getSessionStatus(token, sessionId)`.
2. `useSessionPipelinePoll.ts`:
   - Poll `getSessionStatus` on interval.
   - Merge status into local view for `DraftsPanel` progress UI (may keep lightweight `session` state with null drafts/transcript until terminal).
   - On terminal (`ready`, `failed`, `cancelled`, `approved`): call existing `getSession` once; clear interval.
   - **Backoff:** after 15 polls at 2s, increase interval to 4s (constant `POLL_INTERVAL_SLOW_MS` in `drafts.constants.ts`).
   - **Visibility:** if `document.visibilityState === 'hidden'`, clear interval; on `visibilitychange` visible + still enabled, resume polling.
3. `DraftsPanel` / `RecordingShell` — ensure UI works when `session` from poll is status-only until full fetch completes (show pipeline steps from status; brief loading before review).

---

## Files

| Action | Path |
|--------|------|
| Modify | `backend/src/modules/sessions/sessions.constants.ts` |
| Modify | `backend/src/modules/sessions/sessions.schema.ts` |
| Modify | `backend/src/modules/sessions/sessions.service.ts` |
| Modify | `backend/src/modules/sessions/sessions.controller.ts` |
| Modify | `backend/src/modules/sessions/sessions.routes.ts` |
| **New** | `backend/test/sessions-status.test.ts` (or equivalent) |
| Modify | `extension/src/lib/api.constants.ts` |
| Modify | `extension/src/features/recording/api/sessions-api.ts` |
| Modify | `extension/src/features/drafts/hooks/useSessionPipelinePoll.ts` |
| Modify | `extension/src/features/drafts/drafts.constants.ts` |
| Modify | `extension/src/features/recording/RecordingShell.tsx` (if loading state needed) |

---

## Acceptance criteria

| # | Criterion | Validation |
|---|-----------|------------|
| 1 | `GET .../status` returns 200 with schema fields only | Integration/unit test |
| 2 | Poll loop uses status URL until terminal, then one full `GET .../sessions/:id` | Network tab during processing |
| 3 | Poll pauses when side panel document hidden | Manual |
| 4 | Failed/retry flow unchanged | Manual retry after forced failure |
| 5 | Backend + extension build, lint, test pass | Commands below |

---

## Validation

```bash
cd projects/mitra-ai-scribe/backend
npm run lint && npm run typecheck && npm run build && npm run test

cd ../extension
npm run lint && npm run typecheck && npm run build
```

---

## Approval (slice)

Parent [`extension-performance.md`](../extension-performance.md) must be approved before implement.
