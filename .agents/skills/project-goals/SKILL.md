---
name: project-goals
description: 本项目和各子系统的成功标准及检查命令。接到新需求、判断值不值得做、宣布完成之前必读。
compatibility: 需要 git、bash、Node.js 和 Rust（含 wasm32-unknown-unknown）；重新生成 WASM 时还需要 wasm-pack
---

# 项目目标

## 必须保持

每个任务都检查，任何一项不过就算失败。

- Rust 和 TypeScript 的测试全部通过，没有跳过；数量不少于 `scripts/check` 里写的下限。
- 类型检查和 lint 没有错误。
- Rust 能编译成 WASM。插件能构建，并且 `main.js` 只依赖 `obsidian`，没有联网调用。
- 根目录的 `manifest.json`、`versions.json`、`styles.css` 与插件目录一致。
- 改了 `crates/` 或 `bindings/`，要运行 `npm run build:wasm` 并提交生成的文件，因为发布时不会重新编译 Rust。（人看）

## 正在改进

只在任务针对它时检查。括号里是目标名。

- 暂无。

没有检查命令的目标，在后面注明"人看"。

## 怎么检查

1. 把改动提交到任务分支。
2. 运行 [scripts/verify](scripts/verify)。在项目根目录的完整命令是
   `bash .agents/skills/project-goals/scripts/verify [目标名...]`。
   任务针对某个"正在改进"的目标时，必须带上它的目标名。
3. 在汇报里贴出结果。

| 结果 | 你要做什么 |
|---|---|
| 通过 | 可以汇报完成 |
| 失败 | 先看日志。是代码问题就修代码，不能靠放宽标准、跳过或删除测试来通过；是环境问题就如实说明没有验证 |
| 需要人确认 | 停下，列出改了哪些受保护的文件、为什么要改 |
| 无法运行 | 按提示解决；解决不了就如实说明没有验证，不能当作通过 |

标准本身有错时，不要顺手改，单独向我提议。
目标达标后，提议把它移到"必须保持"。

## 相关文件

- [scripts/check](scripts/check)：实际运行的测试和测量。新增目标时，同时在这里加上检查。
- [protected.txt](protected.txt)：受保护的路径。凡是能影响检查结果的文件都要列入。
