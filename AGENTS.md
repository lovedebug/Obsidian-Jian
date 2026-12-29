# AGENTS.md — Jian (笺) Engineering Contract

This repository implements **Jian (笺)**, a local-first Obsidian knowledge capture plugin using a **Rust Core + Inlined WebAssembly + TypeScript Obsidian Host** architecture.

## Read First

Before proposing or implementing non-trivial changes, consult:

1. [`docs/PRD.md`](docs/PRD.md) — product scope, V1 shipped features, V2/V3 roadmap.
2. [`docs/UX.md`](docs/UX.md) — interaction surfaces, settings hierarchy, icon & release-notes rules.
3. [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Rust/WASM/Obsidian layer boundaries and code map.
4. [`docs/adr/README.md`](docs/adr/README.md) — immutable Architecture Decision Records explaining *why* key decisions were made.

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
- **ADR-driven changes**: For any significant architectural, data-format, or UX decision, draft a new `docs/adr/NNNN-short-title.md` (`Status: Proposed`) using `docs/adr/0000-template.md` before coding, mark it `Accepted` upon approval, and update the corresponding living doc under `docs/`.
- **Release synchronization**: Any version bump must update `manifest.json`, `apps/obsidian-plugin/manifest.json`, `versions.json`, `CHANGELOG.md`, and `apps/obsidian-plugin/src/data/release-notes.ts` together (verified by Vitest).

## 做决定前

- 选方案、加依赖、改接口之前，读 `.agents/skills/design-principles/SKILL.md`。
- 接到新需求、宣布完成之前，读 `.agents/skills/project-goals/SKILL.md`。
- 收到新想法、性能优化或加组件的请求（包括我已经点名方案的），或者拿不准时，先按 `.agents/skills/empirical-research/SKILL.md` 做。
- 有取舍的决定，按 `design-principles` 写 ADR，和代码一起提交。
- 我否决你的选择并说了理由时，当次回复里必须有一行"原则提议："，写法见 `design-principles`。
- 改动提交到任务分支，不直接提交到主分支。完成后按 `project-goals` 的说明运行 `verify`，并贴出完整输出。
