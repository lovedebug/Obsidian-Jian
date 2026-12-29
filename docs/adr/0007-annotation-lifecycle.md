# 0007 选段、摘录与批注的身份及生命周期

- Status: Proposed
- 适用范围：待评审，尚未生效。
- [批注规格](../specs/annotations.md)

[调研](../research/annotations.md) · [实验与限制](../research/annotations-experiments.md)

## Context

同一句可能出现多次，同一选段也可能被多处保存。删除某个入口的意图不一定是删除想法。

## Options Considered

把摘录当作批注所有者容易实现级联删除，但删除一份可能影响其他引用。共享身份需要持久化关系。

## Decision

Agent recommendation: 为选段、摘录、批注分别维护身份。允许仅高亮，首次保存批注必须有关联摘录。取消高亮、移除单份摘录不自动删除其他内容。所有关联失效时先保留待核对。 依据设计原则 1、5。

审批结果：待定。

## Consequences

需处理重复 ID 和同步乱序。最后一份摘录删除后的清理规则未批准，不能凭本地引用数为零自动删除。

## 修订历史

- 2026-12-29 · 保留独立生命周期提案，操作细节交由行为矩阵定义。 [合并前工作稿](history/pre-merge.md)
