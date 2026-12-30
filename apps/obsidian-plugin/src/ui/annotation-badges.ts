import { MarkdownPostProcessor, MarkdownView, setIcon } from 'obsidian';

import { AnnotationIndex } from '../services/annotation-index';
import { parseJianUriWasm } from '../services/wasm-bridge';

export interface BadgeClickHandler {
  (sourcePath: string, sid: string): void;
}

/**
 * Reading View post-processor that injects inline micro-badges after annotated `<mark>`
 * spans (in source notes) and after `obsidian://jian?...sid=...` links (in excerpt notes).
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
 * Zero-external-dependency Editing / Live Preview badge decorator.
 * Renders non-editable micro-badges next to `.cm-highlight` spans without importing
 * `@codemirror/*` (keeping `main.js` strictly dependent on `obsidian` only).
 */
export function refreshEditorAnnotationBadges(
  view: MarkdownView | null,
  index: AnnotationIndex,
  onClick: BadgeClickHandler,
): void {
  if (!view || !view.file || view.getMode() !== 'source') return;

  const contentRoot = view.containerEl.querySelector<HTMLElement>('.cm-content');
  if (!contentRoot) return;

  // Clear stale badges before re-decorating
  for (const old of Array.from(contentRoot.querySelectorAll('.jian-ann-badge-editor'))) {
    old.remove();
  }

  const sourcePath = view.file.path;
  const doc = index.getBySourcePath(sourcePath);
  if (!doc || doc.groups.length === 0) return;

  const highlights = Array.from(contentRoot.querySelectorAll<HTMLElement>('.cm-highlight'));
  const placedSids = new Set<string>();

  for (const hl of highlights) {
    const text = normalizeInlineText(hl.textContent ?? '');
    if (!text) continue;
    const matched = doc.groups.find(
      (g) =>
        !placedSids.has(g.sid) &&
        g.notes.length > 0 &&
        normalizeInlineText(g.exact).includes(text),
    );
    if (!matched) continue;

    placedSids.add(matched.sid);
    const badge = createDomBadge(matched.notes.length, sourcePath, matched.sid, onClick);
    badge.classList.add('jian-ann-badge-editor');
    badge.setAttribute('contenteditable', 'false');
    hl.insertAdjacentElement('afterend', badge);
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
    onClick(sourcePath, sid);
  });
  return badge;
}

function normalizeInlineText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
