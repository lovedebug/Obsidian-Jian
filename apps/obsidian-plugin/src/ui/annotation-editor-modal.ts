import { App, Modal, Notice } from 'obsidian';

import { t } from '../services/i18n';

export type ExcerptDestinationOption = 'none' | 'daily' | 'default';

export interface AnnotationEditorSubmitPayload {
  body: string;
  excerptDestination: ExcerptDestinationOption;
}

export interface AnnotationEditorOptions {
  mode: 'create' | 'edit';
  quotePreview: string;
  initialBody?: string;
  defaultNoteName?: string | null;
  onSubmit: (payload: AnnotationEditorSubmitPayload) => Promise<void>;
}

/**
 * Unified desktop + mobile Modal editor for Jian annotations (ADR-0006/0007).
 * Supports multi-paragraph Markdown, lists, and fenced code blocks; preserves user input on error.
 */
export class AnnotationEditorModal extends Modal {
  private textareaEl: HTMLTextAreaElement | null = null;
  private selectEl: HTMLSelectElement | null = null;
  private saveBtnEl: HTMLButtonElement | null = null;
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
      const excerptRow = contentEl.createDiv({ cls: 'jian-annotation-excerpt-row' });
      excerptRow.createSpan({
        cls: 'jian-annotation-excerpt-label',
        text: t('annotation.modal.alsoExcerpt'),
      });
      const select = excerptRow.createEl('select', { cls: 'dropdown' });
      select.createEl('option', {
        value: 'none',
        text: t('annotation.modal.excerptNone'),
      });
      select.createEl('option', {
        value: 'daily',
        text: t('annotation.modal.excerptDaily'),
      });
      if (this.options.defaultNoteName) {
        select.createEl('option', {
          value: 'default',
          text: t('annotation.modal.excerptDefault', { name: this.options.defaultNoteName }),
        });
      }
      select.value = 'none';
      this.selectEl = select;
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
    }, 30);
  }

  onClose(): void {
    this.contentEl.empty();
    this.textareaEl = null;
    this.selectEl = null;
    this.saveBtnEl = null;
  }

  private async handleSubmit(): Promise<void> {
    if (this.submitting || !this.textareaEl) return;
    const body = this.textareaEl.value.trim();
    if (!body) {
      this.textareaEl.focus();
      return;
    }

    const excerptDestination = (this.selectEl?.value ?? 'none') as ExcerptDestinationOption;
    this.submitting = true;
    if (this.saveBtnEl) this.saveBtnEl.disabled = true;

    try {
      await this.options.onSubmit({ body, excerptDestination });
      this.close();
    } catch (err) {
      // Preserve user input on failure so thoughts are never lost (AC-01, AC-06).
      const reason = err instanceof Error ? err.message : String(err);
      new Notice(t('notice.captureFailed', { reason }));
    } finally {
      this.submitting = false;
      if (this.saveBtnEl) this.saveBtnEl.disabled = false;
    }
  }
}
