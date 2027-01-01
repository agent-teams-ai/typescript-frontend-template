# Frontend template and shared component plan

Delivery plan updated 29 December 2026. Start new work with [the required modular frontend](#required-modular-frontend). The [qualification record](BOOTSTRAP.md#qualification-record) distinguishes hosted results, local observations and open work. Existing product decisions belong to the product owners.

The canonical [modular frontend plan](docs/plans/modular-frontend.md) sequences
the synthetic Document work. [ADR-0004](docs/decisions/0004-modular-frontend-foundation.md)
accepts the owner's successor direction; implementation and qualification remain open.

## Decision to test

Keep the UI stack in [ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md).
ADR-0004 replaces its module, live-update and plugin exclusions and blanket
restart-only fallback. The existing implementation is the starting point, not
release qualification.

Use React, Expo Router, React Native, React Native Web and themed Tamagui components for ordinary cross-platform application screens. Use Style Dictionary at build time for a constrained DTCG color profile. Start with styled components. Use unstyled parts only where the design calls for them. Keep the optional compiler, beta native runtime and additional headless libraries outside the baseline. The default has a real dependency on React and on Tamagui styling. The reusable assets that survive a renderer replacement are application contracts, state transitions, design tokens, behavior fixtures and accessible interaction specifications.

Desktop reuses the SPA and adds a small Electron host built on `@agent-teams/electron-shell`. Public web deployment selects SPA, pre-rendered HTML or server output per build. A private UI can remain client-rendered within a broader public site. Native mobile uses the React Native renderer. A renderer or deployment adapter belongs at a composition edge. Changing the route mode must not change the business operation, identity or ownership of its state.

## Ownership for several products

| Owner | Keep there | Avoid |
| --- | --- | --- |
| [Central .github](https://github.com/agent-teams-ai/.github/blob/7657157ea89edd2dfc2ef858bd3764dce72d7f08/docs/architecture/ecosystem-vision.md) | Standards, release and conformance ownership, reusable workflows and repository admission | A private variant of an organization policy in each screen |
| [Engineering Foundation](https://github.com/agent-teams-ai/engineering-foundation) and its tool owners | Development tooling, package checks, topology, scaffolding, suppression controls, Docs and changed-file workflows | Shipping development tools in a renderer or portable library |
| [Backend template](https://github.com/agent-teams-ai/typescript-backend-template/tree/e2b7b45fd959da32a6dee8f30ea7cc781ed8660b) and this frontend template | Independent bootstraps, working examples, host-specific profiles and regression tests | Using one template as the other application's runtime dependency |
| [UI Foundation](https://github.com/agent-teams-ai/ui-foundation/blob/main/docs/architecture/vision.md) | Shared owner for neutral semantic roles, component contracts, behavior fixtures and optional qualified adapters. Consume independently through released entry points | Product routes, specialized editors, grants, storage, networking, signing or shared application state |
| [Agent Teams frontend](https://github.com/agent-teams-ai/agent-teams-frontend/blob/f23dab7b0a7c08d19ba19afb3fe67c885c522e80/docs/architecture/vision.md) | Workspace, permissions, editor, terminal, agent lifecycle, product-specific desktop and mobile behavior | Treating this product as a dependency of the next application |
| Each other consumer | Product domain, branding, navigation, data adapter, deployment and platform trust model | Generic APIs justified by only one screen |

Apply the organization's library-first rule to shared module-system concerns: place a concrete reusable contract or mechanism with its library owner from the start, keeping product orchestration, storage and policy in the Host. Name the operation, failure behavior, lifecycle, compatibility obligations and validation consumers. One real consumer can prove a narrow mechanism; a second independent consumer is required before claiming a general stable runtime SPI. Share vocabulary and conformance fixtures when the runtime semantics differ. Use the existing owner's installed-consumer and release route.


## Boundaries in the first vertical slice

1. The application's public `DocumentApi` receives commands with an expected revision and returns discriminated results. Business validation and concurrency rules live in the portable feature. Store implementations share the store contract tests. UI state includes draft text, pending status and a human-readable error. One application instance owns one editor session shared by its routes. Replacing the `DocumentApi` starts a new session with fresh command references. Cleanup revokes old entry points before another setup: captured commands cannot issue requests or reactivate a disposed model, and late replies cannot publish. Development Strict Mode setup/cleanup/setup uses a fresh model. An already dispatched write may still have reached its receiver; the product reconciles uncertain results and verifies current authority there.
2. `apps/universal/composition/createDocumentApi.ts` selects the adapter, and `apps/universal/app/_layout.tsx` creates the application API once per mount and injects it into screens. Source policy assigns those disjoint paths to `universal.composition`. Presentation and other route files consume `document.ports` and UI dependencies; they cannot import the adapter, implementation package or assembly helper. Register each new routing file under the presentation boundary and keep rejecting probes for both adapter and assembly imports. `src/components/ComponentName/` owns one component, props and optional `.web.tsx` and `.native.tsx` implementations. Use the platform suffix only when behavior requires it. Hooks can stay next to their feature. Separate a state hook when the state transition has an independent test or consumer. No new global service locator.
3. The example has one in-memory document per application instance. It already loads the initial snapshot, retries a failed read and asks before resolving a conflict or an unknown save result. A persistent editor also needs cancellation, external change notifications and durable drafts. Demonstrate those against a product adapter before advertising multi-user or offline capability.
4. The desktop process serves assets and controls window policy. Each privileged operation would need a narrow, typed, product-owned port, input validation, caller checks, cancellation and explicit grant lifetime. No unrestricted IPC, Node globals in the renderer, or shared plugin authority. A sensitive action needs a product-specific trusted confirmation path outside the UI library.
5. The development tooling describes app workspaces explicitly with FMS `applicationRoots`. FMS owns the two feature modules. Its v1.1 projection emits source roots for applications but only package roots for modules. [The local projection](scripts/quality-topology.ts) therefore also includes each declared application workspace in the Foundation manifest census. Regenerate with `pnpm quality:topology:write`, inspect the diff and validate it. Keep build output under `dist`. Exact Expo state/declaration and the owned app ignore-file exceptions are in the FMS profile, while the copy inventory excludes generated Expo state independently. Unknown files remain classified or rejected. Rejecting controls cover a Node builtin, adapter and assembly imports in presentation, plus removal or no-op replacement of required frontend command invocations. Add tests for each new privilege boundary.
6. Root tooling retains strict NodeNext checks. The token generator uses a separate strict bundler-resolution TS project for Style Dictionary's transitive declaration imports. Browser automation has its own DOM types. Use the local strict project with Expo-compatible options for the renderer and a Node/Electron project for the host. Keep declaration checking enabled for the host and the portable libraries. The renderer keeps the Expo SDK default for declaration checking explicitly. The pinned Central caller accepts it for this private application profile. [Compare full declarations on upgrades](BOOTSTRAP.md#central-admission-policy).

## What is shared

UI Foundation owns the shared UI. [ADR-0001](https://github.com/agent-teams-ai/ui-foundation/blob/main/docs/decisions/0001-tamagui-as-the-single-ui-base.md) selects Tamagui as the only UI base for web, desktop and mobile in all products, so this template adds no second UI library and no React DOM variant of a control. Its [plan](https://github.com/agent-teams-ai/ui-foundation/blob/main/docs/architecture/ui-packages-plan.md) owns the package APIs, the qualification matrix and the release order.

- `@agent-teams/ui-theme` owns the color roles, contrast pairs and DTCG conversion. The template owns brands, palettes, fonts and the theme choice.
- `@agent-teams/ui-tamagui` owns the text field, dialog and button with their keyboard, focus, input method and content policy behavior. A missing capability is fixed there, not in a local copy. The template uses the field and the button. It has no dialog yet, because no step of the example needs one.
- `@agent-teams/electron-shell` owns the desktop protocol, policy and window rules.
- Dense desktop screens remain unqualified for product workloads. Keep the DOM-row optimization deferred until representative Mac and product measurements justify it; the earlier experiment is not a general performance pass. Any measured renderer-specific row stays behind the same library API and is qualified for accessibility and platform behavior.

This template consumes released npm archives. [Shared UI packages](BOOTSTRAP.md#shared-ui-packages) identifies the installed `README.md`/`CHANGELOG.md`, exact-pair upgrade route and product-owned platform checks. Package usage examples must match the installed version. One Host owns renderer configuration and style installation per shared document; independently configured applications need separate documents until that integration is qualified.

## Required modular frontend

Owner direction, 29 December 2026. Every new project starts with Get Modular (GM), Live Module Updates (LMU) and an Extension Foundation (EF) contribution. Ship a working Document feature in the ordinary application. A build may turn off replacement or external admission. It must retain typed module selection, the built-in contribution and the same application contracts. These are implementation requirements. The [qualification record](BOOTSTRAP.md#qualification-record) describes only what has run.

**Execution order.** FE0 → FE1 → FE2 gives an editable document. Start FE3 and FE4 on those contracts in parallel, then join their results in FE5. Prepare the upgrade fixture in FE6 alongside FE1. Accept FE6 and FE7 on the integrated candidate. One owner edits each shared declaration, composition entry and lockfile. Reuse the existing qualification results where the tested implementation and inputs are unchanged. If a shared API is missing, give its owner the first failing case and continue the independent platform work.

### FE0. Reconcile the template rules

1. Compare the delivery base to frontend `37a137771214c6ca29c47f36c2b0b3226eee80ae`. Preserve the stack, UI boundaries, product identity and per-request behavior in [ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md). Record a successor in the decision index replacing its exclusions of modules, live updates and plugins and its blanket restart policy. Keep accepted ADR bytes intact. The [historical profiles](https://github.com/agent-teams-ai/typescript-frontend-template/blob/4a47934/IMPLEMENTATION_PLAN.md#complete-architecture-and-executable-profiles--12-december-2026) are comparison material only.
2. Reconcile `AGENTS.md`, [starter ownership](docs/owners/starter.md), README, [Bootstrap](BOOTSTRAP.md), decision index, copy inventory, architectural profiles and rejecting checks in the same delivery. Find and remove instructions that still enforce a blanket exclusion. Preserve presentation import bans, portable consumers and unrelated scope restrictions. Keep accurate per-platform qualification status throughout.
3. Compare [backend aa0986d](https://github.com/agent-teams-ai/typescript-backend-template/tree/aa0986d9dbd607d4b5b48627b1fd0e61228627d0), especially `packages/document-gm-contracts`, `packages/document-gm/src/composition/{document.root,live-document}.ts` and `examples/plugin-author`. Match the author's workflow and ownership rules. Never install the backend template into this app or copy its Node adapters. Inspect the actual exports, peer ranges and package identity in the lockfile. A private TEST cohort can unblock integration but cannot qualify a public starter.
4. Keep [FMS v1.1](https://github.com/agent-teams-ai/.github/blob/279e401def9aba5e47577b657f382ea12b3860df/docs/architecture/feature-module-standard/v1.1.md) via [the adopted profile](architecture/feature-module-standard.json). Independently compare any existing GM pin with [Consumer Module Standard](https://github.com/agent-teams-ai/get-modular/blob/1f16208af765a163af63b6076f3e923ed4aae30e/docs/architecture/common-assembly.md#consumer-module-standard) and current upstream. This baseline has no active GM adoption. Record the selected full commit, retained bytes, digest and reviewed differences. Do not silently follow main. Classify all new composition boundaries, include real enforcement in the ordinary check, and prove that an undeclared dependency fails. Keep adoption pending until the checks pass. Update shared guidance and rejecting tests at the library owner if shared semantics change.

#### Consumer Module Standard baseline

The selected upstream candidate is get-modular commit
`1f16208af765a163af63b6076f3e923ed4aae30e`, document
`docs/architecture/common-assembly.md#consumer-module-standard`, complete document
SHA-256 `71911b822e9de8ec3124bf53151429a84e48b39f999bcf390bbc75e898ae6f2f`.
On inspection, this commit is current upstream main. This starter has no accepted
consumer pin to migrate. Adoption remains pending until an accepted profile, retained
evidence and rejecting checks enforce the selected boundaries. The native Effect
adapter and optional lifecycle kernel must be evaluated against the actual Host.

#### Backend reference reviewed

Backend `aa0986d9dbd607d4b5b48627b1fd0e61228627d0` separates
`document-gm-contracts` from `document-gm`: the contract owns the Document and
Store capability descriptors, and the composition adapter declares a required
store slot and provides the portable document implementation. Its prepared root
selects the document entry and borrows the Host-owned store. Frontend integration
must retain this ownership while selecting its own platform adapters and lifecycle.
The backend template is reference material, not an application dependency.

### FE1. Assemble the existing Document slice

- Keep the feature slice under `packages/document/src/features/document`. Its domain validates titles and revisions, application owns the rename operation, and its adapters implement storage. Keep `DocumentApi`, `DocumentStore` and result unions in `packages/document-contracts/src/features/document/application/api.ts`. Keep React, Electron, GM, LMU and Effect out of these portable contracts. Do not generate a second domain or one package per layer.
- At independent composition boundaries use separate capability contracts and implementation packages following the backend pattern. Derive dependency types from declarations. Keep one descriptor per capability, one slot per dependency and one root selection per profile. Keep new application roots in the FMS profile, projections under the mapped application paths and helpers local. A named feature may grow sub-features only under the adopted FMS rules. No mandatory UI directory inside a portable package.
- Replace the direct memory-only construction in `apps/universal/composition/createDocumentApi.ts` with the selected GM composition. The Host owns one store per application session. Inject the application facade into `apps/universal/app/_layout.tsx` and `DocumentSession`. Keep construction that acquires resources out of render. Handle setup, pending, failed, retry, ready and teardown. A late setup result closes its own resources without replacing the active session. Isolate server requests, renderer windows and mobile sessions. Navigation within a session must keep the same owner.
- Run the existing store contract against the selected adapters. Prove normal save, conflicting revision, failed read and retry. Omit a required provider and then select two incompatible candidates. Both must fail before opening storage, with the consumer, slot, candidate and remedy visible. Run `pnpm quality:topology:write` only for changed topology, review its diff, then `pnpm architecture:check`, `pnpm test:boundaries` and `pnpm test:packed`. Verify a contracts-only consumer still installs independently.

The first draft uses `starter/document` and `starter/document-store` as fixed
GM identities. Independent applications currently run separate graphs; combining
two copies in one graph has not been qualified and can collide. Before accepting
the copy workflow, distinguish a genuinely shared capability identity from each
product's module and implementation identities, and test two independently
renamed copies together. Do not infer uniqueness from their npm package names.

The current static Document factory does not own resources or subscriptions.
The draft Host aborts its scope before draining calls, but cannot yet detach a
disposer-only subscription acquired inside an assembled module before that
drain. Do not generalize it to such modules: establish and test explicit
unsubscribe → drain → provider release with the shared lifecycle owner first.
The module graph's existing GM scope remains the one resource owner.

### FE2. Keep state and the screen consistent

1. Leave `apps/universal/src/components/DocumentEditorState` responsible for the draft and pending UI. Save through `DocumentApi.rename({ title, expectedRevision })`. Only the owner's successful compare-and-write can advance the confirmed revision. Resolve a conflict from the current snapshot. On uncertain completion read the outcome before another write. Never let a delayed result overwrite a newer draft.
2. A second view reads a named, immutable confirmed snapshot through a declared slot. Subscribe only when it must react. Give the subscriber its own resources and detach before drain. Closing the view must leave rename usable. Reopen it to read the latest value. No global bus, duplicate revision cache, resolver in React or command encoded as an event.

**Static candidate and remaining boundary.** The static GM session now owns a
confirmed observation store outside the Document module and exposes scoped views
through a required slot. Model tests cover two views, delayed replies, revision
conflicts and detachment on abort. The review buttons retain the revision shown
to the user; their React rendering and interaction still require hosted tests.
An unknown write blocks further writes in that session while preserving the
editable draft in memory. A read alone cannot establish that a late write has
settled: safe recovery across sessions needs an owning store's settlement or
idempotency contract. This is not yet implemented. The low-level LMU facade is
not wired to the confirmed owner; FE3 must supply one session-level owner and
the same views for either selected runtime without a second generation owner.
3. Keep the application facade stable through a live swap. A deliberate change of application identity creates a fresh editor session. Test both cases, a double mount, a delayed read after close and two simultaneous server requests using the existing `tests/document` and `apps/universal/tests` suites. Reuse `pnpm test:frontend-model`. Keep theme and navigation checks.

### FE3. Implement the LMU switch

Use two trusted, build-selected Document implementations A and B with the same port and distinguishable behavior in the fixture. Keep the store outside the generation. Use the supported LMU coordinator and one stable facade. The Host owns admission and physical cleanup. LMU closes each admitted generation scope once. A borrowed store survives replacement and closes only with its application. Start with plain GM in the renderer. In a supported resource-owning Host evaluate native `@get-modular/effect` with real interruption, release and late completion, and record the choice. Never install a second lifetime owner. For in-flight plugin work compare the [optional lifecycle kernel](https://github.com/agent-teams-ai/get-modular/blob/1f16208af765a163af63b6076f3e923ed4aae30e/packages/lifecycle-kernel/README.md) with the existing EF responsibilities before adopting any new dependency.

**Open integration question.** The installed `live-module-updates@0.6.0` exposes
an `UpdateAuthority` port and an IndexedDB/Web Locks browser adapter. Its package
declares Node engines and its public browser qualification describes Chromium and
Electron, not React Native/Hermes. The backend's in-memory authority is a test
fixture. Before wiring a production mobile Host, obtain the library owner's
supported process-local authority and mobile execution contract or qualify an
existing supported alternative. It must specify atomic publication and receipt
lookup, session ownership and recovery, and be tested on both mobile platforms.
Do not promote the backend fixture as production infrastructure. This question
does not establish that the portable runtime cannot run on Hermes.

The current Electron renderer uses `app://local/`, whereas the published LMU
browser-authority qualification used a stable HTTPS origin and persistent
partition. This does not prove `app://` fails. Qualify the actual scheme and
storage behavior, or agree a supported alternative with the shell owner and
explicitly migrate identity and existing data before changing origins.

An exploratory Node 26.15.1 run used `live-module-updates@0.6.0`, the actual
GM preparation adapter and the backend's finite TEST authority: an A rename
remained in flight while B published and saved, A then returned a revision
conflict, both generation finalizers ran once, and the borrowed store retained
B's value. This is not a production authority, browser or mobile qualification,
nor proof of the disabled policy. The installed adapter has separate tests for
late load, acquisition cleanup and both `NoScope` and resource-owning entries.

**Effect execution probe.** On macOS arm64 and Node 26.15.1, a disposable
installed-package Host using `@get-modular/effect@0.4.0`, Effect 4.2.2 and
Core/Assembly 0.9.0 acquired a real file, was interrupted during a deliberately
late acquisition, then released the descriptor exactly once. A native typed
construction failure also propagated. The reproducible probe and its limits are
retained in [draft PR #32](https://github.com/agent-teams-ai/typescript-frontend-template/pull/32).
This exercises Effect ownership, not the frontend, LMU integration or a mobile
runtime. Keep the simple renderer on Promise GM; select Effect only for a Host
that needs its typed failures or structured resource lifetime, with no parallel
owner for the same resource.

The optional `@get-modular/lifecycle-kernel` records generation leases but does
not perform asynchronous work or physical cleanup. LMU already owns generation
retention and retirement for the replacement path. Do not stack both as owners
of the same generation. Reconsider the kernel only for a distinct EF-owned
in-flight boundary that LMU does not already retain, after its owner defines the
authorization and cleanup contract.

The stable facade must capture the operation discriminant and command values
before dispatch, and verify that the returned discriminant matches the call.
Treat a refusal before provider entry separately from a failure after entry:
the latter can follow a successful write and must never trigger an automatic
retry. Reconcile an uncertain result through the owning Document contract.

When LMU is integrated, close its admission before closing any parent scope;
do not put generation scopes or the borrowed store below an ancestor whose
abort would terminate admitted work. Preserve the original close outcome,
check actual ownership release and use LMU's explicit cleanup retry. Replace
the draft static lifetime owner for that generation rather than layering a
second owner over it.

1. Select build capabilities in the composition root. Use separate decisions for local replacement and external plugin admission. A single product flag can disable all live replacement. OS, build and Host restrictions can narrow that choice. A persisted preference, URL or plugin cannot widen it. Provide one documented toggle, a visible current mode and an actionable typed refusal.
2. With replacement on, hold an authorized A read, edit an unsaved draft, publish B, issue a new call to B, then settle A. Observe the original caller's defined outcome, no stale UI write, no early resource release, one finalizer and no second store. Keep the draft and confirmed revision. Dispose twice and verify no duplicate cleanup. A rejected or failed candidate C leaves B active. Exercise rollback by activating a fresh approved generation, without reviving a revoked handle.
3. With replacement off, start the same feature through GM, invoke the same action and verify a refusal before candidate import, acquisition or storage writes. Keep the existing implementation working. Include a paired enabled run to detect an accidentally permanent off switch.

### FE4. Give an independent author one useful extension

Use a Document title review as the first point. Compare the backend's `title-finding.ts` and the actual EF author contract. The Document owner defines one input schema, result, ordering, unavailable behavior and display policy. Keep mandatory title validation and writes in Document. An optional advisory finding may disappear without blocking save. A plugin gets only the authorized value, never the store or Host services.

- Render a built-in review through the same feature contract. Select fixed contributors at composition. Let EF own dynamic admission, rows and revocation. Do not mutate a prepared static list. Keep the public point in the owner's contract. An independent author depends on this contract and supported author tools alone. Derive manifest and types with Kit, without hand-maintained revision tables. Keep implementation imports and access to GM in the Host.
- In a clean consumer pack and admit a real plugin A. Show its distinct finding. Deny a second request without granting a capability. An incompatible required schema must fail before execution. Replace A with compatible B under the enabled policy while A has pending work. Verify old actions are refused, stale results discarded, subscriptions released and B visible once. Disable B, retain built-in review and save. Verify denial under disabled policy separately.
- Keep executable loading, validated cross-process messages and permissions at the qualified Host boundary. Use EF's installed client and real asset delivery when a plugin owns a view. For this data-only finding the ordinary application renders the result. A data-only proof cannot qualify arbitrary plugin views. If a platform lacks an admitted EF host, keep a packaged contribution there and record the missing integration. No private replacement of EF, broad bridge, fake production loader or extra permission dialog in shared UI.

The published `@extension-foundation/core@0.2.0` matches inert contribution
metadata; it is not an executable plugin Host. The published
`@extension-foundation/node-artifact@0.2.0` targets trusted Node Hosts, and the
owner's release matrix identifies a Chromium TEST cohort rather than a
qualified mobile Host. At EF commit `0c300325`, `@extension-foundation/host`
and `@extension-foundation/kit` are private packages; neither is available from
the public npm registry. Request the supported, published author kit and Host
admission contract for the actual browser and mobile boundaries; do not present
metadata matching or a packaged built-in as proof of dynamic plugin execution.
The same EF source revision has core capability and UI exports absent from the
published `core@0.2.0` archive. Match the exact private cohort and archive bytes
for a TEST; a matching visible version is not evidence that its APIs match.
The current author API's `check` can refuse the operation, while `observe`
returns no finding and `add` is for a view or menu action. The requested
independent advisory findings need an owner-confirmed data-only collect route
or a narrow shared point with ordered contributions, isolated failures, schema
validation and generation-scoped revocation. Do not recast an advisory as a
blocking `check` merely to fit the current API.

### FE5. Prove the same journey on every target

In a fresh renamed copy, load a document, edit and save, navigate away and back, retain a newer draft during replacement, observe the authorized finding, reject an unauthorized contribution, disable the plugin, save again and close. Repeat the disabled-replacement path. Check the visible result, actual stored revision and final resource ownership. Keep test-only markers outside the production API. The first qualification can use a packaged module pair without remote code distribution.

| Target | Required exercise | Evidence still required for a release |
| --- | --- | --- |
| Web | Run `pnpm frontend:check`, `pnpm web:single` and `pnpm test:web`. Cover static and server outputs with their existing export and browser checks. Exercise Chromium, Firefox and WebKit, isolated requests and hydration. | Record build mode, real admission and enabled and disabled results. A server restart alone cannot prove an in-session swap. |
| Electron | Use the ordinary renderer, `apps/desktop/src/main.ts`, existing shell, `pnpm test:desktop:identity`, `pnpm test:desktop` and `pnpm desktop:package`. Close a window during a pending call, reopen and check storage identity, isolation and cleanup. | For each supported macOS, Windows and Linux distribution, verify its actual signing or release authentication, install the release artifact, launch it, update and roll back. Verify the same visible journey, profile and product data. Record any unavailable signing or device inputs separately. |
| iOS and Android development | Extend `tests/native/document-editor.yaml` on a development build. Use a packaged A/B pair with the switch enabled, then disabled. Exercise keyboard, navigation, background, resume and cleanup on each platform. | Record device, build and runtime outcome. A bundler refresh is insufficient. |
| iOS and Android release | Default to fixed GM composition with a built-in contribution. Exclude remote executable loaders and development switching paths from the shipped dependency graph and artifact. Prove runtime denial even with a forged preference. | Install the signed release build on a physical device of each OS. Save, navigate, resume, terminate and reopen. Confirm recovery according to the chosen storage contract and preserved product identity. Record real device evidence independently of exports or emulators. |

The current memory store offers session continuity only. For restart recovery select a product-owned persistent adapter behind the same port, test atomic revisions, isolated products and failure recovery on the relevant device. Do not report memory reset as durable recovery. Run `pnpm identity:build` and `pnpm release:identity` with product-owned release identifiers before signing. Never embed private signing material or use starter identifiers as a product. If signing or a physical device is unavailable, leave that row open, name the missing input and finish other targets.

Before treating the static GM composition as mobile-compatible, exercise
`createScope`, a resource `setup` and `close` on the actual Hermes runtime.
The installed `@get-modular/resources@0.3.0` uses `Promise.try` and
`Symbol.asyncDispose`, and the draft Host uses `Promise.withResolvers`. A
successful Metro export alone does not establish that the device provides the
required behavior. Record the runtime result and, if it fails, resolve
compatibility with the relevant owner before admission.

### FE6. Make the next fifty upgrades repeatable

1. Version shared UI, GM, LMU, EF and tool dependencies at their source. Use Renovate for versioned packages, compatible lock changes and reviewable PRs. Pin reusable Central workflows by reviewed revision. Keep product names, storage identities, platform grants, distribution and UI choices local. Share a deterministic migration or conformance check with Engineering Foundation or its existing tool owner when the same change crosses templates.
2. For copied files record a versioned migration with source range, target, owned paths, expected original structure, preview, explicit apply, check and reversal. Update only owned fields. A second application produces an empty diff. An edited target reports a conflict with its path and preserves local content. A failed apply restores the previous consistent set. Never regenerate an existing product from the starter.
3. On every starter release, use the existing qualification jobs for two independent fixtures. Create a clean project with `pnpm template:copy -- /absolute/existing-parent/my-project my-project @my-org/`. Upgrade a copy of the previous supported release with a changed screen, custom feature, branding and stored revision. Check the diff, second run, conflict, rollback, install and FE5 behavior. Verify both outside the source workspace with frozen dependencies, no workspace links, private registry access or organization account required for ordinary development.
4. Give a fresh author the public guide and a contract only. Add one independent contribution in the copied app. Record which files they changed. Reject duplicating point schemas, wiring inventories or touching an unrelated feature. Repeat with a second clean product before claiming general portability.

**Shared mutation candidate.** Engineering Foundation owns
`@agent-teams/repository-mutation`, which already has known-file plans,
preimage checks, receipts and recovery. It is a narrower reusable option than a
second frontend-owned transaction engine: template-specific version selection,
field ownership and conflict messages stay in the template, while the shared
kernel owns file effects and recovery. Its current README explicitly says apply
and recovery are unsupported on Windows. Do not claim a cross-platform migration
until the owner qualifies that path or a different existing mechanism. A thin
template-specific planner is roughly 100–300 lines before fixtures; the Windows
adapter and its qualification need a separate estimate from that owner.

### FE7. Accept only what actually ran

Run existing `pnpm check` on the integrated candidate, including packed, boundary, copy and rename checks. Run the target-specific paths and required CI on the actual delivery revisions. Use the [qualification record](BOOTSTRAP.md#qualification-record) for commit, package set, platform and mode, observed results, first failure, owner and recovery. Keep prior results scoped to their versions. A desktop export, simulated update, development device or unsigned artifact proves only its own step. Finish independent work when a platform is blocked. Do not mark the cross-platform template ready while a required platform, upgrade or release path is outstanding.

## Repository parity and rollout

The following order lets a maintainer repeat the adoption when either starter changes. Each row needs its own evidence. A local pass cannot stand in for a hosted policy.

| Stage | Required work and acceptance | State |
| --- | --- | --- |
| 1. Inventory | Compare the whole pinned backend tree, all root files, scripts, workspace catalog, package exports, lock, policy profiles and caller pins. Keep the same tool owners and archive hashes. | 33 of 37 command names preserved. The four commands for composition, live updates and plugins left with [ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md). Seven Docs commands select the portable profile. Full check also runs the frontend gate. |
| 2. Portable ownership | Use native Docs Init Plan/Apply. Keep owner IDs and decision history, all four agent routes, .github instructions, root license, Renovate, intents and governance. New receipts come from running the owner's tools. | Portable initialization applied with review of all 17 targets. Historical source plans remain [at origin](https://github.com/agent-teams-ai/typescript-backend-template/tree/e2b7b45fd959da32a6dee8f30ea7cc781ed8660b/plans). |
| 3. Feature core | Compile declarations, run strict checks and real installed contracts-only and plain consumers. Keep rejecting independent fixtures. | `pnpm check` exercises the graph, boundaries, rename and scaffold-growth paths. |
| 4. Hosts | Attach an Expo application and optional local desktop shell. Require theme consistency, lint, targeted TSX rejection, desktop routing and three web outputs. | Local results in [Bootstrap](BOOTSTRAP.md#qualification-record). Shipping requires per-platform evidence. |
| 5. Second consumer | Generate fresh IDs outside this tree. Test product/channel profiles, package output collisions, copy-after-development, raw brand inputs and a second feature with a separately installed library. | The regression routes are present. Record executed results on the delivery commit; source fixtures alone are not runtime or platform qualification. Repeat with consumer-owned features before library promotion. |
| 6. Platform qualification | Test overlay focus and cancellation, CSS/JS policy under a local origin, accessibility, lifecycle, native modules, process boundaries, update and rollback. Verify SSR using requests and real hydration. | Partly open. Chromium, Firefox and WebKit cover the three web outputs, with per-request themes in server pages. Expo Go covers one session on an iOS simulator and an Android emulator. The unsigned macOS package covers routes, CSP and process boundaries. Overlays, screen readers, native release builds, physical devices, signed packages, other desktop systems, update and rollback remain open. Record an explicit decision per renderer and component. |
| 7. Organization admission | Verify Central callers, exact Node lanes, current Docs cohort and managed identity, CI event coverage, settings, license, owners, branch and release rules. | Historical Linux results are in Bootstrap. The reviewed admission run at `4090baa8faedbcd5e4f10b85e449ac49a34dbdc6` returned `configured_not_qualified`; Central Docs role/admission remain `pending_classification`. Portable Docs checks do not establish managed enrollment. Review actual repository settings and release authority separately. |
| 8. Rollout | Apply the template to two independent clean applications. Compare behavior and extraction cost, retain versioned packages only where the two implementations agree, measure migration and rollback. | FE6 covers clean template copies and upgrade. Record independent product adoption separately. |

Existing copies adopt these changes through [the migration instructions](BOOTSTRAP.md#migrate-an-existing-copy), retaining their own state, release identity and lockfile. They are never regenerated in place.

### How to keep both templates aligned

Check [the maintained starter obligations](https://github.com/agent-teams-ai/.github/blob/main/docs/development/maintained-typescript-starter.md) on each producer change. Document the owner release, source SHA, consumer impact and unchanged rationale or adoption PR for each template. Review each new dependency against the actual lock and evidence. Regenerate owned artifacts through their tools. Compare against the pinned baseline with `git diff --no-index` in temporary directories, excluding generated installations and output. Review every removed file and changed script. Run each test from a fresh consumer. Never synchronize by overwriting product code.

Move repeated qualification machinery to the established tool owner when both starter implementations prove the same public need. Keep shared workflow logic in Central, module, live update and extension rules with their own libraries and UI behavior in UI Foundation. Distinguish runtime library releases, tool upgrades and one-time starter changes in the release note. The source template has no automatic upgrade rights over a consumer.
