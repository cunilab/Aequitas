import web from './.open-next/worker.js';

export default {
  fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return env.API.fetch(request);
    }
    if (pathname === '/docs' || pathname.startsWith('/docs/')) {
      return env.DOCS.fetch(request);
    }
    return web.fetch(request, env, ctx);
  },
};
