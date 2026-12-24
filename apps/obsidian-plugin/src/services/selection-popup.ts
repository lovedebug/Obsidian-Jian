import { App, MarkdownView, moment, setIcon } from 'obsidian';

import type { MarginSettings } from '../settings/types';
import { executeCapture, executeHighlightOnly, isPathAllowedByWhitelist } from './capture-service';
import { t } from './i18n';
import { promptForTargetNote } from './note-suggester';

interface PopupAction {
  label: string;
  icon: string;
  run: () => Promise<void>;
}

/**
 * Floating capture toolbar shown near selected text in both Editing/Live Preview
 * and Reading View (inspired by the user's reference mockup and qiaomu-ai-rss).
 */
export class SelectionPopupController {
  private popupEl: HTMLElement | null = null;
  private timerId: number | null = null;
  private lastSelectionKey = '';
  private dismissedKey = '';

  constructor(
    private readonly app: App,
    private readonly getSettings: () => MarginSettings,
  ) {}

  attach(doc: Document): () => void {
    const onPointerUp = (ev: Event) => this.scheduleUpdate(doc, ev);
    const onKeyUp = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        this.dismiss(doc);
        return;
      }
      this.scheduleUpdate(doc, ev);
    };
    const onSelectionChange = () => this.scheduleUpdate(doc);
    const onPointerDown = (ev: Event) => {
      if (this.popupEl && !this.popupEl.contains(ev.target as Node)) {
        this.dismiss(doc);
      }
    };
    const onScroll = () => this.hide();
    const onResize = () => this.hide();

    doc.addEventListener('pointerup', onPointerUp, true);
    doc.addEventListener('keyup', onKeyUp, true);
    doc.addEventListener('selectionchange', onSelectionChange);
    doc.addEventListener('pointerdown', onPointerDown, true);
    doc.addEventListener('scroll', onScroll, true);
    doc.defaultView?.addEventListener('resize', onResize);

    return () => {
      this.hide();
      doc.removeEventListener('pointerup', onPointerUp, true);
      doc.removeEventListener('keyup', onKeyUp, true);
      doc.removeEventListener('selectionchange', onSelectionChange);
      doc.removeEventListener('pointerdown', onPointerDown, true);
      doc.removeEventListener('scroll', onScroll, true);
      doc.defaultView?.removeEventListener('resize', onResize);
    };
  }

  hide(): void {
    if (this.timerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.popupEl?.remove();
    this.popupEl = null;
  }

  private dismiss(doc: Document): void {
    const sel = doc.getSelection();
    this.dismissedKey = sel && !sel.isCollapsed ? sel.toString() : '';
    this.hide();
  }

  private scheduleUpdate(doc: Document, event?: Event): void {
    if (event && this.popupEl?.contains(event.target as Node)) {
      return;
    }
    if (!this.getSettings().showSelectionPopup) {
      this.hide();
      return;
    }
    const win = doc.defaultView;
    if (!win) return;
    if (this.timerId !== null) {
      win.clearTimeout(this.timerId);
    }
    this.timerId = win.setTimeout(() => {
      this.timerId = null;
      this.update(doc);
    }, 180);
  }

  private update(doc: Document): void {
    const settings = this.getSettings();
    if (!settings.showSelectionPopup) {
      this.hide();
      return;
    }

    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || !view.file) {
      this.hide();
      return;
    }

    if (!isPathAllowedByWhitelist(view.file.path, settings.sourceFolderWhitelist)) {
      this.hide();
      return;
    }

    const selection = doc.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      this.dismissedKey = '';
      this.lastSelectionKey = '';
      this.hide();
      return;
    }

    const range = selection.getRangeAt(0);
    const activeContainer =
      view.getMode() === 'preview'
        ? view.containerEl.querySelector<HTMLElement>('.markdown-preview-view')
        : view.containerEl.querySelector<HTMLElement>('.cm-content');

    if (
      !activeContainer ||
      !activeContainer.contains(range.startContainer) ||
      !activeContainer.contains(range.endContainer)
    ) {
      this.hide();
      return;
    }

    const selectedText = selection.toString().trim();
    if (!selectedText) {
      this.hide();
      return;
    }

    if (this.dismissedKey && this.dismissedKey === selection.toString()) {
      return;
    }
    if (this.popupEl && this.lastSelectionKey === selection.toString()) {
      return;
    }

    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      this.hide();
      return;
    }

    this.lastSelectionKey = selection.toString();
    const capturedRange = view.getMode() === 'preview' ? range.cloneRange() : undefined;
    const todayLabel = moment().format('YYYY-MM-DD');

    const actions: PopupAction[] = [
      {
        label: t('menu.captureDailyDated', { date: todayLabel }),
        icon: 'calendar',
        run: async () => {
          await executeCapture(this.app, this.getSettings(), view, {
            explicitDomRange: capturedRange,
          });
        },
      },
    ];

    if (settings.popupShowNotePickerAction) {
      actions.push({
        label: t('menu.captureNote'),
        icon: 'file-plus',
        run: async () => {
          const picked = await promptForTargetNote(this.app, view.file?.path ?? null);
          if (!picked) return;
          await executeCapture(this.app, this.getSettings(), view, {
            targetFile: picked,
            explicitDomRange: capturedRange,
          });
        },
      });
    }

    if (settings.popupShowHighlightOnlyAction) {
      actions.push({
        label: t('menu.highlightOnly'),
        icon: 'highlighter',
        run: async () => {
          await executeHighlightOnly(this.app, view, capturedRange);
        },
      });
    }

    this.renderPopup(doc, rect, actions);
  }

  private renderPopup(doc: Document, rect: DOMRect, actions: PopupAction[]): void {
    this.hide();

    const popup = doc.body.createDiv({
      cls: 'margin-selection-popup',
      attr: { role: 'toolbar', 'aria-label': 'Margin capture' },
    });
    this.popupEl = popup;

    for (const action of actions) {
      const btn = popup.createEl('button', {
        cls: 'margin-popup-item',
        attr: { type: 'button' },
      });
      const iconEl = btn.createSpan({ cls: 'margin-popup-icon' });
      setIcon(iconEl, action.icon);
      btn.createSpan({ cls: 'margin-popup-label', text: action.label });
      btn.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
      });
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        this.dismissedKey = this.lastSelectionKey;
        this.hide();
        void action.run();
      });
    }

    const viewportW = doc.documentElement.clientWidth;
    const viewportH = doc.documentElement.clientHeight;
    const popupW = popup.offsetWidth;
    const popupH = popup.offsetHeight;

    const preferredLeft = rect.left + rect.width / 2 - popupW / 2;
    const x = Math.max(8, Math.min(preferredLeft, viewportW - popupW - 8));

    const belowY = rect.bottom + 8;
    const aboveY = rect.top - popupH - 8;
    const y =
      belowY + popupH <= viewportH - 8
        ? belowY
        : Math.max(8, aboveY);

    popup.setCssProps({
      '--margin-popup-x': `${Math.round(x)}px`,
      '--margin-popup-y': `${Math.round(y)}px`,
    });
  }
}
