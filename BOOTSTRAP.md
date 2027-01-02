# Repository bootstrap

Start at [README](README.md). This frontend template adopts the [backend starter](https://github.com/agent-teams-ai/typescript-backend-template/tree/e2b7b45fd959da32a6dee8f30ea7cc781ed8660b) as the reference for a portable feature and engineering policy. Preserve its Apache 2.0 license and provenance. [ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md) and the [plan](IMPLEMENTATION_PLAN.md) record the differences.

## Starting another project

Use Node 26.15.1 and pnpm 11.29.1. Use a new absolute destination outside the source under a directory you control.

On Windows the copy currently fails during Docs setup with
`KNOWN_FILE_APPLY_UNSUPPORTED`: the shared repository mutation package has not
qualified its durable apply and recovery there. Preserve any output left by a
failed attempt and use a supported environment until that shared capability is
qualified. The Windows desktop runtime fixture is not a substitute for this copy.

```sh
pnpm install --frozen-lockfile --ignore-scripts --config.engine-strict=true --strict-peer-dependencies
pnpm template:copy -- /absolute/existing-parent/my-project my-project @my-org/
```

1. Copy before starting product development. Stage or commit only intended maintained source in the template first. Permanent copies refuse untracked inputs. Check the ignore list for generated files and local settings. A portable folder without Git can be copied too, so keep it free of personal files. Keep the destination and its ancestors under exclusive control throughout. Wait for exit zero and the “Portable project retained” message. Inspect leftovers after uncatchable termination before retrying.
2. Pick a lower-case npm scope ending in a slash and a lower-case kebab-case ID starting with a letter, up to 63 characters. Projects may use the same scope with distinct IDs; the copy gives each workspace package a project-specific prefix. The scope must not overlap external dependencies: `@agent-teams/` is intentionally unsupported because this starter consumes external packages in that scope. Use a distinct internal workspace scope, including when integrating into an existing organization product. Keep that product's repository identity and import the useful slice through a normal change; never regenerate over it. This guide uses `@starter/` in examples.
3. Review [product identity](#product-identity-and-existing-profiles), package names, Docs profile and project IDs. The copy gets its own development ID and display name, and release identifiers reset to examples. Run `pnpm identity:build` after editing `product-identity.json`. Publisher IDs, deep links, entitlements, signing and distribution belong to the product.
4. Rebuild and run `pnpm web:single`, `pnpm test:web` and applicable target tests in the copy. Initialize independent Git history. The copy owns its lock, adapters and upgrades. Never regenerate a starter over an active application.
5. Follow the [growth recipe](docs/owners/starter.md#add-a-second-feature-and-extract-a-library) with fresh intents and plans. Retire the example as a coherent feature when a real slice replaces it.

After the copy's checks complete, the command creates a new receipt under
`.template-copy-receipts/` and prints its path. Keep that receipt with the copy
if it is useful for future maintenance. It records one SHA-256 digest of a
fixed selection of initial managed file bytes and missing paths listed in
[the receipt implementation](scripts/copy-receipt.ts). It does not include
`product-identity.json`, local storage, arbitrary project files, raw file
contents, absolute paths or a Git commit. Even a digest is a fingerprint of its
selected inputs; consider that before sharing it. It is not a complete project
snapshot, a signature, proof of the source revision or permission to migrate.
The copy destination and its ancestors must stay under exclusive control; the
two matching reads detect changes but are not an atomic filesystem snapshot.
The selected paths must be ordinary files at most 16 MiB each, without symlinked
ancestors. The new destination must expose a nonzero file identity; otherwise
the copy fails instead of recording a snapshot for an unverified directory.

```sh
pnpm template:copy:inspect -- /absolute/existing-project
pnpm template:copy:inspect -- /absolute/existing-project RECEIPT_ID
```

Inspection is read-only. `matches` means the selected current bytes match that
receipt; `changed` means they do not. Both retain `sourceRevision: unknown`.
An older copy without a receipt, or a malformed receipt, reports `unknown`.
Filesystem errors and symlinked receipt paths are refused rather than classified.
The command exits 0 for `matches`, 3 for `changed` and 2 for `unknown` or
`ambiguous`; an execution failure exits nonzero with an error.
When the source is a Git copy, earlier receipts follow the normal selection:
tracked receipts are copied, nonignored untracked receipts block a retained
copy, and ignored untracked receipts are omitted. A portable non-Git source
uses its ordinary directory-copy selection. The new copy adds one create-only
receipt; inspection without an ID reports `ambiguous` if there is more than one. The ID
is the UUID in the printed `copy-<ID>.json` filename. Never infer which prior
receipt is authoritative from its name or from a matching digest.

If the copy loses the identity of its created destination, cleanup preserves
the current path rather than deleting an unverified directory. Inspect the
destination and any moved copy before retrying. If identity acquisition fails
after creating the destination, that path is also left for inspection. These
checks do not make pathname removal atomic: maintain exclusive control of the
destination and its ancestors throughout the operation.

Each fresh copy records its Document capability, module and package namespace once
in `packages/document-gm-contracts/src/features/document/contracts/identity.ts`.
The value is derived from the initial scope and project ID; it is stable when
package names or display names later change. Treat it as owned identity, not a
regenerable cache. Re-copying creates a new identity; it does not migrate an
existing project or its live-update journal. Identical scope and project ID
produce the same namespace and cannot be composed twice as independent projects.
The experimental web journal uses that namespace together with the current
product ID and channel. A legacy unnamespaced copy keeps its previous journal
formula until a separately reviewed migration establishes continuity. Desktop
profiles still require distinct product ID and channel pairs across applications.
The [hosted installed two-copy check](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/53120886639/job/164495743604)
passed on `dda401a`; it does not qualify existing-copy migration. The
main-branch ruleset requires that job together with `Copy migration on a fresh
copy`, `Copy snapshot on Windows`, the Linux and web product live jobs,
`Synthetic live web application`, `Synthetic native bundle graph` and `Desktop
(Windows)`, in addition to the earlier Node, Desktop, Docs and admission
contexts. `Synthetic product desktop live (Windows)` stays red while Windows
copy is unsupported and is not a required context until the shared transaction
qualifies it.

The source owns `apps/universal/.gitignore`. Expo may retain local state under `apps/universal/.expo` and regenerate `apps/universal/expo-env.d.ts`; the source census excludes those exact paths, and portable copies omit them independently. Keep custom ignore rules. Do not delete the app ignore file, stage unknown files or widen exclusions to all declarations. A nonignored untracked source file, custom ignore file or unexpected sibling still blocks a retained Git copy. A folder without Git uses an explicit directory-copy contract, so inspect its contents before copying.

## Product identity and existing profiles

[`product-identity.json`](product-identity.json) is the authority for `id`, `channel`, display `name` and release identifiers. `pnpm identity:build` regenerates the UI projection and desktop build input; `pnpm identity:check` refuses stale output. Edit this authority, not `apps/universal/src/productIdentity.ts` or compiled files. Keep `id` stable across a rebrand and select `development`, `preview` or `stable` before building.

The desktop host sets `userData` to `<appData>/frontend-products/<id>/<channel>` and `sessionData` to its `sessions` subdirectory before readiness or session creation. Display-name changes keep those paths. Different products or channels require distinct IDs/channel pairs. Package output is `<id>-<channel>-<platform>-<arch>` under the chosen external parent; an occupied destination is refused, including a previous build of the same ID. Choose a new empty destination rather than overwrite it.

For a release, set product-owned `release.desktopBundleId`, `release.iosBundleIdentifier`, `release.androidPackage` and `release.urlScheme`, then run `pnpm identity:build` and `pnpm release:identity`. For example, a product that owns the corresponding identifiers could select `id: orbit`, `channel: stable`, display name `Orbit`, bundle IDs `com.yourcompany.orbit`, Android package `com.yourcompany.orbit` and scheme `yourcompany-orbit`. Replace the example ownership with your actual registered identity. Add the guard to the product's release workflow before signing or publication. It refuses the development channel, starter ID and sample identifiers; it does not establish publisher ownership or sign an artifact. Development builds use derived local identifiers; preview app identifiers have a preview suffix.

Existing copies do not migrate old `Document Studio` profiles or the old `theme-choice` cookie automatically. Stop the old app, preserve its profile, identify the actual owner and make any data migration an explicit product change. Never infer profile ownership from its display name. Changing `id` or `channel` selects new desktop and preference namespaces; changing `name` alone does not. Keep the old data until migration and rollback are verified.

## Desktop and mobile

In a trusted development environment use `pnpm --dir apps/desktop exec install-electron` to obtain the matching Electron distribution, then `pnpm desktop`. The dependency installation remains script-free. The desktop host loads local files from its separate `dist/desktop` export and exposes no privileged API. `@agent-teams/electron-shell` (see its installed `README.md`) owns the local protocol, content policy, navigation and permission rules and the locked-down window. Add API origins through its `connectSrc`. The policy permits empty style elements that trusted scripts fill through CSSOM. `installThemeStyles` of `@agent-teams/ui-tamagui` uses that path, so no `unsafe-inline` is needed. A component that inserts style text is refused: fix that component instead of relaxing the policy. After `pnpm web:desktop` and `pnpm --dir apps/desktop build`, `pnpm test:desktop` checks this on the unpackaged application.

`pnpm desktop:live` selects the experimental live Document Host for an
unpackaged development-channel application. It uses a separate checked export
and explicitly requests persistent storage from the shell; the ordinary desktop
and packaged builds remain off. It shares the web experiment's recovery and
plugin limitations and is not qualified for product release. A mismatched or
stale build profile is refused before opening the application data directory.

CI runs the development host, profile isolation and the unsigned package smoke
test on Linux and Windows when a change can affect desktop, and on each push to
main. Run the same checks on macOS before distributing that target. [The selector](scripts/ci/desktop-impact.ts) lists the paths that are safe to skip, so an unknown path runs the test. CI takes the selector from the base branch, so a pull request cannot extend the list for itself. A change of the workflow needs a careful review. The job always reports its decision, so it can be a required check. Add a path to the list only when no desktop build or test reads it.

`pnpm desktop:package /absolute/output` builds an unsigned application for the current system, and `pnpm test:desktop /absolute/output` repeats the same checks on it. The output stays outside the repository because a macOS application contains symbolic links, which the source census refuses. The archive holds only the manifest, compiled host/identity and direct dependencies. `DESKTOP_DEPENDENCY_CLOSURE` rejects a dependency with required children or non-Electron peers before packaging; bundle the host and qualify its packaged dependency closure before adopting such a dependency. The desktop export lies next to it as a resource; source maps are excluded from the packaged copy. Packaging also leaves its own `desktop-web-package-*` temporary directory with a checked snapshot and staged copy, so allow disk space for both. Package on every system that the product supports. Choose release identity through the authority above, and icon, Electron fuses, signing, notarization and updates in the product; repeat checks on the final signed result. The smoke test attaches through the Node inspector, so run it before a fuse disables that option. After the web and desktop builds, `node tests/browser/desktop-isolation.ts` exercises two copied products, a rebrand, stable/preview channels and restart markers under its own isolated test app-data directory. This test does not migrate an existing profile or qualify another OS.

To check the two native bundles without a device, run
`pnpm --dir apps/universal exec expo export --platform ios --platform android --output-dir dist/native --max-workers 2`.
The Node 26 CI job repeats this export. It checks Metro resolution and bundling.
Native builds, device behavior and accessibility require separate evidence.

On mobile start with Expo Go for the pinned SDK, or with a development client once the product adds a native module that Expo Go lacks. Start and stop development normally, keep its generated local state and run `pnpm check` afterward. The exact Expo exclusions described above apply to web development too. Keep page content inside [Screen](apps/universal/src/components/Screen/Screen.tsx), which owns system bar insets and keyboard behavior. Select application IDs and native modules in the product. Build a release app on both platforms. Test physical keyboards, touch, screen readers, text scaling, lifecycle, native dependency resolution and offline behavior before enabling a product target. A narrow web viewport qualifies layout alone.

A connected desktop product selects its approved target and exact API/socket origins before the rendering session starts. The starter is local-only. Keep endpoint selection and credentials in the product main process; do not widen renderer policy from a screen. A target change reconciles uncertain writes, revokes the old session and restarts with the new policy. Qualify two test targets, a refused third origin and an unavailable target. Dotted SPA path segments need explicit route qualification; a missing script must remain a failure.

## Shared UI packages

The template owns its colors, screens and theme choice. Roles, contrast checks, controls and the desktop host come from [UI Foundation](https://github.com/agent-teams-ai/ui-foundation/blob/main/README.md).

- All three come from npm. The [catalog](pnpm-workspace.yaml) names exact versions and the frozen lock binds the bytes. Read `README.md` and `CHANGELOG.md` in the installed package directories: `apps/universal/node_modules/@agent-teams/ui-theme`, `apps/universal/node_modules/@agent-teams/ui-tamagui` and `apps/desktop/node_modules/@agent-teams/electron-shell`. Those instructions match the installed archive; upstream main is development navigation. Follow any migration section before changing the lock.
- Select the `ui-tamagui` version once and its exact declared `ui-theme` peer, then update both together. Do not resolve two independent `latest` tags. Keep Expo, React, React Native and Tamagui within the installed component package's tested line. Renovate grouping proposes an update; it does not qualify it. Keep a lagging product on its last qualified lock until its migration passes.
- With the [0.2.0 pair](https://github.com/agent-teams-ai/ui-foundation/blob/9cd9d3fd56d3dba35b9aed167d94f15c5f51667f/packages/ui-tamagui/CHANGELOG.md#020), [ThemeProvider](apps/universal/src/theme/ThemeProvider/ThemeProvider.tsx) calls `installThemeStyles(themeNamespace, () => config.getCSS())` once for the document. The product ID and channel determine [the namespace](apps/universal/src/theme/ThemeProvider/themeNamespace.ts). Static and server pages emit the matching `ui-theme-owner` marker before hydration. Embedded features use the existing provider. Native dialogs use the app's `react-native-safe-area-context` peer. Check focus, dismissal and insets on each device before releasing.
- pnpm refuses a version younger than a day. `minimumReleaseAgeExclude` then names that exact version of our own package, never a whole package or scope. Remove the entry at the next update, when the version is older.
- After an update read the changes in the package `CHANGELOG.md` and repeat the browser and desktop checks. Repeat [the native flow](tests/native/document-editor.yaml) on iOS and Android if `ui-tamagui` or its native dependencies changed.

## Themes in server-rendered pages

The server output renders each page for one visitor. It reads the `<id>-<channel>-theme-choice` cookie derived from `product-identity.json`, renders that theme, and records the choice in a `meta` element. Hydration repeats the recorded choice instead of the cookie, because another tab may already have changed it. Unknown values become the default theme. The cookie holds only a brand and an appearance. Namespacing separates product/channel choices on the same hostname, including different ports; it is not an authentication boundary. `Path=/` remains the default. A product needing independent path deployments must qualify its own path policy.

- Server pages carry `Cache-Control: private, no-store`. Keep that header while the HTML depends on the visitor.
- A server cannot know the system color scheme. A visitor with the System appearance receives light HTML, and the page switches after hydration.
- Single-page and static exports share one HTML file, so they start with the default and store nothing.
- Native applications and the desktop host also start with the default. Persist the choice in the product if it needs that.

## Hosted setup and pending authority

Use the [organization bootstrap](https://github.com/agent-teams-ai/.github/blob/main/docs/repository-admission.md#new-repository-bootstrap) and [engineering standard](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md). Check the actual owner, visibility, license, repository ID, default branch, template flag, classification, applicable admission criteria and central inventory. The template repository is public under Apache 2.0. [The reviewed admission run](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/51915153626) for `4090baa8faedbcd5e4f10b85e449ac49a34dbdc6` succeeded but returned `configured_not_qualified`. Central's [reviewed Docs policy](https://github.com/agent-teams-ai/.github/blob/fe4c60239e8ae056e15f7dea0b7b5b6797683ffa/governance/docs-protocol-policy-v2.json) records `pending_classification` for both Docs role and admission. Local changes do not alter those statuses. A project created from it has neither identity nor admission. The manifest declares the protocol version. That declaration alone grants nothing.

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
| Stack Toolchain | Strict TypeScript, typed lint and formatting on actual maintained sources | Installed `node_modules/stack-toolchain/README.md`; maintainer policy remains with Engineering Foundation |
| Docs Protocol | Portable repository-owned Markdown/YAML authority, search and authoring | [Portable workflow](https://github.com/agent-teams-ai/engineering-foundation/blob/main/docs/reference/open-source-docs-protocol.md) |
| node-or-bun | Explicit Node adapter for finite tool subprocesses in qualification | [Canonical process rule](https://github.com/agent-teams-ai/.github/blob/main/docs/development-tools.md#node-or-bun-process-execution) |
| MikroORM/PostgreSQL | Applicable when a project selects PostgreSQL, no database is required by the portable example | [ORM-first policy](https://github.com/agent-teams-ai/.github/blob/main/docs/backend-stack.md#orm-first-persistence-and-direct-driver-exceptions), implement the same store port and qualify real transactions, concurrency, isolation and recovery |
| Sync Foundation | Applicable for offline client replicas and pending commands | [Consumer readiness](https://github.com/agent-teams-ai/sync-foundation/blob/main/docs/integration/consumer-readiness.md), one queue/retry owner and feature-owned settlement |
| Get Modular, Live Module Updates, Extension Foundation | Integration in progress under the [modular frontend plan](docs/plans/modular-frontend.md) | The [backend template](https://github.com/agent-teams-ai/typescript-backend-template) supplies the authoring reference. Each frontend host requires its own qualification. |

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

Routine updates remain visible in the inherited Central Renovate Dependency
Dashboard. This repository sets `dependencyDashboardApproval: true`, so new
routine branches and PRs wait for an explicit dashboard request. Review the
dashboard regularly; its approval checkbox requests a bot PR and does not satisfy
the commit identity check or authorize a merge. This creation gate does not make
existing bot PRs eligible for merge; review those separately.

For an update to deliver, start a fresh branch from current `main`, apply the
reviewed versions and regenerate the native lock, using the owner's Git identity
for work on their behalf. Open a fresh owner-authored Draft PR, link the relevant
dashboard item or bot PR, and run the applicable checks above before review and
delivery. Do not import or relabel bot commits as owner commits. Keep the current
identity caller, admission pins and required checks; the proposed Renovate
exception in [Central #628](https://github.com/agent-teams-ai/.github/pull/628)
is not active.

Dependabot remains the security-update owner. GitHub security alerts and automatic
security fixes stay enabled; dashboard approval does not gate that independent
route. Renovate's existing security-remediation behavior is also unchanged: its
[`vulnerabilityAlerts` defaults](https://docs.renovatebot.com/configuration-options/#vulnerabilityalerts)
bypass dashboard approval. The Central preset intentionally reserves managed
Docs/Foundation cohort proposals for their qualification route, do not claim
that Renovate automatically updates those disabled package rules, enable them
locally by accident, or add a competing updater. The component owners' reviewed
cohort proposal and template adoption close that part of maintenance.

Policy and maintainer navigation can use default-branch owner links. Package usage and support instructions must come from the installed archive's `README.md` and `CHANGELOG.md`, or its immutable release revision. Exact evidence uses
full Git commit permalinks. Keep one version authority in the manifest/lock;
do not maintain copied version tables across every linked repository. Update the
known incoming owner links when moving this maintained guide.

## Migrate an existing copy

For copies based on the reviewed [`4090baa8faedbcd5e4f10b85e449ac49a34dbdc6`](https://github.com/agent-teams-ai/typescript-frontend-template/commit/4090baa8faedbcd5e4f10b85e449ac49a34dbdc6) baseline, apply the relevant integration changes below through the product's normal review. Record the selected delivery commit, affected product paths, lock digest, target, commands and results in that adoption change. A retired example can be marked inapplicable with its concrete replacement. Preserve product edits; do not run `template:copy` over the repository.

| Applies when | Integration change and affected paths | Acceptance |
| --- | --- | --- |
| The copy retains the example desktop/native host or server theme | Add the product identity authority, generated UI projection and identity tooling; adapt root/desktop commands, Expo config, desktop paths/packaging and cookie namespace together. Choose the existing product's stable ID explicitly. | `pnpm identity:build`, `pnpm frontend:check`, two products/channels under an isolated test home, rebrand without changing profile paths, `pnpm release:identity` for release IDs, and the signed platform's own checks. |
| The source can run Expo development before another check/copy | Merge the owned app `.gitignore` without losing local rules, exact FMS exclusions and independent copy predicates; regenerate topology. | Start/stop web twice and native development once in a throwaway Git checkout, run `pnpm check`, create a retained copy and build it independently. Keep unknown-source, custom-ignore and unexpected-sibling rejection controls. |
| The copy uses the template theme/editor checks | Use foreground roles for text and raw manifest/palette test inputs. Keep fixed adversarial fixtures and a corrupted generated-mapping rejection. | Change IDs, labels, palette colors and the default ordering, regenerate, then run `pnpm frontend:check` and browser tests for each offered web output. No expectation edits for a normal rebrand. |
| Screens currently inherit composition privileges | Move adapter selection into the small composition entry and keep layout/presentation roots disjoint. Carry the rejecting dependency probes and required-command checks with this policy. | `pnpm test:boundaries` and `pnpm check` accept a legitimate root adapter selection and reject adapter/assembly imports in a screen, Node imports and no-op frontend commands. |
| The editor can retain callbacks across API changes or unmount | Adopt model disposal and fresh hook-session ownership together, preserving the product's partition and authority model. | `pnpm test:frontend-model`; captured callbacks after disposal, Strict Mode remount and A-to-B-to-A tests make no stale requests or state changes. Reconcile writes already sent to a real receiver. |
| A copy still calls the single-argument style installer | Upgrade both UI packages together. Carry the namespace, the installer and the server marker in `apps/universal/src/theme/ThemeProvider` plus the ownership tests in `tests/browser`. Preserve the existing cookie name. | For each web output check that another owner is refused without replacing CSS. Run `pnpm test:desktop` after the single-page build. To roll back, restore both 0.1.x pins, the old entry point, tests, lock and assets together. |
| A shared UI pair or supported framework line changes | Read the installed pair's migration notes; update exact catalog and lock together. Keep a second consumer on its preceding qualified lock while validating the new pair. | Frozen strict install, `pnpm check`, web/desktop and native checks for the actual affected targets; retain archive and artifact identities. A library fixture does not qualify a product's transitive overrides or devices. |

Roll back source, lock and built assets to the last qualified product release as one change. Preserve old profiles and unresolved command receipts; rolling back client code does not undo a server write or safely reverse a data migration. Restore an old namespace only after proving its ownership. Record withheld targets and any migration still pending rather than claiming the whole product is qualified.

### Apply a recorded copy change

[The copy migration record](scripts/copy-migration.ts) lists the versioned
upgrades of copied files. Each record names the owned path and the exact managed
passage it replaces, so only that field is rewritten and the rest of the product
stays untouched. One record exists today: the guidance passage in `AGENTS.md`.

```sh
pnpm template:migrate -- /absolute/project          # preview and check, read only
pnpm template:migrate -- /absolute/project --apply  # apply the recorded plan
pnpm template:migrate -- /absolute/project --revert # restore the previous passage
```

Preview compiles the plan with the shared repository-mutation kernel and reports
`ready`, `satisfied` or `conflict` with the conflicting path. Apply is refused
when the target no longer matches the recorded passage; the conflict is reported
and local content is preserved. A second application reports `already-satisfied`.
Revert applies the inverse plan only while the target passage is intact. The
command exits 0 for `ready`, `satisfied` and applied results, 3 for a conflict,
4 for an unsupported apply and nonzero for other errors.

`pnpm test:copy:migration /absolute/fresh-copy` repeats the sequence on a real
copy made by `template:copy`: it restores the previous passage, keeps a local
file and the product and Document identities, then previews, applies, checks a
repeated apply, reverts, re-applies and exercises a conflict.

The copy's source revision remains unknown: the record matches one exact passage
rather than a version, and editing it is a conflict instead of a version guess.
Windows apply and recovery are still unsupported by the shared transaction, so
the preview stays portable while an upgrade remains open there. A recorded
passage is one owned field, not a complete product migration. It does not
establish product identities, preserve or move stored data, plan the lockfile
change or make a multi-file upgrade atomic. Splitting an upgrade into independent
transactions does not make the whole upgrade atomic either.

## Qualification record

### Modular frontend qualification in progress

The modular Document integration is under development. No release qualification
is claimed for this worktree. Physical iOS and Android release runs, hosted
signed macOS, Windows and Linux installations, and mobile development
replacement-on and replacement-off runs remain open. Record the actual device or
signing input, revision and result when each becomes available. The existing UI
baseline below applies to its recorded revision.

On 1 January 2027, a disposable TEST copy `signed-desktop-test @signed-test/`
was created with `template:copy` on macOS arm64 (Node 26.15.1). Its own release
identity `dev.zelenko.signed-desktop-test` replaced the sample identifiers;
`pnpm identity:build` and `pnpm release:identity` passed, `pnpm desktop:package`
built the packaged archive, and it was signed with the local `Developer ID
Application: ILLIA ZELENKO (86399583GS)` identity and the hardened runtime.
`codesign --verify --deep --strict` reported the application valid, and
`pnpm test:desktop` on that archive printed `PASS (packaged): desktop routes,
field name, theme, CSP and navigation policy`. The fixture uses the example
application commands inside the copy; it was not notarized or installed through
Gatekeeper, and packaged builds disable live replacement, so update, rollback and
the visible on/off journey remain unexercised there. This is one local signed
run, not its hosted recognition, another macOS release or another platform.

At `741dee4`, the [hosted Linux product live job](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/53146001721/job/164574212193)
passed against a newly copied project. It opened a second real shell window,
refused its attempt to acquire the first window's journal, then exercised update,
refusal, clean restart and rollback. A [Windows runtime-only fixture](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/53146001721/job/164574212279)
passed the same journey after the actual copy failed. The second window was
opened through a test-only event in the disposable compiled Host; the Document
Host and shell window factory were real. These are development runs in one
process, not crash recovery, competing processes or signed-release evidence.
The [overall run](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/53146001721)
failed because Windows project creation is unsupported; its other jobs passed.

At `1a0c320`, [hosted CI](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/52794696893)
passed the full Node 24/26 checks, Linux and Windows desktop jobs, synthetic web
live test and iOS/Android bundle-graph tests. A copied experimental product web
build also passed a Chromium journey with a real persistent browser journal:
denial in a fresh profile, an explicit storage request, create, save, update,
rollback and reopen. The test set site engagement in its disposable browser
profile before the successful persistence request. It does not show that a new
user's browser will grant persistence, prove the updated implementation handled
an operation, persist Document contents, or qualify mobile and signed releases.
Repeat applicable checks for any later revision.

On draft commit `b98ef65`, [hosted CI](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/52589079716)
passed Node 24 and 26, clean-copy and installed-consumer checks, growth with a
deliberate type error, and the single, static and server web journeys in Chromium,
Firefox and WebKit. It exported iOS and Android bundles without booting devices;
those exports do not establish native runtime behavior. Later commits require
their own checks. No live replacement or plugin admission is qualified by that run.

### UI 0.2.0 baseline

[CI on `539151d`](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/51978037854)
ran `pnpm check` on Node 24 and 26. The Node 26 job exercised single-page,
static and server exports in Chromium, Firefox and WebKit and built Hermes
bundles for iOS and Android. Both Windows and Linux ran the Electron development
host, profile isolation and the unsigned packaged app with Electron 45.8.2.

On macOS arm64, a clean clone of that revision passed the frozen install and
`pnpm template:copy` from this guide. The new product saved a title in Chromium
and in its unsigned packaged app. Both showed its own display name and theme
owner. The packaged app used dedicated `userData` and `sessionData` paths.
The source clone stayed clean. The installed UI pair was 0.2.0, from the
[verified npm release](https://github.com/agent-teams-ai/ui-foundation/actions/runs/51973075157).

Native release builds, physical phones, screen readers, signed desktop builds,
installed Safari and managed Docs admission remain open. The Hermes builds
verify bundling only. Repeat the applicable checks for the revision you ship.

### Historical observations

Hosted results belong to commit [`67e2b9b`](https://github.com/agent-teams-ai/typescript-frontend-template/commit/67e2b9b) of 25 December 2026. That commit still had the profiles that [ADR-0003](docs/decisions/0003-frontend-stack-and-template-scope.md) removed, and their results are in [its record](https://github.com/agent-teams-ai/typescript-frontend-template/blob/4a47934/BOOTSTRAP.md#qualification-record). The other rows were observed locally on macOS arm64 using Node 26.12.1 and pnpm 11.28.10, unless a row names another version. The Docs row dates from 21 December 2026. The browser, server theme and packaged desktop rows date from 25 December 2026 and describe a newer tree without a hosted result. The ordinary qualification, iOS, Android and Shared packages rows were repeated on 26 December 2026. Any other row dates from 24 December 2026. Re-run before distribution. These observations are not release receipts. The integration changes and new regression routes above still require results tied to their delivery commit; this historical table does not qualify the changed tree.

| Check | Observation |
| --- | --- |
| Hosted CI | [The run](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/51758917370) passed on Ubuntu 24.04 with Node 24.22.3 and 26.12.1. Both lanes ran `pnpm check`. The Node 26 lane also ran the three web outputs in Chromium. [Portable documentation](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/51758917380) passed separately. |
| Repository admission | [The check](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/51758917786) passed with the Central caller at `d96d1203` and reported `configured_not_qualified`. |
| Portable Docs | The managed source controller refused the local darwin/arm64 coordinates. A new portable Plan reviewed 17 files with no issues. Native Apply, discovery, context and the portable check succeeded. The existing consumer integration, managed state, active profile, qualification contract and OIDC workflow remain with the original repository. |
| Ordinary qualification | After the removal of those profiles `pnpm check` completed on Node 26.15.1 including 33 root tests, 8 editor and theme model tests, Foundation source and scope checks, packed consumers, rejection of a Node builtin in TSX and of a shortened check, renamed installation, lint refusing an unsafe interface change and creation of Document Export plus CSV Format with fresh plans and installed consumers. |
| Browser | Single, static and server exports built. Headless Chromium, Firefox and WebKit from Playwright 1.66.1 passed `test:web`, `test:web:static` and `test:web:server`. The checks cover editing, Enter, themes, browser Back, a narrow viewport, direct routes, HTML and colors before JavaScript, 404 and hydration. A refused title gets the focus back. Composition input ran in Chromium only. Installed Safari and accessibility tools were not run. |
| Request rendering | 80 concurrent requests with four themes on two routes each returned only their own theme, and forged cookies returned the default. Two visitors with different themes saw the same colors before JavaScript and after hydration, and the form saved. CSP for a public site and a production host remain product work. |
| Independent consumer | A new project named `orbit-ui` with the `@orbit/` scope passed portable copy, clean installation, the full source checks and packed consumers, all three web outputs and their browser tests. Slug, URL scheme and package names used the new identity. At that revision the display name remained Document Studio; the current copy route derives a development name. Guide examples keep `@starter/` as teaching vocabulary. |
| New brand | A throwaway third brand worked in a copy after changing only files under `tokens/` and regenerating. |
| iOS | Expo Go 58.0.9 on an iOS 26.3 simulator ran [the native flow](tests/native/document-editor.yaml): cold start, keyboard, saving, both themes, both routes, the back swipe with the draft kept, and a refused title that gets the focus back with its error above the keyboard. Before the move to the shared packages the system appearance and the largest text size were checked by hand. Most text applied a changed size only after the project was reopened. |
| Android | Expo Go 58.0.7 on an Android 16 emulator ran the same flow with the system Back action. A refused title gets the focus back with its error above the keyboard. Before the move to the shared packages return from the background, the system appearance and a text scale of 2 were checked by hand. Changing the text scale while the project runs reloads it in Expo Go and clears the session. |
| Desktop | `test:desktop` passed on macOS arm64 with Electron 45.8.2, for the development host and for the unsigned package. It covers the `app://local/` origin, both routes including a direct entry, the field name, themes, zero CSP reports in normal use, refusal of injected style text, a 404 for a lost asset, blocked navigation and new windows, and a renderer without Node. The development host also passed with `@agent-teams/electron-shell` 0.2.0 and Node 26.15.1. |
| Shared packages | `@agent-teams/ui-theme` and `@agent-teams/ui-tamagui` 0.1.0 and `@agent-teams/electron-shell` 0.2.1 were installed from npm with Node 26.15.1 and pnpm 11.29.1. The SHA-256 of both UI archives matches [the release run](https://github.com/agent-teams-ai/ui-foundation/actions/runs/51904905670) of UI Foundation `ff20f07`. With them passed `pnpm check`, `test:web` in Chromium, `test:desktop` for the development host on macOS arm64, and the native flow on iOS and Android. The template selected 0.1.1 of both UI packages at that observation. Their compiled files are the same as in 0.1.0, so the native flow was not repeated. An earlier build of the packages (`885c20a`) also passed a temporary screen with the shared dialog: opening, a refused empty field, saving with Enter and closing in Chromium, Electron, Android and iOS. Escape and the return of focus were checked in Chromium and Electron, the system Back action on Android. |
| Open | Native release builds and physical devices, screen readers, signed desktop packages and other desktop systems, installed Safari, and managed documentation. |

See the [pinned original qualification record](https://github.com/agent-teams-ai/typescript-backend-template/blob/e2b7b45fd959da32a6dee8f30ea7cc781ed8660b/BOOTSTRAP.md#qualification-record) for the backend starter's own results. Local documentation CI uses [a portable, read-only workflow](.github/workflows/portable-docs.yml) on pull requests, merge groups and pushes to the default branch. Replace it through the managed Docs enrollment process when the repository has a verified identity.

### Central admission policy

The [caller](.github/workflows/repository-admission.yml) pins Central at [`279e401`](https://github.com/agent-teams-ai/.github/blob/279e401def9aba5e47577b657f382ea12b3860df/.github/workflows/repository-admission-check.yml). The recorded hosted result is `configured_not_qualified`; workflow success is not admission qualification. That revision accepts two properties of an application repository.

1. Root `pnpm-lock.yaml` and `bun.lock` can use the remaining 4 MiB read budget, locally and via the GitHub reader. The 871,326-byte lock fits. Other files retain the 256 KiB ceiling.
2. Only the private universal app explicitly sets `skipLibCheck`. Its FMS application root is an independent, non-emitting package with local inputs. Keep strict source checks, desktop, tools and shared libraries fully checked. The app setting also skips diagnostics *inside our own declaration files*. Write owned contracts in checked `.ts` or a fully checked library. Keep ambient declarations minimal. A type error in ordinary source still fails the build.

When upgrading React Native, Expo, React types, Tamagui or TypeScript, run `pnpm --dir apps/universal exec tsc --noEmit --skipLibCheck false --pretty false` for comparison. TypeScript 7.1.2 reported 122 diagnostics, all in dependency declaration files. Track upstream changes and remove the option when the combined declaration graph passes. No patched declarations, diagnostic count threshold or alternate CI baseline is required.

Update the caller only through Central's supported immutable revision workflow. Run the gate against this template and an independent generated repository. Check hosted settings, CI, release and device evidence separately.
