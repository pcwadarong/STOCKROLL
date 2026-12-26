import { useMemo } from 'react';

import {
  latestVersion,
  recipeCollection,
  recipeCoverUrl,
  type RecipeLine,
  recipeLines,
  recipePhotoUrl,
  type RecipeSettings,
  type RecipeSystem,
  recipeVersionCollection,
  systemOf,
  SYSTEMS,
} from '@/entities/recipe';
import { useCollection } from '@/shared/lib/use-collection';

/** A recipe as the profile shows it. */
export type ProfileRecipe = {
  id: string;
  name: string;
  system: RecipeSystem;
  /** The look it is built on, or the camera system when it has none. */
  look: string;
  /** Address of the cover, the first example photo. */
  photoUrl: string | undefined;
  /** Addresses of every example photo, cover first. */
  photoUrls: string[];
  /** Settings of the newest version. */
  settings: RecipeSettings;
  /** The same settings written out, one line each. */
  lines: RecipeLine[];
};

/**
 * Loads the user's recipes for the profile, in the order the recipe list keeps them.
 * @returns every recipe and whether the lists have loaded
 */
export const useProfileRecipes = () => {
  const recipes = useCollection(recipeCollection);
  const versions = useCollection(recipeVersionCollection);

  const items = useMemo(
    () =>
      recipes.items.map((recipe): ProfileRecipe => {
        const system = systemOf(recipe);
        const settings = latestVersion(versions.items, recipe.id)?.settings ?? {};
        return {
          id: recipe.id,
          name: recipe.name,
          system,
          look: recipe.baseSimulation || SYSTEMS[system].label,
          photoUrl: recipeCoverUrl(recipe),
          photoUrls: (recipe.photoPaths ?? []).flatMap(path => recipePhotoUrl(path) ?? []),
          settings,
          lines: recipeLines(system, settings),
        };
      }),
    [recipes.items, versions.items],
  );

  return {
    recipes: items,
    ready: recipes.status === 'ready' && versions.status === 'ready',
    failed: recipes.status === 'error' || versions.status === 'error',
  };
};
