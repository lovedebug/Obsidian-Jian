import { getLanguage, moment } from 'obsidian';

export type Locale = 'en' | 'zh';

const EN = {
  'command.captureDaily': 'Capture highlight to daily note',
  'command.captureNote': 'Capture highlight to note',
  'command.highlightOnly': 'Highlight selection',
  'command.showReleaseNotes': 'Show release notes',

  'menu.captureDaily': 'Capture to daily note',
  'menu.captureDefaultNote': 'Capture to: {name}',
  'menu.captureNote': 'Capture to note',
  'menu.chooseOtherNote': 'Choose another note',
  'menu.highlightOnly': 'Highlight only',

  'popover.title': 'Capture',
  'popover.dailyNote': 'Daily note',
  'popover.chooseNote': 'Choose note',
  'popover.pinDefault': 'Set default note',
  'popover.switchNote': 'Capture to another note',

  'link.locate': 'Locate',
  'link.source': 'Source',

  'modal.pickNotePlaceholder': 'Select a target note',

  'release.title': 'What\'s new in Jian v{version}',
  'release.subtitle': 'Capture thoughts. Preserve context.',
  'release.fullChangelog': 'View on GitHub',
  'release.gotIt': 'Got it',

  'notice.capturedTo': 'Captured highlight to {name}.',
  'notice.alreadyCaptured': 'Highlight already captured in {name}.',
  'notice.highlightedOnly': 'Highlighted selection.',
  'notice.alreadyHighlighted': 'Selection is already highlighted.',
  'notice.emptySelection': 'Please select text to capture.',
  'notice.insideFrontmatter': 'Cannot highlight or capture inside frontmatter.',
  'notice.insideCodeBlock': 'Cannot highlight inside a code block.',
  'notice.folderNotAllowed': 'Current note is outside the configured source folders.',
  'notice.sameFileBlocked': 'Cannot capture a note into itself.',
  'notice.defaultNoteSet': 'Default target note set to {name}.',
  'notice.defaultNoteMissing': 'Default target note not found: {path}',
  'notice.dailyNoteMissing': 'Daily note does not exist and auto-create is disabled: {path}',
  'notice.cannotLocateInSource': 'Could not match selection back to Markdown source.',
  'notice.captureFailed': 'Capture failed: {reason}',
  'notice.sourceNotFound': 'Source note not found: {path}',
  'notice.excerptNotLocated': 'Opened source note, but the exact excerpt could not be located.',
  'notice.hotkeysHint': 'Open Settings -> Hotkeys and search for "Jian" to bind Ctrl+Shift+H.',

  'settings.banner.title': 'Jian · 笺',
  'settings.banner.subtitle': 'Capture thoughts. Preserve context.',
  'settings.banner.changelogTooltip': 'View release notes',

  'settings.heading.general': 'General',
  'settings.hotkey.name': 'Shortcut key',
  'settings.hotkey.desc': 'Bind Ctrl+Shift+H (or Cmd+Shift+H) to "Capture highlight to daily note" or "Highlight selection".',
  'settings.hotkey.button': 'Open hotkeys',
  'settings.popup.name': 'Highlight action popover',
  'settings.popup.desc': 'Show a compact 2-row capture popover after highlighting text or when right-clicking an existing highlight.',
  'settings.defaultNote.name': 'Default target note',
  'settings.defaultNote.desc': 'Optional note for 1-click capture in the popover. Leave empty to pick a note each time.',
  'settings.defaultNote.empty': 'Not set',
  'settings.defaultNote.choose': 'Choose',
  'settings.defaultNote.clear': 'Clear',
  'settings.autoCreateDaily.name': 'Auto-create daily note',
  'settings.autoCreateDaily.desc': 'Create today\'s daily note automatically using your Obsidian daily notes settings if it does not exist.',
  'settings.sectionHeading.name': 'Target heading',
  'settings.sectionHeading.desc': 'Section heading where highlights are grouped in the target note (leave empty to append at the end).',
  'settings.template.name': 'Excerpt format',
  'settings.template.desc': 'Customize how each highlight is written. Supports {{content}}, {{source_link}}, {{title}}, {{section}}, {{date}}, {{time}}.',
  'settings.template.reset': 'Reset default',
  'settings.template.preview': 'Preview',
  'settings.template.previewTitle': 'AI Agent Architecture',
  'settings.template.previewSection': 'Core Tools',
  'settings.template.previewContent': 'The ability to use tools effectively is a fundamental characteristic.\n\nTool orchestration enables multi-step autonomy.',

  'settings.advanced.summary': 'Advanced settings',
  'settings.dailyFolder.name': 'Daily note folder override',
  'settings.dailyFolder.desc': 'Leave empty to follow Obsidian\'s built-in daily notes folder (defaults to Daily).',
  'settings.dailyFormat.name': 'Daily note date format override',
  'settings.dailyFormat.desc': 'Leave empty to follow Obsidian\'s built-in format (defaults to YYYY-MM-DD).',
  'settings.dailyFormat.placeholder': 'YYYY-MM-DD',
  'settings.dailyTemplate.name': 'Daily note template override',
  'settings.dailyTemplate.desc': 'Leave empty to follow Obsidian\'s built-in daily note template.',
  'settings.anchorMode.name': 'Jump-back link style',
  'settings.anchorMode.desc': 'Clean highlight keeps source notes free of ^block-id and jumps across multiple paragraphs. Block ID appends ^xxxxxx to the first paragraph.',
  'settings.anchorMode.textQuote': 'Clean highlight + exact jump (recommended)',
  'settings.anchorMode.blockId': 'Native block ID (^xxxxxx)',
  'settings.includeFileLink.name': 'Include native [[file]] backlink',
  'settings.includeFileLink.desc': 'Add a standard wikilink beside the jump link so backlinks and graph view stay connected.',
  'settings.linkAlias.name': 'Jump link label',
  'settings.linkAlias.desc': 'Custom text for the jump-back link (leave empty to follow UI language).',
  'settings.useFrontmatterTitle.name': 'Use note "title" property',
  'settings.useFrontmatterTitle.desc': 'Prefer the note\'s YAML title property over its file name as the group heading.',
  'settings.whitelist.name': 'Only enable in folders',
  'settings.whitelist.desc': 'Optional folder restriction (one per line or comma-separated). Leave empty to work in all notes.',
  'settings.whitelist.placeholder': 'Clippings\nArticles',
  'settings.releaseNotes.name': 'Show release notes after updates',
  'settings.releaseNotes.desc': 'Display a brief summary of what changed once after Jian updates.',
  'settings.releaseNotes.button': 'View release notes',
} as const;

