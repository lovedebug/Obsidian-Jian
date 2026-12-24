import { MarkdownView, Plugin } from 'obsidian';

import { registerCaptureCommandsAndMenus } from './commands/capture-commands';
import { clearReadingViewHighlight } from './services/excerpt-anchor';
import { handleJianProtocolUri } from './services/protocol-service';
import { ensureWasmReady } from './services/wasm-bridge';
import { MarginSettingTab, openHotkeysForJian } from './settings/settings-tab';
import { DEFAULT_SETTINGS, MarginSettings } from './settings/types';
import { HighlightPopoverController } from './ui/highlight-popover';
import { registerJianIcons } from './ui/icons';
import { ReleaseNotesModal } from './ui/release-notes-modal';

export default class JianPlugin extends Plugin {
  settings: MarginSettings = { ...DEFAULT_SETTINGS };
  private highlightPopover: HighlightPopoverController | null = null;
  private detachHighlightPopover: (() => void) | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();

    registerJianIcons();

    // Warm up the inlined Rust WebAssembly core in the background.
    void ensureWasmReady();

    this.highlightPopover = new HighlightPopoverController(
      this.app,
      () => this.settings,
      async (path) => {
        this.settings.defaultTargetNote = path;
        await this.saveSettings();
      },
    );
    this.detachHighlightPopover = this.highlightPopover.attach(document);

    this.registerEvent(
      this.app.workspace.on('active-leaf-change', () => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        this.highlightPopover?.seedEditorBaseline(view);
      }),
    );

    this.registerEvent(
      this.app.workspace.on('editor-change', (editor, info) => {
        if (info instanceof MarkdownView) {
          this.highlightPopover?.handleEditorChange(editor, info);
        }
      }),
    );

    registerCaptureCommandsAndMenus(
      this,
      () => this.settings,
      this.highlightPopover,
      () => this.openReleaseNotes(),
    );

    this.registerObsidianProtocolHandler('jian', (params) => {
      void handleJianProtocolUri(this.app, params);
    });

    this.addSettingTab(new MarginSettingTab(this.app, this));

    this.app.workspace.onLayoutReady(() => {
      void this.maybeShowReleaseNotes();
    });
  }

  onunload(): void {
    this.detachHighlightPopover?.();
    this.detachHighlightPopover = null;
    this.highlightPopover?.hide();
    this.highlightPopover = null;
    clearReadingViewHighlight(document);
  }

  openReleaseNotes(): void {
    new ReleaseNotesModal(this.app, this.manifest.version, () => {
      openHotkeysForJian(this.app);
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
