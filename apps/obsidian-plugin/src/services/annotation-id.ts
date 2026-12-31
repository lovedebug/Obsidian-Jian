const BASE36_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

function randomBase36(length: number): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += BASE36_ALPHABET[bytes[i] % 36];
  }
  return out;
}

function formatDateYYMMDD(now: Date): string {
  const yy = String(now.getFullYear() % 100).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

/** Generates a 4-char lowercase base36 source filename tag (e.g. `k7m2`). */
export function generateSourceTag(): string {
  return randomBase36(4);
}

/** Generates a readable date+base36 selection ID (`s-YYMMDD-<5 base36>`, e.g. `s-261230-k7m2a`). */
export function generateSid(now: Date = new Date()): string {
  return `s-${formatDateYYMMDD(now)}-${randomBase36(5)}`;
}

/** Generates a readable date+base36 excerpt ID (`e-YYMMDD-<5 base36>`, e.g. `e-261230-9p4xm`). */
export function generateEid(now: Date = new Date()): string {
  return `e-${formatDateYYMMDD(now)}-${randomBase36(5)}`;
}

/** Generates a readable date+base36 annotation note ID (`n-YYMMDD-<5 base36>`, e.g. `n-261230-3q8vn`). */
export function generateNoteId(now: Date = new Date()): string {
  return `n-${formatDateYYMMDD(now)}-${randomBase36(5)}`;
}

/** Formats a local ISO-8601 timestamp with timezone offset (e.g. `2026-12-30T10:15:00+09:00`). */
export function formatLocalIsoTimestamp(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = now.getFullYear();
  const mm = pad(now.getMonth() + 1);
  const dd = pad(now.getDate());
  const hh = pad(now.getHours());
  const min = pad(now.getMinutes());
  const ss = pad(now.getSeconds());
  const offsetMin = -now.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  const offH = pad(Math.floor(absMin / 60));
  const offM = pad(absMin % 60);
  return `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}${sign}${offH}:${offM}`;
}
