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
- **Slightly General-Purpose Interfaces**: Design the interface around the general domain concept rather than baking one caller's special case into extra parameters or split methods.

---

## 3. Defining Errors Out of Existence

```typescript
// SHALLOW / ERROR-PRONE (forces every caller to branch on missing keys):
function removeTag(tags: Set<string>, tag: string): void {
  if (!tags.has(tag)) throw new NotFoundError(tag);
  tags.delete(tag);
}

// DEEP / DEFINED AWAY (idempotent semantics simplify callers):
function removeTag(tags: Set<string>, tag: string): void {
  tags.delete(tag);
}
```

- **Define Errors Away**: Adjust semantics so edge cases are naturally valid (e.g., idempotent delete, safe string/slice clamping, sensible defaults).
- **Aggregate Exception Handling**: Catch and handle lower-level transient errors once inside an adapter or boundary instead of duplicating identical `try/catch` boilerplate at every call site.

---

## When This Default Fails (Counter-Indications)

- **Creating a testable seam in untestable legacy I/O**: Extracting a pure, stateless calculation into its own function or module is justified even when it has only one caller, because it breaks direct I/O coupling for tests.
- **Security, financial, or data-integrity boundaries**: Never define errors away via silent idempotency or clamping when missing authorization, double-entry ledger mismatches, invalid cryptographic states, or truncated inputs would hide corruption or security defects.
- **Explicit public-API contracts**: When downstream callers rely on distinguishing `404 Not Found` or validation errors for auditing or user feedback, surface explicit contextualized domain errors rather than swallowing the distinction.
