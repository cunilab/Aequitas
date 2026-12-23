import { LOCALE_COOKIE } from './src/i18n/locale-shared.ts';
import { pageFile, redirectFor } from './page-files.mjs';

// The pages are files, built once per language (build-pages.mjs). Assets under /_next/static and /icon.svg
// are served without this Worker; it only picks the page file by address and language cookie.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return env.API.fetch(request);
    }
    if (pathname === '/docs' || pathname.startsWith('/docs/')) {
      return env.DOCS.fetch(request);
    }

    const to = redirectFor(pathname);
    if (to) {
      // A path, not an absolute URL, so the answer cannot name another host.
      const status = pathname === '/reports' ? 307 : 308;
      return new Response(null, { status, headers: { location: to + url.search } });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
    }

    // The last one wins, as in Next's cookie parser.
    const cookie = [...(request.headers.get('cookie') ?? '').matchAll(new RegExp(`(?:^|;)\\s*${LOCALE_COOKIE}=([^;]*)`, 'g'))].at(-1)?.[1];
    const { locale, file } = pageFile(pathname, cookie);
    // Files under /cdn-cgi/ are read here only; see wrangler.jsonc.
    const root = `/cdn-cgi/pages/${locale}`;
    const asset = (path, init) => env.ASSETS.fetch(new Request(new URL(root + path, url), init));

    let response = await asset(file, request);
    // Assets keep names like `$d$id` percent-encoded and redirect to that spelling. Follow it here: the
    // address it names is one the browser cannot fetch.
    if (response.status === 307) {
      response = await env.ASSETS.fetch(new Request(new URL(response.headers.get('location'), url), request));
    }
    if (response.status === 404) {
      const missing = await asset('/404.html', { method: request.method });
      response = new Response(missing.body, { status: 404, headers: missing.headers });
    } else {
      response = new Response(response.body, response);
    }

    // `/` and `/en` have one language each. Every other address answers in the cookie's language, so no
    // cache may keep it. `no-store` is what Next sent; it also keeps a signed-in screen out of the
    // browser's back/forward cache, where Back could show it after signing out.
    if (response.status !== 404 && (pathname === '/' || pathname === '/en')) {
      response.headers.set('cache-control', 'public, max-age=0, must-revalidate');
    } else {
      response.headers.set('cache-control', 'private, no-cache, no-store, max-age=0, must-revalidate');
      response.headers.set('vary', 'Cookie');
    }
    return response;
  },
};
