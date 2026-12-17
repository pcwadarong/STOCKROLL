import { searchText, searchWords } from '../lib/fold-search';

import type { Collection, Draft, ListQuery, Row } from './collection';

type Stored = Row & Record<string, unknown>;
type Tables = Record<string, Stored[]>;

/**
 * What the database does for a table on the server and has to be done here for records kept in the
 * browser. A row the server would refuse must be refused here too: it would block the move to an
 * account later.
 */
export type GuestRules = {
  /** Every field the app writes, with the value it has when the draft leaves it out. */
  defaults: Readonly<Record<string, unknown>>;
  /** Field behind the `listRank` order, and its values from first to last. */
  rank?: { field: string; order: readonly string[] };
  /** Fields a search looks in. */
  searched?: readonly string[];
  /** Tells whether a row may be stored next to the table's other rows. */
  accepts?: (row: Record<string, unknown>, others: readonly Record<string, unknown>[]) => boolean;
  /** The record this one belongs to: deleted with it, and not counted on its own. */
  partOf?: { table: string; field: string };
};

const RECORDS_KEY = 'stockroll:guest-records';
const DECLINED_KEY = 'stockroll:guest-records-declined';

/** Rules by table name. Filled as collections are created. */
export const guestTables = new Map<string, GuestRules>();

const listeners = new Set<() => void>();
const announce = () => listeners.forEach(listener => listener());

/**
 * Reads every record kept in this browser.
 * @returns rows by table name; empty when there are none or storage cannot be read
 */
export const readGuestRecords = (): Tables => {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(RECORDS_KEY) ?? '{}');
    if (typeof stored !== 'object' || stored === null) return {};
    return Object.fromEntries(
      Object.entries(stored).filter((entry): entry is [string, Stored[]] =>
        Array.isArray(entry[1]),
      ),
    );
  } catch {
    return {};
  }
};

// All tables sit under one key, so a write that touches two of them happens whole or not at all.
const write = (tables: Tables) => {
  const left = Object.entries(tables).filter(([, rows]) => rows.length > 0);
  if (left.length === 0) localStorage.removeItem(RECORDS_KEY);
  else localStorage.setItem(RECORDS_KEY, JSON.stringify(Object.fromEntries(left)));
  announce();
};

/**
 * Counts the records kept in this browser the way the user would: a recipe is one record, however
 * many versions it has.
 * @param tables records read earlier; left out, what is kept right now
 * @returns the number of records
 */
export const countGuestRecords = (tables: Tables = readGuestRecords()) =>
  Object.entries(tables).reduce(
    (total, [table, rows]) => total + (guestTables.get(table)?.partOf ? 0 : rows.length),
    0,
  );

/**
 * Follows the records kept in this browser, changes made in other tabs included.
 * @param listener called after every change
 * @returns a function that stops following
 */
export const onGuestRecordsChange = (listener: () => void) => {
  const fromOtherTab = (event: StorageEvent) => {
    if (event.key === RECORDS_KEY || event.key === null) listener();
  };
  listeners.add(listener);
  window.addEventListener('storage', fromOtherTab);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', fromOtherTab);
  };
};

/**
 * Takes records out of this browser once they are safe on the server. What another tab added or
 * changed meanwhile is not on the server yet, so it stays, with the record it belongs to.
 * @param dropped the records as they were sent
 */
export const dropGuestRecords = (dropped: Tables) => {
  const current = readGuestRecords();
  const left = Object.fromEntries(
    Object.entries(current).map(([table, rows]) => {
      const gone = new Set(dropped[table]?.map(row => JSON.stringify(row)));
      return [table, rows.filter(row => !gone.has(JSON.stringify(row)))];
    }),
  );
  for (const [table, { partOf }] of guestTables) {
    if (!partOf || !left[table]?.length) continue;
    const needed = new Set(left[table].map(row => row[partOf.field]));
    left[partOf.table] = (current[partOf.table] ?? []).filter(
      row => needed.has(row.id) || left[partOf.table]?.includes(row),
    );
  }
  write(left);
};

/**
 * Deletes records the user chose not to keep. There is no other copy, so a record that another tab
 * changed or added to after the user was asked stays whole: a recipe with every version it has.
 * @param shown the records as they were when the user was asked
 * @returns how many were deleted, counted as `countGuestRecords` does
 */
export const discardGuestRecords = (shown: Tables) => {
  const current = readGuestRecords();
  const changed = (table: string) => {
    const before = new Set(shown[table]?.map(row => JSON.stringify(row)));
    return (current[table] ?? []).filter(row => !before.has(JSON.stringify(row)));
  };
  const discarded = { ...shown };
  for (const [table, { partOf }] of guestTables) {
    if (!partOf) continue;
    const stays = new Set<unknown>([
      ...changed(partOf.table).map(row => row.id),
      ...changed(table).map(row => row[partOf.field]),
    ]);
    discarded[table] = (shown[table] ?? []).filter(row => !stays.has(row[partOf.field]));
  }
  // Whatever still has a part left here keeps its own row too.
  dropGuestRecords(discarded);
  return countGuestRecords(current) - countGuestRecords();
};

