import web from './.open-next/worker.js';

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return env.API.fetch(request);
    }
    if (pathname === '/docs' || pathname.startsWith('/docs/')) {
      return env.DOCS.fetch(request);
    }
    const response = await web.fetch(request, env, ctx);
    if (!response.headers.get('cache-control')?.includes('s-maxage')) return response;
    // A prerendered page names hashed assets that the next deploy removes, so the browser asks again.
    const fresh = new Response(response.body, response);
    fresh.headers.set('cache-control', 'public, max-age=0, must-revalidate');
    return fresh;
  },
};
