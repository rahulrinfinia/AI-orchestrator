# Suite: PR #136 (`feat/dashboard-hie-registry-and-catalog`)

Tests for the work done on Hemant's review threads of PR #136 in `apeiro-care/his-global-south`.

## Run it
| How | Command (from `test-scripts/his-global-south`) | Time |
|---|---|---|
| Automatic, without the unit suites | `PASSWORD='<demo password>' QUICK=1 ./suites/pr-136/run.sh` | ~3 min |
| Automatic, everything | `PASSWORD='<demo password>' ./suites/pr-136/run.sh` | ~8 min |
| By hand in the browser (the whole PR: dashboards, HIE registry, SHA mapping, invites, password reset, review fixes) | `./lib/scratch-ui.sh start`, then follow [`plans/manual-ui-test-steps.md`](plans/manual-ui-test-steps.md) | 1–2 h |
| Real Chrome against the running scratch UI (every role, tab clicks, banned text, console, screenshots) | from `projects/his-global-south`: `PASSWORD='<demo password>' node ../../test-scripts/his-global-south/suites/pr-136/checks/browser-stations.mjs` (needs `scratch-ui.sh start`) | 2 min |
| What every screen must show, for your time zone | `node lib/expected-dashboard-numbers.mjs` (needs `scratch-ui.sh start`) | 5 s |
| By hand with commands / SQL / API | [`plans/technical-test-guide.md`](plans/technical-test-guide.md) | 1 h |

`run.sh` uses its own scratch database and port (3299), so it can run while the manual-test UI is open on 3199.

## What the automatic run checks
| Group | Checks |
|---|---|
| Static / unit | backend `tsc`, lint, `npm test` (expected 232 files, 1987 tests at commit `2cd6abef`); frontend `tsc` and the dashboard tests (85) |
| Dashboard | all four ranges answer; triage; the 12 two-hour slots and their counts; revenue per range against an independent SQL; total = cash + insurance = departments; revenue rules (pending / void / waived / co-pay / dated by render day); sparkline; visit counts; clinician workload; who sees what |
| Indexes | the seven indexes exist and are described; migration 073 applies once and is safe to repeat |
| Notifications | the reminder tick and the booking confirmation: letterhead, provider, Nairobi time, another jurisdiction, no per-appointment organisation lookups |
| No revenue | 0% / 0% instead of a full insurance bar |
| Start-up config | invalid `FRONTEND_URL` stops the server; blank and a sub-path are accepted |

Not automatic (see the plans): UI labels and chart, payments card, payment method of a receipt, catalog vs `origin/preview`, staff invites.

## Results
Save a run's result sheet as `reports/tests/his-global-south/pr-136-<date>-report.md` (the result tables are at the end of each plan).
