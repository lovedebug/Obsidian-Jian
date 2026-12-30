import {
  App,
  Component,
  MarkdownRenderer,
  Notice,
  Plugin,
  PluginSettingTab,
  SettingDefinitionItem,
  setIcon,
} from 'obsidian';

import { currentClock } from '../services/daily-note-service';
import { t } from '../services/i18n';
import { renderTemplatePreviewWasm } from '../services/wasm-bridge';
import { createBadgeElement } from '../ui/annotation-badges';
import { JIAN_ICON_ID } from '../ui/icons';
import {
  AnchorMode,
  AnnotationBadgeStyle,
  DEFAULT_EXCERPT_TEMPLATE,
  DEFAULT_SETTINGS,
  EXCERPT_TEMPLATE_PRESETS,
  ExcerptTemplatePresetId,
  MarginSettings,
} from './types';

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

const TEMPLATE_VARIABLES = [
  '{{content}}',
  '{{excerpt_link}}',
  '{{section_link}}',
  '{{source_link}}',
  '{{title}}',
  '{{section}}',
  '{{date}}',
  '{{time}}',
] as const;

export class MarginSettingTab extends PluginSettingTab {
  private previewRenderedEl: HTMLElement | null = null;
  private previewCodeEl: HTMLElement | null = null;
  private previewComponent: Component | null = null;
  private previewMode: 'preview' | 'source' = 'preview';
  private customEditorOpen = false;
  private previewSeq = 0;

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
            render: (setting) => {
              const el = setting.settingEl;
              el.empty();
              el.addClass('margin-template-preview-row');

              const wrap = el.createDiv({ cls: 'jian-tpl-designer' });

              // Title & description
              const info = wrap.createDiv({ cls: 'jian-tpl-info' });
              info.createDiv({ cls: 'setting-item-name', text: t('settings.template.name') });
              info.createDiv({ cls: 'setting-item-description', text: t('settings.template.desc') });

              const detectPreset = (tpl: string): ExcerptTemplatePresetId | 'custom' => {
                for (const [id, val] of Object.entries(EXCERPT_TEMPLATE_PRESETS) as [
                  ExcerptTemplatePresetId,
                  string,
                ][]) {
                  if (val === tpl) return id;
                }
                return 'custom';
              };

              // Compact top control bar: [Excerpt format] + [Badge style]
              const controlsBar = wrap.createDiv({ cls: 'jian-tpl-controls' });

              const presetBar = controlsBar.createDiv({ cls: 'jian-tpl-preset-bar' });
              presetBar.createSpan({
                cls: 'jian-tpl-row-label',
                text: t('settings.template.presetLabel'),
              });
              const presetEntries: { id: ExcerptTemplatePresetId | 'custom'; label: string }[] = [
                { id: 'minimal', label: t('settings.template.preset.minimal') },
                { id: 'quote', label: t('settings.template.preset.quote') },
                { id: 'callout', label: t('settings.template.preset.callout') },
                { id: 'custom', label: t('settings.template.preset.custom') },
              ];

              const presetButtons = new Map<
                ExcerptTemplatePresetId | 'custom',
                HTMLButtonElement
              >();

              const badgeBar = controlsBar.createDiv({ cls: 'jian-tpl-preset-bar' });
              badgeBar.createSpan({
                cls: 'jian-tpl-row-label',
                text: t('settings.template.badgeLabel'),
              });
              const badgeEntries: { id: AnnotationBadgeStyle; label: string }[] = [
                { id: 'pill', label: t('settings.template.badge.pill') },
                { id: 'dot', label: t('settings.template.badge.dot') },
                { id: 'text', label: t('settings.template.badge.text') },
              ];
              const badgeButtons = new Map<AnnotationBadgeStyle, HTMLButtonElement>();
              const syncBadgeUi = (): void => {
                const cur = this.plugin.settings.annotationBadgeStyle ?? 'pill';
                for (const [id, btn] of badgeButtons.entries()) {
                  btn.toggleClass('is-active', id === cur);
                }
              };
              for (const entry of badgeEntries) {
                const btn = badgeBar.createEl('button', {
                  cls: 'clickable-icon jian-tpl-preset-btn',
                  text: entry.label,
                  attr: { type: 'button' },
                });
                badgeButtons.set(entry.id, btn);
                btn.addEventListener('click', () => {
                  this.plugin.settings.annotationBadgeStyle = entry.id;
                  syncBadgeUi();
                  void this.plugin.saveSettings();
                  void this.refreshPreview();
                });
              }
              syncBadgeUi();

              // Collapsible Custom editor box (defaults to classic template when opened from a preset)
              let customDraft =
                detectPreset(this.plugin.settings.excerptTemplate) === 'custom'
                  ? this.plugin.settings.excerptTemplate
                  : DEFAULT_EXCERPT_TEMPLATE;
              const customBox = wrap.createDiv({ cls: 'jian-tpl-custom-box' });
              const textarea = customBox.createEl('textarea', {
                cls: 'jian-tpl-textarea',
                attr: { rows: '3', placeholder: DEFAULT_EXCERPT_TEMPLATE },
              });
              textarea.value = customDraft;

              const varsRow = customBox.createDiv({ cls: 'jian-tpl-vars-row' });
              varsRow.createSpan({
                cls: 'jian-tpl-vars-label',
                text: t('settings.template.varsHint'),
              });
              for (const token of TEMPLATE_VARIABLES) {
                const chip = varsRow.createEl('button', {
                  cls: 'clickable-icon jian-tpl-var-chip',
                  text: token,
                  attr: { type: 'button' },
                });
                chip.addEventListener('click', () => {
                  const start = textarea.selectionStart ?? textarea.value.length;
                  const end = textarea.selectionEnd ?? start;
                  const next =
                    textarea.value.slice(0, start) + token + textarea.value.slice(end);
                  textarea.value = next;
                  customDraft = next;
                  textarea.focus();
                  textarea.setSelectionRange(start + token.length, start + token.length);
                  this.plugin.settings.excerptTemplate = next;
                  this.customEditorOpen = true;
                  syncPresetUi();
                  void this.plugin.saveSettings();
                  void this.refreshPreview();
                });
              }

              const syncPresetUi = (): void => {
                const current = detectPreset(this.plugin.settings.excerptTemplate);
                const showCustom = this.customEditorOpen || current === 'custom';
                customBox.toggleClass('is-hidden', !showCustom);
                for (const [id, btn] of presetButtons.entries()) {
                  const isActive =
                    id === 'custom' ? showCustom : !showCustom && id === current;
                  btn.toggleClass('is-active', isActive);
                }
              };

              for (const entry of presetEntries) {
                const btn = presetBar.createEl('button', {
                  cls: 'clickable-icon jian-tpl-preset-btn',
                  text: entry.label,
                  attr: { type: 'button' },
                });
                presetButtons.set(entry.id, btn);
                btn.addEventListener('click', () => {
                  if (entry.id === 'custom') {
                    this.customEditorOpen = true;
                    textarea.value = customDraft;
                    this.plugin.settings.excerptTemplate = customDraft;
                    syncPresetUi();
                    textarea.focus();
                    void this.plugin.saveSettings();
                    void this.refreshPreview();
                  } else {
                    const nextTpl = EXCERPT_TEMPLATE_PRESETS[entry.id];
                    this.customEditorOpen = false;
                    this.plugin.settings.excerptTemplate = nextTpl;
                    syncPresetUi();
                    void this.plugin.saveSettings();
                    void this.refreshPreview();
                  }
                });
              }

              textarea.addEventListener('input', () => {
                customDraft = textarea.value;
                this.plugin.settings.excerptTemplate = textarea.value;
                this.customEditorOpen = true;
                syncPresetUi();
                void this.plugin.saveSettings();
                void this.refreshPreview();
              });

              // Live Preview container with [Preview | Source] toggle
              const previewWrap = wrap.createDiv({ cls: 'margin-template-preview-wrap' });
              const previewHeader = previewWrap.createDiv({
                cls: 'margin-template-preview-header',
              });
              previewHeader.createSpan({
                cls: 'margin-template-preview-title',
                text: t('settings.template.preview'),
              });

              const modeToggle = previewHeader.createDiv({ cls: 'jian-tpl-mode-toggle' });
              const btnPreview = modeToggle.createEl('button', {
                cls: 'clickable-icon jian-tpl-mode-btn',
                text: t('settings.template.modePreview'),
                attr: { type: 'button' },
              });
              const btnSource = modeToggle.createEl('button', {
                cls: 'clickable-icon jian-tpl-mode-btn',
                text: t('settings.template.modeSource'),
                attr: { type: 'button' },
              });

              const renderedEl = previewWrap.createDiv({
                cls: 'jian-tpl-preview-rendered markdown-rendered',
              });
              const codeEl = previewWrap.createEl('pre', { cls: 'margin-template-preview' });
              this.previewRenderedEl = renderedEl;
              this.previewCodeEl = codeEl;

              const syncModeUi = (): void => {
                btnPreview.toggleClass('is-active', this.previewMode === 'preview');
                btnSource.toggleClass('is-active', this.previewMode === 'source');
                renderedEl.toggleClass('is-hidden', this.previewMode !== 'preview');
                codeEl.toggleClass('is-hidden', this.previewMode !== 'source');
              };

              btnPreview.addEventListener('click', () => {
                this.previewMode = 'preview';
                syncModeUi();
              });
              btnSource.addEventListener('click', () => {
                this.previewMode = 'source';
                syncModeUi();
              });

              this.previewComponent?.unload();
              this.previewComponent = new Component();
              this.previewComponent.load();

              syncPresetUi();
              syncModeUi();
              void this.refreshPreview();

              return () => {
                this.previewSeq += 1;
                this.previewComponent?.unload();
                this.previewComponent = null;
                this.previewRenderedEl = null;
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
    const codeTarget = this.previewCodeEl;
    const renderedTarget = this.previewRenderedEl;
    if (!codeTarget && !renderedTarget) return;

    const seq = ++this.previewSeq;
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

    const baseCtx = {
      source_link: sourceLink,
      file_link: fileLink,
      excerpt_link: excerptLink,
      title: previewTitle,
      section: t('settings.template.previewSection'),
      block_id: s.anchorMode === 'block-id' ? '^a83f21' : '',
      date: now.format('YYYY-MM-DD'),
      time: now.format('HH:mm'),
    };

    let combinedMd: string;
    try {
      const [first, second] = await Promise.all([
        renderTemplatePreviewWasm(s.excerptTemplate, {
          ...baseCtx,
          content: t('settings.template.previewSingle'),
        }),
        renderTemplatePreviewWasm(s.excerptTemplate, {
          ...baseCtx,
          section: '',
          content: t('settings.template.previewContent'),
        }),
      ]);
      const isCompactList =
        s.excerptTemplate.trimStart().startsWith('- ') && !s.excerptTemplate.includes('\n\n');
      const joiner = isCompactList ? '\n' : '\n\n';
      combinedMd = `### ${fileLink}\n\n${first}${joiner}${second}`;
    } catch {
      combinedMd = s.excerptTemplate;
    }

    if (seq !== this.previewSeq) return;
    if (codeTarget) {
      codeTarget.setText(combinedMd);
    }
    if (renderedTarget && this.previewComponent) {
      renderedTarget.empty();
      await MarkdownRenderer.render(
        this.app,
        combinedMd,
        renderedTarget,
        '',
        this.previewComponent,
      );
      if (seq !== this.previewSeq) return;

      // Inject live annotation badge on the 1st excerpt (count=1) and leave the 2nd unannotated (count=0)
      const badgeStyle = s.annotationBadgeStyle ?? 'pill';
      const demoCounts = [1, 0];
      const jumpLinks = Array.from(
        renderedTarget.querySelectorAll<HTMLAnchorElement>('a[href^="obsidian://jian?"]'),
      );
      jumpLinks.forEach((link, idx) => {
        link.addEventListener('click', (ev) => ev.preventDefault());
        const count = demoCounts[idx] ?? 0;
        if (count > 0) {
          const badge = createBadgeElement(count, badgeStyle);
          link.insertAdjacentElement('afterend', badge);
        }
      });
    }
  }
}
