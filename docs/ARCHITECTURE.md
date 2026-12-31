# Jian (笺) — 架构与代码地图

Jian 采用严格的 **Rust 核心 + 内联 WebAssembly + TypeScript Obsidian 宿主** 分层架构，使 Markdown 规划逻辑保持跨平台可移植。宿主层负责 DOM 匹配与日期占位符展开；`sync` 模块负责提取高亮记录，不负责批注同步。

## 1. 分层总览

```text
┌─────────────────────────────────────────────────────────────┐
│  Obsidian 插件宿主（TypeScript · apps/obsidian-plugin）     │
│  commands/ · ui/ · settings/ · services/ · data/            │
└──────────────────────────┬──────────────────────────────────┘
                           │ JSON over wasm-bindgen
                           ▼
┌─────────────────────────────────────────────────────────────┐
│  WASM 边界层（Rust · bindings/jian-wasm）                   │
│  通过 esbuild binary loader 内联进单文件 main.js             │
└──────────────────────────┬──────────────────────────────────┘
                           │ 纯 Rust API
                           ▼
┌─────────────────────────────────────────────────────────────┐
│  核心引擎（纯 Rust · crates/jian-core）                      │
│  零 DOM / 零 Obsidian / 零 I/O                              │
│  markdown · highlight · anchor · block_id · dedup ·         │
│  template · daily_note · sync · annotation                  │
└─────────────────────────────────────────────────────────────┘
```

## 2. 端到端摘录数据流

1. **选区解析**（`services/capture-service.ts`）：
   - *编辑 / 实时预览*：读取 CodeMirror 主选区的 UTF-16 偏移与原始 Markdown 文本。
   - *阅读视图*：从实时 DOM 提取 W3C `TextQuoteSelector`（`services/excerpt-anchor.ts`），读取库内原始 Markdown，并调用 Rust `locate_quote_json` 映射回精确 UTF-16 偏移。
2. **前置校验**：
   - 检查可选目录白名单、阻止自摘录，并在不改动磁盘的前提下检查目标笔记 / 今日日记（`services/daily-note-service.ts`）。
3. **Rust WASM 纯规划**（`jian-core::plan_capture`）：
   - 执行 UTF-16 → UTF-8 偏移转换，防护 YAML frontmatter 与围栏代码块。
   - 将跨段选区拆分为按块合法的 `==...==` 编辑，保留结构前缀（`- `、`1. `、`> `、`## `）并合并重叠高亮。
   - 构建 `TextQuoteSelector`（或可选确定性 6 位 `^block-id`），按多段缩进规则渲染自定义摘录模板，并幂等合并到 `## <section_heading>` → `### <title>` 下。
4. **先写目标、尽力补偿**（`services/capture-service.ts`）：
   - 先写目标笔记（按需建目录 / 建文件），再通过 `editor.transaction`（保留撤销栈）或 `vault.process` 应用源笔记编辑。
   - 若目标已变更但后续源编辑失败，尝试恢复旧目标或将新建目标移入回收站；catch 块会吞掉补偿异常并仅报告原始错误。该路径不承诺崩溃恢复或并发编辑保护。

## 3. 仓库代码地图

### Rust 工作区
- `crates/jian-core/src/lib.rs` — 顶层 `plan_capture` 编排器与 `obsidian://jian` 协议 URI 编解码（含可选 `sid`/`eid`）。
- `crates/jian-core/src/markdown/mod.rs` — UTF-16/UTF-8 偏移换算、frontmatter、围栏代码范围、ATX 标题、结构前缀与可见文本投影。
- `crates/jian-core/src/highlight/mod.rs` — 跨段高亮规划、重叠合并与外围高亮检测。
- `crates/jian-core/src/anchor/mod.rs` — W3C `TextQuoteSelector` 构建与基于上下文消歧的原始 Markdown 定位。
- `crates/jian-core/src/block_id/mod.rs` — 可选确定性 6 位十六进制 Block ID 解析与生成。
- `crates/jian-core/src/template/mod.rs` — 支持列表 / 引用多段续行缩进的摘录模板渲染器。
- `crates/jian-core/src/daily_note/mod.rs` — 感知二级 / 三级标题分区的 Markdown 合并器。
- `crates/jian-core/src/dedup/mod.rs` — FNV-1a 64 位内容哈希与归一化同笔记去重。
- `crates/jian-core/src/sync/mod.rs` — 面向 V2 同步的高亮提取与结构化记录。
- `crates/jian-core/src/annotation/` — 批注第 1/2 期核心引擎：`mod.rs`（模型与组合一 ID 校验）、`format.rs`（`*.jian.md` 往返解析）、`path.rs`（可见目录与防套娃规则）、`merge.rs`（双文件合并与重复 `eid` 检测）、`relocate.rs`（严格重定位与微改识别）、`scoped_dedup.rs`（`source_path + sid` 单条摘录去重）、`selection.rs`（重叠选区与剥离高亮规划）、`legacy.rs`（V1 旧摘录按需识别与补写）。
- `bindings/jian-wasm/src/lib.rs` — `wasm-bindgen` JSON FFI 导出层。

