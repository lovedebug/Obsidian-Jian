---
status: "accepted"
date: 2026-12-30
decision-makers: lovedebug
---

# 将宿主无关纯逻辑隔离在零 I/O 的 Rust 核心中

## Context and Problem Statement

Jian 需要在 Obsidian 桌面端（Electron）、移动端（iOS / Android WebView）以及未来规划的独立命令行工具（`jian-cli`）上提供完全一致的 Markdown 解析、UTF-16/UTF-8 偏移换算、跨段高亮规划、引文定位、模板渲染、去重与批注编解码行为。
我们应如何在核心领域计算与 Obsidian 宿主环境之间划分语言与模块边界？

## Decision Drivers

* 原则 7：与 Obsidian 无关的逻辑必须可被未来的 `jian-cli` 与自动化工具直接复用
* 原则 3：桌面端与移动端必须呈现严格一致的字节与字符边界处理结果
* 核心规划与解析算法需要具备 100% 确定性，能够在脱离 Obsidian 窗口与 DOM 的环境下独立进行高速单元测试

## Considered Options

* 零 I/O 的纯 Rust 核心（`crates/jian-core`）配合 JSON FFI 边界与薄 TypeScript 宿主
* 全量使用 TypeScript 在 Obsidian 插件工程内实现所有逻辑
* 核心逻辑用 TypeScript 编写为独立 npm 包，未来 CLI 引入 Node.js 运行时复用

## Decision Outcome

Chosen option: "零 I/O 的纯 Rust 核心（`crates/jian-core`）配合 JSON FFI 边界与薄 TypeScript 宿主", because 它从编译期物理隔绝了核心算法对 DOM、Obsidian API 和外部副作用的依赖，同时赋予插件（经由 WASM）与未来原生 `jian-cli` 同一套零运行时负担的单一事实源实现。

### Consequences

* Good, because Markdown 偏移换算、引文锚定、去重和 `*.jian.md` 解析在所有端共享同一份确定性实现，纯函数单元测试无需模拟复杂宿主环境
* Good, because `bindings/jian-wasm` 通过结构化 JSON 与宿主通信，避免跨语言暴露长生命周期对象指针
* Bad, because 仓库需同时维护 Rust 与 TypeScript 双语言工具链及跨边界契约测试；随机 ID、当前时间与文件读写必须由宿主准备好后再作为纯输入传入 Rust

### Confirmation

通过 `cargo test --workspace` 验证 `crates/jian-core` 在零宿主依赖下编译与测试通过；代码审查与 `Cargo.toml` 依赖检查确保 `crates/jian-core` 不引入 `wasm-bindgen`、`web-sys`、DOM、系统时钟或文件/网络 I/O crate。

## Pros and Cons of the Options

### 零 I/O 的纯 Rust 核心（`crates/jian-core`）配合 JSON FFI 边界与薄 TypeScript 宿主

`crates/jian-core` 仅执行纯数据转换与编辑计划计算；`apps/obsidian-plugin` 负责 Obsidian API、视图交互与 `Vault` 文件读写。

* Good, because 编译期强制执行分层红线，彻底杜绝业务逻辑与 UI/文件系统耦合
* Good, because 可直接原生编译为高性能单二进制 `jian-cli`，无需用户安装 Node.js
* Bad, because 跨语言边界存在 JSON 序列化成本，且需要 WASM 绑定构建步骤（打包方式见 [ADR-0002](0002-inline-wasm-with-sync-init.md)）

### 全量使用 TypeScript 在 Obsidian 插件工程内实现所有逻辑

* Good, because 单一语言构建链路最简，无 FFI 序列化层
* Bad, because 极易在业务演进中混入 Obsidian `App`/`Vault`/DOM 隐式依赖，且未来构建原生 Rust CLI 时必须跨语言重写并双份维护复杂 Markdown 边界逻辑

### 核心逻辑用 TypeScript 编写为独立 npm 包，未来 CLI 引入 Node.js 运行时复用

* Good, because 能在一定程度上通过包边界隔离 Obsidian API
* Bad, because 命令行工具被迫携带 Node.js 运行时依赖，且 JavaScript UTF-16 字符串索引在处理复杂 Unicode 与字节偏移时不如 Rust 显式类型安全

## More Information

* 架构分层图与模块地图见 [`docs/ARCHITECTURE.md`](../ARCHITECTURE.md)
* WASM 产物的打包与运行时初始化决策见 [ADR-0002](0002-inline-wasm-with-sync-init.md)
