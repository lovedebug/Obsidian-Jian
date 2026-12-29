# 0003 原文定位与摘录快照

- Status: Accepted
- 适用范围：现行规则。下方 Proposed 扩展未生效。
- [定位规格](../specs/source-anchoring.md)

[调研](../research/annotations.md) · [实验与限制](../research/annotations-experiments.md)

## Context

跨段摘录要能回到原处，同时避免给源笔记强加块标识。

## Options Considered

强制块 ID 提供原生跳转，却增加源标记。纯协议链接可避免写源，却丢失原生高亮及反向链接。

## Decision

默认 text-quote 模式仅写原生高亮，以原句和前后文定位。默认同时保留原生文件链接与 Locate 协议链接。高级设置可选 block-id。

## Consequences

原生链接可脱离插件使用，精确跳转依赖插件。改写、重复句和文件改名可能导致失配。协议名称见 [公共协议](0002-plugin-identity.md)。

## 待评审扩展 · Proposed

### Context

引文变化后需要找到原处，用户又可能整理过摘录。现有定位在重复句删除后可能误挂。

### Options Considered

自动覆盖副本便于追随原文，却可能覆盖手改。冻结定位信息实现简单，却难追踪变化。

### Decision

Agent recommendation: 沿用现行引文路线，独立保存快照和定位依据。可靠确认后可更新定位，不能确认就暂停关联。更新摘录需用户明确操作，编辑摘录不反写原文。 依据设计原则 1、5、7。

审批结果：待定。

### Consequences

要保留旧快照和重绑入口。需明确何为可靠，不能只看唯一命中。此提案不改变旧链接格式。

## 修订历史

- 2026-12-24 · lovedebug 接受原决策，见[历史原文](history/e932974/0002-text-quote-anchor-over-block-id.md)。
- 2026-12-29 · 合并引文定位与快照提案。默认定位策略不变，快照更新策略待评审。 [合并前工作稿](history/pre-merge.md)
