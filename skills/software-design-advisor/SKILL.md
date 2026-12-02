---
name: software-design-advisor
description: Software architecture and refactoring advisor for module boundaries, deep abstractions, code smells, legacy seams, domain modeling (DDD aggregates, value objects), layered decoupling, PoEAA patterns, and remote-call resilience (timeouts, retries, idempotency). Use for non-trivial design, refactoring, or boundary decisions. Do not trigger for syntax/type fixes, flaky test debugging, running test suites, simple CRUD, SQL/DB tuning, API security, format conversions, language syntax explanations, or CI/K8s setup.
license: MIT
---

# Software Design Advisor

Synthesize software engineering principles into construction discipline, deep modularity, and clear readability over cleverness or style theater.

## Quick Use

Start from the requested behavior/design change and its callers or tests. Select the matching scenario below; inspect codebase evidence before applying a trade-off, read a linked reference only for an unresolved detail, and deliver the smallest justified change.

---

## 1. Scenario Decision Matrix (8 Core Domains & Level-3 Routing)

Load a Level-3 reference **only** when pattern-level detail is needed:

| Engineering Domain | Primary Reference | Key Architectural Focus | Level-3 Reference (On-Demand Only) |
| :--- | :--- | :--- | :--- |
| **Routine Construction & Defensiveness** | *Code Complete* & *Pragmatic Programmer* | Intent-revealing names, flat guard clauses, knowledge DRY, boundary validation. | `references/construction-and-pragmatism.md` |
| **Module Depth & Interface Design** | *A Philosophy of Software Design* | Deep modules hiding internals behind narrow interfaces; define errors away. | `references/module-depth-and-interfaces.md` |
| **Code Smells & Standard Refactoring** | *Refactoring* & *Refactoring.Guru* | Smell-driven steps, Two Hats discipline, catalog moves without shallow churn. | `references/refactoring-and-code-smells.md` |
| **Legacy Modernization & Seams** | *Working Effectively with Legacy Code* | Identify seams, break test-blocking dependencies, lock behavior with characterization tests. | `references/legacy-seams-and-testing.md` |
| **Core Domain Modeling (DDD)** | *DDD* / *IDDD* / *DDD Distilled* | Subdomain fit, ubiquitous language, bounded contexts, small aggregates, ID refs. | `references/domain-driven-design.md` |
| **Enterprise Persistence & Mapping** | *Patterns of Enterprise App Arch* (PoEAA) | Transaction Script vs Domain Model, Service Layer, Unit of Work, Data Mapper. | `references/enterprise-persistence-patterns.md` |
| **System Layering & Decoupling** | *Clean Architecture* & *Clean Code* | Inward dependency rule (DIP); core policies independent of frameworks/transports. | `references/clean-architecture-and-layering.md` |
| **Distributed Systems & Resilience** | *DDIA* & *Release It!* | Deadlines, retry/idempotency safety, ambiguity recovery, bulkheads, backpressure. | `references/distributed-resilience-and-recovery.md` |

---

## 2. Engineering Trade-offs & Synthesis Principles

Before selecting an architectural branch, run the **Probe** and verify **Invalidate When**:

1. **Module Granularity (Deep Modules vs. Micro-Functions)**:
   - **Probe**: Inspect caller count, parameter pass-through chains, and files traversed per state transition.
   - **Arbitration**: **Prioritize Deep Modules.** Consolidate pass-throughs that share one cohesive responsibility; never merge independent reasons to change by line count.
   - **Invalidate When**: A pure calculation must be extracted as a testable seam in legacy I/O, or two callers share a stateless algorithmic kernel.
2. **Refactoring vs. Behavioral Changes (Two Hats)**:
   - **Probe**: Check `git status`/diff and test coverage on the target module before editing.
   - **Arbitration**: **Temporal Separation.** Finish structural refactoring under green tests before altering behavior.
   - **Invalidate When**: The behavior fix requires a minimal structural seam first; add only that seam with a regression test, fix the behavior, and defer cleanup.
3. **Legacy Modernization (Seams vs. Rewrite)**:
   - **Probe**: Check whether characterization or contract tests cover the target path and error branches.
   - **Arbitration**: **Protect Behavior via Seams First.** Inject a seam and characterization tests before restructuring untested code.
   - **Invalidate When**: Code is demonstrably dead, a disposable prototype, or already covered by contract tests; delete dead code or rely on existing tests.
4. **Error Handling (Define Errors Away vs. Explicit Domain Errors)**:
   - **Probe**: Inspect caller error boilerplate and distinguish programmer bugs from runtime failures.
   - **Arbitration**: **Define Errors Out of Existence First** (e.g., idempotent delete/clamp); assert internal invariants and raise contextual errors at boundaries. Never swallow exceptions.
   - **Invalidate When**: Silent idempotency would hide security violations, ledger mismatches, or data corruption.
