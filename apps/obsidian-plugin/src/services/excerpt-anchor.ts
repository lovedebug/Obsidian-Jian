export interface TextQuoteSelector {
  type: 'TextQuoteSelector';
  exact: string;
  prefix?: string;
  suffix?: string;
}

interface TextSegment {
  node: Text;
  start: number;
  end: number;
  rawOffsets: number[];
}

interface IndexedProse {
  text: string;
  segments: TextSegment[];
}

const CONTEXT_CHARS = 32;
const HIGHLIGHT_NAME = 'jian-excerpt-target';

const SKIP_SELECTOR =
  'script, style, noscript, .frontmatter-container, .metadata-container, .collapse-indicator, .copy-code-button, .edit-block-button, [hidden], [aria-hidden="true"]';

const BLOCK_TAGS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DETAILS', 'DIV', 'DL', 'DT',
  'FIGCAPTION', 'FIGURE', 'FOOTER', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER',
  'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TBODY', 'TD',
  'TFOOT', 'TH', 'THEAD', 'TR', 'UL',
]);

function normalizeWhitespace(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

function isHtmlElement(node: Node): node is HTMLElement {
  return node.nodeType === Node.ELEMENT_NODE;
}

function isHiddenNode(node: Node, root: HTMLElement): boolean {
  let el: HTMLElement | null = isHtmlElement(node) ? node : node.parentElement;
  while (el && el !== root) {
    if (el.matches(SKIP_SELECTOR)) return true;
    el = el.parentElement;
  }
  return false;
}

function nearestBlockAncestor(node: Node, root: HTMLElement): HTMLElement {
  let el: HTMLElement | null = isHtmlElement(node) ? node : node.parentElement;
  while (el && el !== root) {
    if (BLOCK_TAGS.has(el.tagName)) return el;
    el = el.parentElement;
  }
  return root;
}

function indexProse(root: HTMLElement): IndexedProse {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const segments: TextSegment[] = [];
  let text = '';
  let lastBlock: HTMLElement | null = null;
  let pendingSpace = false;

  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    if (!isHiddenNode(textNode, root)) {
      const block = nearestBlockAncestor(textNode, root);
      if (lastBlock && block !== lastBlock && text.length > 0) {
        pendingSpace = true;
      }
      lastBlock = block;

      const raw = textNode.data;
      let segStart = -1;
      const rawOffsets: number[] = [];

      for (let i = 0; i < raw.length; i++) {
        const ch = raw[i];
        if (/\s/.test(ch)) {
          if (text.length > 0) {
            pendingSpace = true;
          }
          continue;
        }
        if (pendingSpace && text.length > 0) {
          text += ' ';
          if (segStart >= 0) {
            rawOffsets.push(i);
          }
          pendingSpace = false;
        }
        if (segStart < 0) {
          segStart = text.length;
        }
        text += ch;
        rawOffsets.push(i);
      }

      if (segStart >= 0 && text.length > segStart) {
        segments.push({
          node: textNode,
          start: segStart,
          end: text.length,
          rawOffsets,
        });
      }
    }
    current = walker.nextNode();
  }

  return { text, segments };
}

function domBoundaryToIndexedOffset(
  indexed: IndexedProse,
  root: HTMLElement,
  container: Node,
  offset: number,
  isEnd: boolean,
): number | undefined {
  const probe = root.ownerDocument.createRange();
  try {
    probe.setStart(container, offset);
    probe.collapse(true);
  } catch {
    return undefined;
  }

  for (const seg of indexed.segments) {
    if (seg.node === container) {
      for (let i = 0; i < seg.rawOffsets.length; i++) {
        if (seg.rawOffsets[i] >= offset) {
          return seg.start + i;
        }
      }
      return seg.end;
    }

    const cmpStart = probe.comparePoint(seg.node, 0);
    if (cmpStart >= 0) {
      // seg starts at or after probe
      return seg.start;
    }
    const cmpEnd = probe.comparePoint(seg.node, seg.node.data.length);
    if (cmpEnd >= 0) {
      return isEnd ? seg.end : seg.start;
    }
  }

  return indexed.text.length;
}

