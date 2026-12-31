---
status: "accepted"
date: 2026-12-30
decision-makers: lovedebug
---

# 解耦选段、摘录与批注的三元实体身份

## Context and Problem Statement

在阅读与知识整理场景中，用户有时只想在原文高亮并记录几条批注（不希望被迫生成日记摘录），有时又会把同一处原文选段先后摘录到今日日记与多篇专题笔记中，并期望从原文和每处摘录都能访问、编辑同一组批注；此外，同一篇源笔记内还可能出现两处字面完全相同的句子。
我们应如何建立“原文选段”、“目标摘录”与“用户批注”之间的身份与归属模型？

## Decision Drivers

* 原则 6：不打断正常阅读与编辑，用户只想记录批注时不应强制弹窗或强制写入摘录目标笔记
* 原则 1：多处摘录引用同一选段时必须共享唯一批注正文，避免副本分叉或互相覆盖
* 同一篇源笔记中字面相同的不同位置选段必须拥有可区分的身份

## Considered Options

* 为选段（`sid`）、摘录（`eid`）、批注（`note`）分别赋予独立持久身份，批注归属于选段（`sid`）
* 将批注直接作为某一份摘录的附属子属性（强制“先摘录、后批注”）
* 不设显式实体 ID，仅凭归一化引文内容哈希隐式关联选段、摘录与批注

## Decision Outcome

Chosen option: "为选段（`sid`）、摘录（`eid`）、批注（`note`）分别赋予独立持久身份，批注归属于选段（`sid`）", because 它使高亮、批注、摘录三项动作彼此正交解耦，天然支持“零摘录独立批注”与“一份选段、多份摘录共享多条批注”，并从身份层消除了同篇重复句的归属歧义。

### Consequences

* Good, because 用户可在未摘录的原文上直接撰写多条批注（未高亮选区自动补写原生 `==...==` 高亮），后续任意时刻摘录到多篇笔记时自动共享同一组批注
* Good, because 从原文或任意关联摘录入口修改批注，操作的都是同一条 `note` 记录
* Bad, because 系统需生成并持久化维护三类 ID 及其映射关系，并处理用户手动复制摘录段落造成的重复 `eid` 副本识别

### Confirmation

通过 Rust 单元测试（[`crates/jian-core/src/annotation/`](../../crates/jian-core/src/annotation/mod.rs)）与真实 WASM 集成测试（`AC-01`、`AC-02`、`AC-09`、`AC-10`、`AC-14`）验证：零摘录可独立保存多条批注，同选段关联两份摘录 `E1`/`E2` 时三端读写同一批注正文一致，同篇同文不同位置分配独立 `sid` 不串挂。

## Pros and Cons of the Options

### 为选段（`sid`）、摘录（`eid`）、批注（`note`）分别赋予独立持久身份，批注归属于选段（`sid`）

`sid` 标识源笔记中的一处逻辑选段；`note` 多对一归属于 `sid`；`eid` 标识某篇目标笔记中的单次摘录实例并指向 `sid`。

* Good, because 准确映射领域真实基数关系（`1 sid : N notes`，`1 sid : M excerpts`）
* Good, because 允许 `M = 0`（仅批注不摘录）与 `N = 0`（仅高亮/摘录不批注）自由组合
* Bad, because 需要跨文件传递和存储身份标识（载体见 [ADR-0007](0007-link-files-bidirectionally-via-protocol-uri.md)）

### 将批注直接作为某一份摘录的附属子属性（强制“先摘录、后批注”）

* Good, because 层级关系最简单（树状从属）
* Bad, because 强迫只想随手记眉批的读者每次都往日记或目标笔记写入摘录，且同一选段摘录到两篇专题笔记时无法自然共享同一份批注

### 不设显式实体 ID，仅凭归一化引文内容哈希隐式关联选段、摘录与批注

* Good, because 无需在链接或批注文件中保存任何 ID 字符串
* Bad, because 同一篇源笔记内出现两处相同句子（如两处“同意”）时会发生严重串挂，且一旦原文微改或摘录手改导致哈希变化，关联即立刻断裂

## More Information

* ID 具体字符格式与行为矩阵见 [`docs/specs/annotations.md`](../specs/annotations.md)
* 引用解除与失联时的生命周期清理规则见 [ADR-0004](0004-preserve-annotations-on-unlink.md)
