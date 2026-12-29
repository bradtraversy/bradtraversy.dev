// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import icon from 'astro-icon';
import tailwindcss from '@tailwindcss/vite';
import vercel from '@astrojs/vercel';

import remarkGfm from 'remark-gfm';
import rehypeSlug from 'rehype-slug';
import rehypeAutolinkHeadings from 'rehype-autolink-headings';
import rehypeExternalLinks from 'rehype-external-links';
import rehypePrettyCode from 'rehype-pretty-code';

// https://astro.build/config
export default defineConfig({
  site: 'https://bradtraversy.dev',
  trailingSlash: 'never',
  redirects: {
    '/projects/ai-skills-directory': '/projects/skillpass',
    '/projects/mission-control': '/projects/trav-fleet',
    '/devlog/2026-09-23-ctxscope-agent-context': '/tools/agent-context-monitor',
    '/tools/typesmith': '/devlog/2026-04-13-typesmith-on-pypi',
    '/devlog/2026-12-28-trav-focus-midnight': '/devlog/2026-12-20-trav-focus-midnight',
    '/devlog/2026-12-28-devsheets-publication-retries': '/devlog/2026-12-21-devsheets-publication-retries',
    '/devlog/2026-12-27-watchlamp-second-opinion': '/devlog/2026-12-24-watchlamp-second-opinion',
    '/devlog/2026-12-28-rehearsium-grading': '/devlog/2026-12-27-rehearsium-grading',
    '/devlog/2026-12-28-rehearsium-voice-energy': '/devlog/2026-12-29-rehearsium-voice-energy',
  },
  output: 'static',
  adapter: vercel(),
  integrations: [
    mdx(),
    sitemap(),
    icon({ include: { lucide: ['*'] } }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
  markdown: {
    remarkPlugins: [remarkGfm],
    rehypePlugins: [
      rehypeSlug,
      [rehypeAutolinkHeadings, { behavior: 'append' }],
      [rehypeExternalLinks, { target: '_blank', rel: ['noopener', 'noreferrer'] }],
      [
        rehypePrettyCode,
        {
          theme: { dark: 'tokyo-night', light: 'github-light' },
          keepBackground: false,
        },
      ],
    ],
    syntaxHighlight: false,
  },
});