export type TranslationKey = keyof typeof EN;

const ZH: Record<TranslationKey, string> = {
  'command.captureDaily': '高亮并摘录到今日日记',
  'command.captureNote': '高亮并摘录到指定笔记',
  'command.highlightOnly': '仅高亮选中内容',
  'command.showReleaseNotes': '查看更新记录',

  'menu.captureDaily': '摘录到今日日记',
  'menu.captureDefaultNote': '摘录到：{name}',
  'menu.captureNote': '摘录到指定笔记',
  'menu.chooseOtherNote': '选择其他笔记',
  'menu.highlightOnly': '仅高亮原文',

  'popover.title': '摘录',
  'popover.dailyNote': '今日日记',
  'popover.chooseNote': '指定笔记',
  'popover.pinDefault': '设为默认笔记',
  'popover.switchNote': '摘录到其他笔记',

  'link.locate': '定位原文',
  'link.source': '原文',

  'modal.pickNotePlaceholder': '选择目标笔记',

  'release.title': '笺（Jian）v{version} 更新记录',
  'release.subtitle': '留存灵感，保留出处。',
  'release.fullChangelog': '在 GitHub 查看完整记录',
  'release.gotIt': '知道了',

  'notice.capturedTo': '已摘录到 {name}。',
  'notice.alreadyCaptured': '该段内容已在 {name} 中摘录过。',
  'notice.highlightedOnly': '已高亮选中内容。',
  'notice.alreadyHighlighted': '选中内容已经处于高亮状态。',
  'notice.emptySelection': '请先选中要摘录的文字。',
  'notice.insideFrontmatter': '不支持在 Frontmatter 属性区内高亮或摘录。',
  'notice.insideCodeBlock': '不支持在代码块内高亮或摘录。',
  'notice.folderNotAllowed': '当前笔记不在已配置的允许摘录目录内。',
  'notice.sameFileBlocked': '不能将笔记摘录到它自身。',
  'notice.defaultNoteSet': '已将默认目标笔记设为 {name}。',
  'notice.defaultNoteMissing': '未找到默认目标笔记：{path}',
  'notice.dailyNoteMissing': '今日日记不存在，且未开启自动创建：{path}',
  'notice.cannotLocateInSource': '无法将阅读视图选区精确匹配回 Markdown 原文。',
  'notice.captureFailed': '摘录失败：{reason}',
  'notice.sourceNotFound': '未找到原文笔记：{path}',
  'notice.excerptNotLocated': '已打开原文，但未能定位到精确摘录片段。',
  'notice.hotkeysHint': '请在「设置 → 快捷键」中搜索 Jian，为摘录命令绑定 Ctrl+Shift+H。',

  'settings.banner.title': 'Jian · 笺',
  'settings.banner.subtitle': '留存灵感，保留出处。',
  'settings.banner.changelogTooltip': '查看更新记录',

  'settings.heading.general': '常用设置',
  'settings.hotkey.name': '快捷键',
  'settings.hotkey.desc': '可为「高亮并摘录到今日日记」或「仅高亮选中内容」绑定 Ctrl+Shift+H（macOS 为 Cmd+Shift+H）。',
  'settings.hotkey.button': '打开快捷键设置',
  'settings.popup.name': '高亮快捷弹框',
  'settings.popup.desc': '在执行高亮后或右击已有高亮时弹出精简 2 行摘录菜单（普通划选和左键编辑不打扰）。',
  'settings.defaultNote.name': '默认目标笔记',
  'settings.defaultNote.desc': '设置后，弹框直接显示一键写入该笔记（右侧仍可临时换笔记）；留空则每次选择。',
  'settings.defaultNote.empty': '未设置',
  'settings.defaultNote.choose': '选择笔记',
  'settings.defaultNote.clear': '清除',
  'settings.autoCreateDaily.name': '自动创建今日日记',
  'settings.autoCreateDaily.desc': '今日日记不存在时自动按 Obsidian 内置日记设置创建；关闭则仅提醒。',
  'settings.sectionHeading.name': '摘录归档标题',
  'settings.sectionHeading.desc': '目标笔记中汇总摘录的二级标题（默认 Reading Highlights，留空则追加到末尾）。',
  'settings.template.name': '摘录排版模板',
  'settings.template.desc': '自定义每条摘录的写入格式，支持 {{content}}、{{source_link}}、{{title}}、{{section}}、{{date}}、{{time}}。',
  'settings.template.reset': '恢复默认',
  'settings.template.preview': '效果预览',
  'settings.template.previewTitle': 'AI 智能体架构笔记',
  'settings.template.previewSection': '核心能力',
  'settings.template.previewContent': '高效使用工具的能力，是自主智能体的核心特征。\n\n多步骤编排让知识整理形成真正的闭环。',

  'settings.advanced.summary': '高级设置',
  'settings.dailyFolder.name': '自定义日记目录',
  'settings.dailyFolder.desc': '留空则自动跟随 Obsidian 内置「日记」目录（默认 Daily）。',
  'settings.dailyFormat.name': '自定义日记日期格式',
  'settings.dailyFormat.desc': '留空则自动跟随内置格式（默认 YYYY-MM-DD）。',
  'settings.dailyFormat.placeholder': 'YYYY-MM-DD',
  'settings.dailyTemplate.name': '自定义日记模板路径',
  'settings.dailyTemplate.desc': '留空则自动跟随内置日记模板。',
  'settings.anchorMode.name': '回跳链接方式',
  'settings.anchorMode.desc': '纯净高亮模式不往原文写 ^block-id 且支持跨段精确定位；原生 Block ID 模式会在首段末尾附加 ^xxxxxx。',
  'settings.anchorMode.textQuote': '纯净高亮 + 跨段精准定位（推荐）',
  'settings.anchorMode.blockId': '原生 Block ID（^xxxxxx）',
  'settings.includeFileLink.name': '附带原生 [[文件]] 双向链接',
  'settings.includeFileLink.desc': '在定位链接旁保留标准双链，确保反向链接和关系图谱正常关联。',
  'settings.linkAlias.name': '回跳链接文字',
  'settings.linkAlias.desc': '自定义定位链接显示的名称（留空自动跟随界面语言）。',
  'settings.useFrontmatterTitle.name': '优先使用笔记 title 属性',
  'settings.useFrontmatterTitle.desc': '分组小标题优先读取原文属性中的 title 字段，否则使用文件名。',
  'settings.whitelist.name': '限定生效目录',
  'settings.whitelist.desc': '可选限制仅在指定目录内启用（每行或逗号分隔），留空表示全库生效。',
  'settings.whitelist.placeholder': 'Clippings\nArticles',
  'settings.releaseNotes.name': '版本更新后弹出更新记录',
  'settings.releaseNotes.desc': '插件升级到新版本后自动显示一次更新摘要。',
  'settings.releaseNotes.button': '查看更新记录',
};

let localeOverride: Locale | null = null;

export function setLocaleOverride(locale: Locale | null): void {
  localeOverride = locale;
}

export function detectLocale(): Locale {
  if (localeOverride) return localeOverride;
  try {
    if (typeof getLanguage === 'function') {
      const lang = getLanguage();
      if (lang) {
        return lang.toLowerCase().startsWith('zh') ? 'zh' : 'en';
      }
    }
  } catch {
    // Fallback for older Obsidian versions without getLanguage().
  }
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
