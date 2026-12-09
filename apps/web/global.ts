import messages from './messages/id';

const locales = ['id', 'en'] as const;

declare module 'next-intl' {
  interface AppConfig {
    Locale: (typeof locales)[number];
    Messages: typeof messages;
  }
}
