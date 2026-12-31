import { MarkdownPostProcessor, MarkdownView, setIcon } from 'obsidian';

import { AnnotationIndex } from '../services/annotation-index';
import { t } from '../services/i18n';
import { parseJianUriWasm } from '../services/wasm-bridge';
import { AnnotationBadgeStyle } from '../settings/types';

export interface BadgeClickHandler {
  (sourcePath: string, sid: string): void;
}

let lastClickedBadgeRect: DOMRect | null = null;

/** Returns and clears the viewport rect of the most recently clicked annotation badge. */
export function consumeLastClickedBadgeRect(): DOMRect | null {
  const rect = lastClickedBadgeRect;
  lastClickedBadgeRect = null;
  return rect;
}

const boundScrollers = new WeakSet<HTMLElement>();

/**
 * Reading View post-processor that injects annotation badges after
 * annotated `<mark>` spans (source notes) and `obsidian://jian?...sid=...` links (excerpt notes).
 */
export function createReadingAnnotationPostProcessor(
  index: AnnotationIndex,
  onClick: BadgeClickHandler,
  getBadgeStyle: () => AnnotationBadgeStyle = () => 'pill',
): MarkdownPostProcessor {
  return (el, ctx) => {
    const sourcePath = ctx.sourcePath;
    if (!sourcePath) return;
    if (sourcePath.toLowerCase().endsWith('.jian.md')) {
      el.closest('.markdown-preview-view')?.classList.add('jian-annotation-doc');
      return;
    }

    // 1. Source note: annotate `<mark>` elements matching indexed SelectionGroups
    const doc = index.getBySourcePath(sourcePath);
    if (doc && doc.groups.length > 0) {
      const marks = el.querySelectorAll('mark');
      for (const mark of Array.from(marks)) {
        if (mark.nextElementSibling?.classList.contains('jian-ann-badge')) continue;
        const text = normalizeInlineText(mark.textContent ?? '');
        if (!text) continue;
        const matched = doc.groups.find(
          (g) => g.notes.length > 0 && normalizeInlineText(g.exact).includes(text),
        );
        if (matched) {
          const badge = createDomBadge(
            matched.notes.length,
            sourcePath,
            matched.sid,
            onClick,
            getBadgeStyle(),
          );
          mark.insertAdjacentElement('afterend', badge);
        }
      }
    }

    // 2. Excerpt note: attach badges to `obsidian://jian?...` links carrying `sid` / `eid`
    const links = el.querySelectorAll<HTMLAnchorElement>('a[href^="obsidian://jian?"]');
    for (const link of Array.from(links)) {
      if (link.nextElementSibling?.classList.contains('jian-ann-badge')) continue;
      const href = link.getAttribute('href');
      if (!href) continue;
      void parseJianUriWasm(href).then((parsed) => {
        if (!parsed || !link.isConnected) return;
        if (link.nextElementSibling?.classList.contains('jian-ann-badge')) return;
        let targetSource = parsed.file;
        let targetSid = parsed.sid;
        if (!targetSid && parsed.eid) {
          const byEid = index.getByEid(parsed.eid);
          if (byEid.length === 1) {
            targetSource = byEid[0].sourcePath;
            targetSid = byEid[0].sid;
          }
        }
        if (!targetSid) return;
        const group = index.getGroupBySid(targetSource, targetSid);
        if (!group || group.notes.length === 0) return;
        const badge = createDomBadge(
          group.notes.length,
          targetSource,
          targetSid,
          onClick,
          getBadgeStyle(),
        );
        link.insertAdjacentElement('afterend', badge);
      });
    }
  };
}

/**
 * Editing / Live Preview overlay badge decorator.
 * Renders annotation badges in a dedicated `.jian-ann-overlay` layer inside `.cm-scroller`
 * (strictly OUTSIDE `.cm-content`) so CodeMirror 6 never strips icons or turns counts into text.
 */
