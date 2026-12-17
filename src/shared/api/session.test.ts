import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.fn<typeof fetch>();

/** The session is kept for the life of the page, so every test opens a new one. */
const openPage = async () => {
  vi.resetModules();
  const { createCollection } = await import('./collection');
  return {
    ...(await import('./session')),
    cameras: createCollection('cameras', { defaults: {} }),
  };
};

const session = (id: string) => Response.json({ user: { id, email: `${id}@example.com` } });
const refused = (status: number) => Response.json({ error: 'No' }, { status });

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

    request.mockResolvedValueOnce(session('ann'));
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
      request.mockResolvedValueOnce(session('ann'));
      await (await openPage()).readSession();

      request.mockRejectedValue(new TypeError('Failed to fetch'));
      expect(await (await openPage()).readSession()).toEqual({ status: 'unreachable' });
    });

    it('when an answer comes too late to count, it must not count on the next visit either', async () => {
      request.mockResolvedValueOnce(session('ann'));
      const { readSession, recheckSession, markSignedOut } = await openPage();
      await readSession();
      request.mockResolvedValueOnce(session('ann'));
      const checking = recheckSession();
      markSignedOut();
      await checking;

      request.mockRejectedValue(new TypeError('Failed to fetch'));
      expect(await (await openPage()).readSession()).toEqual({ status: 'signed-out' });
    });

    it('when another tab switched accounts, records in this browser must not go to the new one unasked', async () => {
      request.mockResolvedValueOnce(Response.json(null));
      const { cameras, recheckSession, sessionState } = await openPage();
      await cameras.save({ name: 'X-T50' } as never);
      const { moveGuestRecords } = await import('./move-guest-records');
      const { countGuestRecords } = await import('./guest-store');
      request.mockResolvedValueOnce(session('ann'));
      await recheckSession();

      request.mockResolvedValueOnce(refused(412)).mockResolvedValueOnce(session('ben'));
      await expect(moveGuestRecords(true)).rejects.toThrow('No');
      expect(request.mock.calls[2]![1]!.headers).toMatchObject({ 'X-Account-Id': 'ann' });
      expect(sessionState()).toMatchObject({ id: 'ben' });
      expect(countGuestRecords()).toBe(1);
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

describe('another tab', () => {
  it('when it switched accounts, a save must name the account on screen and then follow the new one', async () => {
    request.mockResolvedValueOnce(session('ann'));
    const { readSession, sessionState, accountSwitches, onAuthChange, cameras } = await openPage();
    await readSession();
    const reread = vi.fn();
    onAuthChange(reread);

    request.mockResolvedValueOnce(refused(412)).mockResolvedValueOnce(session('ben'));
    await expect(cameras.save({ name: 'X-T50' } as never)).rejects.toThrow('No');

    expect(request.mock.calls[1]![1]!.headers).toMatchObject({ 'X-Account-Id': 'ann' });
    expect(sessionState()).toMatchObject({ status: 'signed-in', id: 'ben' });
    expect(accountSwitches()).toBe(1);
    expect(reread).toHaveBeenCalledOnce();
  });

  it('when it signed out and in as someone else, that must count as a switch too', async () => {
    request.mockResolvedValueOnce(session('ann'));
    const { readSession, recheckSession, accountSwitches } = await openPage();
    await readSession();
    request.mockResolvedValueOnce(Response.json(null)).mockResolvedValueOnce(session('ben'));
    await recheckSession();
    expect(accountSwitches()).toBe(0);
    await recheckSession();
    expect(accountSwitches()).toBe(1);
  });

  it('when nothing changed or the server cannot be reached, the screen must be left alone', async () => {
    request.mockResolvedValueOnce(session('ann'));
    const { readSession, recheckSession, onSessionChange, sessionState } = await openPage();
    await readSession();
    const changed = vi.fn();
    onSessionChange(changed);

    request.mockResolvedValueOnce(session('ann'));
    await recheckSession();
    request.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await recheckSession();

    expect(changed).not.toHaveBeenCalled();
    expect(sessionState()).toMatchObject({ status: 'signed-in', id: 'ann' });
  });

  it('when a refusal for the previous account arrives late, the new one must stay signed in', async () => {
    request.mockResolvedValueOnce(session('ann'));
    const { readSession, recheckSession, sessionState, cameras } = await openPage();
    await readSession();
    let answer!: (response: Response) => void;
    const late = new Promise<Response>(resolve => (answer = resolve));
    request.mockReturnValueOnce(late).mockResolvedValueOnce(session('ben'));
    const reading = cameras.list();
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    await recheckSession();
    answer(refused(401));
    await expect(reading).rejects.toThrow('No');
    expect(sessionState()).toMatchObject({ status: 'signed-in', id: 'ben' });

    request.mockResolvedValueOnce(refused(401));
    await expect(cameras.list()).rejects.toThrow('No');
    expect(sessionState()).toEqual({ status: 'signed-out' });
  });

  it('when the user signs out while the session is being checked, the older answer must not undo it', async () => {
    request.mockResolvedValueOnce(session('ann'));
    const { readSession, recheckSession, markSignedOut, sessionState } = await openPage();
    await readSession();
    request.mockResolvedValueOnce(session('ann'));
    const checking = recheckSession();
    markSignedOut();
    await checking;
    expect(sessionState()).toEqual({ status: 'signed-out' });
  });
});
