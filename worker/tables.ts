type Kind = 'text' | 'integer' | 'boolean' | 'json';

export type Table = {
  /** Fields the app may write, named as in the app. */
  fields: Readonly<Record<string, Kind>>;
  /** Fields the app gets with every record but cannot write. */
  readOnly: Readonly<Record<string, Kind>>;
  /** Fields a search looks in. Absent when the table has no search. */
  searched?: readonly string[];
};

const STAMPS = { createdAt: 'text', updatedAt: 'text' } as const;

/**
 * Every table the app can reach, and every column in it. Table and column names cannot be bound
 * as SQL parameters, so a name from a request is used only after it is found here.
 */
export const TABLES: Readonly<Record<string, Table>> = {
  cameras: {
    fields: {
      name: 'text',
      displayName: 'text',
      kind: 'text',
      bodyType: 'text',
      mount: 'text',
      filmFormat: 'text',
      status: 'text',
      isFavorite: 'boolean',
      note: 'text',
    },
    readOnly: { ...STAMPS, listRank: 'integer' },
    searched: ['name', 'displayName', 'mount', 'note'],
  },
  lenses: {
    fields: {
      name: 'text',
      displayName: 'text',
      mount: 'text',
      status: 'text',
      isFavorite: 'boolean',
      note: 'text',
    },
    readOnly: { ...STAMPS, listRank: 'integer' },
    searched: ['name', 'displayName', 'mount', 'note'],
  },
  films: {
    fields: {
      name: 'text',
      format: 'text',
      iso: 'integer',
      kind: 'text',
      isFavorite: 'boolean',
      note: 'text',
    },
    readOnly: STAMPS,
    searched: ['name', 'iso', 'note'],
  },
  recipes: {
    fields: {
      name: 'text',
      system: 'text',
      baseSimulation: 'text',
      state: 'text',
      isFavorite: 'boolean',
      note: 'text',
    },
    readOnly: { ...STAMPS, listRank: 'integer', photoPaths: 'json' },
    searched: ['name', 'baseSimulation', 'note'],
  },
  recipe_versions: {
    fields: { recipeId: 'text', version: 'integer', settings: 'json', sourceUrl: 'text' },
    readOnly: STAMPS,
  },
  recipe_kits: {
    fields: { name: 'text', slots: 'json', note: 'text' },
    readOnly: STAMPS,
    searched: ['name', 'note'],
  },
};

/**
 * Names the column that holds a field.
 * @param field field name as in the app, e.g. `displayName`
 * @returns column name, e.g. `display_name`
 */
export const columnOf = (field: string) =>
  field.replace(/[A-Z]/g, char => `_${char.toLowerCase()}`);

/**
 * Finds what a field holds.
 * @param table table the field should belong to
 * @param field field name from a request
 * @returns the kind of value, or undefined when the table has no such field
 */
export const kindOf = (table: Table, field: string): Kind | undefined => {
  if (Object.hasOwn(table.fields, field)) return table.fields[field];
  return Object.hasOwn(table.readOnly, field) ? table.readOnly[field] : undefined;
};
