import { MarkdownView, Notice, Platform, Plugin, TFile } from 'obsidian';

import { registerCaptureCommandsAndMenus } from './commands/capture-commands';
import {
  promptAddAnnotationForView,
  removeHighlightForView,
} from './services/annotation-actions';
import { AnnotationIndex } from './services/annotation-index';
import {
  handleSourceNoteRename,
  migrateAnnotationDirectory,
} from './services/annotation-migration-service';
import { AnnotationWriteService } from './services/annotation-write-service';
import { setCaptureAnnotationBridge } from './services/capture-service';
import { clearReadingViewHighlight } from './services/excerpt-anchor';
import { t } from './services/i18n';
import { handleJianProtocolUri } from './services/protocol-service';
import {
  SelectionGroup,
  ensureWasmReady,
  validateAnnotationPathWasm,
} from './services/wasm-bridge';
import { MarginSettingTab, openHotkeysForJian } from './settings/settings-tab';
import { DEFAULT_SETTINGS, MarginSettings } from './settings/types';
import {
  consumeLastClickedBadgeRect,
  createReadingAnnotationPostProcessor,
  refreshEditorAnnotationBadges,
} from './ui/annotation-badges';
import { AnnotationThreadPopover } from './ui/annotation-popover';
import {
  AnnotationSheetModal,
  AnnotationViewDeps,
  JIAN_ANNOTATIONS_VIEW_TYPE,
  JianAnnotationSideView,
} from './ui/annotation-view';
import {
  HighlightPopoverController,
  PopoverCaptureTarget,
} from './ui/highlight-popover';
import { registerJianIcons } from './ui/icons';
import { ReleaseNotesModal } from './ui/release-notes-modal';

export default class JianPlugin extends Plugin {
  settings: MarginSettings = { ...DEFAULT_SETTINGS };
  annotationIndex = new AnnotationIndex();
  annotationWriter!: AnnotationWriteService;
  private highlightPopover: HighlightPopoverController | null = null;
  private annotationPopover: AnnotationThreadPopover | null = null;
  private detachHighlightPopover: (() => void) | null = null;
  private openAnnotationForBadge: ((sourcePath: string, sid: string) => void) | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.annotationWriter = new AnnotationWriteService(this.app, this.annotationIndex);
    setCaptureAnnotationBridge({ index: this.annotationIndex, writer: this.annotationWriter });

    registerJianIcons();

    // Warm up the inlined Rust WebAssembly core in the background.
    void ensureWasmReady();

    const viewDeps: AnnotationViewDeps = {
      app: this.app,
      index: this.annotationIndex,
      writer: this.annotationWriter,
      getAnnotationDir: () => this.settings.annotationDir,
      onRefreshViews: () => this.refreshAnnotationViews(),
    };
    this.annotationPopover = new AnnotationThreadPopover(viewDeps);

    const openAnnotationForBadge = (sourcePath: string, sid: string): void => {
      const anchorRect = consumeLastClickedBadgeRect();
      if (Platform.isMobile) {
        new AnnotationSheetModal(viewDeps, sourcePath, sid).open();
      } else {
        void this.annotationPopover?.open({
          sourcePath,
          sid,
          anchorRect,
          onOpenSidebar: (p) => {
            void this.activateAnnotationsSideView(p);
          },
        });
      }
    };
    this.openAnnotationForBadge = openAnnotationForBadge;

    this.registerView(
      JIAN_ANNOTATIONS_VIEW_TYPE,
      (leaf) => new JianAnnotationSideView(leaf, viewDeps),
    );

    this.registerMarkdownPostProcessor(
      createReadingAnnotationPostProcessor(
        this.annotationIndex,
        openAnnotationForBadge,
        () => this.settings.annotationBadgeStyle,
      ),
    );

