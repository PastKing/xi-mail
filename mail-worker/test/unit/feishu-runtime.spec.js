import { afterAll, beforeAll, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(resolve('node_modules/wrangler/package.json'));
const { Miniflare } = require('miniflare');
const { build } = require('esbuild');
const webhook = 'https://open.feishu.cn/open-apis/bot/v2/hook/00000000-0000-4000-8000-000000000000';
const secret = 'local' + '-test-key';
const calls = [];
let runtime;

beforeAll(async () => {
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { notifyFeishu } from './src/service/feishu-service.js';
      export default { async fetch() {
        const env = { kv: { get: async () => ({ enabled: true, webhook: ${JSON.stringify(webhook)}, secret: ${JSON.stringify(secret)} }) } };
        await notifyFeishu({ env }, { subject: 'Test notification' });
        return new Response(null, { status: 204 });
      }};` },
    bundle: true, write: false, format: 'esm', platform: 'browser',
  });
  runtime = new Miniflare({ modules: true, script: bundle.outputFiles[0].text,
    outboundService: async request => {
      calls.push({ url: request.url, method: request.method, body: await request.json() });
      if (calls.length === 1) return Response.json({ code: 0 });
      return new Response(null, { status: 307, headers: { location: 'https://example.test/redirect' } });
    },
  });
}, 15000);

afterAll(async () => { await runtime?.dispose(); });

it('sends a signed request in workerd without following a redirect', async () => {
  const success = await runtime.dispatchFetch('https://local.test/');
  expect(success.status).toBe(204);
  expect(calls).toHaveLength(1);
  const { body } = calls[0];
  expect(calls[0]).toMatchObject({
    url: webhook, method: 'POST',
    body: { msg_type: 'interactive', card: { header: { title: { tag: 'plain_text', content: 'Test notification' } }, elements: [] } },
  });
  expect(body.sign).toBe(createHmac('sha256', body.timestamp + '\n' + secret).digest('base64'));

  const redirect = await runtime.dispatchFetch('https://local.test/');
  expect(redirect.status).toBe(204);
  expect(calls.map(call => call.url)).toEqual([webhook, webhook]);
});
