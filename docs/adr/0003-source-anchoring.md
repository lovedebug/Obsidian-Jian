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

已确认：原文改写时提示差异，保留摘录快照，用户主动选择后才更新，首版仅提供逐条一键更新（不引入全局批量 diff 审核界面）。不得静默覆盖手改摘录。协议链接增加 `sid`、`eid` 参数以区分同文选段（见 [0002](0002-plugin-identity.md)），摘录可见格式不增加块 ID 或注释。具体重定位相似度阈值在实现阶段结合测试样本定稿。

### Consequences

要保留旧快照和重绑入口。需明确何为可靠，不能只看唯一命中：精确 `exact` 未命中时，候选结合原文 `==...==` 高亮块与 `prefix/suffix` 上下文区分“原处微改（提示差异）”与“原句删除（暂停关联）”。被动打开阅读时的内存重定位不自动改写磁盘批注文件，仅在用户主动编辑批注、确认更新快照或手动重绑时落盘，避免触发多端同步冲突。

## 实现核对 · f90279a

[默认设置](../../apps/obsidian-plugin/src/settings/types.ts) 与 [规划器](../../crates/jian-core/src/lib.rs) 在默认模板下生成混合链接。自定义模板可以省略 source_link，不能假定每份旧摘录都有定位信息。block-id 在首个涉及的块末复用或创建 ID。两种常规捕获都可能修改源文件。

[Rust](../../crates/jian-core/src/anchor/mod.rs) 与 [阅读视图](../../apps/obsidian-plugin/src/services/excerpt-anchor.ts) 对唯一精确命中直接选择，多候选才按上下文消歧。标题跳转只表示附近位置。[重复句实验](../research/annotations-experiments.md) 已证实删除原句后可能误挂。跳转候选不能单独证明持久批注身份。尚无自动重绑或自动改写摘录功能。

## 修订历史

- 2026-12-24 · lovedebug 接受原决策，见[历史原文](history/e932974/0002-text-quote-anchor-over-block-id.md)。
- 2026-12-29 · 合并引文定位与快照提案。默认定位策略不变，快照更新策略待评审。 [合并前工作稿](history/pre-merge.md)
- 2026-12-29 · 注明默认模板的条件、唯一命中风险与现行捕获的写源行为。
- 2026-12-29 · 确认改写提示与按需更新，算法仍待评审。
- 2026-12-30 · 对齐 `obsidian://jian` 的 `sid`/`eid` 参数扩展，明确结合原生高亮块与上下文识别改写，以及被动浏览不自动写回批注文件。
- 2026-12-30 · 维护者确认首版采用逐条一键更新快照（桌面与移动端均在批注卡片顶部提示差异），不做全局批量 diff 更新界面。
