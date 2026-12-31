# Changelog

All notable changes to **Jian (笺)** will be documented in this file.

## [2.0.0] - 2026-12-31

> **Jian (笺) 2.0 — 全新本地优先批注系统、原生 CodeMirror 6 微标引擎与批量重定位性能飞跃**
>
> **Jian (笺) 2.0 — Local-First Annotations, Native CodeMirror 6 Badges & Single-Pass Batch Relocation**

---

### 🇨🇳 中文更新说明

#### ✨ 全新功能
- 📝 **本地优先批注系统（`*.jian.md`）**：为任意单段或跨段高亮添加多条独立 Markdown 批注（完整支持多段落、有序/无序列表与围栏代码块）。批注集中存储在 `Annotations/<笔记名>.jian.md`，采用**「一高亮一原生 Callout 卡片」**零注释排版，原文与批注支持双向一键回跳。
- 💬 **桌面端可拖动批注浮层 + 移动端原生编辑**：点击高亮或摘录旁的批注微标，桌面端原地展开可拖动线程卡片，随时浏览、新增、编辑或删除全部历史批注；手机端新建批注直连 Obsidian 原生编辑器，自动定位到当前批注行。
- 🖱️ **更顺手的多入口操作**：编辑与阅读视图右键菜单均新增「添加批注」入口；支持一键「取消高亮」或「取消高亮并删除批注」。
- 🔗 **跨笔记摘录与批注联动**：写入日记或指定目标笔记的摘录旁也会自动展示批注微标，点击即可跨文件直达完整批注线程。
- 🎨 **全新摘录模板预设与设置页实时预览**：内置 3 套即用预设（极简行尾、引用块、Callout 卡片，支持 `{{section_link}}` 章节回链）与可折叠自定义模板，设置页配备 **`[预览 | 源码]`** 真实渲染切换；新增 3 种批注微标外观（居中柔和胶囊 / 极简圆章 / 融入文字）。

#### ⚡ 性能优化
- 🚀 **Rust/WASM 单次扫描批量选段重定位（Batch Relocation）**：重构底层定位算法，以单次全文扫描替代逐高亮重复遍历，大幅降低长文档重定位与索引重建开销。
- 🧩 **原生 CodeMirror 6 行内 Widget 渲染**：编辑/实时预览模式改用 CM6 `ViewPlugin` + `Decoration.widget` 直接在文本流内渲染批注微标，彻底消除滚动重排卡顿、全屏/缩放漂移与遮挡正文问题。
- 🧠 **纯内存增量索引与行内格式精准匹配**：基于 `Vault` 文件事件增量维护 `AnnotationIndex`，免去重复全量磁盘读取；修复 `==**加粗**==` 等行内 Markdown 高亮漏显批注微标的问题。

#### ⚠️ 升级与格式说明
- 正式版 `*.jian.md` 已定型为无 HTML 注释的原生 Callout 卡片格式；早期内测阶段生成的草稿 `*.jian.md` 文件建议清理后重新批注生成。
- V1 已有的日记/笔记摘录链接保持 100% 兼容。

---

### 🇬🇧 English Release Notes

#### ✨ New Features
- 📝 **Local-First Annotations (`*.jian.md`)**: Attach multiple Markdown notes (multi-paragraph prose, nested lists, and fenced code blocks) to any single- or cross-paragraph highlight. Stored cleanly in `Annotations/<Note Name>.jian.md` as comment-free, **one-highlight-per-Callout cards** (`> [!quote]`) with two-way `obsidian://jian` jump-back links.
- 💬 **Draggable Desktop Thread Popover & Native Mobile Editing**: Click any annotation badge beside a highlight or excerpt to view, add, edit, or delete notes inline in a draggable floating thread card on desktop; on mobile, adding a note jumps straight into Obsidian's native Markdown editor at the exact note line.
- 🖱️ **Streamlined Menus & Highlight Lifecycle**: Added "Add annotation" to both Editing and Reading View context menus, plus one-click "Remove highlight" and "Remove highlight & delete annotations" actions.
- 🔗 **Cross-Note Excerpt Badge Linking**: Excerpts in your Daily Note or any target note automatically display live annotation count badges that open the full thread in place.
- 🎨 **Redesigned Excerpt Presets, Badge Styles & Live Settings Preview**: 3 built-in excerpt presets (Minimal inline, Blockquote, Callout card with `{{section_link}}`) plus customizable templates with a **`[Preview | Source]`** live-rendered preview in Settings, and 3 selectable badge styles (Soft pill, Minimal dot, Inline text).

