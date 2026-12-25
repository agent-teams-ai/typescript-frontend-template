# Frontend template and shared component plan

Design and executable template, updated 25 December 2026. The [qualification record](BOOTSTRAP.md#qualification-record) distinguishes hosted results, local observations and open work. Existing product decisions belong to the product owners.

## Decision to test

The accepted stack and scope are in [ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md). This section explains how the template applies them.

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

One consumer starts in its product. Before creating a library, name the other independent consumer, the public operation, outputs, failure behavior, lifecycle, compatibility obligations and owner. If only the vocabulary and tests coincide, share those first. Publish independently versioned artifacts through the existing owner only after a clean installed-consumer exercise and explicit release approval.


## Boundaries in the first vertical slice

1. The application's public `DocumentApi` receives commands with an expected revision and returns discriminated results. Business validation and concurrency rules live in the portable feature. Store implementations share the store contract tests. UI state includes draft text, pending status and a human-readable error. One application instance owns one editor session shared by its routes. Replacing the `DocumentApi` starts a new session, and late results of the previous one are ignored.
2. The root layout in `apps/universal/app` creates the feature with its adapter and injects it into the screens. `src/components/ComponentName/` owns one component, props and optional `.web.tsx` and `.native.tsx` implementations. Use the platform suffix only when behavior requires it. Hooks can stay next to their feature. Separate a state hook when the state transition has an independent test or consumer. No new global service locator.
3. The example has one in-memory document per application instance. It already loads the initial snapshot, retries a failed read and asks before resolving a conflict or an unknown save result. A persistent editor also needs cancellation, external change notifications and durable drafts. Demonstrate those against a product adapter before advertising multi-user or offline capability.
4. The desktop process serves assets and controls window policy. Each privileged operation would need a narrow, typed, product-owned port, input validation, caller checks, cancellation and explicit grant lifetime. No unrestricted IPC, Node globals in the renderer, or shared plugin authority. A sensitive action needs a product-specific trusted confirmation path outside the UI library.
5. The development tooling describes app workspaces explicitly with FMS `applicationRoots`. FMS owns the two feature modules. Its v1.1 projection emits source roots for applications but only package roots for modules. [The local projection](scripts/quality-topology.ts) therefore also includes each declared application workspace in the Foundation manifest census. Regenerate with `pnpm quality:topology:write`, inspect the diff and validate it. Keep generated output under `dist`. The rejecting control imports a Node builtin from an otherwise valid TSX location. Add tests for each new privilege boundary.
6. Root tooling retains strict NodeNext checks. The token generator uses a separate strict bundler-resolution TS project for Style Dictionary's transitive declaration imports. Browser automation has its own DOM types. Use the local strict project with Expo-compatible options for the renderer and a Node/Electron project for the host. Keep declaration checking enabled for the host and the portable libraries. The renderer keeps the Expo SDK default for declaration checking explicitly. The pinned Central caller accepts it for this private application profile. [Compare full declarations on upgrades](BOOTSTRAP.md#central-admission-policy).

## What is shared

UI Foundation owns the shared UI. [ADR-0001](https://github.com/agent-teams-ai/ui-foundation/blob/main/docs/decisions/0001-tamagui-as-the-single-ui-base.md) selects Tamagui as the only UI base for web, desktop and mobile in all products, so this template adds no second UI library and no React DOM variant of a control. Its [plan](https://github.com/agent-teams-ai/ui-foundation/blob/main/docs/architecture/ui-packages-plan.md) owns the package APIs, the qualification matrix and the release order.

- `@agent-teams/ui-theme` owns the color roles, contrast pairs and DTCG conversion. The template owns brands, palettes, fonts and the theme choice.
- `@agent-teams/ui-tamagui` owns the text field, dialog and button with their keyboard, focus, input method and content policy behavior. A missing capability is fixed there, not in a local copy. The template uses the field and the button. It has no dialog yet, because no step of the example needs one.
- `@agent-teams/electron-shell` owns the desktop protocol, policy and window rules.
- Dense desktop screens are not proven on Tamagui yet. UI Foundation [measures them](https://github.com/agent-teams-ai/ui-foundation/blob/main/docs/architecture/ui-packages-plan.md#dense-screen-measurement) and gives an element over the limit a DOM web part inside the same library.

This template is the first real consumer of these packages. [Shared UI packages](BOOTSTRAP.md#shared-ui-packages) describes their current source and the step to the npm versions.

## Removed profiles

Module composition, the live update profile and the plugin author kit left this template on 25 December 2026 by [ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md). The [backend template](https://github.com/agent-teams-ai/typescript-backend-template) keeps them. Their last frontend state and qualification history are at [`4a47934`](https://github.com/agent-teams-ai/typescript-frontend-template/blob/4a47934/IMPLEMENTATION_PLAN.md#complete-architecture-and-executable-profiles--12-december-2026).

## Repository parity and rollout

The following order lets a maintainer repeat the adoption when either starter changes. Each row needs its own evidence. A local pass cannot stand in for a hosted policy.

| Stage | Required work and acceptance | State |
| --- | --- | --- |
| 1. Inventory | Compare the whole pinned backend tree, all root files, scripts, workspace catalog, package exports, lock, policy profiles and caller pins. Keep the same tool owners and archive hashes. | 33 of 37 command names preserved. The four commands for composition, live updates and plugins left with [ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md). Seven Docs commands select the portable profile. Full check also runs the frontend gate. |
| 2. Portable ownership | Use native Docs Init Plan/Apply. Keep owner IDs and decision history, all four agent routes, .github instructions, root license, Renovate, intents and governance. New receipts come from running the owner's tools. | Portable initialization applied with review of all 17 targets. Historical source plans remain [at origin](https://github.com/agent-teams-ai/typescript-backend-template/tree/e2b7b45fd959da32a6dee8f30ea7cc781ed8660b/plans). |
| 3. Feature core | Compile declarations, run strict checks and real installed contracts-only and plain consumers. Keep rejecting independent fixtures. | `pnpm check` exercises the graph, boundaries, rename and scaffold-growth paths. |
| 4. Hosts | Attach an Expo application and optional local desktop shell. Require theme consistency, lint, targeted TSX rejection, desktop routing and three web outputs. | Local results in [Bootstrap](BOOTSTRAP.md#qualification-record). Shipping requires per-platform evidence. |
| 5. Second consumer | Generate fresh IDs outside this tree. Test name collisions, path safety, immutable authority, lock replay, token consistency and a second feature with a separately installed library. | Covered by the disposable qualification and regression fixtures. Repeat with consumer-owned features before library promotion. |
| 6. Platform qualification | Test overlay focus and cancellation, CSS/JS policy under a local origin, accessibility, lifecycle, native modules, process boundaries, update and rollback. Verify SSR using requests and real hydration. | Partly open. Chromium, Firefox and WebKit cover the three web outputs, with per-request themes in server pages. Expo Go covers one session on an iOS simulator and an Android emulator. The unsigned macOS package covers routes, CSP and process boundaries. Overlays, screen readers, native release builds, physical devices, signed packages, other desktop systems, update and rollback remain open. Record an explicit decision per renderer and component. |
| 7. Organization admission | Verify Central callers, exact Node lanes, current Docs cohort and managed identity, CI event coverage, settings, license, owners, branch and release rules. | The repository is public. The Linux lanes and admission pass at `67e2b9b` with the Central caller at `d96d1203`. The default branch requires a pull request and passing checks. Managed Docs identity and release rules remain open. |
| 8. Rollout | Apply the template to two independent clean applications. Compare behavior and extraction cost, retain versioned packages only where the two implementations agree, measure migration and rollback. | Future product decision. |

### How to keep both templates aligned

Check [the maintained starter obligations](https://github.com/agent-teams-ai/.github/blob/main/docs/development/maintained-typescript-starter.md) on each producer change. Document the owner release, source SHA, consumer impact and unchanged rationale or adoption PR for each template. Review each new dependency against the actual lock and evidence. Regenerate owned artifacts through their tools. Compare against the pinned baseline with `git diff --no-index` in temporary directories, excluding generated installations and output. Review every removed file and changed script. Run each test from a fresh consumer. Never synchronize by overwriting product code.

Move repeated qualification machinery to the established tool owner when both starter implementations prove the same public need. Keep shared workflow logic in Central, module, live update and extension rules with their own libraries and UI behavior in UI Foundation. Distinguish runtime library releases, tool upgrades and one-time starter changes in the release note. The source template has no automatic upgrade rights over a consumer.
