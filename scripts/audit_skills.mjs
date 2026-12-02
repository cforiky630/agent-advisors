#!/usr/bin/env node
/**
 * Inventory and conflict audit for installed agent skills.
 *
 * This tool is read-only: it never installs, removes, or rewrites a skill. It
 * reports what is installed, what costs context every turn, and which skills
 * are competing for the same triggers.
 *
 * Usage:
 *   node scripts/audit_skills.mjs [--out .advisor-audit] [--threshold 0.3]
 *                                 [--root scope=path]... [--no-defaults]
 *                                 [--json] [--fail-on-issues]
 */

import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import {
  overlapScore,
  readSkill,
  structuralIssues,
} from "./lib/skill.mjs";
import { defaultSkillRoots } from "./lib/runtime-roots.mjs";

const HOME = homedir();
const CWD = process.cwd();

const DEFAULT_ROOTS = defaultSkillRoots({ home: HOME, cwd: CWD });

function containsPath(parent, child) {
  const rel = relative(resolve(parent), resolve(child));
  return rel === "" || (!isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`));
}

function enabledPluginSettings(home, cwd) {
  const ancestors = [];
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    ancestors.unshift(dir);
    if (dirname(dir) === dir) break;
  }
  const paths = [join(home, ".claude", "settings.json"), ...ancestors.flatMap((dir) =>
    [join(dir, ".claude", "settings.json"), join(dir, ".claude", "settings.local.json")])];
  const enabled = {};
  for (const path of new Set(paths)) {
    if (!existsSync(path)) continue;
    const settings = JSON.parse(readFileSync(path, "utf8"));
    for (const [id, value] of Object.entries(settings.enabledPlugins ?? {})) {
      if (typeof value !== "boolean") throw new Error(`Invalid enabledPlugins value in ${path}`);
      enabled[id] = value;
    }
  }
  return enabled;
}

/**
 * Estimate the configured plugin surface for this project, not the entire cache.
 * Managed settings, CLI flags and actual host loading still require observation.
 */
export function installedPluginRoots(home = HOME, { cwd = CWD } = {}) {
  const registry = join(home, ".claude", "plugins", "installed_plugins.json");
  if (!existsSync(registry)) return [];
  try {
    const data = JSON.parse(readFileSync(registry, "utf8"));
    const enabled = enabledPluginSettings(home, cwd);
    const roots = [];
    for (const [id, installs] of Object.entries(data.plugins ?? {})) {
      const applicable = (installs ?? []).filter((install) => !["project", "local"].includes(install.scope) ||
        (install.projectPath && containsPath(install.projectPath, cwd)));
      const rank = (install) => ({ local: 3, project: 2, user: 1 })[install.scope] ?? 0;
      const highest = Math.max(-1, ...applicable.map(rank));
      for (const install of applicable.filter((item) => rank(item) === highest)) {
        if (!install.installPath) continue;
        if (enabled[id] === false) continue;
        const plugin = resolve(install.installPath);
        const manifestPath = join(plugin, ".claude-plugin", "plugin.json");
        const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : {};
        const extra = typeof manifest.skills === "string" ? [manifest.skills] : manifest.skills ?? [];
        if (!Array.isArray(extra) || extra.some((path) => typeof path !== "string")) throw new Error(`Invalid skills paths in ${manifestPath}`);
        for (const path of extra.map((path) => resolve(plugin, path))) {
          if (!containsPath(plugin, path)) throw new Error(`Plugin skill path escapes plugin root: ${path}`);
          if (!existsSync(path)) throw new Error(`Plugin skill path not found: ${path}`);
        }
        const paths = [join(plugin, "skills"), ...extra.map((path) => resolve(plugin, path))];
        if (existsSync(join(plugin, "SKILL.md")) && !existsSync(join(plugin, "skills")) && !extra.length) paths.push(plugin);
        if (!paths.some(existsSync)) paths.push(plugin); // Retain an absent/empty install for inspection.
        for (const path of new Set(paths.filter(existsSync))) {
          if (!containsPath(plugin, path) || !containsPath(realpathSync(plugin), realpathSync(path))) throw new Error(`Plugin skill path escapes plugin root: ${path}`);
          roots.push({ scope: `claude-plugin:${id.split("@")[0]}`, agent: "claude", path,
            recursive: false, directOnly: path === plugin && !extra.some((item) => resolve(plugin, item) === plugin),
            activation: enabled[id] === true ? "configured" : "unknown" });
        }
      }
    }
    return roots;
  } catch (error) {
    throw new Error(`Cannot read installed plugin registry: ${registry}: ${error.message}`, { cause: error });
  }
}

const AGENT_LABELS = {
  claude: "Claude Code",
  cursor: "Cursor",
  codex: "Codex",
  gemini: "Gemini / Antigravity",
  store: "cc-switch store",
};

const toPosix = (value) => value.split(sep).join("/");

function isDirectory(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** Find skill directories under a root. */
export function findSkillDirs(root, { recursive = false, directOnly = false } = {}) {
  if (!existsSync(root)) return { dirs: [], broken: [] };
  const dirs = [];
  const broken = [];
  const seen = new Set();

  const visit = (dir, depth) => {
    let real;
    try {
      real = realpathSync(dir);
    } catch {
      return;
    }
    if (seen.has(real)) return;
    seen.add(real);

    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const full = join(dir, entry.name);
      if (!isDirectory(full)) {
        if (entry.isSymbolicLink()) broken.push(full);
        continue;
      }
      if (existsSync(join(full, "SKILL.md"))) dirs.push(full);
      if (recursive && depth < 6) visit(full, depth + 1);
    }
  };

  if (existsSync(join(root, "SKILL.md"))) dirs.push(root);
  if (!directOnly) visit(root, 0);
  return { dirs: [...new Set(dirs)], broken };
}

/** Read every skill under the given roots. */
export function discover(roots) {
  const records = [];
  const broken = [];
  const skipped = [];

  for (const root of roots) {
    try {
      if (lstatSync(root.path).isSymbolicLink() && !existsSync(root.path)) {
        broken.push({ scope: root.scope, path: root.path });
        continue;
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (!existsSync(root.path)) {
      skipped.push(root);
      continue;
    }
    const { dirs, broken: brokenLinks } = findSkillDirs(root.path, { recursive: root.recursive, directOnly: root.directOnly });
    for (const link of brokenLinks) broken.push({ scope: root.scope, path: link });

    for (const dir of dirs) {
      try {
        const record = readSkill(dir, { scope: root.scope, agent: root.agent });
        records.push({
          ...record,
          path: dir,
          dirName: basename(dir),
          realpath: realpathSync(dir),
          isSymlink: lstatSync(dir).isSymbolicLink(),
        });
      } catch (error) {
        records.push({
          name: basename(dir),
          path: dir,
          dirName: basename(dir),
          scope: root.scope,
          agent: root.agent,
          realpath: dir,
          readError: error.message,
          description: "",
          descriptionTokens: 0,
          lineCount: 0,
          terms: new Set(),
          negativeTerms: new Set(),
          bodyTerms: new Set(),
          tags: new Set(),
          negativeTags: new Set(),
          overbroad: [],
          references: [],
          unlinkedReferences: [],
          missingReferences: [],
          executableFiles: [],
        });
      }
    }
  }

  return { records, broken, skipped };
}

/**
 * Group records into unique skills by (name, contentHash) or realpath so that
 * both symlinked installs and identical physical copies across runtimes/stores
 * are counted as one logical skill with multiple install instances.
 */
export function uniqueSkills(records) {
  const byIdentity = new Map();
  for (const record of records) {
    const key = record.contentHash
      ? `${record.name}\0${record.contentHash}`
      : record.realpath;
    const existing = byIdentity.get(key);
    const instance = {
      agent: record.agent,
      scope: record.scope,
      path: record.path,
      realpath: record.realpath,
    };
    if (existing) {
      existing.instances.push(instance);
    } else {
      byIdentity.set(key, {
        ...record,
        instances: [instance],
      });
    }
  }
  return [...byIdentity.values()];
}

/** Group records by agent, collapsing symlinked duplicates within that agent. */
export function perAgentSkills(records) {
  const agents = new Map();
  for (const record of records) {
    if (!agents.has(record.agent)) agents.set(record.agent, new Map());
    const skills = agents.get(record.agent);
    if (!skills.has(record.realpath)) skills.set(record.realpath, record);
  }
  return new Map([...agents].map(([agent, skills]) => [agent, [...skills.values()]]));
}

/** Analyze the inventory. Semantic verdicts are deliberately not produced. */
export function analyze(
  records,
  { threshold = 0.4, overlapAgents = new Set(["claude"]), broken: brokenOption = [] } = {},
  broken = brokenOption,
) {
  const skills = uniqueSkills(records);
  const issues = [];
  const collisions = [];
  const agents = perAgentSkills(records);

  for (const item of broken) {
    issues.push({
      level: "error",
      kind: "broken-symlink",
      name: basename(item.path),
      scope: item.scope,
      path: toPosix(item.path),
      message: `broken symlink: ${toPosix(item.path)}`,
    });
  }

  for (const skill of skills) {
    if (skill.readError) {
      issues.push({ level: "error", name: skill.name, scope: skill.scope, message: skill.readError });
      continue;
    }
    for (const issue of structuralIssues(skill)) {
      issues.push({ level: issue.level, name: skill.name, scope: skill.scope, message: issue.message });
    }
    const dirs = skill.instances.map((instance) => instance.scope);
    const distinctScopes = [...new Set(dirs)];
    if (distinctScopes.length > 1) {
      const realpaths = new Set(
        skill.instances.map((instance) => instance.realpath ?? skill.realpath),
      );
      issues.push({
        level: "info",
        name: skill.name,
        scope: distinctScopes.join(", "),
        message:
          realpaths.size === 1
            ? `installed through ${dirs.length} roots (same real path)`
            : `identical copy across ${realpaths.size} directories (${distinctScopes.join(", ")})`,
      });
    }
  }

  // Detect cross-runtime / cross-store content drift (same skill name, different contentHash
  // across different agents/stores such as claude vs cc-switch or codex).
  const byGlobalName = new Map();
  for (const skill of skills) {
    if (skill.readError) continue;
    if (!byGlobalName.has(skill.name)) byGlobalName.set(skill.name, []);
    byGlobalName.get(skill.name).push(skill);
  }
  for (const [name, variants] of byGlobalName) {
    if (variants.length < 2) continue;
    const allAgents = new Set(
      variants.flatMap((v) => v.instances.map((inst) => inst.agent)),
    );
    // Single-agent collisions are handled with finer granularity in the per-agent loop below.
    if (allAgents.size < 2) continue;
    const scopes = [
      ...new Set(variants.flatMap((v) => v.instances.map((inst) => inst.scope))),
    ];
    issues.push({
      level: "warn",
      name,
      scope: scopes.join(", "),
      message: `content drift across roots (${variants.length} distinct versions across ${scopes.join(", ")})`,
    });
  }

  for (const [agent, list] of agents) {
    const byName = new Map();
    for (const skill of list) {
      if (!byName.has(skill.name)) byName.set(skill.name, []);
      byName.get(skill.name).push(skill);
    }
    for (const [name, group] of byName) {
      if (group.length < 2) continue;
      const scopes = [...new Set(group.map((skill) => skill.scope))];
      const ordinary = group.filter((skill) => !skill.scope.startsWith("claude-plugin"));
      const ordinaryConflict = new Set(ordinary.map((skill) => skill.contentHash)).size > 1;
      const hasPlugin = !ordinaryConflict && scopes.some((scope) => scope.startsWith("claude-plugin"));
      const identical = new Set(group.map((skill) => skill.contentHash)).size === 1;
      collisions.push({ agent, name, scopes, pluginOnly: hasPlugin, identical });
      issues.push({
        level: hasPlugin || identical ? "warn" : "error",
        name,
        scope: `${agent}: ${scopes.join(", ")}`,
        message: hasPlugin
          ? "same name in a plugin and another scope (namespaced, check semantic overlap)"
          : identical
            ? "same skill copied into multiple scopes (check which one the loader prefers)"
            : "same name resolves to different skill directories",
      });
    }
  }

  const budgets = {};
  const overlaps = {};
  for (const [agent, list] of agents) {
    if (agent === "store") continue;
    budgets[agent] = {
      skills: list.length,
      descriptionTokens: list.reduce((sum, skill) => sum + (skill.descriptionTokens ?? 0), 0),
      characters: list.reduce((sum, skill) => sum + (skill.description?.length ?? 0), 0),
    };
    if (list.length < 2 || (overlapAgents !== null && !overlapAgents.has(agent))) {
      overlaps[agent] = [];
      continue;
    }
    const pairs = [];
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        if (a.name === b.name) continue;
        const result = overlapScore(a, b);
        if (result.score < threshold) continue;
        pairs.push({
          a: { name: a.name, scope: a.scope, description: a.description },
          b: { name: b.name, scope: b.scope, description: b.description },
          ...result,
        });
      }
    }
    overlaps[agent] = pairs.sort((x, y) => y.score - x.score);
  }

  return { skills, issues, collisions, budgets, overlaps, threshold, overlapAgents };
}

export function renderMarkdown(result, { roots, broken, skipped, generatedAt = new Date() } = {}) {
  const lines = [];
  lines.push("# Skill Audit");
  lines.push("");
  lines.push(`Generated: ${generatedAt.toISOString()}`);
  lines.push("");
  lines.push("Read-only report. Nothing was installed, removed, or rewritten.");
  lines.push("");

  lines.push("## Roots");
  lines.push("");
  for (const root of roots) {
    const exists = existsSync(root.path);
    lines.push(`- \`${root.scope}\` — ${toPosix(root.path)}${exists ? "" : " (absent)"}${root.activation === "unknown" ? " (activation unknown; included in estimate)" : ""}`);
  }
  if (skipped.length > 0) lines.push(`- skipped absent roots: ${skipped.length}`);
  if (broken.length > 0) {
    lines.push(`- broken symlinks: ${broken.length}`);
    for (const item of broken.slice(0, 10)) lines.push(`  - \`${item.scope}\`: ${toPosix(item.path)}`);
  }
  lines.push("");

  lines.push("## Trigger budget");
  lines.push("");
  lines.push("Estimated description surface from installed roots and applicable plugin settings. Actual loading, managed policy, CLI overrides and host truncation are not observed; references are not included.");
  lines.push("");
  lines.push("| Agent | Installed skills | Description tokens / turn |");
  lines.push("| :--- | ---: | ---: |");
  for (const [agent, budget] of Object.entries(result.budgets)) {
    lines.push(`| ${AGENT_LABELS[agent] ?? agent} | ${budget.skills} | ~${budget.descriptionTokens} |`);
  }
  lines.push("");

  const claudeSkills = result.skills
    .filter((skill) =>
      skill.instances
        ? skill.instances.some((inst) => inst.agent === "claude")
        : skill.agent === "claude",
    )
    .sort((a, b) => (b.descriptionTokens ?? 0) - (a.descriptionTokens ?? 0))
    .slice(0, 12);
  if (claudeSkills.length > 0) {
    lines.push("### Largest Claude Code descriptions");
    lines.push("");
    lines.push("| Skill | Scope | Tokens | Lines |");
    lines.push("| :--- | :--- | ---: | ---: |");
    for (const skill of claudeSkills) {
      const claudeScope = skill.instances?.find((inst) => inst.agent === "claude")?.scope ?? skill.scope;
      lines.push(
        `| \`${skill.name}\` | ${claudeScope} | ~${skill.descriptionTokens} | ${skill.lineCount} |`,
      );
    }
    lines.push("");
  }

  const errors = result.issues.filter((issue) => issue.level === "error");
  const warnings = result.issues.filter((issue) => issue.level === "warn");
  const infos = result.issues.filter((issue) => issue.level === "info");

  lines.push("## Problems");
  lines.push("");
  if (errors.length === 0 && warnings.length === 0) {
    lines.push("No structural problems found.");
  } else {
    for (const issue of [...errors, ...warnings]) {
      lines.push(`- **${issue.level}** \`${issue.name}\` (${issue.scope}): ${issue.message}`);
    }
  }
  lines.push("");
  if (infos.length > 0) {
    lines.push("<details><summary>Informational notes</summary>");
    lines.push("");
    for (const issue of infos) {
      lines.push(`- \`${issue.name}\` (${issue.scope}): ${issue.message}`);
    }
    lines.push("");
    lines.push("</details>");
    lines.push("");
  }

  lines.push("## Overlap candidates");
  lines.push("");
  lines.push(
    `Pairs scoring at or above ${result.threshold}. A high score means both descriptions claim similar triggers; it does not prove the advice conflicts. Read the pair, then decide keep / merge / remove.`,
  );
  if (result.overlapAgents !== null) {
    const compared = [...result.overlapAgents].map((agent) => AGENT_LABELS[agent] ?? agent).join(", ");
    lines.push("");
    lines.push(`Compared runtimes: ${compared}. Use \`--agents all\` to compare every installed runtime.`);
  }
  lines.push("");
  let pairCount = 0;
  for (const [agent, pairs] of Object.entries(result.overlaps)) {
    if (pairs.length === 0) continue;
    lines.push(`### ${AGENT_LABELS[agent] ?? agent}`);
    lines.push("");
    lines.push(`Showing ${Math.min(15, pairs.length)} of ${pairs.length} candidate pair(s).`);
    lines.push("");
    lines.push("| Skills | Score | Shared domains | Shared terms |");
    lines.push("| :--- | ---: | :--- | :--- |");
    for (const pair of pairs.slice(0, 15)) {
      pairCount += 1;
      lines.push(
        `| \`${pair.a.name}\` ↔ \`${pair.b.name}\` | ${pair.score} | ${pair.sharedTags.join(", ") || "—"} | ${pair.sharedTerms.slice(0, 5).join(", ") || "—"} |`,
      );
    }
    lines.push("");
  }
  if (pairCount === 0) lines.push("No candidate pairs above the threshold.");
  lines.push("");

  const broad = result.skills.filter((skill) => (skill.overbroad?.length ?? 0) > 0);
  lines.push("## Broad trigger wording");
  lines.push("");
  if (broad.length === 0) {
    lines.push("No broad trigger wording detected.");
  } else {
    lines.push("These descriptions claim a wide surface and are the usual cause of over-triggering.");
    lines.push("");
    for (const skill of broad) {
      lines.push(`- \`${skill.name}\` (${skill.scope}): ${skill.overbroad.join(", ")}`);
    }
  }
  lines.push("");

  lines.push("## What this report cannot tell you");
  lines.push("");
  lines.push("- Whether two skills actually give contradictory advice. That requires reading them, or an LLM arbitration pass.");
  lines.push("- Whether a skill improves outcomes. That needs the blind comparison in `evals/outcome-protocol.md`.");
  lines.push("- Which skill to remove. The report lists candidates; the decision stays with you.");
  lines.push("");

  return lines.join("\n");
}

