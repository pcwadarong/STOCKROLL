import { readFileSync } from 'node:fs';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getPlatformProxy, unstable_splitSqlQuery } from 'wrangler';

import type { Env } from './env';
import worker from './index';
import { TABLES } from './tables';

// Runs against the real D1 and R2 engines, in memory, with the migration as it will be deployed.
// D1 has no row-level security, so these tests are what shows one account cannot reach another's.

const ORIGIN = 'https://stockroll.test';
const SECRET = 'test-secret-that-is-long-enough-for-better-auth';

let platform: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
let env: Env;
let ann: string;
let ben: string;

/** Puts an account and a session in the database, signed the way Better Auth signs its cookie. */
const signIn = async (id: string) => {
  const now = new Date().toISOString();
  const later = new Date(Date.now() + 86_400_000).toISOString();
  await env.DB!.batch([
    env
      .DB!.prepare('insert into "user" values (?, ?, ?, 1, null, ?, ?)')
      .bind(id, id, `${id}@example.com`, now, now),
    env
      .DB!.prepare('insert into "session" values (?, ?, ?, ?, ?, null, null, ?)')
      .bind(`s-${id}`, later, `token-${id}`, now, now, id),
  ]);
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`token-${id}`));
  const signed = `token-${id}.${btoa(String.fromCharCode(...new Uint8Array(signature)))}`;
  return `__Secure-better-auth.session_token=${encodeURIComponent(signed)}`;
};

const send = (
  cookie: string | null,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
  bindings = env,
) =>
  worker.fetch(
    new Request(`${ORIGIN}/api/${path}`, {
      method,
      headers: { ...(cookie && { Cookie: cookie }), ...headers },
      ...(body !== undefined && {
        body: body instanceof Uint8Array ? (body as BodyInit) : JSON.stringify(body),
      }),
    }),
    bindings,
  );

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- answers are checked by the tests
const read = async (response: Response | Promise<Response>): Promise<any> => {
  const answer = await response;
  expect(answer.status).toBe(200);
  return answer.json();
};

const filesOf = async (userId: string, recipeId: string) => {
  const { objects } = await env.PHOTOS!.list({ prefix: `${userId}/${recipeId}` });
  return objects.map(({ key }) => key);
};

const recipe = (name: string) => ({ name, system: 'fujifilm', state: 'active' });

/**
 * The same bindings, except that `meanwhile` runs once, right before the first statement that
 * matches: what another tab does between this request's read and its write.
 */
const interrupted = (statement: RegExp, meanwhile: () => Promise<unknown>): Env => {
  let done = false;
  const DB = new Proxy(env.DB!, {
    get: (db, key) => {
      if (key !== 'prepare') return Reflect.get(db, key, db);
      return (sql: string) => {
        const prepared = db.prepare(sql);
        if (!statement.test(sql)) return prepared;
        const wait = async () => {
          if (done) return;
          done = true;
          await meanwhile();
        };
        return {
          bind: (...values: unknown[]) => {
            const bound = prepared.bind(...values);
            return {
              first: () => wait().then(() => bound.first()),
              run: () => wait().then(() => bound.run()),
            };
          },
        };
      };
    },
  });
  return { ...env, DB };
};

/** One valid record per table. A version needs a recipe of the same account. */
const SAMPLES: Record<string, (recipeId: string) => Record<string, unknown>> = {
  cameras: () => ({ name: 'Fujifilm X-T50', kind: 'digital', isFavorite: true }),
  lenses: () => ({ name: 'XF 16–80mm' }),
  films: () => ({ name: 'Kodak Gold', format: '135', kind: 'color_negative', iso: 200 }),
  recipes: () => recipe('Reala'),
  recipe_versions: recipeId => ({ recipeId, version: 1, settings: { grain: 'Weak' } }),
  recipe_kits: () => ({ name: 'Trip', slots: { FS1: 'Provia' } }),
};

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const AS_JPEG = { 'Content-Type': 'image/jpeg' };

beforeAll(async () => {
  platform = await getPlatformProxy<Env>({ persist: false, envFiles: [] });
  env = {
    ...platform.env,
    BETTER_AUTH_SECRET: SECRET,
    GOOGLE_CLIENT_ID: 'client-id',
    GOOGLE_CLIENT_SECRET: 'client-secret',
  };
  const migration = readFileSync('worker/migrations/0001_init.sql', 'utf8');
  await env.DB!.batch(unstable_splitSqlQuery(migration).map(sql => env.DB!.prepare(sql)));
  ann = await signIn('ann');
  ben = await signIn('ben');
}, 30_000);

