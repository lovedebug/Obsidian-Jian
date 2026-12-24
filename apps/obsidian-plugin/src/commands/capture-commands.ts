import { App, MarkdownView, Menu, Plugin, moment } from 'obsidian';

import type { MarginSettings } from '../settings/types';
import { executeCapture, executeHighlightOnly, isPathAllowedByWhitelist } from '../services/capture-service';
import { t } from '../services/i18n';
import { MARGIN_ICON_ID } from '../ui/icons';
import { promptForTargetNote } from '../ui/note-suggester';

function populateCaptureMenu(
  app: App,
  menu: Menu,
  view: MarkdownView,
  getSettings: () => MarginSettings,
  explicitDomRange?: Range,
): void {
  const today = moment().format('YYYY-MM-DD');

  menu.addItem((item) => {
    item
      .setTitle(t('menu.captureDailyDated', { date: today }))
      .setIcon(MARGIN_ICON_ID)
      .onClick(() => {
        void executeCapture(app, getSettings(), view, { explicitDomRange });
      });
  });

  menu.addItem((item) => {
    item
      .setTitle(t('menu.captureNote'))
      .setIcon('file-plus')
      .onClick(() => {
        void (async () => {
          const target = await promptForTargetNote(app, view.file?.path ?? null);
          if (!target) return;
          await executeCapture(app, getSettings(), view, {
            targetFile: target,
            explicitDomRange,
          });
        })();
      });
  });

  menu.addItem((item) => {
    item
      .setTitle(t('menu.highlightOnly'))
      .setIcon('highlighter')
      .onClick(() => {
        void executeHighlightOnly(app, view, explicitDomRange);
      });
  });
}

/**
 * Registers Obsidian commands (with no hardcoded default hotkeys per Community Plugin guidelines)
 * and context menus for both Editing/Live Preview and Reading View.
 */
export function registerCaptureCommandsAndMenus(
  plugin: Plugin,
  getSettings: () => MarginSettings,
  openReleaseNotes: () => void,
): void {
  const { app } = plugin;

  plugin.addCommand({
    id: 'capture-to-daily-note',
    name: t('command.captureDaily'),
    icon: MARGIN_ICON_ID,
    checkCallback: (checking) => {
      const view = app.workspace.getActiveViewOfType(MarkdownView);
      if (!view || !view.file) return false;
      if (checking) return true;
      void executeCapture(app, getSettings(), view);
      return true;
    },
  });

  plugin.addCommand({
    id: 'capture-to-note',
    name: t('command.captureNote'),
    icon: 'file-plus',
    checkCallback: (checking) => {
      const view = app.workspace.getActiveViewOfType(MarkdownView);
      if (!view || !view.file) return false;
      if (checking) return true;
      void (async () => {
        const target = await promptForTargetNote(app, view.file?.path ?? null);
        if (!target) return;
        await executeCapture(app, getSettings(), view, { targetFile: target });
      })();
      return true;
    },
  });

  plugin.addCommand({
    id: 'highlight-only',
    name: t('command.highlightOnly'),
    icon: 'highlighter',
    checkCallback: (checking) => {
      const view = app.workspace.getActiveViewOfType(MarkdownView);
      if (!view || !view.file) return false;
      if (checking) return true;
      void executeHighlightOnly(app, view);
      return true;
    },
  });

  plugin.addCommand({
    id: 'show-release-notes',
    name: t('command.showReleaseNotes'),
    icon: MARGIN_ICON_ID,
    callback: () => {
      openReleaseNotes();
    },
  });

  // Editor right-click context menu (Live Preview & Source mode)
  plugin.registerEvent(
    app.workspace.on('editor-menu', (menu, _editor, info) => {
      if (!(info instanceof MarkdownView) || !info.file) return;
      if (!isPathAllowedByWhitelist(info.file.path, getSettings().sourceFolderWhitelist)) return;
      menu.addSeparator();
      populateCaptureMenu(app, menu, info, getSettings);
    }),
  );

  // Reading View right-click context menu when prose is selected
  plugin.registerDomEvent(document, 'contextmenu', (event: MouseEvent) => {
    const view = app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || !view.file || view.getMode() !== 'preview') return;

    const previewRoot = view.containerEl.querySelector<HTMLElement>('.markdown-preview-view');
    if (!previewRoot || !previewRoot.contains(event.target as Node)) return;
    if (!isPathAllowedByWhitelist(view.file.path, getSettings().sourceFolderWhitelist)) return;

    const selection = document.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    if (!previewRoot.contains(range.startContainer) || !previewRoot.contains(range.endContainer)) {
      return;
    }

    event.preventDefault();
    const menu = new Menu();
    populateCaptureMenu(app, menu, view, getSettings, range.cloneRange());
    menu.showAtMouseEvent(event);
  });
}
