# TypeScript frontend template

Public starter for shared TypeScript applications. Start with a working Document editor, two brands and two color modes. The [implementation plan](IMPLEMENTATION_PLAN.md) records the architecture, release boundaries and remaining work. [Bootstrap](BOOTSTRAP.md) explains project creation and organization admission.

The hosted checks and organization admission pass on the default branch. The [qualification record](BOOTSTRAP.md#qualification-record) lists what ran on each host and what is still open. A product still qualifies its own release builds.

## Start here

Use Node 26.15.1 and pnpm 11.28.10. CI also runs the source checks on Node 24. Keep install scripts disabled.

```sh
pnpm install --frozen-lockfile --ignore-scripts --config.engine-strict=true --strict-peer-dependencies
pnpm build
pnpm frontend:check
pnpm web
```

The editor uses an in-memory store for one application session. A full reload or restart clears it. The document and unsaved draft survive navigation between the editor and Appearance within the same session. Press Enter in the title to save it. An Enter that confirms an input-method composition does not save, and a repeated Enter during a pending save is ignored. Try saving a title twice, entering an empty title, switching theme on either route, and editing in a narrow window. A failed or uncertain write requires reviewing the latest version before retrying; a conflict never silently overwrites the draft.

| Goal | Command | Result to inspect |
| --- | --- | --- |
| Change the palette | `pnpm tokens:build` and `pnpm tokens:check` | [DTCG color sources](tokens) generate a typed [theme map](apps/universal/src/theme/tokens.ts) through Style Dictionary. The generator uses the roles, color conversion and contrast pairs of [`@agent-teams/ui-theme`](https://github.com/agent-teams-ai/ui-foundation/blob/main/packages/theme/README.md): 4.5 for text, 3 for the focus indicator and the outline of a field. |
| Add a brand | Add two palettes and one entry in [brands.json](tokens/brands.json), then `pnpm tokens:build` | The first entry is the default. No screen or component changes. The generator refuses duplicate brands, missing colors and palettes that no brand uses. |
| Single page app | `pnpm web:single` | Local assets under `apps/universal/dist/single`. Configure document fallback on a web server. |
| Static site | `pnpm web:static`, then `pnpm test:web:static` | HTML per generated route under `dist/static`. The test serves plain files, with a real 404 instead of an index fallback, and checks hydration. |
| Server target | `pnpm web:server`, then `pnpm test:web:server` | Client and server files under `dist/server`. The test runs them over HTTP through the `expo-server` Node adapter and checks HTML before JavaScript, 404, hydration and [the theme of each visitor](BOOTSTRAP.md#themes-in-server-rendered-pages) under concurrent requests. Production hosting and authenticated content need their own tests. |
| Real browsers | `pnpm exec playwright install chromium firefox webkit`, `pnpm web:single`, `pnpm test:web chromium firefox webkit` | Headless engines on loopback. Exercises revisions, Enter, validation, theme, browser Back and a 390px viewport. Composition input is driven in Chromium only. Without arguments each web test runs Chromium. The static and server tests accept the same names. |
| Mobile development | `pnpm build` then `pnpm --dir apps/universal start` | Works in Expo Go of the matching SDK or in a development client. [The native flow](tests/native/document-editor.yaml) repeats the session check through Maestro. See [mobile setup](BOOTSTRAP.md#desktop-and-mobile). |
| Desktop development | `pnpm desktop` with the matching Electron runtime available, `pnpm test:desktop` after a desktop build | Builds single and opens the local application. The test checks routes, the field name, theme, CSP and blocked navigation. Check [desktop setup](BOOTSTRAP.md#desktop-and-mobile) first. |
| Desktop package | `pnpm desktop:package /absolute/output`, then `pnpm test:desktop /absolute/output` | An unsigned application for the current system, and the same checks against that package. Signing, update and distribution belong to the product. |
| Complete source and consumer checks | `pnpm check` | Includes the library scenarios plus frontend checks. Run the browser and desktop tests separately. |

All hosts share the [application contract](packages/document-contracts/src/features/document/application/api.ts). [The root layout](apps/universal/app/_layout.tsx) creates the `DocumentApi` with the memory adapter and injects it into the editor session. To use another store, change that one line. Add each new component in a dedicated folder. Keep native and web variants together with their public props and tests. Change the renderer without moving persistence, authorization or network state into the presentation layer.

Use `TextField`, `Dialog` and `Button` of [`@agent-teams/ui-tamagui`](https://github.com/agent-teams-ai/ui-foundation/blob/main/packages/ui-tamagui/README.md) before writing a control, and Tamagui directly for layout and text. The desktop host uses [`@agent-teams/electron-shell`](https://github.com/agent-teams-ai/ui-foundation/blob/main/packages/electron-shell/README.md). See [shared UI packages](BOOTSTRAP.md#shared-ui-packages) for their source and updates.


## A small feature with independent consumers

| Package | Responsibility | Public entrypoints |
| --- | --- | --- |
| `@starter/document-contracts` | Application-owned API, storage port and typed results | `.` |
| `@starter/document` | Input validation and semantic use case, memory and Node file implementations of the port | `.`, `./memory`, `./node` |

The ordinary API accepts a `DocumentStore` and exposes `read` and `rename`.
Neither its contract nor its portable behavior imports an ORM or Node. A
consumer chooses the memory adapter, Node file adapter or its own implementation.
MikroORM belongs inside a selected PostgreSQL adapter when the project needs
PostgreSQL. Its entities, queries and transaction handles stay inside that adapter.

Separately installed consumers justify these package boundaries. Internal domain,
application and adapter folders stay inside one feature package.

The [owner document](docs/owners/starter.md),
[ADR-0001](docs/decisions/0001-portable-library-and-optional-composition.md) and the
[FMS profile](architecture/feature-module-standard.json) describe these boundaries.
This is the Universal SDK **Library** profile: ordinary compilation, explicit exports
and real installed archive consumers.

Module composition, live updates and plugins are not part of this template. The
[backend template](https://github.com/agent-teams-ai/typescript-backend-template) shows
them, and [ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md) explains why.

## Native checks and tools

| Command | What it establishes |
| --- | --- |
| `pnpm check:changed` | The Foundation agent workflow selects the native route for changed files |
| `pnpm check:fast` | Generated token consistency and contrast, build, strict typing, formatting, FMS, coverage, typed lint and Docs authority |
| `pnpm test` | Shared store semantics, persistence and restart, the copy tools and the CI selection |
| `pnpm test:packed` | Isolated archive installations, frozen locks, public declarations, runtime behavior and dependency closure |
| `pnpm test:boundaries` | Native source policy rejects forbidden portable/root imports and missing source/package ownership |
| `pnpm test:rename` | Native disposable copy, managed-asset refusal on enrolled sources and starter-only native scaffold and feature/library growth |
| `pnpm template:copy -- DESTINATION PROJECT_ID @scope/` | Native copy and baseline checks, retaining a permanent project without the disposable growth fixture |
| `pnpm check` / `pnpm sdk:check` | Complete source, consumer and copy route |
| `pnpm sdk:pack` | Clean compiler output and actual native package archives |
| `pnpm docs:find -- --text document` | Portable Docs discovery before reading or changing an owned document |
| `pnpm docs:protocol:check` | The fixed repository semantic Docs gate, hosted admission and enforcement require their own owner evidence |

Foundation, FMS, Stack, Docs and `node-or-bun` remain development dependencies.
Source policy v3 includes both production packages and root development tooling.
The plain consumer refuses Node imports while it executes the installed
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
keep PostgreSQL/MikroORM, offline Sync and other platforms explicit. Add the applicable
adapter for a real feature and qualify its actual target.
