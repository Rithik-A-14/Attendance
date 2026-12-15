---
name: deploy
description: Prepare and execute deployment or hardware release checks with explicit user approval gates.
---
# /deploy

Loads only: `finishing-a-development-branch`, `eas-app-stores` (if mobile), `flash-platformio` (if hardware, approval-gated).

## Procedure
1. Verify clean git status and passing build/lint/tests.
2. Verify `.env.example` matches required runtime environment variables; never expose secrets.
3. For cloud/web/mobile: present deployment plan and target; ask approval before pushing/deploying to production.
4. For hardware: NEVER flash, erase, or burn eFuses without explicit user approval. Leave status as `pending hardware test` until user confirms on device.
