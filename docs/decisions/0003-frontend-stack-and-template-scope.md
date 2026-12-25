---
id: ADR-0003
type: adr
status: accepted
owner: architecture
summary: One shared Tamagui library, an Expo application with an Electron shell and DTCG tokens, in a minimal template without module composition, live updates or plugins.
---

# ADR-0003: Frontend stack and minimal template scope

Accepted by the owner on 2026-12-25. It supersedes
[ADR-0002](0002-explicit-module-contracts-and-qualified-live-and-plugin-profiles.md)
and the Get Modular part of [ADR-0001](0001-portable-library-and-optional-composition.md).

## Context

Several products need web, desktop and mobile applications with the same look and
behavior. The template started as a copy of the backend starter, so it also carried
module composition with Get Modular, a live update profile with Live Module Updates
and a plugin author kit. No screen used them. They added two packages, a private
kit, exact Node versions and a long separate check to every new frontend project.

## Decision

**Stack.**

- React with one shared UI library, `@agent-teams/ui-tamagui` from UI Foundation,
  for web, desktop and mobile. Its
  [ADR-0001](https://github.com/agent-teams-ai/ui-foundation/blob/main/docs/decisions/0001-tamagui-as-the-single-ui-base.md)
  selects Tamagui as the only base. The template adds no second UI library and no
  copy of a shared control.
- One Expo application with Expo Router for the web and mobile. The web export is a
  single page, static files or a server, chosen per build.
- Electron shows the single page export through `@agent-teams/electron-shell`, which
  owns the local protocol, content policy and window rules.
- Colors are DTCG token files. `@agent-teams/ui-theme` owns the roles, conversion and
  contrast pairs. The template owns its brands and palettes.
- Screens call an application contract. The root layout creates its implementation
  and injects it, so a product replaces the storage in one place.

**Minimal scope.** The template shows one small working feature on all targets. It has
no wallet, keys or signing, because those belong to a product and its security review.
It has no component catalog, because UI Foundation owns the components and their
examples.

**Not in this template.** Get Modular, Live Module Updates and the Extension Foundation
plugin examples are removed. The
[backend template](https://github.com/agent-teams-ai/typescript-backend-template)
keeps them with their tests. The last frontend version is
[`4a47934`](https://github.com/agent-teams-ai/typescript-frontend-template/tree/4a47934).
A frontend product that needs one of them adopts it from its owner and qualifies it in
its own renderer.

**Live updates.** The organization asks for live updates first. This template uses
ordinary packaged code and a restart instead. The owner of this fallback is
`architecture`. The reason is that no live update has been demonstrated in an Expo
renderer or in this desktop host. Review it when a product needs to replace a
part without a restart.

**Deferred: a library for server data.** The example has no server, so no caching or
request library is selected. Decide it with the first product that reads from a real
API, and compare at least caching, retries, offline use and React Native support there.
Until then a screen depends only on its application contract.

## Consequences

- A new project installs fewer packages and has two example packages instead of four.
- Nothing fixes the exact Node version any more. The template follows the current
  release of the supported lines.
- The Feature Module Standard, the source boundaries, the packed consumers and the
  copy and growth checks stay. A small check replaces the part of the removed
  composition profile that kept `pnpm check` complete.
- The template no longer shows how to compose modules or write a plugin. Readers go to
  the backend template for that.
- Dense desktop screens are not proven on Tamagui yet. UI Foundation owns that
  measurement and its fallback inside the same library.
