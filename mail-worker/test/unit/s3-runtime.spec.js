import { afterAll, beforeAll, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(resolve('node_modules/wrangler/package.json'));
const { Miniflare } = require('miniflare');
const { build } = require('esbuild');
let runtime;
const calls = [];

// Run the actual browser-targeted SDK in workerd. Mock only settings and the storage endpoint.
beforeAll(async () => {
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import storage from './src/service/s3-service.js';
      export default { async fetch(request) {
        const action = new URL(request.url).pathname.slice(1);
        const c = { settings: { endpoint:'https://storage.example.test', region:'auto',
          bucket:'test-bucket', forcePathStyle:0, s3AccessKey:'test-id', s3SecretKey:'test-key' } };
        try {
          if (action === 'missing' || action === 'denied' || action === 'bucket') {
            return Response.json(await storage.getObj(c, 'attachments/' + action));
          }
          await storage.deleteObj(c, ['attachments/' + action, 'attachments/test&file']);
          return Response.json({ok:true});
        } catch (e) {
          return Response.json({name:e.name, code:e.code, message:e.message});
        }
      }};` },
    bundle: true, write: false, format: 'esm', platform: 'browser',
    plugins: [{ name: 'mock-settings', setup(build) {
      build.onLoad({filter:/[\\/]setting-service\.js$/}, () => ({
        contents: 'export default {query: async c => c.settings};'
      }));
    }}],
  });
  runtime = new Miniflare({ modules:true, script:bundle.outputFiles[0].text,
    outboundService: async request => {
      const path = new URL(request.url).pathname;
      const body = await request.text();
      calls.push({method:request.method, path, body});
      const xml = (content, status=200) => new Response('<?xml version="1.0" encoding="UTF-8"?>' + content,
        {status,headers:{'Content-Type':'application/xml'}});
      if (path.endsWith('/missing')) return xml('<Error><Code>NoSuchKey</Code></Error>',404);
      if (path.endsWith('/bucket')) return xml('<Error><Code>NoSuchBucket</Code></Error>',404);
      if (path.endsWith('/denied')) return xml('<Error><Code>AccessDenied</Code></Error>',403);
      const result = body.includes('attachments/partial')
        ? '<Error><Key>attachments/partial</Key><Code>AccessDenied</Code><Message>Denied</Message></Error>'
        : '<Deleted><Key>attachments/success</Key></Deleted>';
      return xml('<DeleteResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">' + result +
        '<Deleted><Key>attachments/test&amp;file</Key></Deleted></DeleteResult>');
    }
  });
}, 20000);

afterAll(async () => { await runtime?.dispose(); });
const invoke = async action => (await runtime.dispatchFetch('https://worker.example.test/' + action)).json();

it('reads a multi-object delete response without a browser DOM', async () => {
  expect(await invoke('success')).toEqual({ok:true});
  expect(calls.at(-1)).toMatchObject({method:'POST',body:expect.stringContaining('attachments/test&amp;file')});
});

it('reports partial S3 failures even with HTTP 200', async () => {
  expect(await invoke('partial')).toMatchObject({name:'BizError',code:502});
});

it('distinguishes missing S3 keys from permission errors', async () => {
  expect(await invoke('missing')).toBeNull();
  expect(await invoke('bucket')).toMatchObject({name:'NoSuchBucket'});
  expect(await invoke('denied')).toMatchObject({name:'AccessDenied'});
});
