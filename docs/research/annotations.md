# Jian（笺）批注调研

基线 `e932974`，见 [manifest](../../manifest.json)、[PRD](../PRD.md)、[UX](../UX.md)、[架构](../ARCHITECTURE.md) 和 [ADR 索引](../decisions/README.md)。查到的：V1 摘录写高亮，V2 才规划变动跟踪。批注要求源文件字节不变，包含不插入高亮、块 ID 或隐藏标记。本文只做静态调查，未运行第三方代码、插件或同步实验。

## 五种实现

查到的：从 [Obsidian 社区目录源表](https://github.com/obsidianmd/obsidian-releases/blob/master/community-plugins.json) 按插件 ID 选样。各节链接固定到所读源码，文件路径相对该链接。移动端以 manifest.json 的 isDesktopOnly 和 README 为据，允许安装不等于触屏实测。维护列采用 GitHub 仓库元数据 archived、pushed_at（UTC，任意分支，链接会更新），五库均未归档。推断的：12 月有推送的三库近期有活动，另两库是否仍有人维护不知道，均无法保证后续支持。

### [Note Comments](https://github.com/rafamss/obsidian-note-comments/tree/6e22bf6caebc7dd49c440ffd790764e0b05e4c73) · [最近推送 2026-06-16](https://api.github.com/repos/rafamss/obsidian-note-comments)

查到的：每篇原文对应一篇镜像路径的 Markdown，callout 可读，隐藏的 %% JSON %% 才是数据源。src/anchoring.ts 的 findAnchor 先找前文＋选段＋后文，再对选段候选按上下文评分。重写找不到会在侧栏变灰。src/main.ts 和 src/decorations.ts 在阅读、实时预览和源码模式提供底色与下划线。允许移动安装，实际手势不知道。

推断的：手改 callout 可能与 JSON 不一致。完全相同的上下文用 indexOf 会先命中第一处。

### [Side Comments](https://github.com/guoxueziliao/side-comments/tree/1a610eeedc76676b5b60135dc455b08d8e6f8d3e) · [最近推送 2026-05-29](https://api.github.com/repos/guoxueziliao/side-comments)

查到的：库根 .obsidian-side-comments/files/ 等目录存 JSON。src/anchor/relocate.ts 检查位置、原句和上下文，存在 orphaned 状态。编辑器 src/editor/editorExtension.ts 用装饰，阅读 src/editor/readingViewRenderer.ts 渲染标记，侧卡显示评论。README 提醒复杂 Markdown 映射有边界情况。仅桌面。

推断的：整段移动仍有机会靠原句找回，隐藏目录受下文 Sync 排除规则影响。

### [Tandem Comments](https://github.com/leonpawelzik/obsidian-tandem-comments/tree/e04c5bd5c69f5d0c59bdb8c15a157337fa1bc81b) · [最近推送 2026-12-27](https://api.github.com/repos/leonpawelzik/obsidian-tandem-comments)

查到的：原文末尾 tandem-comments 围栏块存线程。src/store.ts 保存 exact、prefix、suffix、可选位置。src/reanchor.ts、src/lost-anchors.ts 跟踪编辑，丢失后可手动重新关联。src/editor-extension.ts 和 src/reading-view.ts 显示差异明显，实时预览隐藏块并高亮、侧栏查看，阅读默认显示线程数按钮。README 明列移动工具栏。

推断的：复制整篇会带走线程，仅复制正文则不会。

### [Document Comments](https://github.com/kylemcd/obsidian-document-comments/tree/c140d623b3b379a1577f76a93f1e85642b0d4335) · [最近推送 2026-12-11](https://api.github.com/repos/kylemcd/obsidian-document-comments)

查到的：原文 HTML 注释 c:ID 与 /c:ID 包住范围，co:ID 块存线程。src/main.ts、src/editor/state.ts、src/reading/highlight.ts 分别接入编辑装饰和阅读后处理，README 明列源码、实时预览、阅读卡片及移动支持。

推断的：保留两端标记可跟随内部改写。剪掉一端会破坏配对，自动修复范围不知道。

### [Review Comments](https://github.com/shotashirai1719/obsidian-review-comments/tree/c01959c1734d9a2819cc6cb7bf39219db007664d) · [最近推送 2026-12-16](https://api.github.com/repos/shotashirai1719/obsidian-review-comments)

查到的：原文 CriticMarkup，{==选段==}{>>批注<<}。src/rendering.ts 在编辑器画高亮和气泡，src/main.ts 注册阅读渲染，阅读选区跨渲染节会被拒绝。README 描述点气泡打开弹层。允许移动安装，触屏体验不知道。

推断的：标记内改字仍由语法定界，整段连标记删除会删除该份批注。破损语法如何恢复不知道。

## Obsidian 接口与版本

查到的：下表按官方 [obsidian.d.ts 1.16.0 快照](https://github.com/obsidianmd/obsidian-api/blob/3dd534d82a0bba0cc383657c95d83fa351646d72/obsidian.d.ts) 各同名成员的 @since，结合[开发者更新日志](https://github.com/obsidianmd/obsidian-api/blob/3dd534d82a0bba0cc383657c95d83fa351646d72/CHANGELOG.md) 和 [API 文档](https://docs.obsidian.md/Reference/TypeScript+API/Plugin)。版本指接口引入版本，公开发布可能更晚。对照 Jian 最低 1.13.0。

|接口|起始|高于最低|用途|
|---|---|---|---|
|Plugin.addCommand、registerMarkdownPostProcessor|0.9.7|否|命令和阅读渲染后处理|
|Plugin.registerEditorExtension|0.12.8|否|注册 CodeMirror 6 扩展，参见[装饰](https://docs.obsidian.md/Plugins/Editor/Decorations)|
|Editor.getSelection、getCursor、listSelections、posToOffset、offsetToPos|0.11.11|否|选区与位置换算|
|Workspace.on editor-menu / editor-change|1.1.0 / 1.1.1|均否|菜单入口、编辑后通知|
|Vault.create、Vault.on modify / rename / delete|0.9.7|否|建文件、监听内容及路径变化，rename 提供旧路径|
|Vault.process|1.1.0|否|单文件读改写，见 [Vault](https://docs.obsidian.md/Plugins/Vault)|
|Vault.getFileByPath|1.5.7|否|按路径查文件，可为空|
|Plugin.loadData、saveData / onExternalSettingsChange|0.9.7 / 1.5.7|均否|插件设置读写、外部修改通知，见[回调](https://docs.obsidian.md/Reference/TypeScript+API/Plugin/onExternalSettingsChange)|
|PluginSettingTab.getSettingDefinitions|1.13.0|否|声明式设置，1.13.1 改了分组搜索约定|
|Setting.addDisplayValue|1.13.1|是|在设置项显示状态|
|TExternalFile.getRealPath|1.14.4|是|外部文件物理路径|
|FileManager.createNewNote|1.16.0 早期访问|是|按默认模板新建笔记，内容可能非空|
|MarkdownPostProcessorContext.getSectionInfo|不知道|不知道|声明 5923 行无 since，可能返回 null|

查到的：[1.16 日志](https://obsidian.md/changelog/2026-12-02-desktop-v1.16.0/) 对应的 API 更新说明还涉及跨窗口 instanceof。类型声明中未找到管理选段批注全生命周期的公开接口。推断的：基本读写和双视图渲染不要求提升版本。阅读选区可沿用 DOM Selection/Range，编辑装饰由 [CodeMirror](https://codemirror.net/examples/decoration/) 提供，二者没有 Obsidian 引入版本。阅读后处理按片段发生，跨段定位、滚动重绘和触摸命中需另验。

## 同步与冲突

查到的，以下 S、C、I、G 是表内证据。

- [S 选择性同步](https://github.com/obsidianmd/obsidian-help/blob/470806064063320db1336cf748d74d2479edc650/en/Obsidian%20Sync/Sync%20settings%20and%20selective%20syncing.md) 和 [C 冲突](https://github.com/obsidianmd/obsidian-help/blob/470806064063320db1336cf748d74d2479edc650/en/Obsidian%20Sync/Troubleshoot%20Obsidian%20Sync.md)：各设备连接同一远端库，在设置 → Sync 分别检查排除目录、类型及配置同步，变更后重启。1.9.7 起各端可选自动合并或生成冲突文件供人工处理。文档没有确认后者覆盖所有设置文件。
- [I 跨设备指南](https://github.com/obsidianmd/obsidian-help/blob/470806064063320db1336cf748d74d2479edc650/en/Getting%20started/Sync%20your%20notes%20across%20devices.md)：macOS 与 iOS 启用同账号 iCloud Drive，在 iCloud Drive/Obsidian 使用同一库，iOS 创建时开启 Store in iCloud，可设保持下载。Windows 有重复或损坏风险。Android 的同等流程不知道。[Apple 冲突说明](https://developer.apple.com/library/archive/technotes/tn2336/_index.html)涉及版本冲突、重名副本，不能据此断定 Obsidian 会如何展示每个冲突。
- G 同上指南 Git 节及 [ignore](https://git-scm.com/docs/gitignore)、[merge](https://git-scm.com/docs/git-merge)、[push](https://git-scm.com/docs/git-push)：各端需 Git 客户端、远端权限、跟踪目标文件，提交推送并拉取整合。新文件检查忽略规则，已跟踪文件不因新增忽略规则停止跟踪。移动端需另有可访问库的客户端。分支分叉可能拒绝推送，合并时不重叠的行通常能自动整合，重叠改动或删除对修改可能要人工处理。

表内 Sync 为查到的 S/C 规则应用，iCloud 与 Git 为依据 I/G 推断的逐路径结果。各列独立比较，不假定叠加同步服务。

|位置|Obsidian Sync|iCloud Drive|Git|
|---|---|---|---|
|摘录所在 Markdown 或可见目录的独立 Markdown|默认随笔记同步，自动模式用 diff-match-patch，可能重复或破坏格式|随库文件同步，同一笔记并改的保留版本不知道|跟踪该笔记，按行合并，整篇日记也参与冲突|
|可见目录普通 JSON|开启 Sync all other types，自动模式按最后修改版本覆盖|随文件同步，不能假定按字段合并|跟踪 JSON，压成一行时不同批注也可能冲突|
|库根自建点目录|S 明确排除，开启其他类型也无效|点目录能否稳定传播不知道|可显式跟踪，检查忽略规则|
|配置目录/plugins/jian/data.json|配置目录例外。检查 Vault configuration sync，启用社区插件设置同步（若界面单列），同步安装和启用状态还需 Installed community plugin list 和 Active community plugin list。各端核对配置目录。C 说明设置 JSON 将本地键覆盖到远端键上|配置目录若被传输可随库走，具体隐藏路径未验证|显式跟踪该文件才会同步，也会带上其他 Jian 设置|
|仅内存或库外设备缓存|不在同步库内|未放入 Drive 不传|未入仓库不传|

推断的（S/C/I/G）：两台设备分别给同一批注写“甲”和“乙”，文本合并可能同时留下两段，普通 JSON 可能只剩较晚版本，插件设置共用一个 annotations 键也可能相互覆盖，嵌套数组如何合并不知道。每条独立文件缩小不同批注互撞的范围，同一条仍会冲突。删除与离线编辑交错可能复活记录。修改时间不能证明用户意图。仅传文件也不会自动刷新已打开的视图，参见上表 onExternalSettingsChange 和 Vault 事件。

## Jian 复用边界

下列 TS 路径相对 [apps/obsidian-plugin/src](../../apps/obsidian-plugin/src)，Rust 路径相对 [crates/jian-core/src](../../crates/jian-core/src)。每行最后一列为推断的结果。

|位置|查到的|推断的|
|---|---|---|
|services/capture-service.ts:138–248、services/excerpt-anchor.ts:176|resolveActiveSelection 分编辑器和阅读选区，DOM 可取 TextQuote|可在打开输入框前保存选区、路径和上下文，保存时重验，防止失焦或编辑导致错位|
|anchor/mod.rs:113 起、services/wasm-bridge.ts:153、services/excerpt-anchor.ts:275–317|Rust 在可见文本投影上匹配，DOM 在归一化文本上匹配。唯一命中直接选，多处借前后文，DOM 无分或并列不选|两处“同意”删掉原批注那处后，另一处可能成为唯一命中。不能把唯一命中当作身份保证|
|services/protocol-service.ts:26–86、services/excerpt-anchor.ts:343、docs/UX.md §3（仓库根）|按路径打开，编辑器选中 UTF-16 范围，阅读临时闪亮，找不到引文可退回标题|可复用跳转，标题仅指向附近。常驻多条需要维护多范围、视图销毁与重绘，临时选区会干扰复制|
|ui/highlight-popover.ts:34–40、104–177、237 及 [捕获规格](../specs/capture.md)|处理已有 mark、cm-highlight 和高亮后弹窗，含选区附近定位|可复用定位和目标入口。无标记原文没有原生高亮节点，需独立命中和触摸入口，右键无法覆盖全部设备|
|services/capture-service.ts:252–352、378–411，ADR-0005|解析指定笔记或日记、拦同文件、先写目标后改源，失败回退；高亮命令也会写源|可复用目标解析，直接调用完整流程会改源。process 回调返回预计算内容，未比较回调收到的最新正文，可能覆盖并发手改。两文件无共同事务|
|template/mod.rs:6、65，dedup/mod.rs:12、64，sync/mod.rs:20|模板渲染、文章分区内归一化去重、提取已有高亮|相同引文的两条想法可能被折叠。内容散列随改字变化，不能单独承担永久身份。扫描高亮找不到无标记批注|
|main.ts:98–103、AGENTS.md 与 ADR-0001|现有 loadData/saveData 读写 settings，Rust 处理纯逻辑，宿主负责界面和 I/O|若共用 data.json，保存设置时需保留批注字段。定位和文本变更判断可共用 Rust，设备事件由宿主接收|

## 数据变化与退出

以下均为推断的情景，依据上一节相应文件及 S/C。当前没有已交付的批注生命周期保证。

|事件|可能观察到的结果与边界|
|---|---|
|段前插字、移动、选段被改|偏移会漂移，保留原句时可重找。改掉选段可能无命中。带原句快照的记录仍可供人核对，重复句风险见 anchor/mod.rs|
|改名、移目录|在线可由 Vault.rename 的旧路径关联新路径。ADR-0003 的原生链接可受 Obsidian 自动更新链接设置影响，自定义 URI 和普通路径字段不能假定跟着改。离线改名若只见删除与新增，身份不知道|
|删除源笔记、同路径重建|protocol-service.ts:37–42 会提示找不到。外部记录可独立保留，同路径重建可能把旧批注贴给新文。恢复时需区分文件名复用和原文恢复|
|手改摘录、复制、删除|模板文字或引文变化可能破坏内容匹配。稳定 ID 仍在时可按 ID 找，复制整块会复制 ID。若摘录是唯一存储，删块即删数据；若是投影，删块后原记录可能仍在，重新生成可能覆盖手写内容（template、dedup）|
|删除一条批注|仅删批注字段可保留摘录，删整块会连同用户补写一起移除。外部记录和摘录分开写时，崩溃可能只更新一边（capture-service.ts:329–352）|
|禁用、卸载|[官方说明](https://github.com/obsidianmd/obsidian-help/blob/master/en/Extending%20Obsidian/Community%20plugins.md)查到的仅确认卸载移除插件。推断的：动态标记和 jian 跳转失效，普通 Markdown 仍能读，普通 JSON 需自行解释。插件目录 data.json 有随卸载丢失的风险，各平台保留行为不知道。原有 ==高亮== 仍在|

## 需要决定的问题

事实见括号内章节。选项代价均为推断的。这里的“原文显示”都不写源文件。

1. **批注正文以哪里为准？**（同步表、Note Comments、main.ts）A 摘录 Markdown，普通编辑器可读写，删除或改坏摘录会影响原文侧。B 独立 Markdown，能单独管理和恢复，会增加文件和关联维护。C 可见目录 JSON，结构化读写，需额外同步设置和阅读工具。D 插件 data.json，库中无需新增可见文件，依赖配置同步和插件目录寿命。
2. **摘录里的批注如何更新？**（模板、手改情景）A 普通文本可直接改，两处反映同一记录，需要明确可编辑区及识别手改。B 在摘录位置动态显示、通过插件编辑，不需解析任意手写内容，停用后该位置可能只剩链接；正文另存时可用。C 另存正文并写静态副本，其他工具也能读，手改副本与原记录可能分叉。
3. **没有现成摘录时怎么办？**（capture-service.ts）A 添加批注就写入所选目标，查阅集中，每次都会新增或更新摘录。B 先独立批注，摘录时再关联，减少自动写入，摘录前需另有存储和查找入口。
4. **原文处显示多少？**（五款实现、弹窗）A 范围标记加可点图标，点开看全文，少占行间空间，多一次操作。B 直接显示行间卡片，扫读可见，长文或窄屏会改变排版和滚动位置。
5. **改写后定位不确定时怎么办？**（anchor、Tandem）A 暂停贴回并列出待关联项，需手动确认。B 在疑似位置显示带问号的候选，便于就地核对，可能在错误段落显示想法。两者都可保留原句和批注。
6. **同一选段再次批注时怎么办？**（dedup、Tandem）A 重开一条可编辑记录，界面集中，难以分开保留多次想法。B 追加独立条目，能逐条删除，重叠标记和摘录排序更复杂。
7. **两端改同一条且能检测到分歧时怎么办？**（S/C/I/G）A 保留两版待人选择，需处理冲突提示。B 自动显示较新版本并留历史，阅读不中断，设备时钟可能误判，需提供恢复入口。同步服务若已覆盖某版且无历史，两者都无法找回。

**组合限制（推断的）**：1A 对应 2A、3A。1B/C/D 配 2A 涉及跨文件双向写回。3B 在后来生成摘录时才出现第二处显示。依据同上。

## 未验证

不知道移动键盘弹出后选区是否稳定、跨块及嵌入笔记是否两视图一致、重度重复文本的误贴率、大量标记的耗时。也不知道 iCloud 隐藏文件传播、配置 JSON 嵌套冲突、离线改名事件顺序和卸载残留。可在隔离库分别用两处相同句子、跨列表选区、断网双端改同一条、删改交错、改名后重建同名文件、手动复制摘录块与卸载重装核对。观察文件差异、两处显示和可恢复版本。以上为待验证场景，无实测结果。

