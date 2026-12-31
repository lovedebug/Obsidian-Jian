---
status: "accepted"
date: 2026-12-30
decision-makers: lovedebug
---

# 在目标来源分区内按单条选段身份去重

## Context and Problem Statement

用户对同一处高亮重复触发摘录命令时，目标笔记不应重复追加相同条目（即使摘录模板包含每次渲染都会变化的时间戳）。然而，用户又经常需要把同一段原文既收进“今日日记”又收进“专题笔记”，还可能从同一篇原文摘录两处字面相同的不同选段、先摘长句再摘其中短语，或从不同目录下的同名源笔记摘录相同短句。
我们应在什么作用域内、依据什么判据来认定一次摘录属于“重复摘录”？

## Decision Drivers

* 原则 1：严禁将同篇异处同文、长句中的子短语或跨目录同名源笔记的合法新摘录误判为重复而静默丢弃
* 同一选段向同一目标笔记重复执行捕获必须严格幂等，不受模板时间戳等动态字段干扰
* 必须允许用户将同一选段主动归档到多篇不同的目标笔记中

## Considered Options

* 限定在当前目标笔记匹配的来源分区内，按单条摘录块优先比对 `source_path + sid`（无 `sid` 时回退完整来源路径 + 整条归一化引文相等 + 上下文不矛盾）
* 在目标笔记来源标题分区内做整段归一化文本的子串包含匹配
* 全库全局去重（只要任意目标笔记中已存在该选段即拒绝写入）

## Decision Outcome

Chosen option: "限定在当前目标笔记匹配的来源分区内，按单条摘录块优先比对 `source_path + sid`（无 `sid` 时回退完整来源路径 + 整条归一化引文相等 + 上下文不矛盾）", because 它在保留跨笔记多处归档自由与单目标幂等性的同时，从根源上消除了子串包含和同名文件碰撞造成的静默漏写。

### Consequences

* Good, because 同篇不同 `sid` 的两处相同句子、长句后的核心短句、以及 `A/笔记.md` 与 `B/笔记.md` 的同名摘录均能准确放行写入
* Good, because 同一 `source_path + sid` 重复触发摘录（包括写入失败后的重试）保持 100% 幂等
* Bad, because `jian-core` 需解析目标来源分区内的单条摘录边界及内嵌 `obsidian://jian` 参数；若自定义模板完全省去协议链接，只能回退至单条归一化文本整句相等比较

### Confirmation

通过 [`crates/jian-core/src/annotation/scoped_dedup.rs`](../../crates/jian-core/src/annotation/scoped_dedup.rs) 单元测试与规格验收用例 `C2`、`AC-08`、`P2-AC-02` 验证：跨目标可重复保存，同目标同 `sid` 幂等跳过，同文不同 `sid`、跨目录同名文件及长句含短句均不被误拦截。

## Pros and Cons of the Options

### 限定在当前目标笔记匹配的来源分区内，按单条摘录块优先比对 `source_path + sid`（无 `sid` 时回退完整来源路径 + 整条归一化引文相等 + 上下文不矛盾）

* Good, because 作用域与实体身份粒度完全对齐（[ADR-0003](0003-decouple-selection-excerpt-annotation-ids.md)、[ADR-0007](0007-link-files-bidirectionally-via-protocol-uri.md)）
* Good, because 无 `sid` 的历史摘录仍能通过完整路径 + 整句相等保持向后兼容幂等
* Bad, because 解析单条摘录块比整分区字符串 `contains` 代码量略多

### 在目标笔记来源标题分区内做整段归一化文本的子串包含匹配

* Good, because 实现极简，无需拆解单条摘录或解析 URI
* Bad, because 先摘录一段话后就再也无法单独摘录其中的关键短句，且同篇两处同文与不同目录同名笔记会被 `### <同名标题>` 分区静默吞掉

### 全库全局去重（只要任意目标笔记中已存在该选段即拒绝写入）

* Good, because 库内每段引文只出现一次
* Bad, because 直接阻断“日常先摘进日记、周末再汇总进专题笔记”的核心知识管理工作流

## More Information

* 分区合并与选段级去重规格见 [`docs/specs/capture.md`](../specs/capture.md) 与 [`docs/specs/annotations-phase2.md`](../specs/annotations-phase2.md)
