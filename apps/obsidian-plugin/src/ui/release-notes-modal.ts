import { App, Modal, setIcon } from 'obsidian';

import { RELEASE_NOTES, ReleaseNoteEntry } from '../data/release-notes';
import { detectLocale, t } from '../services/i18n';
import { MARGIN_ICON_ID } from './icons';

const RELEASES_URL = 'https://github.com/lovedebug/Obsidian-Margin/releases';

/** Displays curated bilingual release notes when Margin updates (or when opened manually). */
export class ReleaseNotesModal extends Modal {
  constructor(
    app: App,
    private readonly currentVersion: string,
    private readonly onOpenHotkeys?: () => void,
  ) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('margin-release-modal');

    const locale = detectLocale();

    const header = contentEl.createDiv({ cls: 'margin-release-header' });
    const iconWrap = header.createDiv({ cls: 'margin-release-icon' });
    setIcon(iconWrap, MARGIN_ICON_ID);

    const titleWrap = header.createDiv({ cls: 'margin-release-title-wrap' });
    titleWrap.createEl('h2', {
      text: t('release.title', { version: this.currentVersion }),
    });
    titleWrap.createDiv({
      cls: 'margin-release-subtitle',
      text: t('release.subtitle'),
    });

    const listWrap = contentEl.createDiv({ cls: 'margin-release-list' });
    const entries = this.orderedEntries();

    for (const entry of entries) {
      const section = listWrap.createDiv({ cls: 'margin-release-entry' });
      const meta = section.createDiv({ cls: 'margin-release-entry-head' });
      meta.createSpan({ cls: 'margin-release-version', text: `v${entry.version}` });
      meta.createSpan({ cls: 'margin-release-date', text: entry.date });

      const ul = section.createEl('ul', { cls: 'margin-release-bullets' });
      const items = entry.highlights[locale] ?? entry.highlights.en;
      for (const item of items) {
        ul.createEl('li', { text: item });
      }
    }

    const footer = contentEl.createDiv({ cls: 'margin-release-footer' });
    const link = footer.createEl('a', {
      cls: 'margin-release-link',
      text: t('release.fullChangelog'),
      href: `${RELEASES_URL}/tag/${this.currentVersion}`,
    });
    link.setAttr('target', '_blank');
    link.setAttr('rel', 'noopener noreferrer');

    const actions = footer.createDiv({ cls: 'margin-release-actions' });
    if (this.onOpenHotkeys) {
      const hotkeyBtn = actions.createEl('button', {
        text: t('settings.hotkey.button'),
      });
      hotkeyBtn.addEventListener('click', () => {
        this.close();
        this.onOpenHotkeys?.();
      });
    }

    const closeBtn = actions.createEl('button', {
      cls: 'mod-cta',
      text: t('release.gotIt'),
    });
    closeBtn.addEventListener('click', () => this.close());
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private orderedEntries(): ReleaseNoteEntry[] {
    const matching = RELEASE_NOTES.filter((e) => e.version === this.currentVersion);
    if (matching.length > 0) {
      return [...matching, ...RELEASE_NOTES.filter((e) => e.version !== this.currentVersion).slice(0, 2)];
    }
    return RELEASE_NOTES.slice(0, 3);
  }
}