export function buildLock(result, { roots, generatedAt = new Date() } = {}) {
  return {
    version: 2,
    budgetBasis: "estimated configured description surface; actual host loading and managed/session overrides unobserved",
    generatedAt: generatedAt.toISOString(),
    roots: roots.map((root) => ({ scope: root.scope, agent: root.agent, path: toPosix(root.path),
      ...(root.activation ? { activation: root.activation } : {}) })),
    budgets: result.budgets,
    issues: result.issues,
    skills: result.skills
      .map((skill) => ({
        name: skill.name,
        agent: skill.agent,
        scope: skill.scope,
        path: toPosix(skill.path),
        realpath: toPosix(skill.realpath),
        instances: (skill.instances ?? []).map((inst) => ({
          agent: inst.agent,
          scope: inst.scope,
          path: toPosix(inst.path),
          realpath: toPosix(inst.realpath ?? skill.realpath),
        })),
        contentHash: skill.contentHash,
        contentHashVersion: skill.contentHashVersion,
        description: skill.description,
        descriptionTokens: skill.descriptionTokens,
        lineCount: skill.lineCount,
        references: skill.references.length,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export function parseArgs(argv) {
  const options = {
    out: join(CWD, ".advisor-audit"),
    threshold: 0.4,
    roots: [],
    useDefaults: true,
    json: false,
    failOnIssues: false,
    overlapAgents: new Set(["claude"]),
  };
  const nextValue = (arg, value) => {
    if (!value || value.startsWith("-")) {
      throw new Error(`Missing or invalid value for ${arg}`);
    }
    return value;
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--out") options.out = resolve(nextValue(arg, argv[++i]));
    else if (arg === "--threshold") {
      const raw = nextValue(arg, argv[++i]);
      const threshold = Number(raw);
      if (Number.isNaN(threshold) || threshold < 0 || threshold > 1) {
        throw new Error("--threshold must be a number between 0 and 1");
      }
      options.threshold = threshold;
    } else if (arg === "--root") {
      const value = nextValue(arg, argv[++i]);
      const split = value.indexOf("=");
      if (split <= 0 || split === value.length - 1) throw new Error("--root expects scope=path");
      options.roots.push({
        scope: value.slice(0, split),
        agent: value.slice(0, split).startsWith("cc-switch") ? "store" : value.slice(0, split).split("-")[0],
        path: resolve(value.slice(split + 1)),
      });
    } else if (arg === "--no-defaults") options.useDefaults = false;
    else if (arg === "--agents") {
      const value = nextValue(arg, argv[++i]);
      const list = value.split(",").map((agent) => agent.trim()).filter(Boolean);
      if (list.length === 0) throw new Error("Missing or invalid value for --agents");
      options.overlapAgents = value === "all" ? null : new Set(list);
    } else if (arg === "--json") options.json = true;
    else if (arg === "--fail-on-issues") options.failOnIssues = true;
    else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node scripts/audit_skills.mjs [--out DIR] [--threshold N] [--agents claude|all|list] [--root scope=path]... [--no-defaults] [--json] [--fail-on-issues]");
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

export function runAudit(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const roots = options.useDefaults
    ? [...DEFAULT_ROOTS, ...installedPluginRoots(), ...options.roots]
    : options.roots;
  const { records, broken, skipped } = discover(roots);
  const result = analyze(
    records,
    {
      threshold: options.threshold,
      overlapAgents: options.overlapAgents,
    },
    broken,
  );

  if (options.json) {
    console.log(JSON.stringify(buildLock(result, { roots }), null, 2));
  } else {
    const report = renderMarkdown(result, { roots, broken, skipped });
    const lock = buildLock(result, { roots });
    mkdirSync(options.out, { recursive: true });
    writeFileSync(join(options.out, "audit-report.md"), `${report}\n`, "utf8");
    writeFileSync(join(options.out, "skills.lock.json"), `${JSON.stringify(lock, null, 2)}\n`, "utf8");

    const errors = result.issues.filter((issue) => issue.level === "error").length;
    const warnings = result.issues.filter((issue) => issue.level === "warn").length;
    const pairs = Object.values(result.overlaps).reduce((sum, list) => sum + list.length, 0);
    const budgets = Object.entries(result.budgets)
      .map(([agent, budget]) => `${AGENT_LABELS[agent] ?? agent}: ${budget.skills} skills, ~${budget.descriptionTokens} tokens/turn`)
      .join("; ");
    const totalInstances = result.skills.reduce(
      (sum, skill) => sum + (skill.instances?.length ?? 1),
      0,
    );
    console.log(
      `Scanned ${result.skills.length} unique skills (${totalInstances} installed instances).`,
    );
    console.log(budgets || "No skills found.");
    console.log(`${errors} error(s), ${warnings} warning(s), ${pairs} overlap candidate pair(s).`);
    console.log(`Report: ${toPosix(join(options.out, "audit-report.md"))}`);
    console.log(`Lockfile: ${toPosix(join(options.out, "skills.lock.json"))}`);
  }

  if (options.failOnIssues) {
    return result.issues.some((issue) => issue.level === "error") ? 1 : 0;
  }
  return 0;
}

const invokedDirectly =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  try {
    process.exit(runAudit());
  } catch (error) {
    console.error(`audit failed: ${error.message}`);
    process.exit(1);
  }
}
