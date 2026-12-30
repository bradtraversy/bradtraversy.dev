#!/usr/bin/env node
// Generate a draft of the weekly newsletter from the past N days of content
// (new articles, devlog entries, projects, tools by publishDate), POST it to
// Buttondown as a DRAFT. Brad reviews and hits send from the dashboard.
//
// Usage:
//   pnpm draft-newsletter                     # last 7 days, posts draft
//   pnpm draft-newsletter --days=14           # custom window
//   pnpm draft-newsletter --dry-run           # preview only, no API call
//
// Env: BUTTONDOWN_API_KEY (required unless --dry-run).

import { readdir, readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE_URL = 'https://bradtraversy.dev';
const ROOT = resolve(process.cwd(), 'src/content');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const daysArg = args.find((a) => a.startsWith('--days='));
const DAYS = daysArg ? parseInt(daysArg.split('=')[1], 10) : 7;
const cutoff = new Date(Date.now() - DAYS * 24 * 60 * 60 * 1000);

const API_KEY = process.env.BUTTONDOWN_API_KEY;
// Minimal YAML frontmatter parser - enough for the keys we use.
function parseFrontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return null;
  const fm = {};
  for (const line of m[1].split('\n')) {
    const km = line.match(/^([a-zA-Z_][\w-]*):\s*(.*)$/);
    if (!km) continue;
    const [, k, raw] = km;
    let v = raw.trim();
    if (v.startsWith('[') && v.endsWith(']')) {
      fm[k] = v.slice(1, -1).split(',').map((s) => s.trim().replace(/^["']|["']$/g, ''));
    } else {
      fm[k] = v.replace(/^["']|["']$/g, '');
    }
  }
  return fm;
}

async function readCollection(dir) {
  const path = join(ROOT, dir);
  const files = await readdir(path);
  const entries = [];
  for (const f of files) {
    if (!f.endsWith('.mdx') && !f.endsWith('.md')) continue;
    const text = await readFile(join(path, f), 'utf8');
    const fm = parseFrontmatter(text);
    if (!fm) continue;
    if (String(fm.draft).toLowerCase() === 'true') continue;
    entries.push({ slug: f.replace(/\.(mdx|md)$/, ''), ...fm });
  }
  return entries;
}

const isRecent = (d) => d && new Date(d) >= cutoff && new Date(d) <= new Date();
const byDateDesc = (a, b) => new Date(b.publishDate) - new Date(a.publishDate);

export function buildWeeklyDraft({ articles, projects, tools, devlog }) {
  const filters = [];
  const lines = ['hey,', '', 'your weekly updates from bradtraversy.dev.', ''];
  const section = (condition, heading, entries, render) => {
    if (!entries.length) return;
    lines.push(`{% if ${condition} %}`, '', `## ${heading}`, '');
    for (const entry of entries) lines.push(...render(entry), '');
    lines.push('{% endif %}', '');
  };
  const legacy = 'not subscriber.metadata.updates_version';
  section(`${legacy} or subscriber.metadata.articles == "yes"`, 'new articles', articles, (entry) => [entry.title, ...(entry.dek ? [entry.dek] : []), `${SITE_URL}/articles/${entry.slug}`]);
  const releases = `${legacy} or subscriber.metadata.projects_tools == "yes"`;
  section(releases, 'new projects', projects, (entry) => [`${entry.name}: ${entry.tagline ?? ''}`, `${SITE_URL}/projects/${entry.slug}`]);
  section(releases, 'new tools', tools, (entry) => [`${entry.name}: ${entry.tagline ?? ''}`, `${SITE_URL}/tools/${entry.slug}`]);
  section(`${legacy} or subscriber.metadata.devlogs == "yes"`, 'devlogs', devlog, (entry) => [`- ${entry.title}`, `${SITE_URL}/devlog/${entry.slug}`]);

  if (articles.length) filters.push({ field: 'subscriber.metadata.articles', operator: 'equals', value: 'yes' });
  if (projects.length || tools.length) filters.push({ field: 'subscriber.metadata.projects_tools', operator: 'equals', value: 'yes' });
  if (devlog.length) filters.push({ field: 'subscriber.metadata.devlogs', operator: 'equals', value: 'yes' });
  if (articles.length || projects.length || tools.length || devlog.length) {
    filters.push({ field: 'subscriber.metadata.updates_version', operator: 'is_empty', value: '' });
  } else return null;

  lines.push("that's it for this week.", '', 'brad');
  return {
    subject: 'this week from the lab',
    body: lines.join('\n'),
    filters: { predicate: 'or', groups: [], filters },
    status: 'draft',
  };
}

async function main() {
  if (!API_KEY && !dryRun) throw new Error('BUTTONDOWN_API_KEY is required. Use --dry-run to preview locally.');
  if (!Number.isInteger(DAYS) || DAYS < 1 || DAYS > 365) throw new Error('--days must be between 1 and 365.');
  console.log(`scanning content for the last ${DAYS} days (since ${cutoff.toISOString().slice(0, 10)})...`);

  const [articles, projects, tools, devlog] = await Promise.all([
    readCollection('articles'),
    readCollection('projects'),
    readCollection('tools'),
    readCollection('devlog'),
  ]);

  const recent = {
    articles: articles.filter((x) => isRecent(x.publishDate)).sort(byDateDesc),
    projects: projects.filter((x) => isRecent(x.publishDate)).sort(byDateDesc),
    tools: tools.filter((x) => isRecent(x.publishDate)).sort(byDateDesc),
    devlog: devlog.filter((x) => isRecent(x.publishDate)).sort(byDateDesc),
  };

  console.log(
    `  ${recent.articles.length} articles · ${recent.projects.length} projects · ` +
      `${recent.tools.length} tools · ${recent.devlog.length} devlog entries`
  );

  const draft = buildWeeklyDraft(recent);
  if (!draft) {
    console.log('No new content. No draft created.');
    return;
  }
  console.log('\n--- preview ---');
  console.log(`SUBJECT: ${draft.subject}\n`);
  console.log(draft.body);
  console.log('AUDIENCE:', JSON.stringify(draft.filters));
  console.log('--- end preview ---\n');
  if (dryRun) {
    console.log('Dry run. Nothing posted.');
    return;
  }

  console.log('posting as draft to buttondown...');
  const res = await fetch('https://api.buttondown.com/v1/emails', {
    method: 'POST',
    headers: {
      Authorization: `Token ${API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(draft),
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    console.error(`Buttondown API returned ${res.status}. No email was sent.`);
    process.exit(1);
  }

  const data = await res.json();
  console.log(`\n✓ draft created (id: ${data.id})`);
  console.log(`review at: https://buttondown.com/emails/${data.id}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
