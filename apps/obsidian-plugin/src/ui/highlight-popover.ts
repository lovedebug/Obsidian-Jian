import { App, Editor, MarkdownView, Menu, Notice, setIcon } from 'obsidian';

import type { MarginSettings } from '../settings/types';
import {
  Utf16Range,
  executeCapture,
  isPathAllowedByWhitelist,
  resolveDefaultTargetFile,
} from '../services/capture-service';
import { t } from '../services/i18n';
import { JIAN_ICON_ID } from './icons';
import { promptForTargetNote } from './note-suggester';

export interface PopoverAnchorPoint {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface PopoverCaptureTarget {
  explicitUtf16Range?: Utf16Range;
  explicitDomRange?: Range;
}

interface EditorWithCm {
  cm?: {
    posAtCoords?: (coords: { x: number; y: number }) => number | null;
    coordsAtPos?: (pos: number) => { left: number; right: number; top: number; bottom: number } | null;
  };
}

export interface PopoverAnnotationCallbacks {
  onAnnotate: (view: MarkdownView, target: PopoverCaptureTarget) => Promise<void>;
  onViewAnnotations?: (view: MarkdownView, target: PopoverCaptureTarget) => Promise<void>;
  onRemoveHighlight: (view: MarkdownView, target: PopoverCaptureTarget) => Promise<void>;
  getAnnotationCount?: (view: MarkdownView, target: PopoverCaptureTarget) => number;
}

/**
 * Compact Obsidian-native 3-row capture & annotation popover (docs/specs/capture.md, docs/specs/annotations.md).
 * Triggered ONLY when:
 *   1. Right-clicking an existing highlight (`<mark>` in Reading View, `.cm-highlight` in Editing/Live Preview).
 *   2. Immediately after running the `Highlight selection` command.
 * Uses semantic `<div role="menuitem">` rows so Obsidian's default `<button>` form chrome never leaks in.
 */
export class HighlightPopoverController {
  private popoverEl: HTMLElement | null = null;
  private openedAt = 0;
  private suppressAutoUntil = 0;
  private lastMarkerCounts = new WeakMap<Editor, number>();

  constructor(
    private readonly app: App,
    private readonly getSettings: () => MarginSettings,
    private readonly onSetDefaultTargetNote: (path: string) => Promise<void>,
    private readonly annotationCallbacks?: PopoverAnnotationCallbacks,
  ) {}

  attach(doc: Document): () => void {
    const onContextMenu = (ev: MouseEvent) => this.handleHighlightContextMenu(doc, ev);
    const onPointerDown = (ev: Event) => {
      if (this.popoverEl && !this.popoverEl.contains(ev.target as Node)) {
        this.hide();
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && this.popoverEl) {
        this.hide();
      }
    };
    const onScroll = () => {
      // Ignore layout-shift scroll events fired immediately after opening or applying edits.
      if (Date.now() - this.openedAt < 250) return;
      this.hide();
    };
    const onResize = () => this.hide();

    doc.addEventListener('contextmenu', onContextMenu, true);
    doc.addEventListener('pointerdown', onPointerDown, true);
    doc.addEventListener('keydown', onKeyDown, true);
    doc.addEventListener('scroll', onScroll, true);
    doc.defaultView?.addEventListener('resize', onResize);

    return () => {
      this.hide();
      doc.removeEventListener('contextmenu', onContextMenu, true);
      doc.removeEventListener('pointerdown', onPointerDown, true);
      doc.removeEventListener('keydown', onKeyDown, true);
      doc.removeEventListener('scroll', onScroll, true);
      doc.defaultView?.removeEventListener('resize', onResize);
    };
  }

  hide(): void {
    this.popoverEl?.remove();
    this.popoverEl = null;
  }

  /** Suppresses native `editor-change` auto-trigger while Jian itself mutates the editor. */
  suppressAutoTrigger(ms = 400): void {
    this.suppressAutoUntil = Date.now() + ms;
  }

  /** Seeds the baseline `==` marker count when a note becomes active. */
  seedEditorBaseline(view: MarkdownView | null): void {
    if (!view || view.getMode() !== 'source') return;
    this.lastMarkerCounts.set(view.editor, countHighlightMarkers(view.editor.getValue()));
  }

