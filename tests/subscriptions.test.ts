import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSubscribeHandler } from '../src/lib/subscriptions.ts';

const jsonRequest = (data: unknown) => new Request('https://example.com/api/subscribe', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
});

test('sends Buttondown only the trimmed email, from JSON or a normal HTML form', async () => {
  const payloads: unknown[] = [];
  const handler = createSubscribeHandler('test-key', async (_url, init) => {
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Token test-key');
    payloads.push(JSON.parse(String(init?.body)));
    return new Response('{}', { status: 201 });
  });
  assert.equal((await handler(jsonRequest({ email: ' a@example.com ' }))).status, 200);
  const form = new FormData(); form.set('email', 'b@example.com');
  const response = await handler(new Request('https://example.com/api/subscribe', { method: 'POST', body: form }));
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('Location'), '/check-your-inbox');
  assert.deepEqual(payloads, [{ email_address: 'a@example.com' }, { email_address: 'b@example.com' }]);
});

test('duplicates return the same success without changing an existing subscriber', async () => {
  let calls = 0;
  for (const code of [undefined, 'email_already_exists', 'subscriber_already_exists']) {
    const handler = createSubscribeHandler('key', async (_url, init) => {
      calls++; assert.equal(init?.method, 'POST');
      return new Response(JSON.stringify(code ? { code } : {}), { status: code ? 400 : 201 });
    });
    assert.deepEqual(await (await handler(jsonRequest({ email: 'a@example.com' }))).json(), { ok: true });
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
