import { App, Notice, Plugin, PluginSettingTab, Setting, moment, setIcon } from 'obsidian';

import { t } from '../services/i18n';
import { renderTemplatePreviewWasm } from '../services/wasm-bridge';
import { MARGIN_ICON_ID } from '../ui/icons';
import { promptForTargetNote } from '../ui/note-suggester';
import { AnchorMode, DEFAULT_EXCERPT_TEMPLATE, DEFAULT_SETTINGS, MarginSettings } from './types';

export interface MarginSettingsPlugin extends Plugin {
  settings: MarginSettings;
  saveSettings(): Promise<void>;
  openReleaseNotes(): void;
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

export function openHotkeysForMargin(app: App): void {
  const settingManager = (app as unknown as { setting?: ObsidianSettingsManager }).setting;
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
    containerEl.addClass('margin-settings-root');

    // Brand Header Banner
    const banner = containerEl.createDiv({ cls: 'margin-settings-banner' });
    const bannerLeft = banner.createDiv({ cls: 'margin-settings-banner-left' });
    const iconBadge = bannerLeft.createDiv({ cls: 'margin-settings-banner-icon' });
    setIcon(iconBadge, MARGIN_ICON_ID);

    const titleGroup = bannerLeft.createDiv({ cls: 'margin-settings-banner-text' });
    titleGroup.createDiv({
      cls: 'margin-settings-banner-title',
      text: t('settings.banner.title'),
    });
    titleGroup.createDiv({
      cls: 'margin-settings-banner-subtitle',
      text: t('settings.banner.subtitle'),
    });

    const versionBtn = banner.createEl('button', {
      cls: 'margin-settings-version-pill',
      text: `v${this.plugin.manifest.version}`,
      attr: {
        type: 'button',
        'aria-label': t('settings.banner.changelogTooltip'),
        title: t('settings.banner.changelogTooltip'),
      },
    });
    versionBtn.addEventListener('click', () => {
      this.plugin.openReleaseNotes();
    });

    // 1. General everyday settings
    new Setting(containerEl).setName(t('settings.heading.general')).setHeading();

    new Setting(containerEl)
      .setName(t('settings.hotkey.name'))
      .setDesc(t('settings.hotkey.desc'))
      .addButton((btn) => {
        btn
          .setButtonText(t('settings.hotkey.button'))
          .setCta()
          .onClick(() => openHotkeysForMargin(this.app));
      });

    new Setting(containerEl)
      .setName(t('settings.popup.name'))
      .setDesc(t('settings.popup.desc'))
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.showSelectionPopup).onChange((value) => {
          this.plugin.settings.showSelectionPopup = value;
          void this.plugin.saveSettings();
        });
      });

    const defaultPath = this.plugin.settings.defaultTargetNote.trim();
    const defaultNoteSetting = new Setting(containerEl)
      .setName(t('settings.defaultNote.name'))
      .setDesc(t('settings.defaultNote.desc'));

    const pillEl = defaultNoteSetting.controlEl.createSpan({
      cls: defaultPath ? 'margin-note-pill' : 'margin-note-pill is-empty',
      text: defaultPath ? defaultPath.replace(/\.md$/i, '') : t('settings.defaultNote.empty'),
    });
    if (defaultPath) {
      pillEl.setAttr('title', defaultPath);
    }

    defaultNoteSetting.addButton((btn) => {
      btn.setButtonText(t('settings.defaultNote.choose')).onClick(() => {
        void (async () => {
          const picked = await promptForTargetNote(this.app, null);
          if (!picked) return;
          this.plugin.settings.defaultTargetNote = picked.path;
          await this.plugin.saveSettings();
          this.display();
        })();
      });
    });

    if (defaultPath) {
      defaultNoteSetting.addExtraButton((btn) => {
        btn
          .setIcon('x')
          .setTooltip(t('settings.defaultNote.clear'))
          .onClick(() => {
            this.plugin.settings.defaultTargetNote = '';
            void this.plugin.saveSettings().then(() => {
              this.display();
            });
          });
      });
    }

    new Setting(containerEl)
      .setName(t('settings.autoCreateDaily.name'))
      .setDesc(t('settings.autoCreateDaily.desc'))
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.autoCreateDailyNote).onChange((value) => {
          this.plugin.settings.autoCreateDailyNote = value;
          void this.plugin.saveSettings();
        });
      });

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

    const previewWrap = containerEl.createDiv({ cls: 'margin-template-preview-wrap' });
    const previewHeader = previewWrap.createDiv({ cls: 'margin-template-preview-header' });
    previewHeader.createSpan({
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

    templateSetting.settingEl.after(previewWrap);
    void refreshPreview();

    // 2. Collapsible Advanced drawer
    const advancedDetails = containerEl.createEl('details', { cls: 'margin-advanced-details' });
    advancedDetails.createEl('summary', {
      cls: 'margin-advanced-summary',
      text: t('settings.advanced.summary'),
    });
    const advancedBody = advancedDetails.createDiv({ cls: 'margin-advanced-body' });

    new Setting(advancedBody)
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
      new Setting(advancedBody)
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

    new Setting(advancedBody)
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

    new Setting(advancedBody)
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

    new Setting(advancedBody)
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

    new Setting(advancedBody)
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

    new Setting(advancedBody)
      .setName(t('settings.useFrontmatterTitle.name'))
      .setDesc(t('settings.useFrontmatterTitle.desc'))
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.useFrontmatterTitle).onChange((value) => {
          this.plugin.settings.useFrontmatterTitle = value;
          void this.plugin.saveSettings();
        });
      });

    new Setting(advancedBody)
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

    new Setting(advancedBody)
      .setName(t('settings.releaseNotes.name'))
      .setDesc(t('settings.releaseNotes.desc'))
      .addToggle((toggle) => {
        toggle.setValue(this.plugin.settings.showReleaseNotesOnUpdate).onChange((value) => {
          this.plugin.settings.showReleaseNotesOnUpdate = value;
          void this.plugin.saveSettings();
        });
      })
      .addButton((btn) => {
        btn.setButtonText(t('settings.releaseNotes.button')).onClick(() => {
          this.plugin.openReleaseNotes();
        });
      });
  }
}