    this.highlightPopover = new HighlightPopoverController(
      this.app,
      () => this.settings,
      async (path) => {
        this.settings.defaultTargetNote = path;
        await this.saveSettings();
      },
      {
        onAnnotate: async (view, target) => {
          await promptAddAnnotationForView(
            this.app,
            this.settings,
            this.annotationIndex,
            this.annotationWriter,
            view,
            target,
            () => this.refreshAnnotationViews(),
            this.annotationPopover,
            (p) => {
              void this.activateAnnotationsSideView(p);
            },
          );
        },
        onViewAnnotations: async (view, target) => {
          const path = view.file?.path;
          if (!path) return;
          const matched = this.findGroupForPopoverTarget(view, target);
          if (Platform.isMobile) {
            new AnnotationSheetModal(viewDeps, path, matched?.sid).open();
          } else if (matched?.sid) {
            const sel = window.getSelection();
            const anchorRect =
              target.explicitDomRange?.getBoundingClientRect() ??
              (sel && sel.rangeCount > 0 ? sel.getRangeAt(0).getBoundingClientRect() : null);
            await this.annotationPopover?.open({
              sourcePath: path,
              sid: matched.sid,
              anchorRect,
              onOpenSidebar: (p) => {
                void this.activateAnnotationsSideView(p);
              },
            });
          } else {
            await this.activateAnnotationsSideView(path);
          }
        },
        onRemoveHighlight: async (view, target) => {
          await removeHighlightForView(
            this.app,
            this.annotationIndex,
            this.annotationWriter,
            view,
            target,
            () => this.refreshAnnotationViews(),
          );
        },
        getAnnotationCount: (view, target) => {
          const matched = this.findGroupForPopoverTarget(view, target);
          return matched ? matched.notes.length : 0;
        },
      },
    );
    this.detachHighlightPopover = this.highlightPopover.attach(document);

