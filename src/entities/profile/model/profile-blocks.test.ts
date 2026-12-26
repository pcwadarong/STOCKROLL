import { describe, expect, it } from 'vitest';

import {
  defaultBlocks,
  pageSections,
  type ProfileBlock,
  recipesOnPage,
  recipesToImport,
} from './profile-blocks';

const recipes = [
  { id: 'a', photoUrl: '/a' },
  { id: 'b', photoUrl: '/b' },
  { id: 'c', photoUrl: undefined },
  { id: 'd', photoUrl: '/d' },
];
const photo = (id: string): ProfileBlock => ({ kind: 'recipe', id, show: 'photo' });
const settings = (id: string): ProfileBlock => ({ kind: 'recipe', id, show: 'settings' });
const text = (id: string, words = 'Hello'): ProfileBlock => ({
  kind: 'text',
  id,
  text: words,
  size: 'm',
});
const shape = (blocks: ProfileBlock[]) =>
  pageSections(blocks, recipes).map(section =>
    section.kind === 'photos'
      ? section.recipes.map(recipe => recipe.id).join('')
      : section.kind === 'settings'
        ? `settings:${section.recipe.id}`
        : `text:${section.block.id}`,
  );

describe('defaultBlocks', () => {
  it('when the page is not set up yet, it must hold every recipe with a photo, photo only', () => {
    expect(defaultBlocks(recipes)).toEqual([photo('a'), photo('b'), photo('d')]);
  });
});

describe('pageSections', () => {
  it('when photo-only recipes sit next to each other, it must run them as one wall', () => {
    expect(shape([photo('a'), photo('b'), photo('d')])).toEqual(['abd']);
  });

  it('when a text block sits between photos, it must part the wall where it sits', () => {
    expect(shape([photo('a'), text('t'), photo('b'), photo('d')])).toEqual(['a', 'text:t', 'bd']);
  });

  it('when a recipe shows its settings, it must stand on its own between the walls', () => {
    expect(shape([photo('a'), settings('b'), photo('d')])).toEqual(['a', 'settings:b', 'd']);
  });

  it('when a recipe has no photo, it must still show its settings but drop a photo-only block', () => {
    expect(shape([photo('c'), settings('c')])).toEqual(['settings:c']);
  });

  it('when a recipe is gone or a text block is empty, it must skip them', () => {
    expect(shape([photo('x'), text('t', '  '), photo('a')])).toEqual(['a']);
  });
});

describe('recipesToImport', () => {
  it('when some recipes are on the page, it must offer only the others, in their order', () => {
    const left = recipesToImport([photo('b'), text('t'), settings('c')], recipes);
    expect(left.map(recipe => recipe.id)).toEqual(['a', 'd']);
  });
});

describe('recipesOnPage', () => {
  it('when listing the menu, it must follow the page order and skip what shows nothing', () => {
    const on = recipesOnPage(
      [photo('d'), text('t'), photo('c'), settings('c'), photo('x')],
      recipes,
    );
    expect(on.map(recipe => recipe.id)).toEqual(['d', 'c']);
  });
});
