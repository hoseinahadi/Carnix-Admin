const timeZone = 'Asia/Tehran';

function parseDate(value: unknown): Date | null {
  if (value == null || value === '') return null;
  const parsed = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatTehranDateTime(value: unknown): string {
  const parsed = parseDate(value);
  return parsed ? new Intl.DateTimeFormat('fa-IR', {
    dateStyle: 'short', timeStyle: 'short', timeZone,
  }).format(parsed) : '—';
}

export function formatTehranDate(value: unknown): string {
  const parsed = parseDate(value);
  return parsed ? new Intl.DateTimeFormat('fa-IR', {
    year: 'numeric', month: 'short', day: 'numeric', timeZone,
  }).format(parsed) : '—';
}

export function formatTehranTime(value: unknown): string {
  const parsed = parseDate(value);
  return parsed ? new Intl.DateTimeFormat('fa-IR', {
    hour: '2-digit', minute: '2-digit', timeZone,
  }).format(parsed) : '—';
}

export function tehranDateKey(value: unknown = new Date()): string {
  const parsed = parseDate(value);
  if (!parsed) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone,
  }).formatToParts(parsed);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
