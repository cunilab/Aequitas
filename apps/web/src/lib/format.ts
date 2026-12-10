export type UiLocale = 'id' | 'en';

const NUMBER_LOCALE: Record<UiLocale, string> = { id: 'id-ID', en: 'en-US' };
const DATE_LOCALE: Record<UiLocale, string> = { id: 'id-ID', en: 'en-GB' };

const groups: Record<UiLocale, Intl.NumberFormat> = {
  id: new Intl.NumberFormat(NUMBER_LOCALE.id, { maximumFractionDigits: 0 }),
  en: new Intl.NumberFormat(NUMBER_LOCALE.en, { maximumFractionDigits: 0 }),
};

/** Whole figures. `id` groups with dots. Pass `en` only for a count, not for rupiah. */
export function num(n: number, locale: UiLocale = 'id') {
  return (n < 0 ? '−' : '') + groups[locale].format(Math.abs(n));
}

/** 11100000 -> "Rp 11.100.000". Rupiah grouping stays Indonesian in both languages. */
export const rp = (n: number) => (n < 0 ? '−' : '') + 'Rp ' + groups.id.format(Math.abs(n));

function utcDate(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

/** "2026-12-20" -> "20 Des 2026" or "20 Dec 2026". */
export function date(iso: string, locale: UiLocale = 'id') {
  const value = utcDate(iso);
  if (!value) return iso.slice(0, 10);
  return new Intl.DateTimeFormat(DATE_LOCALE[locale], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(value);
}

/** "2026-12-20T14:05" -> "20 Des 2026, 14.05". The clock stays hour.minute. */
export const dateTime = (iso: string, locale: UiLocale = 'id') =>
  `${date(iso, locale)}, ${iso.slice(11, 16).replace(':', '.')}`;

/** ISO instant in the viewer's local zone, date and clock in the UI locale. */
export function signInAt(iso: string, locale: UiLocale = 'id') {
  const value = new Date(iso);
  if (Number.isNaN(value.getTime())) return iso;
  return new Intl.DateTimeFormat(DATE_LOCALE[locale], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(value);
}

/** "2026-12" -> "Desember 2026" or "December 2026". */
export function period(ym: string, locale: UiLocale = 'id') {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const month = new Intl.DateTimeFormat(DATE_LOCALE[locale], {
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, 1)));
  return `${month} ${y}`;
}
