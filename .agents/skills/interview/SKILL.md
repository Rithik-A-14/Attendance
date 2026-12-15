---
name: interview
description: Run structured product discovery interview (grill-me) and produce docs/PRD.md. Use when starting product discovery or clarifying requirements.
---
# /interview

Loads only: `grill-me`, `grill-with-docs`, `ralph-tui-prd`, `founder-skill`.

## Procedure
1. Activate `grill-me` (and `grill-with-docs` if docs exist).
2. Ask focused, numbered rounds covering:
   - Users & roles
   - Core scope & non-goals
   - Platform (web / mobile / backend / firmware / hardware)
   - Data model & retention
   - Stack preferences & constraints
   - Edge cases, offline/failure modes, security, scale, deploy target
   - If hardware: board/MCU, pins, power, BOM, certification, OTA
3. Stop only when no critical ambiguity remains.
4. Write `docs/PRD.md` concisely and report summary + open decisions.
