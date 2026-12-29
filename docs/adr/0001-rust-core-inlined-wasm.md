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

## 修订历史

- 2026-12-24 · lovedebug 接受原决策，见[历史原文](history/e932974/0001-rust-core-inlined-wasm.md)。
- 2026-12-29 · 保留跨端运行和发布约束。 [合并前工作稿](history/pre-merge.md)
