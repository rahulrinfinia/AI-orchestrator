# test-scripts

Executable test tooling for the projects under `projects/`. Plans and scripts that **run** live here; the *results* of a test run go to `reports/tests/` (hub convention).

```text
test-scripts/
├── README.md                         ← this file: layout, rules, how to add a suite
└── <project>/                        ← one folder per project, same name as in repos.yaml
    ├── README.md                     ← quick start and tool list of that project
    ├── lib/                          ← reusable tools: scratch database, scratch backend, scratch UI, capture helpers
    ├── fixtures/<domain>/            ← test data (SQL), grouped by domain, shared by all suites
    └── suites/<pr-or-feature>/       ← one folder per PR or feature
        ├── README.md                 ← what it covers, how to run it, expected results
        ├── run.sh                    ← single entry point of the automatic checks
        ├── checks/                   ← scripts the entry point calls (assertions, capture runners)
        └── plans/                    ← human-readable test plans (technical guide, click-by-click UI steps)
```

Projects here: [`his-global-south/`](his-global-south/README.md)

## Rules

1. **Scratch databases only.** Anything that writes data (fixtures, scripts that empty tables) runs on `flowmd_verify_tmp_*` copies of the dev database, never on the main database. Every fixture file starts with a guard that refuses to run elsewhere; keep it.
2. **Nothing is sent.** Scratch backends run with `SMTP_*` empty and the notification checks use a recording transport.
3. **Clean up what you start.** Scripts that start something have a matching `stop`; `run.sh` only drops the database and stops the backend *it* created, so a manual-test UI can stay open while an automatic run happens.
4. **Paths are relative to the script**, never to the current directory; shared settings live in `lib/env.sh`.
5. **Naming:** folders and files in kebab-case, `*.sh` for shell, `*.mjs` / `*.mts` for Node, fixtures named after what they create. A suite is named after the PR or feature (`pr-136`).
6. **Results** are not stored here. Save a run's result sheet as `reports/tests/<project>/<suite>-<date>-report.md`.

## Add a suite
1. `mkdir -p <project>/suites/<name>/{checks,plans}`
2. Put the entry point in `suites/<name>/run.sh` (source `lib/env.sh`; build the scratch database and backend with `lib/scratch-db.sh` and `lib/scratch-backend.sh`; clean up with a `trap`).
3. Put new test data in `fixtures/<domain>/`, not inside the suite, so other suites can reuse it.
4. Write `suites/<name>/README.md` and the plans in `plans/`.
