import { App, Editor, MarkdownView, setIcon } from 'obsidian';

import type { MarginSettings } from '../settings/types';
import {
  Utf16Range,
  executeCapture,
  isPathAllowedByWhitelist,
  resolveDefaultTargetFile,
} from '../services/capture-service';
import { t } from '../services/i18n';
import { MARGIN_ICON_ID } from './icons';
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

/**
 * Compact 2-row capture popover (ADR 0005).
 * Triggered ONLY when:
 *   1. Right-clicking an existing highlight (`<mark>` in Reading View, `.cm-highlight` in Editing/Live Preview).
 *   2. Immediately after running the `Highlight selection` command.
 * Never triggers on arbitrary text selection or ordinary left-click editing.
 */
export class HighlightPopoverController {
  private popoverEl: HTMLElement | null = null;

  constructor(
    private readonly app: App,
    private readonly getSettings: () => MarginSettings,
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
    const onScroll = () => this.hide();
    const onResize = () => this.hide();

    // Capture phase so right-clicking a highlight cleanly opens Margin's 2-row popover.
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

  /** Programmatically opens the 2-row popover right after running `Highlight selection`. */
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
  resolveSelectionAnchor(doc: Document, view: MarkdownView, fallbackUtf16Pos?: number): PopoverAnchorPoint {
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

    const targetEl = event.target instanceof Element ? event.target : null;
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

    // Editing / Live Preview mode: only intercept when right-clicking directly on a highlighted token.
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

    // Use pointer offset inside the highlighted span; Rust core expands collapsed offsets inside `==...==`.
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

    const settings = this.getSettings();
    const defaultFile = resolveDefaultTargetFile(this.app, settings);
    const usableDefault =
      defaultFile && defaultFile.path !== view.file?.path ? defaultFile : null;

    const popover = doc.body.createDiv({
      cls: 'margin-highlight-popover',
      attr: { role: 'menu', 'aria-label': 'Margin capture' },
    });
    this.popoverEl = popover;

    // Row 1: Capture to daily note (clean, no trailing date)
    const dailyBtn = popover.createEl('button', {
      cls: 'margin-popover-item margin-popover-primary',
      attr: { type: 'button', role: 'menuitem' },
    });
    const dailyIcon = dailyBtn.createSpan({ cls: 'margin-popover-icon margin-popover-icon-accent' });
    setIcon(dailyIcon, MARGIN_ICON_ID);
    dailyBtn.createSpan({ cls: 'margin-popover-label', text: t('menu.captureDaily') });
    this.wireButton(dailyBtn, async () => {
      await executeCapture(this.app, this.getSettings(), view, {
        explicitUtf16Range: target.explicitUtf16Range,
        explicitDomRange: target.explicitDomRange,
      });
    });

    popover.createDiv({ cls: 'margin-popover-divider' });

    // Row 2: Default target note + trailing quick-switch icon, OR single "Capture to note..." button
    if (usableDefault) {
      const splitRow = popover.createDiv({ cls: 'margin-popover-split' });

      const defaultBtn = splitRow.createEl('button', {
        cls: 'margin-popover-item margin-popover-split-main',
        attr: { type: 'button', role: 'menuitem', title: usableDefault.path },
      });
      const defaultIcon = defaultBtn.createSpan({ cls: 'margin-popover-icon' });
      setIcon(defaultIcon, 'file-text');
      defaultBtn.createSpan({
        cls: 'margin-popover-label',
        text: t('menu.captureDefaultNote', { name: usableDefault.basename }),
      });
      this.wireButton(defaultBtn, async () => {
        await executeCapture(this.app, this.getSettings(), view, {
          targetFile: usableDefault,
          explicitUtf16Range: target.explicitUtf16Range,
          explicitDomRange: target.explicitDomRange,
        });
      });

      splitRow.createDiv({ cls: 'margin-popover-split-sep' });

      const switchBtn = splitRow.createEl('button', {
        cls: 'margin-popover-split-switch',
        attr: {
          type: 'button',
          role: 'menuitem',
          'aria-label': t('menu.chooseOtherNote'),
          title: t('menu.chooseOtherNote'),
        },
      });
      setIcon(switchBtn, 'arrow-left-right');
      this.wireButton(switchBtn, async () => {
        const picked = await promptForTargetNote(this.app, view.file?.path ?? null);
        if (!picked) return;
        await executeCapture(this.app, this.getSettings(), view, {
          targetFile: picked,
          explicitUtf16Range: target.explicitUtf16Range,
          explicitDomRange: target.explicitDomRange,
        });
      });
    } else {
      const pickBtn = popover.createEl('button', {
        cls: 'margin-popover-item',
        attr: { type: 'button', role: 'menuitem' },
      });
      const pickIcon = pickBtn.createSpan({ cls: 'margin-popover-icon' });
      setIcon(pickIcon, 'file-plus');
      pickBtn.createSpan({ cls: 'margin-popover-label', text: t('menu.captureNote') });
      this.wireButton(pickBtn, async () => {
        const picked = await promptForTargetNote(this.app, view.file?.path ?? null);
        if (!picked) return;
        await executeCapture(this.app, this.getSettings(), view, {
          targetFile: picked,
          explicitUtf16Range: target.explicitUtf16Range,
          explicitDomRange: target.explicitDomRange,
        });
      });
    }

    // Position cleanly within viewport bounds
    const viewportW = doc.documentElement.clientWidth;
    const viewportH = doc.documentElement.clientHeight;
    const popW = popover.offsetWidth;
    const popH = popover.offsetHeight;

    const anchorCenterX = (anchor.left + anchor.right) / 2;
    const x = Math.max(10, Math.min(anchorCenterX - popW / 2, viewportW - popW - 10));

    const belowY = anchor.bottom + 8;
    const aboveY = anchor.top - popH - 8;
    const y = belowY + popH <= viewportH - 10 ? belowY : Math.max(10, aboveY);

    popover.setCssProps({
      '--margin-popup-x': `${Math.round(x)}px`,
      '--margin-popup-y': `${Math.round(y)}px`,
    });
  }

  private wireButton(btn: HTMLButtonElement, action: () => Promise<void>): void {
    btn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
    });
    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this.hide();
      void action();
    });
  }
}
