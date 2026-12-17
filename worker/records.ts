import type { D1Database } from '@cloudflare/workers-types';

import { HttpError } from './http';
import { searchText, searchWords } from './search';
import { columnOf, kindOf, type Table, TABLES } from './tables';

export type Values = Record<string, unknown>;
type Sql = { text: string; params: unknown[] };

/** A table together with the account whose records are being reached. */
type Scope = { db: D1Database; name: string; table: Table; userId: string };

/** Tells a JSON object from everything else a request can hold. */
export const isObject = (value: unknown): value is Values =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The answer to a value that cannot be stored. `field` must be a known name, never request text. */
export const invalid = (field: string) => new HttpError(400, `Invalid value for ${field}`);

/** Turns a field's value into what its column holds, refusing a value of another kind. */
export const toDb = (table: Table, field: string, value: unknown) => {
  if (value === null) return null;
  switch (kindOf(table, field)) {
    case 'text':
      if (typeof value === 'string') return value;
      break;
    case 'integer':
      if (Number.isSafeInteger(value)) return value;
      break;
    case 'boolean':
      if (typeof value === 'boolean') return Number(value);
      break;
    case 'json':
      if (isObject(value)) return JSON.stringify(value);
      break;
  }
  throw invalid(field);
};

const fromDb = (table: Table, row: Values): Values => {
  const fields = [...Object.keys(table.fields), ...Object.keys(table.readOnly)];
  const entries = fields.map(field => {
    const value = row[columnOf(field)];
    const kind = kindOf(table, field);
    if (value === null || value === undefined) return [field, null];
    if (kind === 'boolean') return [field, value === 1];
    if (kind === 'json') return [field, JSON.parse(String(value))];
    return [field, value];
  });
  return { id: row.id, ...Object.fromEntries(entries) };
};

const knownColumn = (table: Table, field: string) => {
  if (field !== 'id' && !kindOf(table, field)) throw new HttpError(400, 'Unknown field');
  return columnOf(field);
};

// Every read starts from here, so none can leave the owner out.
const owned = ({ name, userId }: Scope): Sql => ({
  text: `from ${name} where user_id = ?`,
  params: [userId],
});

/** Filter values arrive as text, the way the app's dropdowns hold them. */
const withFilters = (scope: Scope, filters: unknown): Sql => {
  const sql = owned(scope);
  if (filters === undefined) return sql;
  if (!isObject(filters)) throw invalid('filters');
  for (const [field, value] of Object.entries(filters)) {
    if (typeof value !== 'string') throw invalid(field);
    const column = knownColumn(scope.table, field);
    const kind = kindOf(scope.table, field);
    sql.text += ` and ${column} = ?`;
    sql.params.push(
      kind === 'boolean' ? Number(value === 'true') : kind === 'integer' ? Number(value) : value,
    );
  }
  return sql;
};

const orderBy = (table: Table, order: unknown) => {
  if (!Array.isArray(order)) throw invalid('order');
  const terms = order.map(term => {
    if (!isObject(term) || typeof term.column !== 'string') throw invalid('order');
    return `${knownColumn(table, term.column)} ${term.descending === true ? 'desc' : 'asc'}`;
  });
  // `id` settles ties, so a step never repeats or drops a row.
  return [...terms, 'id asc'].join(', ');
};

const list = async (scope: Scope) => {
  const { text, params } = owned(scope);
  const { results } = await scope.db
    .prepare(`select * ${text} order by created_at, id`)
    .bind(...params)
    .all<Values>();
  return results.map(row => fromDb(scope.table, row));
};

const page = async (scope: Scope, query: Values) => {
  const { from, to, search = '' } = query;
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) throw invalid('from and to');
  const first = Number(from);
  const size = Number(to) - first + 1;
  if (first < 0 || size < 1) throw invalid('from and to');
  if (typeof search !== 'string') throw invalid('search');

  const { text, params } = withFilters(scope, query.filters);
  let matching = text;
  const words = searchWords(search);
  if (words.length > 0) {
    if (!scope.table.searched) throw new HttpError(400, 'These records cannot be searched');
    // `instr`, not `like`: D1 refuses a pattern above 50 bytes, about 16 Korean letters. The words
    // go in as one JSON value because a query takes at most 100 parameters.
    matching += ` and not exists (select 1 from json_each(?) where instr(search_text, value) = 0)`;
    params.push(JSON.stringify(words));
  }

  const [rows, count] = await scope.db.batch<Values>([
    scope.db
      .prepare(
        `select * ${matching} order by ${orderBy(scope.table, query.order)} limit ? offset ?`,
      )
      .bind(...params, size, first),
    scope.db.prepare(`select count(*) as total ${matching}`).bind(...params),
  ]);
  return {
    rows: rows!.results.map(row => fromDb(scope.table, row)),
    total: Number(count!.results[0]!.total),
  };
};

const count = async (scope: Scope, query: Values) => {
  const { text, params } = withFilters(scope, query.filters);
  const row = await scope.db
    .prepare(`select count(*) as total ${text}`)
    .bind(...params)
    .first<{ total: number }>();
  return { total: row?.total ?? 0 };
};

const where = async (scope: Scope, query: Values) => {
  const { field, values } = query;
  if (typeof field !== 'string') throw invalid('field');
  if (!Array.isArray(values) || values.some(value => typeof value !== 'string'))
    throw invalid('values');
  const { text, params } = owned(scope);
  const { results } = await scope.db
    .prepare(
      `select * ${text} and ${knownColumn(scope.table, field)} in (select value from json_each(?))`,
    )
    .bind(...params, JSON.stringify(values))
    .all<Values>();
  return results.map(row => fromDb(scope.table, row));
};

