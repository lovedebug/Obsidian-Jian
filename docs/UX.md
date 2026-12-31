# Jian (笺) — UX 与交互规范

## 1. 品牌与视觉标识

- **品牌徽章**：朱红中式印章（`docs/assets/jian-icon.png`），以白文阳刻 **笺** 字并配左侧竖向边栏线，呼应传统藏书章与眉批意象。
- **Obsidian 应用内图标**：在 `apps/obsidian-plugin/src/ui/icons.ts` 通过 `addIcon('jian-seal', ...)` 注册纯单色 `currentColor` SVG（`viewBox="0 0 100 100"`），自动适配所有 Obsidian 明暗社区主题。

## 2. 摘录触发入口

Jian 在 **编辑 / 实时预览** 与 **阅读视图** 下提供三种互补入口，不干扰正常的文本选择与输入：

1. **命令面板 / 快捷键**：
   - `Capture highlight to daily note`（推荐用户自绑 `Ctrl+Shift+H` / `Cmd+Shift+H`，一键静默高亮并归档到日记）。
   - `Highlight selection`（应用跨段 `==...==` 高亮，并立即在附近弹出 2 行摘录浮层）。
   - `Capture highlight to note`（打开库内笔记模糊选择器）。
   - `Show release notes`（重新打开版本更新说明弹窗）。
   - 遵循 Obsidian 社区插件规范，**绝不硬编码默认快捷键**；设置页的快捷键入口会在宿主暴露搜索能力时自动打开快捷键设置并预填 `Jian`。
2. **高亮触发的 2 行摘录浮层**（详见[捕获规格](specs/capture.md)）：
   - 开启浮层开关且来源路径允许时，Jian 在主动高亮后或右键已有高亮时展示浮层；编辑视图也会检测部分新闭合的 `==` 范围（见[触发条件与待审项](specs/capture.md)）。
   - 普通选字与左键编辑不会触发浮层。高亮内被接管的右键会替换默认菜单，复制等键盘快捷键仍正常可用。
   - 当前实现采用印章顶栏、两行动作项、`9px` 圆角与 `110ms` 入场动画（见 [styles.css](../styles.css)）。
   - 第 1 行带日历图标，点击摘录到今日日记。
   - 第 2 行在已设可用默认目标时显示图钉与目标名，并配独立切换图标用于本次临时另选；未设可用默认目标时，主按钮仅做本次单次选择，尾部图钉按钮先保存为默认目标再尝试摘录，其提示文案与无障碍名称应同时说明两项动作（见 [C5](specs/capture.md)）。
   - 按 `Escape`、点击外部、调整窗口大小或滚动时自动关闭浮层（弹出后 `250ms` 内的滚动事件忽略）。
3. **标准右键菜单**：
   - 编辑视图向宿主右键菜单追加 Jian 动作。阅读视图下，在允许预览区内带有有效选区右键时，当前会阻止默认菜单并弹出独立 Jian 菜单（见[捕获复核](specs/capture.md)）。

## 3. 原文回跳体验（`obsidian://jian`）

点击摘录链接会在已有或新建标签页打开源笔记，并定位到精确的跨段原文：

- **阅读视图**：在渲染后的正文中解析 W3C `TextQuoteSelector`，平滑滚动至页面上三分之一（约 28%）阅读区，并通过 CSS Custom Highlight API（`::highlight(jian-excerpt-target)`）施加 4.5 秒非破坏性闪烁高亮（旧版 WebView 回退为临时 DOM 选区）。
- **编辑 / 实时预览**：调用 Rust `locate_quote_json` 在原始 Markdown 中解析精确 UTF-16 范围，选中并滚动至居中视野。
- **回退策略**：若匹配失败且链接记录了 `section`，Jian 会尝试跳转到该标题（不校验标题是否仍存在）；若带有选择器但无 `section`，则给出未找到提示。

## 4. 设置层级（渐进披露）

`MarginSettingTab` 顶部为 **品牌头图横幅**（笺印章图标 + `Jian · 笺` + 副标题 + 可点击打开更新说明的版本胶囊），其下分为两层：

- **常规设置（日常高频项始终可见）**：
  1. 快捷键（一键跳转快捷键设置）
  2. 高亮动作浮层（开关）
  3. 默认目标笔记（原生 Markdown 文件选择器，默认为空）
  4. 自动创建今日日记（开关）
  5. 目标标题（默认 `Reading Highlights`）
  6. 摘录格式（多行文本框 + 重置按钮 + 实时 Rust WASM 预览卡片）
- **高级设置（独立设置页）**：
  - 回跳链接样式（`干净高亮 + 精确跳转` vs `原生 Block ID`）
  - 保留原生 `[[file]]` 反向链接（开关）
  - 跳转链接自定义文案
  - 日记目录 / 日期格式 / 模板路径覆盖（留空则跟随 Obsidian 内置日记设置）
  - 优先使用笔记 `title` 属性（开关）
  - 仅在指定目录启用（白名单）
  - 更新后显示版本说明（开关）+ 手动「查看更新说明」按钮

## 5. 更新提示体验

- 在 `workspace.onLayoutReady` 时，Jian 对比 `manifest.version` 与 `settings.lastSeenVersion`。
- 若版本字符串不一致（且开启了 `showReleaseNotesOnUpdate`），按当前检测到的 Obsidian 语言（`en` / `zh`）弹出一次 `ReleaseNotesModal`，包含笺印章图标、精简更新要点、快捷键配置按钮与 GitHub Release 标签链接。
