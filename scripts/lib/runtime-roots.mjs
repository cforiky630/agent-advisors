import { join } from "node:path";

/** Shared install/status/audit scope inventory. */
export function defaultSkillRoots({ home, cwd }) {
  return [
    { scope: "claude-project", agent: "claude", path: join(cwd, ".claude", "skills") },
    { scope: "claude-user", agent: "claude", path: join(home, ".claude", "skills") },
    { scope: "cursor-project", agent: "cursor", path: join(cwd, ".cursor", "skills") },
    { scope: "cursor-user", agent: "cursor", path: join(home, ".cursor", "skills") },
    { scope: "codex", agent: "codex", path: join(home, ".codex", "skills") },
    { scope: "gemini", agent: "gemini", path: join(home, ".gemini", "skills") },
    { scope: "cc-switch", agent: "store", path: join(home, ".cc-switch", "skills") },
  ];
}
