import { docs } from 'collections/server';
import { loader } from 'fumadocs-core/source';

export const docsSource = loader({
  baseUrl: '/dev-docs',
  source: docs.toFumadocsSource(),
});
