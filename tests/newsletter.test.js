import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWeeklyDraft } from '../scripts/draft-newsletter.mjs';

const empty = { articles: [], projects: [], tools: [], devlog: [] };
const project = { name: 'Example app', tagline: 'a useful app', slug: 'example' };
const devlog = { title: 'Building the app', slug: 'building' };
function receives(draft, metadata) {
  return draft.filters.filters.some(({ field, operator, value }) => {
    const actual = metadata[field.split('.').at(-1)];
    return operator === 'is_empty' ? actual === undefined || actual === '' : actual === value;
  });
}
const readers = {
  articles: { updates_version: '1', articles: 'yes', projects_tools: 'no', devlogs: 'no' },
  projects: { updates_version: '1', articles: 'no', projects_tools: 'yes', devlogs: 'no' },
  devlogs: { updates_version: '1', articles: 'no', projects_tools: 'no', devlogs: 'yes' },
  all: { updates_version: '1', articles: 'yes', projects_tools: 'yes', devlogs: 'yes' },
  legacy: {},
};

test('project-only weeks reach only project readers', () => {
  const draft = buildWeeklyDraft({ ...empty, projects: [project] });
  assert.equal(draft.status, 'draft');
  assert.equal(draft.filters.predicate, 'or');
  assert.deepEqual(Object.values(readers).map((reader) => receives(draft, reader)), [false, true, false, true, true]);
});

test('devlog-only weeks reach only devlog readers', () => {
  const draft = buildWeeklyDraft({ ...empty, devlog: [devlog] });
  assert.deepEqual(Object.values(readers).map((reader) => receives(draft, reader)), [false, false, true, true, true]);
});

test('quiet weeks create no draft; article-only weeks reach only article readers', () => {
  assert.equal(buildWeeklyDraft(empty), null);
  const draft = buildWeeklyDraft({ ...empty, articles: [{ title: 'An article', slug: 'article' }] });
  assert.deepEqual(Object.values(readers).map((reader) => receives(draft, reader)), [true, false, false, true, true]);
});

test('mixed drafts keep content inside per-subscriber conditions and include every new devlog', () => {
  const notes = Array.from({ length: 7 }, (_, i) => ({ title: `Note ${i}`, slug: `note-${i}` }));
  const draft = buildWeeklyDraft({ ...empty, projects: [project], devlog: notes });
  const written = buildWeeklyDraft({ ...empty, articles: [{ title: 'An article', slug: 'article' }] });
  assert.ok(written.body.includes('{% if not subscriber.metadata.updates_version or subscriber.metadata.articles == "yes" %}\n\n## new articles'));
  assert.ok(draft.body.includes('{% if not subscriber.metadata.updates_version or subscriber.metadata.projects_tools == "yes" %}\n\n## new projects'));
  assert.ok(draft.body.includes('{% if not subscriber.metadata.updates_version or subscriber.metadata.devlogs == "yes" %}\n\n## devlogs'));
  assert.equal(notes.every((note) => draft.body.includes(`/devlog/${note.slug}`)), true);
  assert.deepEqual(Object.values(readers).map((reader) => receives(draft, reader)), [false, true, true, true, true]);
});
