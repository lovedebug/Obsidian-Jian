# 0006 批注持久化与可重建索引

- Status: Proposed
- 适用范围：待评审，尚未生效。
- [批注规格 AC-05](../specs/annotations.md)

[调研](../research/annotations.md) · [实验与限制](../research/annotations-experiments.md)

## Context

换设备、清缓存或卸载时，正文和不可推导的关联都需要保留。

## Options Considered

仅保存设备数据库便于查询，却使恢复依赖数据库。每次全库扫描无需缓存，但有重复读取成本。

## Decision

Agent recommendation: 将正文、稳定 ID 和不可推导的关联持久化在库内。索引只缓存可从库中重建的关系，不依赖跨设备传输索引。 依据设计原则 1、2、3。

审批结果：待定。

## Consequences

重建需要扫描和处理重复 ID。删缓存后比较正文、关联和待确认项。缓存引擎留给规格与测量决定。

## 存储布局 · Proposed

### Context

同一选段可被摘录到多篇笔记，用户希望从每处访问同一份想法。方案 B 已获用户认可，格式仍待评审。

### Options Considered

直接存摘录可少建文件，却使多份摘录的正文归属不清。每条一文件缩小写入范围但增加文件数。全局合集集中冲突。

### Decision

Agent recommendation: 采用每篇有批注的来源一份 Markdown。批注正文唯一，原文和摘录引用同一记录。不给原文添加批注标记。 依据设计原则 1、3、5。

审批结果：待定。

### Consequences

增加文件管理和跨文件恢复责任。同一来源并改仍会冲突。现有实验未直接测量按来源分组的性能。

## 修订历史

- 2026-12-29 · 合并正文归属与派生索引的存储决策，保留两条原始建议。 [合并前工作稿](history/pre-merge.md)
