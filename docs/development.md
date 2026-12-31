# Jian 开发流程

从用户可观察的结果出发。先读 [PRD](PRD.md)、[UX](UX.md)、[架构](ARCHITECTURE.md) 和 [决策索引](decisions/README.md)。区分已发布行为、已确认需求、候选方案和实验结果。没有聊天记录的维护者也应能从仓库找到这四类信息。

## 按改动选择文档

|改动|准备|完成依据|
|---|---|---|
|文字、样式、局部修复|确认现有行为和影响范围|检查差异，必要时补回归用例|
|改变工作流或跨模块行为|列出边界条件，按需写短规格|按行为矩阵验收|
|持久化格式、公共接口、长期 UX 约束|比较备选，先写 ADR，再写关联规格|批准的决策、兼容性和恢复用例|
|纯调研|在 research 记录证据和不确定性|交付研究结论，遵守用户指定的停止点|

## 从问题到发布

1. **确认目标**。读 [project-goals](../.agents/skills/project-goals/SKILL.md)，写清目标、非目标、支持平台和不得破坏的已有行为。
2. **查证**。按 [empirical-research](../.agents/skills/empirical-research/SKILL.md) 先读源码、官方资料和已有 ADR。只有结果会改变决定且文档无法回答的高成本问题才实验。事先固定假设、判据、命令与预算，在临时副本留复现材料。分开标记实测、推断和未知。
3. **决策**。按 [design-principles](../.agents/skills/design-principles/SKILL.md) 的放权范围与 [MADR 4.0.0](decisions/0000-use-markdown-architectural-decision-records.md) 规范行动。每篇 ADR 只锁定一个独立架构取舍，用 `npm run adr:new -- <slug>` 基于 [ADR 模板](decisions/adr-template.md) 创建，用 `npm run adr:index` 更新索引并在提交前通过 `npm run adr:check`。反转已接受的决定时另立替代 ADR 并双向标注 `superseded by ADR-NNNN`，不原地涂改。
4. **规格**。用 [Design Spec](specs/README.md) 明确谁写哪份数据、失败能恢复到哪里、如何验收。设计暴露新取舍时返回上一步。未批准的选项不能写成既定契约。
5. **实现**。按可单独验证的阶段推进。先用样例固定行为，再实现 Rust 纯逻辑、WASM 边界、宿主文件操作及双视图交互。只处理相关层。遇到未决项暂停依赖它的改动，继续独立部分。
6. **验证**。按规格核对每个验收编号和失败路径。按 AGENTS.md 运行适用检查。获准提交后在任务分支执行 bash .agents/skills/project-goals/scripts/verify，附完整结果。仅文档且禁止提交时检查链接、状态、引用及差异，说明 verify 限制，不能记为通过。
7. **收尾**。交付时列出变动、实测环境、未覆盖风险和待确认项。更新已实现的 PRD、UX、架构和规格。发布时再按工程契约同步版本和更新说明。不得把草案描述为已发布功能。

## 评审示例

读 [批注规格](specs/annotations.md) 的 AC-04，从两处相同引文的失败样例追到 [原文锚定决策](decisions/0005-anchor-sources-with-text-quotes.md)，再检查用例是否能阻止误挂。若只检查“找到了一个位置”，即使测试通过也没有证明定位正确。

## 待评审原则

提议：用户创作的内容能脱离插件读取和保留。不可推导的关联必须持久保存。索引与缓存可以从原始数据重建。

理由与测试见 [ADR-0009](decisions/0009-store-annotations-in-visible-vault-folder.md)、[ADR-0012](decisions/0012-keep-runtime-index-purely-derived-in-memory.md) 和批注 AC-05。该提议未写入生效的原则清单，后续按现有技能在单独分支评审。