export function refreshEditorAnnotationBadges(
  view: MarkdownView | null,
  index: AnnotationIndex,
  onClick: BadgeClickHandler,
  getBadgeStyle: () => AnnotationBadgeStyle = () => 'pill',
): void {
  if (!view || !view.file || view.getMode() !== 'source') return;

  const isAnnotationDoc = view.file.path.toLowerCase().endsWith('.jian.md');
  view.containerEl.classList.toggle('jian-annotation-doc', isAnnotationDoc);

  const scroller = view.containerEl.querySelector<HTMLElement>('.cm-scroller');
  const contentRoot = view.containerEl.querySelector<HTMLElement>('.cm-content');
  if (!scroller || !contentRoot) return;

  // Never render annotation badges inside Jian's own `*.jian.md` annotation documents
  if (isAnnotationDoc) {
    scroller.querySelector<HTMLElement>(':scope > .jian-ann-overlay')?.replaceChildren();
    return;
  }

  // Bind a single rAF-throttled scroll listener per scroller to keep virtualized badges aligned
  if (!boundScrollers.has(scroller)) {
    boundScrollers.add(scroller);
    let rafId = 0;
    scroller.addEventListener(
      'scroll',
      () => {
        if (rafId) return;
        const win = scroller.ownerDocument.defaultView;
        if (win) {
          rafId = win.requestAnimationFrame(() => {
            rafId = 0;
            refreshEditorAnnotationBadges(view, index, onClick, getBadgeStyle);
          });
        }
      },
      { passive: true },
    );
  }

  let overlay = scroller.querySelector<HTMLElement>(':scope > .jian-ann-overlay');
  if (!overlay) {
    overlay = scroller.ownerDocument.createElement('div');
    overlay.className = 'jian-ann-overlay';
    scroller.appendChild(overlay);
  }
  overlay.replaceChildren();

  const sourcePath = view.file.path;
  const doc = index.getBySourcePath(sourcePath);
  const scrollerRect = scroller.getBoundingClientRect();
  const badgeStyle = getBadgeStyle();

  // 1. Source note: group contiguous `.cm-highlight` spans belonging to the same SelectionGroup
  if (doc && doc.groups.length > 0) {
    const highlights = Array.from(contentRoot.querySelectorAll<HTMLElement>('.cm-highlight'));
    const lastHighlightBySid = new Map<string, { el: HTMLElement; count: number }>();

    for (const hl of highlights) {
      const text = normalizeInlineText(hl.textContent ?? '');
      if (!text) continue;
      const matched = doc.groups.find(
        (g) => g.notes.length > 0 && normalizeInlineText(g.exact).includes(text),
      );
      if (!matched) continue;
      lastHighlightBySid.set(matched.sid, { el: hl, count: matched.notes.length });
    }

    for (const [sid, { el: hl, count }] of lastHighlightBySid.entries()) {
      appendOverlayBadge(
        overlay,
        scroller,
        scrollerRect,
        hl,
        count,
        sourcePath,
        sid,
        onClick,
        badgeStyle,
      );
    }
  }

  // 2. Excerpt note (Daily Note / target note): render annotation badges beside `obsidian://jian?` links.
  // In Obsidian Live Preview, CM6 often renders Markdown links as `<span class="cm-link">` without
  // an `href` attribute, so we scan the editor Markdown + `cm.coordsAtPos` first and fall back to DOM.
  const editorWithCm = view.editor as unknown as
    | {
        cm?: {
          coordsAtPos?: (pos: number) => { left: number; right: number; top: number; bottom: number } | null;
        };
      }
    | undefined;
  const coordsAtPos = editorWithCm?.cm?.coordsAtPos?.bind(editorWithCm.cm);
  let placedViaEditorCoords = false;

  if (coordsAtPos) {
    const md = view.editor.getValue();
    const linkRe = /\[[^\]]*\]\((<?obsidian:\/\/jian\?[^>\s)]+>?)\)/g;
    let match: RegExpExecArray | null;
    while ((match = linkRe.exec(md)) !== null) {
      const rawUri = match[1].replace(/^<|>$/g, '');
      const resolved = resolveExcerptBadgeTarget(rawUri, index);
      if (!resolved) continue;
      const endPos = match.index + match[0].length;
      const coords = coordsAtPos(endPos) ?? coordsAtPos(Math.max(match.index, endPos - 1));
      if (!coords) continue;
      placedViaEditorCoords = true;
      const x = Math.round(coords.right - scrollerRect.left + scroller.scrollLeft + 5);
      const y = Math.round(coords.top - scrollerRect.top + scroller.scrollTop + 1);
      const badge = createDomBadge(
        resolved.count,
        resolved.sourcePath,
        resolved.sid,
        onClick,
        badgeStyle,
      );
      badge.classList.add('jian-ann-badge-overlay');
      badge.style.setProperty('--jian-badge-x', `${x}px`);
      badge.style.setProperty('--jian-badge-y', `${y}px`);
      overlay.appendChild(badge);
    }
  }

  if (!placedViaEditorCoords) {
    const seenLinkElements = new Set<HTMLElement>();
    const linkAnchors = Array.from(
      contentRoot.querySelectorAll<HTMLAnchorElement>('a[href^="obsidian://jian?"]'),
    );
    for (const anchor of linkAnchors) {
      const href = anchor.getAttribute('href');
      if (!href) continue;
      const resolved = resolveExcerptBadgeTarget(href, index);
      if (!resolved) continue;
      seenLinkElements.add(anchor);
      appendOverlayBadge(
        overlay,
        scroller,
        scrollerRect,
        anchor,
        resolved.count,
        resolved.sourcePath,
        resolved.sid,
        onClick,
        badgeStyle,
      );
    }

    const urlSpans = Array.from(contentRoot.querySelectorAll<HTMLElement>('.cm-url'));
    for (const span of urlSpans) {
      if (seenLinkElements.has(span)) continue;
      const raw = span.textContent ?? '';
      const idx = raw.indexOf('obsidian://jian?');
      if (idx === -1) continue;
      const uri = raw.slice(idx).replace(/[>)\]\s]+$/, '');
      const resolved = resolveExcerptBadgeTarget(uri, index);
      if (!resolved) continue;
      appendOverlayBadge(
        overlay,
        scroller,
        scrollerRect,
        span,
        resolved.count,
        resolved.sourcePath,
        resolved.sid,
        onClick,
        badgeStyle,
      );
    }
  }
}

