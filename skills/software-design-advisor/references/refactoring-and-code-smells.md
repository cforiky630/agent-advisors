# Engineering Reference: Refactoring & Code Smell Treatment

> Usage: Apply only the technical guidance relevant to the current decision. The parent `SKILL.md` controls scope, workflow, priorities and delivery; this reference does not require extra cleanup, architecture layers, tool calls or a separate report. Treat design preferences as defaults with counter-indications, while preserving actual safety/correctness invariants.

## Purpose

Synthesizes *Refactoring* (Fowler) and the Refactoring.Guru catalog into smell-driven, behavior-preserving structural transformations without speculative churn.

---

## 1. Core Discipline

- **The Two Hats Principle**: When both structural and behavior changes are justified, verify behavior-preserving steps separately from the intended behavior change. A local fix with existing verification can go straight to the defect. Prepare the smallest seam first if the current structure blocks a safe fix or a focused check.
- **Shared Rule Ownership**: Extract a shared decision once callers demonstrably depend on the same rule changing together. Keep similar code with its current owner when the requirements can change independently. Repetition is a clue to inspect those requirements.
- **Diagnose, Treat, Verify**: Identify the concrete problem, make the smallest behavior-preserving move that addresses it, and check the affected behavior. Before removing a branch or wrapper, check the callers, tests, or history that explain its original purpose. Remove it once supported callers and stored data no longer need it.

---

## 2. Smell-to-Treatment Matrix

| Category | Code Smell | Preferred Moves | Over-Refactoring Trap |
| :--- | :--- | :--- | :--- |
| **Bloaters** | **Long Method / Large Class** | `Extract Function/Class`, `Replace Temp with Query` | Splitting cohesive linear algorithms into shallow 2-line wrappers. |
| **Bloaters** | **Primitive Obsession / Data Clumps** | `Introduce Parameter Object`, `Replace Primitive with Object` | Wrapping trivial primitives lacking validation, units, or behavior. |
| **OO Abusers** | **Repeated Switch / Temp Field** | `Replace Conditional with Polymorphism`, `Introduce Special Case` | Replacing one clear factory/switch with five extra classes. |
| **Change** | **Divergent Change** | `Extract Class/Module` along independent change axes | Splitting before two distinct change axes actually exist. |
| **Change** | **Shotgun Surgery** | `Move Function/Field`, `Inline Class` to consolidate owner | Adding a pass-through coordinator that leaves scattered edits intact. |
| **Dispensables** | **Speculative Generality / Middle Man / Dead Code** | `Collapse Hierarchy`, `Remove Middle Man`, delete unused code | Deleting hooks used by reflection, public SDKs, or plugin boundaries. |
| **Couplers** | **Feature Envy / Message Chains** | `Move Function` to data owner, `Hide Delegate` | Turning intermediate objects into pure middlemen; widen visibility (`private`->`public`). |

---

## 3. Execution Guardrails & Guard-Clause Pattern

- **Extraction Safety**: Inspect mutated locals before `Extract Function` so hidden state mutations are not masked behind query-like names. Keep Command-Query Separation.
- **Encapsulate Collections**: Return defensive copies or read-only views plus domain mutation methods (`addItem`, `removeItem`) so callers cannot bypass invariants via `.push()` or `.clear()`.
- **Predicate Purity**: Before `Consolidate Conditional Expression`, verify predicates are side-effect-free and order-independent.

```typescript
// SMELLY (nested flag tracking):
function calculatePay(emp: Employee): number {
  let amount = 0;
  if (emp.isSeparated) {
    amount = emp.separatedAmount();
  } else if (emp.isRetired) {
    amount = emp.retiredAmount();
  } else {
    amount = emp.normalAmount();
  }
  return amount;
}

// REFACTORED (guard clauses):
function calculatePay(emp: Employee): number {
  if (emp.isSeparated) return emp.separatedAmount();
  if (emp.isRetired) return emp.retiredAmount();
  return emp.normalAmount();
}
```

---

## When This Default Fails (Counter-Indications)

- **Uncovered behavior with material risk**: Characterize the required behavior through the normal entry point before changing the structure. Introduce a seam when current dependencies prevent a reliable focused check.
- **Component slated for imminent replacement**: Do not clean internals when the module sits behind a stable boundary and is scheduled for deletion or clean-room replacement.
- **Active incident hotfix**: Apply the minimal contained fix to restore production stability first; defer structural cleanup to a verified follow-up change.
- **Cosmetic churn**: Do not rename stable symbols or reorganize files solely for style symmetry when no smell is obstructing the requested work.
