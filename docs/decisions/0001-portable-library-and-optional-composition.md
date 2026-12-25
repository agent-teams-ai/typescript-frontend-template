---
id: ADR-0001
type: adr
status: accepted
owner: architecture
summary: Application-owned contracts, interchangeable storage and optional Get Modular composition for the maintained starter.
---

# ADR-0001: Portable library and optional composition

[ADR-0003](0003-frontend-stack-and-template-scope.md) supersedes everything below about
Get Modular: this template no longer has the composition package or its consumer. The
decisions about the contract, the portable package and its storage stay in effect.

## Context

A new project needs useful executable behavior and enforceable ownership before
it adds infrastructure. An empty package tree cannot demonstrate portability,
storage substitution or a working public SDK. A framework-specific public API
would couple every ordinary library consumer to that framework.

The starter therefore needs three distinct installed consumers: a consumer that
only needs the semantic contract, an application that calls an ordinary library,
and a Host that chooses Get Modular composition. These independent consumers
justify three package boundaries. Internal domain, application and adapter
folders do not become separate packages.

## Decision

Own `DocumentApi`, `DocumentStore` and their result types in the contract package.
The store exposes a conditional semantic write, `renameIfRevision`, with a typed
revision conflict. It exposes no database entity, query builder, generic CRUD
repository, transaction manager or framework lifecycle. The application validates
the title and revision before calling the store.

Keep the ordinary implementation in a portable package. Its default export uses
the application contract; the memory adapter and the Node file adapter have
separate public entrypoints. A consumer of the default entry and memory adapter
must not load Node builtins or Get Modular. Both adapters execute the same
behavioral contract tests. The file adapter demonstrates persistence across
sequential Host processes and serialization within one adapter instance.

Put Get Modular declarations and composition in the optional GM package. The
Host supplies a borrowed store capability, prepares wiring before activation and
closes the activation's resource scope. Canonical state remains in the Host-owned
store across activations. A missing required store must refuse preparation before
any factory effect. Repeated static activations do not establish live-update
qualification.

Select the Universal SDK **Library** profile. Use the ordinary compiler, explicit
ESM exports, native package archives and fresh external consumers. Keep Foundation,
FMS, Stack, Docs and process-runner tooling in development dependencies. Version
authority stays in package manifests, the workspace catalog and the native lock.

## Consequences

The same use case can move from memory to a different storage implementation
without changing the public application API. When a project needs PostgreSQL,
its adapter uses MikroORM internally and proves real atomic conditional updates,
transaction rollback, concurrency and recovery through the port's semantic tests.
ORM and driver types remain adapter-local. A generic abstraction over an ORM's
entire API would preserve its coupling and is not part of this design.

The file example supports one trusted Host and one active adapter instance per
file. It does not establish multiprocess locking, power-loss durability, tenant
authorization, hostile-filesystem containment or a production database profile.
Those requirements belong to a selected infrastructure adapter and its evidence.

The initial runtime profile is static Node. Sync Foundation, Extension Foundation,
Live Module Updates, browser and Desktop integrations are selected only for an
actual consumer journey. Their owner guides and adoption boundaries are recorded
in [BOOTSTRAP.md](../../BOOTSTRAP.md). A pure library needs no artificial start,
stop or update methods. A resource-owning adapter must expose its real lifetime
and cancellation requirements before it can be substituted safely.

Source policy v3 includes root development tooling as well as production package
sources. Strict typing, full FMS, typed lint, source census, adapter behavior,
packed consumers and a renamed copy remain executable checks. Hosted CI and
remote registration are separate observations, not inherited template claims.
