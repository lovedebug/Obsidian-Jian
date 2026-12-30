# 0005 多文件写入与故障恢复

- Status: Accepted
- 适用范围：现行规则。下方 Proposed 扩展未生效。
- [捕获规格 C3](../specs/capture.md) · [批注 AC-06](../specs/annotations.md)

[调研](../research/annotations.md) · [实验与限制](../research/annotations-experiments.md)

## Context

一次摘录可能同时改写目标笔记和原文。两次宿主写入之间可能出现错误。

## Options Considered

先改源会在目标失败时留下未归档高亮。先改目标可以在源修改失败时尝试恢复目标，但仍有部分成功窗口。

## Decision

捕获时先写目标，再改源。源修改失败时，对已有目标尝试恢复旧内容，对新目标尝试移除。具体路径见 [capture-service.ts](../../apps/obsidian-plugin/src/services/capture-service.ts)。

## Consequences

补偿可能失败，恢复旧内容可能覆盖并发手改。当前机制不提供崩溃恢复或跨文件原子性。

## 待评审扩展 · Proposed

### Context

首次批注可能同时涉及原文高亮、摘录、批注正文三份文件。进程退出或外部修改会打断流程。

### Options Considered

恢复整份旧文件简单，却可能覆盖并发修改。持久化待完成状态有额外写入和恢复成本。

### Decision

Agent recommendation: 候选方案为先持久化可恢复的草稿和操作身份，再核对最新目标并建立引用，最后确认完成。重试按身份去重，遇到分歧保留双方。 依据设计原则 1、7。

审批结果：2026-12-30 · 维护者确认首版采用下方 1/2/3 文件分级顺序写入（批注正文优先落盘）+ 同步 WASM 在 `Vault.process` 回调内局部合并 + 失败保留编辑器输入并按 `eid` 幂等重试，首版不引入独立的持久化操作日志；进程强杀/闪退窗口的持久化恢复日志记入独立讨论文档 [annotation-crash-recovery-log.md](../issues/annotation-crash-recovery-log.md) 留待后续版本评估。

### Consequences

常规写入与并发错误下不丢失批注正文且不重复写入目标摘录；极端进程强杀窗口仍可能留下未补高亮或未写摘录的已落盘批注（可手动补写）。现有常规捕获补偿规则继续生效。

按已确认的可见目录（[0006](0006-annotation-storage.md)）、协议参数（[0002](0002-plugin-identity.md)）和可选摘录（[0007](0007-annotation-lifecycle.md)），写入路径按涉及文件数分三级收窄风险：
1. 已高亮选区且仅批注：单文件 `Vault.process` 更新批注文件，无跨文件一致性窗口；
2. 未高亮选区且仅批注：先写批注文件再为原文补原生 `==` 高亮，中断后正文不丢且可凭引文找回补标；
3. 批注并主动摘录：涉及两至三份库内可见文件，重试可核对目标笔记协议链接中的 `eid` 与批注文件反向表去重。内嵌 WASM 在 `initSync` 预热后可在 `Vault.process` 同步回调内基于磁盘最新正文计算局部合并，避免预计算整篇覆盖并发手改。

## 实现核对 · f90279a

[executeCapture](../../apps/obsidian-plugin/src/services/capture-service.ts) 在规划前拒绝源目标同路径。仅当 added_to_target 为真才写目标；重复时若仍有 source_edits 仍可改源。补偿只在目标已变更且后续抛错时尝试，补偿异常被吞掉。现有 vault.process 使用预计算内容，不是乐观并发检查。

独立批注已确认，正文与高亮写入成功即可完成仅批注操作。明确选择同时摘录时，仍需核实摘录写入，不能把 duplicate 视为关联成功。持久化操作日志已拆出为独立待讨论 Issue，不阻塞首版。

## 修订历史

- 2026-12-24 · lovedebug 接受原决策，见[历史原文](history/e932974/0003-cross-paragraph-atomic-capture.md)。
- 2026-12-29 · 集中记录现有补偿边界和待评审的批注恢复方案。 [合并前工作稿](history/pre-merge.md)
- 2026-12-29 · 区分常规捕获的补偿与候选批注操作的完成条件。
- 2026-12-29 · 按自动写入原生高亮的要求补充第三个写入对象，恢复机制仍待评审。
- 2026-12-29 · 区分仅批注和同时摘录的完成条件，待产品确认。
- 2026-12-29 · 仅批注操作不依赖摘录目标。
- 2026-12-30 · 按已确认的可见目录与 `sid`/`eid` 协议，将批注写入风险划分为 1/2/3 文件三级，注明同步 WASM 在 `Vault.process` 回调内的局部合并能力。
- 2026-12-30 · 维护者确认首版采用三级顺序写入 + `Vault.process` 回调内合并 + 失败保留输入重试；持久化崩溃恢复日志独立记录于 [docs/issues/annotation-crash-recovery-log.md](../issues/annotation-crash-recovery-log.md)。
