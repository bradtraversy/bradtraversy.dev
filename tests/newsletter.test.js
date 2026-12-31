import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWeeklyDraft, postDraft } from '../scripts/draft-newsletter.mjs';

const empty = { articles: [], projects: [], tools: [], devlog: [] };

test('quiet weeks create no draft', () => {
  assert.equal(buildWeeklyDraft(empty), null);
});

test('one email covers everything published and is only ever a draft', () => {
  const notes = Array.from({ length: 7 }, (_, i) => ({ title: `Note ${i}`, slug: `note-${i}` }));
  const draft = buildWeeklyDraft({
    articles: [{ title: 'An article', dek: 'what it covers', slug: 'article' }],
    projects: [{ name: 'Example app', tagline: 'a useful app', slug: 'example' }],
    tools: [{ name: 'Example tool', tagline: 'a small tool', slug: 'tool' }],
    devlog: notes,
  });
  assert.equal(draft.status, 'draft');
  for (const path of ['/articles/article', '/projects/example', '/tools/tool', ...notes.map((note) => `/devlog/${note.slug}`)]) {
    assert.ok(draft.body.includes(path), path);
  }
});

test('sections with nothing new are left out', () => {
  const draft = buildWeeklyDraft({ ...empty, devlog: [{ title: 'Building the app', slug: 'building' }] });
  assert.deepEqual(draft.body.match(/^## .+$/gm), ['## devlogs']);
});

test('the draft is posted with the drafts key', async () => {
  let sent;
  const send = async (url, init) => {
    sent = { url, ...init };
    return Response.json({ id: 'em_1' }, { status: 201 });
  };
  const draft = buildWeeklyDraft({ ...empty, devlog: [{ title: 'Building the app', slug: 'building' }] });
  assert.deepEqual(await postDraft(draft, 'drafts-key', send), { id: 'em_1' });
  assert.equal(sent.url, 'https://api.buttondown.com/v1/emails');
  assert.equal(sent.headers.Authorization, 'Token drafts-key');
  assert.equal(JSON.parse(sent.body).status, 'draft');
});

test('a key without email access says what it needs', async () => {
  const send = async () => new Response('{}', { status: 403 });
  await assert.rejects(postDraft({}, 'signup-key', send), /write access to emails/);
});
