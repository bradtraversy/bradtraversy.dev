export const updateTopics = ['articles', 'projects-tools', 'devlogs'] as const;
export type UpdateTopic = typeof updateTopics[number];

export function parseTopics(value: unknown): UpdateTopic[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.some((topic) => !updateTopics.includes(topic))) return null;
  return [...new Set(value)] as UpdateTopic[];
}

export function subscriptionMetadata(topics: UpdateTopic[]) {
  return {
    updates_version: '1',
    articles: topics.includes('articles') ? 'yes' : 'no',
    projects_tools: topics.includes('projects-tools') ? 'yes' : 'no',
    devlogs: topics.includes('devlogs') ? 'yes' : 'no',
  };
}

export function createSubscribeHandler(apiKey: string | undefined, send: typeof fetch = fetch) {
  return async (request: Request): Promise<Response> => {
    const wantsJson = (request.headers.get('accept') ?? '').includes('application/json')
      || (request.headers.get('content-type') ?? '').includes('application/json');
    const reply = (ok: boolean, error?: string, status = 200) => {
      if (wantsJson) return Response.json({ ok, ...(error ? { error } : {}) }, { status });
      if (ok) return new Response(null, { status: 303, headers: { Location: '/subscribed' } });
      // All error text is supplied here, never copied from a provider response or request.
      return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>email updates</title><main><h1>check your signup</h1><p>${error}</p><a href="/subscribe">back to signup</a></main></html>`, {
        status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    };

    let email: unknown;
    let topics: UpdateTopic[] | null;
    try {
      if ((request.headers.get('content-type') ?? '').includes('application/json')) {
        const body: unknown = await request.json();
        if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(false, 'Enter a valid email address.', 400);
        const input = body as Record<string, unknown>;
        email = input.email;
        // Preserve the existing email-only API contract. Explicit empty choices are invalid.
        topics = input.topics === undefined ? [...updateTopics] : parseTopics(input.topics);
      } else {
        const form = await request.formData();
        email = form.get('email');
        const choices = form.getAll('topics');
        topics = choices.length === 0 && !form.has('choose_topics') ? [...updateTopics] : parseTopics(choices);
      }
    } catch {
      return reply(false, 'The form could not be read. Please try again.', 400);
    }

    if (typeof email !== 'string' || email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return reply(false, 'Enter a valid email address.', 400);
    if (!topics) return reply(false, 'Choose at least one topic.', 400);
    if (!apiKey) return reply(false, 'Email signup is unavailable right now. Please try again later.', 503);

    try {
      const response = await send('https://api.buttondown.com/v1/subscribers', {
        method: 'POST',
        headers: { Authorization: `Token ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email_address: email.trim(), metadata: subscriptionMetadata(topics) }),
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) return reply(true);
      const data: unknown = await response.json().catch(() => null);
      // Do not expose membership or let an unauthenticated form replace existing preferences.
      if (data && typeof data === 'object' && 'code' in data && (data.code === 'email_already_exists' || data.code === 'subscriber_already_exists')) return reply(true);
      return reply(false, 'Email signup is unavailable right now. Please try again later.', 502);
    } catch {
      return reply(false, 'Email signup is unavailable right now. Please try again later.', 502);
    }
  };
}
