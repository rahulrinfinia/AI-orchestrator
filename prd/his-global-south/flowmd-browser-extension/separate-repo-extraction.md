# FlowMD Scribe — separate product repos (extension + backend)

**Decision (updated):** The scribe product is **not** part of the FlowMD HMIS monolith. It ships as:

1. **`flowmd-scribe`** — browser extension (MV3)  
2. **`flowmd-scribe-api`** — dedicated backend (BFF + scribe domain over time)  
3. **`his-global-south`** — FlowMD HMIS only (SPA + clinical monolith API)

**Hub planning:** `prd/his-global-south/flowmd-browser-extension/` (+ Mitra direction in `prd/mitra-ai-scribe/`).  
**Implementation:** two cloned repos under `projects/`.

---

## Target runtime (not “extension → FlowMD directly” long-term)

```text
Doctor browser
  │
  ▼
flowmd-scribe (extension)     host_permissions → scribe API origin only
  │  credentials and/or Bearer (extension-scoped token from scribe API)
  ▼
flowmd-scribe-api             auth bridge, sessions, ambient proxy, future external EHR context
  │
  ├── Dogfood / FlowMD hospital ──► his-global-south API (server-side, user-bound)
  │                                 e.g. ambient pipeline, org scope, Better Auth identity
  │
  └── Future Mitra / multi-EHR ──► own DB, STT pipeline, FHIR adapters (extract from FlowMD reference)
```

**Why a separate backend**

| Concern | Extension → monolith (today) | Extension → scribe-api |
|--------|------------------------------|-------------------------|
| CORS / `chrome-extension://` | Relies on host_permissions bypass | Normal API origin + CORS allowlist |
| Auth | HttpOnly cookie read or credentialed fetch to `:3001` | **Connect extension**, short-lived token, one Better Auth identity (no second user system) |
| PHI / audit | Client holds session-equivalent access | Server-side policy, logging, rate limits |
| External EHR | Wrong boundary (HMIS `encounter_id` FK) | **External session context** on scribe-api DB |
| Mitra extraction | Couples extension to HMIS URLs | Scribe product repo boundary matches Mitra doc |

---

## Repository layout

| Repo | Orchestrator path | Contains |
|------|-------------------|----------|
| **flowmd-scribe** | `projects/flowmd-scribe/` | `src/`, `manifests/`, `scripts/`, `assets/`, `docs/` |
| **flowmd-scribe-api** | `projects/flowmd-scribe-api/` | `backend/` (Fastify), migrations, `docker-compose.dev.yml`, OpenAPI |
| **his-global-south** | `projects/his-global-south/` | Remove `extension/`; ambient **stays** in monolith for FlowMD dogfood until scribe-api proxies or pipeline moves |

Suggested GitHub names: `apeiro-care/flowmd-scribe`, `apeiro-care/flowmd-scribe-api` (TBD).

---

## What each backend owns (phased)

### Phase A — BFF for dogfood (minimal new backend)

scribe-api responsibilities:

- `GET /health`, `GET /v1/config` (public-ish)
- **Extension auth:** `POST /v1/connect` (user completes FlowMD web login; scribe-api validates Better Auth session **server-side** with FlowMD or shared session store — design TBD); returns **extension credential**
- **Proxy:** `POST /v1/ambient/sessions`, `POST /v1/ambient/sessions/:id/audio`, `GET /v1/ambient/sessions/:id` → forward to `his-global-south` `/api/clinical/ambient/*` with **server-held** user context (service account **not** acceptable — must map to same user/org)

Monolith changes: **small** — optional token validation middleware or trusted BFF header + user id (document in technical design before implement).

Extension changes: `FLOWMD_API_BASE` → **`SCRIBE_API_BASE`** (e.g. `http://localhost:3010`); drop direct `:3001` host permission for production.

### Phase B — Scribe-owned sessions (Mitra-aligned)

- Nullable / external encounter refs on **scribe-api** DB (not fake FlowMD encounters)
- Pipeline code **extracted or reimplemented** in scribe-api (STT, labeling, draft) — FlowMD remains reference
- FlowMD dogfood mode: optional “import draft into FlowMD encounter” adapter

---

## Transition vs current milestone 1

| Work | Where it lives today | After split |
|------|----------------------|-------------|
| Phase 0.5 auth probe | Extension → `:3001` | Keep until scribe-api auth exists |
| Phase 1 M1 POST smoke test | Extension → `:3001` ambient | **Interim OK**; migrate to scribe-api proxy in M1.5 |
| Ambient pipeline / STT | `his-global-south` backend | Unchanged for dogfood until Phase B |
| Extension source | `projects/flowmd-scribe/` (copied from monolith) | Source of truth; delete monolith `extension/` |

---

## `repos.yaml` (orchestrator)

```yaml
  - name: flowmd-scribe
    repo: TBD_SET_GITHUB_REMOTE
    branch: main
    type: browser-extension
    product: flowmd-scribe
    layout:
      root: .

  - name: flowmd-scribe-api
    repo: TBD_SET_GITHUB_REMOTE_API
    branch: main
    type: api-service
    product: flowmd-scribe
    layout:
      backend: backend/
      notes: Pairs with flowmd-scribe extension; calls his-global-south in dogfood mode
```

---

## Local dev topology (target)

```text
localhost:8080   his-global-south frontend (FlowMD login)
localhost:3001   his-global-south API (HMIS)
localhost:3010   flowmd-scribe-api (extension-facing)   ← new
localhost:8080   extension unchanged for login tab only
```

Extension `host_permissions`: `http://localhost:3010/*` (+ FlowMD web origin for login tab if needed).

---

## Migration checklist

### Extension repo

- [ ] Push `projects/flowmd-scribe/`
- [ ] Point README at future scribe-api URL

### Scribe API repo

- [ ] Create `projects/flowmd-scribe-api/` (Fastify skeleton, health, docker compose)
- [ ] ADR: auth bridge (Better Auth same user, extension token)
- [ ] ADR: proxy vs duplicate ambient routes for dogfood

### FlowMD monolith

- [ ] Remove `extension/flowmd-scribe/`
- [ ] Keep `ambient` module; expose only what scribe-api needs (no extension-specific routes in monolith UI)

### Hub

- [ ] Update `architecture-analysis.md` (three-repo diagram)
- [ ] Optional: `docs/architecture/flowmd-scribe.md` when `project-discovery` run on both repos

---

## Dual maintenance (current)

Do **not** edit both `his-global-south/extension/` and `projects/flowmd-scribe/`. Prefer **flowmd-scribe** repo for extension work until monolith folder is deleted.

**Pending:** scribe-api repo scaffold and GitHub remotes (not created in this doc alone).

---

## Relation to Mitra

Mitra doc assumes **Mitra API + extension**. FlowMD Scribe dogfood is the same **product shape** with FlowMD as the first “EHR adapter” behind scribe-api — not extension wired permanently to HMIS `:3001`.
