import type { D1Database } from '@cloudflare/workers-types';

import { HttpError } from './http';
import { invalid, isObject, readBody, toDb, type Values, withSearchText, writing } from './records';
import { columnOf, type Table, TABLES } from './tables';

/**
 * Gives a record from a browser its id in this account. The same record always gets the same one,
 * so an import repeated after a lost answer finds it already there. The browser's own id is never
 * used: another account may hold it, when two people signed in on one device.
 */
const idFor = async (userId: string, table: string, id: string) => {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify([userId, table, id])),
  );
  const hex = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return hex.slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
};

/** Keeps a time the browser recorded. Never later than now. */
const pastTime = (value: unknown, now: string) => {
  const time = typeof value === 'string' ? Date.parse(value) : NaN;
  if (!Number.isFinite(time)) return now;
  const text = new Date(time).toISOString();
  return text < now ? text : now;
};

const rowsOf = (records: Values, table: string) => {
  const rows = records[table] ?? [];
  if (!Array.isArray(rows)) throw invalid(table);
  return rows.map((row: unknown) => {
    if (!isObject(row) || typeof row.id !== 'string') throw invalid(table);
    return row as Values & { id: string };
  });
};

/** Points a record at the new ids of the recipes it names. */
const relinked = (row: Values, recipeIds: ReadonlyMap<string, string>): Values => {
  const swap = (value: unknown) => recipeIds.get(value as string) ?? value;
  return {
    ...row,
    ...('recipeId' in row && { recipeId: swap(row.recipeId) }),
    ...(isObject(row.slots) && {
      slots: Object.fromEntries(
        Object.entries(row.slots).map(([slot, value]) => [slot, swap(value)]),
      ),
    }),
  };
};

/** The row as its columns hold it. Fields the table no longer has are passed over. */
const toRow = (table: Table, record: Values, id: string, userId: string, now: string): Values => {
  const values = Object.fromEntries(
    Object.keys(table.fields).map(field => [
      columnOf(field),
      toDb(table, field, record[field] ?? null),
    ]),
  );
  return {
    ...values,
    ...withSearchText(table, values),
    id,
    user_id: userId,
    created_at: pastTime(record.createdAt, now),
    updated_at: pastTime(record.updatedAt, now),
  };
};

/**
 * Gives versions numbers that are free in the account. A recipe can be moved, get a version there,
 * and get another one in a browser tab that was still open. One that was moved before keeps the
 * number it got then.
 */
const renumber = async (rows: Values[], db: D1Database, userId: string) => {
  if (rows.length === 0) return rows;
  const { results } = await db
    .prepare(
      `select id, recipe_id, version from recipe_versions
       where user_id = ? and recipe_id in (select value from json_each(?))`,
    )
    .bind(userId, JSON.stringify(rows.map(row => row.recipe_id)))
    .all<{ id: string; recipe_id: string; version: number }>();
  const given = new Map(results.map(({ id, version }) => [id, version]));
  const taken = new Map<unknown, Set<number>>();
  const numbersOf = (recipeId: unknown) => {
    const numbers = taken.get(recipeId) ?? new Set<number>();
    taken.set(recipeId, numbers);
    return numbers;
  };
  for (const { recipe_id, version } of results) numbersOf(recipe_id).add(version);

  return [...rows]
    .sort((a, b) => Number(a.version) - Number(b.version))
    .map(row => {
      const before = given.get(String(row.id));
      if (before !== undefined) return { ...row, version: before };
      const numbers = numbersOf(row.recipe_id);
      const wanted = Number(row.version);
      const version = numbers.has(wanted) ? Math.max(...numbers) + 1 : wanted;
      numbers.add(version);
      return { ...row, version };
    });
};

/**
 * Serves `POST /api/import`: adds the records a visitor made before signing in, all of them or
 * none. One that is already there is replaced only by a newer change. An account that has records of its own is left alone unless the user agreed, because the
 * records in a browser may be someone else's.
 * @param request `{ records: { [table]: rows }, addToExisting }`
 * @param db database
 * @param userId account from the session — never from the request
 * @returns `{ imported: false }` when the account is not empty and the user has to be asked
 * @throws HttpError when a record is not acceptable; nothing is stored then
 */
export const handleImport = async (request: Request, db: D1Database, userId: string) => {
  if (request.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const { records, addToExisting } = await readBody(request);
  if (!isObject(records)) throw invalid('records');

  const recipeIds = new Map(
    await Promise.all(
      rowsOf(records, 'recipes').map(
        async ({ id }) => [id, await idFor(userId, 'recipes', id)] as const,
      ),
    ),
  );
  const now = new Date().toISOString();
  const tables = await Promise.all(
    Object.entries(TABLES).map(async ([name, table]) => ({
      name,
      rows: await Promise.all(
        rowsOf(records, name).map(async row =>
          toRow(table, relinked(row, recipeIds), await idFor(userId, name, row.id), userId, now),
        ),
      ),
    })),
  );

  if (addToExisting !== true) {
    // Records of this very import do not count: they are there when its first answer was lost.
    const others = await db.batch<{ other: number }>(
      tables.map(({ name, rows }) =>
        db
          .prepare(
            `select exists (select 1 from ${name} where user_id = ? and id not in (select value from json_each(?))) as other`,
          )
          .bind(userId, JSON.stringify(rows.map(row => row.id))),
      ),
    );
    if (others.some(({ results }) => results[0]?.other === 1)) return { imported: false };
  }

  const numbered = await Promise.all(
    tables.map(async ({ name, rows }) => ({
      name,
      rows: name === 'recipe_versions' ? await renumber(rows, db, userId) : rows,
    })),
  );
  // One statement per table, however many rows: D1 limits the statements of a request. A batch is
  // one transaction, and `TABLES` lists recipes before the versions that refer to them.
  const inserts = numbered.flatMap(({ name, rows }) => {
    if (!rows[0]) return [];
    const columns = Object.keys(rows[0]);
    const changed = columns.filter(column => !['id', 'user_id', 'created_at'].includes(column));
    return db
      .prepare(
        `insert into ${name} (${columns.join(', ')})
         select ${columns.map(column => `json_extract(value, '$.${column}')`).join(', ')}
         from json_each(?) where true
         on conflict (id) do update set
           ${changed.map(column => `${column} = excluded.${column}`).join(', ')}
         where ${name}.user_id = excluded.user_id and ${name}.updated_at < excluded.updated_at`,
      )
      .bind(JSON.stringify(rows));
  });
  if (inserts.length > 0) await writing(() => db.batch(inserts));
  return { imported: true };
};
