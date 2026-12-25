# TypeScript frontend template

Public starter for shared TypeScript applications. Start with a working Document editor, two brands and two color modes. The [implementation plan](IMPLEMENTATION_PLAN.md) records the architecture, release boundaries and remaining work. [Bootstrap](BOOTSTRAP.md) explains project creation and organization admission.

The hosted checks and organization admission pass on the default branch. The [qualification record](BOOTSTRAP.md#qualification-record) lists what ran on each host and what is still open. A product still qualifies its own release builds.

## Start here

Use Node 26.12.1 and pnpm 11.28.10. The inherited Linux CI matrix also targets Node 24.22.3. Match the runtime of the selected profile. Keep install scripts disabled.

```sh
pnpm install --frozen-lockfile --ignore-scripts --config.engine-strict=true --strict-peer-dependencies
pnpm build
pnpm frontend:check
pnpm web
```

The editor uses an in-memory store for one application session. A full reload or restart clears it. The document and unsaved draft survive navigation between the editor and Appearance within the same session. Press Enter in the title to save it. An Enter that confirms an input-method composition does not save, and a repeated Enter during a pending save is ignored. Try saving a title twice, entering an empty title, switching theme on either route, and editing in a narrow window. A failed or uncertain write requires reviewing the latest version before retrying; a conflict never silently overwrites the draft.

| Goal | Command | Result to inspect |
| --- | --- | --- |
| Change the palette | `pnpm tokens:build` and `pnpm tokens:check` | [DTCG color sources](tokens) generate a typed [theme map](apps/universal/src/theme/tokens.ts) through Style Dictionary. The generator uses the roles, color conversion and ten contrast pairs of [`@agent-teams/ui-theme`](https://github.com/agent-teams-ai/ui-foundation/blob/main/packages/theme/README.md): 4.5 for text, 3 for the focus indicator. |
| Add a brand | Add two palettes and one entry in [brands.json](tokens/brands.json), then `pnpm tokens:build` | The first entry is the default. No screen or component changes. The generator refuses duplicate brands, missing colors and palettes that no brand uses. |
| Single page app | `pnpm web:single` | Local assets under `apps/universal/dist/single`. Configure document fallback on a web server. |
| Static site | `pnpm web:static`, then `pnpm test:web:static` | HTML per generated route under `dist/static`. The test serves plain files, with a real 404 instead of an index fallback, and checks hydration. |
| Server target | `pnpm web:server`, then `pnpm test:web:server` | Client and server files under `dist/server`. The test runs them over HTTP through the `expo-server` Node adapter and checks HTML before JavaScript, 404, hydration and [the theme of each visitor](BOOTSTRAP.md#themes-in-server-rendered-pages) under concurrent requests. Production hosting and authenticated content need their own tests. |
| Real browsers | `pnpm exec playwright install chromium firefox webkit`, `pnpm web:single`, `pnpm test:web chromium firefox webkit` | Headless engines on loopback. Exercises revisions, Enter, validation, theme, browser Back and a 390px viewport. Composition input is driven in Chromium only. Without arguments each web test runs Chromium. The static and server tests accept the same names. |
| Mobile development | `pnpm build` then `pnpm --dir apps/universal start` | Works in Expo Go of the matching SDK or in a development client. [The native flow](tests/native/document-editor.yaml) repeats the session check through Maestro. See [mobile setup](BOOTSTRAP.md#desktop-and-mobile). |
| Desktop development | `pnpm desktop` with the matching Electron runtime available, `pnpm test:desktop` after a desktop build | Builds single and opens the local application. The test checks routes, the field name, theme, CSP and blocked navigation. Check [desktop setup](BOOTSTRAP.md#desktop-and-mobile) first. |
| Desktop package | `pnpm desktop:package /absolute/output`, then `pnpm test:desktop /absolute/output` | An unsigned application for the current system, and the same checks against that package. Signing, update and distribution belong to the product. |
| Complete source and consumer checks | `pnpm check` | Includes the original library and module scenarios plus frontend checks. Run browser and plugin qualifications separately. |

All hosts share the [application contract](packages/document-contracts/src/features/document/application/api.ts). [The root layout](apps/universal/app/_layout.tsx) creates the `DocumentApi` with the memory adapter and injects it into the editor session. To use another store, change that one line. Add each new component in a dedicated folder. Keep native and web variants together with their public props and tests. Change the renderer without moving persistence, authorization or network state into the presentation layer.

Use `TextField`, `Dialog` and `Button` of [`@agent-teams/ui-tamagui`](https://github.com/agent-teams-ai/ui-foundation/blob/main/packages/ui-tamagui/README.md) before writing a control, and Tamagui directly for layout and text. The desktop host uses [`@agent-teams/electron-shell`](https://github.com/agent-teams-ai/ui-foundation/blob/main/packages/electron-shell/README.md). See [shared UI packages](BOOTSTRAP.md#shared-ui-packages) for their source and updates.


## A small feature with independent consumers

| Package | Responsibility | Public entrypoints |
| --- | --- | --- |
| `@starter/document-contracts` | Application-owned API, storage port and typed results | `.` |
| `@starter/document` | Input validation and semantic use case, memory and Node file implementations of the port | `.`, `./memory`, `./node` |
| `@starter/document-gm-contracts` | Inert GM capability descriptors and types, independently usable without the implementation | `.` |
| `@starter/document-gm` | GM implementation entries, outer Host composition and optional LMU preparation adapter | `.`, `./host`, `./live` |

The ordinary API accepts a `DocumentStore` and exposes `read` and `rename`.
Neither its contract nor its portable behavior imports an ORM, Node or GM. A
consumer chooses the memory adapter, Node file adapter or its own implementation.
MikroORM belongs inside a selected PostgreSQL adapter when the project needs
PostgreSQL. Its entities, queries and transaction handles stay inside that adapter.

Separately installed consumers justify these package boundaries. Internal domain,
application and adapter folders stay inside one feature package. Get Modular
prepares explicit wiring before activation, the Host owns the borrowed store and
closes the activation scope. The static path demonstrates repeated construction;
the live path separately holds A work while B serves new calls.

The [owner document](docs/owners/starter.md),
[ADR-0001](docs/decisions/0001-portable-library-and-optional-composition.md) and
[FMS profile](architecture/feature-module-standard.json) and
[CMS profile](architecture/consumer-module-standard.json) describe these
boundaries and their accepted scope. This is the Universal SDK **Library** profile:
ordinary compilation, explicit exports and real installed archive consumers.

## Live modules and independently authored plugins

Choose the profile that matches the work:

| Profile | Starting point | Real check |
| --- | --- | --- |
| Ordinary portable feature | [Installed ordinary consumer](tests/consumers/plain.ts) | `pnpm test:packed` |
| Static GM Host | [Installed GM consumer](tests/consumers/gm.ts) | `pnpm demo memory 0 "Composed document"` |
| Live GM capability | [Host and resource exercise](tests/document-gm/live-document.test.ts), public `@starter/document-gm/live` | `pnpm test:live` |
| Independent Review/Quota author | [Editable plugin source](examples/plugin-author), [maintained EF author-kit guide](https://github.com/agent-teams-ai/extension-foundation/blob/main/packages/README.md#build-a-contract-only-review-author) | `pnpm test:plugin-author` |
| Project-owned plugin integration | The retained kit's editable `project/` and [EF project guide](https://github.com/agent-teams-ai/extension-foundation/blob/main/packages/README.md#start-a-project-owned-plugin-integration) | The same native author command qualifies its separate installed project-source journey |

The live adapter uses public `live-module-updates@0.4.0`, selected by the native
catalog and frozen lock with [exact release provenance](tests/fixtures/live-module-updates-provenance.json).
It returns LMU's existing preparation port. The Host uses LMU's
original authority, operation handles, publication observation, reconciliation
and close APIs. Its canonical state stays outside replaceable generations, the
test exercises held A work, useful B, incompatible-candidate refusal and exact
native resource release. This is a trusted cooperative, finite-work Node profile.

The plugin author writes ordinary TypeScript against a pure semantic contract.
The private EF kit checks and packs that source, verifies the resulting artifact
and invokes it through its installed GM/LMU Host. Its current contract is
receiver-free: export closures, ordinary functions or explicitly bound methods;
do not depend on an implicit `this`. The kit has its own frozen toolchain and
package cohort, isolated from the root's pnpm/LMU selection.
On Linux x64, provide existing absolute Node 26.12.1 and pnpm 11.20.0 executable
paths and an absent absolute output directory:

```sh
pnpm plugin:author --output /absolute/new-review-profile \
  --node /absolute/node26.12.1 --pnpm /absolute/pnpm11.20.0
```

The retained output contains `author/` (editable source and its contract-only
lock), `kit/` (isolated frozen tools/Host) and `result/` (archive and evidence).
`kit/project/` is the owner's editable project integration. The native journey
copies it into a separate install root and qualifies its real public EF/GM/Effect
imports and LMU 0.4.0 operation. The retained compiled TEST Host continues to use
its separate LMU 0.2.0 profile. The two locks and their evidence stay independent.
Pass `--source /absolute/my-author/src` to qualify another ordinary author source.
The runner installs the kit's pinned native tools unless `--tools` selects an
existing verified tool directory. The E2E command accepts those same tool paths
through `TEMPLATE_PLUGIN_NODE`, `TEMPLATE_PLUGIN_PNPM` and optional
`TEMPLATE_PLUGIN_TOOLS`, the kit and contract identities are retained in
[one provenance record](tests/fixtures/plugin-author/provenance.json).
Set `TEMPLATE_PLUGIN_EVIDENCE` to an absent absolute directory to retain the
positive artifact/receipt, the rejecting-control receipt and that provenance.
This exercise does not publish a stable product SPI or qualify hostile-code containment.

To begin a project Host, copy the original packet to an absent destination with
an existing parent. With the packet's selected Node and exact pnpm executable:

```sh
cp -R /absolute/new-review-profile/kit/project /absolute/new-plugin-host
cd /absolute/new-plugin-host
/absolute/pnpm11.20.0 install --frozen-lockfile --ignore-scripts --ignore-pnpmfile
/absolute/pnpm11.20.0 check
/absolute/pnpm11.20.0 build
```

Edit its ordinary `src/` and connect the project-owned selection, configuration,
state, authority and resource ports. The [retained packet's exact guide](https://github.com/agent-teams-ai/extension-foundation/blob/d05149a0074198504dd24edbc02f24c008098deb/fixtures/composed-review-consumer/README.md)
explains the graph actually supplied by this template. `check` and `build`
compile that source, its executed selected-plan/update/custody journey is recorded
separately by `test:plugin-author`. The selected packet contains independent
Review and Quota domains and a shared inert dependency. The native gate checks
sibling independence, old executable/declaration compatibility with a reissued
signed envelope, and the opt-in locked `strip-ansi-v1` dependency profile.
The default template author stays semantic-contract-only. For the optional
dependency profile use the retained kit's native `review-author.mjs` command with
`--dependency-profile strip-ansi-v1`, the exact owner guide owns its flags and
scope. Do not add another plugin coordinator or general npm loader.

The [current EF two-domain guide](https://github.com/agent-teams-ai/extension-foundation/blob/main/fixtures/composed-review-consumer/README.md#compose-independent-domains-in-one-project)
is a separate moving owner reference. EF #100 also has a provider-only PostgreSQL
reconstruction qualification, the template's Node journey does not establish
that production durability guarantee. See the
[cohort adoption plan](IMPLEMENTATION_PLAN.md#current-ef-multi-plugin-adoption--13-december-2026)
for source-bound evidence and delivery status.

The [owner guide](docs/owners/starter.md#use-the-complete-supported-lifecycle)
explains state, grants, effects, cancellation, resource custody and migrations.
Use the existing owner APIs when those concerns apply, a second updater or a
reduced facade would hide the operation and recovery contracts agents need.

## Native checks and tools

| Command | What it establishes |
| --- | --- |
| `pnpm check:changed` | The Foundation agent workflow selects the native route for changed files |
| `pnpm check:fast` | Generated token consistency and contrast, build, strict typing, formatting, FMS, coverage, typed lint and Docs authority |
| `pnpm test` | Shared store semantics, persistence/restart and actual GM preparation/activation |
| `pnpm test:packed` | Isolated archive installations, frozen locks, public declarations, runtime behavior and dependency closure |
| `pnpm test:live` | The actual GM/LMU live Host profile, retained work, refusal and native resource observations |
| `pnpm test:plugin-author` | The independent semantic author and exact private EF author-kit journey |
| `pnpm plugin:author --output PATH --node PATH --pnpm PATH` | Retain an editable independent author project, its isolated kit and newly executed artifact evidence |
| `pnpm test:boundaries` | Native source policy rejects forbidden portable/root imports and missing source/package ownership |
| `pnpm test:rename` | Native disposable copy, managed-asset refusal on enrolled sources and starter-only native scaffold and feature/library growth |
| `pnpm template:copy -- DESTINATION PROJECT_ID @scope/` | Native copy and baseline checks, retaining a permanent project without the disposable growth fixture |
| `pnpm check` / `pnpm sdk:check` | Complete ordinary source/consumer/copy route, the isolated plugin author gate is separate |
| `pnpm sdk:pack` | Clean compiler output and actual native package archives |
| `pnpm docs:find -- --text document` | Portable Docs discovery before reading or changing an owned document |
| `pnpm docs:protocol:check` | The fixed repository semantic Docs gate, hosted admission and enforcement require their own owner evidence |

Foundation, FMS, Stack, Docs and `node-or-bun` remain development dependencies.
Source policy v3 includes both production packages and root development tooling.
The plain consumer refuses Node and GM imports while it executes the installed
public entrypoints. A renamed copy does not replay the template's historical
scaffold plans or inherit its remote permissions.

## Maintain this starter

The [Central maintained starter guide](https://github.com/agent-teams-ai/.github/blob/main/docs/development/maintained-typescript-starter.md)
and [local maintenance route](BOOTSTRAP.md#maintaining-the-template) assign producer
impact reviews, released cohort updates and fresh consumer qualification. The
inherited Central Renovate preset owns routine dependency proposals, its reserved
Docs/Foundation cohort rules still require their owner qualification route.
Changes to shared components must review this template and link the outcome.

The [applicability record](BOOTSTRAP.md#architecture-and-applicability) and
[infrastructure selection guide](docs/owners/starter.md#select-infrastructure-at-its-real-boundary)
keep PostgreSQL/MikroORM, offline Sync, browser, Desktop and stronger execution
profiles explicit. Add the applicable adapter for a real feature and qualify its
actual target. The current Node and private author exercises remain bounded by
their own contracts and evidence.
