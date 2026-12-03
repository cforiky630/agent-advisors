# Agent Advisors

[English](README.md) · [贡献指南](CONTRIBUTING.md) · [MIT 协议](LICENSE)

给 AI 编程助手用的三项工程顾问技能，以及一项可选的顾问创建技能。它们帮助手根据仓库证据做取舍，不需要后台进程，不会自行安装依赖，也不会授予执行权限。

## 选哪个顾问？

| 技能 | 适合做什么 | 示例 |
| :--- | :--- | :--- |
| [software-design-advisor](skills/software-design-advisor/SKILL.md) | 模块边界、重构、遗留代码测试、远程调用恢复 | “梳理订单服务，只做能改善接口的拆分，不破坏现有调用方。” |
| [api-security-advisor](skills/api-security-advisor/SKILL.md) | 授权、会话、输入边界与密码学选型 | “沿账单读取链路检查租户权限在哪里生效。” |
| [data-storage-advisor](skills/data-storage-advisor/SKILL.md) | SQL、索引、表结构、事务、锁与连接池 | “优化深分页，保留可见范围、同时间戳顺序与 NULL 排序。” |
| [advisor-creator](skills/advisor-creator/SKILL.md) | 把 ADR、团队规则和资料整理成可复用技能 | “把这些 ADR 整成一个顾问，指出互相冲突的决策。” |

可以只用一个、只用三个领域顾问，也可以四个全装。使用领域顾问不依赖创建器。任务横跨多个领域时，以主要决策选一个主顾问；其他顾问只补充会改变判断的约束。

## 安装

**单独复制。** 从 `skills/` 复制所需技能的整个文件夹到客户端认可的技能目录，保留 `SKILL.md` 和 `references/`。例如 Codex 项目的 `.agents/skills/`、Cursor 项目的 `.cursor/skills/`。试用或仅影响当前项目时，优先放项目目录。使用这些 Markdown 技能不需要 Node.js、构建或后台服务。

**Claude Code 插件。** 在 Claude Code 对话中运行：

```text
/plugin marketplace add cforiky630/agent-advisors
/plugin install agent-advisors@agent-advisors
```

**本地克隆的可选安装器。** 运行交互菜单，或先预览要复制到哪个目录：

```bash
npm ci --ignore-scripts
node scripts/link_skills.mjs
node scripts/link_skills.mjs --dir /path/to/project/.agents/skills --copy --include-meta --dry-run
```

核对目标后再去掉 `--dry-run`。命令行默认只装三个领域顾问，`--include-meta` 才包含创建器。链接随克隆更新，复制版要手动更新。替换前先核对已有文件。不支持原生技能的客户端可用 `--emit-agents -` 预览精简备选规则；建议检查后合并，不要覆盖项目现有指令，也不要和原生技能重复安装。

## 顾问怎么加载？

1. **描述**：客户端根据 frontmatter 选择技能。能否自动命中取决于客户端，重要任务可以直接点名。
2. **入口**：`SKILL.md` 指向相关资料，告诉助手先查什么证据、怎么取舍、默认方案什么时候不再适用。
3. **参考资料**：先看与当前决策相关的一两篇，不需要全读。示例不能覆盖项目既有契约或用户授予的权限。

遇到难以撤回的变更、反复尝试却没有新证据，或引入新的故障边界时，可按[断点审查协议](docs/CHECKPOINT_PROTOCOL.md)做一次简短审查。它是行为指引，不是自动 Hook，也不是审批机制。

## 仓库工具

| 命令 | 用途 |
| :--- | :--- |
| `node scripts/link_skills.mjs --help` | 安装、检查、卸载或导出备选规则 |
| `npm run audit` | 盘点本地技能、估算描述开销、提示重叠和版本漂移 |
| `node scripts/import_repo.mjs <url>` | 在临时目录检查外部 Markdown，不安装或执行 |
| `npm run validate` | 检查技能结构、链接和静态触发用例 |
| `npm test` | 跑仓库的本地测试 |

工具链需要 Node.js 20+，先执行 `npm ci --ignore-scripts`。用 Node.js 24 执行 `node --test tests/pagination-reference.test.mjs`，可在内存 SQLite 中验证文档的 SQL 示例。[评测说明](evals/outcome-protocol.md)区分了离线检查和模型表现：SQLite 验证分页正确性，不代表 PostgreSQL 性能；静态触发检查也不代表模型一定遵循顾问。

另见[审计说明](docs/AUDIT.md)、[顾问模板](skills/advisor-creator/references/advisor-template.md)与[文献来源](docs/provenance/README.md)。