afterAll(() => platform.dispose());

describe('sign-in', () => {
  it('when nobody is signed in, it must refuse every record and photo request', async () => {
    for (const [method, path] of [
      ['GET', 'records/cameras'],
      ['POST', 'records/cameras'],
      ['POST', 'records/cameras/page'],
      ['DELETE', 'records/cameras/x'],
      ['GET', 'recipe-photos/x/v'],
      ['PUT', 'recipe-photos/x'],
    ] as const)
      expect((await send(null, method, path, method === 'GET' ? undefined : {})).status).toBe(401);
  });

  it('when the session cookie was signed with another secret, it must be refused', async () => {
    const forged = ann.replace(/.{8}$/, 'AAAAAAA%3D');
    expect((await send(forged, 'GET', 'records/cameras')).status).toBe(401);
  });

  it('when the deployment has no accounts, it must say so rather than fail', async () => {
    const response = await worker.fetch(new Request(`${ORIGIN}/api/auth/get-session`), {
      ASSETS: env.ASSETS,
    });
    expect(response.status).toBe(503);
  });

  it('when sign-in starts, it must send the user to Google and back to this origin', async () => {
    const { url } = await read(
      send(
        null,
        'POST',
        'auth/sign-in/social',
        { provider: 'google', callbackURL: '/', errorCallbackURL: '/' },
        { 'Content-Type': 'application/json', Origin: ORIGIN },
      ),
    );
    expect(new URL(url).hostname).toBe('accounts.google.com');
    expect(new URL(url).searchParams.get('redirect_uri')).toBe(
      `${ORIGIN}/api/auth/callback/google`,
    );
  });

  it('when sign-in starts, Google must let the user choose the account', async () => {
    const { url } = await read(
      send(
        null,
        'POST',
        'auth/sign-in/social',
        { provider: 'google', callbackURL: '/' },
        { 'Content-Type': 'application/json', Origin: ORIGIN },
      ),
    );
    expect(new URL(url).searchParams.get('prompt')).toBe('select_account');
  });

  it('when using records extends the session, the browser must get the new cookie', async () => {
    const eve = await signIn('eve');
    const first = await send(eve, 'GET', 'records/cameras');
    expect(first.headers.getSetCookie().join()).toContain('better-auth.session_token=');
    // Extended just now, so there is nothing new to hand out.
    expect((await send(eve, 'GET', 'records/cameras')).headers.getSetCookie()).toEqual([]);
  });

  it('when a request that extends the session fails, the browser must still get the new cookie', async () => {
    const fay = await signIn('fay');
    const response = await send(fay, 'GET', 'records/cameras/missing');
    expect(response.status).toBe(404);
    expect(response.headers.getSetCookie().join()).toContain('better-auth.session_token=');
  });

  it('when the screen was opened by another account, nothing must be saved or read', async () => {
    const asAnn = { 'X-Account-Id': 'ann' };
    const draft = { name: 'Typed as ann', kind: 'digital' };
    expect((await send(ben, 'POST', 'records/cameras', draft, asAnn)).status).toBe(412);
    expect((await send(ben, 'GET', 'records/cameras', undefined, asAnn)).status).toBe(412);
    const saved = await read(send(ben, 'GET', 'records/cameras'));
    expect(saved.map((row: { name: string }) => row.name)).not.toContain('Typed as ann');
    expect((await send(ann, 'GET', 'records/cameras', undefined, asAnn)).status).toBe(200);
  });

  it('when a write comes from another site, it must be refused', async () => {
    const response = await send(ann, 'POST', 'records/cameras', SAMPLES.cameras!(''), {
      'Sec-Fetch-Site': 'cross-site',
    });
    expect(response.status).toBe(403);
  });
});

