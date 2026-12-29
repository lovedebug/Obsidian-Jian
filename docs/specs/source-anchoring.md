# 原文定位

- Status: Implemented（现行路径） · 快照更新与误挂防护仍为 Draft
- [定位决策](../adr/0003-source-anchoring.md) · [实验](../research/annotations-experiments.md)

## 现行路径

[协议处理](../../apps/obsidian-plugin/src/services/protocol-service.ts) 先按路径找文件。阅读视图在 [DOM 可见文本](../../apps/obsidian-plugin/src/services/excerpt-anchor.ts) 上定位，编辑视图用 [Rust 投影](../../crates/jian-core/src/anchor/mod.rs) 换算 UTF-16 范围。对归一化引文查候选，重复时用前后文区分。标题回退只表示附近位置。

|条件|检查点|
|---|---|
|取消高亮但保留文字|分别检查两种视图的可见范围与跳转，不改摘录|
|段前插入 emoji 或移动整段|检查目标文字及 UTF-16 起止位置|
|重复引文且上下文相同|不得把任意第一处当作可靠命中|
|找不到来源|提示文件缺失，不改写链接或原文|

## 草案

实验发现删除第一处“同意”后，另一处会作为唯一命中。自动关联前需验证上下文冲突，未确认时保留原句和快照并提供重绑。更新定位不授权覆盖摘录。新行为与实测范围见[批注 AC-03、04](annotations.md)。

## 两种来源链接的兼容性

- [默认值](../../apps/obsidian-plugin/src/settings/types.ts) 为 text-quote 且 includeFileLink 开启。[来源链接构造](../../crates/jian-core/src/lib.rs) 同时提供原生文件链接和带百分号编码引文的 Locate URI。编码会增加 Markdown 源码长度。关闭原生链接后，默认来源字段仅保留协议链接，不能靠它提供原生反链或自动改名跟踪。自定义模板还会影响最终输出。
- block-id 在第一段涉及的块末行复用或创建 ID，输出原生块链接，无 ID 时回退文件链接。即使停用插件也可使用原生链接，但无法表达跨块精确范围。见 [高亮规划](../../crates/jian-core/src/highlight/mod.rs)。