#### ⚡ Performance Improvements
- 🚀 **Single-Pass Rust/WASM Batch Relocation**: Replaced repeated per-highlight full-document scans with a single-pass batch relocation engine in `jian-core`, significantly cutting relocation and indexing overhead on long notes.
- 🧩 **Native CodeMirror 6 Inline Widget Badges**: Migrated Live Preview badges from absolute DOM overlays to CM6 `ViewPlugin` + `Decoration.widget`, eliminating scroll/resize relayout jitter, fullscreen drift, and text overlap.
- 🧠 **Incremental In-Memory Index & Inline Markdown Matching**: Incrementally updates `AnnotationIndex` on `Vault` file events without redundant disk reads, and normalizes inline Markdown (`==**bold**==`, italic, code, links) so badges match reliably.

#### ⚠️ Upgrade & Migration Notes
- Finalized `*.jian.md` on the comment-free Callout-card format. Early pre-release draft `*.jian.md` files should be recreated; all V1 Daily Note and target note excerpt links remain 100% compatible.

## [0.1.5] - 2026-12-24

### Changed
- Updated plugin description in `manifest.json` to include `(笺)` for Chinese discoverability in Obsidian Community Plugins.
- Added an introduction to the meaning of **Jian (笺)** in `README.md` and `README.zh-CN.md`.

## [0.1.4] - 2026-12-24

### Changed
- Switched WebAssembly initialization to `WebAssembly.compile(wasmBytes)` + `initSync({ module })`, allowing esbuild to tree-shake `wasm-bindgen`'s unused `fetch()` URL loader so `main.js` contains zero network request calls.
- Documented the open-source Rust/WebAssembly module (`jian_wasm_bg.wasm`) and offline-only behavior in `README.md` and `README.zh-CN.md`.

## [0.1.3] - 2026-12-24

### Fixed
- Stripped `wasm-bindgen`'s auto-generated `/* eslint-disable */` and `/* tslint:disable */` header comments from committed `.d.ts` files (`src/wasm-pkg/*.d.ts`) to satisfy Obsidian Community Directory's strict ESLint directive policy.

## [0.1.2] - 2026-12-24

### Changed
- Committed generated WebAssembly bindings (`src/wasm-pkg/`) and decoupled `npm run build` (pure Node/esbuild) from `npm run build:wasm` so Obsidian's automated scanner resolves full TypeScript types and reproduces `main.js` byte-for-byte.
- Replaced deprecated `.instanceOf(HTMLElement)` calls with cross-window-safe `nodeType === Node.ELEMENT_NODE` checks to eliminate all Obsidian 1.16+ deprecation recommendations.

## [0.1.1] - 2026-12-24

### Changed
- Adopted Obsidian 1.13+ declarative settings API (`getSettingDefinitions()`) with native file/folder pickers so all Jian settings are indexed in Obsidian's global Settings Search.
- Updated `minAppVersion` to `1.13.0` to align with modern Obsidian APIs (`getLanguage()`, `fileManager.trashFile()`, and declarative settings).
- Hardened cross-window DOM type checks (`.instanceOf(HTMLElement)`) and strict TypeScript typing for Obsidian Community Directory compliance.
- Added GitHub build provenance artifact attestations (`actions/attest-build-provenance`) to automated releases.

## [0.1.0] - 2026-12-24

### Added
- One-action cross-paragraph highlight & capture powered by an inlined Rust/WebAssembly core (`jian-core` + `jian-wasm`).
- Full support for both **Editing / Live Preview** and **Reading View** via Command Palette, right-click context menu, and a distraction-free 2-row highlight popover (triggered only on right-clicking a highlight or immediately after highlighting).
- Clean source notes by default: writes `==highlight==` only (no `^block-id` clutter) while preserving native `[[file|title]]` backlinks and exact `obsidian://jian` W3C `TextQuoteSelector` jump-back.
- Optional native `^block-id` anchor mode for zero-plugin-dependency block links.
- Smart Daily Note integration plus configurable **Default target note** with an inline quick-switch picker.
- Customizable excerpt template with automatic multi-paragraph indentation and live preview in Settings.
- Custom Jian (笺) seal icon and automatic bilingual "What's new" modal on plugin updates.
