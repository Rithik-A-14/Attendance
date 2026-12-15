---
name: build-feature
description: Orchestrate a single vertical-slice feature loop from spec to verified commit, spawning parallel subagents where independent.
---
# /build-feature

Loads only: `subagent-driven-development`, `using-git-worktrees`, `tdd`, `finishing-a-development-branch`, plus slice-specific skills (frontend/backend/mobile/firmware).

## Feature Loop
1. **Spec**: Confirm slice acceptance criteria in `docs/ROADMAP.md` and `docs/PRD.md`.
2. **Plan**: Create a plan artifact before editing code.
3. **Implement**: Use `tdd` and spawn parallel subagents for independent backend/frontend/mobile/firmware work.
4. **Test & Build**: Run build, lint, and tests in terminal; all must pass.
5. **Verify**: Run `/qa` (browser/screenshot artifact for UI; hardware stays `pending hardware test` until user confirms).
6. **Review**: Run `/review`.
7. **Commit & Check**: Commit atomic changes, run `/deploy` check if applicable, then stop and wait for user approval.
