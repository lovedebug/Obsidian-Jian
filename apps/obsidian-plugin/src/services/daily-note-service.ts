import { App, TFile, TFolder, moment, normalizePath } from 'obsidian';

import type { MarginSettings } from '../settings/types';

export interface ResolvedDailyNoteConfig {
  folder: string;
  format: string;
  template: string;
}

export interface DateFormatter {
  format(pattern: string): string;
}

/** Strictly typed wrapper around Obsidian's bundled moment() clock. */
export function currentClock(): DateFormatter {
  const m = (moment as unknown as () => DateFormatter)();
  return m;
}

function cleanVaultSubpath(raw: string): string {
  return raw.trim().replace(/^\/+|\/+$/g, '');
}

/** Reads Obsidian's built-in Daily Notes plugin configuration (`daily-notes.json`). */
export async function readCoreDailyNoteConfig(
  app: App,
): Promise<ResolvedDailyNoteConfig | null> {
  const configPath = normalizePath(`${app.vault.configDir}/daily-notes.json`);
  try {
    const exists = await app.vault.adapter.exists(configPath);
    if (!exists) return null;
    const raw = await app.vault.adapter.read(configPath);
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      folder: typeof parsed.folder === 'string' ? cleanVaultSubpath(parsed.folder) : '',
      format:
        typeof parsed.format === 'string' && parsed.format.trim()
          ? parsed.format.trim()
          : 'YYYY-MM-DD',
      template:
        typeof parsed.template === 'string'
          ? cleanVaultSubpath(parsed.template.replace(/\.md$/i, ''))
          : '',
    };
  } catch {
    return null;
  }
}

/** Resolves effective Daily Note config by layering Margin overrides on top of core Daily Notes settings. */
export async function resolveDailyNoteConfig(
  app: App,
  settings: MarginSettings,
): Promise<ResolvedDailyNoteConfig> {
  const core = await readCoreDailyNoteConfig(app);

  const folderOverride = cleanVaultSubpath(settings.dailyNoteFolder);
  const formatOverride = settings.dailyNoteFormat.trim();
  const templateOverride = cleanVaultSubpath(settings.dailyNoteTemplate.replace(/\.md$/i, ''));

  return {
    folder: folderOverride || (core ? core.folder : 'Daily'),
    format: formatOverride || (core ? core.format : 'YYYY-MM-DD'),
    template: templateOverride || (core ? core.template : ''),
  };
}

/** Computes the normalized vault path for the daily note on `now`. */
export function buildDailyNotePath(
  config: ResolvedDailyNoteConfig,
  now: DateFormatter = currentClock(),
): string {
  const formatted = cleanVaultSubpath(now.format(config.format)) || now.format('YYYY-MM-DD');
  const rawPath = config.folder ? `${config.folder}/${formatted}.md` : `${formatted}.md`;
  return normalizePath(rawPath);
}

/** Renders standard Obsidian daily note template tokens (`{{date}}`, `{{time}}`, `{{title}}`). */
export function renderDailyNoteTemplate(
  templateContent: string,
  title: string,
  now: DateFormatter = currentClock(),
): string {
  return templateContent
    .replace(/\{\{\s*date(?::([^}]+))?\s*\}\}/gi, (_m, fmt?: string) =>
      now.format(fmt?.trim() || 'YYYY-MM-DD'),
    )
    .replace(/\{\{\s*time(?::([^}]+))?\s*\}\}/gi, (_m, fmt?: string) =>
      now.format(fmt?.trim() || 'HH:mm'),
    )
    .replace(/\{\{\s*title\s*\}\}/gi, title);
}

async function ensureFolderExists(app: App, folderPath: string): Promise<void> {
  const normalized = normalizePath(folderPath);
  if (!normalized || normalized === '.' || normalized === '/') return;
  const existing = app.vault.getAbstractFileByPath(normalized);
  if (existing instanceof TFolder) return;

  const segments = normalized.split('/');
  let current = '';
  for (const segment of segments) {
    current = current ? `${current}/${segment}` : segment;
    const node = app.vault.getAbstractFileByPath(current);
    if (!node) {
      await app.vault.createFolder(current);
    }
  }
}

export interface DailyNoteResolution {
  file: TFile | null;
  path: string;
  initialContent: string;
  needsCreation: boolean;
}

/**
 * Inspects today's daily note without mutating disk yet, preparing the initial content
 * (from template or `# <title>`) so the capture transaction remains atomic.
 */
export async function prepareDailyNote(
  app: App,
  settings: MarginSettings,
  now: DateFormatter = currentClock(),
): Promise<DailyNoteResolution> {
  const config = await resolveDailyNoteConfig(app, settings);
  const path = buildDailyNotePath(config, now);
  const existing = app.vault.getAbstractFileByPath(path);

  if (existing instanceof TFile) {
    const content = await app.vault.read(existing);
    return {
      file: existing,
      path,
      initialContent: content,
      needsCreation: false,
    };
  }

  const basename = path.split('/').pop()?.replace(/\.md$/i, '') ?? now.format('YYYY-MM-DD');
  let initialContent = `# ${basename}\n`;

  if (config.template) {
    const templatePath = normalizePath(
      config.template.endsWith('.md') ? config.template : `${config.template}.md`,
    );
    const tplFile = app.vault.getAbstractFileByPath(templatePath);
    if (tplFile instanceof TFile) {
      const rawTpl = await app.vault.read(tplFile);
      initialContent = renderDailyNoteTemplate(rawTpl, basename, now);
    }
  }

  return {
    file: null,
    path,
    initialContent,
    needsCreation: true,
  };
}

/** Creates the daily note file (and any missing parent directories) with the provided content. */
export async function createNoteAtPath(
  app: App,
  path: string,
  content: string,
): Promise<TFile> {
  const normalized = normalizePath(path);
  const slashIdx = normalized.lastIndexOf('/');
  if (slashIdx > 0) {
    await ensureFolderExists(app, normalized.slice(0, slashIdx));
  }
  return app.vault.create(normalized, content);
}
