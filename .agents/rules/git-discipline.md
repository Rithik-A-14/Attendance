---
description: Git workflow, branching, and commit hygiene
---
# Git Discipline
- Work in clean feature branches or worktrees (`using-git-worktrees`) for non-trivial features.
- Commit atomic, logically scoped changes with clear imperative messages.
- Never force-push `main`, rewrite shared history, or commit `.env`, secrets, build artifacts, or `node_modules/`.
- A feature is ready to commit only after build, lint, and tests pass in the terminal.
