import { docs } from 'collections/server';
import { loader } from 'fumadocs-core/source';
import { docsUrl, i18n } from './i18n';

export const docsSource = loader({
  baseUrl: '/docs',
  i18n,
  url: docsUrl,
  source: docs.toFumadocsSource(),
});