### Obsidian 插件宿主（`apps/obsidian-plugin/src/`）
- `main.ts` — 插件生命周期、WASM 预热、图标注册、协议注册与版本更新提示检查。
- `commands/capture-commands.ts` — 命令注册与编辑 / 阅读双视图右键菜单构建。
- `services/capture-service.ts` — 摘录与仅高亮流程编排（写入边界见 [ADR-0013](decisions/0013-order-multi-file-writes-with-callback-merge.md)）。
- `services/daily-note-service.ts` — 核心 `.obsidian/daily-notes.json` 读取、路径构造与模板渲染。
- `services/excerpt-anchor.ts` — 阅读视图 DOM `TextQuoteSelector` 捕获 / 解析与 CSS Custom Highlight 闪烁定位。
- `services/protocol-service.ts` — 面向阅读与编辑双视图的 `obsidian://jian` 协议处理器。
- `services/wasm-bridge.ts` — 初始化内联 `jian_wasm_bg.wasm` 的强类型异步 / 同步包装层。
- `services/annotation-id.ts` — 基于 Web Crypto 的组合一可读 ID 生成器（`YYMMDD-5位base36` 与 4 位 `source_tag`）。
- `services/annotation-index.ts` — 纯内存可重建批注索引（见 [ADR-0012](decisions/0012-keep-runtime-index-purely-derived-in-memory.md)）。
- `services/annotation-write-service.ts` — 1/2/3 文件分级顺序写入协调器与空选段 / 空文件清理（见 [ADR-0013](decisions/0013-order-multi-file-writes-with-callback-merge.md)）。
- `services/i18n.ts` — 自动检测中英双语翻译。
- `ui/icons.ts` — 单色 `jian-seal` SVG 图标注册。
- `ui/highlight-popover.ts` — 高亮触发的 2 行分栏摘录浮层（见[捕获规格](specs/capture.md)）。
- `ui/note-suggester.ts` — 模糊目标笔记选择弹窗。
- `ui/release-notes-modal.ts` — 应用内“更新说明”弹窗。
- `settings/types.ts` & `settings/settings-tab.ts` — 设置数据结构、默认值与渐进披露设置页。
- `data/release-notes.ts` — 与 `manifest.json` 同步的双语更新要点。

### 构建与打包
- `apps/obsidian-plugin/esbuild.config.mjs` — 将 `src/main.ts` 与内联 `.wasm` 打包为 `apps/obsidian-plugin/main.js` 并同步到根目录 `main.js`（`format: cjs`、`platform: browser`；external 列表包含 Electron、CodeMirror 与 Lezer，发布产物仅允许 `require("obsidian")`）。
- `scripts/sync-manifests.mjs` — 将 `apps/obsidian-plugin/` 下的 `manifest.json`、`versions.json` 和 `styles.css` 同步到仓库根目录，兼容 Obsidian 社区插件商店与 BRAT。

### WASM 重建约束

重新生成 WASM 绑定需要安装 Rust `wasm32-unknown-unknown` 目标和 `wasm-pack`。保持 [release 配置](../bindings/jian-wasm/Cargo.toml) 中的 `wasm-opt = false`，以避免 CI 额外下载 Binaryen 导致不稳定。[esbuild binary loader](../apps/obsidian-plugin/esbuild.config.mjs) 将 `.wasm` 字节内联进 JS 产物，虽然会增大单文件体积，但彻底消除了运行时 `fetch` 与移动端额外文件加载问题。历史包体积仅代表特定构建的实测值，不构成固定发布预算。
