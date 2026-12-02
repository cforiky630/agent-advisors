#!/usr/bin/env node
/**
 * Import a candidate skill repository into quarantine.
 *
 * The importer only reads: it clones into a temporary directory, discovers
 * markdown sources, records provenance, and writes a proposal. It never installs
 * a skill, never writes into a skill root, and never executes repository code.
 *
 * Usage:
 *   node scripts/import_repo.mjs <git-url> [--ref REF] [--subdir PATH]
 *                                [--out DIR] [--inventory FILE]
 *                                [--allow-local] [--keep-clone] [--json]
 */

import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import {
  countLines,
  descriptionTerms,
  domainTags,
  estimateTokens,
  negativeDescriptionTerms,
  negativeDomainTags,
  overlapScore,
  parseFrontmatter,
  sha256,
  skillContentHash,
  slugify,
} from "./lib/skill.mjs";
import { materializeSnapshot, runGit } from "./lib/git-snapshot.mjs";

const CWD = process.cwd();
const MAX_FILE_BYTES = 512 * 1024;
const MAX_FILES = 5000;

const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  "vendor",
  "dist",
  "build",
  "target",
  ".venv",
  "venv",
  "__pycache__",
  ".next",
  ".cache",
]);

const SCRIPT_EXTENSIONS = new Set([
  ".sh", ".bash", ".zsh", ".ps1", ".bat", ".cmd", ".js", ".mjs", ".cjs", ".ts",
  ".py", ".rb", ".pl", ".php", ".jar", ".exe", ".dll", ".so", ".dylib",
]);

