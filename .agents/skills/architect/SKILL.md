---
name: architect
description: Design system architecture, data model, and vertical-slice roadmap into docs/ARCHITECTURE.md and docs/ROADMAP.md. Use after /interview.
---
# /architect

Loads only: `domain-modeling`, `codebase-design`, `improve-codebase-architecture`, plus stack-matched DB/UI/hardware skills (`postgres`/`supabase`/`drizzle`/`esp32`/etc.).

## Procedure
1. Read `docs/PRD.md`.
2. Define bounded contexts, data model, API/protocol contracts, and security boundaries.
3. Write `docs/ARCHITECTURE.md` and vertical-slice `docs/ROADMAP.md`.
4. If hardware is involved, write `docs/BOM.md` and `docs/INTERFACES.md`.
5. List installed skills that are unused for the locked stack so the user can disable them.
