import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSubscribeHandler } from '../src/lib/subscriptions.ts';

const jsonRequest = (data: unknown) => new Request('https://example.com/api/subscribe', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
});

for (const topics of [['articles'], ['projects-tools'], ['devlogs'], ['articles', 'projects-tools', 'devlogs']]) {
  test(`forwards only the selected topics: ${topics}`, async () => {
    let sent: Record<string, unknown> | undefined;
    const handler = createSubscribeHandler('test-key', async (_url, init) => {
      sent = JSON.parse(String(init?.body));
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Token test-key');
      return new Response('{}', { status: 201 });
    });
    const response = await handler(jsonRequest({ email: ' reader@example.com ', topics }));
    assert.equal(response.status, 200);
    assert.deepEqual(sent, { email_address: 'reader@example.com', metadata: {
      updates_version: '1', articles: topics.includes('articles') ? 'yes' : 'no', projects_tools: topics.includes('projects-tools') ? 'yes' : 'no', devlogs: topics.includes('devlogs') ? 'yes' : 'no',
    } });
  });
}

test('rejects empty and unknown topics without calling Buttondown', async () => {
  const handler = createSubscribeHandler('key', async () => { throw Error('Must not send'); });
  for (const topics of [[], ['other'], null, 'devlogs']) {
    assert.equal((await handler(jsonRequest({ email: 'a@example.com', topics }))).status, 400);
  }
  const form = new FormData(); form.set('email', 'a@example.com'); form.set('choose_topics', '1');
  assert.equal((await handler(new Request('https://example.com/api/subscribe', { method: 'POST', body: form }))).status, 400);
});

test('keeps old email-only clients compatible and handles normal HTML forms', async () => {
  const payloads: unknown[] = [];
  const handler = createSubscribeHandler('key', async (_url, init) => { payloads.push(JSON.parse(String(init?.body))); return new Response('{}', { status: 201 }); });
  assert.equal((await handler(jsonRequest({ email: 'a@example.com' }))).status, 200);
  const form = new FormData(); form.set('email', 'b@example.com'); form.set('choose_topics', '1'); form.append('topics', 'devlogs');
  const response = await handler(new Request('https://example.com/api/subscribe', { method: 'POST', body: form }));
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('Location'), '/subscribed');
  assert.deepEqual(payloads, [
    { email_address: 'a@example.com', metadata: { updates_version: '1', articles: 'yes', projects_tools: 'yes', devlogs: 'yes' } },
    { email_address: 'b@example.com', metadata: { updates_version: '1', articles: 'no', projects_tools: 'no', devlogs: 'yes' } },
  ]);
});

test('duplicates return the same success without changing an existing subscriber', async () => {
  let calls = 0;
  for (const code of [undefined, 'email_already_exists', 'subscriber_already_exists']) {
    const handler = createSubscribeHandler('key', async (_url, init) => {
      calls++; assert.equal(init?.method, 'POST');
      return new Response(JSON.stringify(code ? { code } : {}), { status: code ? 400 : 201 });
    });
    assert.deepEqual(await (await handler(jsonRequest({ email: 'a@example.com', topics: ['devlogs'] }))).json(), { ok: true });
  }
  assert.equal(calls, 3);
});

test('malformed requests, invalid email, missing configuration, and provider failures are safe', async () => {
  const unavailable = createSubscribeHandler(undefined);
  assert.equal((await unavailable(jsonRequest({ email: 'a@example.com' }))).status, 503);
  for (const value of [null, [], { email: 'bad' }]) assert.equal((await unavailable(jsonRequest(value))).status, 400);
  const failure = createSubscribeHandler('key', async () => new Response('{"detail":"sensitive provider error"}', { status: 403 }));
  const response = await failure(jsonRequest({ email: 'a@example.com' }));
  assert.equal(response.status, 502); assert.ok(!(await response.text()).includes('sensitive'));
  const network = createSubscribeHandler('key', async () => { throw Error('network'); });
  assert.equal((await network(jsonRequest({ email: 'a@example.com' }))).status, 502);
});
