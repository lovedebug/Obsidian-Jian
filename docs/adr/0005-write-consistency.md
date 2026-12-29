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

首次批注可能涉及保存正文和建立摘录两次写入。进程退出或外部修改会打断流程。

### Options Considered

恢复整份旧文件简单，却可能覆盖并发修改。持久化待完成状态有额外写入和恢复成本。

### Decision

Agent recommendation: 候选方案为先持久化可恢复的草稿和操作身份，再核对最新目标并建立引用，最后确认完成。重试按身份去重，遇到分歧保留双方。 依据设计原则 1、7。

审批结果：待定。

### Consequences

待验证草稿存放、清理和跨设备重试。在故障注入验证前不承诺原子性。仅讨论新流程，现有捕获补偿规则继续生效。

## 修订历史

- 2026-12-24 · lovedebug 接受原决策，见[历史原文](history/e932974/0003-cross-paragraph-atomic-capture.md)。
- 2026-12-29 · 集中记录现有补偿边界和待评审的批注恢复方案。 [合并前工作稿](history/pre-merge.md)
