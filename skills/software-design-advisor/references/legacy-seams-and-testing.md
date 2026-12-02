# Engineering Reference: Legacy Seams & Characterization Testing

> Usage: Apply only the technical guidance relevant to the current decision. The parent `SKILL.md` controls scope, workflow, priorities and delivery; this reference does not require extra cleanup, architecture layers, tool calls or a separate report. Treat design preferences as defaults with counter-indications, while preserving actual safety/correctness invariants.

## Purpose

Synthesizes *Working Effectively with Legacy Code* (Michael Feathers) for changing poorly tested, tightly coupled code safely without reflex rewrites.

---

## 1. Safe Change Workflow

Legacy code is code that lacks trustworthy tests. When modifying risky existing behavior:
1. Identify the exact change point and sketch downstream effects (callers, mutated state, external I/O).
2. Find a test point or pinch point where observable effects can be asserted cleanly.
3. Break only the dependencies blocking test instantiation (time, randomness, globals, static singletons, network/DB).
4. Write **characterization tests** capturing what the code *currently does* (even quirks relied on by consumers; flag suspicious bugs for clarification rather than silently altering them).
5. Apply the requested behavior change using minimal surgical moves.
6. Leave the touched area more testable without launching an unrelated whole-module cleanup.

---

## 2. Seams & Dependency-Breaking Moves

A **seam** is a place where behavior can be substituted or observed without editing the calling site directly:
- **Object / Parameter Seams (Preferred)**: `Parameterize Constructor`, `Parameterize Method`, `Extract Interface`, `Adapt Parameter`. Inject clocks, RNGs, file systems, or HTTP clients rather than instantiating them inside methods.
- **Surgical Addition Moves (Minimize Edits to Fragile Code)**:
  - **Sprout Method / Sprout Class**: Extract new logic into a newly tested method or focused collaborator called from a single insertion point in the legacy routine.
  - **Wrap Method / Wrap Class**: Wrap an existing method or class to add pre/post behavior or observe effects cleanly without modifying the fragile body.
- **Global & Static Dependencies**: Apply `Encapsulate Global References` or `Introduce Instance Delegator` behind a narrow facade so tests can substitute doubles without touching callers.
- **Last-Resort Seams**: `Extract and Override Call`, `Subclass and Override Method`, or language link/preprocessing seams when rigid legacy signatures forbid constructor/parameter injection; prefer composition once unlocked.

---

## 3. Keeping Exploratory Restructuring Clean

- Use **scratch refactoring** to understand tangled routines if needed, then discard the exploratory diff and re-apply changes strictly step-by-step under tests.
- Never delete or relax existing failing assertions just to make a structural change appear green.

---

## When This Default Fails (Counter-Indications)

- **Demonstrably dead or unused paths**: Verify callers, dynamic exports, reflection, and config references; delete unused legacy code rather than wrapping it with characterization tests and seams.
- **Disposable prototypes or spikes**: Do not invest in permanent seam abstractions and characterization suites for code explicitly marked as throwaway or pending immediate replacement.
- **Behavior already covered by contract/integration tests**: When reliable black-box contract tests already verify the exact inputs, outputs, and error branches of the target change, rely on those tests instead of adding redundant mock-heavy unit seams.
