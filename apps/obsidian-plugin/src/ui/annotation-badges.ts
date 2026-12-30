import { MarkdownPostProcessor, MarkdownView, setIcon } from 'obsidian';

import { AnnotationIndex } from '../services/annotation-index';
import { parseJianUriWasm } from '../services/wasm-bridge';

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
 * Reading View post-processor that injects Style A superscript micro-badges after
 * annotated `<mark>` spans (source notes) and `obsidian://jian?...sid=...` links (excerpt notes).
 */
export function createReadingAnnotationPostProcessor(
  index: AnnotationIndex,
  onClick: BadgeClickHandler,
): MarkdownPostProcessor {
  return (el, ctx) => {
    const sourcePath = ctx.sourcePath;
    if (!sourcePath) return;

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
          const badge = createDomBadge(matched.notes.length, sourcePath, matched.sid, onClick);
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
        const badge = createDomBadge(group.notes.length, targetSource, targetSid, onClick);
        link.insertAdjacentElement('afterend', badge);
      });
    }
  };
}

/**
 * Editing / Live Preview overlay badge decorator (Style A).
 * Renders superscript micro-badges in a dedicated `.jian-ann-overlay` layer inside `.cm-scroller`
 * (strictly OUTSIDE `.cm-content`) so CodeMirror 6 never strips icons or turns counts into text.
 */
export function refreshEditorAnnotationBadges(
  view: MarkdownView | null,
  index: AnnotationIndex,
  onClick: BadgeClickHandler,
): void {
  if (!view || !view.file || view.getMode() !== 'source') return;

  const scroller = view.containerEl.querySelector<HTMLElement>('.cm-scroller');
  const contentRoot = view.containerEl.querySelector<HTMLElement>('.cm-content');
  if (!scroller || !contentRoot) return;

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
            refreshEditorAnnotationBadges(view, index, onClick);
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
  if (!doc || doc.groups.length === 0) return;

  const scrollerRect = scroller.getBoundingClientRect();
  const highlights = Array.from(contentRoot.querySelectorAll<HTMLElement>('.cm-highlight'));

  // Group contiguous `.cm-highlight` spans belonging to the same SelectionGroup
  // and place one Style A superscript badge at the end of the last visible span.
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
    const hlRect = hl.getBoundingClientRect();
    const x = Math.round(hlRect.right - scrollerRect.left + scroller.scrollLeft + 2);
    const y = Math.round(hlRect.top - scrollerRect.top + scroller.scrollTop - 6);

    const badge = createDomBadge(count, sourcePath, sid, onClick);
    badge.classList.add('jian-ann-badge-overlay');
    badge.style.setProperty('--jian-badge-x', `${x}px`);
    badge.style.setProperty('--jian-badge-y', `${y}px`);
    overlay.appendChild(badge);
  }
}

function createDomBadge(
  count: number,
  sourcePath: string,
  sid: string,
  onClick: BadgeClickHandler,
): HTMLElement {
  const badge = document.createElement('span');
  badge.className = 'jian-ann-badge';
  badge.setAttribute('role', 'button');
  badge.setAttribute('tabindex', '0');
  badge.setAttribute('aria-label', `${count}`);
  badge.setAttribute('title', `${count}`);
  const iconEl = document.createElement('span');
  iconEl.className = 'jian-ann-badge-icon';
  setIcon(iconEl, 'message-square');
  badge.appendChild(iconEl);
  const countEl = document.createElement('span');
  countEl.className = 'jian-ann-badge-count';
  countEl.textContent = String(count);
  badge.appendChild(countEl);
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
