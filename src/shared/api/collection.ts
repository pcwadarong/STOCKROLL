import { ApiError, callApi } from './client';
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
   * Lists every record the signed-in user owns, oldest first. Empty when signed out. For screens
   * that need the whole set at once (matching gear to a photo, choosing recipes for a strip); a
   * list screen uses `page`.
   */
  list: () => Promise<T[]>;
  /**
   * Reads one stretch of a narrowed, ordered list, with the number of records that match in all.
   * Empty when signed out. A stretch that starts past the last match comes back empty, with the
   * real total.
   */
  page: (query: ListQuery) => Promise<{ rows: T[]; total: number }>;
  /** Counts the records that hold the given values, without reading them. 0 when signed out. */
  count: (filters?: Readonly<Record<string, string>>) => Promise<number>;
  /** Reads one record, or null when it does not exist (or the user is signed out). */
  get: (id: string) => Promise<T | null>;
  /** Reads the records whose field holds one of the values, in no promised order. */
  where: (field: string, values: readonly string[]) => Promise<T[]>;
  /** Inserts the draft when it has no id, otherwise updates that record. Requires sign-in. */
  save: (draft: Draft<T>) => Promise<T>;
  /** Deletes one record for good. Requires sign-in. */
  remove: (id: string) => Promise<void>;
};

/** Tells whether there is an account to read from. Not knowing is an error, not an empty list. */
const isSignedIn = async () => {
  const { status } = await readSession();
  if (status === 'unreachable') throw new Error('The server could not be reached');
  return status === 'signed-in';
};

/** Calls the server, noticing when the session has ended since it was read. */
const call: typeof callApi = async (path, init) => {
  try {
    return await callApi(path, init);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) markSignedOut();
    throw error;
  }
};

/**
 * Creates a record store for one table. The server limits records to their owner
 * (`worker/records.ts`). Records exist only for signed-in users: there is no device-local copy, so
 * a signed-out visitor sees an empty list and cannot save.
 * @param table table name as the server knows it
 * @returns read, save and remove operations
 */
export const createCollection = <T extends Row>(table: string): Collection<T> => {
  const base = `records/${table}`;
  const one = (id: string) => `${base}/${encodeURIComponent(id)}`;

  return {
    list: async () => ((await isSignedIn()) ? call<T[]>(base) : []),

    page: async query =>
      (await isSignedIn())
        ? call<{ rows: T[]; total: number }>(`${base}/page`, { method: 'POST', body: query })
        : { rows: [], total: 0 },

    count: async filters => {
      if (!(await isSignedIn())) return 0;
      const body = { filters };
      return (await call<{ total: number }>(`${base}/count`, { method: 'POST', body })).total;
    },

    get: async id => {
      if (!(await isSignedIn())) return null;
      try {
        return await call<T>(one(id));
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },

    where: async (field, values) =>
      values.length > 0 && (await isSignedIn())
        ? call<T[]>(`${base}/where`, { method: 'POST', body: { field, values } })
        : [],

    save: async ({ id, ...values }) => {
      if (!(await isSignedIn())) throw new Error('Sign in to save records');
      return id
        ? call<T>(one(id), { method: 'PATCH', body: values })
        : call<T>(base, { method: 'POST', body: values });
    },

    remove: async id => {
      if (!(await isSignedIn())) throw new Error('Sign in to delete records');
      await call(one(id), { method: 'DELETE' });
    },
  };
};
