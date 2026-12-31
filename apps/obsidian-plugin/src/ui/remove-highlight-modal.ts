import { App, Modal } from 'obsidian';

import { t } from '../services/i18n';

export type RemoveHighlightChoice = 'highlight-only' | 'highlight-and-delete' | 'cancel';

/**
 * 3-option confirmation dialog shown when removing a highlight that has linked
 * annotations or excerpts (ADR-0004, AC-12).
 */
export class RemoveHighlightModal extends Modal {
  private resolved = false;

  constructor(
    app: App,
    private readonly noteCount: number,
    private readonly excerptCount: number,
    private readonly onResolve: (choice: RemoveHighlightChoice) => void,
  ) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    this.modalEl.addClass('jian-remove-highlight-modal');

    contentEl.createEl('h3', { text: t('annotation.remove.title') });
    contentEl.createEl('p', {
      text: t('annotation.remove.desc', {
        notes: String(this.noteCount),
        excerpts: String(this.excerptCount),
      }),
    });

    const actions = contentEl.createDiv({ cls: 'jian-remove-highlight-actions' });

    const onlyBtn = actions.createEl('button', {
      text: t('annotation.remove.highlightOnly'),
      attr: { type: 'button' },
    });
    onlyBtn.addEventListener('click', () => this.finish('highlight-only'));

    if (this.noteCount > 0) {
      const bothBtn = actions.createEl('button', {
        cls: 'mod-warning',
        text: t('annotation.remove.highlightAndDelete'),
        attr: { type: 'button' },
      });
      bothBtn.addEventListener('click', () => this.finish('highlight-and-delete'));
    }

    const cancelBtn = actions.createEl('button', {
      text: t('annotation.modal.cancel'),
      attr: { type: 'button' },
    });
    cancelBtn.addEventListener('click', () => this.finish('cancel'));
  }

  onClose(): void {
    this.contentEl.empty();
    if (!this.resolved) {
      this.resolved = true;
      this.onResolve('cancel');
    }
  }

  private finish(choice: RemoveHighlightChoice): void {
    if (this.resolved) return;
    this.resolved = true;
    this.close();
    this.onResolve(choice);
  }
}

export function promptRemoveHighlightChoice(
  app: App,
  noteCount: number,
  excerptCount: number,
): Promise<RemoveHighlightChoice> {
  return new Promise((resolve) => {
    new RemoveHighlightModal(app, noteCount, excerptCount, resolve).open();
  });
}
