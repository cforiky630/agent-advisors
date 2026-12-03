---
name: software-design-advisor
description: Software architecture and refactoring advisor for module boundaries, deep abstractions, code smells, legacy seams, domain modeling (DDD aggregates, value objects), layered decoupling, PoEAA patterns, and remote-call resilience (timeouts, retries, idempotency). Use for non-trivial design, refactoring, or boundary decisions. Do not trigger for syntax/type fixes, flaky test debugging, running test suites, simple CRUD, SQL/DB tuning, API security, format conversions, language syntax explanations, or CI/K8s setup.
license: MIT
---

# Software Design Advisor

Use repository evidence to choose designs that make responsibilities clear and preserve required behavior.

## Quick Use

Trace the affected behavior through its normal entry point. Identify what should change and what callers or stored data depend on. Inspect the relevant implementation, dependencies, and framework capabilities for an existing solution. Choose the smallest justified change and verify it through the affected entry point. Use the matching decision below when a design choice remains.

---

## 1. Scenario Decision Matrix (On-Demand References)

| Decision | Primary Reference | What to Resolve | On-Demand Detail |
| :--- | :--- | :--- | :--- |
| Simplify a routine | *Code Complete* & *The Pragmatic Programmer* | Readability, validation boundary, and ownership of duplicated rules. | [Construction and pragmatism](references/construction-and-pragmatism.md) |
| Shape a module or evolve its interface | *A Philosophy of Software Design* | Caller obligations, hidden implementation decisions, and observable behavior. | [Module depth and interfaces](references/module-depth-and-interfaces.md) |
| Remove a code smell | *Refactoring* & *Refactoring.Guru* | The smallest behavior-preserving move that addresses an observed problem. | [Refactoring and code smells](references/refactoring-and-code-smells.md) |
| Change behavior that is hard to verify | *Working Effectively with Legacy Code* | A representative entry point, required behavior, and any test-blocking dependency. | [Legacy seams and testing](references/legacy-seams-and-testing.md) |
| Give business rules a clear owner | *DDD* / *IDDD* / *DDD Distilled* | Rule duplication, lifecycle transitions, and consistency boundaries. | [Domain-driven design](references/domain-driven-design.md) |
| Place transaction and mapping responsibilities | *Patterns of Enterprise Application Architecture* | Transaction ownership, persistence mapping, and reuse of the existing ORM. | [Enterprise persistence patterns](references/enterprise-persistence-patterns.md) |
| Decide whether a layer or port earns its place | *Clean Architecture* & *Clean Code* | Which policies need independence from framework or I/O changes. | [Clean architecture and layering](references/clean-architecture-and-layering.md) |
| Recover after a remote failure | *DDIA* & *Release It!* | Total deadline, replay safety, and recovery when the outcome is unknown. | [Distributed resilience and recovery](references/distributed-resilience-and-recovery.md) |

---

## 2. Engineering Trade-offs & Synthesis Principles

Use each probe for the decision it informs. Check what evidence would change the choice.

1. **Module depth and extraction**
   - **Probe**: Trace a representative call. Identify parameters callers forward, internal decisions callers must know, and responsibilities that change together.
   - **Arbitration**: Keep a cohesive flow together. Fold pass-through layers into the owner when doing so hides coordination or reduces edits required for the same rule.
   - **Invalidate When**: A shared rule needs one owner, a narrow seam makes coupled I/O testable, or responsibilities change independently. Extract that specific boundary.
2. **Behavior changes and refactoring (Two Hats)**
   - **Probe**: Inspect the current diff, normal entry point, existing tests, and required observable behavior. Identify the actual defect or structural obstacle.
   - **Arbitration**: Fix behavior directly when the existing structure allows focused verification. When structural work is also justified, verify behavior-preserving steps independently of the intended behavior change.
   - **Invalidate When**: Existing checks cannot establish required behavior. Use a focused characterization check for behavior that must survive, and introduce a seam only if a dependency blocks the check. Verify the reported defect against the intended result.
3. **Interface semantics and compatibility**
   - **Probe**: Check affected consumers, contract tests, and stored formats for relevant return values, errors, ordering, or side effects. Include separately deployed consumers when the boundary is public.
   - **Arbitration**: Preserve the obligations consumers rely on. Use explicit errors when callers need to distinguish failure states. For an authorized contract change, choose a compatibility path that fits the consumers and release order.
   - **Invalidate When**: A new or intentionally changed operation specifies only a desired end state, or an existing contract already permits equivalent outcomes. Make repeat requests naturally safe when the outcome remains equivalent and required security and integrity checks still run.
4. **Business rule ownership and consistency**
   - **Probe**: Trace relevant write paths and find where rules are repeated, which transitions must be consistent, and what persistence guarantees already enforce them.
   - **Arbitration**: Keep a flat service or transaction script when it has a clear rule owner. Verify the constraint, atomic write, or isolation guarantee that protects the rule under concurrent writes.
   - **Invalidate When**: Multiple paths implement the same rule or permit inconsistent lifecycle transitions. Give that rule the smallest useful owner, such as a shared policy, a value object, or an entity. Choose an aggregate when related state must enforce invariants together.
5. **Remote retry and reconciliation**
   - **Probe**: Check the provider and SDK contract, existing retry attempts, total deadline, possible side effects, and deduplication scope and lifetime.
   - **Arbitration**: Retry a transient fault within the deadline when replay is proven safe. Count SDK and proxy retries in that budget and reuse the same operation identity. A provider key protects replays only within its guaranteed scope and lifetime.
   - **Invalidate When**: A side effect may have occurred and replay safety cannot be established, including when the key expires. Keep the operation outcome unknown and reconcile using a stable reference or an explicit resolution path.

---

## 3. Condensed Nano Rulesets

### A. Construction & Pragmatism
- **Single-Purpose Routines**: Split boolean flags that switch distinct workflows; keep cohesive predicates intact.
- **Guard Clauses & Contracts**: Flatten preconditions with guard clauses where readable; validate untrusted inputs at boundaries and trust typed contracts inside.

### B. Modularity & Information Hiding
- **Information Hiding**: Hide storage and transport mechanics. Expose guarantees about ordering, consistency, or failure when callers need them to use the interface correctly.
- **General-Purpose Interfaces**: Center the contract on the domain concept and its current uses.

### C. Evolution & Legacy Care
- **Smell-Driven Evolution**: Tie structural changes to a concrete maintenance problem or the requested outcome.
- **Behavior Preservation**: Use focused checks at the normal entry point for the behavior that must survive. An extracted helper test can supplement those checks.

### D. Architecture, Domain & Resilience
- **Inward Dependency Rule**: Keep independent business policy free of UI, transport, and persistence mechanics. A framework-native handler can keep direct I/O when it contains no policy requiring an independent home.
- **Resilient Remote Calls**: Set an end-to-end deadline. Add isolation or circuit breaking when measured failure or load warrants it and the recovery path is defined.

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

Open one or two files from Section 1 to resolve a specific question. Consult another reference only when a remaining decision needs it. Codebase evidence determines which guidance applies.

---

## 5. Output Delivery Format & Checklist

Match the requested format and scale. For substantial design decisions, connect the result to the evidence that selected it and name the observation that would make a plausible alternative worthwhile. Report the checks performed and what remains uncertain.

- [ ] The normal entry point still honors required consumer and stored-data contracts.
- [ ] Each added abstraction owns a real responsibility, enforced rule, or source of change.
- [ ] Verification covers the affected behavior and relevant failure branches, including recovery or concurrency where the change introduces those risks.
