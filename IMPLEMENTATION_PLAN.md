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

The canonical plan owns the execution order, acceptance cases and current candidate limitations. The links below preserve the earlier section anchors without maintaining a second copy of the work cards.

### FE0. Reconcile the template rules

See [FE0. Reconcile the template rules](docs/plans/modular-frontend.md#fe0-reconcile-the-template-rules).

#### Consumer Module Standard baseline

See the [selected standard and adoption status](docs/plans/modular-frontend.md#consumer-module-standard-baseline).

#### Backend reference reviewed

See the [reviewed portable ownership reference](docs/plans/modular-frontend.md#backend-reference-reviewed).

### FE1. Assemble the existing Document slice

See [FE1. Assemble the existing Document slice](docs/plans/modular-frontend.md#fe1-assemble-the-existing-document-slice).

### FE2. Keep state and the screen consistent

See [FE2. Keep state and the screen consistent](docs/plans/modular-frontend.md#fe2-keep-state-and-the-screen-consistent).

### FE3. Implement the LMU switch

See [FE3. Implement the LMU switch](docs/plans/modular-frontend.md#fe3-implement-the-lmu-switch).

### FE4. Give an independent author one useful extension

See [FE4. Give an independent author one useful extension](docs/plans/modular-frontend.md#fe4-give-an-independent-author-one-useful-extension).

### FE5. Prove the same journey on every target

See [FE5. Prove the same journey on every target](docs/plans/modular-frontend.md#fe5-prove-the-same-journey-on-every-target).

### FE6. Make the next fifty upgrades repeatable

See [FE6. Make the next fifty upgrades repeatable](docs/plans/modular-frontend.md#fe6-make-the-next-fifty-upgrades-repeatable).

### FE7. Accept only what actually ran

See [FE7. Accept only what actually ran](docs/plans/modular-frontend.md#fe7-accept-only-what-actually-ran).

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