  /**
   * Automatically opens the capture popover when the user highlights text via Obsidian's
   * built-in "Toggle highlight" command or finishes wrapping text in `==...==`.
   */
  handleEditorChange(editor: Editor, view: MarkdownView): void {
    const value = editor.getValue();
    const nextCount = countHighlightMarkers(value);
    const prevCount = this.lastMarkerCounts.get(editor);
    this.lastMarkerCounts.set(editor, nextCount);

    const settings = this.getSettings();
    if (!settings.showSelectionPopup || !view.file) return;
    if (Date.now() < this.suppressAutoUntil) return;
    if (!isPathAllowedByWhitelist(view.file.path, settings.sourceFolderWhitelist)) return;

    const selections = editor.listSelections();
    if (!selections.length) return;
    const primary = selections[0];
    const start = Math.min(editor.posToOffset(primary.anchor), editor.posToOffset(primary.head));
    const end = Math.max(editor.posToOffset(primary.anchor), editor.posToOffset(primary.head));

    const addedPair = prevCount !== undefined && nextCount >= prevCount + 2;
    const addedClosing = prevCount !== undefined && nextCount === prevCount + 1 && nextCount % 2 === 0;
    const wrappedSelection =
      end > start &&
      start >= 2 &&
      value.slice(start - 2, start) === '==' &&
      value.slice(end, end + 2) === '==';
    const includedSelection =
      end - start > 4 &&
      value.slice(start, start + 2) === '==' &&
      value.slice(end - 2, end) === '==';

    let targetRange: Utf16Range | null = null;
    if (wrappedSelection && (addedPair || prevCount === undefined)) {
      targetRange = { start: start - 2, end: end + 2 };
    } else if (includedSelection && (addedPair || prevCount === undefined)) {
      targetRange = { start, end };
    } else if (
      (addedPair || addedClosing) &&
      start === end &&
      start >= 4 &&
      value.slice(start - 2, start) === '=='
    ) {
      targetRange = { start: start - 2, end: start - 2 };
    }

    if (!targetRange) return;

    const doc = view.containerEl.ownerDocument;
    const rangeToCapture = targetRange;
    const win = doc.defaultView;
    const open = () => {
      const anchor = this.resolveSelectionAnchor(doc, view, rangeToCapture.end);
      this.showForHighlight(doc, view, anchor, { explicitUtf16Range: rangeToCapture });
    };
    if (win) {
      win.requestAnimationFrame(open);
    } else {
      open();
    }
  }

  /** Programmatically opens the popover right after running `Highlight selection`. */
  showForHighlight(
    doc: Document,
    view: MarkdownView,
    anchor: PopoverAnchorPoint,
    target: PopoverCaptureTarget,
  ): void {
    if (!this.getSettings().showSelectionPopup || !view.file) return;
    this.renderPopover(doc, view, anchor, target);
  }

  /** Best-effort screen anchor near the current editor selection or DOM selection. */
  resolveSelectionAnchor(
    doc: Document,
    view: MarkdownView,
    fallbackUtf16Pos?: number,
  ): PopoverAnchorPoint {
    const domSel = doc.getSelection();
    if (domSel && domSel.rangeCount > 0) {
      const rect = domSel.getRangeAt(0).getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      }
    }

    if (view.getMode() === 'source') {
      const cm = (view.editor as unknown as EditorWithCm).cm;
      const offset = fallbackUtf16Pos ?? view.editor.posToOffset(view.editor.getCursor());
      const coords = cm?.coordsAtPos?.(offset);
      if (coords) {
        return coords;
      }
    }

    const viewRect = view.containerEl.getBoundingClientRect();
    const cx = viewRect.left + viewRect.width / 2;
    const cy = viewRect.top + Math.min(180, viewRect.height / 3);
    return { left: cx, right: cx, top: cy, bottom: cy };
  }

  private handleHighlightContextMenu(doc: Document, event: MouseEvent): void {
    const settings = this.getSettings();
    if (!settings.showSelectionPopup) return;

    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || !view.file) return;
    if (!isPathAllowedByWhitelist(view.file.path, settings.sourceFolderWhitelist)) return;

    const rawTarget = event.target as Node | null;
    const targetEl =
      rawTarget && rawTarget.nodeType === Node.ELEMENT_NODE ? (rawTarget as Element) : null;
    if (!targetEl) return;

    if (view.getMode() === 'preview') {
      const previewRoot = view.containerEl.querySelector<HTMLElement>('.markdown-preview-view');
      const markEl = targetEl.closest('mark');
      if (!previewRoot || !markEl || !previewRoot.contains(markEl)) return;

      const domRange = this.resolveReadingHighlightRange(doc, previewRoot, markEl);
      if (!domRange) return;

      event.preventDefault();
      event.stopPropagation();
      this.renderPopover(
        doc,
        view,
        { left: event.clientX, right: event.clientX, top: event.clientY, bottom: event.clientY },
        { explicitDomRange: domRange },
      );
      return;
    }

    const editorRoot = view.containerEl.querySelector<HTMLElement>('.cm-content');
    const hlEl = targetEl.closest('.cm-highlight');
    if (!editorRoot || !hlEl || !editorRoot.contains(hlEl)) return;

