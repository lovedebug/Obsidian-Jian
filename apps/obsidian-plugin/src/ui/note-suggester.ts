import { App, FuzzySuggestModal, TFile } from 'obsidian';

import { t } from '../services/i18n';

/** Fuzzy modal allowing users to pick any Markdown note in the vault as a capture target. */
export class TargetNoteSuggestModal extends FuzzySuggestModal<TFile> {
  private resolved = false;

  constructor(
    app: App,
    private readonly excludedPath: string | null,
    private readonly onChoose: (file: TFile | null) => void,
  ) {
    super(app);
    this.setPlaceholder(t('modal.pickNotePlaceholder'));
  }

  getItems(): TFile[] {
    return this.app.vault
      .getMarkdownFiles()
      .filter((file) => file.path !== this.excludedPath)
      .sort((a, b) => b.stat.mtime - a.stat.mtime);
  }

  getItemText(file: TFile): string {
    return file.path.replace(/\.md$/i, '');
  }

  onChooseItem(file: TFile): void {
    this.resolved = true;
    this.onChoose(file);
  }

  onClose(): void {
    super.onClose();
    if (!this.resolved) {
      this.onChoose(null);
    }
  }
}

export function promptForTargetNote(
  app: App,
  excludedPath: string | null,
): Promise<TFile | null> {
  return new Promise((resolve) => {
    const modal = new TargetNoteSuggestModal(app, excludedPath, resolve);
    modal.open();
  });
}
