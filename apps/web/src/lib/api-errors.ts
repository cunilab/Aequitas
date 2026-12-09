import idErrors from '../../messages/id/errors.json';

const catalog = idErrors as Record<string, string>;
const codes = new Set(Object.keys(catalog).filter((key) => key !== 'fallback'));

let translate = (key: string) => catalog[key] ?? catalog.fallback;

/** The active catalog. The locale binder replaces this after messages load. */
export function bindApiErrors(next: (key: string) => string) {
  translate = next;
}

export function apiErrorText(code: string | undefined): string {
  const key = code && codes.has(code) ? code : 'fallback';
  return translate(key);
}
