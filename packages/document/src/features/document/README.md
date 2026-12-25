# Document feature

This is the semantic owner card for the Document example across its two packages. The [starter owner guide](../../../../../docs/owners/starter.md#choose-a-feature-module-or-library)
owns the shared architecture and growth route.

## Feature card

- Purpose: read a document title and rename it with an expected revision.
- Parent: none.
- Publishes: `DocumentApi`.
- Consumes: `DocumentStore`, supplied by the application.
- Sub-features: none.
- State owner: the store that the application creates and passes in.
- Invariants: normalized title, safe revision and one atomic conditional successor.
- Resource owner: the application; a borrowed store transfers no cleanup authority.
- Package seams: semantic contracts and portable behavior.
- Adapters: memory and single-instance Node file storage preserve the same semantic contract.
- Expected growth: independently consumed operations or another storage adapter with a concrete need.
- Likely split seams: an independent export capability becomes a sibling; a shared mechanism gets an owned library.
- Split signals now: one implementation, two API operations, depth 1 and one Document aggregate.

The [shared store suite](../../../../../tests/document/store-contract.ts) owns the
reusable behavioral checks; the owner guide explains independent testing exports.