    this.registerEvent(
      this.app.workspace.on('active-leaf-change', () => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        this.highlightPopover?.seedEditorBaseline(view);
        if (view?.file) {
          this.syncSideViewToPath(view.file.path);
        }
        if (this.openAnnotationForBadge) {
          refreshEditorAnnotationBadges(
            view,
            this.annotationIndex,
            this.openAnnotationForBadge,
            () => this.settings.annotationBadgeStyle,
          );
        }
      }),
    );

    this.registerEvent(
      this.app.workspace.on('editor-change', (editor, info) => {
        if (info instanceof MarkdownView) {
          this.highlightPopover?.handleEditorChange(editor, info);
          if (this.openAnnotationForBadge) {
            refreshEditorAnnotationBadges(
              info,
              this.annotationIndex,
              this.openAnnotationForBadge,
              () => this.settings.annotationBadgeStyle,
            );
          }
        }
      }),
    );

    // Vault event sync for `*.jian.md` modifications, deletions, and source note renames
    const lastCorruptNoticeAt = new Map<string, number>();
    this.registerEvent(
      this.app.vault.on('modify', (file) => {
        if (!(file instanceof TFile)) return;
        if (!file.path.toLowerCase().endsWith('.jian.md')) return;
        if (this.annotationWriter.isRecentSelfWrite(file.path)) return;
        void this.app.vault.cachedRead(file).then(async (content) => {
          await this.annotationIndex.upsertFile(file.path, content);
          const isCorrupt = this.annotationIndex
            .getCorruptFiles()
            .some((c) => c.filePath === file.path);
          if (isCorrupt) {
            const now = Date.now();
            const prev = lastCorruptNoticeAt.get(file.path) ?? 0;
            if (now - prev > 5000) {
              lastCorruptNoticeAt.set(file.path, now);
              new Notice(t('notice.annotationCorrupt', { name: file.basename }), 7000);
            }
          }
          this.refreshAnnotationViews();
        });
      }),
    );

    this.registerEvent(
      this.app.vault.on('delete', (file) => {
        if (!(file instanceof TFile)) return;
        if (!file.path.toLowerCase().endsWith('.jian.md')) return;
        if (this.annotationWriter.isRecentSelfWrite(file.path)) return;
        void this.annotationIndex.removeFile(file.path).then(() => {
          this.refreshAnnotationViews();
        });
      }),
    );

    this.registerEvent(
      this.app.vault.on('rename', (file, oldPath) => {
        if (!(file instanceof TFile)) return;
        if (file.path.toLowerCase().endsWith('.jian.md')) {
          void this.annotationIndex.rebuild(this.app.vault, this.settings.annotationDir).then(() => {
            this.refreshAnnotationViews();
          });
          return;
        }
        void handleSourceNoteRename(
          this.app,
          this.annotationIndex,
          this.settings.annotationDir,
          oldPath,
          file.path,
          file.basename,
        ).then((changed) => {
          if (changed) this.refreshAnnotationViews();
        });
      }),
    );

    registerCaptureCommandsAndMenus(
      this,
      () => this.settings,
      this.highlightPopover,
      () => this.openReleaseNotes(),
      (view, explicitDomRange) => {
        void promptAddAnnotationForView(
          this.app,
          this.settings,
          this.annotationIndex,
          this.annotationWriter,
          view,
          explicitDomRange ? { explicitDomRange } : undefined,
          () => this.refreshAnnotationViews(),
          this.annotationPopover,
          (p) => {
            void this.activateAnnotationsSideView(p);
          },
        );
      },
    );

    // Phase 3 Annotation Commands (zero hardcoded hotkeys per Obsidian guidelines)
    this.addCommand({
      id: 'add-annotation',
      name: t('command.addAnnotation'),
      icon: 'pencil',
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view || !view.file) return false;
        if (checking) return true;
        void promptAddAnnotationForView(
          this.app,
          this.settings,
          this.annotationIndex,
          this.annotationWriter,
          view,
          undefined,
          () => this.refreshAnnotationViews(),
          this.annotationPopover,
          (p) => {
            void this.activateAnnotationsSideView(p);
          },
        );
        return true;
      },
    });

    this.addCommand({
      id: 'open-annotations-panel',
      name: t('command.openAnnotationsPanel'),
      icon: 'message-square',
      callback: () => {
        const activePath = this.app.workspace.getActiveFile()?.path ?? null;
        if (Platform.isMobile && activePath) {
          new AnnotationSheetModal(viewDeps, activePath).open();
        } else {
          void this.activateAnnotationsSideView(activePath);
        }
      },
    });

    this.addCommand({
      id: 'remove-highlight',
      name: t('command.removeHighlight'),
      icon: 'trash-2',
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view || !view.file) return false;
        if (checking) return true;
        void removeHighlightForView(
          this.app,
          this.annotationIndex,
          this.annotationWriter,
          view,
          undefined,
          () => this.refreshAnnotationViews(),
        );
        return true;
      },
    });

    this.registerObsidianProtocolHandler('jian', (params) => {
      void handleJianProtocolUri(this.app, params, this.annotationIndex, (sourcePath, sid) => {
        if (Platform.isMobile) {
          new AnnotationSheetModal(viewDeps, sourcePath, sid).open();
        } else if (sid) {
          void this.annotationPopover?.open({
            sourcePath,
            sid,
            onOpenSidebar: (p) => {
              void this.activateAnnotationsSideView(p);
            },
          });
        } else {
          void this.activateAnnotationsSideView(sourcePath);
        }
      });
    });

    this.addSettingTab(new MarginSettingTab(this.app, this));

    this.app.workspace.onLayoutReady(() => {
      void this.maybeShowReleaseNotes();
      void this.annotationIndex.rebuild(this.app.vault, this.settings.annotationDir).then(() => {
        this.refreshAnnotationViews();
      });
    });
  }

  onunload(): void {
    setCaptureAnnotationBridge(null);
    this.detachHighlightPopover?.();
    this.detachHighlightPopover = null;
    this.highlightPopover?.hide();
    this.highlightPopover = null;
    this.annotationPopover?.hide();
    this.annotationPopover = null;
    this.annotationIndex.clear();
    clearReadingViewHighlight(document);
  }

  async changeAnnotationDir(newDir: string): Promise<string> {
    const validated = await validateAnnotationPathWasm({ annotation_dir: newDir });
    const res = await migrateAnnotationDirectory(
      this.app,
      this.annotationIndex,
      this.settings.annotationDir,
      validated.normalized_dir,
    );
    if (res.migratedCount > 0) {
      new Notice(
        t('notice.annotationMigrated', {
          count: String(res.migratedCount),
          dir: res.newDir,
        }),
      );
    }
    this.refreshAnnotationViews();
    return res.newDir;
  }

  openReleaseNotes(): void {
    new ReleaseNotesModal(this.app, this.manifest.version, () => {
      openHotkeysForJian(this.app);
    }).open();
  }

  private findGroupForPopoverTarget(
    view: MarkdownView,
    target: PopoverCaptureTarget,
  ): SelectionGroup | null {
    const path = view.file?.path;
    if (!path) return null;
    const doc = this.annotationIndex.getBySourcePath(path);
    if (!doc || doc.groups.length === 0) return null;

    let selectedSnippet = '';
    if (target.explicitDomRange) {
      selectedSnippet = target.explicitDomRange.toString();
    } else if (view.getMode() === 'source') {
      const text = view.editor.getValue();
      const range = target.explicitUtf16Range;
      if (range && range.end > range.start) {
        selectedSnippet = text.slice(range.start, range.end);
      } else {
        const pos = range ? range.start : view.editor.posToOffset(view.editor.getCursor());
        const open = text.lastIndexOf('==', pos);
        const close = text.indexOf('==', Math.max(pos, open + 2));
        if (open !== -1 && close !== -1 && open <= pos && pos <= close + 2) {
          selectedSnippet = text.slice(open + 2, close);
        }
      }
    }

    const norm = selectedSnippet.replace(/==/g, '').replace(/\s+/g, ' ').trim();
    if (!norm) return null;

    return (
      doc.groups.find((g) => {
        const gNorm = g.exact.replace(/\s+/g, ' ').trim();
        return gNorm === norm || gNorm.includes(norm) || norm.includes(gNorm);
      }) ?? null
    );
  }

  private async activateAnnotationsSideView(
    sourcePath: string | null,
    focusSid?: string,
  ): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(JIAN_ANNOTATIONS_VIEW_TYPE)[0];
    const leaf = existing ?? this.app.workspace.getRightLeaf(false);
    if (!leaf) return;
    if (!existing) {
      await leaf.setViewState({ type: JIAN_ANNOTATIONS_VIEW_TYPE, active: true });
    }
    await this.app.workspace.revealLeaf(leaf);
    if (leaf.view instanceof JianAnnotationSideView) {
      await leaf.view.setSource(sourcePath, focusSid);
    }
  }

  private syncSideViewToPath(sourcePath: string): void {
    for (const leaf of this.app.workspace.getLeavesOfType(JIAN_ANNOTATIONS_VIEW_TYPE)) {
      if (leaf.view instanceof JianAnnotationSideView) {
        void leaf.view.setSource(sourcePath);
      }
    }
  }

  private refreshAnnotationViews(): void {
    for (const leaf of this.app.workspace.getLeavesOfType(JIAN_ANNOTATIONS_VIEW_TYPE)) {
      if (leaf.view instanceof JianAnnotationSideView) {
        void leaf.view.render();
      }
    }
    void this.annotationPopover?.refreshIfOpen();
    if (this.openAnnotationForBadge) {
      for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
        if (leaf.view instanceof MarkdownView) {
          if (leaf.view.getMode() === 'source') {
            refreshEditorAnnotationBadges(
              leaf.view,
              this.annotationIndex,
              this.openAnnotationForBadge,
              () => this.settings.annotationBadgeStyle,
            );
          } else {
            leaf.view.previewMode?.rerender(true);
          }
        }
      }
    }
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
    this.refreshAnnotationViews();
  }
}
