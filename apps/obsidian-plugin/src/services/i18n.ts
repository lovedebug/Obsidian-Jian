import { moment } from 'obsidian';

export type Locale = 'en' | 'zh';

const EN = {
  'command.captureDaily': 'Capture highlight to daily note',
  'command.captureNote': 'Capture highlight to note',
  'command.highlightOnly': 'Highlight selection',

  'menu.captureDaily': 'Capture to daily note',
  'menu.captureDailyDated': 'Capture to daily note: {date}',
  'menu.captureNote': 'Capture to note...',
  'menu.highlightOnly': 'Highlight only',

  'link.locate': 'Locate',
  'link.source': 'Source',

  'modal.pickNotePlaceholder': 'Select a target note to append the highlight...',

  'notice.capturedTo': 'Captured highlight to {name}.',
  'notice.alreadyCaptured': 'Highlight already captured in {name}.',
  'notice.highlightedOnly': 'Highlighted selection.',
  'notice.alreadyHighlighted': 'Selection is already highlighted.',
  'notice.emptySelection': 'Please select text to capture.',
  'notice.insideFrontmatter': 'Cannot highlight or capture inside frontmatter.',
  'notice.insideCodeBlock': 'Cannot highlight inside a code block.',
  'notice.folderNotAllowed': 'Current note is outside the configured source folders.',
  'notice.sameFileBlocked': 'Cannot capture a note into itself.',
  'notice.dailyNoteMissing': 'Daily note does not exist and auto-create is disabled: {path}',
  'notice.cannotLocateInSource': 'Could not match selection back to Markdown source.',
  'notice.captureFailed': 'Capture failed: {reason}',
  'notice.sourceNotFound': 'Source note not found: {path}',
  'notice.excerptNotLocated': 'Opened source note, but the exact excerpt could not be located.',
  'notice.hotkeysHint': 'Open Settings -> Hotkeys and search for "Margin" to bind Ctrl+Shift+H.',

  'settings.heading.shortcuts': 'Shortcuts',
  'settings.hotkey.name': 'Configure capture hotkey',
  'settings.hotkey.desc': 'Bind Ctrl+Shift+H (or Cmd+Shift+H) to "Capture highlight to daily note" to replace manual highlighting.',
  'settings.hotkey.button': 'Open hotkeys',

  'settings.heading.dailyNote': 'Daily note',
  'settings.useCoreDaily.name': 'Use core daily notes settings',
  'settings.useCoreDaily.desc': 'Read folder, date format, and template from the built-in daily notes plugin when available.',
  'settings.dailyFolder.name': 'Daily note folder override',
  'settings.dailyFolder.desc': 'Leave empty to use core settings (or "Daily" as fallback).',
  'settings.dailyFormat.name': 'Date format override',
  'settings.dailyFormat.desc': 'Moment.js format string. Leave empty to use core settings (or YYYY-MM-DD).',
  'settings.dailyFormat.placeholder': 'YYYY-MM-DD',
  'settings.dailyTemplate.name': 'Daily note template override',
  'settings.dailyTemplate.desc': 'Vault path to a Markdown template used when creating a new daily note.',
  'settings.autoCreateDaily.name': 'Auto-create daily note',
  'settings.autoCreateDaily.desc': 'Create today\'s daily note automatically if it does not exist yet.',

  'settings.heading.capture': 'Capture & template',
  'settings.sectionHeading.name': 'Target section heading',
  'settings.sectionHeading.desc': 'Level-2 heading in the target note where highlights are grouped (leave empty to append directly).',
  'settings.useFrontmatterTitle.name': 'Prefer frontmatter title',
  'settings.useFrontmatterTitle.desc': 'Use the source note\'s YAML frontmatter title instead of the file name for the group heading.',
  'settings.whitelist.name': 'Source folder whitelist',
  'settings.whitelist.desc': 'Optional folders allowed for capture (one per line or comma-separated). Leave empty to allow all notes.',
  'settings.whitelist.placeholder': 'Clippings\nArticles',
  'settings.anchorMode.name': 'Anchor mode',
  'settings.anchorMode.desc': 'Text quote keeps source notes clean without ^block-id and supports exact cross-paragraph jumps. Native block ID appends ^xxxxxx to the first block.',
  'settings.anchorMode.textQuote': 'Text quote (no block ID)',
  'settings.anchorMode.blockId': 'Native block ID (^xxxxxx)',
  'settings.includeFileLink.name': 'Include native file link',
  'settings.includeFileLink.desc': 'In text quote mode, include [[file|title]] beside the locate link to preserve backlinks and graph links.',
  'settings.linkAlias.name': 'Source link label',
  'settings.linkAlias.desc': 'Custom label for the jump-back link. Leave empty to use the language default.',
  'settings.template.name': 'Excerpt template',
  'settings.template.desc': 'Variables: {{content}}, {{source_link}}, {{file_link}}, {{excerpt_link}}, {{title}}, {{section}}, {{block_id}}, {{date}}, {{time}}.',
  'settings.template.reset': 'Reset default',
  'settings.template.preview': 'Live preview',

  'settings.heading.interaction': 'Selection popup',
  'settings.popup.name': 'Show floating selection popup',
  'settings.popup.desc': 'Show a quick capture toolbar near selected text in editing and reading views.',
  'settings.popupNotePicker.name': 'Show "Capture to note..." button',
  'settings.popupNotePicker.desc': 'Include a button in the floating popup to append to any note in the vault.',
  'settings.popupHighlightOnly.name': 'Show "Highlight only" button',
  'settings.popupHighlightOnly.desc': 'Include a button in the floating popup that only applies ==highlight== markup.',
} as const;

