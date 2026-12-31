# 批注决策复核

2026-12-29。核对调研分支 f90279a 与远程 main d6d1204。git diff d6d1204 f90279a -- apps crates bindings manifest.json 仅有弹窗注释一行变化。以下区分当前能力、用户指定方向和未批准的候选方案。

|问题|证据与结论|
|---|---|
|原文保护与可选摘录|[原要求](annotations.md)约束批注操作。现有 [plan_capture](../../crates/jian-core/src/lib.rs) 先规划高亮，不能直接承诺只写目标。已有高亮命令仍按现行契约工作。后续澄清允许高亮格式，禁止改变原文字句。直接批注时自动写入原生高亮，摘录可选，动态展示批注正文。|
|同一想法多处可见|原文和摘录要展示同一条批注，编辑或删除的是批注正文。不能推导出所有摘录快照要同步更新。所有已关联摘录共享同一组独立批注，原文改写时提示并按需更新快照。|
|存储粒度|[初始建议](annotations-recommendation.md)每条一份，后续讨论明确认可按来源一份。现行定稿以[存储目录](../decisions/0009-store-annotations-in-visible-vault-folder.md)与[文件分组](../decisions/0010-group-annotations-into-flat-per-source-files.md)为准。早期临时讨论的 `.annotations/` 已废止。|
|数据是否独立|[当前同步模块](../../crates/jian-core/src/sync/mod.rs)扫描高亮，不能恢复无标记选段与批注。按文件同步不保证跨设备冲突可恢复。|
|删除的含义|用户询问过删除高亮或来源是否需要保留批注，没有批准自动清理。最后摘录消失与所有来源都失效是两个场景。|
|数字选项的歧义|早期多轮 A/B 的含义不同。只沿用用户明确说明的语义，未将询问或助手建议当作批准。|

## 现有 WASM 只读复核

对随仓库发布的 plan_capture_json 做四次内存调用，没有写入笔记。目标初始为空，来源标题固定为“同名”，使用默认摘录模板、Reading Highlights 分区、include_file_link 开启，选择全文。第二、三行分别复用第一行输出的目标内容。最后一行重新使用空目标。

|来源|选段|模式|duplicate|新增摘录|规划的源文本|
|---|---|---|---|---|---|
|A/同名.md|深度工作需要练习|text-quote|否|是|外加一对高亮标记|
|A/同名.md|深度工作|text-quote|是|否|外加一对高亮标记|
|B/同名.md|深度工作需要练习|text-quote|是|否|外加一对高亮标记|
|A/同名.md|深度工作|block-id|否|是|加高亮和 ^27b9fe|

第二行验证包含关系，第三行验证跨路径同名碰撞。第四行验证块模式会写源。样例只说明现有规划器的输出，不代表宿主已执行写入。对旧摘录不能由 duplicate、标题或内容散列直接生成共享关联。参见[去重边界](../decisions/0008-deduplicate-excerpts-by-selection-per-section.md)。

## 补充对照

现有 WASM 使用相同默认模板和同一目标日记。先从“读书/深度工作.md”的“专注是一种能力。”摘录不含句号的 7 字，复用返回的源文本和目标。再次选择 UTF-16 范围 [2,9) 或 [2,4) 都没有重包高亮，后者提取“专注”。选 [2,12) 会合并到句号。换“收藏/深度工作.md”并保持相同显示标题和原目标，摘录相同 7 字被判重，换成“完全不同的内容”则新增成功。故仅同名不足以触发误判。这是 Jian 的行为，未实测 Obsidian 内置切换命令。

<a id="source-identity"></a>
## 探索任务：同名来源与摘录身份

状态：待探索，未批准修改去重算法。复用上面的 WASM 对照。比较现行标题分区与完整库内路径加改名事件，先不引入稳定来源 ID，不向原文写入 YAML、注释或额外块标识。选段和批注可以在独立文件内有自己的 ID。

验证同名不同目录、同属性标题、同文不同位置、长句包含短句、目录移动、离线改名、同路径新建、旧链接和自定义模板无路径。记录误判重复、误关联、找不到及需手动确认的数量。必须保留同一来源同一位置重复操作的幂等性，不能因不同文件同名就合并。无法唯一确认的旧摘录单列，不静默重绑。

[官方类型声明](https://github.com/obsidianmd/obsidian-api/blob/3dd534d82a0bba0cc383657c95d83fa351646d72/obsidian.d.ts) 中 editor-change（1.1.1）在用户或程序变更应用后触发，Vault 的 modify 和 rename（0.9.7）可补充文件变化。事件不承诺提供修改者或编辑前正文。当前 Jian 的 editor-change 只服务浮层，差异提醒仍属设计。

## 2026-12-30 评审收口补充

经对照 `main` 与全量 ADR 深度评审，维护者已拍板三项收口修改，替代上表 2026-12-29 的临时目录设定（现行依据见 [ADR-0007](../decisions/0007-link-files-bidirectionally-via-protocol-uri.md)、[ADR-0009](../decisions/0009-store-annotations-in-visible-vault-folder.md)、[ADR-0010](../decisions/0010-group-annotations-into-flat-per-source-files.md)、[ADR-0012](../decisions/0012-keep-runtime-index-purely-derived-in-memory.md) 与 [批注规格](../specs/annotations.md)）：

1. **关联载体（方案 1C）**：批注文件持久化选段与已关联摘录反向表，同时 `obsidian://jian` 协议正式纳入 `sid`（选段 ID）与 `eid`（摘录 ID）标准参数，兼顾零视觉噪音、精准回跳与离线改名自愈。
2. **扁平命名与两条硬规则（方案 2A）**：单层存放 `<清洗后的源笔记名>--<4位base36>.jian.md`（frontmatter 存完整 `source_path` 与协议头），避免可见目录下污染全库最短路径双链；禁止对批注目录内或 `*.jian.md` 文件执行高亮捕获/批注或选为目标笔记；迁移与重建仅处理带协议头的 `*.jian.md`。
3. **废止隐藏目录**：禁止使用 `.` 开头的隐藏目录（原 `.annotations/` 废止），默认按需创建可见目录 `Annotations/`，使 Obsidian Sync、iCloud 与 Git 开箱同步并统一走标准 `Vault` 与 `FileManager.trashFile` API。
