---
description: Context window protection and vertical-slice feature loop
---
# Context Protection & Feature Loop
- Keep responses concise (Caveman/rtk style). Write large specs/plans to disk (`docs/` or artifacts) instead of dumping files in chat.
- Read targeted line ranges (`rg` + `read_file` with `StartLine`/`EndLine`); delegate broad codebase/research sweeps to subagents.
- Load only the skills needed for the current workflow step.
- Feature loop (one vertical slice at a time):
  1. Spec (`docs/PRD.md` / slice spec)
  2. Plan artifact
  3. Implement (TDD where applicable)
  4. Tests + lint + build pass in terminal
  5. Verification (browser/screenshot artifact for UI)
  6. Commit
  7. Deploy / hardware check (never flash/erase/eFuse without approval)
  8. Stop and wait for user approval before next feature.
