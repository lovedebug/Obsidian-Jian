import { Plugin } from 'obsidian';

import { registerCaptureCommandsAndMenus } from './commands/capture-commands';
import { clearReadingViewHighlight } from './services/excerpt-anchor';
import { handleMarginProtocolUri } from './services/protocol-service';
import { ensureWasmReady } from './services/wasm-bridge';
import { MarginSettingTab, openHotkeysForMargin } from './settings/settings-tab';
import { DEFAULT_SETTINGS, MarginSettings } from './settings/types';
import { registerMarginIcons } from './ui/icons';
import { ReleaseNotesModal } from './ui/release-notes-modal';
import { SelectionPopupController } from './ui/selection-popup';

export default class MarginPlugin extends Plugin {
  settings: MarginSettings = { ...DEFAULT_SETTINGS };
  private selectionPopup: SelectionPopupController | null = null;
  private detachSelectionPopup: (() => void) | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();

    registerMarginIcons();

    // Warm up the inlined Rust WebAssembly core in the background.
    void ensureWasmReady();

    registerCaptureCommandsAndMenus(
      this,
      () => this.settings,
      () => this.openReleaseNotes(),
    );

    this.registerObsidianProtocolHandler('margin', (params) => {
      void handleMarginProtocolUri(this.app, params);
    });

    this.selectionPopup = new SelectionPopupController(this.app, () => this.settings);
    this.detachSelectionPopup = this.selectionPopup.attach(document);

    this.addSettingTab(new MarginSettingTab(this.app, this));

    this.app.workspace.onLayoutReady(() => {
      void this.maybeShowReleaseNotes();
    });
  }

  onunload(): void {
    this.detachSelectionPopup?.();
    this.detachSelectionPopup = null;
    this.selectionPopup?.hide();
    this.selectionPopup = null;
    clearReadingViewHighlight(document);
  }

  openReleaseNotes(): void {
    new ReleaseNotesModal(this.app, this.manifest.version, () => {
      openHotkeysForMargin(this.app);
    }).open();
  }

  private async maybeShowReleaseNotes(): Promise<void> {
    const currentVersion = this.manifest.version;
    if (this.settings.lastSeenVersion === currentVersion) {
      return;
    }

    this.settings.lastSeenVersion = currentVersion;
    await this.saveSettings();

    if (this.settings.showReleaseNotesOnUpdate) {
      this.openReleaseNotes();
    }
  }

  async loadSettings(): Promise<void> {
    const saved = (await this.loadData()) as Partial<MarginSettings> | null;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, saved ?? {});
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
