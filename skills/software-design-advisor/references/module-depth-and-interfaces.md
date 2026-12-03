# Engineering Reference: Module Depth & Interface Design

> Usage: Apply only the technical guidance relevant to the current decision. The parent `SKILL.md` controls scope, workflow, priorities and delivery; this reference does not require extra cleanup, architecture layers, tool calls or a separate report. Treat design preferences as defaults with counter-indications, while preserving actual safety/correctness invariants.

## Purpose

Synthesizes *A Philosophy of Software Design* to fight accidental complexity by maximizing module depth, tightening information hiding, and designing narrow, hard-to-misuse interfaces.

---

## 1. Diagnosing Complexity

Treat these structural symptoms as signals to simplify rather than wrap:
- **Change Amplification**: A small requirement change forces edits across many files.
- **Cognitive Load**: A caller must hold multiple internal assumptions, call sequences, or special cases in mind to use one function.
- **Unknown Unknowns**: It is unclear which code must be inspected or updated when modifying a rule.
- **Temporal Coupling**: Callers must invoke setup/teardown steps in a fragile hidden order.

---

## 2. Deep Modules & Information Hiding

- **Deep Modules**: A deep module provides substantial internal capability behind a small, clean interface. Avoid shallow pass-through wrappers, helper files that only rename obvious operations, or fragmented 2-line functions that scatter one cohesive flow across files.
- **Information Hiding**: Encapsulate design decisions likely to change—storage layouts, serialization formats, retry mechanics, cache keys, and edge-case normalization. Avoid getters/setters or leaky return shapes that force callers to coordinate internal state.
- **Pull Complexity Downward**: Absorb messy configuration, defaults, and edge conditions inside the module rather than exporting configuration flags and error branches to every caller.
- **Slightly General-Purpose Interfaces**: Use the current callers to identify the shared domain operation and the guarantees those callers need. Give special behavior its own boundary when it has different obligations or reasons to change.

---

## 3. Observable Contracts and Error Semantics

- **Check existing consumers**: Trace the callers, contract tests, and applicable stored formats. Preserve relevant return values, error distinctions, ordering, and side effects. Include dynamic or separately deployed consumers when the interface is public. For a required breaking change, plan the transition and remove temporary paths after supported consumers have migrated.
- **Define Errors Away for Desired-State Operations**: When the contract is to leave a tag absent, a missing tag already meets that postcondition. Repeated calls can succeed with the same result. Ensure equivalent outcomes preserve required authorization and integrity checks.

```typescript
function removeTag(tags: Set<string>, tag: string): void {
  tags.delete(tag);
}
```

- **Translate Errors at the Owning Boundary**: If independent callers need the same handling, translate lower-level errors once in the adapter. Preserve details callers need to decide whether to retry, recover, or report a failure.

---

## When This Default Fails (Counter-Indications)

- **Creating a testable seam in untestable legacy I/O**: Extracting a pure, stateless calculation into its own function or module is justified even when it has only one caller, because it breaks direct I/O coupling for tests.
- **Security, financial, or data-integrity boundaries**: Never define errors away via silent idempotency or clamping when missing authorization, double-entry ledger mismatches, invalid cryptographic states, or truncated inputs would hide corruption or security defects.
- **Consumer relies on the distinction**: A published delete endpoint might return `404 Not Found` so consumers distinguish a stale target from successful deletion. Preserve that result even if an internal collection helper treats absence as success. Check strict decoders before assuming an added field is compatible.
