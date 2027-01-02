---
id: docs.reference.modular-frontend
type: reference
status: proposed
owner: architecture
summary: Implementation sequence and acceptance cases for a synthetic Document frontend across supported platforms.
---

# Modular frontend: synthetic Document implementation plan

## Current execution

**Outcome.** Demonstrate one editable Document through explicit Get Modular (GM) composition, a built-in advisory contribution, and qualified live replacement where supported. This is a TEST-only workstream: use new synthetic applications, identities and data. Product adoption and release qualification require separate work.

**Scope and authority.** This is the canonical FE0–FE7 plan for the frontend Document example. Its TEST-only scope and acceptance cases take precedence over older duplicate cards in the broader [implementation plan](../../IMPLEMENTATION_PLAN.md). The [organization map](https://github.com/agent-teams-ai/.github/blob/main/docs/plans/modular-architecture.md) coordinates shared owners. [ADR-0003](../decisions/0003-frontend-stack-and-template-scope.md) remains unchanged; [ADR-0004](../decisions/0004-modular-frontend-foundation.md) records the owner's accepted successor for its module, live-update and plugin exclusions and blanket restart-only fallback. Current source and executed evidence, not this decision, establish implementation and qualification.

**Baseline.** Main at `37a137771214c6ca29c47f36c2b0b3226eee80ae` has the portable Document example and accepted minimal-scope decision. [PR #32](https://github.com/agent-teams-ai/typescript-frontend-template/pull/32) is an open candidate, not main; inspect its current head and reconcile its work before implementing any card. Candidate observations below are not delivered guarantees. Preserve and reuse the PR rather than duplicating its work.

**Sequence and priority.** FE0 → FE1 → FE2 is the critical path to an editable Document. FE3 and FE4 depend on the FE1 contract and may proceed independently; FE5 joins them. Prepare FE6 fixtures alongside FE1; accept FE6 and FE7 on the integrated candidate. Each card has one owning boundary: frontend architecture for FE0, Document for FE1, UI for FE2, Host for FE3, Document and EF respectively for the contract and admission in FE4, frontend qualification for FE5 and FE7, and template maintenance for FE6. Shared declaration, composition and lock changes need one integrator.

**Modes.** Static composition always provides the same Document contract and built-in finding. Disabled replacement refuses before loading or acquisition while leaving the feature usable. Live mode is separately authorized at build and Host boundaries. Mobile release uses fixed composition and includes no remote executable loader or development switching path. Neither a preference nor plugin may widen authority.

**Dependencies and stop condition.** GM owns composition and CMS; LMU owns replacement and generation retention; EF owns authoring, admission and revocation; UI Foundation owns shared controls; the frontend Host owns policy, lifecycle and platform integration. Missing supported packages or runtime authority block only the corresponding claim. Finish when the ordered cards and applicable checks pass on their exact revisions, all platform and upgrade gaps are recorded, and no unexecuted or candidate-only evidence is represented as release proof.

## Work cards

### FE0. Reconcile the template rules

1. Compare the delivery base to frontend `37a137771214c6ca29c47f36c2b0b3226eee80ae`. Preserve the stack, UI boundaries, product identity and per-request behavior in [ADR-0003](../decisions/0003-frontend-stack-and-template-scope.md). Record a successor in the decision index replacing its exclusions of modules, live updates and plugins and its blanket restart policy. Keep accepted ADR bytes intact. The [historical profiles](https://github.com/agent-teams-ai/typescript-frontend-template/blob/4a47934/IMPLEMENTATION_PLAN.md#complete-architecture-and-executable-profiles--12-december-2026) are comparison material only.
2. Reconcile `AGENTS.md`, [starter ownership](../owners/starter.md), README, [Bootstrap](../../BOOTSTRAP.md), decision index, copy inventory, architectural profiles and rejecting checks in the same delivery. Find and remove instructions that still enforce a blanket exclusion. Preserve presentation import bans, portable consumers and unrelated scope restrictions. Keep accurate per-platform qualification status throughout.
3. Use the synthetic backend Projects scenario and the portable roles documented here to compare contract definition, explicit composition, ownership and adding a contribution. The [previous backend comparison](https://github.com/agent-teams-ai/typescript-backend-template/tree/aa0986d9dbd607d4b5b48627b1fd0e61228627d0) is historical. Do not open another application as a source for this work. Match the author workflow and ownership rules in the TEST examples. Inspect actual exports, peer ranges and package identity in the TEST lockfile. A private TEST cohort can unblock integration but cannot qualify a public starter.
4. Keep [FMS v1.1](https://github.com/agent-teams-ai/.github/blob/279e401def9aba5e47577b657f382ea12b3860df/docs/architecture/feature-module-standard/v1.1.md) via [the adopted profile](../../architecture/feature-module-standard.json). Compare any accepted GM pin with the current upstream Consumer Module Standard and review the full-document delta. Candidate static GM code does not establish accepted CMS adoption. Record the selected full commit, retained bytes, digest and reviewed differences. Do not silently follow main. Classify all new composition boundaries, include real enforcement in the ordinary check, and prove that an undeclared dependency fails. Keep adoption pending until the checks pass. Update shared guidance and rejecting tests at the library owner if shared semantics change.

#### Consumer Module Standard baseline

The selected upstream candidate is get-modular commit
`1f16208af765a163af63b6076f3e923ed4aae30e`, document
`docs/architecture/common-assembly.md#consumer-module-standard`, complete document
SHA-256 `71911b822e9de8ec3124bf53151429a84e48b39f999bcf390bbc75e898ae6f2f`.
At the recorded inspection, this commit was upstream main; compare it again before adoption. This starter has no accepted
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
- Reconcile the candidate static GM composition in `apps/universal/composition/createDocumentApi.ts` with the integrated candidate rather than building a second root. The Host owns one store per application session. Inject the application facade into `apps/universal/app/_layout.tsx` and `DocumentSession`. Keep construction that acquires resources out of render. Handle setup, pending, failed, retry, ready and teardown. A late setup result closes its own resources without replacing the active session. Isolate server requests, renderer windows and mobile sessions. Navigation within a session must keep the same owner.
- Run the existing store contract against the selected adapters. Prove normal save, conflicting revision, failed read and retry. Omit a required provider and then select two incompatible candidates. Both must fail before opening storage, with the consumer, slot, candidate and remedy visible. Run `pnpm quality:topology:write` only for changed topology, review its diff, then `pnpm architecture:check`, `pnpm test:boundaries` and `pnpm test:packed`. Verify a contracts-only consumer still installs independently.

Fresh copies generate an immutable namespace for their privately owned Document
capabilities, modules and package names from the initial scope and project ID.
This keeps independently evolved contracts distinct; an intentionally shared
contract still needs one published owner. The [two-copy hosted qualification](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/53120886639/job/164495743604)
at `dda401a` used the ordinary copy command, independently packed packages, one
shared GM runtime, both TypeScript versions and rejecting cross-binding controls.
This job is not yet required by the main-branch ruleset. Existing copies and live journals
must retain their old identities until a separately qualified migration. Desktop
profiles still require distinct product ID and channel pairs.

The candidate static Document factory does not own resources or subscriptions.
The candidate Host aborts its scope before draining calls, but cannot yet detach a
disposer-only subscription acquired inside an assembled module before that
drain. Do not generalize it to such modules: establish and test explicit
unsubscribe → drain → provider release with the shared lifecycle owner first.
The candidate module graph's GM scope remains the one resource owner.

The candidate live entry derives its provided capability and literal slot shape
from the owning Document entry. Negative type probes reject a renamed or missing
store slot, wrong capability, incompatible port and extra dependency. Both the
minimum and pinned TypeScript checks run in `check:fast`; runtime admission still
checks untyped candidates before factory or storage access. Scoped and
resource-free alternatives use the same declared shape. Keep this contract tied
to the owning declaration as the feature evolves; do not substitute `any`, a
double cast, a broad record or a duplicated declaration for that contract.

### FE2. Keep state and the screen consistent

1. Leave `apps/universal/src/components/DocumentEditorState` responsible for the draft and pending UI. Save through `DocumentApi.rename({ title, expectedRevision })`. Only the owner's successful compare-and-write can advance the confirmed revision. Resolve a conflict from the current snapshot. On uncertain completion block further writes until the owner can establish settlement; a read alone cannot do so. Never let a delayed result overwrite a newer draft.
2. A second view reads a named, immutable confirmed snapshot through a declared slot. Subscribe only when it must react. Give the subscriber its own resources and detach before drain. Closing the view must leave rename usable. Reopen it to read the latest value. No global bus, duplicate revision cache, resolver in React or command encoded as an event.

**Static candidate and remaining boundary.** The candidate static GM session owns a
confirmed observation store outside the Document module and exposes scoped views
through a required slot. Model tests cover two views, delayed replies, revision
conflicts and detachment on abort. React tests exercise recovery interaction and
confirm that review retains the revision shown to the user; platform-specific
accessibility and release-device qualification remain open.
An unknown write blocks further writes in that session while preserving the
editable draft in memory. A read alone cannot establish that a late write has
settled: safe recovery across sessions needs an owning store's settlement or
idempotency contract. This is not yet implemented. Both the static and live
Document sessions use one confirmed-state owner and scoped views. The
experimental web and unpackaged desktop paths exercise that live session;
mobile integration and release qualification remain open.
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
partition. At `d66baee`, hosted [Linux](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/53122920137/job/164502119154)
and [Windows](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/53122920137/job/164502119328)
tests ran the real LMU browser-authority fixture in the shell's renderer at
`app://local/`, for development and unsigned packaged builds. They exercised
publication, an in-flight call, IndexedDB receipt, reopening and lock release.
Automation injected the TEST fixture; it did not load it through the packaged
application or qualify the product Host, signed releases, macOS or recovery
after process interruption. At that revision, the product browser Host refused
`app://` before acquiring storage, and the ordinary desktop export selected the
off mode. The injected fixture did not implement a product live mode.
At `9043518`, hosted [Linux](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/53124439504/job/164506809323)
and [Windows](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/53124439504/job/164506809406)
reported a secure context and Web Locks, but `persist()` returned false and
`persisted()` remained false for both development and unsigned packaged runs.
This specific runner/profile result is not proof for every installation. The
product required persistence, so those results did not justify enabling it or
downgrading to best effort.

The later unpackaged development profile accepts only `app://local`, uses the
shell's explicit persistent-storage permission, and validates a separate build
snapshot before opening its profile. The [Linux product journey at `741dee4`](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/53146001721/job/164574212193)
passed a fresh copy, two-window journal contention, update, refusal, clean
restart and rollback. The [Windows runtime fixture](https://github.com/agent-teams-ai/typescript-frontend-template/actions/runs/53146001721/job/164574212279)
passed the same journey, but actual Windows project creation failed before the
fixture was made. The test-only second-window trigger uses the real shell factory.
Neither run proves an interrupted update, competing processes or signed-release
recovery. The ordinary and packaged desktop builds remain off; mobile live
authority and desktop crash recovery still need supported contracts and evidence.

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

Use a Document title review as the first point. Use a synthetic example of an advisory title finding and the actual EF author contract. The Document owner defines one input schema, result, ordering, unavailable behavior and display policy. Keep mandatory title validation and writes in Document. An optional advisory finding may disappear without blocking save. A plugin gets only the authorized value, never the store or Host services.

Document is the sole authority for the title-review contract and its schema;
the author imports that published contract rather than copying its shape or
revision. The owner declares a single ordered `collect` point and aggregation,
including invalid results, isolated contributor failures and unavailable
behavior. Fixed built-ins and admitted contributions use that same point; do not
make a parallel frontend registry or a second schema. EF owns the author kit,
installed bytes, admission and revocation. If its supported API cannot express
this advisory point, send EF the concrete failing case and use only a clearly
labelled TEST fixture until the shared owner supplies a supported route. The
frontend owns rendering and save policy, never the plugin's authority.
The narrow reusable option is an EF-owned data-only collect contract and
conformance fixture, with the Document point depending on it and Host policy
remaining local. An initial contract and fixture might take roughly 100–300
lines before Host adapters; the EF owner must estimate the real admission work.
This avoids a second local mechanism but depends on the owner's supported
cohort; a TEST prototype alone does not establish a stable cross-consumer SPI.

- Render a built-in review through the same feature contract. Select fixed contributors at composition. Let EF own dynamic admission, rows and revocation. Do not mutate a prepared static list. Keep the public point in the owner's contract. An independent author depends on this contract and supported author tools alone. Derive manifest and types with Kit, without hand-maintained revision tables. Keep implementation imports and access to GM in the Host.
- Bind each review request to the editor session, draft change and active contribution generation. A repeated title after two edits still has a different draft identity. A newer request for the same text also supersedes the old one. Send only the permitted title input. Accept zero or one finding per reviewer and attribute it at the Host. Publish valid answers in the explicit application order regardless of completion order. Show unavailable results separately from a successful empty answer. Never await review in save. Hold one result across an edit and a successful save to prove both properties. Disable one reviewer during a request and preserve the valid results of its siblings.
- In a clean synthetic consumer pack and admit plugin A through the actual supported TEST path. Show its distinct finding. Deny a second request without granting a capability. An incompatible required schema must fail before execution. Replace A with compatible B under the enabled policy while A has pending work. Verify old actions are refused, stale results discarded, subscriptions released and B visible once. Disable B, retain built-in review and save. Verify denial under disabled policy separately.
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
At that revision `check` can refuse an operation and `observe`
returns no finding. `add` is for a view or menu action. Use the agreed
data-only `collect` route for the installed advisory. EF owns delivery of
ordered contributions, isolated failures, schema
validation and generation-scoped revocation. Do not recast an advisory as a
blocking `check` merely to fit the current API.

### FE5. Prove the same journey on every target

In a fresh renamed disposable TEST copy, load a document, edit and save, navigate away and back, retain a newer draft during replacement, observe the authorized finding, reject an unauthorized contribution, disable the plugin, save again and close. Repeat the disabled-replacement path. Check the visible result, actual stored revision and final resource ownership. Keep test-only markers outside the production API. The first qualification can use a packaged module pair without remote code distribution.

Install the exact selected public packages with the template's locked,
script-free install route, make the disposable copy using the documented copy
command and a distinct TEST identity outside the source tree, build and start
its ordinary app, then record commands, package/source revisions and the visible
on/off journey. Install a separately packed TEST contribution through the
supported admission path; record a refusal if that path is unavailable instead
of substituting a mock and claiming admission. An exact private TEST cohort may
exercise an unpublished seam separately, labelled with source and archive
digests; it cannot qualify the public install. Preserve the copy and evidence
until reviewed, then remove only that owned TEST data. No real application or
its credentials, identities or data are involved.

The release rows describe eventual product qualification. During this iteration
exercise only disposable TEST builds and test identities; where signing, a
physical device, a supported authority or host is unavailable, leave that exact
row open and hand off its missing input immediately. No simulator or export
stands in for physical-device evidence. On this Mac use only Simee for mobile
emulation; if unavailable, keep that check open and continue independent work.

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

The retained-copy path records a versioned digest of selected initial files and
offers read-only comparison as described in [Bootstrap](../../BOOTSTRAP.md#starting-another-project).
One versioned record in [the copy migration record](../../scripts/copy-migration.ts)
replaces the owned guidance passage and offers preview, apply and reversal through
the shared repository-mutation kernel; a hosted job repeats it on a fresh copy
as described in [Bootstrap](../../BOOTSTRAP.md#apply-a-recorded-copy-change). The source revision
remains unknown, Windows apply stays unsupported, and neither record establishes
provenance, qualifies Windows copy, migrates a whole copy, or closes any
acceptance item below.

1. Version shared UI, GM, LMU, EF and tool dependencies at their source. Use Renovate for versioned packages, compatible lock changes and reviewable PRs. Pin reusable Central workflows by reviewed revision. Keep product names, storage identities, platform grants, distribution and UI choices local. Share a deterministic migration or conformance check with Engineering Foundation or its existing tool owner when the same change crosses templates.
2. For copied files record a versioned migration with source range, target, owned paths, expected original structure, preview, explicit apply, check and reversal. Update only owned fields. A second application produces an empty diff. An edited target reports a conflict with its path and preserves local content. A failed apply restores the previous consistent set. Never regenerate an existing product from the starter.
3. On every starter release, use the existing qualification jobs for two independent TEST fixtures. Create a disposable TEST project with the documented `pnpm template:copy` command with a new TEST destination. Upgrade a synthetic copy of the previous supported release with a changed screen, custom feature, branding and stored revision. Check the diff, second run, conflict, rollback, install and FE5 behavior. Verify both outside the source workspace with frozen dependencies, no workspace links, private registry access or organization account required for ordinary development.
4. Give an independent author a fresh TEST project, the guide, public contract and matching author archives. Add one contribution in the copied TEST app. Record which files changed. Reject duplicated schemas, wiring inventories and unrelated edits. To check portability, reuse the exact packed contribution in another synthetic TEST composition providing the same contract. Do not ask the author to reimplement it there. This exercises Document, separately from the History portability check in EF. It cannot qualify a product or general stable SPI.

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

Run existing `pnpm check` on the integrated candidate, including packed, boundary, copy and rename checks. Run the target-specific paths and required CI on the actual delivery revisions. Use the [qualification record](../../BOOTSTRAP.md#qualification-record) for commit, package set, platform and mode, observed results, first failure, owner and recovery. Keep prior results scoped to their versions. A desktop export, simulated update, development device or unsigned artifact proves only its own step. Finish independent work when a platform is blocked. Do not mark the cross-platform template ready while a required platform, upgrade or release path is outstanding.
