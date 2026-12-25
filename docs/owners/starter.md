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
an executable profile. The template teaches one headless document-title feature,
interchangeable storage, explicit GM composition, a bounded live-update adapter
and an independent plugin-author exercise. Its actual source and checks define
those examples; [BOOTSTRAP.md](../../BOOTSTRAP.md#qualification-record) retains
source-bound evidence and [the implementation plan](../../IMPLEMENTATION_PLAN.md)
owns current delivery work.

## Choose the work and profile

First name the useful behavior, its semantic owner and its independent
replacement boundary. Keep private helpers inside that cohesive capability.
Select the narrowest existing route that exercises the intended integration:

| Work | Start from | Executable route and boundary |
| --- | --- | --- |
| Define a portable capability or implement its behavior | [Semantic contract](../../packages/document-contracts/src/features/document/application/api.ts), [ordinary consumer](../../tests/consumers/plain.ts) | `pnpm test` and `pnpm test:packed`; application-owned values and ports, portable behavior and explicit storage |
| Assemble selected implementations with GM | [Declaration](../../packages/document-gm/src/features/document/composition/document.declaration.ts), [implementation](../../packages/document-gm/src/features/document/composition/document.module.ts), [feature group](../../packages/document-gm/src/features/document/composition/document.group.ts), [static root](../../packages/document-gm/src/composition/document.root.ts) | `pnpm demo memory 0 "First document"`; Host-owned store, complete preparation and one activation scope |
| Replace a GM-built capability while work remains in flight | `@starter/document-gm/live`, [live Host exercise](../../tests/document-gm/live-document.test.ts) | `pnpm test:live`; trusted cooperative finite-work Node profile with the exact public LMU release |
| Author an independently installed plugin | [Author project](../../examples/plugin-author), [EF author-kit contract](https://github.com/agent-teams-ai/extension-foundation/blob/main/packages/README.md#build-a-contract-only-review-author) | `pnpm test:plugin-author`; isolated private Review/Quota development profile and its existing signed artifact/GM/LMU Host |
| Add a database, offline client or another runtime | [Conditional infrastructure below](#select-infrastructure-at-its-real-boundary) | Select the owning adapter and qualify the actual target before claiming its guarantees |

The static example remains useful for an ordinary library consumer. For a
cohesive product feature, follow the mandatory
[live-update-first rule](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#live-update-first-start-here):
use the shared operation where the actual profile is qualified; otherwise record
the bounded fallback, reason, owner, missing evidence and exit in the existing
plan or ADR. Installing a package or completing this template's example does not
qualify another product's authority, deployment or compatibility promises.

Before implementation, identify canonical state, current grants, pending work,
resource custody and supported old/new readers or writers. Make the intended
success, rejection and recovery observable in the selected profile. Resolve a
public contract or durable migration with its owner before code depends on it.

## Choose a feature, module or library

A feature groups behavior with one semantic owner. A package defines a reuse and
delivery boundary. A GM module defines a composition boundary. These units need
not correspond one-to-one: Document is one feature with four separately consumed
package surfaces and one GM implementation. Its [feature card](../../packages/document/src/features/document/README.md)
records that ownership once; the package split does not create four bounded contexts.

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
| GM module | Implementations are selected independently, or resources/lifecycle need an explicit seam | Add an inert declaration, implementation entry, group membership and independent wiring oracle |
| EF plugin | An extension is independently packaged or installed under a Host contract | Use the existing artifact/contribution path and qualify the actual Host integration |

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

Read the [original FMS v1.1](https://github.com/agent-teams-ai/.github/blob/f5653f5630057524a4ee44e50c16e138442a9b42/docs/architecture/feature-module-standard/v1.1.md)
with the [local mapping](../../architecture/feature-module-standard.json), the
[adopted CMS](https://github.com/agent-teams-ai/get-modular/blob/0a7d5ed2b0a95d517ffcd3dac94373d1164a5f64/docs/architecture/common-assembly.md#consumer-module-standard)
and its [local scope](../../architecture/consumer-module-standard.json).
The current [feature design](https://github.com/agent-teams-ai/get-modular/blob/main/docs/guides/module-authoring.md#2-designing-a-feature)
and [split recipes](https://github.com/agent-teams-ai/get-modular/blob/main/docs/guides/module-authoring.md#8-when-and-how-to-split)
provide the complete worked examples; review their delta before changing an adopted pin.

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
   DOM, ORM, transport, UI and GM registration machinery. Pure functions and
   local helpers need no artificial lifecycle or extra package.
3. **Choose an IO adapter.** Implement the same semantic port with the selected
   storage or service. Map foreign DTOs at that boundary. Keep validation with
   its semantic owner and persistence/transaction details with the adapter.
   Apply one behavioral contract to each substitute, including failures and
   concurrency within its declared scope.
4. **Declare real composition seams.** Keep GM capability descriptors in
   `@starter/document-gm-contracts`, implementation entries in
   `@starter/document-gm`, and Host selection at the outer root. Use the public
   builders and descriptor-derived maps under the accepted
   [CMS profile](../../architecture/consumer-module-standard.json). Declarations
   stay inert; preparation validates complete wiring before construction.
   Fixed private dependencies remain ordinary imports.
5. **Integrate with the existing Host.** Supply the narrow preparation, authority
   or effect-receiver port required by the selected profile. An additional
   module reuses that Host's coordinator, state and resource owners. A genuinely
   independent activation domain needs distinct canonical authority/state and
   useful sibling-work/teardown evidence; it must not create a second coordinator
   over the same live authority.
6. **Prove the public boundary.** Build and install the archives outside source
   aliases, exercise useful output and independently specified rejecting cases,
   and connect the actual checks to the profile. Update source ownership and
   adopted policies when the seam changes. A successful import or typecheck alone
   does not establish behavior, release, permissions or runtime qualification.

Keep each inert declaration in `*.declaration.ts`, its wiring in `*.module.ts`
and the feature's static module list in `document.group.ts`. The
[static root](../../packages/document-gm/src/composition/document.root.ts) lists
`documentGroup` in `modules` and uses `documentEntry` only for the `roots` mapping.
The [Host](../../packages/document-gm/src/composition/run-document.ts) owns the
store and lifetime; its [input](../../packages/document-gm/src/composition/host-store.inputs.ts)
uses a separate [declaration](../../packages/document-gm/src/composition/host-store.declaration.ts).
The package's original public specifiers remain available through its barrel.

The [CMS check](../../scripts/check-cms.ts) passes Foundation's observed source
graph for the adopted roots to native `checkModuleLayout`; it does not maintain
another parser. The [static-root conformance tests](../../tests/document-gm/conformance.test.ts)
call the actual `prepareDocument` through native `checkNamespaces`, `checkWiring`,
`isolate` and `smoke`. Keep the binding oracle independent of the completed plan.
The contract owner's [shared store suite](../../tests/document/store-contract.ts)
uses `contractSuite`/`runContractSuite` for the memory reference fake and the file
implementation, including stale writes and concurrent successors. Extend this
same suite when adding a substitute; keep test tooling outside production
contract dependencies.

These choices implement the shared
[Clean Architecture, SOLID, DDD and DRY practices](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#clean-architecture-and-ownership)
at this starter's real boundaries. Avoid generic repositories, unowned service
bags and duplicated policy. An adapter is an architectural role; independent
installation and lifecycle make it an extension. Follow the
[EF extension model](https://github.com/agent-teams-ai/extension-foundation/blob/main/docs/architecture/extension-model.md)
when that distribution boundary is needed.

## Add a second feature and extract a library

When a product needs document export, use that actual behavior to choose the next
boundary. An independent Export feature can consume Document's published read
contract while keeping format selection and delivery with its own owner:

1. **Record the feature card.** Name its purpose, parent, published/consumed
   contracts, modules, state and likely growth seams. Choose a child only when it
   remains private to its parent; independent capabilities become siblings.
   Use the [owner's feature-card fields](https://github.com/agent-teams-ai/get-modular/blob/main/docs/guides/module-authoring.md#2-designing-a-feature).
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
6. **Wire an actual composition seam.** Where GM applies, follow the
   [add-module recipe](https://github.com/agent-teams-ai/get-modular/blob/main/docs/guides/module-authoring.md#3-add-a-new-module):
   descriptor, inert declaration, wiring-only implementation, feature group and
   root. Extend complete descriptor unions/maps and the independently written
   oracle. Check native layout, namespaces, wiring, `isolate` and the real root's
   `smoke`; reuse the existing live Host when the feature joins its domain.
7. **Extract the reusable boundary deliberately.** For a cross-project export
   concern, start its library at the agreed semantic seam. Keep product policy,
   state, grants and transport adapters with their existing owners. Use the
   [Universal SDK engineering standard](https://github.com/agent-teams-ai/.github/blob/main/docs/universal-sdk-standard.md)
   and this repository's Library profile; do not copy a second implementation
   or assume every architectural layer needs its own package.
8. **Prove independent use.** Add a useful consumer source and an explicit
   profile to the existing [installed-consumer route](../../scripts/packed-consumers.ts).
   Every packed package must occur in at least one installed profile. Extend the
   compiler project references, strict typecheck/lint scope and native topology
   for the new source; a generated package by itself is not qualified. The
   [cleanup route](../../scripts/clean.ts) follows the declared Library-profile
   package roots. The CMS reference routes remain required; additional
   composition roots are checked through the existing FMS mapping and native
   layout. Pack and install the new public surface in a clean consumer without
   workspace source aliases. Exercise useful behavior, a real
   refusal and applicable ownership/cleanup. A cross-Host claim needs the same
   artifact in independently wired Hosts for the claimed targets. Update the
   accepted profile and migration notes alongside the implementation.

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
consumer. Follow [CMS contract testing](https://github.com/agent-teams-ai/get-modular/blob/main/docs/architecture/common-assembly.md#testing-modules):
keep one reusable fake/suite, preserve the ordinary contract entry's portability,
and keep Conformance and test-only imports out of production dependencies.
Qualify the entry through its independently installed consumer and an adapter
that violates a meaningful contract. A separate testing package is justified by
that boundary, not required for every feature in advance.

## Keep each owner at the actual seam

| Concern | Owner and required handoff |
| --- | --- |
| Business behavior and port semantics | The feature and its contract owner; adapters preserve useful outcomes and typed rejection |
| Canonical state, drafts and durable schemas | The product's existing state owner; generations borrow admitted access instead of replacing that owner |
| Pending commands, operation identity and effect receipts | Their existing application/receiver owner; a new generation preserves original work and its retry/reconciliation policy |
| Graph, capability revisions and selected bindings | GM within the adopted CMS scope; Host supplies selected factories and receives constructed roots |
| Signed artifacts, contributions and dependency planning | EF's selected public mechanisms and private qualified profile; the product admits exact artifacts before evaluation |
| Grants, authorization and effect permission | Current product authority and the actual receiver at mutation time; signatures and compatible types do not grant an effect |
| Preparation, publication, retained generation work and retirement | The shared LMU operation for the selected activation domain, using the Host's supplied ports and finite limits |
| Resource acquisition and cleanup | The exact acquiring owner, established before acquisition; a borrowed reference transfers no cleanup authority |
| UI rendering, focus and temporary presentation state | The selected UI/shell owner through feature-owned headless ports; qualify continuity in its actual renderer |

Keep semantic contract revision, package version, artifact digest, configuration
revision, durable schema, invocation identity and runtime generation distinct at
real crossing seams. GM's current exact-revision binding and EF's contribution
revision rules retain their own owners. A contract change follows its accepted
transition; renaming an implementation or incrementing a package version does
not establish behavioral compatibility. Read the current
[GM authoring guide](https://github.com/agent-teams-ai/get-modular/blob/main/docs/guides/module-authoring.md)
and the consumer's exact adopted standard before changing descriptors.

Preserve GM's structured failure and stable diagnostic codes, including the
`created`/`returned` construction handoff for its real cleanup owner. Work failure
and cleanup failure remain separate observations. Use the
[Resources contract](https://github.com/agent-teams-ai/get-modular/blob/main/packages/resources/README.md)
for actual owned cooperative cleanup. Add
[Observation](https://github.com/agent-teams-ai/get-modular/blob/main/packages/observation/README.md)
only when a consumer needs to follow replaceable values; its subscriptions do not
own canonical state, durable event delivery or effect permission.

## Use the complete supported lifecycle

The [live adapter](../../packages/document-gm/src/composition/live-document.ts)
exposes `createDocumentPreparation(store, load)` as the existing LMU
`PreparationPort`. The Host calls LMU's `createUpdateRuntime` directly and
retains its original operation handles. There is no reduced update facade hiding
publication, adoption, reconciliation or cleanup. The loader receives its exact
generation's GM resource owner and returns an inert, already admitted Document
entry. The Host binds that exact trusted implementation to the candidate; any
dynamic artifact loading must first follow the owning full admission/preflight
route. GM preparation then precedes factory execution and resource acquisition.
Canonical Document state stays in the borrowed store. The
[memory authority fixture](../../tests/fixtures/live-authority.ts) teaches the
publication contract with finite retained receipts; a real authority requires
its own storage and recovery evidence.

The [FMS profile](../../architecture/feature-module-standard.json) maps this file
as a Host `moduleComposition` adapter, using the accepted CMS placement precedence.
It composes one runtime-selected, already admitted Host entry per generation; it has no
local `implement` module or source-owned feature group. The supplying Host keeps
its own declaration/module layout and admission obligations. The static feature's
`documentGroup` belongs to the separate static root shown above. Native layout
checks inspect observed source files and imports; they do not prove `prepare`
arguments, loader authority or production dynamic admission. This live exercise
remains TEST, with production dynamic adoption and G1 qualification separate.


Use the maintained [LMU Host-port and ownership contract](https://github.com/agent-teams-ai/live-module-updates/blob/main/docs/architecture/cooperative-operation-usage.md)
for the actual operation:

- Check compatibility and current admission against inert metadata before
  candidate code or resource acquisition. Give partial, failed, late and successful
  preparation one reachable owner; preserve the caller's initial owner when
  construction fails before transfer. Readiness precedes useful candidate work.
- Admit new work to the selected generation while retained A invocations keep
  their bound entry across `await` and nested work. Continued computation does not
  preserve stale write permission: the actual receiver checks current authority
  and revision when applying the effect.
- Observe publication separately from adoption, useful output and retirement.
  `firstPublication` preserves the first actual observation; `inspect()` gives
  current knowledge and explicit `reconcile()` resolves the original uncertain
  attempt. An unknown publication remains unknown until that authority resolves
  it. Do not wait for A's retirement from the A operation whose settlement it needs.
- Close ingress, request cancellation, drain actual admitted work and release
  only the exact owner's resources. An abort request or observation deadline
  does not prove physical stop. Preserve incomplete cleanup and original receipts;
  retry only through the responsible owner's supported path.
- Before changing state/schema or retained accesses, qualify old/new read and
  write compatibility for every admitted generation. Live code replacement does
  not migrate data, undo effects or replace the LMU coordinator itself. An
  incompatible substrate uses its separately owned handoff or controlled restart.

The [live exercise](../../tests/document-gm/live-document.test.ts) holds A while B writes the
same Host-owned store, checks the resulting A revision conflict, refuses an
incompatible candidate before acquisition and observes exact native resource
release. Its finite trusted Node profile does not promise hostile-code isolation,
crash-durable authority, streams, remote callback leases, arbitrary background
work or another runtime. The
[LMU agent reference](https://github.com/agent-teams-ai/live-module-updates/blob/main/docs/architecture/agent-module-reference.md)
locates the maintained ordinary, composed, signed, browser and native recovery
profiles when a stronger integration is actually selected.
For a larger composed capability, study the owner's
[connected 256-processor closure](https://github.com/agent-teams-ai/live-module-updates/blob/main/tests/qualification/composed-document/README.md#one-connected-256-processor-closure).
Keep each invocation bound to one coherent generation across the whole graph;
replacing individual helpers independently requires its own compatibility and
ownership contract.

The plugin-author project follows the separate EF kit's semantic contract.
Authors implement `review`, `publishFinding` and `admitQueue` using ordinary local
TypeScript helpers. The current semantic contract is receiver-free: export
closures, ordinary functions or explicitly bound methods, without implicit `this`.
The kit owns strict compilation, artifact/signature handling
and its installed Host journey. Keep that kit's frozen tools and EF/GM/LMU cohort
isolated from the template's root lock and its live-profile LMU artifact. A passing
private author exercise does not publish a stable product SPI or admit a plugin
to a production Host. Use `pnpm plugin:author` with the [README arguments](../../README.md#live-modules-and-independently-authored-plugins)
to retain an independent editable project and its newly generated evidence.
The [provenance record](../../tests/fixtures/plugin-author/provenance.json) owns
the exact kit/contract identities; [its E2E](../../tests/plugin-author.e2e.ts)
also rejects a changed UTF-16 semantic implementation. Read the kit's actual manifest and
[owner instructions](https://github.com/agent-teams-ai/extension-foundation/blob/main/packages/README.md#build-a-contract-only-review-author)
for its platform, source limits and retained evidence.

The retained kit also supplies an editable `project/` source packet. Copy it to
an independent installation before adapting its project-owned selection,
configuration, state, authority and resource ports; follow the
[exact retained project integration guide](https://github.com/agent-teams-ai/extension-foundation/blob/d05149a0074198504dd24edbc02f24c008098deb/fixtures/composed-review-consumer/README.md).
Its own frozen lock selects LMU 0.4.0 and actual public EF/GM/Effect imports.
The compiled TEST Host keeps its separate LMU 0.2.0 qualification; neither
installation supplies imports for the other. The native author command compiles
and executes `project-review-integration-v1`, recording its own LMU binding and
runtime observations under `project`. The selected packet exercises independently
owned Review and Quota domains, a shared inert requirement, separate replacement
and retirement, and old executable/contract compatibility. The dependency-backed
author route is limited to the owner's locked `strip-ansi-v1` profile. This
private packet retains the owner's integration and qualification requirements
when adopted into a product Host.
Retain each profile's original evidence and the [single provenance record](../../tests/fixtures/plugin-author/provenance.json).

For a project with several independent extensions, read the owner's current
[two-domain reference](https://github.com/agent-teams-ai/extension-foundation/blob/main/fixtures/composed-review-consumer/README.md#compose-independent-domains-in-one-project).
Choose a coherent replacement closure for connected capabilities; choose
separate LMU domains when canonical heads, resources and lifetime really are
independent. A shared inert artifact does not create a callable GM dependency
or an authority grant. Keep extension-point contracts with their semantic
owners, and reuse common preparation/custody mechanics only at a demonstrated
shared boundary. EF owns selection, GM owns explicit composition, Effect owns
the acquired scope, LMU owns generation lifetime, and the project owns the
configuration, state and actual effect authorization. The new owner's
reference is not an automatic partitioner, global transaction or general
plugin Host. EF #100 additionally qualified PostgreSQL reconstruction at the
provider boundary. That result does not certify a target product or this
template's in-memory project for durable recovery. See the
[adoption plan](../../IMPLEMENTATION_PLAN.md#current-ef-multi-plugin-adoption--13-december-2026)
for the exact retained cohort and independently executed evidence.

Keep the selected executable ABI/GM descriptor `document/review-rule@2` and Host
facade `fixture/review-invocation@2` separate from the EF point/settings payload
`document/review@1` / `document/review-rule@1`. Follow the
[owner's revision matrix](https://github.com/agent-teams-ai/extension-foundation/blob/main/packages/README.md#integrate-the-selected-review-host-profile)
when evolving them. The compiled TEST Host captures flat `title` and `publish`
inputs before its first suspension; this does not establish general deep-copy
semantics. The kit carries the published EF 0.2.0 archives next to its private `0.0.0`
TEST packages. Adopt them as one qualified cohort, with the matching contract
image and native provenance.

The root development dependency is the unchanged workspace image of that
retained contract in `fixtures/ef-document-review-contract`. Its package manifest,
JavaScript and declarations are native artifact bytes; update them from the
qualified archive together. The independent author route compares all three
files with its separately installed archive before compilation. Keep this fixture
outside handwritten formatting and identity-rewrite roots, and keep it
development-only. The root uses the ordinary `workspace:` dependency protocol.
Its dedicated source boundary permits no dependencies. The exact fixture root
is classified as an external artifact in the native FMS quality projection;
handwritten source, tooling and test coverage remains unchanged.

For product Host integration, start with EF's [authoring and qualification route](https://github.com/agent-teams-ai/extension-foundation/blob/main/packages/README.md#authoring-and-qualification-route)
and [selected Review Host profile](https://github.com/agent-teams-ai/extension-foundation/blob/main/packages/README.md#integrate-the-selected-review-host-profile).
They map private packages, catalog, planning, artifact capture and native profiles
to their owners; ordinary semantic authors keep the contract-only route above.
Core's [exact point and operation contracts](https://github.com/agent-teams-ai/extension-foundation/blob/main/packages/core/README.md#exact-point-and-operation-contracts)
use `matchPointContributions` to bind each exact point ID/revision to its operation
(`add`, `observe`, `decorate` or `replace`) and payload contract ID/revision.
Keep these bindings distinct from the executable ABI, GM descriptor and LMU facade;
use the matching qualified private artifact profile without claiming a stable SPI.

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
| GM contract consumer | `@starter/document-gm-contracts` | Inert descriptors and capability types without the feature implementation |
| GM Host | `@starter/document-gm`, `/host` | Implementation entries and static outer composition |
| Live GM Host | `@starter/document-gm/live` | Preparation adapter for the Host's existing LMU operation |

The [FMS adoption profile](../../architecture/feature-module-standard.json) owns
actual feature and role facts; the [CMS profile](../../architecture/consumer-module-standard.json)
owns accepted composition scope. Foundation's source policy owns allowed imports.
The quality topology is generated from those facts through FMS's public mapper.
Runtime packages remain independent of the root's development-only Foundation,
FMS, Stack and Docs tooling. The [Library-profile decision](../decisions/0001-portable-library-and-optional-composition.md)
retains the rationale for portable behavior and optional composition; the
[profile decision](../decisions/0002-explicit-module-contracts-and-qualified-live-and-plugin-profiles.md)
records the explicit GM contract and qualified live/plugin additions.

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
When the update authority itself needs durable storage, public LMU 0.4.0 supplies
the separate [`live-module-updates/postgres` Host](https://github.com/agent-teams-ai/live-module-updates/blob/main/docs/architecture/cooperative-operation-usage.md#selected-single-host-postgresql-authority).
Its selected profile uses one Linux Node process, PostgreSQL 19.0, matched
MikroORM 7.2.13 peers and an inherited exclusive lock held by that process. Follow
the owner's `openPostgresAuthorityStore` install/open/close and native recovery
qualification; preserve original attempt history and retain session custody until
cleanup completes. This supplies the existing LMU authority; application effects,
Document persistence and grants still need their own actual owner contracts.
The starter's finite live example installs no PostgreSQL peers and makes no
database recovery claim.
For the editable EF project packet, follow its
[optional PostgreSQL composition](https://github.com/agent-teams-ai/extension-foundation/blob/main/fixtures/composed-review-consumer/README.md#optional-postgresql-composition):
each new Host session gets fresh owned scratch while original durable identities
remain unchanged; scratch creation cannot settle another owner's cleanup debt.

**Offline clients and Sync:** use feature-owned query/watch and command/draft
ports with the [Sync consumer route](https://github.com/agent-teams-ai/sync-foundation/blob/main/docs/integration/consumer-readiness.md).
Keep one admitted upload/retry owner, durable pending work and original receipts.
Local-save, pending/unknown, accepted and observed are distinct facts. Reconnect,
lost acknowledgement, conflict, access expiry, deletion and reopen need the
selected feature's evidence. Offline state does not create a second grant or
effect authority; an emptied queue does not prove a fresh projection.

**Browser, Desktop and isolation:** keep portable behavior behind its existing
ports and add the actual platform, transport or UI adapter. Follow the
[GM target boundaries](https://github.com/agent-teams-ai/get-modular/blob/main/docs/guides/consumer-quickstart.md#portable-headless-boundaries)
and [LMU target references](https://github.com/agent-teams-ai/live-module-updates/blob/main/docs/architecture/agent-module-reference.md#what-is-and-is-not-qualified).
Node tests do not qualify Chromium, Electron, mobile, worker containment or
hostile code. A process, Worker or valid signature is not isolation evidence.

LMU's source-qualified 0.5.0 adds the
[`live-module-updates/browser` authority](https://github.com/agent-teams-ai/live-module-updates/blob/main/docs/architecture/cooperative-operation-usage.md#browser-local-durable-authority):
native IndexedDB plus one held Web Lock per activation domain, using the same
durable-coordination contract as the PostgreSQL adapter. Check the owner's [publication status](https://github.com/agent-teams-ai/live-module-updates/blob/main/docs/status.md)
and select the providing artifact before adoption; this starter's public 0.4.0
does not export `/browser`. The source-qualified targets are Chromium 159.0.8154.6
and a sandboxed Electron 45.5.0 renderer on Linux x64. Persistence permission UX,
stable origin/session identity, artifact availability and business data remain
application-owned. Follow explicit create/reopen and complete session-close
semantics; this navigation does not add a browser implementation to the starter.

## Verification and maintenance

Use `pnpm check:changed` for editing feedback, `pnpm check:fast` before handoff and
the complete `pnpm check` before delivery. Run the selected live/plugin profile's
real command and preserve its required prerequisites. Ordinary tests, packed
consumers, native restart/resource observations, rejecting source-policy cases
and the renamed project each prove different boundaries. A missing tool or an
execution error must not be treated as the expected architecture rejection or a
successful skipped test.

The [local maintenance route](../../BOOTSTRAP.md#maintaining-the-template) and
[Central starter owner](https://github.com/agent-teams-ai/.github/blob/main/docs/development/maintained-typescript-starter.md)
own producer-impact reviews and coherent updates. Inspect current upstream
source and relevant executed evidence before reusing an example. Current-owner
`main` links above are navigation; exact commits, artifact hashes, commands and
runtime/OS belong to the qualification record. Manifests, catalogs and native
locks own version selection. A newer tutorial, library release or shared rule
does not silently rewrite an accepted pin or certify a copied project's profile.