/**
 * Tells whether the user already chose not to add these records to the account.
 * @returns true after a "no" that still stands
 */
export const isGuestMoveDeclined = () => {
  try {
    return localStorage.getItem(DECLINED_KEY) !== null;
  } catch {
    return false;
  }
};

/**
 * Remembers or forgets that the user does not want the records added to the account, so the
 * question does not return on every visit.
 * @param declined whether the answer was no
 */
export const setGuestMoveDeclined = (declined: boolean) => {
  try {
    if (declined) localStorage.setItem(DECLINED_KEY, '1');
    else localStorage.removeItem(DECLINED_KEY);
  } catch {
    // Only means being asked again.
  }
};

/** Orders values as SQLite does: empty first, then numbers, then text by character code. */
const compare = (a: unknown, b: unknown) => {
  const kind = (value: unknown) =>
    value === null || value === undefined ? 0 : typeof value === 'string' ? 2 : 1;
  if (kind(a) !== kind(b)) return kind(a) - kind(b);
  if (kind(a) === 0) return 0;
  if (typeof a === 'string') return a < String(b) ? -1 : a > String(b) ? 1 : 0;
  return Number(a) - Number(b);
};

/**
 * Creates the store for one table's records in this browser, for a visitor without an account. It
 * answers as the server does (`worker/records.ts`), so screens do not have to know which one they
 * are reading.
 * @param table table name as the server knows it
 * @param rules what the database would do for this table
 * @returns the same operations as a server collection
 */
export const createGuestCollection = <T extends Row>(
  table: string,
  rules: GuestRules,
): Collection<T> => {
  guestTables.set(table, rules);
  const rows = () => readGuestRecords()[table] ?? [];
  const answer = (found: readonly Stored[]) => found as unknown as T[];

  const narrowed = ({ filters = {}, search = '' }: Pick<ListQuery, 'filters' | 'search'>) => {
    const words = searchWords(search);
    return rows().filter(row => {
      const text = words.length > 0 && searchText((rules.searched ?? []).map(field => row[field]));
      return (
        Object.entries(filters).every(
          ([field, value]) => row[field] !== null && String(row[field]) === value,
        ) &&
        (text === false || words.every(word => text.includes(word)))
      );
    });
  };

  const valueOf = (row: Stored, column: string) =>
    column === 'listRank' && rules.rank
      ? rules.rank.order.indexOf(String(row[rules.rank.field]))
      : row[column];

  return {
    list: async () => answer(rows()),

    page: async ({ from, to, order, ...query }) => {
      const found = narrowed(query).sort((a, b) => {
        for (const { column, descending } of order) {
          const difference = compare(valueOf(a, column), valueOf(b, column));
          if (difference !== 0) return descending ? -difference : difference;
        }
        return compare(a.id, b.id);
      });
      return { rows: answer(found.slice(from, to + 1)), total: found.length };
    },

    count: async filters => narrowed({ filters }).length,

    get: async id => answer(rows().filter(row => row.id === id))[0] ?? null,

    where: async (field, values) =>
      answer(rows().filter(row => values.includes(String(row[field])))),

    save: async ({ id, ...draft }: Draft<T>) => {
      const tables = readGuestRecords();
      const all = tables[table] ?? [];
      const current = all.find(row => row.id === id);
      if (id && !current) throw new Error('Record not found');

      const now = new Date().toISOString();
      const saved: Stored = {
        ...rules.defaults,
        ...current,
        // As in JSON sent to the server, a field set to undefined is a field left out.
        ...Object.fromEntries(Object.entries(draft).filter(([, value]) => value !== undefined)),
        id: current?.id ?? crypto.randomUUID(),
        createdAt: current?.createdAt ?? now,
        updatedAt: now,
      };
      // Another tab may have moved the recipe to an account. A version left without it would be
      // refused by the server, and every later move from this browser with it.
      const { partOf } = rules;
      if (partOf && !tables[partOf.table]?.some(row => row.id === saved[partOf.field]))
        throw new Error('The record this belongs to was not found');
      const others = all.filter(row => row.id !== saved.id);
      if (rules.accepts && !rules.accepts(saved, others))
        throw new Error('A value is missing or not allowed');

      write({
        ...tables,
        [table]: current ? all.map(row => (row === current ? saved : row)) : [...all, saved],
      });
      // Read back, so the caller gets what a later read will give.
      return JSON.parse(JSON.stringify(saved)) as T;
    },

    remove: async id => {
      const left = Object.entries(readGuestRecords()).map(([name, kept]) => {
        const parent = guestTables.get(name)?.partOf;
        return [
          name,
          kept.filter(row =>
            name === table ? row.id !== id : parent?.table !== table || row[parent.field] !== id,
          ),
        ] as const;
      });
      write(Object.fromEntries(left));
    },
  };
};
