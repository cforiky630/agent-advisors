#!/usr/bin/env node
/**
 * Structural validator for this repository.
 *
 * Checks every skill's frontmatter, size, required sections, reference links,
 * and relative links throughout bundled Markdown. Run npm ci first.
 *
 * Usage:
 *   node scripts/validate_skills.mjs
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import {
  countLines,
  evaluateTriggerCorpus,
  parseFrontmatter,
  parseTriggerCases,
  readSkill,
} from "./lib/skill.mjs";
import { brokenMarkdownLinks, markdownFiles } from "./lib/markdown.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MAX_SKILL_LINES = 150;
const MAX_DESCRIPTION_CHARS = 1200;
const MAX_DESCRIPTION_TOKENS = 140;

const REQUIRED_ADVISOR_SECTIONS = [
  "## 1. Scenario Decision Matrix",
  "## 2. Engineering Trade-offs",
  "## 3. Condensed Nano Rulesets",
  "## 4. Deep Knowledge Base",
  "## 5. Output Delivery Format",
];

const REQUIRED_ADVISOR_MARKERS = [
  ["**Probe**:", "evidence-gated codebase probe ('**Probe**:') in Section 2"],
  ["**Invalidate When**:", "falsifiability counter-indication ('**Invalidate When**:') in Section 2"],
  ["CP-1", "Runtime Checkpoint Gate ('CP-1'/'CP-2'/'CP-3') in Operating Boundaries"],
  ["### Runtime Checkpoint Procedure", "self-contained runtime checkpoint procedure"],
];

// [pattern, explanation]. These encode defects this repository has already fixed,
// so they cannot quietly return through a copy-paste contribution.
const PROHIBITED = [
  [/#\s*OBEY\b/, "loaded imperative header"],
  [/\bread_file\b/, "tool-specific file reader name"],
  [/70\+\s+(?:OOP|Standard)/, "inflated pattern count"],
  [/\b90%\s+of\b/, "unsupported precision claim"],
  [/https:\/\/github\.com\)/, "placeholder link"],
  [/comprehensive treaties/, "misleading phrasing"],
  [/\b14 classics\b/, "catalog count inconsistent with the 8-domain framing"],
  [/This repository follows \*\*/i, "reference treats book summary as host-repo mandate"],
  [/^##\s*Hard rules\b/im, "dogmatic reference heading conflicting with entrypoint boundaries"],
];

const SCANNED_DOCS = [
  "README.md",
  "README_ZH.md",
  "CONTRIBUTING.md",
  "docs/AUDIT.md",
  "docs/CHECKPOINT_PROTOCOL.md",
  "docs/provenance/README.md",
  "docs/provenance/advisor-creator.md",
  "docs/provenance/api-security-advisor.md",
  "docs/provenance/data-storage-advisor.md",
  "docs/provenance/software-design-advisor.md",
  "evals/outcome-protocol.md",
  "evals/trigger-cases.md",
  "evals/api-security-trigger-cases.md",
  "evals/data-storage-trigger-cases.md",
  "evals/advisor-creator-trigger-cases.md",
];

