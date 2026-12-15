---
name: pre-review
description: Self-review before opening PR — lint, types, tests, conventions, security checklist. Use after implement-slice before code-review skill.
---

# Pre-Review (self)

Run in `projects/<project>/` on current branch.

## Checklist

- [ ] `pnpm lint` / `pnpm typecheck` clean
- [ ] Tests for changed behavior pass
- [ ] No secrets, console.log debug, or commented-out code
- [ ] Matches `docs/conventions/modular-monolith-fastify-react.md`
- [ ] **New functions** are arrow functions (frontend + backend) — no new `function` declarations
- [ ] **No new raw string comparisons** for domain values — use module/parent constants (grep duplicates); routes use `*_API_BASE` / `*_ROUTES`
- [ ] API snake_case on wire; no `any` without comment
- [ ] Migrations reversible or noted
- [ ] PR description: what, why, how to test

Output brief pass/fail in chat. Fix failures before **code-review** or opening PR.
