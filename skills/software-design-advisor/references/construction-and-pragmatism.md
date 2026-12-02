# Engineering Reference: Construction Discipline & Pragmatism

> Usage: Apply only the technical guidance relevant to the current decision. The parent `SKILL.md` controls scope, workflow, priorities and delivery; this reference does not require extra cleanup, architecture layers, tool calls or a separate report. Treat design preferences as defaults with counter-indications, while preserving actual safety/correctness invariants.

## Purpose

Synthesizes *Code Complete* and *The Pragmatic Programmer* into practical construction habits that reduce defects, clarify control flow, and keep modules orthogonal without style ritual.

---

## 1. Naming, Data & Routine Construction

- **Intention-Revealing Names**: Name routines after what they compute or enforce, variables after domain meaning and units, and avoid overloaded placeholders (`data`, `info`, `manager`, `flag`). One concept maps to one term per context.
- **Stronger Data Types & Named Constants**: Replace magic numbers, ambiguous primitives, and raw status strings with enums, typed units, or value objects when invariants or precision matter.
- **Single-Purpose Routines**: Split boolean mode flags (`process(data, isDryRun)`) when they hide two distinct workflows or confuse call sites; keep cohesive boolean predicates (`isEligible(order)`) intact.
- **Guard Clauses & Flat Control Flow**: Handle preconditions and early exits up front with guard clauses when doing so clarifies the happy path and preserves clean resource lifetimes (avoid arbitrary nesting quotas that split coherent loops).
- **Command-Query Separation**: Keep query functions side-effect-free unless an explicit atomic pop/consume contract is intended.

---

## 2. Boundary Defense vs. Internal Invariants

- **Validate at Untrusted Edges**: Parse external inputs (HTTP payloads, files, CLI args, env config) into constrained domain types at entry boundaries; handle malformed external data as explicit recoverable errors.
- **Assert Internal Invariants**: Use assertions or unreachable-branch guards only for programmer-owned internal invariants—never use assertions to validate untrusted input or handle expected runtime I/O failures.
- **Explicit Error Context**: Never swallow errors (`except: pass`, empty `catch`); translate transport or low-level exceptions into contextualized domain errors or explicit result types matching project conventions.

---

## 3. Knowledge DRY, Orthogonality & Tracer Bullets

- **DRY Means Knowledge, Not Text**: Give each business rule, validation rule, and status mapping one authoritative owner. Do not deduplicate two blocks that merely look syntactically similar today if they represent unrelated concepts likely to diverge.
- **Orthogonality**: Keep modules independent so changing one policy does not ripple through unrelated files. Minimize ambient globals, mutable singletons, and sideways utility dumping grounds.
- **Tracer Bullets & Reversibility**: Build thin end-to-end slices to prove assumptions early rather than stacking unverified layers. Keep vendor/framework choices reversible until evidence justifies tight commitment.

---

## When This Default Fails (Counter-Indications)

- **Short, cohesive boolean predicates**: Splitting a clear helper solely because it takes a boolean flag or exceeds a line threshold adds indirection without reducing complexity.
- **Coincidental duplication across bounded contexts**: Leave structurally similar logic separate when two modules belong to different business domains or change schedules; premature DRY couples independent lifecycles.
- **Tight performance-critical kernels**: When profiling proves abstraction or guard allocation causes measurable hot-path latency, inline or fuse carefully with a localized comment and benchmark reference.
