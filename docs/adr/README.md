# Jian 架构决策

[开发流程](../development.md) · [模板](0000-template.md) · [规格](../specs/README.md)

每个主题记录一个长期取舍。先查相关主题，能共享决策边界就合并。只有能独立选择、替换且影响长期维护的取舍才单独编号。操作流程、算法参数、布局和验收归入规格。

## 决策目录

|主题|有效状态|实现与验证|
|---|---|---|
|[0001 Rust 核心与内嵌 WASM](0001-rust-core-inlined-wasm.md)|Accepted|[架构](../ARCHITECTURE.md)|
|[0002 插件身份与公共协议](0002-plugin-identity.md)|Accepted（含 `sid`/`eid`/`note` 协议扩展，已实现）|[协议注册](../../apps/obsidian-plugin/src/main.ts) · [批注规格](../specs/annotations.md)|
|[0003 原文定位与摘录快照](0003-source-anchoring.md)|Accepted（含逐条更新快照与重定位阈值，已实现）|[定位规格](../specs/source-anchoring.md) · [批注规格](../specs/annotations.md)|
|[0004 摘录去重的范围与依据](0004-excerpt-dedup.md)|Accepted（含 `source_path + sid` 单条摘录去重扩展，已实现）|[捕获规格 C2](../specs/capture.md) · [批注 AC-08](../specs/annotations.md)|
|[0005 多文件写入与故障恢复](0005-write-consistency.md)|Accepted（含三级顺序写入；崩溃日志见[独立 Issue](../issues/annotation-crash-recovery-log.md)）|[捕获规格 C3](../specs/capture.md) · [批注 AC-06](../specs/annotations.md)|
|[0006 批注持久化与可重建索引](0006-annotation-storage.md)|Accepted（已实现；2026-12-30 修订为零注释 URI 格式与组合一 ID）|[批注规格](../specs/annotations.md) · [第 1 期规格](../specs/annotations-phase1.md)|
|[0007 选段、摘录与批注的身份及生命周期](0007-annotation-lifecycle.md)|Accepted（已实现）|[批注规格](../specs/annotations.md) · [第 2 期规格](../specs/annotations-phase2.md)|

## 修订规则

- 同一决定的澄清、归并或证据补充可直接修订，追加日期、原因、修改前后差异和依据。保留历史建议。
- 新方案先在相关主题下标 Proposed。现行条款保持有效，批准后记录批准人、日期、被替代的内容和迁移影响。反转原决策时另写替代 ADR，双向注明 Superseded 关系。无替代的废弃项标 Deprecated。
- 同步检查索引、规格、技能、源码注释和旧链接。目录只列当前主题，历史快照中的编号按当时版本解释。

## 整理记录

2026-12-29 · 按维护者要求合并并连续编号。跨段高亮和浮层归入[捕获规格](../specs/capture.md)，设置与快捷键见 [UX](../UX.md)，版本提示见[更新规格](../specs/release-notes.md)。本次调整文档范围，未批准新方案。

[原始记录](history/e932974/README.md) · [合并前工作稿](history/pre-merge.md)

[内容迁移审计](history/audit.md)逐项列出取舍、现行依据及待确认的交互差异。

2026-12-29 · [对照源码与批注讨论复核](../research/annotation-adr-review.md)。部分需求已确认不代表整份提案获批或已交付。

2026-12-30 · 维护者确认批注三项收口决策：`1C`（批注文件反向表 + `obsidian://jian` 标准参数 `sid`/`eid`）、`2A`（单层扁平 `<源笔记名>--<短标识>.jian.md` + 禁套娃与协议头识别硬规则）、废止隐藏目录并默认使用按需创建的可见目录 `Annotations/`。随后在实测打磨中修订 [0006](0006-annotation-storage.md)：`*.jian.md` 升级为零 HTML 注释的 `obsidian://jian` URI 元数据 + 有序列表格式（只读兼容旧注释文件），ID 统一采用组合一（4 位 base36 `source_tag` + `<s|e|n>-YYMMDD-<5位base36>`）。
