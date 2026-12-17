import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.fn<typeof fetch>();

/** The session is kept for the life of the page, so every test opens a new one. */
const openPage = async () => {
  vi.resetModules();
  const { createCollection } = await import('./collection');
  const { readSession } = await import('./session');
  return { readSession, cameras: createCollection('cameras') };
};

beforeEach(() => vi.stubGlobal('fetch', request));
afterEach(() => {
  request.mockReset();
  vi.unstubAllGlobals();
});

describe('session', () => {
  it('when the server says there is no session, the visitor must be signed out', async () => {
    request.mockResolvedValue(Response.json(null));
    const { readSession, cameras } = await openPage();
    expect(await readSession()).toEqual({ status: 'signed-out' });
    expect(await cameras.list()).toEqual([]);
  });

  it('when the connection drops during the answer, the visitor must not look signed out', async () => {
    const broken = new ReadableStream({ start: stream => stream.error(new Error('lost')) });
    request.mockResolvedValueOnce(new Response(broken));
    const { readSession } = await openPage();
    expect(await readSession()).toEqual({ status: 'unreachable' });

    request.mockResolvedValueOnce(Response.json({ user: { email: 'ann@example.com' } }));
    expect((await readSession()).status).toBe('signed-in');
  });

  it('when the server cannot be reached, reading records must fail rather than be empty', async () => {
    request.mockRejectedValue(new TypeError('Failed to fetch'));
    const { cameras } = await openPage();
    await expect(cameras.list()).rejects.toThrow('could not be reached');
    await expect(cameras.count()).rejects.toThrow('could not be reached');
    await expect(cameras.save({ name: 'X-T50' } as never)).rejects.toThrow('could not be reached');
  });
});
