---
name: qa
description: Run automated tests, browser/UI visual verification, and hardware-safety checks for the current feature slice.
---
# /qa

Loads only: `webapp-testing`, `playwright-best-practices`, `agent-browser`, `momentic-mobile-test`, `verification-before-completion`, `esp32-debugging` (if hardware).

## Procedure
1. Run unit and integration test suites; verify 0 failures.
2. Run build and linter; verify 0 errors.
3. For web/mobile UI: launch app, capture browser/screenshot artifact, verify layout, contrast, states, and accessibility.
4. For firmware/hardware: compile only unless user explicitly approved flashing; mark hardware verification `pending hardware test` until user confirms.
5. Report exact commands run and observed results.
