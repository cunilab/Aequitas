import { pickLocale } from './src/i18n/locale-shared.ts';

// Ids come from the API, so the build has one page for each of these routes, under the id `_`.
// `new` is a page of its own, and `__next.*` are files of the list page. A malformed id gets the same page
// and the API refuses it.
const ID_PAGE = /^\/(journal|contacts|admin\/customers)\/([^/]+?)((?:\/edit)?(?:\/__next\.[^/]*)?\.txt|\/edit)?$/;

/** Next's server redirected these; Workers assets cannot. Returns the new address, or null. */
export function redirectFor(pathname) {
  // Repeated slashes first, then a trailing one. The result always starts with exactly one slash.
  const tidy = pathname.replace(/\/{2,}/g, '/').replace(/(?<=.)\/$/, '');
  if (tidy !== pathname) return tidy;
  return pathname === '/reports' ? '/reports/financial-position' : null;
}

/**
 * The file that holds `pathname` in the static builds: which language build, and the path in it.
 * A page address has no extension; Next asks for `.txt` files when it moves between pages.
 */
export function pageFile(pathname, cookie) {
  // The language belongs to the page, not to the file: /en.txt and /en/__next.x.txt are parts of /en.
  const page = pathname.replace(/\/__next\.[^/]*\.txt$|(?:\/index)?\.txt$/, '') || '/';
  const locale = pickLocale(page, cookie);
  let file = pathname.replace(ID_PAGE, (all, route, id, rest = '') => (id === 'new' || id.startsWith('__next.') ? all : `/${route}/_${rest}`));
  if (file === '/') file = '/index.html';
  else if (!file.endsWith('.txt')) file = `${file}.html`;
  return { locale, file };
}
