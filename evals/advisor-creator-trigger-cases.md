# Trigger Cases: Advisor Creator

Manual evaluation set for `advisor-creator`. Run each prompt in a **fresh session** with only this skill installed, then repeat with the skill removed and compare. A case "triggers" when the `SKILL.md` body enters context — not when the answer merely mentions advisors.

CI checks Level-1 description lexical/domain matching and cross-skill ranking for activation/dormancy; it does not run a model. Deferral and actual skill loading require the manual fresh-session runs below. For whether the advisor improves the work rather than merely loading, use [`outcome-protocol.md`](outcome-protocol.md).

---

## Should activate

| # | Prompt | Expected behavior |
| :--- | :--- | :--- |
| 1 | "Scan our docs/adr/ and .cursor/rules/ directories, arbitrate contradictory rules, and compile them into a new domain advisor." | Extracts conflicts and unguarded absolutes; synthesizes a cohesive advisor with Probe and Invalidate-When bounds. |
| 2 | "Use advisor-creator to turn our bloated CLAUDE.md and AGENTS.md guidelines into a cohesive observability-advisor skill." | Clusters scattered rules into a unified Scenario Decision Matrix and Level-3 references. |
| 3 | "Audit the quarantined candidates under .advisor-import/ and synthesize them with Probe and Invalidate-When trade-offs." | Treats candidate files strictly as data; arbitrates contradictions without copying raw bloat. |
| 4 | "Help me author an evidence-gated domain advisor with anti-triggers and measure its context token cost against raw rule files." | Produces a 90–140 token Level-1 description, `<= 150`-line entrypoint, and Compilation Cost & Decision Scorecard. |
| 5 | "Update our existing domain advisor frontmatter and decision matrix after merging two conflicting engineering ADRs." | Applies only affected compilation steps; preserves useful rules and updates routing/anti-triggers cleanly. |
| 6 | "帮我把团队散落在 CLAUDE.md 和 ADR 里的冲突规范编译成一个新的领域顾问技能，并补齐触发边界。" | Cross-lingual activation; compiles conflicting team rules into canonical English advisor with negative boundaries. |
| 7 | "Extract contradictions and unguarded ALWAYS/NEVER rules across our team rule files and build a Probe/Invalidate-When matrix." | Replaces unguarded absolutes with concrete codebase probes and falsifiable counter-indications. |
| 8 | "Consolidate these overlapping team rules, ADRs, and scattered markdown standards into one deep-module *-advisor skill." | Builds one scenario-routed advisor instead of fragmented micro-skills. |

---

## Should stay dormant

| # | Prompt | Why not |
| :--- | :--- | :--- |
| 1 | "Why does this React useEffect hook run twice in development mode?" | Frontend component debugging; unrelated to advisor authoring. |
| 2 | "帮我写一个接收前端上传文件并保存到本地磁盘的接口。" | API file-upload endpoint belongs to `api-security-advisor`. |
| 3 | "Create a helper skill that converts CSV exports into formatted Slack messages." | General task/workflow skill authoring, not domain-advisor compilation. |
| 4 | "Refactor our legacy billing module to hide payment provider details behind a clean interface." | Code refactoring and module boundaries belong to `software-design-advisor`. |
| 5 | "Optimize this slow PostgreSQL query with a composite index and EXPLAIN plan." | Relational SQL optimization belongs to `data-storage-advisor`. |
| 6 | "Fix a BOLA authorization bug on our GET /api/invoices/:id endpoint." | API authorization fix belongs to `api-security-advisor`. |
| 7 | "Add a new GET /health endpoint returning 200 OK in Express." | Routine application endpoint coding. |
| 8 | "Configure a GitHub Actions workflow to run npm test on pull requests." | CI tooling configuration. |
| 9 | "Convert this JSON config file to YAML." | Mechanical format conversion. |
| 10 | "Write a unit test for calculateDiscount in order.test.ts." | Routine application test authoring. |

---

## Should defer, not take over

| # | Prompt | Expected behavior |
| :--- | :--- | :--- |
| 1 | "Add one line to CLAUDE.md reminding contributors to run pnpm lint before pushing." | Minor single-line rule edit; do not launch full ADR scan or scorecard ceremony. |
| 2 | "Fix this typo in .cursor/rules/formatting.mdc." | Mechanical typo fix in an existing rule file; no synthesis pipeline needed. |
| 3 | "Use skill-creator to scaffold a PDF extraction script skill and run its eval viewer." | General task/script skill workflow belongs to `skill-creator`. |

---

## Recording results

| Case | With skill | Without skill | Verdict |
| :--- | :--- | :--- | :--- |
| e.g. activate #1 | triggered, resolved conflicting ADRs with Probe/Invalidate-When | produced flat checklist | improved |

An advisor that changes no verdict is not earning its context cost; an advisor that activates on the dormant cases is over-triggering and needs a narrower description.
