---
description: Security rules for code, secrets, dependencies, and hardware
---
# Security Rules
- Never hardcode API keys, tokens, passwords, or private certs. Reference env vars only; document required keys in `.env.example`.
- Validate and sanitize all external inputs (HTTP, WebSocket, MQTT, serial/BLE, CLI args) at system boundaries.
- Enforce authN/authZ on every protected route and action; fail closed.
- Use parameterized queries/ORM bindings; never interpolate untrusted strings into SQL, shell, or HTML.
- Run `security-review` / `security-best-practices` before shipping auth, payment, PII, or network-facing changes.
- Ask user before any live MCP/API check that consumes paid quota or requires a secret key.
