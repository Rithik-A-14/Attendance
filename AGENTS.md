# Attendance — Engineering Lead Rules

Workspace conventions (Antigravity):
- Skills & slash commands: `.agents/skills/<name>/SKILL.md`
- Rules: `.agents/rules/*.md` and `AGENTS.md`
- Docs: `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md` (plus `docs/BOM.md`, `docs/INTERFACES.md` if hardware)

Core operating loop:
1. Phase 1 Setup -> Phase 2 `grill-me` -> Lock `docs/` -> Vertical-slice build.
2. Feature loop: `Spec -> Plan artifact -> Implement -> Tests -> Verification (browser/screenshot artifact for UI) -> Commit -> Deploy/hardware check -> Stop for user approval`.
3. Never hardcode secrets; use env vars and `.env.example`.
4. Never flash, erase, or burn eFuses without explicit user approval. Hardware features stay `pending hardware test` until confirmed.
5. Keep output concise (Caveman/rtk style) and context lean.