const TRIGGER_EVAL_DOCS = [
  ["evals/trigger-cases.md", "software-design-advisor"],
  ["evals/api-security-trigger-cases.md", "api-security-advisor"],
  ["evals/data-storage-trigger-cases.md", "data-storage-advisor"],
  ["evals/advisor-creator-trigger-cases.md", "advisor-creator"],
];
export function validateRepository(root = ROOT, { log = console.log } = {}) {
  const errors = [];

  const rel = (path) => relative(root, path).split(sep).join("/");
  const fail = (path, message) => errors.push(`${rel(path)}: ${message}`);
  const read = (path) => readFileSync(path, "utf8");

  function checkProhibited(path, text) {
    for (const [pattern, explanation] of PROHIBITED) {
      const match = pattern.exec(text);
      if (!match) continue;
      const line = text.slice(0, match.index).split("\n").length;
      fail(path, `line ${line}: prohibited pattern '${match[0]}' (${explanation})`);
    }
  }

  function checkSkill(skillMd) {
    const dirName = dirname(skillMd).split(sep).pop();
    const text = read(skillMd);
    const { found, meta, body } = parseFrontmatter(text);
    const record = readSkill(dirname(skillMd));

    if (!found) fail(skillMd, "missing YAML frontmatter");

    const name = meta.name ?? "";
    if (!name) {
      fail(skillMd, "frontmatter is missing 'name'");
    } else if (name !== dirName) {
      fail(skillMd, `name '${name}' does not match directory '${dirName}'`);
    } else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) {
      fail(skillMd, `name '${name}' is not kebab-case`);
    }

    const description = meta.description ?? "";
    if (!description) {
      fail(skillMd, "frontmatter is missing 'description'");
    } else {
      if (description.length > MAX_DESCRIPTION_CHARS) {
        fail(skillMd, `description is ${description.length} chars (max ${MAX_DESCRIPTION_CHARS})`);
      }
      if (record.descriptionTokens > MAX_DESCRIPTION_TOKENS) {
        fail(skillMd, `description is ~${record.descriptionTokens} tokens (max ${MAX_DESCRIPTION_TOKENS})`);
      }
    }

    if (meta.license !== "MIT") fail(skillMd, "frontmatter must declare 'license: MIT'");

    const lines = countLines(text);
    if (lines > MAX_SKILL_LINES) fail(skillMd, `${lines} lines (max ${MAX_SKILL_LINES})`);

    if (dirName.endsWith("-advisor")) {
      for (const heading of REQUIRED_ADVISOR_SECTIONS) {
        if (!body.includes(heading)) fail(skillMd, `missing required section '${heading}'`);
      }
      for (const [marker, explanation] of REQUIRED_ADVISOR_MARKERS) {
        if (!body.includes(marker)) fail(skillMd, `missing ${explanation}`);
      }
      for (const file of record.references) {
        const refText = read(join(dirname(skillMd), "references", file));
        if (!/##\s+When This Default Fails/i.test(refText)) {
          fail(skillMd, `reference is missing a '## When This Default Fails' counter-indications section: references/${file}`);
        }
      }
    }

    if (record.negativeTerms.size === 0) {
      fail(skillMd, "description is missing explicit anti-trigger boundary ('Do not trigger for...')");
    }

    for (const file of record.unlinkedReferences) {
      fail(skillMd, `reference is never linked: references/${file}`);
    }
    for (const file of record.missingReferences) {
      fail(skillMd, `linked reference does not exist: ${file.includes("/") ? file : `references/${file}`}`);
    }
    if (record.overbroad.length > 0) {
      fail(skillMd, `broad trigger wording in description: ${record.overbroad.join(", ")}`);
    }

    checkProhibited(skillMd, text);
    return record;
  }

  function checkDoc(docPath) {
    const text = read(docPath);
    for (const message of brokenMarkdownLinks(docPath, text)) fail(docPath, message);
    checkProhibited(docPath, text);
  }

  const skillsDir = join(root, "skills");
  const skillFiles = readdirSync(skillsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(skillsDir, entry.name, "SKILL.md"))
    .filter(existsSync)
    .sort();

  if (skillFiles.length === 0) fail(skillsDir, "no skills found");

  const skillRecords = [];
  for (const skillMd of skillFiles) {
    try { skillRecords.push(checkSkill(skillMd)); }
    catch (error) { fail(skillMd, error.message); }
    log(`checked ${rel(skillMd)}`);
  }

  const bundledDocs = skillFiles.flatMap((skillMd) => markdownFiles(dirname(skillMd)));
  for (const docName of new Set([...SCANNED_DOCS, ...bundledDocs.map(rel)])) {
    const docPath = join(root, docName);
    if (!existsSync(docPath)) {
      fail(root, `missing ${docName}`);
      continue;
    }
    checkDoc(docPath);
    log(`checked ${docName}`);
  }

  const triggerSuites = [];
  for (const [evalDoc, fallbackSkill] of TRIGGER_EVAL_DOCS) {
    const fullPath = join(root, evalDoc);
    if (!existsSync(fullPath)) continue;
    triggerSuites.push(parseTriggerCases(read(fullPath), fallbackSkill));
  }
  const evalResult = evaluateTriggerCorpus(skillRecords, triggerSuites);
  for (const failure of evalResult.failures) {
    fail(join(root, "evals"), failure.message);
  }
  log(`checked ${evalResult.checkedCases} static trigger cases; ${evalResult.manualCases.length} deferral cases require manual runtime evaluation (${evalResult.totalCases} total)`);

  if (errors.length > 0) {
    log(`\n${errors.length} problem(s) found:`);
    for (const error of errors) log(`  - ${error}`);
    return 1;
  }

  log("\nAll checks passed.");
  return 0;
}

const invokedPath = process.argv[1] && resolve(process.argv[1]);
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath && (process.platform === "win32"
  ? modulePath.toLowerCase() === invokedPath.toLowerCase()
  : modulePath === invokedPath)) process.exit(validateRepository());
