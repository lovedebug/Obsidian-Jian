# AGENTS.md — Jian (笺) Engineering Contract

This repository implements **Jian (笺)**, a local-first Obsidian knowledge capture plugin using a **Rust Core + Inlined WebAssembly + TypeScript Obsidian Host** architecture.

## Read First

Before proposing or implementing non-trivial changes, consult:

1. [`docs/PRD.md`](docs/PRD.md) — product scope, V1 shipped features, V2/V3 roadmap.
2. [`docs/UX.md`](docs/UX.md) — interaction surfaces, settings hierarchy, icon & release-notes rules.
3. [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Rust/WASM/Obsidian layer boundaries and code map.
4. [`docs/adr/README.md`](docs/adr/README.md) — versioned Architecture Decision Records explaining *why* key decisions were made.
5. [开发流程](docs/development.md) 和 [规格索引](docs/specs/README.md) — 跨模块能力、持久化或复杂交互先按 [.agents/skills/design-spec/SKILL.md](.agents/skills/design-spec/SKILL.md) 整理行为、失败恢复和验收条件。Proposed 和 Draft 不代表批准。

## Commands

```bash
npm run build        # Compile jian-wasm, bundle inline WASM into main.js, sync root manifests
npm run typecheck    # Strict TypeScript check (apps/obsidian-plugin)
npm run lint         # ESLint + official eslint-plugin-obsidianmd rules
npm test             # Rust cargo test --workspace + Vitest unit & real-WASM integration tests
```

## Non-Negotiable Rules

- **Strict layer separation**: `crates/jian-core` must NEVER depend on Obsidian APIs, DOM, or browser globals. All Markdown parsing, highlighting, anchoring, templating, deduplication, and sync logic lives in Rust so it stays reusable for `jian-wasm` and future `jian-cli`.
- **Single-file inlined WASM (`isDesktopOnly: false`)**: `main.js` must inline the `.wasm` binary via esbuild (`loader: { '.wasm': 'binary' }`), contain zero Node.js built-in imports, and require only `obsidian`.
- **Obsidian Community Plugin compliance**:
  - Never hardcode default hotkeys on commands.
  - Never use `innerHTML` / unsanitized HTML injection or undocumented network telemetry.
  - Keep root `manifest.json`, `versions.json`, and `styles.css` synchronized with `apps/obsidian-plugin/` (via `scripts/sync-manifests.mjs`).
  - Always pass `npm run lint` (`eslint-plugin-obsidianmd`) with 0 errors.
- **ADR 维护**：先查现有主题。澄清和合并时追加修订历史，保留原决定和建议。重大扩展标 Proposed，批准后记录范围。独立新决策或反转旧决定时用 [模板](docs/adr/0000-template.md) 新建 ADR。同步更新索引、规格和现行引用。
- **Release synchronization**: Any version bump must update `manifest.json`, `apps/obsidian-plugin/manifest.json`, `versions.json`, `CHANGELOG.md`, and `apps/obsidian-plugin/src/data/release-notes.ts` together (Vitest checks the current manifest version has non-empty English and Chinese highlights. Review the other files separately, see [release checks](docs/specs/release-notes.md)).

## 做决定前

- 选方案、加依赖、改接口之前，读 `.agents/skills/design-principles/SKILL.md`。
- 接到新需求、宣布完成之前，读 `.agents/skills/project-goals/SKILL.md`。
- 收到新想法、性能优化或加组件的请求（包括我已经点名方案的），或者拿不准时，先按 `.agents/skills/empirical-research/SKILL.md` 做。
- 有取舍的决定，按 `design-principles` 写 ADR，和代码一起提交。
- 我否决你的选择并说了理由时，当次回复里必须有一行"原则提议："，写法见 `design-principles`。
- 改动提交到任务分支，不直接提交到主分支。完成后按 `project-goals` 的说明运行 `verify`，并贴出完整输出。
