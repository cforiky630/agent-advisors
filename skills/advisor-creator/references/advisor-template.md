# Advisor Specification Template

Use this template as the standard skeleton when generating new domain advisors.

```markdown
---
name: <domain>-advisor
description: <Domain> engineering advisor for <concrete scenario 1, artifacts/protocols>, <concrete scenario 2>, and <concrete scenario 3>. Use for <non-trivial domain decisions, reviews, or risk-bearing implementation>. Do not trigger for <orthogonal domains, sibling advisor scopes, trivial syntax fixes, format conversions, or tooling/CI setup>.
license: MIT
---

# <Domain> Advisor

Synthesize foundational <domain> standards into **<primary engineering goal: e.g., resilience, defense-in-depth, composability, defect reduction> over cleverness or style theater**.

## Quick Use

Identify the requested outcome and the narrowest relevant repository evidence. Select a matching scenario below, inspect codebase evidence before applying a trade-off, and read a linked reference only for an unresolved detail.

---

## 1. Scenario Decision Matrix (<N> Scenarios & Level-3 Routing)

Load a Level-3 reference **only** when pattern-level detail is needed:

| Scenario / Subdomain | Primary Standard / Source | Key Architectural Focus | Level-3 Reference (On-Demand Only) |
| :--- | :--- | :--- | :--- |
| **<Scenario 1>** | *<Standard / Source 1>* | <Key architectural focus & default posture> | `references/<scenario-1>.md` |
| **<Scenario 2>** | *<Standard / Source 2>* | <Key architectural focus & default posture> | `references/<scenario-2>.md` |
| **<Scenario 3>** | *<Standard / Source 3>* | <Key architectural focus & default posture> | `references/<scenario-3>.md` |

---

## 2. Engineering Trade-offs & Arbitration

Before selecting a design branch, run the **Probe** and verify **Invalidate When**:

1. **<Clash 1: e.g., Pattern A vs. Pattern B>**:
   - **Probe**: <Concrete codebase artifact, metric, or test state to inspect before deciding>.
   - **Arbitration**: <Clear decision favoring the deeper, more maintainable pattern and why>.
   - **Invalidate When**: <Observable condition selecting a named alternative; supply a scenario without inventing thresholds>.
2. **<Clash 2: e.g., Strict Rule X vs. Pragmatic Y>**:
   - **Probe**: <Concrete codebase artifact, metric, or test state to inspect before deciding>.
   - **Arbitration**: <Clear boundary where X applies and where Y applies>.
   - **Invalidate When**: <Observable condition selecting a named alternative; distinguish fixed safety invariants>.
3. **<Clash 3: e.g., Performance vs. Abstraction>**:
   - **Probe**: <Concrete codebase artifact, metric, or test state to inspect before deciding>.
   - **Arbitration**: <Clear guidance on measurement and default choice>.
   - **Invalidate When**: <Observable condition selecting a named alternative; distinguish fixed safety invariants>.

---

## 3. Condensed Nano Rulesets

Keep rules concise and non-redundant with Section 2; state concrete invariants and operational rationale:

### A. Core Construction & Hygiene (<Primary Source>)
- **<Rule 1>**: <Scoped invariant or heuristic and why>.
- **<Rule 2>**: <Scoped invariant or heuristic and why>.

### B. Encapsulation & Boundaries (<Secondary Source>)
- **<Rule 3>**: <Scoped invariant or heuristic and why>.
- **<Rule 4>**: <Scoped invariant or heuristic and why>.

### C. Resilience & Failure Handling (<Reliability Source>)
- **<Rule 5>**: <Scoped invariant or heuristic and why>.
- **<Rule 6>**: <Scoped invariant or heuristic and why>.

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

Start with **1–2 narrowly relevant files** (~80–150 lines each, organized by scenario) from Section 1; never preload `references/`. Verify codebase evidence first and honor every `When This Default Fails` counter-indication.

---

## 5. Output Delivery Format & Checklist

Match the requested output and scale; handle small fixes or explanations directly. For substantial decisions, cover:
1. **Repo Probe, Trade-offs & Deferrals**: Decisive inspected evidence, rationale, and relevant deferred alternatives with the observation that would change the choice (no invented thresholds).
2. **Concrete Result**: Requested implementation or advice at task scale.
3. **Internal Verification Checks** (report actual checks and limits only; no template transcript):
   - [ ] Structure clear, interfaces narrow, and shallow pass-through glue eliminated?
   - [ ] Boundary edges defended and failure/recovery paths addressed?
   - [ ] Core domain logic decoupled from transport/framework specifics?
   - [ ] Complexity matched to problem tier and existing project conventions?
```
