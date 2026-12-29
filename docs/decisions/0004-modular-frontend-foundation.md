---
id: ADR-0004
type: adr
status: proposed
owner: architecture
summary: Compose the frontend through Get Modular with controlled live updates and extension contributions across supported platforms.
---

# ADR-0004: Modular frontend foundation

## Context

The owner requires new applications to share a typed module composition model across
web, Electron and mobile. ADR-0003 established the UI stack and excluded module
composition, live updates and plugins from the starter.

## Proposed decision

Retain the UI stack and platform boundaries established by ADR-0003. Replace its
module, live-update and plugin exclusions with Get Modular composition, Live Module
Updates and Extension Foundation contributions for the existing Document feature.
A build-selected policy controls replacement and external admission. Disabled
replacement retains the same application contracts and rejects attempts before
acquisition. Each application host owns admission, resource lifetime and cleanup.

Qualification follows FE0–FE7 in the implementation plan. Device release builds,
signing, live replacement and independent plugin admission require their own
executed evidence before the template can be called ready.