const findRow = async (scope: Scope, id: string) => {
  const { text, params } = owned(scope);
  const row = await scope.db
    .prepare(`select * ${text} and id = ?`)
    .bind(...params, id)
    .first<Values>();
  // Another account's record gets the same answer as one that never existed.
  if (!row) throw new HttpError(404, 'Record not found');
  return row;
};

/**
 * Keeps the fields the app may write. A screen saves back the record it read, so read-only fields
 * are passed over; a name the table does not have at all is a mistake and is refused.
 */
const writable = (table: Table, draft: Values) =>
  Object.fromEntries(
    Object.entries(draft).flatMap(([field, value]) => {
      if (Object.hasOwn(table.fields, field)) return [[columnOf(field), toDb(table, field, value)]];
      knownColumn(table, field);
      return [];
    }),
  );

const searchColumns = (table: Table) => (table.searched ?? []).map(columnOf);

/** The column a row is searched by, for the tables that have one. `row` is named by column. */
export const withSearchText = (table: Table, row: Values): Values =>
  table.searched
    ? { search_text: searchText(searchColumns(table).map(column => row[column])) }
    : {};

/** Turns a refused write into an answer. The database's own message names columns, so it stays here. */
export const writing = async <T>(write: () => Promise<T>) => {
  try {
    return await write();
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/UNIQUE constraint failed/.test(message))
      throw new HttpError(409, 'A record like this already exists');
    if (/constraint failed/.test(message))
      throw new HttpError(400, 'A value is missing or not allowed');
    throw error;
  }
};

const insert = async (scope: Scope, draft: Values) => {
  const now = new Date().toISOString();
  const values = writable(scope.table, draft);
  const row: Values = {
    ...values,
    ...withSearchText(scope.table, values),
    id: crypto.randomUUID(),
    user_id: scope.userId,
    created_at: now,
    updated_at: now,
  };
  const columns = Object.keys(row);
  const saved = await writing(() =>
    scope.db
      .prepare(
        `insert into ${scope.name} (${columns.join(', ')}) values (${columns.map(() => '?').join(', ')}) returning *`,
      )
      .bind(...Object.values(row))
      .first<Values>(),
  );
  return fromDb(scope.table, saved!);
};

/** Each failed try means another save got through, so running out takes a real pile-up. */
const MAX_TRIES = 5;

const update = async (scope: Scope, id: string, draft: Values) => {
  const values = writable(scope.table, draft);
  const searched = searchColumns(scope.table);

  for (let tries = 0; tries < MAX_TRIES; tries += 1) {
    const current = await findRow(scope, id);
    const row: Values = {
      ...values,
      ...withSearchText(scope.table, { ...current, ...values }),
      updated_at: new Date().toISOString(),
    };
    const assignments = Object.keys(row).map(column => `${column} = ?`);
    // The search text also covers columns this save does not touch. If one of them changed since
    // it was read, the text would describe the old value, so nothing is written and it is redone.
    const unchanged = searched.map(column => ` and ${column} is ?`);
    const saved = await writing(() =>
      scope.db
        .prepare(
          `update ${scope.name} set ${assignments.join(', ')} where user_id = ? and id = ?${unchanged.join('')} returning *`,
        )
        .bind(...Object.values(row), scope.userId, id, ...searched.map(column => current[column]))
        .first<Values>(),
    );
    if (saved) return fromDb(scope.table, saved);
  }
  throw new HttpError(409, 'This record is being changed elsewhere. Try again');
};

const remove = async (scope: Scope, id: string) => {
  // Deleting twice ends in the same place, so a record already gone is not an error.
  await scope.db
    .prepare(`delete from ${scope.name} where user_id = ? and id = ?`)
    .bind(scope.userId, id)
    .run();
  return { id };
};

/** Reads a request's body, which has to be a JSON object. */
export const readBody = async (request: Request): Promise<Values> => {
  const body: unknown = await request.json().catch(() => undefined);
  if (!isObject(body)) throw new HttpError(400, 'Expected a JSON object');
  return body;
};

const QUERIES: Readonly<Record<string, (scope: Scope, query: Values) => Promise<unknown>>> = {
  page,
  count,
  where,
};

/**
 * Serves `/api/records/{table}` and `/api/records/{table}/{id}` for one account. Queries too long
 * for an address are sent as `POST {table}/page`, `{table}/count` and `{table}/where`.
 * @param request the request
 * @param path path segments after `/api/records/`
 * @param db database
 * @param userId account from the session — never from the request
 * @returns the value to send as JSON
 * @throws HttpError for an unknown table, record, field or method, and for values not allowed
 */
export const handleRecords = async (
  request: Request,
  [name = '', target, ...rest]: readonly string[],
  db: D1Database,
  userId: string,
): Promise<unknown> => {
  if (!Object.hasOwn(TABLES, name) || rest.length > 0) throw new HttpError(404, 'Not found');
  const scope: Scope = { db, name, table: TABLES[name]!, userId };

  if (!target) {
    if (request.method === 'GET') return list(scope);
    if (request.method === 'POST') return insert(scope, await readBody(request));
  } else if (request.method === 'POST' && Object.hasOwn(QUERIES, target)) {
    return QUERIES[target]!(scope, await readBody(request));
  } else if (request.method === 'GET') {
    return fromDb(scope.table, await findRow(scope, target));
  } else if (request.method === 'PATCH') {
    return update(scope, target, await readBody(request));
  } else if (request.method === 'DELETE') {
    return remove(scope, target);
  }
  throw new HttpError(405, 'Method not allowed');
};
