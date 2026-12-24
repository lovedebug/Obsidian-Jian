export function normalizePath(path: string): string {
  return path
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/^\/+|\/+$/g, '');
}

export class Notice {
  static history: string[] = [];
  constructor(public message: string) {
    Notice.history.push(message);
  }
}

export class TFile {
  basename: string;
  extension = 'md';
  stat = { mtime: Date.now(), ctime: Date.now(), size: 0 };
  constructor(public path: string) {
    const file = path.split('/').pop() ?? path;
    this.basename = file.replace(/\.md$/i, '');
  }
}

export class TFolder {
  constructor(public path: string) {}
}

export function moment(input?: string) {
  const fixedDate = input ?? '2026-12-24';
  return {
    format(pattern: string): string {
      const map: Record<string, string> = {
        'YYYY-MM-DD': fixedDate,
        'YYYY/MM/DD': fixedDate.replace(/-/g, '/'),
        'HH:mm': '08:30',
        'HH:mm:ss': '08:30:45',
      };
      return map[pattern] ?? pattern;
    },
    locale(): string {
      return 'en';
    },
  };
}
moment.locale = () => 'en';

export function getLanguage(): string {
  return 'en';
}

export function setIcon(el: HTMLElement, iconId: string): void {
  el.dataset.icon = iconId;
}