describe('ownership', () => {
  it('when a table is reachable, these tests must cover it', () => {
    expect(Object.keys(SAMPLES).sort()).toEqual(Object.keys(TABLES).sort());
  });

  it.each(Object.keys(SAMPLES))(
    'when a record in %s belongs to someone else, it must not be read, counted, changed or deleted',
    async table => {
      const { id: recipeId } = await read(send(ann, 'POST', 'records/recipes', recipe('Parent')));
      const sample = SAMPLES[table]!(recipeId);
      const mine = await read(send(ann, 'POST', `records/${table}`, sample));
      const path = `records/${table}`;
      const page = { order: [{ column: 'createdAt' }], from: 0, to: 99 };

      expect(await read(send(ben, 'GET', path))).toEqual([]);
      expect((await send(ben, 'GET', `${path}/${mine.id}`)).status).toBe(404);
      expect(await read(send(ben, 'POST', `${path}/page`, page))).toEqual({ rows: [], total: 0 });
      expect(await read(send(ben, 'POST', `${path}/count`, {}))).toEqual({ total: 0 });
      expect(
        await read(send(ben, 'POST', `${path}/where`, { field: 'id', values: [mine.id] })),
      ).toEqual([]);
      expect((await send(ben, 'PATCH', `${path}/${mine.id}`, {})).status).toBe(404);
      await send(ben, 'DELETE', `${path}/${mine.id}`);

      expect(await read(send(ann, 'GET', `${path}/${mine.id}`))).toEqual(mine);
    },
  );

  it('when a record claims an owner, it must be refused', async () => {
    const claimed = { ...SAMPLES.cameras!(''), userId: 'ben' };
    expect((await send(ann, 'POST', 'records/cameras', claimed)).status).toBe(400);
  });

  it("when a version names another account's recipe, it must be refused", async () => {
    const { id } = await read(send(ann, 'POST', 'records/recipes', recipe('Private')));
    const version = SAMPLES.recipe_versions!(id);
    expect((await send(ben, 'POST', 'records/recipe_versions', version)).status).toBe(400);
  });

  it("when a photo belongs to someone else's recipe, it must not be read, replaced or removed", async () => {
    const { id } = await read(send(ann, 'POST', 'records/recipes', recipe('With photo')));
    const { photoPath } = await read(send(ann, 'PUT', `recipe-photos/${id}`, JPEG, AS_JPEG));

    expect((await send(ben, 'GET', `recipe-photos/${photoPath}`)).status).toBe(404);
    expect((await send(ben, 'PUT', `recipe-photos/${id}`, JPEG, AS_JPEG)).status).toBe(404);
    await send(ben, 'DELETE', `recipe-photos/${id}`);
    await send(ben, 'DELETE', `records/recipes/${id}`);

    const photo = await send(ann, 'GET', `recipe-photos/${photoPath}`);
    expect(new Uint8Array(await photo.arrayBuffer())).toEqual(JPEG);
    expect((await read(send(ann, 'GET', `records/recipes/${id}`))).photoPath).toBe(photoPath);
  });
});

describe('records', () => {
  it('when a record is saved and read back, it must keep its values and their types', async () => {
    const film = await read(send(ann, 'POST', 'records/films', SAMPLES.films!('')));
    expect(film).toMatchObject({ iso: 200, isFavorite: false, note: null });

    // A screen saves back the whole record it read, read-only fields included.
    const saved = await read(
      send(ann, 'PATCH', `records/films/${film.id}`, { ...film, isFavorite: true }),
    );
    expect(saved).toEqual({ ...film, isFavorite: true, updatedAt: saved.updatedAt });

    const strip = await read(send(ann, 'POST', 'records/recipe_kits', SAMPLES.recipe_kits!('')));
    expect(strip.slots).toEqual({ FS1: 'Provia' });
  });

  it('when a value is not allowed, it must be refused with no database detail', async () => {
    for (const draft of [
      { name: 'No kind' },
      { name: 'Wrong kind', kind: 'toaster' },
      { name: 5, kind: 'digital' },
      { name: 'Unknown field', kind: 'digital', 'name = name; --': 'x' },
    ]) {
      const response = await send(ann, 'POST', 'records/cameras', draft);
      expect(response.status).toBe(400);
      expect(JSON.stringify(await response.json())).not.toMatch(/constraint|SQLITE|cameras/i);
    }
  });

  it('when a refused request holds personal data, it must not reach the log', async () => {
    const lines: unknown[] = [];
    for (const level of ['info', 'warn', 'error'] as const)
      vi.spyOn(console, level).mockImplementation(line => lines.push(line));
    const draft = { name: 'X', kind: 'digital', 'ann@example.com': 'x' };
    await send(ann, 'POST', 'records/cameras', draft);
    await send(ann, 'GET', 'records/cameras/ann@example.com');
    vi.restoreAllMocks();
    expect(lines).toHaveLength(2);
    expect(JSON.stringify(lines)).not.toContain('example.com');
  });

  it('when a name in a query is not a column, it must be refused', async () => {
    const order = [{ column: 'createdAt' }];
    for (const query of [
      { order: [{ column: 'id; drop table cameras' }], from: 0, to: 1 },
      { order, from: 0, to: 1, filters: { userId: 'ben' } },
      { order, from: 0, to: 1, filters: { constructor: 'x' } },
    ])
      expect((await send(ann, 'POST', 'records/cameras/page', query)).status).toBe(400);
    expect((await send(ann, 'GET', 'records/session')).status).toBe(404);
    expect((await send(ann, 'GET', 'records/user')).status).toBe(404);
  });

  it('when a recipe already has a version with that number, it must answer with a conflict', async () => {
    const { id } = await read(send(ann, 'POST', 'records/recipes', recipe('Twice')));
    const version = SAMPLES.recipe_versions!(id);
    await read(send(ann, 'POST', 'records/recipe_versions', version));
    expect((await send(ann, 'POST', 'records/recipe_versions', version)).status).toBe(409);
  });

  it('when a recipe is deleted, its versions and its photo must go with it', async () => {
    const { id } = await read(send(ann, 'POST', 'records/recipes', recipe('Gone')));
    await read(send(ann, 'POST', 'records/recipe_versions', SAMPLES.recipe_versions!(id)));
    await read(send(ann, 'PUT', `recipe-photos/${id}`, JPEG, AS_JPEG));

    await read(send(ann, 'DELETE', `records/recipes/${id}`));
    const left = { field: 'recipeId', values: [id] };
    expect(await read(send(ann, 'POST', 'records/recipe_versions/where', left))).toEqual([]);
    expect(await filesOf('ann', id)).toEqual([]);
  });
});

