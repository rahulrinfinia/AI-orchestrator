# S2 — Storage Driver & Audio Directory Safety

| Field | Value |
|-------|--------|
| **Feature** | `ambient-notes` |
| **Depends on** | S1 |
| **Goal** | Safe local disk audio persistence driver with strict permission isolation |

## Scope
- Update `backend/src/config/env.ts` with `AMBIENT_MODE`, `AMBIENT_AUDIO_DIR`, `AMBIENT_MAX_AUDIO_MB` (default 20), `AMBIENT_STUCK_MINUTES` (default 10), and `AMBIENT_RETENTION_DAYS` (default 30).
- Add `storage/ambient/` to `.gitignore`.
- Create `backend/src/modules/clinical/ambient/ambient.config.ts`.
- Create `backend/src/modules/clinical/ambient/ambient.storage.ts` (enforces `0o600` permissions and blocks path traversal `../`).
- Create unit tests in `backend/src/modules/clinical/ambient/tests/ambient.storage.test.ts`.

## Safety & Invariants
- Audio storage is isolated; path normalization prevents directory traversal.

## Acceptance
- [ ] `npm run test ambient.storage.test.ts` passes (verifies path traversal rejection and `0o600` permissions).

## Rollback
- `git checkout backend/src/config/env.ts .gitignore` and delete created ambient storage files.
