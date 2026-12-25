# Repository bootstrap

Start at [README](README.md). This frontend template adopts the [backend starter](https://github.com/agent-teams-ai/typescript-backend-template/tree/e2b7b45fd959da32a6dee8f30ea7cc781ed8660b) as the reference for a portable feature and engineering policy. Preserve its Apache 2.0 license and provenance. [ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md) and the [plan](IMPLEMENTATION_PLAN.md) record the differences.

## Starting another project

Use Node 26.15.1 and pnpm 11.28.10. Use a new absolute destination outside the source under a directory you control.

```sh
pnpm install --frozen-lockfile --ignore-scripts --config.engine-strict=true --strict-peer-dependencies
pnpm template:copy -- /absolute/existing-parent/my-project my-project @my-org/
```

1. Stage or commit the intended source in the template first. Permanent copies refuse untracked inputs. Check the ignore list for generated files and local settings. A portable folder without Git can be copied too, so keep it free of personal files. Keep the destination and its ancestors under exclusive control throughout. Wait for exit zero and the “Portable project retained” message. Inspect leftovers after uncatchable termination before retrying.
2. Pick a unique lower-case npm scope ending in a slash and a lower-case kebab-case ID starting with a letter, up to 63 characters. Check the new names, docs profile, project IDs, Expo slug and URL scheme. App name, publisher IDs, deep links, entitlements, signing and distribution belong to the new project. This guide uses `@starter/` in examples.
3. Rebuild and run `pnpm web:single`, `pnpm test:web` and applicable target tests in the copy. Initialize independent Git history. The copy owns its lock, adapters and upgrades. Never regenerate a starter over an active application.
4. Follow the [growth recipe](docs/owners/starter.md#add-a-second-feature-and-extract-a-library) with fresh intents and plans. Retire the example as a coherent feature when a real slice replaces it.

## Desktop and mobile

In a trusted development environment use `pnpm --dir apps/desktop exec install-electron` to obtain the matching Electron distribution, then `pnpm desktop`. The dependency installation remains script-free. The desktop host loads local files from the single-page export and exposes no privileged API. [`@agent-teams/electron-shell`](https://github.com/agent-teams-ai/ui-foundation/blob/main/packages/electron-shell/README.md#what-is-enforced) owns the local protocol, content policy, navigation and permission rules and the locked-down window. Add API origins through its `connectSrc`. The policy permits empty style elements that trusted scripts fill through CSSOM. `installThemeStyles` of `@agent-teams/ui-tamagui` uses that path, so no `unsafe-inline` is needed. A component that inserts style text is refused: fix that component instead of relaxing the policy. After `pnpm web:single` and `pnpm --dir apps/desktop build`, `pnpm test:desktop` checks this on the unpackaged application.

CI repeats that test on Linux when a change can affect the desktop application, and always after a merge. macOS and Windows need a run on those systems. [The selector](scripts/ci/desktop-impact.ts) lists the paths that are safe to skip, so an unknown path runs the test. CI takes the selector from the base branch, so a pull request cannot extend the list for itself. A change of the workflow needs a careful review. The job always reports its decision, so it can be a required check. Add a path to the list only when no desktop build or test reads it.

`pnpm desktop:package /absolute/output` builds an unsigned application for the current system, and `pnpm test:desktop /absolute/output` repeats the same checks on it. The output stays outside the repository because a macOS application contains symbolic links, which the source census refuses. The archive holds only the manifest, the compiled host and its direct dependencies. Bundle the host if a dependency brings packages of its own. The web export lies next to it as a resource. Package on every system that the product supports. Choose the application ID, icon, Electron fuses, signing, notarization and updates in the product, then repeat the checks on the signed result. The smoke test attaches through the Node inspector, so run it before a fuse disables that option.

On mobile start with Expo Go for the pinned SDK, or with a development client once the product adds a native module that Expo Go lacks. `expo start` writes `.expo`, `expo-env.d.ts` and `.gitignore` into `apps/universal`. Stop it and remove all three before `pnpm check`, because the source checks classify every file there. Keep page content inside [Screen](apps/universal/src/components/Screen/Screen.tsx), which owns system bar insets and keyboard behavior. Select application IDs and native modules in the product. Build a release app on both platforms. Test physical keyboards, touch, screen readers, text scaling, lifecycle, native dependency resolution and offline behavior before enabling a product target. A narrow web viewport qualifies layout alone.

## Shared UI packages

The template owns its colors, screens and theme choice. Roles, contrast checks, controls and the desktop host come from [UI Foundation](https://github.com/agent-teams-ai/ui-foundation/blob/main/README.md).

- `@agent-teams/electron-shell` comes from npm.
- `@agent-teams/ui-theme` and `@agent-teams/ui-tamagui` `0.1.0` are not published yet. The template installs the archives that UI Foundation checked in CI, as its [release rules](https://github.com/agent-teams-ai/ui-foundation/blob/main/docs/architecture/ui-packages-plan.md#release-rules) require. They lie in `vendor/ui-foundation` with their [provenance](vendor/ui-foundation/provenance.json), and the frozen lock binds their bytes. A copied project gets them too.
- Update `ui-theme` and `ui-tamagui` together, and Expo, React, React Native and Tamagui only within the line that the installed `ui-tamagui` supports.
- To take newer archives before the publication, download `npm-packages` from a successful `UI components` run on `main`, compare the ZIP with the digest that GitHub reports, replace both files, update the provenance and run `pnpm install --ignore-scripts`.
- Known limit of these archives on Android: when `TextField` scrolls to its error, it stops short by the height of the status bar, so the keyboard still covers the text. It also loses a `focus()` call made in the update that ends `readOnly`. The [editor](apps/universal/src/components/DocumentEditor/DocumentEditor.tsx) therefore returns focus to a refused title on web and iOS only. Remove its Android exception and the iOS condition in [the native flow](tests/native/document-editor.yaml) once both are fixed in UI Foundation.

Switch to npm once **both** packages are published:

1. In `pnpm-workspace.yaml` remove the overrides of the two packages and their comment. Keep the other override. The catalog already names `0.1.0`.
2. Delete `vendor/ui-foundation` and run `pnpm install --ignore-scripts`. For a version younger than a day pnpm adds both names to `minimumReleaseAgeExclude`. Keep these entries until the version is older.
3. Compare the `integrity` of both packages in `pnpm-lock.yaml` with the previous lock. Equal values mean the checked archives themselves. With different values find the commit first: the SHA-256 of both npm archives must match the summary of the `npm release` run in UI Foundation. Without a match keep the vendored archives. With a match read the changes since the commit in the provenance and repeat the browser, desktop and native checks.
4. Update this section, then run `pnpm check`.

## Themes in server-rendered pages

The server output renders each page for one visitor. It reads the `theme-choice` cookie, renders that theme, and records the choice in a `meta` element. Hydration repeats the recorded choice instead of the cookie, because another tab may already have changed it. Unknown values become the default theme. The cookie holds only a brand and an appearance.

- Server pages carry `Cache-Control: private, no-store`. Keep that header while the HTML depends on the visitor.
- A server cannot know the system color scheme. A visitor with the System appearance receives light HTML, and the page switches after hydration.
- Single-page and static exports share one HTML file, so they start with the default and store nothing.
- Native applications and the desktop host also start with the default. Persist the choice in the product if it needs that.

## Hosted setup and pending authority

Use the [organization bootstrap](https://github.com/agent-teams-ai/.github/blob/main/docs/repository-admission.md#new-repository-bootstrap) and [engineering standard](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md). Check the actual owner, visibility, license, repository ID, default branch, template flag, classification, applicable admission criteria and central inventory. The template repository is public under Apache 2.0, and its admission check passes. A project created from it has neither identity nor admission. The manifest declares the protocol version. That declaration alone grants nothing.

1. Review all workflow permissions and exact pins. Verify the caller and Central revisions together. Keep the commit identity caller metadata-only for untrusted PRs. Confirm status names against real fork and same-repository events, admission, dependency review and Node checks. Verify required checks and branch rules with the repository owner. There is no authority in a local template to change organization settings.
2. For managed documentation use the owner's current profile, cohort and reviewed native Plan/Apply path, under the actual repository identity. Keep the portable Docs commands until that transition. The [source workflow](https://github.com/agent-teams-ai/typescript-backend-template/blob/e2b7b45fd959da32a6dee8f30ea7cc781ed8660b/.github/workflows/docs-protocol.yml) is a reference. Its controller requires exact Linux x64 coordinates and a repository-bound integration. Generate the caller with its owner, skill, binding, qualification contract, active profile and state together. Verify checks on pull requests, merge groups and pushes. Retain failure evidence and rehearse returning to a portable copy. Store the final owner-approved admission result separately.
3. Verify configured dependency updates, security alerts, Actions restrictions, policy inheritance and artifact retention on the actual repository. Retain the Central Renovate preset. Review all new peers, native install steps, archive origins and binary distribution terms. Assign distribution credentials only in a product's reviewed release workflow.
4. Create two independent consumers only after the project-specific defaults are reviewed. Run the full matrix on those commits and record repository, SHA, runner, command, result and artifact digest. The [original hosted checklist](https://github.com/agent-teams-ai/typescript-backend-template/blob/e2b7b45fd959da32a6dee8f30ea7cc781ed8660b/BOOTSTRAP.md#hosted-setup-and-pending-authority) preserves the historic example.

## Architecture and applicability

The example's contract package is independently installable without the feature.
Application-owned ports express semantic operations and typed refusals, storage
representation and infrastructure remain in the selected adapter.

| Component | Use in this starter | Owning guidance and next boundary |
| --- | --- | --- |
| Engineering Foundation | Development-only source, coverage, suppression and agent workflow checks, native scaffold protocol | [Consumer adoption](https://github.com/agent-teams-ai/engineering-foundation/blob/main/docs/development/consumer-adoption.md) |
| FMS | Full v1.1 adoption over actual feature/source roles and rejecting controls | [Immutable standard and local adoption](https://github.com/agent-teams-ai/.github/blob/main/docs/architecture/feature-module-standard/README.md) |
| Stack Toolchain | Strict TypeScript, typed lint and formatting on actual maintained sources | [Tool owner](https://github.com/agent-teams-ai/engineering-foundation/blob/main/packages/stack-toolchain/README.md) |
| Docs Protocol | Portable repository-owned Markdown/YAML authority, search and authoring | [Portable workflow](https://github.com/agent-teams-ai/engineering-foundation/blob/main/docs/reference/open-source-docs-protocol.md) |
| node-or-bun | Explicit Node adapter for finite tool subprocesses in qualification | [Canonical process rule](https://github.com/agent-teams-ai/.github/blob/main/docs/development-tools.md#node-or-bun-process-execution) |
| MikroORM/PostgreSQL | Applicable when a project selects PostgreSQL, no database is required by the portable example | [ORM-first policy](https://github.com/agent-teams-ai/.github/blob/main/docs/backend-stack.md#orm-first-persistence-and-direct-driver-exceptions), implement the same store port and qualify real transactions, concurrency, isolation and recovery |
| Sync Foundation | Applicable for offline client replicas and pending commands | [Consumer readiness](https://github.com/agent-teams-ai/sync-foundation/blob/main/docs/integration/consumer-readiness.md), one queue/retry owner and feature-owned settlement |
| Get Modular, Live Module Updates, Extension Foundation | Not used, see [ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md) | The [backend template](https://github.com/agent-teams-ai/typescript-backend-template) has working examples. `live-module-updates` 0.5.0 on npm also exports `/browser`, which its owner [checked](https://github.com/agent-teams-ai/live-module-updates/blob/main/docs/status.md) in Chromium and Electron on Linux x64. A product qualifies it in its own renderer |

Adding a library does not add its runtime behavior. Do not copy a second updater,
registry, grant store, outbox, queue or ORM API into a new project. Reuse the
existing capability owner at a concrete need. Keep compatibility, state and
resource ownership explicit before a public or durable boundary is introduced.

## Maintaining the template

Follow the cross-repository
[maintained starter obligation](https://github.com/agent-teams-ai/.github/blob/main/docs/development/maintained-typescript-starter.md)
and Foundation's
[release maintenance route](https://github.com/agent-teams-ai/engineering-foundation/blob/main/docs/release.md#maintained-starter-and-documentation-consumers).

This starter is a maintained consumer. A producer change to an adopted package,
source rule, public contract or documented route must include an impact review of
this template. The producer owner opens or updates the bounded template adoption
PR when an update is needed and links its final result from that producer's
delivery record. An unchanged template still needs a concrete no-impact reason.

The template owner reviews one coherent exact cohort, updates manifest/catalog
and native lock together, executes the full checks and external consumers, and
updates current guidance. Historical plans, receipts, failures and immutable
evidence retain their original identities. A release or moving `latest` tag alone
does not qualify the new cohort, and a copied project chooses its own adoption.

For recently published tools, pnpm validates the existing lock before resolving
the replacement. Retain its previously reviewed, version-specific
`minimumReleaseAgeExclude` entries while adding the newly reviewed exact versions
and generating the native lock. Remove obsolete entries before replaying the
final frozen online and offline installations. The final workspace keeps only
the selected current exceptions.

Routine updates use the inherited Central Renovate preset. Dependabot remains
the security-update owner. The Central preset intentionally reserves managed
Docs/Foundation cohort proposals for their qualification route, do not claim
that Renovate automatically updates those disabled package rules, enable them
locally by accident, or add a competing updater. The component owners' reviewed
cohort proposal and template adoption close that part of maintenance.

Changes to current guidance use default-branch owner links. Exact evidence uses
full Git commit permalinks. Keep one version authority in the manifest/lock;
do not maintain copied version tables across every linked repository. Update the
known incoming owner links when moving this maintained guide.

## Qualification record

Hosted results belong to commit [`67e2b9b`](https://github.com/agent-teams-ai/typescript-frontend-template/commit/67e2b9b) of 25 December 2026. That commit still had the profiles that [ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md) removed, and their results are in [its record](https://github.com/agent-teams-ai/typescript-frontend-template/blob/4a47934/BOOTSTRAP.md#qualification-record). The other rows were observed locally on macOS arm64 using Node 26.12.1 and pnpm 11.28.10, unless a row names another version. The Docs row dates from 21 December 2026. The ordinary qualification, browser, server theme, desktop and native rows date from 25 December 2026 and describe a newer tree without a hosted result. Any other row dates from 24 December 2026. Re-run before distribution. These observations are not release receipts.

| Check | Observation |
| --- | --- |
| Hosted CI | [The run](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/51758917370) passed on Ubuntu 24.04 with Node 24.22.3 and 26.12.1. Both lanes ran `pnpm check`. The Node 26 lane also ran the three web outputs in Chromium. [Portable documentation](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/51758917380) passed separately. |
| Repository admission | [The check](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/51758917786) passed with the Central caller at `d96d1203` and reported `configured_not_qualified`. |
| Portable Docs | The managed source controller refused the local darwin/arm64 coordinates. A new portable Plan reviewed 17 files with no issues. Native Apply, discovery, context and the portable check succeeded. The existing consumer integration, managed state, active profile, qualification contract and OIDC workflow remain with the original repository. |
| Ordinary qualification | After the removal of those profiles `pnpm check` completed on Node 26.15.1 including 33 root tests, 8 editor and theme model tests, Foundation source and scope checks, packed consumers, rejection of a Node builtin in TSX and of a shortened check, renamed installation, lint refusing an unsafe interface change and creation of Document Export plus CSV Format with fresh plans and installed consumers. |
| Browser | Single, static and server exports built. Headless Chromium, Firefox and WebKit from Playwright 1.66.1 passed `test:web`, `test:web:static` and `test:web:server`. The checks cover editing, Enter, themes, browser Back, a narrow viewport, direct routes, HTML and colors before JavaScript, 404 and hydration. A refused title gets the focus back. Composition input ran in Chromium only. Installed Safari and accessibility tools were not run. |
| Request rendering | 80 concurrent requests with four themes on two routes each returned only their own theme, and forged cookies returned the default. Two visitors with different themes saw the same colors before JavaScript and after hydration, and the form saved. CSP for a public site and a production host remain product work. |
| Independent consumer | A new project named `orbit-ui` with the `@orbit/` scope passed portable copy, clean installation, the full source checks and packed consumers, all three web outputs and their browser tests. Slug, URL scheme and package names used the new identity. The display name Document Studio and the `@starter/` examples in the guides stay until the project replaces them. |
| New brand | A throwaway third brand worked in a copy after changing only files under `tokens/` and regenerating. |
| iOS | Expo Go 58.0.9 on an iOS 26.3 simulator ran [the native flow](tests/native/document-editor.yaml): cold start, keyboard, saving, both themes, both routes, the back swipe with the draft kept, and a refused title that gets the focus back with its error above the keyboard. Before the move to the shared packages the system appearance and the largest text size were checked by hand. Most text applied a changed size only after the project was reopened. |
| Android | Expo Go 58.0.7 on an Android 16 emulator ran the same flow with the system Back action. A refused title shows its error but does not take the focus, see [the known limit](#shared-ui-packages). Before the move to the shared packages return from the background, the system appearance and a text scale of 2 were checked by hand. Changing the text scale while the project runs reloads it in Expo Go and clears the session. |
| Desktop | `test:desktop` passed on macOS arm64 with Electron 45.8.2, for the development host and for the unsigned package. It covers the `app://local/` origin, both routes including a direct entry, the field name, themes, zero CSP reports in normal use, refusal of injected style text, a 404 for a lost asset, blocked navigation and new windows, and a renderer without Node. The development host also passed with `@agent-teams/electron-shell` 0.2.0 and Node 26.15.1. |
| Shared packages | The rows Browser, iOS, Android and Desktop were repeated with the archives in [`vendor/ui-foundation`](vendor/ui-foundation/provenance.json) and `@agent-teams/electron-shell` 0.2.0. With the earlier archives of UI Foundation `885c20a` a temporary screen with the shared dialog passed opening, a refused empty field, saving with Enter and closing in Chromium, Electron, Android and iOS. Escape and the return of focus were checked in Chromium and Electron, the system Back action on Android. |
| Open | Native release builds and physical devices, screen readers, signed desktop packages and other desktop systems, installed Safari, and managed documentation. |

See the [pinned original qualification record](https://github.com/agent-teams-ai/typescript-backend-template/blob/e2b7b45fd959da32a6dee8f30ea7cc781ed8660b/BOOTSTRAP.md#qualification-record) for the backend starter's own results. Local documentation CI uses [a portable, read-only workflow](.github/workflows/portable-docs.yml) on pull requests, merge groups and pushes to the default branch. Replace it through the managed Docs enrollment process when the repository has a verified identity.

### Central admission policy

The [caller](.github/workflows/repository-admission.yml) pins Central at [`d96d1203`](https://github.com/agent-teams-ai/.github/blob/d96d12033ba62024a812c4b7949f6872cc03c808/.github/workflows/repository-admission-check.yml), and the hosted check passes. That revision accepts two properties of an application repository.

1. Root `pnpm-lock.yaml` and `bun.lock` can use the remaining 4 MiB read budget, locally and via the GitHub reader. The 871,326-byte lock fits. Other files retain the 256 KiB ceiling.
2. Only the private universal app explicitly sets `skipLibCheck`. Its FMS application root is an independent, non-emitting package with local inputs. Keep strict source checks, desktop, tools and shared libraries fully checked. The app setting also skips diagnostics *inside our own declaration files*. Write owned contracts in checked `.ts` or a fully checked library. Keep ambient declarations minimal. A type error in ordinary source still fails the build.

When upgrading React Native, Expo, React types, Tamagui or TypeScript, run `pnpm --dir apps/universal exec tsc --noEmit --skipLibCheck false --pretty false` for comparison. TypeScript 7.1.2 reported 122 diagnostics, all in dependency declaration files. Track upstream changes and remove the option when the combined declaration graph passes. No patched declarations, diagnostic count threshold or alternate CI baseline is required.

Update the caller only through Central's supported immutable revision workflow. Run the gate against this template and an independent generated repository. Check hosted settings, CI, release and device evidence separately.
