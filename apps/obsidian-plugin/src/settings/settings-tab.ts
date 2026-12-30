import {
  App,
  Notice,
  Plugin,
  PluginSettingTab,
  SettingDefinitionItem,
  setIcon,
} from 'obsidian';

import { currentClock } from '../services/daily-note-service';
import { t } from '../services/i18n';
import { renderTemplatePreviewWasm } from '../services/wasm-bridge';
import { JIAN_ICON_ID } from '../ui/icons';
import { AnchorMode, DEFAULT_EXCERPT_TEMPLATE, DEFAULT_SETTINGS, MarginSettings } from './types';

export interface MarginSettingsPlugin extends Plugin {
  settings: MarginSettings;
  saveSettings(): Promise<void>;
  openReleaseNotes(): void;
  changeAnnotationDir?(newDir: string): Promise<string>;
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

export function openHotkeysForJian(app: App): void {
  const settingManager = (app as unknown as { setting?: ObsidianSettingsManager }).setting;
  if (settingManager?.open && settingManager.openTabById) {
    settingManager.open();
    settingManager.openTabById('hotkeys');
    const search = settingManager.activeTab?.searchComponent;
    if (search?.setValue) {
      search.setValue('Jian');
      search.onChanged?.();
    }
    return;
  }
  new Notice(t('notice.hotkeysHint'));
}

type SettingKey = keyof MarginSettings;

export class MarginSettingTab extends PluginSettingTab {
  private previewCodeEl: HTMLElement | null = null;

  constructor(
    app: App,
    private readonly plugin: MarginSettingsPlugin,
  ) {
    super(app, plugin);
  }

  getControlValue(key: string): unknown {
    return this.plugin.settings[key as SettingKey];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    const settingKey = key as SettingKey;
    if (settingKey === 'annotationDir' && typeof value === 'string') {
      const candidate = value.trim() || DEFAULT_SETTINGS.annotationDir;
      if (this.plugin.changeAnnotationDir) {
        try {
          const normalized = await this.plugin.changeAnnotationDir(candidate);
          this.plugin.settings.annotationDir = normalized;
          await this.plugin.saveSettings();
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          new Notice(t('notice.annotationDirInvalid', { reason }));
          this.update();
        }
        return;
      }
    }

    const settings = this.plugin.settings as unknown as Record<string, unknown>;
    settings[settingKey] = typeof value === 'string' && key !== 'excerptTemplate' && key !== 'sectionHeading' && key !== 'linkAlias' && key !== 'sourceFolderWhitelist'
      ? value.trim()
      : value;
    await this.plugin.saveSettings();

    if (settingKey === 'anchorMode') {
      this.update();
    }
    if (
      settingKey === 'excerptTemplate' ||
      settingKey === 'anchorMode' ||
      settingKey === 'includeFileLink' ||
      settingKey === 'linkAlias'
    ) {
      void this.refreshPreview();
    }
  }

