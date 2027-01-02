---
id: docs.decisions.index
type: index
status: active
owner: "architecture"
summary: MADR-compatible decision records capture durable architectural choices, their context, and their consequences.
---

# Architecture decisions

MADR-compatible decision records capture durable architectural choices, their context, and their consequences.

## Accepted decisions

- [ADR-0001: Portable library and optional composition](0001-portable-library-and-optional-composition.md)

- [ADR-0003: Frontend stack and minimal template scope](0003-frontend-stack-and-template-scope.md) — the stack remains; its module, live-update and plugin exclusions and blanket restart-only fallback are replaced by ADR-0004.

- [ADR-0004: Modular frontend foundation](0004-modular-frontend-foundation.md)

ADR-0001's historical preface describes the effect of ADR-0003 at that time.
ADR-0004 subsequently replaced ADR-0003's modularity exclusions; its accepted
direction and the implementation's qualification are separate questions.

## Superseded decisions

- [ADR-0002: Explicit module contracts and qualified live and plugin profiles](0002-explicit-module-contracts-and-qualified-live-and-plugin-profiles.md)
