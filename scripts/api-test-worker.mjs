import Api from '../apps/api/build/worker/shim.mjs';

const resend = 'https://api.resend.com/emails';
const outbound = globalThis.fetch;
let mailAttempts = 0;
const sentTo = new Map();
globalThis.fetch = async (request, init) => {
  if ((request.url ?? request) !== resend) return outbound(request, init);
  mailAttempts++;
  const { to: [email] } = await request.json();
  const attempts = (sentTo.get(email) ?? 0) + 1;
  sentTo.set(email, attempts);
  if (email.startsWith('slow-')) await new Promise((resolve) => setTimeout(resolve, 3000));
  const accepted = email.startsWith('sent-') || (email.startsWith('request-') && attempts > 1);
  return new Response(null, { status: accepted ? 200 : 401 });
};

// Run a real, competing D1 write just after the handler reads available seats.
function testDatabase(db, compete, stats) {
  return new Proxy(db, {
    get(target, key) {
      if (key === 'batch') return (statements) => {
        stats.batch = Math.max(stats.batch, statements.length);
        return target.batch(statements);
      };
      if (key === 'prepare') return (query) => {
        const statement = target.prepare(query);
        if (!compete || !query.startsWith('SELECT seat_limit >')) return statement;
        return {
          bind(...args) {
            const bound = statement.bind(...args);
            return {
              async first(column) {
                const result = await bound.first(column);
                if (!stats.interleaved) {
                  stats.interleaved = await compete();
                }
                return result;
              },
            };
          },
        };
      };
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' && key !== 'constructor' ? value.bind(target) : value;
    },
  });
}

export default class extends Api {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/__test/mail') return Response.json({ attempts: sentTo.get(url.searchParams.get('email')) ?? 0 });
    const competingInvitation = request.headers.get('x-test-competing-invitation');
    const measure = request.headers.has('x-test-measure') || competingInvitation;
    if (!measure) return super.fetch(request);
    const stats = { batch: 0, interleaved: false };
    const sent = mailAttempts;
    const db = this.env.DB;
    const compete = competingInvitation && (async () => {
      this.env.DB = db;
      try {
        const acceptance = await super.fetch(new Request(new URL('/api/invitations/accept', request.url), {
          method: 'POST',
          headers: { origin: request.headers.get('origin'), 'content-type': 'application/json' },
          body: competingInvitation,
        }));
        return acceptance.ok;
      } finally {
        this.env.DB = wrapped;
      }
    });
    const wrapped = testDatabase(db, compete, stats);
    this.env.DB = wrapped;
    try {
      const response = await super.fetch(request);
      const result = new Response(response.body, response);
      result.headers.set('x-test-interleaved', String(stats.interleaved));
      result.headers.set('x-test-largest-batch', String(stats.batch));
      result.headers.set('x-test-mail-attempts', String(mailAttempts - sent));
      return result;
    } finally {
      this.env.DB = db;
    }
  }
}
