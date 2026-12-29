# 0004 摘录去重的范围与依据

- Status: Accepted
- 适用范围：现行规则。
- [捕获规格 C2](../specs/capture.md)

## Context

同一段文字可能需要保存到日记和专题笔记。重复执行命令时，带时间戳的模板可能生成不同文本。

## Options Considered

全库去重会阻止跨笔记复用。只比较最终渲染块会漏掉时间戳变化。按目标内来源分区比较可保留多处摘录。

## Decision

在目标笔记匹配的来源分区内判断重复。先识别完整渲染块，再比较归一化内容。不同目标分别判断。

## Consequences

同文可能被折叠，不能由此认定是同一处高亮。批注身份不能只靠这个判断。见 [分区选择](../../crates/jian-core/src/daily_note/mod.rs) 和 [去重实现](../../crates/jian-core/src/dedup/mod.rs)。

## 实现核对 · f90279a

[来源标题](../../apps/obsidian-plugin/src/services/capture-service.ts) 默认取 basename，可选 frontmatter.title。[分区匹配](../../crates/jian-core/src/daily_note/mod.rs) 比较标题或 wiki 链接显示名，忽略 ASCII 大小写。来源分区不等同于文件路径。归一化回退实际判断整段分区是否包含摘录文字，未要求整条相等。

[WASM 复核](../research/annotation-adr-review.md) 在不同路径同名同文、长句包含短句两种情形都返回 duplicate。该值只描述现有摘录写入计划。它既不能证明用户已有对应摘录，也不能作为批注自动绑定依据。当前审查不改变已有去重逻辑。

[探索任务：同名来源与摘录身份](../research/annotation-adr-review.md#source-identity)。

## 待评审扩展 · Proposed

### Context

同一篇原文的两处相同短句（或长句中的子短语）可能各自带有不同批注并需摘录到同一目标笔记；不同目录下的同名源笔记也可能摘录相同句子。现行“按显示标题分区 + 整分区归一化子串包含”会误判 `duplicate` 并阻断新摘录写入。

### Options Considered

沿用整分区子串包含实现最简，却会拦截同文异处、长句含短句及跨目录同名笔记的合法摘录。改为按单条摘录块核对来源完整路径与选段身份（`sid` 或不矛盾的引文定位），可在保持同一选段重复捕获幂等的同时放行不同选段。

### Decision

Agent recommendation: 在保持目标笔记 `### <来源标题>` 分组展示不变的前提下，将去重粒度从整分区子串包含收紧为单条摘录级别：优先比对协议链接中的来源完整路径与 `sid`（见 [0002](0002-plugin-identity.md)），无 `sid` 时要求来源路径一致且引文完整相等、上下文不矛盾才判重。 依据设计原则 1、7。

审批结果：待定。

### Consequences

需要解析目标分区内的单条摘录边界及已有协议链接参数；自定义模板省略来源链接时只能回退到单条归一化文本整条相等比较。

## 修订历史

- 2026-12-24 · lovedebug 接受原决策，见[历史原文](history/e932974/0003-cross-paragraph-atomic-capture.md)。
- 2026-12-29 · 从捕获流程中拆出去重边界。跨段处理归入捕获规格。 [合并前工作稿](history/pre-merge.md)
- 2026-12-29 · 明确归一化包含判断和同名分区碰撞，增加可重现案例。
- 2026-12-29 · 补充来源身份探索任务，现行算法未变。
- 2026-12-30 · 增补基于 `sid` 与来源完整路径的单条摘录去重扩展提案，防止同文异处和跨目录同名误拦截。
