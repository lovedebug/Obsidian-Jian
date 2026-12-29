# ADR 内容迁移审计

基线为 research/annotations 工作区中的 e932974 插件实现。核对[六份历史决定](e932974/README.md)、[合并前工作稿](pre-merge.md)、[当前决策目录](../README.md)与[规格](../../specs/README.md)。旧编号仅在本页历史对照表使用。行号按归档原文。覆盖表示有现行依据或明确说明差异，未执行插件或确认产品取舍。

## 原始记录逐项去向

|历史来源及行号|核对内容|现行依据与处理|
|---|---|---|
|0001:7–25|TS、外置 WASM、内嵌 Rust 三条路线，移动端、CLI、JSON 边界|[核心 ADR](../0001-rust-core-inlined-wasm.md) 与[架构](../../ARCHITECTURE.md)保留分层和发行约束。旧包体大小只代表当时构建|
|0001:27–31|三文件分发、Rust target、wasm-pack、禁止运行时下载、wasm-opt|架构新增构建段。见 [Cargo](../../../bindings/jian-wasm/Cargo.toml) 与 [esbuild](../../../apps/obsidian-plugin/esbuild.config.mjs)。未重新测移动端或产物|
|0002:7–23|强制块 ID、纯协议、混合链接；反链、跨段和源码可读性|[定位 ADR](../0003-source-anchoring.md) 与[定位规格](../../specs/source-anchoring.md)补齐首块限制、链接构造和编码成本|
|0002:25–32|默认 text-quote、原生文件链接开关、高级块模式、停用行为|[默认设置](../../../apps/obsidian-plugin/src/settings/types.ts) 与 [Rust](../../../crates/jian-core/src/lib.rs)。原生链接可独立使用不等于路径永远有效。UX 修正标题回退边界|
|0003:7–19|单段限制与跨块支持的代价、重叠标记、光标、UTF 换算|[捕获规格](../../specs/capture.md)补齐规则，见 [Rust 用例](../../../crates/jian-core/src/highlight/mod.rs)。单段路线的弃选理由保留在原文|
|0003:20–24|跨块保护、空行、分隔线、前缀、围栏、frontmatter、归一化去重|捕获规格 C2、[去重 ADR](../0004-excerpt-dedup.md) 和[分区实现](../../../crates/jian-core/src/daily_note/mod.rs)。目标笔记独立，不以日期作为唯一判据|
|0003:25–30|目标先写、源失败补偿、不同日期可重复、成本|[写入 ADR](../0005-write-consistency.md)、[宿主](../../../apps/obsidian-plugin/src/services/capture-service.ts) 及 C3。修正 PRD 与架构中无条件回滚承诺。按目标范围查重不代表完整捕获耗时只与目标大小有关|
|0004:7–23|社区规范、快捷键绑定与搜索入口|[工程约定](../../../AGENTS.md)、[设置实现](../../../apps/obsidian-plugin/src/settings/settings-tab.ts)。搜索依赖宿主能力，旧版零 lint 错误不作为本轮结果|
|0004:24–26|双视图、共享菜单、常用与高级设置、图标|[UX](../../UX.md) 与捕获规格。五项常用设置随后加入默认笔记变为六项，高级设置现用 page，图标由 margin-jian 改为 [jian-seal](../../../apps/obsidian-plugin/src/ui/icons.ts)。旧微开关不恢复|
|0004:27–32|版本判定、中英更新说明、发布同步|[版本规格](../../specs/release-notes.md)补充分支与测试边界。版本不等时更新记录，测试只检查当前版本条目及双语非空|
|0005:7–24|普通选区和左键触发的干扰、右键取代原菜单的代价|捕获规格记下复制与编辑保护、右键拦截和双视图差异。阅读普通选区菜单仍需决定|
|0005:26–36|手动命令、右键高亮、跨段范围、光标位置|[命令](../../../apps/obsidian-plugin/src/commands/capture-commands.ts) 与[浮层](../../../apps/obsidian-plugin/src/ui/highlight-popover.ts)。记录编辑器额外检测路径与两种视图的范围优先级|
|0005:37–46|两行动作、圆角、动画、默认目标、另选按钮|[样式](../../../styles.css) 与 UX。旧 10px、120ms 改为当前 9px、110ms。标题显示印章，日记用日历，有默认显示图钉和文件名，无可用默认时另有设默认的图钉|
|0005:47–57|品牌横幅、选择与清空、两条命令、复用开关键|设置页使用原生 Markdown 文件控件，默认空值。未证实每个平台有独立清空按钮；命令和 showSelectionPopup 键保留。普通选区自动显示的早期设计已被替代|
|0006:7–22|同名冲突、备选名称、保留后缀的权衡|[身份 ADR](../0002-plugin-identity.md)保留标识取舍。历史注册表数量及名称可用性留在快照，不当作今天的检索结果|
|0006:24–36|插件名与 ID、URI、crate、仓库及发布时点|[manifest](../../../manifest.json)、[注册入口](../../../apps/obsidian-plugin/src/main.ts) 和架构。首发前更名仅为历史事实，旧目录和旧链接迁移未验证，未来 CLI 仍为规划|

## 工作稿与有效状态

工作稿前六项对应上表。后五项逐条对照推荐文字与审批标记。

|工作稿主题|现行位置|边界|
|---|---|---|
|持久正文、可重建索引|[存储](../0006-annotation-storage.md)第一项|Proposed，重建验收 AC-05|
|按来源独立 Markdown|同页存储布局|方案 B 方向已确认，格式未批准；按来源文件规模未实测|
|选段、摘录、批注身份|[生命周期](../0007-annotation-lifecycle.md)|Proposed，删除最后关联的清理策略待定|
|快照与定位分开维护|定位 ADR 的扩展|Proposed，只有旧引文路线已接受。推荐文字中的编号改为“现行引文路线”|
|跨文件安全重试|写入 ADR 的扩展|Proposed，不能把恢复草稿写成已上线能力|

## 维护者反馈与待确认项

1. 编辑器内置高亮、闭合标记检测是否继续触发浮层。
2. 已确认保留图钉并明确修改默认值，见捕获规格 C5。
3. 阅读视图普通选区是否要求保留宿主菜单。

上述差异按源码记录当前行为，尚未改变功能或批准后续规格。另需实机核对编辑器选区与点击范围不相交、原生设置清空入口、补偿失败与并发修改。
