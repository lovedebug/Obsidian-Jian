# 2026-12-29 合并前的工作稿

以下按原样保留未提交的记录和建议，编号仅用于这份快照。

## 0001-rust-core-inlined-wasm.md

~~~~text
# 0001 Rust 负责纯逻辑，WASM 随插件单文件发布

- Status: Accepted
- Date: 2026-12-24
- 原决策人：lovedebug · [历史原文](history/e932974/0001-rust-core-inlined-wasm.md)

## Context

桌面、移动端需要一致的 Markdown 行为，未来 CLI 也需要复用。插件运行时不能依赖 Node 或额外下载。

## Options Considered

全 TypeScript 简化构建，但复用到 Rust CLI 的成本高。单独加载 WASM 简化打包，却引入路径、加载及发布问题。

## Decision

Rust 核心承担与宿主无关的解析、定位、模板、去重和同步计算。WASM 通过 JSON 与 TypeScript 宿主通信，构建时将二进制内嵌到 main.js。宿主负责 Obsidian、DOM 和文件 I/O。

## Consequences

发布只需 main.js、manifest.json 和 styles.css。代价是 Rust 工具链、序列化和跨语言契约测试。旧 crate 名称见 0006。

[相关规格](../specs/capture.md) · [决策索引](README.md)
~~~~

## 0002-text-quote-anchor-over-block-id.md

~~~~text
# 0002 默认用引文定位并保留原生来源链接

- Status: Accepted
- Date: 2026-12-24
- 原决策人：lovedebug · [历史原文](history/e932974/0002-text-quote-anchor-over-block-id.md)

## Context

跨段摘录要能回到原处，同时避免给源笔记强加块标识。

## Options Considered

强制块 ID 提供原生跳转，却增加源标记。纯协议链接可避免写源，却丢失原生高亮及反向链接。

## Decision

默认 text-quote 模式仅写原生高亮，以原句和前后文定位。默认同时保留原生文件链接与 Locate 协议链接。高级设置可选 block-id。

## Consequences

原生链接可脱离插件使用，精确跳转依赖插件。改写、重复句和文件改名可能导致失配。协议名称按 0006 解释。

[相关规格](../specs/capture.md) · [决策索引](README.md)
~~~~

## 0003-cross-paragraph-atomic-capture.md

~~~~text
# 0003 跨段摘录按块规划，按来源分区去重并补偿失败

- Status: Accepted
- Date: 2026-12-24
- 原决策人：lovedebug · [历史原文](history/e932974/0003-cross-paragraph-atomic-capture.md)

## Context

一次捕获跨越多个 Markdown 块，还涉及源和目标两份文件。重复执行和部分写入都可能损坏笔记。

## Options Considered

只支持纯文本单段能简化处理，却排除列表、引用和跨段选区。按块规划增加边界判断和恢复成本。

## Decision

保留原决定的三个边界。① 按块保留结构。② 在目标笔记的对应来源分区按归一化内容去重。③ 先写目标，源修改失败时补偿目标。

## Consequences

模板时间戳不影响去重，但相同文字不保证身份相同。补偿不保证跨文件事务、崩溃恢复或并发隔离。将来可分别替代这三项，引用时标明条款。

[相关规格](../specs/capture.md) · [决策索引](README.md)
~~~~

## 0004-obsidian-standards-and-ux.md

~~~~text
# 0004 两种视图共享捕获入口，快捷键由用户绑定

- Status: Accepted
- Date: 2026-12-24
- 原决策人：lovedebug · [历史原文](history/e932974/0004-obsidian-standards-and-ux.md)

## Context

阅读与编辑使用不同的选区机制。既要兼容社区审核，也要让用户能发现命令。

## Options Considered

固定快捷键和单层设置便于初用，但可能与用户键位冲突，日常界面也会暴露所有高级选项。

## Decision

阅读和编辑均提供命令、共享上下文菜单和可关闭的浮层。插件不预设快捷键，提供快捷键设置入口。常用与高级设置分层，按版本展示更新说明。

## Consequences

首次使用需自行绑定。两种视图都要验证。此版原有的任意选区弹窗触发规则由 0005 替代，其他规则保留。

[相关规格](../specs/capture.md) · [决策索引](README.md)
~~~~

## 0005-highlight-triggered-popover-and-default-note.md

~~~~text
# 0005 捕获浮层只响应明确的高亮操作

- Status: Accepted
- Date: 2026-12-24
- 原决策人：lovedebug · [历史原文](history/e932974/0005-highlight-triggered-popover-and-default-note.md)

## Context

普通选字也会触发浮层，干扰复制和编辑。常用目标笔记又需要快速访问。

## Options Considered

任意选区自动弹出能减少一次操作，却打断普通选字。完全依赖命令降低入口可见性。

## Decision

保留可关闭的浮层，主动高亮完成或右键已有高亮时提供摘录。普通选字和左键编辑不触发。保留直接摘录和仅高亮两条路径，允许配置默认目标和临时改选。

## Consequences

减少意外触发，但普通选区不会展示该入口。此决策仅调整 0004 的触发规则。具体视图行为、设置及布局见捕获规格。

[相关规格](../specs/capture.md) · [决策索引](README.md)
~~~~

## 0006-rename-brand-to-jian.md

~~~~text
# 0006 统一插件 ID、协议和品牌为 Jian

- Status: Accepted
- Date: 2026-12-24
- 原决策人：lovedebug · [历史原文](history/e932974/0006-rename-brand-to-jian.md)

## Context

Margin 名称及标识存在冲突。用户笔记会长期保存协议链接。