function indexedOffsetToDomPoint(
  indexed: IndexedProse,
  pos: number,
  isEnd: boolean,
): { node: Text; offset: number } | undefined {
  for (const seg of indexed.segments) {
    if (!isEnd && pos >= seg.start && pos < seg.end) {
      const idx = pos - seg.start;
      return { node: seg.node, offset: seg.rawOffsets[idx] };
    }
    if (isEnd && pos > seg.start && pos <= seg.end) {
      const idx = pos - seg.start - 1;
      return { node: seg.node, offset: Math.min(seg.node.data.length, seg.rawOffsets[idx] + 1) };
    }
  }
  return undefined;
}

/** Captures a W3C TextQuoteSelector from a live DOM Range inside a rendered container. */
export function captureTextQuoteFromDom(
  root: HTMLElement | null | undefined,
  range: Range | undefined,
): TextQuoteSelector | undefined {
  if (!root || !range || range.collapsed) return undefined;
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
    return undefined;
  }

  const indexed = indexProse(root);
  if (!indexed.text) return undefined;

  const rawStart = domBoundaryToIndexedOffset(
    indexed,
    root,
    range.startContainer,
    range.startOffset,
    false,
  );
  const rawEnd = domBoundaryToIndexedOffset(
    indexed,
    root,
    range.endContainer,
    range.endOffset,
    true,
  );

  if (rawStart === undefined || rawEnd === undefined || rawStart >= rawEnd) {
    return undefined;
  }

  let start = rawStart;
  let end = rawEnd;
  while (start < end && indexed.text[start] === ' ') start++;
  while (end > start && indexed.text[end - 1] === ' ') end--;
  if (start >= end) return undefined;

  const exact = indexed.text.slice(start, end);
  if (!exact.trim()) return undefined;

  const prefix = indexed.text.slice(Math.max(0, start - CONTEXT_CHARS), start);
  const suffix = indexed.text.slice(end, Math.min(indexed.text.length, end + CONTEXT_CHARS));

  return {
    type: 'TextQuoteSelector',
    exact,
    ...(prefix ? { prefix } : {}),
    ...(suffix ? { suffix } : {}),
  };
}

/** Validates and parses a JSON-encoded TextQuoteSelector from an obsidian://margin URI. */
export function parseTextQuote(raw: string | null | undefined): TextQuoteSelector | undefined {
  if (!raw) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
    const obj = parsed as Record<string, unknown>;
    if (obj.type !== 'TextQuoteSelector') return undefined;
    if (typeof obj.exact !== 'string' || !obj.exact.trim()) return undefined;
    if (obj.prefix !== undefined && typeof obj.prefix !== 'string') return undefined;
    if (obj.suffix !== undefined && typeof obj.suffix !== 'string') return undefined;
    return {
      type: 'TextQuoteSelector',
      exact: obj.exact,
      ...(typeof obj.prefix === 'string' && obj.prefix ? { prefix: obj.prefix } : {}),
      ...(typeof obj.suffix === 'string' && obj.suffix ? { suffix: obj.suffix } : {}),
    };
  } catch {
    return undefined;
  }
}

function commonSuffixLength(haystack: string, needle: string): number {
  const h = haystack.trimEnd();
  const n = needle.trimEnd();
  let count = 0;
  let hi = h.length - 1;
  let ni = n.length - 1;
  while (hi >= 0 && ni >= 0 && h[hi] === n[ni]) {
    count++;
    hi--;
    ni--;
  }
  return count;
}

function commonPrefixLength(haystack: string, needle: string): number {
  const h = haystack.trimStart();
  const n = needle.trimStart();
  let count = 0;
  const limit = Math.min(h.length, n.length);
  while (count < limit && h[count] === n[count]) {
    count++;
  }
  return count;
}

