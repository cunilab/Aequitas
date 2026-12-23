// The test process's own connection to the local D1, kept open for the whole run. It makes the calls
// `wrangler d1 execute --local --json` makes (split the script, run it as one D1 batch, which is one
// transaction, and print the same JSON), without starting wrangler for every statement.
import { createRequire } from 'node:module';
import path from 'node:path';

export async function openDatabase(apiDir, persist) {
  // wrangler is a dependency of apps/web, not of the repository root.
  const require = createRequire(path.join(apiDir, '../web/package.json'));
  const { getPlatformProxy, unstable_splitSqlQuery: split } = require('wrangler');
  const { env, dispose } = await getPlatformProxy({
    configPath: path.join(apiDir, 'wrangler.jsonc'),
    environment: 'staging',
    persist: { path: path.join(persist, 'v3') },
  });

  async function execute(statements) {
    let results;
    try {
      results = await env.DB.batch(statements.map((statement) => env.DB.prepare(statement)));
    } catch (error) {
      throw new Error((error?.cause ?? error).message);
    }
    return JSON.stringify(results.map(({ results: found = [], success, meta }) => ({
      results: found.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Array.isArray(value) ? `[${value.join(', ')}]` : value]))),
      success,
      meta: { duration: meta?.duration },
    })));
  }

  return { split, execute, close: dispose };
}
