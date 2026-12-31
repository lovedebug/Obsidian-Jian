---
status: "accepted"
date: 2026-12-30
decision-makers: lovedebug
---

# 采用 MADR 4.0.0 记录单一职责的架构决策

## Context and Problem Statement

Jian 在长期演进中涉及跨语言分层、持久化格式、跨文件协议与无事务写入一致性等高逆转成本的技术取舍。没有原始对话上下文的维护者或协作 Agent 需要快速理解“某项架构边界为何这样选择、放弃了哪些备选方案、如何验证代码未违背该决定”，同时避免把频繁微调的 UI 与行级语法细节混入长期架构记录。
我们应采用何种格式、粒度与职责边界来记录项目的架构决策？

## Decision Drivers

* 隐性假设必须显式化并随代码同库版本化管理，避免重复争论已被证伪的方案
* 每份记录必须能够被独立推翻（`superseded`），不因局部变更导致整篇文档陷入“半废半活”
* 必须明确“架构取舍（Why）”与“行为/语法规格（What & How）”的边界，防止实现微调导致决策记录失真
* 需要明确的合规验证手段（Confirmation），与仓库自动化检查体系衔接

## Considered Options

* MADR 4.0.0（每篇聚焦单一决策，行为与语法细节分离至 `docs/specs/`）
* Michael Nygard 极简五段式模板
* Olaf Zimmermann Y-Statements 单句式记录
* 无固定格式，散落在 `README`、PR 描述或功能规格文档中

## Decision Outcome

Chosen option: "MADR 4.0.0（每篇聚焦单一决策，行为与语法细节分离至 `docs/specs/`）", because 它以标准化的 YAML 元数据、`Decision Drivers`、`Considered Options` 与 `Confirmation` 完整覆盖决策上下文与验证路径，并通过“问题陈述以单一问题收尾”和“ADR / Spec 分工”确保每篇记录职责纯粹且长期稳定。

### Consequences

* Good, because 任何新会话中的维护者均可从结构化记录中直接获知备选方案优劣、生效结论与验证手段
* Good, because 每篇 ADR 只回答一个独立问题、文件名不含并列连接词，未来反转某项决定时可精准标记 `superseded by ADR-NNNN`，无需原地涂改历史结论
* Bad, because 相较自由随笔或单句式记录，新增高成本决策时需按 [`adr-template.md`](adr-template.md) 填写完整的备选优劣分析

### Confirmation

代码评审与文档检查时核对：（1）新增或变更的 ADR 是否遵循 [`adr-template.md`](adr-template.md) 的 MADR 4.0.0 章节与 YAML frontmatter；（2）`Context and Problem Statement` 是否只提出单一架构问题；（3）行级序列化语法、UI 布局与算法阈值是否已归入 [`docs/specs/`](../specs/README.md) 而非写入 ADR。

## Pros and Cons of the Options

### MADR 4.0.0（每篇聚焦单一决策，行为与语法细节分离至 `docs/specs/`）

基于 [Markdown Architectural Decision Records 4.0.0](https://adr.github.io/madr/) 官方规范，存于 `docs/decisions/`。

* Good, because 显式列出 `Decision Drivers` 与各备选方案的 `Good / Neutral / Bad` 论据，杜绝“稻草人对比”
* Good, because 内置 `### Confirmation` 小节，天然对接测试套件与 `verify` 检查脚本
* Neutral, because 社区生态活跃、字段语义标准化，机器与人工均易解析
* Bad, because 若对琐碎实现细节滥用会产生文档噪音（因此仅对具备两个以上可行选项且选错/逆转代价高的决策立项）

### Michael Nygard 极简五段式模板

仅包含 `Title`、`Status`、`Context`、`Decision`、`Consequences` 五节。

* Good, because 篇幅极短，起草门槛低
* Bad, because 缺少强制性的 `Considered Options` 与 `Confirmation`，容易退化为只写最终结论而遗漏落选方案理由与验证方式

### Olaf Zimmermann Y-Statements 单句式记录

用固定句式（In the context of..., facing..., we decided for..., and against..., to achieve..., accepting...）单句浓缩决策。

* Good, because 阅读速度最快，适合高层速览
* Bad, because 难以承载多备选方案的具体证据对比与验证方式

### 无固定格式，散落在 `README`、PR 描述或功能规格文档中

* Good, because 零模板学习成本
* Bad, because 决策理由随聊天记录或 PR 淹没，且容易把索引文件（`README.md`）和行为规格（`specs/`）污染成职责不清的混合文档

## More Information

* 官方规范：<https://adr.github.io/madr/>（Version 4.0.0）
* 关联工程流程：[Jian 开发流程](../development.md) 与 [设计规格索引](../specs/README.md)
