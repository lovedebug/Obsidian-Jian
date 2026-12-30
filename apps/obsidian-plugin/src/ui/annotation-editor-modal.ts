import { App, Menu, Modal, Notice, TFile } from 'obsidian';

import { t } from '../services/i18n';
import { promptForTargetNote } from './note-suggester';

export type ExcerptDestinationOption = 'none' | 'daily' | 'default' | 'custom';

export interface AnnotationEditorSubmitPayload {
  body: string;
  excerptDestination: ExcerptDestinationOption;
  customTargetFile?: TFile | null;
}

export interface AnnotationEditorOptions {
  mode: 'create' | 'edit';
  quotePreview: string;
  initialBody?: string;
  sourceFilePath?: string;
  defaultNoteName?: string | null;
  /** Basenames of notes that already have a linked excerpt for this highlight. */
  linkedExcerptNames?: string[];
  onSubmit: (payload: AnnotationEditorSubmitPayload) => Promise<void>;
}

/**
 * Unified desktop + mobile Modal editor for Jian annotations (ADR-0006/0007).
 * Supports multi-paragraph Markdown, lists, and fenced code blocks; preserves user input on error.
 */
export class AnnotationEditorModal extends Modal {
  private textareaEl: HTMLTextAreaElement | null = null;
  private saveBtnEl: HTMLButtonElement | null = null;
  private excerptRowEl: HTMLElement | null = null;
  private selectedDestination: ExcerptDestinationOption = 'none';
  private customTargetFile: TFile | null = null;
  private submitting = false;

  constructor(
    app: App,
    private readonly options: AnnotationEditorOptions,
  ) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    this.modalEl.addClass('jian-annotation-modal');

    contentEl.createEl('h3', {
      cls: 'jian-annotation-modal-title',
      text:
        this.options.mode === 'edit'
          ? t('annotation.modal.editTitle')
          : t('annotation.modal.newTitle'),
    });

    if (this.options.quotePreview.trim()) {
      const quoteEl = contentEl.createEl('blockquote', {
        cls: 'jian-annotation-quote-preview',
      });
      const preview =
        this.options.quotePreview.length > 220
          ? `${this.options.quotePreview.slice(0, 220)}…`
          : this.options.quotePreview;
      quoteEl.setText(preview);
    }

    const textarea = contentEl.createEl('textarea', {
      cls: 'jian-annotation-textarea',
      attr: {
        rows: '6',
        placeholder: t('annotation.modal.placeholder'),
      },
    });
    textarea.value = this.options.initialBody ?? '';
    this.textareaEl = textarea;

    textarea.addEventListener('keydown', (ev) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
        ev.preventDefault();
        void this.handleSubmit();
      }
    });

    if (this.options.mode === 'create') {
      this.excerptRowEl = contentEl.createDiv({ cls: 'jian-annotation-excerpt-row' });
      this.renderSmartExcerptRow();
    }

    const actions = contentEl.createDiv({ cls: 'jian-annotation-modal-actions' });
    const cancelBtn = actions.createEl('button', {
      text: t('annotation.modal.cancel'),
      attr: { type: 'button' },
    });
    cancelBtn.addEventListener('click', () => this.close());

    const saveBtn = actions.createEl('button', {
      cls: 'mod-cta',
      text: t('annotation.modal.save'),
      attr: { type: 'button' },
    });
    saveBtn.addEventListener('click', () => {
      void this.handleSubmit();
    });
    this.saveBtnEl = saveBtn;

    window.setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    }, 20);
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private renderSmartExcerptRow(): void {
    const row = this.excerptRowEl;
    if (!row) return;
    row.empty();

    const linkedNames = this.options.linkedExcerptNames ?? [];
    if (linkedNames.length > 0) {
      row.createSpan({
        cls: 'jian-annotation-linked-hint',
        text: t('annotation.modal.linkedTo', { names: linkedNames.join('、') }),
      });
    }

    if (this.selectedDestination !== 'none') {
      const targetLabel =
        this.selectedDestination === 'daily'
          ? t('annotation.modal.excerptDaily')
          : this.selectedDestination === 'default' && this.options.defaultNoteName
            ? this.options.defaultNoteName
            : this.customTargetFile?.basename ?? '';

      const chip = row.createDiv({ cls: 'jian-annotation-excerpt-chip' });
      chip.createSpan({
        text: t('annotation.modal.willExcerptTo', { name: targetLabel }),
      });
      const clearBtn = chip.createEl('button', {
        cls: 'clickable-icon jian-ann-icon-btn',
        text: '×',
        attr: { type: 'button', 'aria-label': t('annotation.modal.cancel') },
      });
      clearBtn.addEventListener('click', () => {
        this.selectedDestination = 'none';
        this.customTargetFile = null;
        this.renderSmartExcerptRow();
      });
      return;
    }

    const pickBtn = row.createEl('button', {
      cls: 'clickable-icon jian-thread-text-btn',
      text:
        linkedNames.length > 0
          ? t('annotation.modal.addAnotherExcerpt')
          : t('annotation.modal.addExcerpt'),
      attr: { type: 'button' },
    });

    pickBtn.addEventListener('click', (ev) => {
      const menu = new Menu();
      menu.addItem((item) => {
        item.setTitle(t('annotation.modal.excerptDaily')).setIcon('calendar').onClick(() => {
          this.selectedDestination = 'daily';
          this.customTargetFile = null;
          this.renderSmartExcerptRow();
        });
      });
      if (this.options.defaultNoteName) {
        menu.addItem((item) => {
          item
            .setTitle(
              t('annotation.modal.excerptDefault', { name: this.options.defaultNoteName! }),
            )
            .setIcon('file-text')
            .onClick(() => {
              this.selectedDestination = 'default';
              this.customTargetFile = null;
              this.renderSmartExcerptRow();
            });
        });
      }
      menu.addItem((item) => {
        item.setTitle(t('annotation.modal.pickOtherNote')).setIcon('search').onClick(() => {
          void promptForTargetNote(this.app, this.options.sourceFilePath ?? null).then((picked) => {
            if (!picked) return;
            this.selectedDestination = 'custom';
            this.customTargetFile = picked;
            this.renderSmartExcerptRow();
          });
        });
      });
      menu.showAtMouseEvent(ev);
    });
  }

  private async handleSubmit(): Promise<void> {
    if (this.submitting || !this.textareaEl) return;
    const body = this.textareaEl.value.trim();
    if (!body) {
      new Notice(t('annotation.modal.placeholder'));
      this.textareaEl.focus();
      return;
    }

    this.submitting = true;
    if (this.saveBtnEl) this.saveBtnEl.disabled = true;

    try {
      await this.options.onSubmit({
        body,
        excerptDestination: this.selectedDestination,
        customTargetFile: this.customTargetFile,
      });
      this.close();
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : String(err);
      new Notice(t('notice.captureFailed', { reason }));
      // Keep modal open and preserve user input on error (AC-01, AC-18)
    } finally {
      this.submitting = false;
      if (this.saveBtnEl) this.saveBtnEl.disabled = false;
    }
  }
}
