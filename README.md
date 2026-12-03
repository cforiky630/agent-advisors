# Agent Advisors

[简体中文](README_ZH.md) · [Contributing](CONTRIBUTING.md) · [MIT License](LICENSE)

Three engineering skills for AI coding agents, plus an optional skill for authoring new advisors. Advisors guide decisions using repository evidence. They do not run in the background, install dependencies, or grant the agent permission to act.

## Choose an advisor

| Skill | Use it for | Example |
| :--- | :--- | :--- |
| [software-design-advisor](skills/software-design-advisor/SKILL.md) | Module boundaries, refactoring, legacy seams, and remote failure recovery | “Split this order service only where it improves the interface; preserve existing callers.” |
| [api-security-advisor](skills/api-security-advisor/SKILL.md) | Authorization, sessions, input boundaries, and cryptographic choices | “Trace how invoice reads enforce tenant ownership.” |
| [data-storage-advisor](skills/data-storage-advisor/SKILL.md) | SQL, indexes, schema, transactions, locks, and pools | “Replace deep offsets without changing visibility, tie ordering, or NULL placement.” |
| [advisor-creator](skills/advisor-creator/SKILL.md) | Turn ADRs, team rules, and source material into a reusable advisor | “Compile our ADRs into one skill and surface decisions that conflict.” |

Use one skill, all three engineering skills, or all four. The creator is not required to use the others. For mixed tasks, let the main decision pick the lead advisor and use the others only for constraints that change the decision.

## Install

**Copy individual skills.** Copy the complete chosen folders from `skills/` into a skill directory recognized by your client. Keep `SKILL.md` and `references/` together. For example, use `.agents/skills/` in a Codex project or `.cursor/skills/` in a Cursor project. Prefer project scope when testing or when rules should not affect other repositories. No Node.js, build, or service is needed to use the Markdown skills.

**Claude Code plugin.** In Claude Code:

```text
/plugin marketplace add cforiky630/agent-advisors
/plugin install agent-advisors@agent-advisors
```

**Optional installer for a local clone.** Choose a host in the interactive menu or preview a copy into an explicit directory:

```bash
npm ci --ignore-scripts
node scripts/link_skills.mjs
node scripts/link_skills.mjs --dir /path/to/project/.agents/skills --copy --include-meta --dry-run
```

Drop `--dry-run` after checking the target. The CLI installs only the three domain skills unless you pass `--include-meta`. A link follows updates to the clone; a copy stays fixed until replaced. Review existing targets before replacing anything. On a host without native skills, `--emit-agents -` prints an optional condensed fallback. Review and merge it rather than overwriting project instructions or installing both forms.

## How the guidance loads

1. **Description:** The host uses the frontmatter to decide whether to load a skill. Auto-selection is host-dependent; for important work, name the skill explicitly.
2. **Entrypoint:** `SKILL.md` maps the task to relevant references and explains what evidence to inspect, which choice it supports, and when the choice stops applying.
3. **References:** Start with the one or two files needed. The rest is optional; examples do not supersede project contracts or permissions.

The [checkpoint protocol](docs/CHECKPOINT_PROTOCOL.md) adds a short review when a decision is hard to undo, work stalls without new evidence, or the design creates a new failure boundary. It is guidance, not an automatic hook or approval mechanism.

## Repository tooling

| Command | Purpose |
| :--- | :--- |
| `node scripts/link_skills.mjs --help` | Install, inspect, unlink, or export the compact fallback |
| `npm run audit` | Inventory installed skills, estimate description cost, and flag overlaps or drift |
| `node scripts/import_repo.mjs <url>` | Review external Markdown in a temporary quarantine; does not install or run it |
| `npm run validate` | Check skill structure, links, and static trigger cases |
| `npm test` | Run the repository's local tests |

Tooling requires Node.js 20+ and `npm ci --ignore-scripts`. Use Node.js 24 to run the SQL examples against in-memory SQLite with `node --test tests/pagination-reference.test.mjs`. The [evaluation protocol](evals/outcome-protocol.md) distinguishes offline checks from model behavior. Paging correctness in SQLite does not prove PostgreSQL performance; static trigger results do not establish model adherence.

See the [audit guide](docs/AUDIT.md), [advisor template](skills/advisor-creator/references/advisor-template.md), and [source attribution](docs/provenance/README.md).
