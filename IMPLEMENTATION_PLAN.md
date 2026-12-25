# Frontend template and shared component plan

Design and executable template, updated 25 December 2026. The [qualification record](BOOTSTRAP.md#qualification-record) distinguishes hosted results, local observations and open work. Existing product decisions belong to the product owners.

## Decision to test

Use React, Expo Router, React Native, React Native Web and themed Tamagui components for ordinary cross-platform application screens. Use Style Dictionary at build time for a constrained DTCG color profile. Start with styled components. Use unstyled parts only where the design calls for them. Keep the optional compiler, beta native runtime and additional headless libraries outside the baseline. The default has a real dependency on React and on Tamagui styling. The reusable assets that survive a renderer replacement are application contracts, state transitions, design tokens, behavior fixtures and accessible interaction specifications.

Desktop reuses the SPA and adds a small Electron host. Public web deployment selects SPA, pre-rendered HTML or server output per build. A private UI can remain client-rendered within a broader public site. Native mobile uses the React Native renderer. A renderer or deployment adapter belongs at a composition edge. Changing the route mode must not change the business operation, identity or ownership of its state.

## Ownership for several products

| Owner | Keep there | Avoid |
| --- | --- | --- |
| [Central .github](https://github.com/agent-teams-ai/.github/blob/7657157ea89edd2dfc2ef858bd3764dce72d7f08/docs/architecture/ecosystem-vision.md) | Standards, release and conformance ownership, reusable workflows and repository admission | A private variant of an organization policy in each screen |
| [Engineering Foundation](https://github.com/agent-teams-ai/engineering-foundation) and its tool owners | Development tooling, package checks, topology, scaffolding, suppression controls, Docs and changed-file workflows | Shipping development tools in a renderer or portable library |
| [Backend template](https://github.com/agent-teams-ai/typescript-backend-template/tree/e2b7b45fd959da32a6dee8f30ea7cc781ed8660b) and this frontend template | Independent bootstraps, working examples, host-specific profiles and regression tests | Using one template as the other application's runtime dependency |
| [UI Foundation](https://github.com/agent-teams-ai/ui-foundation/blob/b33fc9ce6f3fb1b6702119235e8dbd22a300683f/docs/architecture/vision.md) | Shared owner for neutral semantic roles, component contracts, behavior fixtures and optional qualified adapters. Consume independently through released entry points | Product routes, specialized editors, grants, storage, networking, signing or shared application state |
| [Agent Teams frontend](https://github.com/agent-teams-ai/agent-teams-frontend/blob/f23dab7b0a7c08d19ba19afb3fe67c885c522e80/docs/architecture/vision.md) | Workspace, permissions, editor, terminal, agent lifecycle, product-specific desktop and mobile behavior | Treating this product as a dependency of the next application |
| Each other consumer | Product domain, branding, navigation, data adapter, deployment and platform trust model | Generic APIs justified by only one screen |

One consumer starts in its product. Before creating a library, name the other independent consumer, the public operation, outputs, failure behavior, lifecycle, compatibility obligations and owner. If only the vocabulary and tests coincide, share those first. Publish independently versioned artifacts through the existing owner only after a clean installed-consumer exercise and explicit release approval.


## Boundaries in the first vertical slice

1. The application's public `DocumentApi` receives commands with an expected revision and returns discriminated results. Business validation and concurrency rules live in the portable feature. Store implementations share the store contract tests. UI state includes draft text, pending status and a human-readable error. One application instance owns one editor session shared by its routes. Replacing the `DocumentApi` starts a new session, and late results of the previous one are ignored.
2. `apps/universal/app` wires an adapter to a feature. `src/components/ComponentName/` owns one component, props and optional `.web.tsx` and `.native.tsx` implementations. Use the platform suffix only when behavior requires it. Hooks can stay next to their feature. Separate a state hook when the state transition has an independent test or consumer. No new global service locator.
3. The example has one in-memory document per application instance. It already loads the initial snapshot, retries a failed read and asks before resolving a conflict or an unknown save result. A persistent editor also needs cancellation, external change notifications and durable drafts. Demonstrate those against a product adapter before advertising multi-user or offline capability.
4. The desktop process serves assets and controls window policy. Each privileged operation would need a narrow, typed, product-owned port, input validation, caller checks, cancellation and explicit grant lifetime. No unrestricted IPC, Node globals in the renderer, or shared plugin authority. A sensitive action needs a product-specific trusted confirmation path outside the UI library.
5. The development tooling describes app workspaces explicitly with FMS `applicationRoots`. FMS owns the four feature modules. Its v1.1 projection emits source roots for applications but only package roots for modules. [The local projection](scripts/quality-topology.ts) therefore also includes each declared application workspace in the Foundation manifest census. Regenerate with `pnpm quality:topology:write`, inspect the diff and validate it. Keep generated output under `dist`. The rejecting control imports a Node builtin from an otherwise valid TSX location. Add tests for each new privilege boundary.
6. Root tooling retains strict NodeNext checks. The token generator uses a separate strict bundler-resolution TS project for Style Dictionary's transitive declaration imports. Browser automation has its own DOM types. Use the local strict project with Expo-compatible options for the renderer and a Node/Electron project for the host. Keep declaration checking enabled for the host and the portable libraries. The renderer keeps the Expo SDK default for declaration checking explicitly. The pinned Central caller accepts it for this private application profile. [Compare full declarations on upgrades](BOOTSTRAP.md#central-admission-policy).

## What may become shared

The [existing UI Foundation plan](https://github.com/agent-teams-ai/ui-foundation/blob/b33fc9ce6f3fb1b6702119235e8dbd22a300683f/docs/research/ui-foundation-plan.md) explores a DOM-oriented combobox with separate consumption evidence. Reuse its experimental method, including cancellation and late results. A DOM experiment is insufficient evidence for native widgets. Recheck licensing, package ownership, publication and supported targets before adopting any artifact.

- Start with color roles, spacing, typography and state names. The initial code demonstrates only colors. Test brand independently from appearance, then system mode, contrast, motion and density. Assign each product its brand and fonts. Guard against theme/context duplication, font changes, dynamic type, RTL and loss of focus. Include forced colors and reduced motion.
- For the first promotion test select a field with validation and one overlay. Publish nothing during the test. Pack a single candidate, install it in isolated synthetic consumers, exercise both API and appearance, upgrade and roll back. Keep React and the renderer as compatible peers only in the adapter that needs them. The independent state contract should work without a DOM. Do not require a wrapper around every Tamagui primitive.
- A dense workspace may benefit from React DOM-specific terminal, editor and grid packages. [The product investigation](https://github.com/agent-teams-ai/agent-teams-frontend/blob/f23dab7b0a7c08d19ba19afb3fe67c885c522e80/docs/research/cross-platform-headless-architecture.md) keeps that option open. Evaluate keyboard, drag/drop, IME, accessibility and large data on the target host. Keep platform-specific affordances. A common model or token set can still be a useful shared result.
- If Tamagui fails one critical overlay on web, compare a local Base UI or Ark UI implementation against the same keyboard, focus, CSP and accessibility checks. If a minimal Expo/RNW control fails first, fix or replace that host layer before comparing widgets. Native variants can share controlled selection semantics without porting DOM behavior. Avoid a second full styling system without an identified use case.


## Complete architecture and executable profiles — 12 December 2026

This heading preserves the navigation of the two adopted example decisions. Read the [source plan at the selected revision](https://github.com/agent-teams-ai/typescript-backend-template/blob/e2b7b45fd959da32a6dee8f30ea7cc781ed8660b/IMPLEMENTATION_PLAN.md#complete-architecture-and-executable-profiles--12-december-2026) for the original history. Keep [ADR-0001](docs/decisions/0001-portable-library-and-optional-composition.md) and [ADR-0002](docs/decisions/0002-explicit-module-contracts-and-qualified-live-and-plugin-profiles.md) scoped to the example. A browser, mobile or desktop production host requires an explicit decision for that target.

| Responsibility | Working mechanism | Owner boundary |
| --- | --- | --- |
| Feature or separate library | [FMS adoption](architecture/feature-module-standard.json), per-feature public surface and explicit graph | Extract a library for independent installation or ownership. Keep small features together until a separate lifecycle is needed. |
| Composition | [CMS adoption](architecture/consumer-module-standard.json), GM contracts, static assembly, Host sample and rejecting tests | One owner of wiring, policies, state and resources. The screen has a direct typed input. |
| Live replacement | [LMU profile](tests/document-gm/live-document.test.ts) and [provenance](tests/fixtures/live-module-updates-provenance.json) | Operation, receipts, reconciliation, pending work and shutdown belong to the Host. Never grant a replacement authority over durable user intent by loading its UI. |
| Extension | [Plugin author](examples/plugin-author), real private kit, frozen standalone installation and [negative tests](tests/plugin-author.e2e.ts) | A semantic author may supply behavior to declared points. Product policy owns selection and authority. Cooperative execution has no hostile-code isolation guarantee. |
| Development | [Engineering Foundation config](foundation.config.yaml), Stack, docs, source rules, repository workflow, growth exercise | Development-only. Never ship the test Host or compiler cohort into the UI. |

The pinned [CMS source](https://github.com/agent-teams-ai/get-modular/blob/0a7d5ed2b0a95d517ffcd3dac94373d1164a5f64/docs/architecture/common-assembly.md) and the [reviewed revision](https://github.com/agent-teams-ai/get-modular/blob/276c5d68330c85a8217bea8ed3b2565c5915d5cc/docs/architecture/common-assembly.md) had the same file digest as the local adoption during this review. Revalidate changed guidance before an upgrade. Use the [organization's SDK standard](https://github.com/agent-teams-ai/.github/blob/7657157ea89edd2dfc2ef858bd3764dce72d7f08/docs/universal-sdk-standard.md) for each independently consumed boundary.

## Published EF 0.2.0 archives — 25 December 2026

This is the current kit cohort. The plugin-author kit now comes from the EF
release commit `d05149a0074198504dd24edbc02f24c008098deb`
([package run](https://github.com/agent-teams-ai/extension-foundation/actions/runs/51730168549),
artifact `17828480407`). Its Core `0.2.0`, node-artifact `0.2.0` and
artifact-planner `0.2.0` archives have the same SHA-256 as the npm tarballs, so
the template no longer depends on unpublished bytes of those three libraries.
The kit still carries its private `0.0.0` TEST packages. The
[provenance record](tests/fixtures/plugin-author/provenance.json) owns the exact
identities. The kit keeps local `file:` references because its frozen lock and
digests are part of the qualification. The semantic contract image is unchanged.
The next section describes the earlier private cohort.

## Current EF multi-plugin adoption — 13 December 2026

The [source cohort history](https://github.com/agent-teams-ai/typescript-backend-template/blob/e2b7b45fd959da32a6dee8f30ea7cc781ed8660b/IMPLEMENTATION_PLAN.md#current-ef-multi-plugin-adoption--13-december-2026) and [local provenance](tests/fixtures/plugin-author/provenance.json) define the author kit. Review and Quota, inert dependency and the locked opt-in profile are retained. Keep each toolchain and lock independent. The earlier compiled test Host, editable project and root have different dependency closures. Preserve all three. Run the Linux x64 author journey separately, including negative controls and retained evidence.

The owner of each frontend application must select the live-update path for any replaceable capability. This starter's renderer uses ordinary packaged code with restart. The selected Node LMU artifact and EF test kit do not supply verified renderer or mobile execution. Revisit once a target artifact, operation lifetime, recovery path, resource cleanup, native ABI constraints and release policy have all been demonstrated for that product. A new plugin bus, arbitrary code evaluator or parallel grant registry would duplicate existing owners.


## Repository parity and rollout

The following order lets a maintainer repeat the adoption when either starter changes. Each row needs its own evidence. A local pass cannot stand in for a hosted policy.

| Stage | Required work and acceptance | State |
| --- | --- | --- |
| 1. Inventory | Compare the whole pinned backend tree, all root files, scripts, workspace catalog, package exports, lock, policy profiles and caller pins. Keep the same tool owners and archive hashes. | 37 of 37 command names preserved. 29 have identical command strings. Seven Docs commands select the portable profile. Full check also runs the frontend gate. Fourteen frontend commands added. |
| 2. Portable ownership | Use native Docs Init Plan/Apply. Keep owner IDs and decision history, all four agent routes, .github instructions, root license, Renovate, intents and governance. New receipts come from running the owner's tools. | Portable initialization applied with review of all 17 targets. Historical source plans remain [at origin](https://github.com/agent-teams-ai/typescript-backend-template/tree/e2b7b45fd959da32a6dee8f30ea7cc781ed8660b/plans). |
| 3. Feature core | Compile declarations, run strict checks and real installed contracts-only, plain, GM contracts, GM and live consumers. Keep rejecting independent fixtures. | `pnpm check` exercises the graph, boundaries, rename and scaffold-growth paths. |
| 4. Hosts | Attach an Expo application and optional local desktop shell. Require theme consistency, lint, targeted TSX rejection, desktop routing and three web outputs. | Local results in [Bootstrap](BOOTSTRAP.md#qualification-record). Shipping requires per-platform evidence. |
| 5. Second consumer | Generate fresh IDs outside this tree. Test name collisions, path safety, immutable authority, lock replay, token consistency and a second feature with a separately installed library. | Covered by the disposable qualification and regression fixtures. Repeat with consumer-owned features before library promotion. |
| 6. Platform qualification | Test overlay focus and cancellation, CSS/JS policy under a local origin, accessibility, lifecycle, native modules, process boundaries, update and rollback. Verify SSR using requests and real hydration. | Partly open. Chromium, Firefox and WebKit cover the three web outputs, with per-request themes in server pages. Expo Go covers one session on an iOS simulator and an Android emulator. The unsigned macOS package covers routes, CSP and process boundaries. Overlays, screen readers, native release builds, physical devices, signed packages, other desktop systems, update and rollback remain open. Record an explicit decision per renderer and component. |
| 7. Organization admission | Verify Central callers, exact Node lanes, independent Linux plugin-author kit, current Docs cohort and managed identity, CI event coverage, settings, license, owners, branch and release rules. | The repository is public. The Linux lanes, the plugin author kit and admission pass at `67e2b9b` with the Central caller at `d96d1203`. Managed Docs identity, branch and release rules remain open. |
| 8. Rollout | Apply the template to two independent clean applications. Compare behavior and extraction cost, retain versioned packages only where the two implementations agree, measure migration and rollback. | Future product decision. |

### How to keep both templates aligned

Check [the maintained starter obligations](https://github.com/agent-teams-ai/.github/blob/main/docs/development/maintained-typescript-starter.md) on each producer change. Document the owner release, source SHA, consumer impact and unchanged rationale or adoption PR for each template. Review each new dependency against the actual lock and evidence. Regenerate owned artifacts through their tools. Compare against the pinned baseline with `git diff --no-index` in temporary directories, excluding generated installations and output. Review every removed file and changed script. Run each test from a fresh consumer. Never synchronize by overwriting product code.

Move repeated qualification machinery to the established tool owner when both starter implementations prove the same public need. Keep shared workflow logic in Central, module and operation rules in GM/LMU, extension kit semantics in Extension Foundation and UI behavior in UI Foundation. Distinguish runtime library releases, tool upgrades and one-time starter changes in the release note. The source template has no automatic upgrade rights over a consumer.