describe('lists', () => {
  const order = [
    { column: 'listRank' },
    { column: 'isFavorite', descending: true },
    { column: 'createdAt' },
  ];
  let cat: string;
  const names = async (query: object) => {
    const answer = await read(
      send(cat, 'POST', 'records/cameras/page', { order, from: 0, to: 9, ...query }),
    );
    return { names: answer.rows.map((row: { name: string }) => row.name), total: answer.total };
  };

  beforeAll(async () => {
    cat = await signIn('cat');
    for (const camera of [
      { name: 'Sold', kind: 'film', status: 'sold' },
      { name: 'In use', kind: 'digital' },
      { name: 'Broken', kind: 'film', status: 'repair' },
      { name: 'X-T50', kind: 'digital', isFavorite: true, note: '여행용 100% *star*' },
    ])
      await read(send(cat, 'POST', 'records/cameras', camera));
  });

  it('when ordered by rank, gear in use must lead with favorites first, and sold gear come last', async () => {
    expect((await names({})).names).toEqual(['X-T50', 'In use', 'Broken', 'Sold']);
  });

  it('when a stretch is asked for, it must come with the number of all matches', async () => {
    expect(await names({ from: 1, to: 2 })).toEqual({ names: ['In use', 'Broken'], total: 4 });
    expect(await names({ from: 50, to: 60 })).toEqual({ names: [], total: 4 });
  });

  it('when filtered, it must compare booleans and text alike', async () => {
    expect((await names({ filters: { isFavorite: 'true' } })).names).toEqual(['X-T50']);
    expect((await names({ filters: { kind: 'film', status: 'sold' } })).names).toEqual(['Sold']);
  });

  it('when searched, every word must be found, ignoring case, width and dashes', async () => {
    expect((await names({ search: 'ＸＴ５０ 여행' })).names).toEqual(['X-T50']);
    expect((await names({ search: 'xt50 missing' })).names).toEqual([]);
  });

  it('when a search has a wildcard character, it must look for that character', async () => {
    for (const search of ['100%', '*', '*star*'])
      expect((await names({ search })).names).toEqual(['X-T50']);
  });

  it('when a search is long, it must still be answered', async () => {
    expect((await names({ search: '가'.repeat(80) })).names).toEqual([]);
    expect((await names({ search: 'x '.repeat(150) })).names).toEqual(['X-T50']);
  });

  it('when a record is edited, the search must follow the new text and keep the untouched text', async () => {
    const [{ id }] = await read(send(cat, 'GET', 'records/cameras'));
    await read(send(cat, 'PATCH', `records/cameras/${id}`, { note: 'Grandfather' }));
    expect((await names({ search: 'sold grandfather' })).names).toEqual(['Sold']);
  });

  it('when two tabs edit different fields at once, the search must find both edits', async () => {
    const { id } = await read(send(cat, 'POST', 'records/films', SAMPLES.films!('')));
    const path = `records/films/${id}`;
    const meanwhile = () => read(send(cat, 'PATCH', path, { name: 'Portra' }));
    const racing = interrupted(/^update films/, meanwhile);
    await read(send(cat, 'PATCH', path, { note: 'Beach' }, {}, racing));

    const query = { order: [{ column: 'createdAt' }], from: 0, to: 9, search: 'portra beach' };
    expect((await read(send(cat, 'POST', 'records/films/page', query))).total).toBe(1);
    expect(await read(send(cat, 'GET', path))).toMatchObject({ name: 'Portra', note: 'Beach' });
  });

  it('when a record is deleted while it is being saved, the save must say it is gone', async () => {
    const { id } = await read(send(cat, 'POST', 'records/films', SAMPLES.films!('')));
    const path = `records/films/${id}`;
    const racing = interrupted(/^update films/, () => read(send(cat, 'DELETE', path)));
    expect((await send(cat, 'PATCH', path, { note: 'Late' }, {}, racing)).status).toBe(404);
  });

  it('when more than 100 values are looked up, it must still answer', async () => {
    const [{ id }] = await read(send(cat, 'GET', 'records/cameras'));
    const values = [...Array.from({ length: 150 }, (_, index) => `none-${index}`), id];
    const found = await read(send(cat, 'POST', 'records/cameras/where', { field: 'id', values }));
    expect(found).toHaveLength(1);
  });
});

