import { useMemo } from 'react';

import { inProfileOrder } from '@/entities/profile';
import {
  latestVersion,
  recipeCollection,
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
  photoUrl: string | undefined;
  /** Settings of the newest version. */
  settings: RecipeSettings;
  /** The same settings written out, one line each. */
  lines: RecipeLine[];
};

/**
 * Loads the user's recipes for the profile, in the order the user set.
 * @param order recipe ids in the user's order
 * @returns every recipe in display order and whether the lists have loaded
 */
export const useProfileRecipes = (order: readonly string[]) => {
  const recipes = useCollection(recipeCollection);
  const versions = useCollection(recipeVersionCollection);

  const items = useMemo(
    () =>
      inProfileOrder(
        recipes.items.map((recipe): ProfileRecipe => {
          const system = systemOf(recipe);
          const settings = latestVersion(versions.items, recipe.id)?.settings ?? {};
          return {
            id: recipe.id,
            name: recipe.name,
            system,
            look: recipe.baseSimulation || SYSTEMS[system].label,
            photoUrl: recipePhotoUrl(recipe.photoPath),
            settings,
            lines: recipeLines(system, settings),
          };
        }),
        order,
      ),
    [recipes.items, versions.items, order],
  );

  return {
    recipes: items,
    ready: recipes.status === 'ready' && versions.status === 'ready',
    failed: recipes.status === 'error' || versions.status === 'error',
  };
};