## Options Considered

保留 Margin 并为 ID 添加后缀可缩小改名范围，却使品牌和技术标识分离。

## Decision

统一使用 Jian（笺）、插件 ID jian、协议 obsidian://jian 和 jian-core、jian-wasm 等组件名。同步调整仓库标识。

## Consequences

降低名称歧义。旧目录、旧链接和外部集成可能需要迁移。早期文档中的 Margin 是历史名称，不据此推定存在旧协议兼容层。

[相关规格](../specs/capture.md) · [决策索引](README.md)
~~~~

## 0007-rebuildable-index.md

~~~~text
# 0007 持久用户数据与可重建索引分离

- Status: Proposed
- Date: 2026-12-29
- 依据：[调研](../research/annotations.md) · [实验边界](../research/annotations-experiments.md)

## Context

换设备、清缓存或卸载时，正文和不可推导的关联都需要保留。

## Options Considered

仅保存设备数据库便于查询，却使恢复依赖数据库。每次全库扫描无需缓存，但有重复读取成本。

## Decision

Agent recommendation: 将正文、稳定 ID 和不可推导的关联持久化在库内。索引只缓存可从库中重建的关系，不依赖跨设备传输索引。 依据设计原则 1、2、3。

审批结果：待定。

## Consequences

重建需要扫描和处理重复 ID。删缓存后比较正文、关联和待确认项。缓存引擎留给规格与测量决定。

[相关规格](../specs/annotations.md) · [决策索引](README.md)
~~~~

## 0008-annotation-storage.md

~~~~text
# 0008 按来源用独立 Markdown 保存共享批注

- Status: Proposed
- Date: 2026-12-29
- 依据：[调研](../research/annotations.md) · [实验边界](../research/annotations-experiments.md)

## Context

同一选段可被摘录到多篇笔记，用户希望从每处访问同一份想法。方案 B 已获用户认可，格式仍待评审。

## Options Considered

直接存摘录可少建文件，却使多份摘录的正文归属不清。每条一文件缩小写入范围但增加文件数。全局合集集中冲突。

## Decision

Agent recommendation: 采用每篇有批注的来源一份 Markdown。批注正文唯一，原文和摘录引用同一记录。不给原文添加批注标记。 依据设计原则 1、3、5。

审批结果：待定。

## Consequences

增加文件管理和跨文件恢复责任。同一来源并改仍会冲突。现有实验未直接测量按来源分组的性能。

[相关规格](../specs/annotations.md) · [决策索引](README.md)
~~~~

## 0009-annotation-lifecycle.md

~~~~text
# 0009 分开管理选段、摘录与批注的身份和生命周期

- Status: Proposed
- Date: 2026-12-29
- 依据：[调研](../research/annotations.md) · [实验边界](../research/annotations-experiments.md)

## Context

同一句可能出现多次，同一选段也可能被多处保存。删除某个入口的意图不一定是删除想法。

## Options Considered

把摘录当作批注所有者容易实现级联删除，但删除一份可能影响其他引用。共享身份需要持久化关系。

## Decision

Agent recommendation: 为选段、摘录、批注分别维护身份。允许仅高亮，首次保存批注必须有关联摘录。取消高亮、移除单份摘录不自动删除其他内容。所有关联失效时先保留待核对。 依据设计原则 1、5。

审批结果：待定。

## Consequences

需处理重复 ID 和同步乱序。最后一份摘录删除后的清理规则未批准，不能凭本地引用数为零自动删除。

[相关规格](../specs/annotations.md) · [决策索引](README.md)
~~~~

## 0010-anchor-snapshot.md

~~~~text
# 0010 原文定位与摘录快照分别维护

- Status: Proposed
- Date: 2026-12-29
- 依据：[调研](../research/annotations.md) · [实验边界](../research/annotations-experiments.md)

## Context

引文变化后需要找到原处，用户又可能整理过摘录。现有定位在重复句删除后可能误挂。

## Options Considered

自动覆盖副本便于追随原文，却可能覆盖手改。冻结定位信息实现简单，却难追踪变化。

## Decision

Agent recommendation: 沿用 0002 的引文路线，独立保存快照和定位依据。可靠确认后可更新定位，不能确认就暂停关联。更新摘录需用户明确操作，编辑摘录不反写原文。 依据设计原则 1、5、7。

审批结果：待定。

## Consequences

要保留旧快照和重绑入口。需明确何为可靠，不能只看唯一命中。此提案不改变旧链接格式。

[相关规格](../specs/annotations.md) · [决策索引](README.md)
~~~~

## 0011-recoverable-writes.md

~~~~text
# 0011 批注跨文件写入失败后可恢复并可安全重试

- Status: Proposed
- Date: 2026-12-29
- 依据：[调研](../research/annotations.md) · [实验边界](../research/annotations-experiments.md)

## Context

首次批注可能涉及保存正文和建立摘录两次写入。进程退出或外部修改会打断流程。

## Options Considered

恢复整份旧文件简单，却可能覆盖并发修改。持久化待完成状态有额外写入和恢复成本。

## Decision

Agent recommendation: 候选方案为先持久化可恢复的草稿和操作身份，再核对最新目标并建立引用，最后确认完成。重试按身份去重，遇到分歧保留双方。 依据设计原则 1、7。

审批结果：待定。

## Consequences

待验证草稿存放、清理和跨设备重试。在故障注入验证前不承诺原子性。仅讨论新流程，不取代 0003。

[相关规格](../specs/annotations.md) · [决策索引](README.md)
~~~~
