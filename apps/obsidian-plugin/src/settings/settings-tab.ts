import { App, Notice, Plugin, PluginSettingTab, Setting, moment } from 'obsidian';

import { t } from '../services/i18n';
import { renderTemplatePreviewWasm } from '../services/wasm-bridge';
import { AnchorMode, DEFAULT_EXCERPT_TEMPLATE, DEFAULT_SETTINGS, MarginSettings } from './types';

export interface MarginSettingsPlugin extends Plugin {
  settings: MarginSettings;
  saveSettings(): Promise<void>;
}

interface ObsidianSettingsManager {
  open?: () => void;
  openTabById?: (id: string) => void;
  activeTab?: {
    searchComponent?: {
      setValue?: (value: string) => void;
      onChanged?: () => void;
    };
  };
}

export class MarginSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private readonly plugin: MarginSettingsPlugin,
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    // Shortcuts section (1-click bridge to Obsidian Hotkeys without hardcoding default hotkeys)
    new Setting(containerEl).setName(t('settings.heading.shortcuts')).setHeading();

    new Setting(containerEl)
      .setName(t('settings.hotkey.name'))
      .setDesc(t('settings.hotkey.desc'))
      .addButton((btn) => {
        btn
          .setButtonText(t('settings.hotkey.button'))
          .setCta()
          .onClick(() => {
            this.openHotkeysForMargin();
          });
      });

    // Daily Note section
    new Setting(containerEl).setName(t('settings.heading.dailyNote')).setHeading();

    new Setting(containerEl)
      .setName(t('settings.useCoreDaily.name'))
      .setDesc(t('settings.useCoreDaily.desc'))
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.useCoreDailyNotesSettings).onChange((value) => {
          this.plugin.settings.useCoreDailyNotesSettings = value;
          void this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName(t('settings.dailyFolder.name'))
      .setDesc(t('settings.dailyFolder.desc'))
      .addText((text) => {
        text
          .setPlaceholder('Daily')
          .setValue(this.plugin.settings.dailyNoteFolder)
          .onChange((value) => {
            this.plugin.settings.dailyNoteFolder = value.trim();
            void this.plugin.saveSettings();
          });
      });

    new Setting(containerEl)
      .setName(t('settings.dailyFormat.name'))
      .setDesc(t('settings.dailyFormat.desc'))
      .addText((text) => {
        text
          .setPlaceholder(t('settings.dailyFormat.placeholder'))
          .setValue(this.plugin.settings.dailyNoteFormat)
          .onChange((value) => {
            this.plugin.settings.dailyNoteFormat = value.trim();
            void this.plugin.saveSettings();
          });
      });

    new Setting(containerEl)
      .setName(t('settings.dailyTemplate.name'))
      .setDesc(t('settings.dailyTemplate.desc'))
      .addText((text) => {
        text
          .setPlaceholder('Templates/Daily.md')
          .setValue(this.plugin.settings.dailyNoteTemplate)
          .onChange((value) => {
            this.plugin.settings.dailyNoteTemplate = value.trim();
            void this.plugin.saveSettings();
          });
      });

    new Setting(containerEl)
      .setName(t('settings.autoCreateDaily.name'))
      .setDesc(t('settings.autoCreateDaily.desc'))
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.autoCreateDailyNote).onChange((value) => {
          this.plugin.settings.autoCreateDailyNote = value;
          void this.plugin.saveSettings();
        });
      });

    // Capture & Template section
    new Setting(containerEl).setName(t('settings.heading.capture')).setHeading();

    new Setting(containerEl)
      .setName(t('settings.sectionHeading.name'))
      .setDesc(t('settings.sectionHeading.desc'))
      .addText((text) => {
        text
          .setPlaceholder(DEFAULT_SETTINGS.sectionHeading)
          .setValue(this.plugin.settings.sectionHeading)
          .onChange((value) => {
            this.plugin.settings.sectionHeading = value;
            void this.plugin.saveSettings();
          });
      });

    new Setting(containerEl)
      .setName(t('settings.useFrontmatterTitle.name'))
      .setDesc(t('settings.useFrontmatterTitle.desc'))
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.useFrontmatterTitle).onChange((value) => {
          this.plugin.settings.useFrontmatterTitle = value;
          void this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName(t('settings.whitelist.name'))
      .setDesc(t('settings.whitelist.desc'))
      .addTextArea((area) => {
        area
          .setPlaceholder(t('settings.whitelist.placeholder'))
          .setValue(this.plugin.settings.sourceFolderWhitelist)
          .onChange((value) => {
            this.plugin.settings.sourceFolderWhitelist = value;
            void this.plugin.saveSettings();
          });
        area.inputEl.rows = 3;
      });

    new Setting(containerEl)
      .setName(t('settings.anchorMode.name'))
      .setDesc(t('settings.anchorMode.desc'))
      .addDropdown((dropdown) => {
        dropdown
          .addOption('text-quote', t('settings.anchorMode.textQuote'))
          .addOption('block-id', t('settings.anchorMode.blockId'))
          .setValue(this.plugin.settings.anchorMode)
          .onChange((value) => {
            this.plugin.settings.anchorMode = value as AnchorMode;
            void this.plugin.saveSettings().then(() => {
              this.display();
            });
          });
      });

    if (this.plugin.settings.anchorMode === 'text-quote') {
      new Setting(containerEl)
        .setName(t('settings.includeFileLink.name'))
        .setDesc(t('settings.includeFileLink.desc'))
        .addToggle((toggle) => {
          toggle.setValue(this.plugin.settings.includeFileLink).onChange((value) => {
            this.plugin.settings.includeFileLink = value;
            void this.plugin.saveSettings().then(() => {
              void refreshPreview();
            });
          });
        });
    }

    new Setting(containerEl)
      .setName(t('settings.linkAlias.name'))
      .setDesc(t('settings.linkAlias.desc'))
      .addText((text) => {
        text
          .setPlaceholder(
            this.plugin.settings.anchorMode === 'block-id' ? t('link.source') : t('link.locate'),
          )
          .setValue(this.plugin.settings.linkAlias)
          .onChange((value) => {
            this.plugin.settings.linkAlias = value;
            void this.plugin.saveSettings().then(() => {
              void refreshPreview();
            });
          });
      });

    const previewWrap = containerEl.createDiv({ cls: 'margin-template-preview-wrap' });
    previewWrap.createDiv({
      cls: 'margin-template-preview-title',
      text: t('settings.template.preview'),
    });
    const previewCode = previewWrap.createEl('pre', { cls: 'margin-template-preview' });

    const refreshPreview = async (): Promise<void> => {
      const s = this.plugin.settings;
      const now = moment();
      const alias =
        s.linkAlias.trim() ||
        (s.anchorMode === 'block-id' ? t('link.source') : t('link.locate'));
      const fileLink = '[[Clippings/AI Agent Architecture|AI Agent Architecture]]';
      const excerptLink = `[${alias}](<obsidian://margin?file=Clippings%2FAI%20Agent%20Architecture.md&quote=...>)`;
      const sourceLink =
        s.anchorMode === 'block-id'
          ? `[[Clippings/AI Agent Architecture#^a83f21|${alias}]]`
          : s.includeFileLink
            ? `${fileLink} · ${excerptLink}`
            : excerptLink;

      try {
        const rendered = await renderTemplatePreviewWasm(s.excerptTemplate, {
          content:
            'The ability to use tools effectively is a fundamental characteristic.\n\nTool orchestration enables multi-step autonomy.',
          source_link: sourceLink,
          file_link: fileLink,
          excerpt_link: excerptLink,
          title: 'AI Agent Architecture',
          section: 'Core Tools',
          block_id: s.anchorMode === 'block-id' ? '^a83f21' : '',
          date: now.format('YYYY-MM-DD'),
          time: now.format('HH:mm'),
        });
        previewCode.setText(rendered);
      } catch {
        previewCode.setText(s.excerptTemplate);
      }
    };

    const templateSetting = new Setting(containerEl)
      .setName(t('settings.template.name'))
      .setDesc(t('settings.template.desc'))
      .addTextArea((area) => {
        area
          .setPlaceholder(DEFAULT_EXCERPT_TEMPLATE)
          .setValue(this.plugin.settings.excerptTemplate)
          .onChange((value) => {
            this.plugin.settings.excerptTemplate = value;
            void this.plugin.saveSettings().then(() => {
              void refreshPreview();
            });
          });
        area.inputEl.rows = 4;
        area.inputEl.addClass('margin-template-textarea');
      })
      .addExtraButton((btn) => {
        btn
          .setIcon('rotate-ccw')
          .setTooltip(t('settings.template.reset'))
          .onClick(() => {
            this.plugin.settings.excerptTemplate = DEFAULT_EXCERPT_TEMPLATE;
            void this.plugin.saveSettings().then(() => {
              this.display();
            });
          });
      });

    // Place the live preview directly below the template textarea
    templateSetting.settingEl.after(previewWrap);
    void refreshPreview();

    // Selection popup section
    new Setting(containerEl).setName(t('settings.heading.interaction')).setHeading();

    new Setting(containerEl)
      .setName(t('settings.popup.name'))
      .setDesc(t('settings.popup.desc'))
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.showSelectionPopup).onChange((value) => {
          this.plugin.settings.showSelectionPopup = value;
          void this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName(t('settings.popupNotePicker.name'))
      .setDesc(t('settings.popupNotePicker.desc'))
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.popupShowNotePickerAction).onChange((value) => {
          this.plugin.settings.popupShowNotePickerAction = value;
          void this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName(t('settings.popupHighlightOnly.name'))
      .setDesc(t('settings.popupHighlightOnly.desc'))
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.popupShowHighlightOnlyAction).onChange((value) => {
          this.plugin.settings.popupShowHighlightOnlyAction = value;
          void this.plugin.saveSettings();
        });
      });
  }

  private openHotkeysForMargin(): void {
    const settingManager = (this.app as unknown as { setting?: ObsidianSettingsManager }).setting;
    if (settingManager?.open && settingManager.openTabById) {
      settingManager.open();
      settingManager.openTabById('hotkeys');
      const search = settingManager.activeTab?.searchComponent;
      if (search?.setValue) {
        search.setValue('Margin');
        search.onChanged?.();
      }
      return;
    }
    new Notice(t('notice.hotkeysHint'));
  }
}
