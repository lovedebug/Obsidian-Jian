# 原文定位

- Status: Implemented
- [原文锚定](../decisions/0005-anchor-sources-with-text-quotes.md) · [快照隔离](../decisions/0006-isolate-excerpt-snapshots-from-source-edits.md) · [双向关联](../decisions/0007-link-files-bidirectionally-via-protocol-uri.md) · [实验](../research/annotations-experiments.md)

## 现行路径

[协议处理](../../apps/obsidian-plugin/src/services/protocol-service.ts) 先按路径找文件（携带 `sid` 时优先结合批注索引上下文定位）。阅读视图在 [DOM 可见文本](../../apps/obsidian-plugin/src/services/excerpt-anchor.ts) 上定位，编辑视图用 [Rust 投影](../../crates/jian-core/src/anchor/mod.rs) 换算 UTF-16 范围。对归一化引文查候选，重复时用前后文区分。标题回退只表示附近位置。

|条件|检查点|
|---|---|
|取消高亮但保留文字|分别检查两种视图的可见范围与跳转，不改摘录|
|段前插入 emoji 或移动整段|检查目标文字及 UTF-16 起止位置|
|重复引文且上下文相同|不得把任意第一处当作可靠命中|
|找不到来源|提示文件缺失，不改写链接或原文|

## 严格重定位与快照保护

针对删除同篇两处“同意”中第一处后剩余同文可能被误判唯一命中的问题，[`relocate.rs`](../../crates/jian-core/src/annotation/relocate.rs) 在单候选命中时校验原 `prefix`/`suffix` 上下文冲突，冲突时拒绝自动挂载；原处高亮块微改时提示差异并由用户主动选择更新快照，绝不静默覆盖手改摘录。验收范围见 [批注 AC-03、04](annotations.md) 与 [第 2 期规格](annotations-phase2.md)。

## 两种来源链接的兼容性

- [默认值](../../apps/obsidian-plugin/src/settings/types.ts) 为 text-quote 且 includeFileLink 开启。[来源链接构造](../../crates/jian-core/src/lib.rs) 同时提供原生文件链接和带百分号编码引文的 Locate URI。编码会增加 Markdown 源码长度。关闭原生链接后，默认来源字段仅保留协议链接，不能靠它提供原生反链或自动改名跟踪。自定义模板还会影响最终输出。
- block-id 在第一段涉及的块末行复用或创建 ID，输出原生块链接，无 ID 时回退文件链接。即使停用插件也可使用原生链接，但无法表达跨块精确范围。见 [高亮规划](../../crates/jian-core/src/highlight/mod.rs)。
