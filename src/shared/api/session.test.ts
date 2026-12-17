import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.fn<typeof fetch>();

/** The session is kept for the life of the page, so every test opens a new one. */
const openPage = async () => {
  vi.resetModules();
  const { createCollection } = await import('./collection');
  const { readSession } = await import('./session');
  return { readSession, cameras: createCollection('cameras', { defaults: {} }) };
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

  describe('with storage', () => {
    beforeEach(() => {
      const kept = new Map<string, string>();
      vi.stubGlobal('localStorage', {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => kept.set(key, value),
        removeItem: (key: string) => kept.delete(key),
      });
    });

    it('when a signed-out visitor returns offline, their records must still open', async () => {
      request.mockResolvedValueOnce(Response.json(null));
      const first = await openPage();
      await first.cameras.save({ name: 'X-T50' } as never);

      request.mockRejectedValue(new TypeError('Failed to fetch'));
      const { readSession, cameras } = await openPage();
      expect(await readSession()).toEqual({ status: 'signed-out' });
      expect(await cameras.count()).toBe(1);
    });

    it('when a signed-in user returns offline, they must not be taken for a visitor', async () => {
      request.mockResolvedValueOnce(Response.json(null));
      await (await openPage()).readSession();
      request.mockResolvedValueOnce(Response.json({ user: { email: 'ann@example.com' } }));
      await (await openPage()).readSession();

      request.mockRejectedValue(new TypeError('Failed to fetch'));
      expect(await (await openPage()).readSession()).toEqual({ status: 'unreachable' });
    });

    it('when records are moved, they must leave this browser only after the server confirms', async () => {
      request.mockResolvedValueOnce(Response.json(null));
      const { cameras } = await openPage();
      await cameras.save({ name: 'X-T50' } as never);
      const { moveGuestRecords } = await import('./move-guest-records');
      const { countGuestRecords } = await import('./guest-store');

      request.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      await expect(moveGuestRecords(false)).rejects.toThrow();
      request.mockResolvedValueOnce(Response.json({ imported: false }));
      expect(await moveGuestRecords(false)).toEqual({ status: 'occupied' });
      expect(countGuestRecords()).toBe(1);

      request.mockResolvedValueOnce(Response.json({ imported: true }));
      expect(await moveGuestRecords(true)).toEqual({ status: 'moved', count: 1 });
      expect(countGuestRecords()).toBe(0);
    });
  });
});
