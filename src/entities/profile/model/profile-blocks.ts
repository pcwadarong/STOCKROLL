/** Size of a line of the user's own words on the page. */
export type ProfileLineSize = 's' | 'm' | 'l';

/** What a recipe on the page shows: its photo alone, or its photo with its settings. */
export type RecipeShow = 'photo' | 'settings';

/**
 * One piece of the profile page, top to bottom. A recipe block brings in one of the user's
 * recipes; a text block is a line the user writes, set wherever it sits.
 */
export type ProfileBlock =
  | { kind: 'recipe'; id: string; show: RecipeShow }
  | { kind: 'text'; id: string; text: string; size: ProfileLineSize };

/** Longest line a text block keeps. */
export const TEXT_BLOCK_LIMIT = 120;

export const PROFILE_LINE_SIZES = [
  { value: 's', label: 'S' },
  { value: 'm', label: 'M' },
  { value: 'l', label: 'L' },
] as const satisfies readonly { value: ProfileLineSize; label: string }[];

export const RECIPE_SHOWS = [
  { value: 'photo', label: 'Photo' },
  { value: 'settings', label: 'With settings' },
] as const satisfies readonly { value: RecipeShow; label: string }[];

/** A recipe as far as the page layout needs to know it. */
type PageRecipe = { id: string; photoUrl?: string | undefined };

/**
 * What the page holds before the user sets it up: every recipe with a photo, photo only, in the
 * order the recipes come in. Taking out what is not wanted is easier than adding one by one.
 * @param recipes the user's recipes
 * @returns a block for each recipe with a photo
 */
export const defaultBlocks = (recipes: readonly PageRecipe[]): ProfileBlock[] =>
  recipes
    .filter(recipe => recipe.photoUrl)
    .map(recipe => ({ kind: 'recipe', id: recipe.id, show: 'photo' }));

/**
 * A part of the page as it is drawn. Photo-only recipes next to each other run together as one
 * wall; a text block or a recipe with its settings breaks the run.
 */
export type PageSection<T extends PageRecipe> =
  | { kind: 'photos'; recipes: T[] }
  | { kind: 'settings'; recipe: T }
  | { kind: 'text'; block: Extract<ProfileBlock, { kind: 'text' }> };

/**
 * Turns the blocks into what the page draws. A recipe that no longer exists is skipped, as is a
 * photo-only recipe whose photo was removed, and a text block left empty.
 * @param blocks the page's blocks in order
 * @param recipes the user's recipes
 * @returns the sections from top to bottom
 */
export const pageSections = <T extends PageRecipe>(
  blocks: readonly ProfileBlock[],
  recipes: readonly T[],
): PageSection<T>[] => {
  const byId = new Map(recipes.map(recipe => [recipe.id, recipe]));
  const sections: PageSection<T>[] = [];
  blocks.forEach(block => {
    if (block.kind === 'text') {
      if (block.text.trim()) sections.push({ kind: 'text', block });
      return;
    }
    const recipe = byId.get(block.id);
    if (!recipe) return;
    if (block.show === 'settings') {
      sections.push({ kind: 'settings', recipe });
      return;
    }
    if (!recipe.photoUrl) return;
    const last = sections.at(-1);
    if (last?.kind === 'photos') last.recipes.push(recipe);
    else sections.push({ kind: 'photos', recipes: [recipe] });
  });
  return sections;
};

/**
 * Recipes the page can still bring in: those without a block yet, in their own order.
 * @param blocks the page's blocks
 * @param recipes the user's recipes
 * @returns the recipes not on the page
 */
export const recipesToImport = <T extends PageRecipe>(
  blocks: readonly ProfileBlock[],
  recipes: readonly T[],
) => {
  const placed = new Set(blocks.filter(block => block.kind === 'recipe').map(block => block.id));
  return recipes.filter(recipe => !placed.has(recipe.id));
};

/**
 * Recipes that show on the page, in page order. The recipe menu lists these.
 * @param blocks the page's blocks
 * @param recipes the user's recipes
 * @returns the recipes on the page, once each
 */
export const recipesOnPage = <T extends PageRecipe>(
  blocks: readonly ProfileBlock[],
  recipes: readonly T[],
) => {
  const byId = new Map(recipes.map(recipe => [recipe.id, recipe]));
  return blocks.flatMap(block => {
    const recipe = block.kind === 'recipe' ? byId.get(block.id) : undefined;
    // A photo-only recipe whose photo is gone shows nothing, so there is nowhere to take the reader.
    const shown =
      recipe && ((block.kind === 'recipe' && block.show === 'settings') || recipe.photoUrl);
    return shown ? [recipe] : [];
  });
};
