# Agent navigation

Read [README.md](README.md), [BOOTSTRAP.md](BOOTSTRAP.md) and
[docs/README.md](docs/README.md), then the [starter owner guide](docs/owners/starter.md)
and the current work in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).
Follow the canonical
[Engineering Quality Standard](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md)
and [repository bootstrap](https://github.com/agent-teams-ai/.github/blob/main/docs/repository-admission.md#new-repository-bootstrap).

Before placing new code, read the [feature-to-library decision path](docs/owners/starter.md#choose-a-feature-module-or-library)
and the [Document feature card](packages/document/src/features/document/README.md).
Apply the original [library-first rule](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#library-first-design-and-deliberate-evolution),
[FMS hierarchy and extraction rules](https://github.com/agent-teams-ai/.github/blob/main/docs/architecture/feature-module-standard/README.md)
and [contract-first module/plugin authoring](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#contract-first-module-and-plugin-authoring).
Use [the concrete growth recipe](docs/owners/starter.md#add-a-second-feature-and-extract-a-library)
to update actual ownership, public exports, dependency facts and installed consumers.

**Live-update-first:** read the
[owned rule and executable examples](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#live-update-first-start-here)
before applicable module work. Select the [actual execution profile](docs/owners/starter.md#choose-the-work-and-profile)
before implementing its adapter. Use the existing Host and LMU operation for a
qualified live seam; keep canonical state, grants and pending operations with
their existing owners. Record a temporary static/restart fallback, its owner,
reason and missing qualification in the current plan or ADR. A pure helper
remains an ordinary import.

Get Modular owns composition; Extension Foundation owns artifact/contribution
mechanisms; LMU owns the selected update operation. The Host supplies authority,
readiness, state and resource ownership. Follow the
[owner boundaries and authoring path](docs/owners/starter.md#build-the-next-capability)
instead of adding another resolver, registry, updater, grant store or queue.

Use narrow owner-defined contracts. Domain/application code and contract packages
for portable semantics must not import MikroORM, database drivers, Node, UI,
transport or GM machinery. GM descriptors belong to the separate GM contract
package. Follow the exact [FMS](architecture/feature-module-standard.json) and
[CMS](architecture/consumer-module-standard.json) adoption profiles; current
upstream guidance does not change their accepted pins.
Use MikroORM inside the selected PostgreSQL adapter when that profile is added;
keep entities, EntityManager and ORM transaction handles inside that adapter.
Do not introduce a generic ORM facade or shared business repository hierarchy.

Follow the [node-or-bun process rule](https://github.com/agent-teams-ai/.github/blob/main/docs/development-tools.md#node-or-bun-process-execution)
for finite external commands. Use exact installed tools and the selected Node
adapter; qualify any specialist process-lifetime exception at its owner.

Foundation, FMS, Stack and Docs are development tools. Their configuration lives
in this repository; production consumers never install Foundation as a runtime
dependency. Follow the
[Universal SDK standard](https://github.com/agent-teams-ai/.github/blob/main/docs/universal-sdk-standard.md)
and the selected Library profile for the packed example.

Before using an upstream example or changing a dependency, inspect the current
owner source and relevant executed evidence through the [maintenance route](BOOTSTRAP.md#maintaining-the-template).
Manifests, the catalog and native locks own versions. Keep private qualification
archives and isolated author-tool cohorts within their declared profiles.

While editing run `pnpm check:changed`; before handoff run `pnpm check:fast`;
before delivery run the complete `pnpm check`. For changes to plugin examples,
contracts, kit/provenance, integration guidance or the plugin execution path,
also run the separate `pnpm test:plugin-author` with the kit's exact Node/pnpm
profile. The ordinary check does not execute it. Consult the current
[EF cohort adoption plan](IMPLEMENTATION_PLAN.md#current-ef-multi-plugin-adoption--13-december-2026)
before selecting new plugin features. Do not infer success from a
preview, skipped check, template copy or package installation. Read the maintained
upgrade route before changing exact pins, policies or qualification evidence.

For frontend work, use [the implementation plan](IMPLEMENTATION_PLAN.md).
Keep each component in its own directory. Use the application contract from
the route, inject the platform adapter explicitly, and keep Electron, native
bridges and product authority out of portable features. Edit token sources
and regenerate with `pnpm tokens:build`. Run `pnpm frontend:check`, then
`pnpm web:single` and `pnpm test:web` after UI changes. Use TypeScript for
new scripts. Check the target host separately before making platform claims.
The [qualification record](BOOTSTRAP.md#qualification-record) identifies open
organization checks. Never remove inspection of a source root to silence them.

<!-- agent-teams:portable-docs:start -->
Use [.agents/skills/docs-authoring/SKILL.md](.agents/skills/docs-authoring/SKILL.md) for documentation.
<!-- agent-teams:portable-docs:end -->