describe('recipe photos', () => {
  it('when a photo is replaced, its address must change and the old file must be gone', async () => {
    const { id } = await read(send(ann, 'POST', 'records/recipes', recipe('Replaced')));
    const first = await read(send(ann, 'PUT', `recipe-photos/${id}`, JPEG, AS_JPEG));
    const next = new Uint8Array([...JPEG, 9]);
    const second = await read(send(ann, 'PUT', `recipe-photos/${id}`, next, AS_JPEG));
    expect(second.photoPath).not.toBe(first.photoPath);

    const { objects } = await env.PHOTOS!.list({ prefix: `ann/${id}` });
    expect(objects.map(({ size }) => size)).toEqual([next.length]);
  });

  it('when the file is too large or not a JPEG, it must be refused and not stored', async () => {
    const { id } = await read(send(ann, 'POST', 'records/recipes', recipe('Refused')));
    const large = new Uint8Array(1024 * 1024 + 1);
    large.set(JPEG);
    expect((await send(ann, 'PUT', `recipe-photos/${id}`, large, AS_JPEG)).status).toBe(413);
    const text = new TextEncoder().encode('<script>');
    expect((await send(ann, 'PUT', `recipe-photos/${id}`, text, AS_JPEG)).status).toBe(415);
    expect(await filesOf('ann', id)).toEqual([]);
  });

  it('when the address of a delete is not a recipe, the photo must stay', async () => {
    const { id } = await read(send(ann, 'POST', 'records/recipes', recipe('Kept')));
    await read(send(ann, 'PUT', `recipe-photos/${id}`, JPEG, AS_JPEG));
    expect((await send(ann, 'DELETE', `records/recipes/${id}/extra`)).status).toBe(404);
    expect(await filesOf('ann', id)).toHaveLength(1);
  });

  it('when deleting a recipe fails halfway, what is left must not point at a missing photo', async () => {
    const { id } = await read(send(ann, 'POST', 'records/recipes', recipe('Half deleted')));
    await read(send(ann, 'PUT', `recipe-photos/${id}`, JPEG, AS_JPEG));
    const block = `create trigger block_delete before delete on recipes begin select raise(abort, 'no'); end`;
    await env.DB!.prepare(block).run();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect((await send(ann, 'DELETE', `records/recipes/${id}`)).status).toBe(500);
    } finally {
      vi.restoreAllMocks();
      await env.DB!.prepare('drop trigger block_delete').run();
    }
    expect((await read(send(ann, 'GET', `records/recipes/${id}`))).photoPath).toBeNull();
  });

  it('when a photo is replaced and removed at once, the recipe must never point at a missing file', async () => {
    const next = new Uint8Array([...JPEG, 9]);
    const change = {
      PUT: (id: string, bindings = env) =>
        send(ann, 'PUT', `recipe-photos/${id}`, next, AS_JPEG, bindings),
      DELETE: (id: string, bindings = env) =>
        send(ann, 'DELETE', `recipe-photos/${id}`, undefined, {}, bindings),
    };
    for (const [first, second] of [
      ['PUT', 'DELETE'],
      ['DELETE', 'PUT'],
      ['PUT', 'PUT'],
    ] as const) {
      const { id } = await read(send(ann, 'POST', 'records/recipes', recipe('Raced')));
      await read(send(ann, 'PUT', `recipe-photos/${id}`, JPEG, AS_JPEG));
      const racing = interrupted(/^update recipes set photo_path/, () => read(change[second](id)));
      await read(change[first](id, racing));

      const { photoPath } = await read(send(ann, 'GET', `records/recipes/${id}`));
      expect(await filesOf('ann', id)).toEqual(photoPath ? [`ann/${photoPath}.jpg`] : []);
    }
  });

  it('when the recipe is deleted during an upload, no file must be left behind', async () => {
    const { id } = await read(send(ann, 'POST', 'records/recipes', recipe('Vanished')));
    const racing = interrupted(/^update recipes set photo_path/, () =>
      read(send(ann, 'DELETE', `records/recipes/${id}`)),
    );
    const upload = await send(ann, 'PUT', `recipe-photos/${id}`, JPEG, AS_JPEG, racing);
    expect(upload.status).toBe(404);
    expect(await filesOf('ann', id)).toEqual([]);
  });

  it('when a photo is added while its recipe is being deleted, it must go too', async () => {
    const { id } = await read(send(ann, 'POST', 'records/recipes', recipe('Late photo')));
    const racing = interrupted(/^delete from recipes/, () =>
      read(send(ann, 'PUT', `recipe-photos/${id}`, JPEG, AS_JPEG)),
    );
    await read(send(ann, 'DELETE', `records/recipes/${id}`, undefined, {}, racing));
    expect(await filesOf('ann', id)).toEqual([]);
  });

  it('when more files are left than one answer can name, all of them must be deleted', async () => {
    const { id } = await read(send(ann, 'POST', 'records/recipes', recipe('Crowded')));
    for (const name of ['a', 'b', 'c']) await env.PHOTOS!.put(`ann/${id}/${name}.jpg`, JPEG);
    const PHOTOS = new Proxy(env.PHOTOS!, {
      get: (bucket, key) =>
        key === 'list'
          ? (options: object) => bucket.list({ ...options, limit: 1 })
          : Reflect.get(bucket, key),
    });
    await read(send(ann, 'DELETE', `records/recipes/${id}`, undefined, {}, { ...env, PHOTOS }));
    expect(await filesOf('ann', id)).toEqual([]);
  });

  it('when the file cannot be deleted, removing the photo must fail and stay possible', async () => {
    const { id } = await read(send(ann, 'POST', 'records/recipes', recipe('Stuck')));
    const { photoPath } = await read(send(ann, 'PUT', `recipe-photos/${id}`, JPEG, AS_JPEG));
    const PHOTOS = new Proxy(env.PHOTOS!, {
      get: (bucket, key) =>
        key === 'delete' ? () => Promise.reject(new Error('down')) : Reflect.get(bucket, key),
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = await send(
      ann,
      'DELETE',
      `recipe-photos/${id}`,
      undefined,
      {},
      { ...env, PHOTOS },
    );
    vi.restoreAllMocks();
    expect(failed.status).toBe(500);
    expect((await read(send(ann, 'GET', `records/recipes/${id}`))).photoPath).toBe(photoPath);

    await read(send(ann, 'DELETE', `recipe-photos/${id}`));
    expect(await filesOf('ann', id)).toEqual([]);
  });

  it('when a photo is shown again, it must be checked with the server and not sent twice', async () => {
    const { id } = await read(send(ann, 'POST', 'records/recipes', recipe('Cached')));
    const { photoPath } = await read(send(ann, 'PUT', `recipe-photos/${id}`, JPEG, AS_JPEG));
    const photo = await send(ann, 'GET', `recipe-photos/${photoPath}`);
    expect(photo.headers.get('Cache-Control')).toBe('private, no-cache');
    const again = await send(ann, 'GET', `recipe-photos/${photoPath}`, undefined, {
      'If-None-Match': photo.headers.get('ETag')!,
    });
    expect(again.status).toBe(304);
  });
});
