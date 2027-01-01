# Agent navigation

Read [README.md](README.md), [BOOTSTRAP.md](BOOTSTRAP.md) and
[docs/README.md](docs/README.md), then the [starter owner guide](docs/owners/starter.md)
and the current work in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).
For modular Document work, follow the canonical [FE0–FE7 plan](docs/plans/modular-frontend.md);
its TEST-only scope and acceptance cases take precedence over older duplicate cards.
Follow the canonical
[Engineering Quality Standard](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md)
and [repository bootstrap](https://github.com/agent-teams-ai/.github/blob/main/docs/repository-admission.md#new-repository-bootstrap).
Follow the [live-update-first rule and maintained executable examples](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#live-update-first-start-here).

Before placing new code, read the [feature-to-library decision path](docs/owners/starter.md#choose-a-feature-module-or-library)
and the [Document feature card](packages/document/src/features/document/README.md).
Apply the original [library-first rule](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#library-first-design-and-deliberate-evolution),
[FMS hierarchy and extraction rules](https://github.com/agent-teams-ai/.github/blob/main/docs/architecture/feature-module-standard/README.md)
and [contract-first authoring](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#contract-first-module-and-plugin-authoring).
Use [the concrete growth recipe](docs/owners/starter.md#add-a-second-feature-and-extract-a-library)
to update actual ownership, public exports, dependency facts and installed consumers.

The UI stack is recorded in [ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md).
The owner has directed the modular frontend described in [the implementation plan](IMPLEMENTATION_PLAN.md#required-modular-frontend).
[ADR-0004](docs/decisions/0004-modular-frontend-foundation.md) records the proposed successor.
Qualify Get Modular, live replacement and extension admission on each supported host.

Use narrow owner-defined contracts. Domain/application code and contract packages
for portable semantics must not import MikroORM, database drivers, Node, UI or
transport. Follow the exact [FMS](architecture/feature-module-standard.json)
adoption profile; current upstream guidance does not change its accepted pin.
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
Manifests, the catalog and native locks own versions.

While editing run `pnpm check:changed`; before handoff run `pnpm check:fast`;
before delivery run the complete `pnpm check`. Do not infer success from a
preview, skipped check, template copy or package installation. Read the maintained
upgrade route before changing exact pins, policies or qualification evidence.

For frontend work, use [the implementation plan](IMPLEMENTATION_PLAN.md) and
the [modular frontend plan](docs/plans/modular-frontend.md) for FE0–FE7.
Keep each component in its own directory. Use the application contract that
the root layout injects, choose the platform adapter only there, and keep Electron, native
bridges and product authority out of portable features. Edit token sources
and regenerate with `pnpm tokens:build`. Run `pnpm frontend:check`, then
`pnpm web:single` and `pnpm test:web` after UI changes. Use TypeScript for
new scripts. Check the target host separately before making platform claims.
The [qualification record](BOOTSTRAP.md#qualification-record) identifies open
organization checks. Never remove inspection of a source root to silence them.

<!-- agent-teams:portable-docs:start -->
Use [.agents/skills/docs-authoring/SKILL.md](.agents/skills/docs-authoring/SKILL.md) for documentation.
<!-- agent-teams:portable-docs:end -->
