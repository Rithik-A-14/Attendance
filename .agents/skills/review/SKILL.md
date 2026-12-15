---
name: review
description: Perform code quality, architecture, and security review before committing or merging a feature slice.
---
# /review

Loads only: `requesting-code-review`, `security-review`, `security-best-practices`, `ponytail-review`.

## Procedure
1. Inspect `git diff` for the current slice.
2. Check correctness, modularity, edge-case handling, and adherence to `.agents/rules/`.
3. Audit auth, input validation, secrets, and dependencies (`security-review`).
4. Fix any critical or high-severity findings and re-run tests before commit.
