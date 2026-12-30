import type { APIRoute } from 'astro';
import { createSubscribeHandler } from '../../lib/subscriptions';

export const prerender = false;

export const POST: APIRoute = ({ request }) =>
  createSubscribeHandler(import.meta.env.BUTTONDOWN_API_KEY)(request);
