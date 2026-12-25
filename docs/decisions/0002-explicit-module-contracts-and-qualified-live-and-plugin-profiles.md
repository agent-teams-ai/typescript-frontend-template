---
id: ADR-0002
type: adr
status: superseded
owner: architecture
summary: Adopt the pinned GM consumer standard, independently usable composition contracts, and bounded LMU and EF authoring profiles.
---

# ADR-0002: Explicit module contracts and qualified live and plugin profiles

Superseded by [ADR-0003](0003-frontend-stack-and-template-scope.md) on 2026-12-25. The
packages, profiles and checks described here were removed from this template and stay
in the backend template.

## Context

ADR-0001 established a useful portable library and static Node composition.
Independently authored modules also need composition contracts without installing
an implementation. Agents need executable update and plugin journeys before they
can apply the organization’s live-update-first rule consistently. A package import
or a README link alone cannot establish those behaviors.

This decision extends ADR-0001’s optional composition and initial static profile.
Its portable semantic contract, Library profile and infrastructure ownership stay
in effect. The existing owner requested and reviewed this bounded extension on
12 December 2026; implementation and executed qualification are recorded in the
[existing plan](https://github.com/agent-teams-ai/typescript-frontend-template/blob/4a47934/IMPLEMENTATION_PLAN.md#complete-architecture-and-executable-profiles--12-december-2026).

## Decision

Adopt the exact Consumer Module Standard recorded in
[the local profile](https://github.com/agent-teams-ai/typescript-frontend-template/blob/4a47934/architecture/consumer-module-standard.json), alongside
the existing immutable FMS v1.1 adoption. The profile binds the whole upstream
document’s SHA-256, commit and accepting decision. The existing Foundation source
inventory governs package/layer ownership; the native GM conformance kit checks
the selected composition. No second import parser or resolver is introduced.

Separate `document-gm-contracts` from `document-gm`: descriptors and their complete
named capability map can be installed without Document behavior or a Host. The
semantic `document-contracts` package remains framework-free. Public ports use
readonly function properties so strict function variance rejects an adapter that
accepts fewer valid inputs. All implementation imports remain deliberate exports.

Retain the static Node Host and add a narrow optional LMU preparation bridge for
the same rename operation. It borrows the Host-owned store and uses native GM
Resources custody. The Host selects an exact, already-admitted implementation and
owns compatibility and publication authority. The fixture’s finite in-memory
authority is TEST code, exercised by LMU’s public authority laws. LMU owns update
attempts, held invocations, retirement and cleanup reporting; its original handles,
reconciliation and retry APIs remain available instead of being hidden by a new
wrapper. The bridge does not admit arbitrary executable graphs or artifacts.

Use public LMU 0.3.1 selected by the exact native workspace catalog and frozen
lock. Keep it an optional peer of the live entry: static GM consumers do not
install it. The installed live consumer verifies the public package identity and
version-specific lock integrity against the recorded upstream release provenance.

Retain EF’s exact qualified standalone development kit as an inert test input,
with source/run/artifact/digest provenance. An independent two-file author imports
only the pure semantic contract. The existing EF CLI owns compilation, bundling,
artifact verification/signing, installed behavior and TEST Host lifecycle. Preserve
the kit’s own frozen Node 26.12.1/pnpm 11.20.0 cohort, including its qualified LMU
0.2.0; the separate ordinary LMU example adopts public 0.3.1. Neither cohort is silently
rewritten or represented as a stable public plugin SPI. Product grants, registry,
durable receipts and Host recovery remain with their actual owners.

## Maintenance — 12 December 2026

The ordinary live profile's exact public LMU selection is superseded by 0.4.0
through the native catalog, frozen lock and
[updated release provenance](https://github.com/agent-teams-ai/typescript-frontend-template/blob/4a47934/tests/fixtures/live-module-updates-provenance.json).
The preparation and authority contracts above remain the selected finite Node
profile. The release adds an optional PostgreSQL Host with its own owner-defined
runtime and recovery qualification; the starter does not install those peers or
change its in-memory authority example. The independently qualified EF kit keeps
its original LMU 0.2.0 closure.

## Consequences

A pure contract/library consumer remains lightweight. GM adds one independently
useful contract package. Runtime libraries never depend on Foundation, conformance
or the retained plugin kit. Whole-document CMS pinning is distinct from package
versions, contract revisions, artifact identities and live generation identities.

Installed archive consumers prove semantic-only, ordinary library, GM contract,
static GM and live GM usage without workspace resolution. Native conformance and
negative boundaries check wiring and strict contracts. Live E2E holds A while B
becomes useful, observes actual native resource release, and exercises refusal and
original-receipt reconciliation. Plugin E2E checks actual authored/signed bytes,
28 semantic cases, live replacement, disable/remove, and a separate-process restart;
a changed helper must fail its semantic oracle. A fresh project copy carries these
same routes and preserves upstream provenance bytes.

The qualified profiles are cooperative Node/ESM demonstrations. Production
PostgreSQL, offline replicas, remote registries, browser/Desktop and hostile-code
isolation require each selected owner’s admission and evidence. The agent owner
guide explains these triggers and links to maintained upstream contracts. The
complete native source gate and explicit plugin E2E run in the existing CI lanes;
remote Docs admission and repository enforcement remain separately observable
organization gates. No local success is used as a substitute for them.
