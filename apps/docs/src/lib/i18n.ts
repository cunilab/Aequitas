import { defineI18n } from 'fumadocs-core/i18n';
import { uiTranslations } from 'fumadocs-ui/i18n';

export const i18n = defineI18n({
  languages: ['id', 'en'],
  // Unmarked source files are English. docsRoute sets the public default.
  defaultLanguage: 'en',
  hideLocale: 'default-locale',
});

export const translations = i18n.translations().extend(uiTranslations()).add({
  en: { displayName: 'English' },
  id: {
    displayName: 'Bahasa Indonesia',
    'Choose a language(language switcher)': 'Pilih bahasa',
    'Collapse Sidebar(sidebar)(aria-label)': 'Ciutkan bilah samping',
    'Hide Sidebar(sidebar)': 'Sembunyikan bilah samping',
    'Next Page(pagination)': 'Halaman berikutnya',
    'On this page(table of contents)': 'Di halaman ini',
    'Open Search(search trigger)(aria-label)': 'Buka pencarian',
    'Open Sidebar(sidebar)(aria-label)': 'Buka bilah samping',
    'Previous Page(pagination)': 'Halaman sebelumnya',
    'Search(search dialog)': 'Cari',
    'Search(search trigger)': 'Cari',
    'Show Sidebar(sidebar)': 'Tampilkan bilah samping',
    'Skip to Content(skip link)': 'Lewati ke isi',
    'Table of Contents(inline table of contents)': 'Daftar isi',
    'Toggle Theme(theme switcher)(aria-label)': 'Ganti tema',
  },
});

// Both locales must pass through the web Worker's /docs binding.
export function docsUrl(slugs: string[], locale?: string) {
  return ['/docs', ...(locale === 'en' ? ['en'] : slugs.length ? ['id'] : []), ...slugs].join('/');
}

export function docsRoute(path: string[] = []) {
  if (path[0] === 'en') return { lang: 'en' as const, slugs: path.slice(1) };
  return { lang: 'id' as const, slugs: path[0] === 'id' ? path.slice(1) : path };
}
