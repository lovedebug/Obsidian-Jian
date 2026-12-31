import type { Locale } from '../services/i18n';

export interface ReleaseNoteEntry {
  version: string;
  date: string;
  highlights: Record<Locale, string[]>;
}

/**
 * Curated bilingual release notes shown once inside Obsidian after updating Jian (笺).
 * Keep the top entry synchronized with `manifest.json` and `CHANGELOG.md`.
 */
export const RELEASE_NOTES: ReleaseNoteEntry[] = [
  {
    version: '2.0.2',
    date: '2026-12-31',
    highlights: {
      en: [
        'Improved popout window compatibility using activeDocument, Obsidian createSpan/createDiv helpers, and cross-window-safe DOM checks.',
        'Resolved all remaining Obsidian Community Directory ESLint warnings and enabled strict zero-warning checks for both TypeScript and CSS.',
      ],
      zh: [
        '全面增强独立弹出窗口（Popout Window）兼容性：统一使用 activeDocument、Obsidian 原生 createSpan/createDiv 与跨窗口安全 DOM 检测。',
        '清零全部 Obsidian 官方审核 ESLint 告警，并对 TypeScript 与 CSS 开启严格零警告检查。',
      ],
    },
  },
  {
    version: '2.0.1',
    date: '2026-12-31',
    highlights: {
      en: [
        'Updated README and Chinese README with a complete guide to all Jian 2.0 features, templates, and annotation workflows.',
        'Adopted official Obsidian Stylelint rules (stylelint-config-obsidianmd) and resolved all CSS warnings and !important overrides for cleaner theme compatibility.',
      ],
      zh: [
        '全面更新中英文 README，完整呈现 Jian 2.0 的跨段摘录、批注卡片、桌面浮层与移动端原生编辑等全部功能。',
        '接入 Obsidian 官方 CSS 规范检查（stylelint-config-obsidianmd），清零所有 CSS 兼容性警告与 !important 覆盖，提升多主题兼容性。',
      ],
    },
  },
  {
    version: '2.0.0',
    date: '2026-12-31',
    highlights: {
      en: [
        'New Local-First Annotations: Attach multiple Markdown notes (paragraphs, lists, code blocks) to any highlight, stored cleanly in Annotations/<Note>.jian.md as one-highlight-per-Callout cards with two-way jump-back links.',
        'Draggable Desktop Thread Popover & Native Mobile Editing: Click any badge beside a highlight or excerpt to view, edit, or delete notes inline on desktop, or jump directly into Obsidian\'s native editor on mobile.',
        'Redesigned Excerpt Templates & Badge Styles: 3 built-in excerpt presets (Minimal inline, Blockquote, Callout card with {{section_link}}), 3 badge styles, and a [Preview | Source] live preview in Settings.',
        'Performance: Single-pass Rust/WASM batch relocation cuts long-note indexing overhead; native CodeMirror 6 inline widget badges eliminate scroll jitter, fullscreen drift, and text overlap; incremental in-memory indexing avoids redundant disk reads.',
        'Migration Note: Pre-release test *.jian.md files use an older draft format and should be recreated; all V1 excerpt links remain fully compatible.',
      ],
      zh: [
        '全新本地优先批注系统：支持为任意单段或跨段高亮添加多条 Markdown 批注（多段落、列表、代码块），以「一高亮一原生 Callout 卡片」无注释排版存入 Annotations/<笔记名>.jian.md，支持原文与批注双向一键跳转。',
        '桌面端可拖动批注浮层 + 移动端原生编辑：点击高亮或摘录旁的批注微标即可原地查看、新增、编辑与删除全部批注；手机端新建批注直连 Obsidian 原生编辑器；右键菜单新增「添加批注」及「取消高亮并删除批注」。',
        '全新摘录模板与设置预览：内置 3 套即用预设（极简行尾、引用块、Callout 卡片 + {{section_link}}）与 3 种批注微标样式，设置页新增「预览 / 源码」实时真实渲染切换。',
        '性能优化：Rust/WASM 单次扫描批量选段重定位大幅降低长文重定位与建索引开销；改用 CodeMirror 6 原生行内 Widget 渲染批注微标，彻底消除滚动重排、全屏漂移与遮挡文字；纯内存增量索引减少重复磁盘读取。',
        '格式提示：正式版 *.jian.md 已定型为无注释 Callout 卡片格式，早期内测生成的 *.jian.md 建议清理重建；V1 已有日记/笔记摘录链接完全兼容。',
      ],
    },
  },
  {
    version: '0.1.5',
    date: '2026-12-24',
    highlights: {
      en: [
        'Added (笺) to the plugin listing description for easier bilingual discovery in Obsidian Community Plugins.',
        'Added a brief introduction to the cultural meaning of Jian (笺) in the README.',
      ],
      zh: [
        '在插件商店简介末尾加入「(笺)」，方便中文用户在 Obsidian 插件市场直接搜索发现。',
        '在中英文 README 中补充了「笺」名称由来的简介。',
      ],
    },
  },
  {
    version: '0.1.4',
    date: '2026-12-24',
    highlights: {
      en: [
        'Switched WebAssembly initialization to WebAssembly.compile + initSync so the bundle contains zero network request calls.',
        'Documented the open-source Rust/WASM module and offline-only privacy guarantee in the README.',
      ],
      zh: [
        '改用 WebAssembly.compile + initSync 初始化内联核心，彻底移除未使用的网络加载兜底代码，实现真正 0 网络调用。',
        '在中英文 README 中补充了开源 Rust/WASM 模块来源与纯本地隐私说明。',
      ],
    },
  },
  {
    version: '0.1.3',
    date: '2026-12-24',
    highlights: {
      en: [
        'Removed auto-generated eslint-disable headers from committed WebAssembly type declarations for clean Obsidian Community Directory compliance.',
      ],
      zh: [
        '移除 WebAssembly 类型声明文件中自动生成的 eslint-disable 注释，彻底消除 Obsidian 官方插件审核扫描错误。',
      ],
    },
  },
  {
    version: '0.1.2',
    date: '2026-12-24',
    highlights: {
      en: [
        'Committed prebuilt WebAssembly bindings so Obsidian Community Directory scanners resolve full TypeScript types and verify reproducible main.js builds.',
        'Replaced deprecated .instanceOf(HTMLElement) checks with cross-window-safe nodeType checks for zero lint warnings.',
      ],
      zh: [
        '纳入预编译的 WebAssembly 绑定文件，使 Obsidian 官方审核扫描器可解析完整 TypeScript 类型并实现 main.js 字节级可复现构建校验。',
        '将已弃用的 .instanceOf(HTMLElement) 替换为跨窗口安全的 nodeType 检查，全面清零扫描警告。',
      ],
    },
  },
  {
    version: '0.1.1',
    date: '2026-12-24',
    highlights: {
      en: [
        'Adopted Obsidian 1.13+ declarative settings with native file/folder pickers and global Settings Search support.',
        'Updated minAppVersion to 1.13.0 and aligned all APIs with the latest Obsidian guidelines.',
        'Improved cross-window DOM safety and added GitHub build provenance attestations to releases.',
      ],
      zh: [
        '升级至 Obsidian 1.13+ 新版声明式设置接口，配备原生文件/目录选择器，所有设置项均支持 Obsidian 全局设置搜索。',
        '同步升级最低兼容版本至 1.13.0，全面适配新版官方 API 规范。',
        '增强多窗口 DOM 类型安全，并为自动发版产物加入 GitHub 构建溯源签名。',
      ],
    },
  },
  {
    version: '0.1.0',
    date: '2026-12-24',
    highlights: {
      en: [
        'One-action cross-paragraph highlight & capture powered by an inlined Rust/WebAssembly core.',
        'Works in both Editing / Live Preview and Reading View via Command Palette, right-click menu, or the compact 2-row highlight popover.',
        'Clean source notes by default: writes ==highlight== only (no ^block-id clutter) while preserving native [[file]] backlinks and exact obsidian://jian jump-back.',
        'Smart Daily Note integration plus a configurable Default Target Note with an inline quick-switch button.',
        'Customizable excerpt template with automatic multi-paragraph indentation and live preview in Settings.',
        'Custom Jian (笺) seal icon and automatic "What\'s new" popup on future updates.',
      ],
      zh: [
        '基于内联 Rust/WebAssembly 核心引擎，实现跨段落一键高亮与摘录，桌面端与移动端通用。',
        '同时支持编辑/实时预览与阅读模式，可通过命令面板（推荐绑定 Ctrl+Shift+H）、右键菜单或「仅高亮触发」2 行快捷弹框操作。',
        '默认保持原文整洁：仅写入 ==高亮==（不生成 ^block-id），同时保留原生 [[文件]] 反向链接与 obsidian://jian 跨段精准回跳。',
        '自动跟随 Obsidian 内置日记设置，并支持设置「默认目标笔记」一键写入与行内临时切换笔记。',
        '支持自定义摘录模板、多段落自动续行缩进，并在设置页提供实时预览。',
        '全新「笺」印章风格图标，并支持版本更新后自动弹出更新记录。',
      ],
    },
  },
];

export function getReleaseNoteForVersion(version: string): ReleaseNoteEntry | undefined {
  return RELEASE_NOTES.find((entry) => entry.version === version) ?? RELEASE_NOTES[0];
}
