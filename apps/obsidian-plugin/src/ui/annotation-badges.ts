import { Extension, RangeSetBuilder } from '@codemirror/state';
import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewPlugin,
  ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import { App, MarkdownPostProcessor, MarkdownView, setIcon } from 'obsidian';

import { AnnotationIndex } from '../services/annotation-index';
import { parseJianUriWasm } from '../services/wasm-bridge';

export interface BadgeClickHandler {
  (sourcePath: string, sid: string): void;
}

class AnnotationBadgeWidget extends WidgetType {
  constructor(
    private readonly count: number,
    private readonly sourcePath: string,
    private readonly sid: string,
    private readonly onClick: BadgeClickHandler,
  ) {
    super();
  }

  eq(other: AnnotationBadgeWidget): boolean {
    return (
      other.count === this.count &&
      other.sourcePath === this.sourcePath &&
      other.sid === this.sid
    );
  }

  toDOM(): HTMLElement {
    const badge = document.createElement('span');
    badge.className = 'jian-ann-badge';
    badge.setAttribute('role', 'button');
    badge.setAttribute('tabindex', '0');
    badge.setAttribute('aria-label', `${this.count}`);
    const iconSpan = document.createElement('span');
    iconSpan.className = 'jian-ann-badge-icon';
    setIcon(iconSpan, 'message-square');
    badge.appendChild(iconSpan);
    const countSpan = document.createElement('span');
    countSpan.className = 'jian-ann-badge-count';
    countSpan.textContent = String(this.count);
    badge.appendChild(countSpan);

    badge.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
    });
    badge.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this.onClick(this.sourcePath, this.sid);
    });
    return badge;
  }

  ignoreEvent(): boolean {
    return true;
  }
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
 * CodeMirror 6 ViewPlugin rendering non-destructive inline micro-badges in Editing / Live Preview.
 */
export function createEditorAnnotationBadgesExtension(
  app: App,
  index: AnnotationIndex,
  onClick: BadgeClickHandler,
): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildEditorDecorations(app, index, view, onClick);
      }

      update(update: ViewUpdate): void {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = buildEditorDecorations(app, index, update.view, onClick);
        }
      }
    },
    {
      decorations: (v) => v.decorations,
    },
  );
}

function buildEditorDecorations(
  app: App,
  index: AnnotationIndex,
  view: EditorView,
  onClick: BadgeClickHandler,
): DecorationSet {
  const activeView = app.workspace.getActiveViewOfType(MarkdownView);
  const filePath = activeView?.file?.path;
  if (!filePath) return Decoration.none;

  const doc = index.getBySourcePath(filePath);
  if (!doc || doc.groups.length === 0) return Decoration.none;

  const text = view.state.doc.toString();
  const placements: Array<{ pos: number; count: number; sid: string }> = [];

  for (const group of doc.groups) {
    if (group.notes.length === 0) continue;
    const firstLine = group.exact.split('\n')[0]?.trim();
    if (!firstLine) continue;
    const needle = `==${firstLine}==`;
    const idx = text.indexOf(needle);
    if (idx !== -1) {
      placements.push({
        pos: idx + needle.length,
        count: group.notes.length,
        sid: group.sid,
      });
    }
  }

  placements.sort((a, b) => a.pos - b.pos);
  const builder = new RangeSetBuilder<Decoration>();
  for (const item of placements) {
    builder.add(
      item.pos,
      item.pos,
      Decoration.widget({
        widget: new AnnotationBadgeWidget(item.count, filePath, item.sid, onClick),
        side: 1,
      }),
    );
  }
  return builder.finish();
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
  const iconEl = document.createElement('span');
  iconEl.className = 'jian-ann-badge-icon';
  setIcon(iconEl, 'message-square');
  badge.appendChild(iconEl);
  const countEl = document.createElement('span');
  countEl.className = 'jian-ann-badge-count';
  countEl.textContent = String(count);
  badge.appendChild(countEl);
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
