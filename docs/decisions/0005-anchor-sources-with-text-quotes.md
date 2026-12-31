---
status: "accepted"
date: 2026-12-30
decision-makers: lovedebug
---

# 默认以清洁高亮与引文上下文锚定原文

## Context and Problem Statement

跨段落、跨列表项的摘录与批注需要能够从阅读视图和编辑视图精确跳回源笔记对应范围，但许多用户强烈排斥插件在源笔记正文的段落末尾强行插入 `^block-id` 块标识符或隐藏锚点标签。此外，当同一篇原文存在两处相同短句且第一处被删掉时，仅看“唯一精确文本命中”会导致定位静默错挂到第二处。
我们应采用何种默认的源笔记定位锚定机制？

## Decision Drivers

* 原则 5：源笔记保持干净——除了标准 `==...==` 高亮外，默认不往源笔记正文里添加其他标记
* 原则 1：遇到重复句被删改等歧义场景时绝不盲目误挂；停用插件后目标摘录仍应保有基础的文件级可用回链
* 需要同时支持跨多个段落/列表项/引用块的精确选区范围表达（Obsidian 原生 `^block-id` 仅能指向单个块）

## Considered Options

* 默认采用 `text-quote` 模式（仅写 `==...==` 高亮，靠 `exact + prefix/suffix` 严格上下文消歧，同时输出原生文件双链与协议跳转链接；高级设置可选 `block-id`）
* 默认强制在源笔记段末写入确定性 `^block-id` 并仅输出原生块引用链接
* 仅输出 `obsidian://jian` 协议链接，完全不生成原生 `[[源笔记]]` Wiki 双链，也不写源高亮

## Decision Outcome

Chosen option: "默认采用 `text-quote` 模式（仅写 `==...==` 高亮，靠 `exact + prefix/suffix` 严格上下文消歧，同时输出原生文件双链与协议跳转链接；高级设置可选 `block-id`）", because 它让源笔记保持 100% 纯净的原生 Markdown 高亮，支持跨段精确选区定位与防误挂上下文校验，同时通过并存的原生 `[[Wiki]]` 链接兜底了 Obsidian 反链图谱与停用插件后的文件跳转。

### Consequences

* Good, because 源笔记无 `^block-id` 视觉噪音，且不抢占用户自己在源笔记中手动定义的块引用槽位
* Good, because 单候选命中但前后文与原记录完全矛盾时拒绝自动挂载，杜绝同文删句后的静默串位
* Bad, because 跨段精确滚动与高亮闪烁依赖插件启用，且百分号编码的引文选择器会增加摘录中协议链接的源码字符长度

### Confirmation

通过 [`crates/jian-core/src/anchor/mod.rs`](../../crates/jian-core/src/anchor/mod.rs)、[`crates/jian-core/src/annotation/relocate.rs`](../../crates/jian-core/src/annotation/relocate.rs) 单元测试与规格用例 `C4`、`AC-04`、`P2-AC-01` 验证：默认模式不在源笔记生成 `^block-id`；两处相同句子删除第一处后重定位返回 `Unmatched` 而非误挂第二处。

## Pros and Cons of the Options

### 默认采用 `text-quote` 模式（仅写 `==...==` 高亮，靠 `exact + prefix/suffix` 严格上下文消歧，同时输出原生文件双链与协议跳转链接；高级设置可选 `block-id`）

* Good, because 同时兼顾源笔记源码洁净、跨块精确范围定位、Obsidian 原生反向链接图谱与高级用户的可选 `block-id` 偏好
* Bad, because 原文发生大幅改写且超出上下文/高亮块相似度阈值时需要用户手动确认或重绑

### 默认强制在源笔记段末写入确定性 `^block-id` 并仅输出原生块引用链接

* Good, because 停用插件后仍可依赖 Obsidian 原生块链接跳至首段
* Bad, because 直接违反原则 5（污染源笔记正文），且原生块 ID 只能指向首段、无法表达跨多段选区的完整起止范围

### 仅输出 `obsidian://jian` 协议链接，完全不生成原生 `[[源笔记]]` Wiki 双链，也不写源高亮

* Good, because 对源笔记零写入
* Bad, because 丢失源笔记阅读重点标记，丢失 Obsidian 原生反向链接面板与关系图谱关联，且一旦停用插件所有回链彻底失效

## More Information

* 重定位四态结果与相似度判据见 [`docs/specs/source-anchoring.md`](../specs/source-anchoring.md) 与 [`docs/specs/annotations-phase2.md`](../specs/annotations-phase2.md)
* 摘录副本与原文后续演进的所有权边界见 [ADR-0006](0006-isolate-excerpt-snapshots-from-source-edits.md)