export type TranslationKey = keyof typeof EN;

const ZH: Record<TranslationKey, string> = {
  'command.captureDaily': '高亮并摘录到今日日记',
  'command.captureNote': '高亮并摘录到指定笔记',
  'command.highlightOnly': '仅高亮选中内容',

  'menu.captureDaily': '摘录到今日日记',
  'menu.captureDailyDated': '摘录到今日日记：{date}',
  'menu.captureNote': '摘录到指定笔记...',
  'menu.highlightOnly': '仅高亮原文',

  'link.locate': '定位原文',
  'link.source': '原文',

  'modal.pickNotePlaceholder': '选择要写入摘录的目标笔记...',

  'notice.capturedTo': '已摘录到 {name}。',
  'notice.alreadyCaptured': '该段内容已在 {name} 中摘录过。',
  'notice.highlightedOnly': '已高亮选中内容。',
  'notice.alreadyHighlighted': '选中内容已经处于高亮状态。',
  'notice.emptySelection': '请先选中要摘录的文字。',
  'notice.insideFrontmatter': '不支持在 Frontmatter 属性区内高亮或摘录。',
  'notice.insideCodeBlock': '不支持在代码块内高亮或摘录。',
  'notice.folderNotAllowed': '当前笔记不在已配置的允许摘录目录内。',
  'notice.sameFileBlocked': '不能将笔记摘录到它自身。',
  'notice.dailyNoteMissing': '今日日记不存在，且未开启自动创建：{path}',
  'notice.cannotLocateInSource': '无法将阅读视图选区精确匹配回 Markdown 原文。',
  'notice.captureFailed': '摘录失败：{reason}',
  'notice.sourceNotFound': '未找到原文笔记：{path}',
  'notice.excerptNotLocated': '已打开原文，但未能定位到精确摘录片段。',
  'notice.hotkeysHint': '请在「设置 → 快捷键」中搜索 Margin，为摘录命令绑定 Ctrl+Shift+H。',

  'settings.heading.shortcuts': '快捷键',
  'settings.hotkey.name': '配置摘录快捷键',
  'settings.hotkey.desc': '建议为「高亮并摘录到今日日记」绑定 Ctrl+Shift+H（或 Cmd+Shift+H），直接替代手动高亮。',
  'settings.hotkey.button': '打开快捷键设置',

  'settings.heading.dailyNote': '今日日记',
  'settings.useCoreDaily.name': '跟随内置「日记」插件配置',
  'settings.useCoreDaily.desc': '优先读取内置日记插件的目录、日期格式与模板路径。',
  'settings.dailyFolder.name': '日记目录覆盖',
  'settings.dailyFolder.desc': '留空则跟随内置配置（若无配置默认使用 Daily）。',
  'settings.dailyFormat.name': '日期格式覆盖',
  'settings.dailyFormat.desc': 'Moment.js 日期格式。留空则跟随内置配置（默认 YYYY-MM-DD）。',
  'settings.dailyFormat.placeholder': 'YYYY-MM-DD',
  'settings.dailyTemplate.name': '日记模板路径覆盖',
  'settings.dailyTemplate.desc': '新建今日日记时使用的 Markdown 模板路径。',
  'settings.autoCreateDaily.name': '自动创建今日日记',
  'settings.autoCreateDaily.desc': '今日日记不存在时自动创建；关闭则仅弹出提示。',

  'settings.heading.capture': '摘录与模板',
  'settings.sectionHeading.name': '目标章节标题',
  'settings.sectionHeading.desc': '摘录汇总所在的二级标题（默认 Reading Highlights；留空则直接追加到末尾）。',
  'settings.useFrontmatterTitle.name': '优先使用 Frontmatter 标题',
  'settings.useFrontmatterTitle.desc': '三级分组标题优先读取原文的 YAML title 字段，否则使用文件名。',
  'settings.whitelist.name': '源目录白名单',
  'settings.whitelist.desc': '可选限制仅在指定目录内生效（每行或逗号分隔）；留空表示全库任意笔记可用。',
  'settings.whitelist.placeholder': 'Clippings\nArticles',
  'settings.anchorMode.name': '回跳锚点模式',
  'settings.anchorMode.desc': '文本引用模式不往原文写入 ^block-id，支持跨段精准定位；原生 Block ID 模式会在首段末尾写入 ^xxxxxx。',
  'settings.anchorMode.textQuote': '文本引用（不写 Block ID，推荐）',
  'settings.anchorMode.blockId': '原生 Block ID（^xxxxxx）',
  'settings.includeFileLink.name': '附带原生文件双链',
  'settings.includeFileLink.desc': '文本引用模式下在定位链接旁附带 [[文件|标题]]，保留反向链接与关系图谱。',
  'settings.linkAlias.name': '来源链接显示文字',
  'settings.linkAlias.desc': '自定义回跳链接的文字标签；留空则跟随界面语言自动显示。',
  'settings.template.name': '自定义摘录模板',
  'settings.template.desc': '支持变量：{{content}}、{{source_link}}、{{file_link}}、{{excerpt_link}}、{{title}}、{{section}}、{{block_id}}、{{date}}、{{time}}。',
  'settings.template.reset': '恢复默认',
  'settings.template.preview': '实时预览',

  'settings.heading.interaction': '选中悬浮弹窗',
  'settings.popup.name': '开启选中悬浮菜单',
  'settings.popup.desc': '在编辑/实时预览和阅读模式下选中文字后，在选区附近显示快捷摘录菜单。',
  'settings.popupNotePicker.name': '显示「摘录到指定笔记」按钮',
  'settings.popupNotePicker.desc': '在悬浮菜单中提供选择任意笔记写入的入口。',
  'settings.popupHighlightOnly.name': '显示「仅高亮原文」按钮',
  'settings.popupHighlightOnly.desc': '在悬浮菜单中提供仅添加 ==高亮== 而不写入日记的入口。',
};

let localeOverride: Locale | null = null;

export function setLocaleOverride(locale: Locale | null): void {
  localeOverride = locale;
}

export function detectLocale(): Locale {
  if (localeOverride) return localeOverride;
  try {
    const stored = typeof window !== 'undefined' ? window.localStorage?.getItem('language') : null;
    if (stored && stored.toLowerCase().startsWith('zh')) {
      return 'zh';
    }
    if (stored && stored.trim().length > 0) {
      return 'en';
    }
  } catch {
    // Ignore storage access errors in headless test environments.
  }
  try {
    const mLocale = typeof moment?.locale === 'function' ? moment.locale() : '';
    if (mLocale && mLocale.toLowerCase().startsWith('zh')) {
      return 'zh';
    }
  } catch {
    // Fallback to English.
  }
  return 'en';
}

export function t(key: TranslationKey, vars?: Record<string, string>): string {
  const dict = detectLocale() === 'zh' ? ZH : EN;
  let template: string = dict[key] ?? EN[key];
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      template = template.replaceAll(`{${k}}`, v);
    }
  }
  return template;
}
