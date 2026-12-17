import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.fn<typeof fetch>();

/** The session is kept for the life of the page, so every test opens a new one. */
const openPage = async () => {
  vi.resetModules();
  const { createCollection } = await import('./collection');
  return { ...(await import('./session')), cameras: createCollection('cameras') };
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
