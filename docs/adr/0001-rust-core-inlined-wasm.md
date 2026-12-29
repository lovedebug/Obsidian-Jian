# 0001 Rust 核心与内嵌 WASM

- Status: Accepted
- 适用范围：现行规则。
- [架构](../ARCHITECTURE.md)

## Context

桌面、移动端需要一致的 Markdown 行为，未来 CLI 也需要复用。插件运行时不能依赖 Node 或额外下载。

## Options Considered

全 TypeScript 简化构建，但复用到 Rust CLI 的成本高。单独加载 WASM 简化打包，却引入路径、加载及发布问题。

## Decision

Rust 核心承担与宿主无关的解析、定位、模板、去重和同步计算。WASM 通过 JSON 与 TypeScript 宿主通信，构建时将二进制内嵌到 main.js。宿主负责 Obsidian、DOM 和文件 I/O。

## Consequences

发布只需 main.js、manifest.json 和 styles.css。代价是 Rust 工具链、序列化和跨语言契约测试。组件更名见 [公共协议](0002-plugin-identity.md)。

## 实现核对 · f90279a

[WASM 导出](../../bindings/jian-wasm/src/lib.rs) 包括摘录规划、仅高亮、引文定位、模板预览和高亮提取。extract_highlights_json 接受原始 Markdown，返回 JSON 封装。[sync 模块](../../crates/jian-core/src/sync/mod.rs) 只从已有高亮提取记录，未提供批注索引、多端合并或文件变更追踪。阅读视图 DOM 匹配和日期占位符预展开仍在宿主。

[打包配置](../../apps/obsidian-plugin/esbuild.config.mjs) 的 external 还列出 Electron、CodeMirror 与 Lezer。声明外部模块不代表产物实际使用它们。发布约束仍是插件运行时只依赖 obsidian。新增编辑器扩展前需核对真实构建产物。

## 修订历史

- 2026-12-24 · lovedebug 接受原决策，见[历史原文](history/e932974/0001-rust-core-inlined-wasm.md)。
- 2026-12-29 · 保留跨端运行和发布约束。 [合并前工作稿](history/pre-merge.md)
- 2026-12-29 · 区分分层约束、已导出的能力与未实现的同步。
