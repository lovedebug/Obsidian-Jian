import { Plugin } from 'obsidian';

import { registerCaptureCommandsAndMenus } from './commands/capture-commands';
import { clearReadingViewHighlight } from './services/excerpt-anchor';
import { handleMarginProtocolUri } from './services/protocol-service';
import { SelectionPopupController } from './services/selection-popup';
import { ensureWasmReady } from './services/wasm-bridge';
import { MarginSettingTab } from './settings/settings-tab';
import { DEFAULT_SETTINGS, MarginSettings } from './settings/types';

export default class MarginPlugin extends Plugin {
  settings: MarginSettings = { ...DEFAULT_SETTINGS };
  private selectionPopup: SelectionPopupController | null = null;
  private detachSelectionPopup: (() => void) | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();

    // Warm up the inlined Rust WebAssembly core in the background.
    void ensureWasmReady();

    registerCaptureCommandsAndMenus(this, () => this.settings);

    this.registerObsidianProtocolHandler('margin', (params) => {
      void handleMarginProtocolUri(this.app, params);
    });

    this.selectionPopup = new SelectionPopupController(this.app, () => this.settings);
    this.detachSelectionPopup = this.selectionPopup.attach(document);

    this.addSettingTab(new MarginSettingTab(this.app, this));
  }

  onunload(): void {
    this.detachSelectionPopup?.();
    this.detachSelectionPopup = null;
    this.selectionPopup?.hide();
    this.selectionPopup = null;
    clearReadingViewHighlight(document);
  }

  async loadSettings(): Promise<void> {
    const saved = (await this.loadData()) as Partial<MarginSettings> | null;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, saved ?? {});
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