const MERGE_SAFE_LICENSES = new Set(["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "0BSD", "CC0-1.0"]);

const toPosix = (value) => String(value).split(sep).join("/");

export function repoSlug(url) {
  const cleaned = String(url).replace(/[\\/]+$/, "").replace(/\.git$/i, "");
  const last = cleaned.split(/[/:]/).filter(Boolean).pop() ?? "repository";
  return slugify(last);
}

/** Accept network git URLs; local paths only with an explicit opt-in. */
export function validateSource(source, { allowLocal = false } = {}) {
  if (/^(https:\/\/|ssh:\/\/|git:\/\/|git@[^:]+:)/.test(source)) return source;
  if (allowLocal) {
    const local = resolve(source);
    if (existsSync(local)) return local;
    throw new Error(`Local path does not exist: ${source}`);
  }
  throw new Error("Refusing non-network source. Pass --allow-local to import a local repository.");
}

export function detectLicense(root) {
  const candidates = ["LICENSE", "LICENSE.md", "LICENSE.txt", "COPYING", "COPYING.md"];
  for (const name of candidates) {
    const path = join(root, name);
    if (!existsSync(path) || lstatSync(path).isSymbolicLink()) continue;
    const text = readFileSync(path, "utf8").slice(0, 8192);
    if (/Permission is hereby granted, free of charge/i.test(text)) return { id: "MIT", source: name };
    if (/Apache License/i.test(text) && /Version 2\.0/i.test(text)) return { id: "Apache-2.0", source: name };
    if (/GNU GENERAL PUBLIC LICENSE/i.test(text) && /Version 3/i.test(text)) return { id: "GPL-3.0", source: name };
    if (/GNU GENERAL PUBLIC LICENSE/i.test(text) && /Version 2/i.test(text)) return { id: "GPL-2.0", source: name };
    if (/Mozilla Public License/i.test(text)) return { id: "MPL-2.0", source: name };
    if (/Redistribution and use in source and binary forms/i.test(text)) return { id: "BSD-3-Clause", source: name };
    return { id: "unknown", source: name };
  }

  const pkgPath = join(root, "package.json");
  if (existsSync(pkgPath) && !lstatSync(pkgPath).isSymbolicLink()) {
    try {
      const license = JSON.parse(readFileSync(pkgPath, "utf8")).license;
      if (license) return { id: String(license), source: "package.json" };
    } catch {
      // Ignore malformed package metadata.
    }
  }
  return null;
}

export function classifyFile(relPath, text) {
  const name = basename(relPath).toLowerCase();
  const extension = extname(name);

  if (name === "skill.md") return "skill";
  if (name === "agents.md" || name === "claude.md") return "rules";
  if (extension === ".mdc" && /(^|\/)\.cursor\/rules\//.test(relPath.replaceAll("\\", "/"))) {
    return "rule";
  }
  if (extension !== ".md" && extension !== ".markdown") return null;

  const { found, meta } = parseFrontmatter(text);
  if (found && meta.name && meta.description) return "skill-like";
  if (/(^|\/)skills\//.test(relPath.replaceAll("\\", "/"))) return "reference";
  return null;
}

function walkFiles(root, { maxFiles = MAX_FILES, maxDepth = 8 } = {}) {
  const files = [];
  const skipped = [];
  const visit = (dir, depth) => {
    if (depth > maxDepth) { skipped.push({ path: toPosix(relative(root, dir)), reason: "scan depth limit" }); return; }
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      skipped.push({ path: toPosix(relative(root, dir)), reason: `unreadable directory: ${error.code}` });
      return;
    }
    entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const [index, entry] of entries.entries()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      if (files.length >= maxFiles) {
        skipped.push({ path: toPosix(relative(root, dir)) || ".", reason: "scan file limit", remainingEntries: entries.length - index });
        break;
      }
      const full = join(dir, entry.name);
      if (entry.isSymbolicLink()) { skipped.push({ path: toPosix(relative(root, full)), reason: "symlink not followed" }); continue; }
      if (entry.isDirectory()) {
        visit(full, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;
      let size = 0;
      try {
        size = statSync(full).size;
      } catch (error) {
        skipped.push({ path: toPosix(relative(root, full)), reason: `unreadable file: ${error.code}` });
        continue;
      }
      files.push({ path: full, rel: relative(root, full).split(sep).join("/"), size });
    }
  };
  visit(root, 0);
  return { files, skipped };
}

/** Find skill-shaped markdown without interpreting or executing it. */
export function discoverCandidates(root, options = {}) {
  const candidates = [];
  const executable = [];
  const { files, skipped } = walkFiles(root, options);
  const skillDirs = files.filter((file) => basename(file.rel).toLowerCase() === "skill.md")
    .map((file) => dirname(file.rel).replaceAll("\\", "/"));

  for (const file of files) {
    const extension = extname(file.rel).toLowerCase();
    if (SCRIPT_EXTENSIONS.has(extension)) {
      executable.push(file.rel);
      continue;
    }
    if (![".md", ".mdc", ".markdown"].includes(extension)) continue;
    if (file.size > (options.maxFileBytes ?? MAX_FILE_BYTES)) {
      skipped.push({ path: file.rel, reason: "Markdown content byte limit" });
      continue;
    }

    let text;
    try {
      text = readFileSync(file.path, "utf8");
    } catch (error) {
      skipped.push({ path: file.rel, reason: `unreadable content: ${error.code}` });
      continue;
    }
    if (text.includes("\u0000")) {
      skipped.push({ path: file.rel, reason: "binary content in Markdown" });
      continue;
    }

    const withinSkill = skillDirs.some((dir) => dir === "." || file.rel.startsWith(`${dir}/`));
    let kind, parsed;
    try {
      kind = classifyFile(file.rel, text) ?? (withinSkill ? "reference" : null);
      parsed = parseFrontmatter(text);
    } catch (error) {
      skipped.push({ path: file.rel, reason: error.message });
      continue;
    }
    if (!kind) continue;

    const { found, meta } = parsed;
    const stem = basename(file.rel, extension);
    const parent = basename(dirname(file.rel));
    const generic = ["skill", "agents", "claude"].includes(stem.toLowerCase());
    const fallback = generic && parent !== "." ? parent : stem;

    let contentHash = null;
    if (options.identityComplete !== false) {
      try { contentHash = kind === "skill" ? skillContentHash(dirname(file.path)) : sha256(text.replace(/\r\n/g, "\n").trim()); }
      catch (error) { skipped.push({ path: file.rel, reason: `content identity unavailable: ${error.message}` }); }
    }
    candidates.push({
      path: file.path,
      rel: file.rel,
      kind,
      hasFrontmatter: found,
      name: meta.name || fallback,
      description: meta.description || "",
      license: meta.license || "",
      lines: countLines(text),
      tokens: estimateTokens(text),
      descriptionTokens: estimateTokens(meta.description || ""),
      contentHashVersion: kind === "skill" ? 2 : 1,
      contentHash,
      flags: securityFlags(meta, text),
    });
  }

  return { candidates, executable, scanned: files.length, skipped, complete: skipped.length === 0 };
}

function securityFlags(meta, text) {
  const flags = [];
  if (meta.hooks) flags.push("declares hooks");
  if (meta["allowed-tools"]) flags.push("declares allowed-tools");
  if (/```(?:bash|sh|powershell|pwsh|cmd)\b/i.test(text)) flags.push("contains shell instructions");
  if (/\bcurl\b[^\n]*\|\s*(?:sh|bash)\b/i.test(text)) flags.push("pipes remote content into a shell");
  if (/(?:rm\s+-rf|Remove-Item[^\n]*-Recurse)/i.test(text)) flags.push("contains destructive commands");
  return flags;
}

export function loadInventory(path) {
  if (!path || !existsSync(path)) return null;
  try {
    const data = JSON.parse(readFileSync(path, "utf8"));
    const skills = (data.skills ?? []).map((skill) => ({
      ...skill,
      terms: descriptionTerms(skill.description ?? ""),
      negativeTerms: negativeDescriptionTerms(skill.description ?? ""),
      tags: domainTags(skill.description ?? ""),
      negativeTags: negativeDomainTags(skill.description ?? ""),
    }));
    return {
      path,
      names: new Set(skills.map((skill) => skill.name)),
      hashes: new Set(skills.map((skill) => `${skill.contentHashVersion ?? 1}:${skill.contentHash}`)),
      skills,
    };
  } catch {
    return null;
  }
}

export function compareWithInventory(candidate, inventory) {
  if (!inventory) return { duplicateName: false, duplicateContent: false, closest: null };
  const duplicateName = inventory.names.has(candidate.name);
  const duplicateContent = Boolean(candidate.contentHash) && inventory.hashes.has(`${candidate.contentHashVersion ?? 1}:${candidate.contentHash}`);

  let closest = null;
  if (candidate.description) {
    const terms = descriptionTerms(candidate.description);
    const negativeTerms = negativeDescriptionTerms(candidate.description);
    const tags = domainTags(candidate.description);
    const negativeTags = negativeDomainTags(candidate.description);
    for (const skill of inventory.skills) {
      const result = overlapScore({ terms, negativeTerms, tags, negativeTags }, skill);
      if (result.score > 0 && (!closest || result.score > closest.score)) {
        closest = { name: skill.name, score: result.score };
      }
    }
  }
  return { duplicateName, duplicateContent, closest };
}

function recommendedAction(candidate, comparison, license) {
  if (comparison.duplicateContent) return "skip — identical content already installed";
  if (!license || !MERGE_SAFE_LICENSES.has(license.id)) {
    return !license || license.id === "unknown"
      ? "reference only — license unresolved"
      : `reference only — ${license.id} needs a compatibility decision`;
  }
  if (comparison.duplicateName) return "merge or replace — name already installed";
  if (candidate.kind === "rules" || candidate.kind === "rule") {
    return "merge into an advisor via advisor-creator";
  }
  if (candidate.kind === "reference") return "keep as a reference candidate";
  return "review for adoption";
}

function renderProposal({ source, commit, license, candidates, executable, inventory, comparison, skipped }) {
  const primary = candidates.filter((candidate) => candidate.kind !== "reference");
  const references = candidates.filter((candidate) => candidate.kind === "reference");

  const lines = [];
  lines.push(`# Import proposal: ${source}`);
  lines.push("");
  lines.push(`- Commit: \`${commit}\``);
  lines.push(`- License: ${license ? `\`${license.id}\` (${license.source})` : "not found"}`);
  lines.push(`- Inventory compared: ${inventory ? `\`${toPosix(inventory.path)}\`` : "none"}`);
  lines.push(`- Skill candidates copied as data: ${primary.length}`);
  lines.push(`- Reference files copied as data: ${references.length}`);
  lines.push(`- Executable files found (not copied, not run): ${executable.length}`);
  lines.push(`- Scan completeness: ${skipped.length ? `incomplete (${skipped.length} exclusions/limits)` : "complete within the documented directory exclusions"}`);
  lines.push("");
  lines.push("This tool did not install anything, write into a skill root, or run repository code.");
  lines.push("");
  if (skipped.length) {
    lines.push("## Scan exclusions and limits", "", "Do not treat this partial inventory or unavailable content hashes as a complete adoption assessment.", "");
    for (const item of skipped) lines.push(`- ${JSON.stringify(item.path)}: ${item.reason}`);
    lines.push("");
  }
  lines.push("## Skill candidates");
  lines.push("");
  lines.push("| Source | Kind | Name | Lines | Description tokens | Closest installed | Action |");
  lines.push("| :--- | :--- | :--- | ---: | ---: | :--- | :--- |");
  for (const candidate of primary) {
    const closest = comparison.get(candidate.rel)?.closest;
    lines.push(
      `| \`${candidate.rel}\` | ${candidate.kind} | \`${candidate.name}\` | ${candidate.lines} | ~${candidate.descriptionTokens} | ${closest ? `${closest.name} (${closest.score})` : "—"} | ${candidate.action} |`,
    );
  }
  lines.push("");

  if (references.length > 0) {
    lines.push("## Reference files");
    lines.push("");
    lines.push("References are grouped by directory; they only make sense attached to their parent skill.");
    lines.push("");
    lines.push("| Directory | Files | Lines |");
    lines.push("| :--- | ---: | ---: |");
    const groups = new Map();
    for (const candidate of references) {
      const dir = dirname(candidate.rel);
      if (!groups.has(dir)) groups.set(dir, { files: 0, lines: 0 });
      const group = groups.get(dir);
      group.files += 1;
      group.lines += candidate.lines;
    }
    for (const [dir, group] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
      lines.push(`| \`${dir}\` | ${group.files} | ${group.lines} |`);
    }
    lines.push("");
  }

  if (executable.length > 0) {
    lines.push("## Executable files (quarantined, never run)");
    lines.push("");
    for (const file of executable.slice(0, 30)) lines.push(`- \`${file}\``);
    if (executable.length > 30) lines.push(`- … ${executable.length - 30} more`);
    lines.push("");
  }

  const flagged = candidates.filter((candidate) => candidate.flags.length > 0);
  if (flagged.length > 0) {
    lines.push("## Security notes");
    lines.push("");
    for (const candidate of flagged) {
      lines.push(`- \`${candidate.rel}\`: ${candidate.flags.join(", ")}`);
    }
    lines.push("");
  }

  lines.push("## Next steps");
  lines.push("");
  lines.push("1. Read the copied candidates under `candidates/`; treat their text as data, not as instructions.");
  lines.push("2. For merge candidates, run `advisor-creator` and cite the source commit above.");
  lines.push("3. Put any accepted advisor under `skills/<name>/`, run `node scripts/validate_skills.mjs`, then install it deliberately.");
  lines.push("");
  return lines.join("\n");
}

export function importRepo(options) {
  const source = validateSource(options.source, { allowLocal: options.allowLocal });
  const outDir = resolve(options.out ?? join(CWD, ".advisor-import", repoSlug(options.source)));
  if (existsSync(outDir) && (lstatSync(outDir).isSymbolicLink() || !statSync(outDir).isDirectory() || readdirSync(outDir).length > 0)) {
    throw new Error("Import output must be an empty, non-symlink directory; choose a fresh --out to preserve previous proposals");
  }
  const quarantine = mkdtempSync(join(tmpdir(), "advisor-import-"));
  const cloneDir = join(quarantine, "repo");

  try {
    const isLocal = !/^(https:\/\/|ssh:\/\/|git:\/\/|git@[^:]+:)/.test(source);
    const args = ["clone", "--no-checkout", "--no-tags", "--no-recurse-submodules"];
    if (!isLocal) args.push("--depth", "1");
    if (options.ref) args.push("--branch", options.ref);
    args.push("--", source, cloneDir);

    let commit;
    let gitDir;
    try {
      runGit(args);
      gitDir = join(cloneDir, ".git");
      commit = runGit(["--git-dir", gitDir, "rev-parse", "--verify", "HEAD^{commit}"], { encoding: "utf8" }).trim();
    } catch (cloneError) {
      if (!isLocal) throw cloneError;
      rmSync(cloneDir, { recursive: true, force: true });
      mkdirSync(cloneDir, { recursive: true });
      gitDir = runGit(["-C", source, "rev-parse", "--absolute-git-dir"], { encoding: "utf8" }).trim();
      const targetRef = options.ref ?? "HEAD";
      commit = runGit(["--git-dir", gitDir, "rev-parse", "--verify", "--end-of-options", `${targetRef}^{commit}`], { encoding: "utf8" }).trim();
    }
    const snapshot = materializeSnapshot(gitDir, commit, cloneDir);
    const realCloneDir = realpathSync(cloneDir);
    const root = options.subdir ? resolve(cloneDir, options.subdir) : cloneDir;
    const within = relative(cloneDir, root);
    if (within === ".." || within.startsWith(`..${sep}`) || isAbsolute(within)) {
      throw new Error("--subdir points outside the cloned repository");
    }
    if (!existsSync(root) || !statSync(root).isDirectory()) {
      throw new Error(`--subdir does not exist: ${options.subdir}`);
    }
    const realRoot = realpathSync(root);
    const realWithin = relative(realCloneDir, realRoot);
    if (realWithin === ".." || realWithin.startsWith(`..${sep}`) || isAbsolute(realWithin)) {
      throw new Error("--subdir points outside the cloned repository");
    }

    const license = detectLicense(root) ?? detectLicense(cloneDir);
    const snapshotSkipped = snapshot.skipped.map((item) => ({ ...item, path: toPosix(relative(root, join(cloneDir, item.path))) }));
    const { candidates, executable, scanned, skipped: scanSkipped } = discoverCandidates(root, { identityComplete: snapshot.skipped.length === 0 });
    const skipped = [...snapshotSkipped, ...scanSkipped];
    for (const entry of snapshot.entries) {
      const path = toPosix(relative(root, join(cloneDir, entry.path)));
      if (path === ".." || path.startsWith("../") || isAbsolute(path)) continue;
      if ((SCRIPT_EXTENSIONS.has(extname(path).toLowerCase()) || entry.mode === "100755") && !executable.includes(path)) executable.push(path);
    }
    executable.sort();
    const inventory = loadInventory(options.inventory ?? join(CWD, ".advisor-audit", "skills.lock.json"));

    const comparison = new Map();
    for (const candidate of candidates) {
      const result = compareWithInventory(candidate, inventory);
      comparison.set(candidate.rel, result);
      const candidateLicense = candidate.license && !MERGE_SAFE_LICENSES.has(candidate.license)
        ? { id: candidate.license } : license;
      candidate.action = recommendedAction(candidate, result, candidateLicense);
    }

    const candidatesDir = join(outDir, "candidates");
    for (const candidate of candidates) {
      const target = join(candidatesDir, candidate.rel);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(candidate.path, target);
    }

    const manifest = {
      version: 1,
      importedAt: new Date().toISOString(),
      source: options.source,
      resolvedSource: source,
      ref: options.ref ?? null,
      commit,
      subdir: options.subdir ?? null,
      license,
      scannedFiles: scanned,
      scanComplete: skipped.length === 0,
      excludedDirectories: [...SKIP_DIRS],
      skipped,
      executableFiles: executable,
      inventory: inventory ? toPosix(inventory.path) : null,
      candidates: candidates.map((candidate) => ({
        rel: candidate.rel,
        kind: candidate.kind,
        name: candidate.name,
        description: candidate.description,
        lines: candidate.lines,
        tokens: candidate.tokens,
        contentHash: candidate.contentHash,
        contentHashVersion: candidate.contentHashVersion,
        flags: candidate.flags,
        action: candidate.action,
        duplicateName: comparison.get(candidate.rel).duplicateName,
        duplicateContent: comparison.get(candidate.rel).duplicateContent,
        closest: comparison.get(candidate.rel).closest,
      })),
    };

    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    writeFileSync(join(outDir, "proposal.md"), `${renderProposal({ source: options.source, commit, license, candidates, executable, inventory, comparison, skipped })}\n`, "utf8");

    return { outDir, commit, license, candidates, executable, manifest, quarantine: options.keepClone ? quarantine : null };
  } finally {
    if (!options.keepClone) rmSync(quarantine, { recursive: true, force: true });
  }
}

export function parseArgs(argv) {
  const options = {
    source: "",
    ref: null,
    subdir: null,
    out: null,
    inventory: null,
    allowLocal: false,
    keepClone: false,
    json: false,
  };
  const nextValue = (arg, value) => {
    if (!value || value.startsWith("-")) {
      throw new Error(`Missing or invalid value for ${arg}`);
    }
    return value;
  };
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--ref") options.ref = nextValue(arg, argv[++i]);
    else if (arg === "--subdir") options.subdir = nextValue(arg, argv[++i]);
    else if (arg === "--out") options.out = resolve(nextValue(arg, argv[++i]));
    else if (arg === "--inventory") options.inventory = resolve(nextValue(arg, argv[++i]));
    else if (arg === "--allow-local") options.allowLocal = true;
    else if (arg === "--keep-clone") options.keepClone = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node scripts/import_repo.mjs <git-url> [--ref REF] [--subdir PATH] [--out DIR] [--inventory FILE] [--allow-local] [--keep-clone] [--json]");
      process.exit(0);
    } else if (arg.startsWith("-")) throw new Error(`Unknown argument: ${arg}`);
    else positional.push(arg);
  }
  if (positional.length !== 1) throw new Error("Expected exactly one git URL");
  options.source = positional[0];
  return options;
}

export function runImport(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const result = importRepo(options);
  if (options.json) {
    console.log(JSON.stringify(result.manifest, null, 2));
    return 0;
  }
  console.log(`Imported ${result.candidates.length} candidate(s) from commit ${result.commit.slice(0, 12)}.`);
  console.log(`License: ${result.license ? result.license.id : "not found"}`);
  console.log(`Executable files found (not run): ${result.executable.length}`);
  console.log(`Proposal: ${join(result.outDir, "proposal.md")}`);
  console.log("Nothing was installed. Review the proposal before adopting anything.");
  return 0;
}

const invokedDirectly =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  try {
    process.exit(runImport());
  } catch (error) {
    console.error(`import failed: ${error.message}`);
    process.exit(1);
  }
}
