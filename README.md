# TypeScript frontend template

Public starter for shared TypeScript applications. Start with a working Document editor, two brands and two color modes. The [implementation plan](IMPLEMENTATION_PLAN.md) records the broader architecture and release boundaries; the [modular frontend plan](docs/plans/modular-frontend.md) owns the FE0–FE7 work. [Bootstrap](BOOTSTRAP.md) explains project creation and organization admission.

The recorded admission run returned `configured_not_qualified`; managed Docs classification remains `pending_classification`. A green workflow does not establish qualification. The [qualification record](BOOTSTRAP.md#qualification-record) separates historical hosted checks, local observations and open work. Each product qualifies its own release builds.

## Start here

Use Node 26.15.1 and pnpm 11.29.1. CI also runs the source checks on Node 24. Keep install scripts disabled. Create the product before developing it; use a new absolute destination and a distinct workspace scope. [Bootstrap](BOOTSTRAP.md#starting-another-project) explains the copy guard and identity choices.

The copy command currently refuses to apply its Docs setup on Windows. Use a
qualified supported environment to create a project; do not treat the Windows
desktop runtime checks as proof that Windows project creation works.

```sh
pnpm install --frozen-lockfile --ignore-scripts --config.engine-strict=true --strict-peer-dependencies
pnpm template:copy -- /absolute/existing-parent/my-product my-product @my-product/
cd /absolute/existing-parent/my-product
pnpm build
pnpm frontend:check
pnpm web
```

Review `product-identity.json` in the copy and run `pnpm identity:build` after changing it. The generated name, product/channel profile and server preference namespace are independent of the palette. Web or native development can then run repeatedly without deleting Expo state before the source checks or another retained copy.

The editor uses an in-memory store for one application session. A full reload or restart clears it. The document and unsaved draft survive navigation between the editor and Appearance within the same session. Press Enter in the title to save it. An Enter that confirms an input-method composition does not save, and a repeated Enter during a pending save is ignored. Try saving a title twice, entering an empty title, switching theme on either route, and editing in a narrow window. A conflict requires review and never silently overwrites the draft. An uncertain write blocks further saves in that session: the draft remains editable in memory, but a read alone cannot prove the earlier write has settled. A durable product store needs an explicit settlement or idempotency contract for safe recovery.

| Goal | Command | Result to inspect |
| --- | --- | --- |
| Change the palette | `pnpm tokens:build` and `pnpm tokens:check` | [DTCG color sources](tokens) generate a typed [theme map](apps/universal/src/theme/tokens.ts) through Style Dictionary. The generator uses the roles, color conversion and contrast pairs of `@agent-teams/ui-theme` (read its installed `README.md`): 4.5 for text, 3 for the focus indicator and the outline of a field. |
| Add a brand | Add two palettes and one entry in [brands.json](tokens/brands.json), then `pnpm tokens:build` | The first entry is the default. Edit IDs, labels and palettes in `tokens/`, then regenerate; model and browser expectations read those raw inputs independently. The generator refuses duplicate brands, missing colors and unused palettes. |
| Single page app | `pnpm web:single` | Local assets under `apps/universal/dist/single`. Configure document fallback on a web server. |
| Static site | `pnpm web:static`, then `pnpm test:web:static` | HTML per generated route under `dist/static`. The test serves plain files, with a real 404 instead of an index fallback, and checks hydration. |
| Server target | `pnpm web:server`, then `pnpm test:web:server` | Client and server files under `dist/server`. The test runs them over HTTP through the `expo-server` Node adapter and checks HTML before JavaScript, 404, hydration and [the theme of each visitor](BOOTSTRAP.md#themes-in-server-rendered-pages) under concurrent requests. Production hosting and authenticated content need their own tests. |
| Real browsers | `pnpm exec playwright install chromium firefox webkit`, `pnpm web:single`, `pnpm test:web chromium firefox webkit` | Headless engines on loopback. Exercises revisions, Enter, validation, theme, browser Back and a 390px viewport. Composition input is driven in Chromium only. Without arguments each web test runs Chromium. The static and server tests accept the same names. |
| Mobile development | `pnpm build` then `pnpm --dir apps/universal start` | Works in Expo Go of the matching SDK or in a development client. [The native flow](tests/native/document-editor.yaml) repeats the session check through Maestro. See [mobile setup](BOOTSTRAP.md#desktop-and-mobile). |
| Desktop development | `pnpm desktop` with the matching Electron runtime available, `pnpm test:desktop` after a desktop build | Builds a separate desktop export under `apps/universal/dist/desktop` and opens the local application. The test checks routes, the field name, theme, CSP and blocked navigation. Check [desktop setup](BOOTSTRAP.md#desktop-and-mobile) first. |
| Desktop package | `pnpm desktop:package /absolute/output`, then `pnpm test:desktop /absolute/output` | An unsigned application for the current system, and the same checks against that package. Signing, update and distribution belong to the product. |
| Complete source and consumer checks | `pnpm check` | Includes the library scenarios plus frontend checks. Run the browser and desktop tests separately. |

All hosts share the [application contract](packages/document-contracts/src/features/document/application/api.ts). [Application composition](apps/universal/composition/createDocumentApi.ts) selects the memory adapter, and [the root layout](apps/universal/app/_layout.tsx) creates and injects its `DocumentApi` once per mount. Change the adapter in composition. Screens and other routing files may use the contract but cannot import the adapter or assembly function. Add each new component in a dedicated folder. Keep native and web variants together with their public props and tests. Change the renderer without moving persistence, authorization or network state into the presentation layer.

The application owner serializes session mounts and retains incomplete cleanup
across unmounts. A new session waits until explicit cleanup recovery succeeds;
the UI exposes a retry without displaying underlying error details.

Use `TextField`, `Dialog` and `Button` of `@agent-teams/ui-tamagui` before writing a control, and Tamagui directly for layout and text. The desktop host uses `@agent-teams/electron-shell`. Read each installed package's `README.md` and `CHANGELOG.md` for the selected version. See [shared UI packages](BOOTSTRAP.md#shared-ui-packages) for their source and updates.


## A small feature with independent consumers

| Package | Responsibility | Public entrypoints |
| --- | --- | --- |
| `@starter/document-contracts` | Application-owned API, storage port and typed results | `.` |
| `@starter/document` | Input validation and semantic use case, memory and Node file implementations of the port | `.`, `./memory`, `./node` |
| `@starter/document-gm-contracts` | Typed Get Modular capability descriptors | `.` |
| `@starter/document-gm` | Static composition, optional live preparation and test support | `.`, `./live`, `./testing` |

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

The default app selects its Document through a static Get Modular composition.
Its session exposes the same update port in disabled mode: a replacement
request returns `replacement-disabled` without loading the live Host. Document
reads and writes remain available. The ordinary screen shows that replacement
is disabled for this build.
Experimental development-channel web (`pnpm web:live`) and desktop
(`pnpm desktop:live`) builds connect
the live session and two build-approved Document generations. Each requires an explicit create or open
choice for its browser journal; document contents remain in memory. Recovery of
an unknown update across a full reload is not yet qualified, so this mode is not
ready for product use. The app does not yet admit plugins. Follow the [modular
frontend plan](docs/plans/modular-frontend.md) for integration,
upgrade and platform qualification still required.

The journal requires persistent browser storage on HTTPS, localhost, or the
explicit desktop development origin. If the
browser reports that persistence is unavailable, use **Request persistent
storage** and then open the existing journal again. The browser may deny the
request without a prompt; in that case the app will not create a replacement
journal. Browser persistence protects the update journal, not the in-memory
document. Do not delete or recreate the journal to resolve an unknown outcome.

After an update commits, the experimental memory Host asks LMU to perform a
read-only adoption probe and shows which generation answered. A committed
receipt and an observed read are separate facts: a failed or superseded probe
does not undo the publication. A product replacing the memory store must
qualify its read as safe before enabling this probe; a read may have effects
in a different adapter.

The experimental live session keeps confirmed state outside LMU generations and
retains its close result and any cleanup debt. Its caller must supply a trusted
runtime whose initial generation has already been admitted; the session itself
does not admit that initial generation. Tests use a synthetic authority. They do
not qualify a mobile authority, an Electron origin or production plugin admission.
The separate build-gated web TEST Host exercises browser authority create, attach,
close and reopen independently of the experimental application path above. Its
Document browser orchestration accepts only trusted build-owned identity,
admission callbacks and adapters. Production policy, journal recovery and the
platform-specific build boundary remain to be qualified.

## Native checks and tools

| Command | What it establishes |
| --- | --- |
| `pnpm check:changed` | The Foundation agent workflow selects the native route for changed files |
| `pnpm check:fast` | Generated token consistency and contrast, build, strict typing, formatting, FMS, coverage, typed lint and Docs authority |
| `pnpm typecheck:minimum` / `pnpm typecheck:declared` | After `pnpm build`, check the live Document declaration and alternate entries with Stack Toolchain's pinned TypeScript 7.0.2 and the project's pinned 7.1.2, respectively. Both run in `check:fast`. |
| `pnpm test` | Shared store semantics, persistence and restart, the copy tools and the CI selection |
| `pnpm test:lmu:browser chromium` | After `pnpm build` and Playwright browser installation, exercises the browser authority and generation custody in a test fixture. It does not qualify the app, plugins or mobile. |
| `pnpm test:packed` | Stack `consumer:check` over the profiles in `toolchain.config.json`, then frozen online/offline replay, the portable runtime tripwire and the contract variance rejection |
| `pnpm test:boundaries` | Native source policy rejects forbidden portable/root imports, presentation-to-adapter or assembly imports, missing source/package ownership and no-op frontend checks |
| `pnpm test:rename` | Native disposable copy, managed-asset refusal on enrolled sources and starter-only native scaffold and feature/library growth |
| `pnpm identity:build` / `pnpm identity:check` | Generate/check the UI projection and desktop identity from `product-identity.json` |
| `pnpm release:identity` | Refuse development channel, starter ID and sample publisher identifiers before a product release |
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
inherited Central Renovate preset lists routine updates in the Dependency Dashboard;
new routine proposals require an explicit dashboard request. Its reserved
Docs/Foundation cohort rules still require their owner qualification route.
Changes to shared components must review this template and link the outcome.

The [applicability record](BOOTSTRAP.md#architecture-and-applicability) and
[infrastructure selection guide](docs/owners/starter.md#select-infrastructure-at-its-real-boundary)
keep PostgreSQL/MikroORM, offline Sync and other platforms explicit. Add the applicable
adapter for a real feature and qualify its actual target.
