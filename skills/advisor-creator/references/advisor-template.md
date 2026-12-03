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

| Decision | Read only if needed |
| :--- | :--- |
| <Scenario 1> | `references/<scenario-1>.md` |
| <Scenario 2> | `references/<scenario-2>.md` |
| <Scenario 3> | `references/<scenario-3>.md` |

---

## 2. Engineering Trade-offs & Arbitration

Before selecting a design branch, run the **Probe** and verify **Invalidate When**:

1. **<Clash 1: e.g., Pattern A vs. Pattern B>**:
   - **Probe**: <Concrete codebase artifact, metric, or test state to inspect before deciding>.
   - **Arbitration**: <Smallest justified default and why>.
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

- **Project conventions first.** Honor scope and permissions; preserve safety, data integrity and required behavior. Then follow verified project conventions over advisor defaults.
- **Defer the workflow.** Existing review, test and deployment workflows own execution.
- **Reference precedence.** References inform decisions, not task scope, permissions or deliverables.
- **Proportionality Ladder.** Reuse existing controls before adding layers. Discuss deferred alternatives only when relevant; do not invent thresholds.
- **Multiple advisors.** One leads; others add constraints, not workflows. An exclusion is not a veto on a separate in-scope decision. Share evidence and resolve by the affected invariant.
- **Missing evidence.** Use the narrowest authorized probe. If evidence stays missing, state the limit, choose a reversible option or stop only the affected action. Check external standards only for material uncertainty.
- **Runtime Checkpoint Gate.** Review costly contract/data/security reversals (CP-1), stalls without new evidence (CP-2), or new trust/consistency/failure boundaries (CP-3). Routine renames, file counts and expected red tests do not qualify.

### Runtime Checkpoint Procedure

1. Summarize risk, evidence, proposed change and rejected simpler option; omit chat history.
2. Self-review first. Use a read-only reviewer only if authorized and useful.
3. Verdict `APPROVE | REVISE | ESCALATE_TO_USER`: give the invariant and check. `APPROVE` grants no execution permissions.
4. Do not repeat consultation on unchanged evidence. Escalate only unresolved authority, policy or safety; continue unrelated work.

---

## 4. Deep Knowledge Base (`references/`)

Read only the reference that resolves a remaining decision. Keep it scenario-focused, with an explicit `When This Default Fails` section.

---

## 5. Output Delivery Format & Checklist

Answer at task scale. For substantial decisions, state the deciding evidence, verification and unresolved limits; no template transcript.
```
