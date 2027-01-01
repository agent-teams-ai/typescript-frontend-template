---
id: architecture.starter
type: explanation
status: active
owner: architecture
summary: Agent authoring path, capability ownership and bounded execution profiles of the TypeScript starter.
related: []
---

# Starter capability ownership

This guide owns the starter's architecture and the path from a new capability to
an executable profile. The template teaches one headless document-title feature
with interchangeable storage and its screens on web, desktop and mobile. Its actual
source and checks define those examples; [BOOTSTRAP.md](../../BOOTSTRAP.md#qualification-record) retains
source-bound evidence. The [modular frontend plan](../plans/modular-frontend.md)
owns the FE0–FE7 delivery cards.

## Choose the work and profile

First name the useful behavior, its semantic owner and its independent
replacement boundary. Keep private helpers inside that cohesive capability.
Select the narrowest existing route that exercises the intended integration:

| Work | Start from | Executable route and boundary |
| --- | --- | --- |
| Define a portable capability or implement its behavior | [Semantic contract](../../packages/document-contracts/src/features/document/application/api.ts), [ordinary consumer](../../tests/consumers/plain.ts) | `pnpm test` and `pnpm test:packed`; application-owned values and ports, portable behavior and explicit storage |
| Show the capability on a screen | [Application composition](../../apps/universal/composition/createDocumentApi.ts), [root layout](../../apps/universal/app/_layout.tsx), [document session](../../apps/universal/src/components/DocumentSession/DocumentSession.tsx) | `pnpm frontend:check`, `pnpm web:single` and `pnpm test:web`; composition selects the adapter, the layout creates its API and screens depend on the contract |
| Add a database, offline client or another runtime | [Conditional infrastructure below](#select-infrastructure-at-its-real-boundary) | Select the owning adapter and qualify the actual target before claiming its guarantees |

The default app uses a static Get Modular composition; experimental web and
unpackaged desktop development builds connect the live session to the browser
Host under their respective origin policies. Plugin admission, mobile live Hosts
and production recovery remain unqualified. Follow the
[modular frontend plan](../plans/modular-frontend.md) for the remaining integration
and qualification. The backend template provides a reference for the authoring
workflow and ownership boundaries.

Before implementation, identify canonical state, current grants, pending work,
resource custody and supported old/new readers or writers. Make the intended
success, rejection and recovery observable in the selected profile. Resolve a
public contract or durable migration with its owner before code depends on it.

## Choose a feature, module or library

A feature groups behavior with one semantic owner. A package defines a reuse and
delivery boundary. These units need not correspond one-to-one: Document is one
feature with two separately consumed packages. Its
[feature card](../../packages/document/src/features/document/README.md) records that
ownership once; the package split does not create two bounded contexts.

Apply the organization's [library-first rule](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#library-first-design-and-deliberate-evolution):
a concern expected to serve several projects starts as an owned library with a
concrete contract and representative independent consumers. Do not wait for
product-local copies to spread. Within one context, extract a shared abstraction
when another real consumer or a concrete repeated need establishes the same
semantics. Similar-looking code across different owners is insufficient.

| Boundary | Select it when | Concrete next step |
| --- | --- | --- |
| Existing feature | Behavior shares its invariants, state and reason to change | Add a use case, domain rule or private helper inside that feature |
| Sub-feature | A cohesive part moves with its parent and remains private to it | Declare the child and expose needed contracts through the parent's republication |
| Sibling feature | A capability has its own owner, invariants or lifecycle | Publish its narrow contracts and declare visible dependency edges |
| Reusable library | A known cross-project concern or independent consumer needs the same behavior | Give one owner the contract, package exports, migration route and installed-consumer proof |

Apply [Clean Architecture](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#clean-architecture-and-ownership),
[SOLID](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#solid-in-practical-terms)
and [DDD/DRY](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#ddd-and-dry)
at these concrete Document boundaries:

| Practice | Example to preserve |
| --- | --- |
| SRP and inward dependencies | `normalizeTitle` owns title rules; `createDocument` coordinates the use case; storage owns IO; the Host selects and closes resources |
| OCP and LSP | Memory and file adapters satisfy the same conditional-write contract, including conflict and unavailable outcomes |
| ISP and DIP | Application code receives `DocumentStore`; a future exporter receives only its read port, without a generic service bag |
| DDD | Document owns revision and title semantics; foreign storage/transport models are translated at their adapter boundary |
| DRY | Keep one normalization rule and one owned store contract/suite; preserve an independent expected-result oracle |

The portable Document package exports `normalizeTitle` for adapters and
composition boundaries that must validate the same title rule. Presentation
continues to depend on the application contract rather than this implementation.

Read the [original FMS v1.1](https://github.com/agent-teams-ai/.github/blob/f5653f5630057524a4ee44e50c16e138442a9b42/docs/architecture/feature-module-standard/v1.1.md)
with the [local mapping](../../architecture/feature-module-standard.json).

## Build the next capability

1. **Start with the semantic contract.** Define useful operations, inputs, typed
   outcomes and their behavioral promises. For an independently consumed or
   replaced boundary, keep a separate contract package without its implementation.
   Declare ports as readonly function-typed properties so strict parameter
   checking rejects narrower implementations. Record meaningful revision,
   error, ordering, cancellation and ownership semantics where they apply.
2. **Implement ordinary behavior.** Put invariants with their domain owner and
   coordinate use cases through consumer-owned ports. The existing
   [application factory](../../packages/document/src/features/document/application/create-document.ts)
   is a concrete starting point. Domain/application code stays free of Node,
   DOM, ORM, transport and UI. Pure functions and local helpers need no artificial lifecycle or extra package.
3. **Choose an IO adapter.** Implement the same semantic port with the selected
   storage or service. Map foreign DTOs at that boundary. Keep validation with
   its semantic owner and persistence/transaction details with the adapter.
   Apply one behavioral contract to each substitute, including failures and
   concurrency within its declared scope.
4. **Connect it at the edge.** Select the implementation in
   [application composition](../../apps/universal/composition/createDocumentApi.ts)
   and create/inject its API in the [root layout](../../apps/universal/app/_layout.tsx).
   `universal.composition` owns only the layout and composition directory.
   Presentation and other route files cannot reach that assembly or a storage
   adapter; they use the contract and UI dependencies. Declare each added route
   in the presentation roots. Keep private helpers inside their feature.
5. **Prove the public boundary.** Build and install the archives outside source
   aliases, exercise useful output and independently specified rejecting cases,
   and connect the actual checks to the profile. Update source ownership and
   adopted policies when the seam changes. A successful import or typecheck alone
   does not establish behavior, release, permissions or runtime qualification.

The contract owner's [shared store suite](../../tests/document/store-contract.ts)
runs the same cases for the memory store and the file store, including stale writes
and concurrent successors. Extend this suite when adding a storage; keep test tooling
outside production dependencies.

These choices implement the shared
[Clean Architecture, SOLID, DDD and DRY practices](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#clean-architecture-and-ownership)
at this starter's real boundaries. Avoid generic repositories, unowned service
bags and duplicated policy. An adapter is an architectural role; independent
installation and lifecycle make it an extension.

The presentation session owns the lifetime of its commands and scoped views. A replacement API or cleanup closes the old session; captured `save`, `load` and retry references cannot reopen it or start a new request. The hook creates a fresh model for each effect setup, including development remounts. A closed view cannot be read or subscribed again. These client guards prevent stale dispatch; the receiver still checks current identity, grants and revision. An uncertain write blocks further session writes; a product needs settlement or idempotency evidence before retrying, since a successful read alone does not prove that a late write has finished.

Keep a new feature's session at the smallest route or workspace that must retain it. Document keeps one root session only because both existing routes share the editor draft. Adding a feature must not start all of its reads at the application root or retain subscriptions after its route closes. Renderer replacement preserves application contracts, pending-work ownership and recovery outcomes.

## Add a second feature and extract a library

When a product needs document export, use that actual behavior to choose the next
boundary. An independent Export feature can consume Document's published read
contract while keeping format selection and delivery with its own owner:

1. **Record the feature card.** Name its purpose, parent, published/consumed
   contracts, modules, state and likely growth seams. Choose a child only when it
   remains private to its parent; independent capabilities become siblings.
   The [Document card](../../packages/document/src/features/document/README.md) shows the fields.
2. **Define the consuming port.** Export needs a read operation and defined
   empty/unavailable outcomes, not Document's storage implementation. Map foreign
   DTOs where semantics change. Keep domain rules and application use cases
   inside the feature, IO in adapters and selection in outer composition.
3. **Publish the intended surface.** Declare the narrow semantic API and actual
   package `exports`; consumers import that public boundary. A sub-feature's
   public or composition contract reaches outsiders through its parent, with
   each republication recorded. Keep capability IDs tied to their semantic owner
   when moving files; a path move alone does not change a contract revision.
4. **Update native architecture inputs.** Extend the existing FMS module/feature
   and layer mapping, curated surfaces, declared `useEdges` and `republications`
   where used. Update the source-dependency and suppression-governance roots,
   then regenerate quality topology through its existing mapper. Forward the
   facts to native FMS; adding a field that the adapter drops does not enforce
   that rule.
5. **Classify tests by ownership.** `module.testRoots` remains the complete test
   census for quality coverage. `module.featureTests` explicitly selects native
   FMS `testRoots` and, when needed, `testFeaturesRoot` for feature-owned tests.
   Use native mirrored or colocated paths for private-feature tests. This
   starter's existing public-package/Host qualification uses an empty selection;
   that classification cannot hide a new private-feature test. A test path alias
   must not manufacture a feature owner.
6. **Extract the reusable boundary deliberately.** For a cross-project export
   concern, start its library at the agreed semantic seam. Keep product policy,
   state, grants and transport adapters with their existing owners. Use the
   [Universal SDK engineering standard](https://github.com/agent-teams-ai/.github/blob/main/docs/universal-sdk-standard.md)
   and this repository's Library profile; do not copy a second implementation
   or assume every architectural layer needs its own package.
7. **Prove independent use.** Add a useful consumer source and an explicit
   profile to `consumers.profiles` in [the toolchain configuration](../../toolchain.config.json).
   Every packed package must occur in at least one installed profile. Extend the
   compiler project references, strict typecheck/lint scope and native topology
   for the new source; a generated package by itself is not qualified. The
   [cleanup route](../../scripts/clean.ts) follows the declared Library-profile
   package roots. Pack and install the new public surface in a clean consumer without
   workspace source aliases. Exercise useful behavior, a real
   refusal and applicable ownership/cleanup. A cross-Host claim needs the same
   artifact in independently wired Hosts for the claimed targets. Update the
   accepted profile and migration notes alongside the implementation.

   `pnpm test:packed` first runs Stack's `consumer:check`. The
   [product supplement](../../scripts/packed-consumers.ts) reads the same roster
   and retains frozen online/offline replay, the portable runtime builtin
   tripwire and the contract variance rejection. Keep both commands: the native
   gate and these additional checks establish different guarantees. Renamed
   copies rewrite the configuration's package identities; growth adds its
   profiles there rather than rewriting the runner's source.

**Native scaffold handoff (Foundation 4.3.3).** Use the existing native
Plan/review/Apply route for new library boundaries. After an applied, committed
receipt, retain the exact Plan, Receipt and original transaction workspace.
Develop from a clean Git-selected source copy containing the created files and
receipts, not by editing the native owner's retained hardlinks. Replacing a
generated file in that original workspace can leave a terminal evidence file
without its canonical counterpart; the native source census correctly refuses
unrecognized files. Keep the original private retirement and recovery evidence,
do not broaden source exclusions, and do not proceed from a pending or unknown
transaction. The [disposable growth qualification](../../scripts/growth-consumer.ts)
demonstrates the handoff and verifies copied output bytes before development.
Follow the [owner's recovery contract](https://github.com/agent-teams-ai/engineering-foundation/blob/main/docs/reference/scaffolding-recovery.md)
for unresolved transactions.

When an independent adapter consumer needs the store contract suite, provide an
owned development/testing entrypoint instead of copying these tests into that
consumer. Keep one reusable suite, preserve the ordinary contract entry's portability,
and keep test-only imports out of production dependencies.
Qualify the entry through its independently installed consumer and an adapter
that violates a meaningful contract. A separate testing package is justified by
that boundary, not required for every feature in advance.

## Keep each owner at the actual seam

| Concern | Owner and required handoff |
| --- | --- |
| Business behavior and port semantics | The feature and its contract owner; adapters preserve useful outcomes and typed rejection |
| Canonical state, drafts and durable schemas | The product's existing state owner; screens borrow access instead of replacing that owner |
| Pending commands, operation identity and effect receipts | Their existing application or receiver owner; a new screen does not repeat or drop original work |
| Grants, authorization and effect permission | Current product authority and the actual receiver at mutation time; compatible types do not grant an effect |
| Resource acquisition and cleanup | The exact acquiring owner, established before acquisition; a borrowed reference transfers no cleanup authority |
| UI rendering, focus and temporary presentation state | The selected UI owner through feature-owned headless ports; qualify continuity in its actual renderer |

Keep the contract revision, package version and durable schema distinct. A contract
change follows its accepted transition; a new package version alone does not
establish behavioral compatibility.

## Document contract semantics

An absent document has revision zero. A valid write trims the title, requires one
to 120 UTF-16 code units and an expected nonnegative safe integer revision, then
asks the store to compare and write atomically within its declared concurrency
scope. A successful write advances the revision by one. A stale command returns
`conflict` with the current revision and leaves state intact. Storage failure,
invalid persisted state or exhausted safe-integer revision returns `unavailable`.
Invalid input is rejected before storage is called. The store receives these
application-validated values and owns its atomic compare-and-write implementation.

Snapshots are detached values. Changing a returned object's properties must not
mutate retained storage state. A write resolves successfully only after its
selected persistence operation completes. Memory and file adapters run the
same semantic contract; the file adapter owns one active adapter instance per
path and demonstrates sequential process restart. It does not promise concurrent
independent writers, power-loss durability or tenant authorization.

## Source and package ownership

| Consumer | Public entry | Selected responsibility |
| --- | --- | --- |
| Semantic contract consumer | `@starter/document-contracts` | Application-owned types without implementation or framework dependencies |
| Ordinary application | `@starter/document`, `/memory` | Portable behavior and its memory adapter |
| Node persistence Host | `@starter/document/node` | Explicit file IO adapter |

The [FMS adoption profile](../../architecture/feature-module-standard.json) owns
actual feature and role facts. Foundation's source policy owns allowed imports.
The quality topology is generated from those facts through FMS's public mapper.
Runtime packages remain independent of the root's development-only Foundation,
FMS, Stack and Docs tooling. The [Library-profile decision](../decisions/0001-portable-library-and-optional-composition.md)
retains the rationale for portable behavior; the
[stack decision](../decisions/0003-frontend-stack-and-template-scope.md) records the
frontend stack and what this template leaves out.

## Select infrastructure at its real boundary

Follow the mandatory [Technology Stack Catalog](https://github.com/agent-teams-ai/.github/blob/main/docs/technology-stack.md)
before selecting infrastructure: verify the newest eligible release, qualify the
exact tuple and pin versions in the existing manifest/catalog and native lock.
Before product capability work, read the [ecosystem ownership map](https://github.com/agent-teams-ai/.github/blob/main/docs/architecture/ecosystem-vision.md#ecosystem-ownership-map)
and [shared administration boundary](https://github.com/agent-teams-ai/.github/blob/main/docs/architecture/ecosystem-vision.md#management-and-shared-administration).
Reuse accepted Orchestrator, Runtime, Platform, Identity and Payments SDK
contracts through narrow owned ports.

For an applicable backend, follow [selected responsibilities](https://github.com/agent-teams-ai/.github/blob/main/docs/backend-stack.md#selected-responsibilities)
and [transport boundaries](https://github.com/agent-teams-ai/.github/blob/main/docs/backend-stack.md#application-and-transport-boundaries):
Fastify and Connect share the public HTTP host; NATS JetStream uses the official
SDK behind an owned adapter with durable pull consumers and one delivery owner.
Preserve its acknowledgment, redelivery and idempotency contracts. UI choices
follow the owning product's accepted decisions and lockfile; React, Zustand and
Electron selection remains product-owned. Use the headless/browser guidance
below when that target applies. These are conditional adoption routes; the
portable example has no HTTP, messaging or IAM implementation.

**PostgreSQL:** implement the semantic store with adapter-local MikroORM under the
[ORM-first policy](https://github.com/agent-teams-ai/.github/blob/main/docs/backend-stack.md#orm-first-persistence-and-direct-driver-exceptions).
Keep entities, EntityManager, driver and transaction handles inside that adapter.
Qualify actual conditional updates, concurrency, transaction rollback, isolation,
schema migration and recovery; the file fixture is not database evidence.

**Offline clients and Sync:** use feature-owned query/watch and command/draft
ports with the [Sync consumer route](https://github.com/agent-teams-ai/sync-foundation/blob/main/docs/integration/consumer-readiness.md).
Keep one admitted upload/retry owner, durable pending work and original receipts.
Local-save, pending/unknown, accepted and observed are distinct facts. Reconnect,
lost acknowledgement, conflict, access expiry, deletion and reopen need the
selected feature's evidence. Offline state does not create a second grant or
effect authority; an emptied queue does not prove a fresh projection.

**Browser, Desktop and isolation:** keep portable behavior behind its existing
ports and add the actual platform, transport or UI adapter. Node tests do not
qualify Chromium, Electron, mobile, worker containment or hostile code. A process,
Worker or valid signature is not isolation evidence.

Product ID, channel and display identity belong to [`product-identity.json`](../../product-identity.json), independent of a brand palette or route. Read [profile and release identity rules](../../BOOTSTRAP.md#product-identity-and-existing-profiles) before rebranding or adopting an existing copy. The desktop Host selects endpoints and fixed connection policy before sessions start; screens cannot change that policy. A connected product owns target revocation, credentials and uncertain-write reconciliation.

For themes, edit the raw manifest and palettes under `tokens/` and regenerate. Use verified foreground roles on their actual surface; an accent background role is not automatically a readable link color. Keep a non-color link cue. Expected brand IDs, labels and colors in consumer tests come independently from raw inputs, so a normal rebrand does not require editing those expectations. A new product-specific contrast pair is validated after overrides under the product's owner.

## Verification and maintenance

Use `pnpm check:changed` for editing feedback, `pnpm check:fast` before handoff and
the complete `pnpm check` before delivery. Ordinary tests, packed
consumers, restart observations, rejecting source-policy cases
and the renamed project each prove different boundaries. A missing tool or an
execution error must not be treated as the expected architecture rejection or a
successful skipped test. The existing command-integrity check also locks the required frontend chain, model tests, token/identity checks and app commands. A removed invocation or nested no-op must fail; browser and packaged-device checks remain explicit platform work.

The [local maintenance route](../../BOOTSTRAP.md#maintaining-the-template) and
[Central starter owner](https://github.com/agent-teams-ai/.github/blob/main/docs/development/maintained-typescript-starter.md)
own producer-impact reviews and coherent updates. Inspect current upstream
source and relevant executed evidence before reusing an example. Current-owner
`main` links above are navigation; exact commits, artifact hashes, commands and
runtime/OS belong to the qualification record. Manifests, catalogs and native
locks own version selection. Read the installed UI packages' `README.md` and `CHANGELOG.md` before an update; select the component version and its exact theme peer together. Existing copies use the [migration route](../../BOOTSTRAP.md#migrate-an-existing-copy), never a fresh scaffold over live source. A newer tutorial, library release or shared rule
does not silently rewrite an accepted pin or certify a copied project's profile.
