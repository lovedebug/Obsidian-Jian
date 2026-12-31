import { App, MarkdownView, Menu, Plugin } from 'obsidian';

import type { MarginSettings } from '../settings/types';
import {
  executeCapture,
  executeHighlightOnly,
  isPathAllowedByWhitelist,
  resolveDefaultTargetFile,
} from '../services/capture-service';
import { t } from '../services/i18n';
import { HighlightPopoverController } from '../ui/highlight-popover';
import { JIAN_ICON_ID } from '../ui/icons';
import { promptForTargetNote } from '../ui/note-suggester';

function populateCaptureMenu(
  app: App,
  menu: Menu,
  view: MarkdownView,
  getSettings: () => MarginSettings,
  popover: HighlightPopoverController,
  explicitDomRange?: Range,
  onAddAnnotation?: (view: MarkdownView, explicitDomRange?: Range) => void,
): void {
  const settings = getSettings();
  const defaultFile = resolveDefaultTargetFile(app, settings);
  const usableDefault =
    defaultFile && defaultFile.path !== view.file?.path ? defaultFile : null;

  menu.addItem((item) => {
    item
      .setTitle(t('menu.captureDaily'))
      .setIcon(JIAN_ICON_ID)
      .onClick(() => {
        void executeCapture(app, getSettings(), view, { explicitDomRange });
      });
  });

  if (usableDefault) {
    menu.addItem((item) => {
      item
        .setTitle(t('menu.captureDefaultNote', { name: usableDefault.basename }))
        .setIcon('file-text')
        .onClick(() => {
          void executeCapture(app, getSettings(), view, {
            targetFile: usableDefault,
            explicitDomRange,
          });
        });
    });
  }

  menu.addItem((item) => {
    item
      .setTitle(usableDefault ? t('menu.chooseOtherNote') : t('menu.captureNote'))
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
        void runHighlightAndPopover(app, view, getSettings, popover, explicitDomRange);
      });
  });

  if (onAddAnnotation) {
    menu.addItem((item) => {
      item
        .setTitle(t('menu.addAnnotation'))
        .setIcon('pencil')
        .onClick(() => {
          onAddAnnotation(view, explicitDomRange);
        });
    });
  }
}

async function runHighlightAndPopover(
  app: App,
  view: MarkdownView,
  getSettings: () => MarginSettings,
  popover: HighlightPopoverController,
  explicitDomRange?: Range,
): Promise<void> {
  const doc = view.containerEl.ownerDocument;
  const anchor = popover.resolveSelectionAnchor(doc, view);
  const showPopover = getSettings().showSelectionPopup;

  popover.suppressAutoTrigger();
  const result = await executeHighlightOnly(app, view, explicitDomRange, {
    silentNotice: showPopover,
  });

  if (result.ok && showPopover && result.utf16Range) {
    const range = result.utf16Range;
    const open = () => {
      popover.showForHighlight(doc, view, anchor, { explicitUtf16Range: range });
    };
    const win = doc.defaultView;
    if (win) {
      win.requestAnimationFrame(open);
    } else {
      open();
    }
  }
}

/**
 * Registers Obsidian commands (with no hardcoded default hotkeys per Community Plugin guidelines)
 * and context menus for both Editing/Live Preview and Reading View.
 */
export function registerCaptureCommandsAndMenus(
  plugin: Plugin,
  getSettings: () => MarginSettings,
  popover: HighlightPopoverController,
  openReleaseNotes: () => void,
  onAddAnnotation?: (view: MarkdownView, explicitDomRange?: Range) => void,
): void {
  const { app } = plugin;

  plugin.addCommand({
    id: 'capture-to-daily-note',
    name: t('command.captureDaily'),
    icon: JIAN_ICON_ID,
    checkCallback: (checking) => {
      const view = app.workspace.getActiveViewOfType(MarkdownView);
      if (!view || !view.file) return false;
      if (checking) return true;
      popover.suppressAutoTrigger();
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
      void runHighlightAndPopover(app, view, getSettings, popover);
      return true;
    },
  });

  plugin.addCommand({
    id: 'show-release-notes',
    name: t('command.showReleaseNotes'),
    icon: JIAN_ICON_ID,
    callback: () => {
      openReleaseNotes();
    },
  });

  // Editor right-click context menu (Live Preview & Source mode on non-highlight prose)
  plugin.registerEvent(
    app.workspace.on('editor-menu', (menu, _editor, info) => {
      if (!(info instanceof MarkdownView) || !info.file) return;
      if (!isPathAllowedByWhitelist(info.file.path, getSettings().sourceFolderWhitelist)) return;
      menu.addSeparator();
      populateCaptureMenu(app, menu, info, getSettings, popover, undefined, onAddAnnotation);
    }),
  );

  // Reading View right-click context menu when non-highlighted prose is selected
  plugin.registerDomEvent(activeDocument, 'contextmenu', (event: MouseEvent) => {
    if (event.defaultPrevented) return;
    const view = app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || !view.file || view.getMode() !== 'preview') return;

    const previewRoot = view.containerEl.querySelector<HTMLElement>('.markdown-preview-view');
    if (!previewRoot || !previewRoot.contains(event.target as Node)) return;
    if (!isPathAllowedByWhitelist(view.file.path, getSettings().sourceFolderWhitelist)) return;

    const selection = activeDocument.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    if (!previewRoot.contains(range.startContainer) || !previewRoot.contains(range.endContainer)) {
      return;
    }

    event.preventDefault();
    const menu = new Menu();
    populateCaptureMenu(
      app,
      menu,
      view,
      getSettings,
      popover,
      range.cloneRange(),
      onAddAnnotation,
    );
    menu.showAtMouseEvent(event);
  });
}
