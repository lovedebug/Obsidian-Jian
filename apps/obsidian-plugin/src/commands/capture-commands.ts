import { MarkdownView, Menu, Plugin, moment } from 'obsidian';

import type { MarginSettings } from '../settings/types';
import { executeCapture, executeHighlightOnly, isPathAllowedByWhitelist } from '../services/capture-service';
import { t } from '../services/i18n';
import { promptForTargetNote } from '../services/note-suggester';

/**
 * Registers Obsidian commands (with no hardcoded default hotkeys per Community Plugin guidelines)
 * and context menus for both Editing/Live Preview and Reading View.
 */
export function registerCaptureCommandsAndMenus(
  plugin: Plugin,
  getSettings: () => MarginSettings,
): void {
  const { app } = plugin;

  // 1. Capture highlight to daily note (users bind Ctrl+Shift+H / Cmd+Shift+H in Settings -> Hotkeys)
  plugin.addCommand({
    id: 'capture-to-daily-note',
    name: t('command.captureDaily'),
    checkCallback: (checking) => {
      const view = app.workspace.getActiveViewOfType(MarkdownView);
      if (!view || !view.file) return false;
      if (checking) return true;
      void executeCapture(app, getSettings(), view);
      return true;
    },
  });

  // 2. Capture highlight to any chosen note
  plugin.addCommand({
    id: 'capture-to-note',
    name: t('command.captureNote'),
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

  // 3. Highlight selection only (cross-paragraph safe)
  plugin.addCommand({
    id: 'highlight-only',
    name: t('command.highlightOnly'),
    checkCallback: (checking) => {
      const view = app.workspace.getActiveViewOfType(MarkdownView);
      if (!view || !view.file) return false;
      if (checking) return true;
      void executeHighlightOnly(app, view);
      return true;
    },
  });

  // 4. Editor right-click context menu (Live Preview & Source mode)
  plugin.registerEvent(
    app.workspace.on('editor-menu', (menu, _editor, info) => {
      if (!(info instanceof MarkdownView) || !info.file) return;
      const settings = getSettings();
      if (!isPathAllowedByWhitelist(info.file.path, settings.sourceFolderWhitelist)) {
        return;
      }

      const today = moment().format('YYYY-MM-DD');
      menu.addSeparator();
      menu.addItem((item) => {
        item
          .setTitle(t('menu.captureDailyDated', { date: today }))
          .setIcon('calendar')
          .onClick(() => {
            void executeCapture(app, getSettings(), info);
          });
      });
      menu.addItem((item) => {
        item
          .setTitle(t('menu.captureNote'))
          .setIcon('file-plus')
          .onClick(() => {
            void (async () => {
              const target = await promptForTargetNote(app, info.file?.path ?? null);
              if (!target) return;
              await executeCapture(app, getSettings(), info, { targetFile: target });
            })();
          });
      });
      menu.addItem((item) => {
        item
          .setTitle(t('menu.highlightOnly'))
          .setIcon('highlighter')
          .onClick(() => {
            void executeHighlightOnly(app, info);
          });
      });
    }),
  );

  // 5. Reading View right-click context menu when prose is selected
  plugin.registerDomEvent(document, 'contextmenu', (event: MouseEvent) => {
    const view = app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || !view.file || view.getMode() !== 'preview') return;

    const previewRoot = view.containerEl.querySelector<HTMLElement>('.markdown-preview-view');
    if (!previewRoot || !previewRoot.contains(event.target as Node)) return;

    const settings = getSettings();
    if (!isPathAllowedByWhitelist(view.file.path, settings.sourceFolderWhitelist)) return;

    const selection = document.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    if (!previewRoot.contains(range.startContainer) || !previewRoot.contains(range.endContainer)) {
      return;
    }

    const clonedRange = range.cloneRange();
    const today = moment().format('YYYY-MM-DD');

    event.preventDefault();
    const menu = new Menu();
    menu.addItem((item) => {
      item
        .setTitle(t('menu.captureDailyDated', { date: today }))
        .setIcon('calendar')
        .onClick(() => {
          void executeCapture(app, getSettings(), view, { explicitDomRange: clonedRange });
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
              explicitDomRange: clonedRange,
            });
          })();
        });
    });
    menu.addItem((item) => {
      item
        .setTitle(t('menu.highlightOnly'))
        .setIcon('highlighter')
        .onClick(() => {
          void executeHighlightOnly(app, view, clonedRange);
        });
    });
    menu.showAtMouseEvent(event);
  });
}
