# his-global-south — test tooling

Tools and suites for `projects/his-global-south` (backend `backend/`, frontend repo root).

## Requirements
* The dev stack is up: `cd projects/his-global-south && docker compose -f docker-compose.dev.yml up -d` (needs the `flowmd-postgres` container).
* `zsh`, `node` (the backend's), `curl`, `docker`.
* The dev demo password of the demo accounts (`DevDemo2026!` is the seed default; on some machines `FlowMD2026!`).

## `lib/` — reusable tools
| Script | Use |
|---|---|
| `env.sh` | Shared paths and settings, sourced by the others (not run directly). |
| `scratch-db.sh` | `create` / `list` / `drop <name>` / `drop --all` for scratch copies of the dev database. |
| `scratch-backend.sh` | `start <db> [port]` / `stop [port]` / `status [port]`: the backend of this checkout on a scratch database (mail/SMS off). One log and pid file per port. |
| `scratch-ui.sh` | `start` / `stop` / `status`: the real UI on :8080 on top of the fixture data, for manual testing in the browser. |
| `create-staff-invites.sh <db>` | Creates staff invites with **known tokens** in a scratch database and prints the links (the real link is e-mailed and redacted, so it cannot be tested otherwise). |
| `dashboard-capture.mjs` | Signs in and saves the dashboard response of the four ranges. |

## `fixtures/` — test data (scratch databases only)
| Folder | Files |
|---|---|
| `dashboard/` | `visits-and-receipts.sql` (48 visits today, 4 receipts / 9 lines for the revenue rules), `expected-revenue.sql` (independent calculation to compare with) |
| `appointments/` | `appointments.sql` (five appointments for the notification tests) |
| `scale/` | `scale-visits-encounters-orders.sql` (optional, ~300k rows, for index tests) |

## `suites/`
| Suite | What | Start here |
|---|---|---|
| [`pr-136`](suites/pr-136/README.md) | Dashboard fixes, revenue, indexes, appointment notifications, config | `suites/pr-136/plans/manual-ui-test-steps.md` (by hand) or `suites/pr-136/run.sh` (automatic) |

## Quick start
```bash
cd test-scripts/his-global-south
# automatic checks (about 3 minutes with QUICK=1)
PASSWORD='<demo password>' QUICK=1 ./suites/pr-136/run.sh
# or: test by hand in the browser on top of the fixture data
./lib/scratch-ui.sh start      # then open http://localhost:8080 ; when done:  ./lib/scratch-ui.sh stop
```
