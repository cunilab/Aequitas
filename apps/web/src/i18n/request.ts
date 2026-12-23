import { getRequestConfig } from 'next-intl/server';
import { parseLocale, resolveLocale, type Locale } from './locale';
import idMessages from '../../messages/id';

async function messagesFor(locale: Locale) {
  return locale === 'en' ? (await import('../../messages/en')).default : idMessages;
}

function indonesian(namespace: string | undefined, key: string) {
  const root = idMessages as Record<string, unknown>;
  const table = (namespace ? root[namespace] : root) as Record<string, unknown> | undefined;
  const value = table?.[key];
  return typeof value === 'string' ? value : key;
}

export default getRequestConfig(async (params) => {
  // A static build, one per language, names its language in the environment. It is asked first: merely
  // reading `params.requestLocale`, even by destructuring, reads the request headers, which it lacks.
  // A prerendered page names its language with setRequestLocale; reading the cookie would make it dynamic.
  const locale = parseLocale(process.env.AEQUITAS_STATIC_LOCALE) ?? parseLocale(await params.requestLocale) ?? (await resolveLocale());
  return {
    locale,
    messages: await messagesFor(locale),
    onError(error) {
      if (error.code === 'MISSING_MESSAGE') {
        console.error(`[i18n] ${error.message}`);
        if (process.env.NODE_ENV !== 'production') throw error;
        return;
      }
      console.error(error);
    },
    getMessageFallback({ namespace, key }) {
      return indonesian(namespace, key);
    },
  };
});
