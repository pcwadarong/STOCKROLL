import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logRequest } from './log';

const ID = '3f0c2b1e-8a55-4c57-9d0e-0a1b2c3d4e5f';
const request = (path: string, init?: RequestInit) =>
  new Request(`https://stockroll.test${path}`, init);

describe('request log', () => {
  const lines: [string, unknown][] = [];

  beforeEach(() => {
    lines.length = 0;
    for (const level of ['info', 'warn', 'error'] as const)
      vi.spyOn(console, level).mockImplementation(line => lines.push([level, line]));
  });
  afterEach(() => vi.restoreAllMocks());

  it('when a request succeeds, it must leave one line with the route and the result', () => {
    logRequest(request(`/api/records/cameras/${ID}`), new Response(null), Date.now());
    expect(lines).toEqual([
      [
        'info',
        { method: 'GET', route: '/api/records/cameras/:id', status: 200, ms: expect.any(Number) },
      ],
    ]);
  });

  it.each([
    [404, 'warn'],
    [500, 'error'],
  ])('when the answer is %i, it must be logged as %s with the reason', (status, level) => {
    logRequest(request('/api/x'), new Response(null, { status }), Date.now(), 'Reason');
    expect(lines).toEqual([[level, expect.objectContaining({ status, error: 'Reason' })]]);
  });

  it('when sign-in fails with a redirect, it must log why', () => {
    const response = new Response(null, {
      status: 302,
      headers: { Location: '/?error=state_mismatch' },
    });
    logRequest(request('/api/auth/callback/google'), response, Date.now());
    expect(lines).toEqual([['warn', expect.objectContaining({ error: 'state_mismatch' })]]);
  });

  it('when a request carries personal data, none of it must reach the log', () => {
    const response = new Response(null, {
      status: 302,
      headers: { Location: '/?error=ann@example.com' },
    });
    logRequest(
      request('/api/auth/callback/google?code=secret-code', {
        headers: { 'X-Test': 'secret-header' },
      }),
      response,
      Date.now(),
    );
    expect(JSON.stringify(lines)).not.toMatch(/secret|ann@/);
  });
});
