# AGENTS.md — Jian (笺) 工程契约

本仓库实现 **Jian (笺)**，一款本地优先的 Obsidian 知识摘录插件，采用 **Rust 核心 + 内联 WebAssembly + TypeScript Obsidian 宿主** 架构。

## 必读文档

在提出或实施非琐碎改动前，请先查阅：

1. [`docs/PRD.md`](docs/PRD.md) — 产品定位、V1 已发布能力与 V2/V3 路线图。
2. [`docs/UX.md`](docs/UX.md) — 交互入口、设置层级、图标与更新日志规范。
3. [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Rust / WASM / Obsidian 分层边界与代码地图。
4. [`docs/decisions/README.md`](docs/decisions/README.md) — 基于 MADR 4.0.0 的架构决策记录（ADR），说明关键决策*为何*这样制定。
5. [开发流程](docs/development.md) 和 [规格索引](docs/specs/README.md) — 跨模块能力、持久化或复杂交互先按 [.agents/skills/design-spec/SKILL.md](.agents/skills/design-spec/SKILL.md) 整理行为、失败恢复和验收条件。Proposed 和 Draft 不代表批准。

## 常用命令

```bash
npm run build        # 打包内联 WASM 到 main.js，并同步根目录清单（修改 Rust 后先运行 npm run build:wasm）
npm run typecheck    # 严格 TypeScript 类型检查（apps/obsidian-plugin）
npm run lint         # ESLint + 官方 eslint-plugin-obsidianmd 规则检查
npm run adr:check    # MADR 4.0.0 格式（markdownlint-cli2）+ frontmatter/章节/索引/断链校验
npm test             # Rust cargo test --workspace + Vitest 单元与真实 WASM 集成测试
```

## 不可妥协的红线

- **严格分层**：`crates/jian-core` 绝不能依赖 Obsidian API、DOM 或浏览器全局对象。所有 Markdown 解析、高亮、锚定、模板渲染、去重与同步逻辑必须留在 Rust 中，以便 `jian-wasm` 和未来的 `jian-cli` 复用。
- **单文件内联 WASM（`isDesktopOnly: false`）**：`main.js` 必须通过 esbuild（`loader: { '.wasm': 'binary' }`）内联 `.wasm` 二进制，零 Node.js 内置模块导入，仅依赖 `obsidian` 及 Obsidian 内置的 `@codemirror/state`、`@codemirror/view`。
- **Obsidian 社区插件合规**：
  - 绝不为命令硬编码默认快捷键。
  - 绝不使用 `innerHTML` / 未经净化的 HTML 注入，也不得包含未声明的网络遥测。
  - 保持根目录的 `manifest.json`、`versions.json` 和 `styles.css` 与 `apps/obsidian-plugin/` 同步（通过 `scripts/sync-manifests.mjs`）。
  - 必须以 0 错误通过 `npm run lint`（`eslint-plugin-obsidianmd`）。
- **ADR 维护**：遵循 [MADR 4.0.0](docs/decisions/0000-use-markdown-architectural-decision-records.md) 规范，每篇只聚焦一个独立决策。新建用 `npm run adr:new -- <slug>`，更新索引用 `npm run adr:index`，提交前跑通 `npm run adr:check`。反转已接受决定时另立新 ADR 并双向标注 `superseded by ADR-NNNN`，不原地涂改。
- **发版同步**：任何版本号升级都必须同步更新 `manifest.json`、`apps/obsidian-plugin/manifest.json`、`versions.json`、`CHANGELOG.md` 和 `apps/obsidian-plugin/src/data/release-notes.ts`（Vitest 会检查当前清单版本具备非空的中英文更新要点；其余文件需单独复核，见 [发版检查](docs/specs/release-notes.md)）。

## 做决定前

- 选方案、加依赖、改接口之前，读 `.agents/skills/design-principles/SKILL.md`。
- 接到新需求、宣布完成之前，读 `.agents/skills/project-goals/SKILL.md`。
- 收到新想法、性能优化或加组件的请求（包括我已经点名方案的），或者拿不准时，先按 `.agents/skills/empirical-research/SKILL.md` 做。
- 有取舍的决定，按 `design-principles` 写 ADR，和代码一起提交。
- 我否决你的选择并说了理由时，当次回复里必须有一行"原则提议："，写法见 `design-principles`。
- 改动提交到任务分支，不直接提交到主分支。完成后按 `project-goals` 的说明运行 `verify`，并贴出完整输出。