function appendOverlayBadge(
  overlay: HTMLElement,
  scroller: HTMLElement,
  scrollerRect: DOMRect,
  anchorEl: HTMLElement,
  count: number,
  sourcePath: string,
  sid: string,
  onClick: BadgeClickHandler,
  badgeStyle: AnnotationBadgeStyle,
): void {
  const rect = anchorEl.getBoundingClientRect();
  const x = Math.round(rect.right - scrollerRect.left + scroller.scrollLeft + 5);
  const y = Math.round(rect.top - scrollerRect.top + scroller.scrollTop + 1);

  const badge = createDomBadge(count, sourcePath, sid, onClick, badgeStyle);
  badge.classList.add('jian-ann-badge-overlay');
  badge.style.setProperty('--jian-badge-x', `${x}px`);
  badge.style.setProperty('--jian-badge-y', `${y}px`);
  overlay.appendChild(badge);
}

function resolveExcerptBadgeTarget(
  uri: string,
  index: AnnotationIndex,
): { sourcePath: string; sid: string; count: number } | null {
  const qIdx = uri.indexOf('?');
  if (qIdx === -1) return null;
  const params = new URLSearchParams(uri.slice(qIdx + 1));
  let targetSource = params.get('file')?.trim() ?? '';
  let targetSid = params.get('sid')?.trim() ?? '';
  const eid = params.get('eid')?.trim() ?? '';

  if ((!targetSid || !targetSource) && eid) {
    const byEid = index.getByEid(eid);
    if (byEid.length === 1) {
      targetSource = targetSource || byEid[0].sourcePath;
      targetSid = targetSid || byEid[0].sid;
    }
  }
  if (!targetSource || !targetSid) return null;
  const group = index.getGroupBySid(targetSource, targetSid);
  if (!group || group.notes.length === 0) return null;
  return { sourcePath: targetSource, sid: targetSid, count: group.notes.length };
}

/**
 * Builds the visual DOM element for an annotation count badge in the chosen style.
 * Shared between live note badges and the Settings live preview card.
 */
export function createBadgeElement(
  count: number,
  badgeStyle: AnnotationBadgeStyle = 'pill',
): HTMLElement {
  const badge = document.createElement('span');
  badge.className = `jian-ann-badge jian-ann-badge--${badgeStyle}`;
  badge.setAttribute('aria-label', t('badge.textCount', { count: String(count) }));
  badge.setAttribute('title', t('badge.textCount', { count: String(count) }));

  if (badgeStyle === 'dot') {
    const countEl = document.createElement('span');
    countEl.className = 'jian-ann-badge-count';
    countEl.textContent = String(count);
    badge.appendChild(countEl);
  } else if (badgeStyle === 'text') {
    const sepEl = document.createElement('span');
    sepEl.className = 'jian-ann-badge-sep';
    sepEl.textContent = '·';
    badge.appendChild(sepEl);
    const labelEl = document.createElement('span');
    labelEl.className = 'jian-ann-badge-text-label';
    labelEl.textContent = t('badge.textCount', { count: String(count) });
    badge.appendChild(labelEl);
  } else {
    const iconEl = document.createElement('span');
    iconEl.className = 'jian-ann-badge-icon';
    setIcon(iconEl, 'message-square');
    badge.appendChild(iconEl);
    const countEl = document.createElement('span');
    countEl.className = 'jian-ann-badge-count';
    countEl.textContent = String(count);
    badge.appendChild(countEl);
  }
  return badge;
}

function createDomBadge(
  count: number,
  sourcePath: string,
  sid: string,
  onClick: BadgeClickHandler,
  badgeStyle: AnnotationBadgeStyle,
): HTMLElement {
  const badge = createBadgeElement(count, badgeStyle);
  badge.setAttribute('role', 'button');
  badge.setAttribute('tabindex', '0');
  badge.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
  });
  badge.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    lastClickedBadgeRect = badge.getBoundingClientRect();
    onClick(sourcePath, sid);
  });
  return badge;
}

function normalizeInlineText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