  getSettingDefinitions(): SettingDefinitionItem<SettingKey>[] {
    return [
      {
        name: t('settings.banner.title'),
        searchable: false,
        render: (setting) => {
          const el = setting.settingEl;
          el.empty();
          el.addClass('margin-settings-banner-row');
          const banner = el.createDiv({ cls: 'margin-settings-banner' });
          const bannerLeft = banner.createDiv({ cls: 'margin-settings-banner-left' });
          const iconBadge = bannerLeft.createDiv({ cls: 'margin-settings-banner-icon' });
          setIcon(iconBadge, JIAN_ICON_ID);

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
        },
      },
      {
        type: 'group',
        heading: t('settings.heading.general'),
        items: [
          {
            name: t('settings.hotkey.name'),
            desc: t('settings.hotkey.desc'),
            action: () => {
              openHotkeysForJian(this.app);
            },
          },
          {
            name: t('settings.popup.name'),
            desc: t('settings.popup.desc'),
            control: {
              type: 'toggle',
              key: 'showSelectionPopup',
              defaultValue: DEFAULT_SETTINGS.showSelectionPopup,
            },
          },
          {
            name: t('settings.defaultNote.name'),
            desc: t('settings.defaultNote.desc'),
            control: {
              type: 'file',
              key: 'defaultTargetNote',
              defaultValue: DEFAULT_SETTINGS.defaultTargetNote,
              placeholder: t('settings.defaultNote.empty'),
              filter: (file) => file.extension === 'md',
            },
          },
          {
            name: t('settings.autoCreateDaily.name'),
            desc: t('settings.autoCreateDaily.desc'),
            control: {
              type: 'toggle',
              key: 'autoCreateDailyNote',
              defaultValue: DEFAULT_SETTINGS.autoCreateDailyNote,
            },
          },
          {
            name: t('settings.sectionHeading.name'),
            desc: t('settings.sectionHeading.desc'),
            control: {
              type: 'text',
              key: 'sectionHeading',
              defaultValue: DEFAULT_SETTINGS.sectionHeading,
              placeholder: DEFAULT_SETTINGS.sectionHeading,
            },
          },
          {
            name: t('settings.template.name'),
            desc: t('settings.template.desc'),
            control: {
              type: 'textarea',
              key: 'excerptTemplate',
              defaultValue: DEFAULT_EXCERPT_TEMPLATE,
              placeholder: DEFAULT_EXCERPT_TEMPLATE,
              rows: 4,
            },
          },
          {
            name: t('settings.template.preview'),
            searchable: false,
            render: (setting) => {
              const el = setting.settingEl;
              el.empty();
              el.addClass('margin-template-preview-row');
              const previewWrap = el.createDiv({ cls: 'margin-template-preview-wrap' });
              const previewHeader = previewWrap.createDiv({
                cls: 'margin-template-preview-header',
              });
              previewHeader.createSpan({
                cls: 'margin-template-preview-title',
                text: t('settings.template.preview'),
              });
              const resetBtn = previewHeader.createEl('button', {
                cls: 'margin-template-reset-btn',
                text: t('settings.template.reset'),
                attr: { type: 'button' },
              });
              resetBtn.addEventListener('click', () => {
                void this.setControlValue('excerptTemplate', DEFAULT_EXCERPT_TEMPLATE).then(() => {
                  this.update();
                });
              });
              this.previewCodeEl = previewWrap.createEl('pre', { cls: 'margin-template-preview' });
              void this.refreshPreview();
              return () => {
                this.previewCodeEl = null;
              };
            },
          },
        ],
      },
      {
        type: 'page',
        name: t('settings.advanced.summary'),
        items: [
          {
            type: 'group',
            items: [
              {
                name: t('settings.anchorMode.name'),
                desc: t('settings.anchorMode.desc'),
                control: {
                  type: 'dropdown',
                  key: 'anchorMode',
                  defaultValue: DEFAULT_SETTINGS.anchorMode,
                  options: {
                    'text-quote': t('settings.anchorMode.textQuote'),
                    'block-id': t('settings.anchorMode.blockId'),
                  } satisfies Record<AnchorMode, string>,
                },
              },
              {
                name: t('settings.includeFileLink.name'),
                desc: t('settings.includeFileLink.desc'),
                visible: () => this.plugin.settings.anchorMode === 'text-quote',
                control: {
                  type: 'toggle',
                  key: 'includeFileLink',
                  defaultValue: DEFAULT_SETTINGS.includeFileLink,
                },
              },
              {
                name: t('settings.linkAlias.name'),
                desc: t('settings.linkAlias.desc'),
                control: {
                  type: 'text',
                  key: 'linkAlias',
                  defaultValue: DEFAULT_SETTINGS.linkAlias,
                  placeholder:
                    this.plugin.settings.anchorMode === 'block-id'
                      ? t('link.source')
                      : t('link.locate'),
                },
              },
              {
                name: t('settings.dailyFolder.name'),
                desc: t('settings.dailyFolder.desc'),
                control: {
                  type: 'folder',
                  key: 'dailyNoteFolder',
                  defaultValue: DEFAULT_SETTINGS.dailyNoteFolder,
                  placeholder: 'Daily',
                },
              },
              {
                name: t('settings.dailyFormat.name'),
                desc: t('settings.dailyFormat.desc'),
                control: {
                  type: 'text',
                  key: 'dailyNoteFormat',
                  defaultValue: DEFAULT_SETTINGS.dailyNoteFormat,
                  placeholder: t('settings.dailyFormat.placeholder'),
                },
              },
              {
                name: t('settings.dailyTemplate.name'),
                desc: t('settings.dailyTemplate.desc'),
                control: {
                  type: 'file',
                  key: 'dailyNoteTemplate',
                  defaultValue: DEFAULT_SETTINGS.dailyNoteTemplate,
                  placeholder: 'Templates/Daily.md',
                  filter: (file) => file.extension === 'md',
                },
              },
              {
                name: t('settings.useFrontmatterTitle.name'),
                desc: t('settings.useFrontmatterTitle.desc'),
                control: {
                  type: 'toggle',
                  key: 'useFrontmatterTitle',
                  defaultValue: DEFAULT_SETTINGS.useFrontmatterTitle,
                },
              },
              {
                name: t('settings.annotationDir.name'),
                desc: t('settings.annotationDir.desc'),
                control: {
                  type: 'text',
                  key: 'annotationDir',
                  defaultValue: DEFAULT_SETTINGS.annotationDir,
                  placeholder: DEFAULT_SETTINGS.annotationDir,
                },
              },
              {
                name: t('settings.whitelist.name'),
                desc: t('settings.whitelist.desc'),
                control: {
                  type: 'textarea',
                  key: 'sourceFolderWhitelist',
                  defaultValue: DEFAULT_SETTINGS.sourceFolderWhitelist,
                  placeholder: t('settings.whitelist.placeholder'),
                  rows: 3,
                },
              },
              {
                name: t('settings.releaseNotes.name'),
                desc: t('settings.releaseNotes.desc'),
                control: {
                  type: 'toggle',
                  key: 'showReleaseNotesOnUpdate',
                  defaultValue: DEFAULT_SETTINGS.showReleaseNotesOnUpdate,
                },
              },
              {
                name: t('settings.releaseNotes.button'),
                action: () => {
                  this.plugin.openReleaseNotes();
                },
              },
            ],
          },
        ],
      },
    ];
  }

