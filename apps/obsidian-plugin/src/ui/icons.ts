import { addIcon } from 'obsidian';

export const MARGIN_ICON_ID = 'margin-jian';

/**
 * Monochrome currentColor SVG inspired by the Margin (笺) vermilion seal emblem:
 * rounded seal border, vertical left margin rule, and geometric strokes of 笺.
 * Designed for Obsidian's 100x100 icon coordinate space so it adapts to all themes.
 */
const MARGIN_SEAL_SVG = `
<rect x="8" y="8" width="84" height="84" rx="12" fill="none" stroke="currentColor" stroke-width="6.5"/>
<line x1="25" y1="10" x2="25" y2="90" stroke="currentColor" stroke-width="5.5"/>
<path d="M43 21 L35 35 M40 28 H54 M44 28 L49 36" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M68 21 L60 35 M65 28 H81 M70 28 L75 36" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M37 49 L77 45 M35 63 L79 59 M37 78 Q58 75 74 63" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M54 39 C56 60 64 76 77 81 C80 82 82 78 82 73" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
<line x1="65" y1="38" x2="72" y2="43" stroke="currentColor" stroke-width="5.2" stroke-linecap="round"/>
`.trim();

export function registerMarginIcons(): void {
  addIcon(MARGIN_ICON_ID, MARGIN_SEAL_SVG);
}