/** Resolves a W3C TextQuoteSelector to a live DOM Range inside a rendered Markdown container. */
export function resolveTextQuoteInDom(
  root: HTMLElement | null | undefined,
  selector: TextQuoteSelector | undefined,
): Range | undefined {
  if (!root || !selector) return undefined;
  const exact = normalizeWhitespace(selector.exact);
  if (!exact) return undefined;

  const indexed = indexProse(root);
  if (!indexed.text) return undefined;

  const matches: number[] = [];
  let cursor = 0;
  while (cursor <= indexed.text.length - exact.length) {
    const idx = indexed.text.indexOf(exact, cursor);
    if (idx < 0) break;
    matches.push(idx);
    cursor = idx + 1;
  }

  if (matches.length === 0) return undefined;

  let chosen = matches[0];
  if (matches.length > 1) {
    const prefix = selector.prefix ? normalizeWhitespace(selector.prefix) : '';
    const suffix = selector.suffix ? normalizeWhitespace(selector.suffix) : '';
    if (!prefix && !suffix) return undefined;

    const scored = matches
      .map((start) => ({
        start,
        score:
          commonSuffixLength(indexed.text.slice(0, start), prefix) +
          commonPrefixLength(indexed.text.slice(start + exact.length), suffix),
      }))
      .sort((a, b) => b.score - a.score);

    if (scored[0].score === 0) return undefined;
    if (scored.length > 1 && scored[0].score === scored[1].score) return undefined;
    chosen = scored[0].start;
  }

  const startPt = indexedOffsetToDomPoint(indexed, chosen, false);
  const endPt = indexedOffsetToDomPoint(indexed, chosen + exact.length, true);
  if (!startPt || !endPt) return undefined;

  const range = root.ownerDocument.createRange();
  range.setStart(startPt.node, startPt.offset);
  range.setEnd(endPt.node, endPt.offset);
  return range;
}

let activeClearTimer: number | null = null;

export function clearReadingViewHighlight(doc: Document): void {
  const win = doc.defaultView;
  if (activeClearTimer !== null && win) {
    win.clearTimeout(activeClearTimer);
    activeClearTimer = null;
  }
  const cssWithHighlights = win?.CSS as { highlights?: Map<string, unknown> } | undefined;
  cssWithHighlights?.highlights?.delete(HIGHLIGHT_NAME);
}

/**
 * Scrolls to and visually flashes a resolved TextQuoteSelector inside Obsidian's Reading View
 * using the CSS Custom Highlight API (non-destructive, works cleanly across paragraphs).
 */
export function highlightTextQuoteInDom(
  root: HTMLElement,
  scroller: HTMLElement | null,
  selector: TextQuoteSelector,
): boolean {
  const range = resolveTextQuoteInDom(root, selector);
  if (!range) return false;

  const doc = root.ownerDocument;
  const win = doc.defaultView;
  clearReadingViewHighlight(doc);

  const rect = range.getBoundingClientRect();
  if (scroller && rect.height >= 0) {
    const scrollerRect = scroller.getBoundingClientRect();
    const targetTop = Math.max(
      0,
      scroller.scrollTop + rect.top - scrollerRect.top - Math.round(scroller.clientHeight * 0.28),
    );
    scroller.scrollTo({ top: targetTop, behavior: 'smooth' });
  } else {
    const startEl = isHtmlElement(range.startContainer)
      ? range.startContainer
      : range.startContainer.parentElement;
    startEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  const cssWithHighlights = win?.CSS as { highlights?: Map<string, unknown> } | undefined;
  const HighlightCtor = (win as unknown as { Highlight?: new (r: Range) => unknown } | undefined)
    ?.Highlight;

  if (cssWithHighlights?.highlights && HighlightCtor) {
    cssWithHighlights.highlights.set(HIGHLIGHT_NAME, new HighlightCtor(range));
    if (win) {
      activeClearTimer = win.setTimeout(() => {
        cssWithHighlights.highlights?.delete(HIGHLIGHT_NAME);
        activeClearTimer = null;
      }, 4500);
    }
    return true;
  }

  // Fallback for older WebViews without CSS Custom Highlight API: select the range momentarily.
  const selection = doc.getSelection();
  if (selection) {
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  }

  return false;
}
