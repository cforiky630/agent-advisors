import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";

/** Enumerate bundled Markdown; never follow directory links. */
export function markdownFiles(root) {
  const files = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) files.push(...markdownFiles(path));
    else if (entry.isFile() && /\.(?:md|markdown)$/i.test(entry.name)) files.push(path);
  }
  return files.sort();
}

export function brokenMarkdownLinks(docPath, text) {
  const source = text.replace(/^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*\1[ \t]*$/gm, "")
    .replace(/`+[^`\n]*`+/g, "");
  const targets = [
    ...source.matchAll(/\[[^\]]*\]\((<[^>]*>|[^\s)]+)(?:\s+["'][^\n]*?["'])?\)/g),
    ...source.matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi),
    ...source.matchAll(/^ {0,3}\[[^\]]+\]:\s*(<[^>]*>|\S+)/gm),
  ];
  const errors = [];
  for (const match of targets) {
    const target = match[1].replace(/^<|>$/g, "").trim();
    if (!target || /^(?:#|\/\/|[a-z][a-z0-9+.-]*:)/i.test(target)) continue;
    let local;
    try { local = decodeURIComponent(target.split(/[?#]/)[0]); }
    catch { errors.push(`invalid link encoding: ${target}`); continue; }
    if (local && !existsSync(join(dirname(docPath), local))) errors.push(`broken relative link: ${target}`);
  }
  return errors;
}