    const utf16Range = this.resolveEditorHighlightRange(view.editor, event);
    event.preventDefault();
    event.stopPropagation();
    this.renderPopover(
      doc,
      view,
      { left: event.clientX, right: event.clientX, top: event.clientY, bottom: event.clientY },
      { explicitUtf16Range: utf16Range },
    );
  }

  private resolveReadingHighlightRange(
    doc: Document,
    previewRoot: HTMLElement,
    markEl: Element,
  ): Range | undefined {
    const sel = doc.getSelection();
    if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
      const selRange = sel.getRangeAt(0);
      if (
        previewRoot.contains(selRange.startContainer) &&
        previewRoot.contains(selRange.endContainer) &&
        selRange.intersectsNode(markEl)
      ) {
        return selRange.cloneRange();
      }
    }
    const range = doc.createRange();
    range.selectNodeContents(markEl);
    return range;
  }

  private resolveEditorHighlightRange(editor: Editor, event: MouseEvent): Utf16Range {
    const selections = editor.listSelections();
    if (selections.length > 0) {
      const primary = selections[0];
      const a = editor.posToOffset(primary.anchor);
      const b = editor.posToOffset(primary.head);
      if (a !== b) {
        return { start: Math.min(a, b), end: Math.max(a, b) };
      }
    }

    const cm = (editor as unknown as EditorWithCm).cm;
    const posAtPointer = cm?.posAtCoords?.({ x: event.clientX, y: event.clientY });
    if (typeof posAtPointer === 'number' && posAtPointer >= 0) {
      return { start: posAtPointer, end: posAtPointer };
    }

    const cursorOffset = editor.posToOffset(editor.getCursor());
    return { start: cursorOffset, end: cursorOffset };
  }

  private renderPopover(
    doc: Document,
    view: MarkdownView,
    anchor: PopoverAnchorPoint,
    target: PopoverCaptureTarget,
  ): void {
    this.hide();
    this.openedAt = Date.now();

    const settings = this.getSettings();
    const defaultFile = resolveDefaultTargetFile(this.app, settings);
    const usableDefault =
      defaultFile && defaultFile.path !== view.file?.path ? defaultFile : null;

    const popover = doc.body.createDiv({
      cls: 'jian-popover',
      attr: { role: 'menu', 'aria-label': t('popover.title') },
    });
    this.popoverEl = popover;

    // Minimalist brand header: [jian-seal icon] Capture / 摘录
    const header = popover.createDiv({ cls: 'jian-popover-header' });
    const brandIcon = header.createSpan({ cls: 'jian-popover-brand-icon' });
    setIcon(brandIcon, JIAN_ICON_ID);
    header.createSpan({ cls: 'jian-popover-title', text: t('popover.title') });

    // Row 1: Primary capture destination (Today's daily note by default, or user-configured default note)
    //        + right-side `[⇄]` switcher menu (pick any note, capture to daily note, set/reset default).
    const splitRow = popover.createDiv({ cls: 'jian-popover-split' });

    if (usableDefault) {
      const defaultItem = splitRow.createDiv({
        cls: 'jian-popover-item jian-popover-split-main',
        attr: { role: 'menuitem', tabindex: '0', title: usableDefault.path },
      });
      const defaultIcon = defaultItem.createSpan({
        cls: 'jian-popover-icon jian-popover-icon-accent',
      });
      setIcon(defaultIcon, 'pin');
      defaultItem.createSpan({
        cls: 'jian-popover-label',
        text: usableDefault.basename,
      });
      this.wireMenuItem(defaultItem, async () => {
        await executeCapture(this.app, this.getSettings(), view, {
          targetFile: usableDefault,
          explicitUtf16Range: target.explicitUtf16Range,
          explicitDomRange: target.explicitDomRange,
        });
      });
    } else {
      const dailyItem = splitRow.createDiv({
        cls: 'jian-popover-item jian-popover-split-main',
        attr: { role: 'menuitem', tabindex: '0' },
      });
      const dailyIcon = dailyItem.createSpan({ cls: 'jian-popover-icon' });
      setIcon(dailyIcon, 'calendar');
      dailyItem.createSpan({ cls: 'jian-popover-label', text: t('popover.dailyNote') });
      this.wireMenuItem(dailyItem, async () => {
        await executeCapture(this.app, this.getSettings(), view, {
          explicitUtf16Range: target.explicitUtf16Range,
          explicitDomRange: target.explicitDomRange,
        });
      });
    }

    const switchBtn = splitRow.createDiv({
      cls: 'jian-popover-action',
      attr: {
        role: 'menuitem',
        tabindex: '0',
        'aria-label': t('popover.switchNote'),
        title: t('popover.switchNote'),
      },
    });
    setIcon(switchBtn, 'arrow-left-right');
    switchBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
    });
    switchBtn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const menu = new Menu();

      if (usableDefault) {
        menu.addItem((item) => {
          item.setTitle(t('popover.dailyNote')).setIcon('calendar').onClick(() => {
            this.hide();
            void executeCapture(this.app, this.getSettings(), view, {
              explicitUtf16Range: target.explicitUtf16Range,
              explicitDomRange: target.explicitDomRange,
            });
          });
        });
      }

      menu.addItem((item) => {
        item.setTitle(t('popover.chooseNote')).setIcon('search').onClick(() => {
          this.hide();
          void promptForTargetNote(this.app, view.file?.path ?? null).then((picked) => {
            if (!picked) return;
            void executeCapture(this.app, this.getSettings(), view, {
              targetFile: picked,
              explicitUtf16Range: target.explicitUtf16Range,
              explicitDomRange: target.explicitDomRange,
            });
          });
        });
      });

      menu.addItem((item) => {
        item
          .setTitle(usableDefault ? t('popover.changeDefault') : t('popover.pinDefault'))
          .setIcon('pin')
          .onClick(() => {
            this.hide();
            void promptForTargetNote(this.app, view.file?.path ?? null).then(async (picked) => {
              if (!picked) return;
              await this.onSetDefaultTargetNote(picked.path);
              new Notice(t('notice.defaultNoteSet', { name: picked.basename }));
              await executeCapture(this.app, this.getSettings(), view, {
                targetFile: picked,
                explicitUtf16Range: target.explicitUtf16Range,
                explicitDomRange: target.explicitDomRange,
              });
            });
          });
      });

      if (usableDefault) {
        menu.addItem((item) => {
          item.setTitle(t('popover.resetDefaultDaily')).setIcon('rotate-ccw').onClick(() => {
            this.hide();
            void this.onSetDefaultTargetNote('').then(() => {
              new Notice(t('notice.defaultNoteReset'));
            });
          });
        });
      }

      menu.showAtMouseEvent(ev);
    });

    // Row 3 (compact 3-row layout): [pencil] Add/View annotation | [trash-2] Remove highlight
    if (this.annotationCallbacks) {
      popover.createDiv({ cls: 'jian-popover-divider' });
      const annRow = popover.createDiv({ cls: 'jian-popover-split' });
      const count = this.annotationCallbacks.getAnnotationCount?.(view, target) ?? 0;

      const annBtn = annRow.createDiv({
        cls: 'jian-popover-item jian-popover-split-main',
        attr: { role: 'menuitem', tabindex: '0' },
      });
      const annIcon = annBtn.createSpan({ cls: 'jian-popover-icon' });
      setIcon(annIcon, count > 0 ? 'message-square' : 'pencil');
      annBtn.createSpan({
        cls: 'jian-popover-label',
        text:
          count > 0
            ? t('popover.viewAnnotations', { count: String(count) })
            : t('popover.addAnnotation'),
      });
      this.wireMenuItem(annBtn, async () => {
        if (count > 0 && this.annotationCallbacks!.onViewAnnotations) {
          await this.annotationCallbacks!.onViewAnnotations(view, target);
        } else {
          await this.annotationCallbacks!.onAnnotate(view, target);
        }
      });

      const removeBtn = annRow.createDiv({
        cls: 'jian-popover-action jian-popover-action-danger',
        attr: {
          role: 'menuitem',
          tabindex: '0',
          'aria-label': t('popover.removeHighlight'),
          title: t('popover.removeHighlight'),
        },
      });
      setIcon(removeBtn, 'trash-2');
      this.wireMenuItem(removeBtn, async () => {
        await this.annotationCallbacks!.onRemoveHighlight(view, target);
      });
    }

    // Position cleanly below (or above if near bottom) within viewport bounds
    const viewportW = doc.documentElement.clientWidth;
    const viewportH = doc.documentElement.clientHeight;
    const popW = popover.offsetWidth;
    const popH = popover.offsetHeight;

    const anchorCenterX = (anchor.left + anchor.right) / 2;
    const x = Math.max(10, Math.min(anchorCenterX - popW / 2, viewportW - popW - 10));

    const belowY = anchor.bottom + 10;
    const aboveY = anchor.top - popH - 10;
    const y = belowY + popH <= viewportH - 10 ? belowY : Math.max(10, aboveY);

    popover.setCssProps({
      '--jian-popup-x': `${Math.round(x)}px`,
      '--jian-popup-y': `${Math.round(y)}px`,
    });
  }

  private wireMenuItem(el: HTMLElement, action: () => Promise<void>): void {
    el.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
    });
    el.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this.hide();
      void action();
    });
    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        this.hide();
        void action();
      }
    });
  }
}

function countHighlightMarkers(text: string): number {
  let count = 0;
  let idx = 0;
  while (idx < text.length - 1) {
    if (text[idx] === '=' && text[idx + 1] === '=') {
      count++;
      idx += 2;
    } else {
      idx++;
    }
  }
  return count;
}