  private async refreshPreview(): Promise<void> {
    const target = this.previewCodeEl;
    if (!target) return;

    const s = this.plugin.settings;
    const now = currentClock();
    const alias =
      s.linkAlias.trim() ||
      (s.anchorMode === 'block-id' ? t('link.source') : t('link.locate'));
    const previewTitle = t('settings.template.previewTitle');
    const fileLink = `[[Clippings/${previewTitle}|${previewTitle}]]`;
    const excerptLink = `[${alias}](<obsidian://jian?file=Clippings%2F${encodeURIComponent(previewTitle)}.md&quote=...>)`;
    const sourceLink =
      s.anchorMode === 'block-id'
        ? `[[Clippings/${previewTitle}#^a83f21|${alias}]]`
        : s.includeFileLink
          ? `${fileLink} · ${excerptLink}`
          : excerptLink;

    try {
      const rendered = await renderTemplatePreviewWasm(s.excerptTemplate, {
        content: t('settings.template.previewContent'),
        source_link: sourceLink,
        file_link: fileLink,
        excerpt_link: excerptLink,
        title: previewTitle,
        section: t('settings.template.previewSection'),
        block_id: s.anchorMode === 'block-id' ? '^a83f21' : '',
        date: now.format('YYYY-MM-DD'),
        time: now.format('HH:mm'),
      });
      target.setText(rendered);
    } catch {
      target.setText(s.excerptTemplate);
    }
  }
}
