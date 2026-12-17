import { ApiError, callApi } from './client';
import { createGuestCollection, type GuestRules } from './guest-store';
import { markSignedOut, readSession } from './session';

export type Row = { id: string };
export type Draft<T extends Row> = Omit<T, 'id'> & { id?: string };

/** One column a list is ordered by. Columns are named as in the app (camelCase). */
export type ListOrder = { column: string; descending?: boolean };

/** What a list screen asks for: which records, in what order, and which stretch of them. */
export type ListQuery = {
  /** Exact value per field, compared as text (a boolean is `'true'`). Unlisted fields are free. */
  filters?: Readonly<Record<string, string>>;
  /** What the user typed. Every word must be found in the record's text. */
  search?: string;
  order: readonly ListOrder[];
  /** First and last position to return, counted from 0, both included. */
  from: number;
  to: number;
};

export type Collection<T extends Row> = {
  /**
   * Lists every record, oldest first: the account's when signed in, this browser's otherwise. For
   * screens that need the whole set at once (matching gear to a photo, choosing recipes for a strip); a
   * list screen uses `page`.
   */
  list: () => Promise<T[]>;
  /**
   * Reads one stretch of a narrowed, ordered list, with the number of records that match in all.
   * A stretch that starts past the last match comes back empty, with the real total.
   */
  page: (query: ListQuery) => Promise<{ rows: T[]; total: number }>;
  /** Counts the records that hold the given values, without reading them. */
  count: (filters?: Readonly<Record<string, string>>) => Promise<number>;
  /** Reads one record, or null when it does not exist. */
  get: (id: string) => Promise<T | null>;
  /** Reads the records whose field holds one of the values, in no promised order. */
  where: (field: string, values: readonly string[]) => Promise<T[]>;
  /** Inserts the draft when it has no id, otherwise updates that record. */
  save: (draft: Draft<T>) => Promise<T>;
  /** Deletes one record for good, and whatever belongs to it. */
  remove: (id: string) => Promise<void>;
};

/** Tells whether there is an account to read from. Not knowing is an error, not an empty list. */
const isSignedIn = async () => {
  const { status } = await readSession();
  if (status === 'unreachable') throw new Error('The server could not be reached');
  return status === 'signed-in';
};

/**
 * Calls the server, noticing when the session has ended since it was read.
 * @param path path under `/api/`
 * @param init method and body, as for `callApi`
 * @returns the JSON answer
 */
export const callServer: typeof callApi = async (path, init) => {
  try {
    return await callApi(path, init);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) markSignedOut();
    throw error;
  }
};

/** The records of one table in the user's account. The server limits them to their owner. */
const createServerCollection = <T extends Row>(table: string): Collection<T> => {
  const base = `records/${table}`;
  const one = (id: string) => `${base}/${encodeURIComponent(id)}`;

  return {
    list: () => callServer<T[]>(base),

    page: query =>
      callServer<{ rows: T[]; total: number }>(`${base}/page`, { method: 'POST', body: query }),

    count: async filters => {
      const body = { filters };
      return (await callServer<{ total: number }>(`${base}/count`, { method: 'POST', body })).total;
    },

    get: async id => {
      try {
        return await callServer<T>(one(id));
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },

    where: (field, values) =>
      callServer<T[]>(`${base}/where`, { method: 'POST', body: { field, values } }),

    save: ({ id, ...values }) =>
      id
        ? callServer<T>(one(id), { method: 'PATCH', body: values })
        : callServer<T>(base, { method: 'POST', body: values }),

    remove: async id => {
      await callServer(one(id), { method: 'DELETE' });
    },
  };
};

/**
 * Creates a record store for one table. Signed in, records live in the account
 * (`worker/records.ts`). Without an account they live in this browser only, and move to the
 * account on sign-in (`move-guest-records.ts`).
 * @param table table name as the server knows it
 * @param rules what the database does for this table, for records kept in the browser
 * @returns read, save and remove operations
 */
export const createCollection = <T extends Row>(
  table: string,
  rules: GuestRules,
): Collection<T> => {
  const server = createServerCollection<T>(table);
  const guest = createGuestCollection<T>(table, rules);
  const current = async () => ((await isSignedIn()) ? server : guest);

  return {
    list: async () => (await current()).list(),
    page: async query => (await current()).page(query),
    count: async filters => (await current()).count(filters),
    get: async id => (await current()).get(id),
    where: async (field, values) =>
      values.length > 0 ? (await current()).where(field, values) : [],
    save: async draft => (await current()).save(draft),
    remove: async id => (await current()).remove(id),
  };
};
