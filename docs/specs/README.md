# 设计规格

[开发流程](../development.md) · [ADR 索引](../decisions/README.md) · [模板](0000-template.md)

一份规格覆盖一项可独立验收的能力，可引用多份 ADR。ADR 保留取舍理由，规格写行为契约和验证方式。通用交互、架构与需求链接到现有文档，避免重复维护。

|规格|状态|用途|
|---|---|---|
|[高亮和摘录](capture.md)|Implemented|既有功能的回溯规格，记录代码与历史要求的差异|
|[原文定位](source-anchoring.md)|Implemented|原文清洁定位、双链降级与防误挂重定位|
|[版本更新](release-notes.md)|Implemented|更新提示与设置行为|
|[批注](annotations.md)|Implemented|全量批注架构、零注释 Callout+H6 URI 格式、双视图 UI、生命周期与 26 条验收用例（第 1–3 期已落地）|
|[批注 · 第 1 期实施规格](annotations-phase1.md)|Implemented|第 1 期已落地：`*.jian.md` 往返解析、`sid`/`eid` 协议、路径校验、纯内存索引与合并|
|[批注 · 第 2 期实施规格](annotations-phase2.md)|Implemented|第 2 期已落地：严格重定位与改写识别、选段级去重、部分重叠与剥离高亮、三级写入协调、V1 旧摘录按需绑定|

Draft → In Review → Approved → Implementing → Implemented。批准前标明待定事项，实施前解决相关阻塞项。行为变化重新评审受影响部分，改变已接受决策另写 ADR。实现后补实际测试证据和未覆盖项。回溯规格的状态仅描述功能已存在。

评审时让未参与讨论的人依据文档推演一次成功和一次失败。如果无法确定写入哪些文件、会否覆盖用户内容或怎样判断正确，继续补规格。