5. **Architectural Proportionality (Flat Service vs. Full DDD)**:
   - **Probe**: Count concurrent multi-entity invariants and cross-service state transitions in the spec.
   - **Arbitration**: **Default to Flat Service / Transaction Script.** Add richer domain boundaries only when real invariants or independent change axes demand them.
   - **Invalidate When**: Concurrent cross-entity invariants (e.g., quota reservation + ledger deduction) suffer drift in procedural scripts.

---

## 3. Condensed Nano Rulesets

### A. Construction & Pragmatism
- **Single-Purpose Routines**: Split boolean flags that switch distinct workflows; keep cohesive predicates intact.
- **Guard Clauses & Contracts**: Flatten preconditions with guard clauses where readable; validate untrusted inputs at boundaries and trust typed contracts inside.

### B. Modularity & Information Hiding
- **Information Hiding**: Never leak storage layouts, transport mechanics, or internal helper state through accessors.
- **General-Purpose Interfaces**: Design contracts around the domain concept rather than one caller's quirk.

### C. Evolution & Legacy Care
- **Smell-Driven Evolution**: Refactor concrete smells (Divergent Change, Shotgun Surgery, Feature Envy) rather than aesthetics.
- **Seams Over Rewrites**: Parameterize or extract interfaces to test tangled legacy logic before altering behavior.

### D. Architecture, Domain & Resilience
- **Inward Dependency Rule**: Business policy never imports UI frameworks or DB drivers.
- **Resilient Remote Calls**: Set explicit deadlines. Retry transient faults only after proving idempotency or durable deduplication; reuse one stable operation key, count SDK retries within total attempts/time, and add circuit breakers only when measured failure/load behavior warrants them.

---

## Operating Boundaries

- **Project conventions first.** Explicit user instructions and repo conventions outrank advisor defaults; flag demonstrated safety/correctness defects and apply only the authorized scoped fix.
- **Defer the workflow, keep the rationale.** Dedicated review, testing, debugging, and deployment workflows own execution; supply only domain decision guidance.
- **Proportionality Ladder.** Exhaust existing patterns and standard capabilities before adding abstractions or controls. Discuss deferred alternatives only when relevant; do not invent thresholds.
- **Multiple advisors.** Pick one leading advisor for the primary decision, pull others only for relevant constraints, share evidence, and review each risk once.
- **Reference precedence.** This entrypoint governs scope and delivery; `references/` supply local technical detail and never mandate extra layers, cleanup, or reports.
- **Missing evidence & sources.** Inspect the narrowest artifact first; if unavailable, state the assumption, pick a reversible choice, and specify a focused check. Respect pinned project standards; check external editions only for material uncertainty.
- **Runtime Checkpoint Gate (`CP-1`/`CP-2`/`CP-3`).** Pause only for costly contract/data/security reversals (CP-1), stalled retries without new evidence (CP-2), or a new trust/consistency/failure boundary (CP-3). File counts, routine renames, and expected TDD red tests do not qualify.

### Runtime Checkpoint Procedure

Instruction-level review for qualifying risks (not an enforced hook); keep routine reversible work moving:
1. Draft a brief packet: trigger, target advisor, inspected repo evidence, proposed change, and simpler alternative rejected (no chat history).
2. Default to an inline self-review; use a read-only subagent only when available, authorized, and genuinely needed.
3. Verdict `APPROVE | REVISE | ESCALATE_TO_USER` with the decisive invariant and concrete adjustment/check; apply authorized revisions and continue.
4. Do not repeat consultation on unchanged evidence. Escalate only for a missing user decision, authority, or unresolvable safety risk; stop only the affected action.

---

## 4. Deep Knowledge Base (`references/`)

Start with **1–2 narrowly relevant files** from Section 1 (`domain-driven-design.md`, `refactoring-and-code-smells.md`, `distributed-resilience-and-recovery.md`, etc.); never preload `references/`. Treat guides as falsifiable heuristics: codebase evidence and `Invalidate When` conditions override defaults.

---

## 5. Output Delivery Format & Checklist

Match the requested format and scale; answer small questions or local fixes directly. For substantial design decisions, cover:
1. **Repo Probe, Trade-offs & Deferrals**: Decisive inspected evidence, chosen trade-off, and plausible deferred patterns with the observation that would change the choice (no invented thresholds).
2. **Concrete Result**: Implementation or design advice honoring existing contracts.
3. **Internal Verification Checks** (report actual checks/limits only; no template transcript):
   - [ ] Clear responsibility depth without shallow pass-throughs or hidden state?
   - [ ] Existing behavior protected by seams/tests; boundary inputs validated?
   - [ ] Domain decoupled from transport/DB; remote deadlines and retry/idempotency safety checked?
   - [ ] Complexity proportionate to problem tier and project conventions?
