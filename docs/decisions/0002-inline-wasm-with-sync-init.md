---
status: "accepted"
date: 2026-12-30
decision-makers: lovedebug
---

# 将 WebAssembly 单文件内联至 `main.js` 并同步初始化

## Context and Problem Statement

采用纯 Rust 核心（[ADR-0001](0001-isolate-pure-logic-in-rust-core.md)）后，编译生成的 `.wasm` 模块必须在 Obsidian 桌面端与移动端沙箱（`isDesktopOnly: false`）中可靠加载。Obsidian 社区插件发布规范仅分发 `main.js`、`manifest.json`、`styles.css` 三个文件，禁止移动端使用 Node.js `fs` 模块，且 `wasm-bindgen` 默认生成的异步加载胶水代码包含 `fetch()` 调用，会触发构建产物联网检测告警。
我们应如何打包并初始化 `.wasm` 二进制产物？

## Decision Drivers

* 原则 3：桌面端和移动端通用，发布产物严格限制为三个文件，零 Node.js 内置模块依赖
* 原则 2：构建产物 `main.js` 中不得残留 `fetch`、`requestUrl` 等任何网络请求调用
* 原则 4：满足 Obsidian 社区插件自动化扫描规范（提交的 `.d.ts` 不含违规 lint 禁用指令，`npm run build` 可纯前端复现）
* 宿主在 `Vault.process` 同步回调（见 [ADR-0013](0013-order-multi-file-writes-with-callback-merge.md)）和设置实时预览中需要能够同步调用已就绪的 WASM 函数

## Considered Options

* 通过 esbuild `binary` loader 将 `.wasm` 字节内联进 `main.js`，并以 `WebAssembly.compile` 配合 `initSync({ module })` 初始化
* 将 `.wasm` 作为独立第四个静态文件随 Release 发布，运行时按路径异步读取或 `fetch` 加载
* 将 `.wasm` 编码为 Base64 字符串硬编码在 JS 中，运行时走 `wasm-bindgen` 默认异步 `init()`

## Decision Outcome

Chosen option: "通过 esbuild `binary` loader 将 `.wasm` 字节内联进 `main.js`，并以 `WebAssembly.compile` 配合 `initSync({ module })` 初始化", because 它同时守住了三文件单包分发约束、彻底让打包器摇树剔除了 `wasm-bindgen` 的 `fetch()` URL 加载分支，并在插件启动预热后提供零异步等待的同步调用能力。

### Consequences

* Good, because 彻底消除移动端 WebView 外部文件相对路径解析失败的问题，`main.js` 仅存在 `require("obsidian")` 且零网络 API 调用
* Good, because 预热完成后可在 `Vault.process` 等同步回调中直接同步调用 Rust 合并算法
* Bad, because 内联二进制会增加单文件 `main.js` 体积；修改 Rust 代码后需运行 `npm run build:wasm` 并提交生成的绑定文件以保证纯 Node 环境可复现构建

### Confirmation

由 `.agents/skills/project-goals/scripts/check` 自动强制检查：（1）`npm run build` 成功生成 `main.js`；（2）扫描 `main.js` 确保不存在 `"obsidian"` 以外的 `require(...)`；（3）扫描 `main.js` 确保不存在 `fetch`、`requestUrl`、`XMLHttpRequest`、`WebSocket`、`sendBeacon` 调用；（4）Vitest 集成测试直接加载真实 WASM 验证功能。

## Pros and Cons of the Options

### 通过 esbuild `binary` loader 将 `.wasm` 字节内联进 `main.js`，并以 `WebAssembly.compile` 配合 `initSync({ module })` 初始化

在 `esbuild.config.mjs` 中配置 `loader: { '.wasm': 'binary' }`，运行时对内联 `Uint8Array` 编译为 `WebAssembly.Module` 后交由 `initSync` 实例化。

* Good, because 100% 符合三文件发布标准，桌面与移动端加载路径完全一致
* Good, because 绕开默认异步 `init(input)`，使 esbuild 完整死代码消除 `fetch()` 分支
* Bad, because 增加了 `main.js` 文件字节数（若未来体积逼近移动端冷启动瓶颈需重新评估 WASM 体积裁剪）

### 将 `.wasm` 作为独立第四个静态文件随 Release 发布，运行时按路径异步读取或 `fetch` 加载

* Good, because `main.js` 自身体积小
* Bad, because 违反项目三文件发布目标，移动端没有 Node.js `fs` 且自定义协议 `fetch` 本地插件目录在各平台 WebView 存在兼容性隐患，还会残留 `fetch()` 调用

### 将 `.wasm` 编码为 Base64 字符串硬编码在 JS 中，运行时走 `wasm-bindgen` 默认异步 `init()`

* Good, because 也能维持单文件 `main.js`
* Bad, because Base64 体积膨胀约 33%，且调用默认 `init()` 会把未使用的 `fetch()` URL 分支一并打入产物，触发零联网静态检查失败

## More Information

* 打包配置见 [`apps/obsidian-plugin/esbuild.config.mjs`](../../apps/obsidian-plugin/esbuild.config.mjs) 与封装层 [`wasm-bridge.ts`](../../apps/obsidian-plugin/src/services/wasm-bridge.ts)
* 重评条件：当 `main.js` 单文件体积在低端移动设备上引发可观测的启动延迟时，优先评估 Rust 编译裁剪与无用符号剥离
