import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cameraCollection, filmCollection } from '@/entities/gear';
import { recipeCollection, recipeVersionCollection, stripCollection } from '@/entities/recipe';

import { TABLES } from '../../../worker/tables';

import {
  countGuestRecords,
  discardGuestRecords,
  dropGuestRecords,
  guestTables,
  readGuestRecords,
} from './guest-store';

const camera = (name: string, values = {}) => ({ name, kind: 'digital', ...values }) as never;
const recipe = (name: string) => ({ name, system: 'fujifilm', state: 'active' }) as never;
const version = (recipeId: string, number: number) => ({
  recipeId,
  version: number,
  settings: { grain: 'Weak' },
  sourceUrl: null,
});

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  });
  // Nobody is signed in.
  vi.stubGlobal('fetch', async () => Response.json(null));
});

describe('records without an account', () => {
  it('when the server has a table or a field, this browser must know it too', () => {
    const here = [...guestTables].map(([name, { defaults }]) => [name, Object.keys(defaults)]);
    const there = Object.entries(TABLES).map(([name, { fields }]) => [name, Object.keys(fields)]);
    expect(Object.fromEntries(here)).toEqual(Object.fromEntries(there));
    for (const [name, { searched }] of guestTables)
      expect(searched).toEqual(TABLES[name]!.searched);
  });

  it('when a record is saved, it must be read back with the values the database would fill in', async () => {
    const saved = await cameraCollection.save(camera('X-T50'));
    expect(saved).toMatchObject({ status: 'active', isFavorite: false, mount: null });
    expect(await cameraCollection.get(saved.id)).toEqual(saved);

    const changed = await cameraCollection.save({ ...saved, note: 'Main' });
    expect(await cameraCollection.list()).toEqual([changed]);
    expect(changed).toMatchObject({ id: saved.id, note: 'Main' });
  });

  it('when a record no longer exists, changing it must fail rather than bring it back', async () => {
    const saved = await cameraCollection.save(camera('X-T50'));
    await cameraCollection.remove(saved.id);
    await expect(cameraCollection.save(saved)).rejects.toThrow('not found');
  });

  it('when a list is ordered, filtered, searched and cut, it must match the server', async () => {
    for (const [name, values] of [
      ['Sold', { kind: 'film', status: 'sold' }],
      ['In use', {}],
      ['Broken', { kind: 'film', status: 'repair' }],
      ['X-T50', { isFavorite: true, note: '여행용' }],
    ] as const)
      await cameraCollection.save(camera(name, values));
    const order = [
      { column: 'listRank' },
      { column: 'isFavorite', descending: true },
      { column: 'createdAt' },
    ];
    const names = async (query: object) => {
      const { rows, total } = await cameraCollection.page({ order, from: 0, to: 9, ...query });
      return [rows.map(row => row.name).join(', '), total];
    };

    expect(await names({})).toEqual(['X-T50, In use, Broken, Sold', 4]);
    expect(await names({ from: 1, to: 2 })).toEqual(['In use, Broken', 4]);
    expect(await names({ filters: { isFavorite: 'true' } })).toEqual(['X-T50', 1]);
    expect(await names({ search: 'ＸＴ５０ 여행' })).toEqual(['X-T50', 1]);
    expect(await names({ search: 'xt50 missing' })).toEqual(['', 0]);
    expect(await cameraCollection.count({ kind: 'film' })).toBe(2);
  });

  it('when the server would refuse a value, this browser must refuse it too', async () => {
    const film = { name: 'Gold', format: '135', kind: 'color_negative' };
    for (const iso of [0, -5, 12.5])
      await expect(filmCollection.save({ ...film, iso } as never)).rejects.toThrow('not allowed');
    const { id } = await recipeCollection.save(recipe('Reala'));
    await recipeVersionCollection.save(version(id, 1));
    await expect(recipeVersionCollection.save(version(id, 1))).rejects.toThrow('not allowed');
  });

  it('when a recipe is deleted, its versions must go and other records must stay', async () => {
    const gone = await recipeCollection.save(recipe('Gone'));
    const kept = await recipeCollection.save(recipe('Kept'));
    await recipeVersionCollection.save(version(gone.id, 1));
    await recipeVersionCollection.save(version(kept.id, 1));
    await stripCollection.save({ name: 'Trip', slots: { C1: kept.id }, note: null });
    expect(countGuestRecords()).toBe(3);

    await recipeCollection.remove(gone.id);
    expect((await recipeVersionCollection.list()).map(row => row.recipeId)).toEqual([kept.id]);
    expect(await stripCollection.count()).toBe(1);
  });

  it('when a record changed after it was sent, the change must stay in this browser', async () => {
    const edited = await cameraCollection.save(camera('Edited'));
    await cameraCollection.save(camera('Untouched'));
    const sent = readGuestRecords();
    const change = await cameraCollection.save({ ...edited, note: 'From another tab' });
    const added = await cameraCollection.save(camera('Added'));

    dropGuestRecords(sent);
    expect(await cameraCollection.list()).toEqual([change, added]);
  });

  it('when records are discarded, one added after they were counted must stay', async () => {
    await cameraCollection.save(camera('Counted'));
    const shown = readGuestRecords();
    const added = await cameraCollection.save(camera('Added'));
    expect(countGuestRecords(shown)).toBe(1);

    expect(discardGuestRecords(shown)).toBe(1);
    expect(await cameraCollection.list()).toEqual([added]);
  });

  it('when a recipe changed after it was counted, discarding must keep it with every version', async () => {
    const renamed = await recipeCollection.save(recipe('Reala'));
    const extended = await recipeCollection.save(recipe('Velvia'));
    const untouched = await recipeCollection.save(recipe('Astia'));
    for (const { id } of [renamed, extended, untouched])
      await recipeVersionCollection.save(version(id, 1));
    const shown = readGuestRecords();
    await recipeCollection.save({ ...renamed, name: 'Reala Ace' });
    await recipeVersionCollection.save(version(extended.id, 2));

    expect(discardGuestRecords(shown)).toBe(1);
    expect((await recipeCollection.list()).map(row => row.name)).toEqual(['Reala Ace', 'Velvia']);
    const versions = await recipeVersionCollection.list();
    expect(versions.filter(row => row.recipeId === renamed.id)).toHaveLength(1);
    expect(versions.filter(row => row.recipeId === extended.id)).toHaveLength(2);
    expect(versions).toHaveLength(3);
  });

  it('when a version stays in this browser, its recipe must stay with it', async () => {
    const { id } = await recipeCollection.save(recipe('Reala'));
    await recipeCollection.save(recipe('Moved'));
    const first = await recipeVersionCollection.save(version(id, 1));
    const sent = readGuestRecords();
    await recipeVersionCollection.save({ ...first, settings: { grain: 'Strong' } });

    dropGuestRecords(sent);
    expect((await recipeCollection.list()).map(row => row.name)).toEqual(['Reala']);
  });

  it('when a recipe is no longer here, a version of it must be refused', async () => {
    const { id } = await recipeCollection.save(recipe('Reala'));
    dropGuestRecords(readGuestRecords());
    await expect(recipeVersionCollection.save(version(id, 2))).rejects.toThrow('not found');
    expect(readGuestRecords()).toEqual({});
  });

  it('when what is stored cannot be read, it must count as no records', () => {
    for (const broken of ['{', 'null', '[1]', '{"cameras":5}']) {
      localStorage.setItem('stockroll:guest-records', broken);
      expect(readGuestRecords().cameras).toBeUndefined();
    }
  });
});
