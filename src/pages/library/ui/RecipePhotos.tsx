import IconXmarkLine from '@karrotmarket/react-monochrome-icon/IconXmarkLine';
import { Icon, VisuallyHidden } from '@seed-design/react';
import { useEffect, useRef, useState } from 'react';

import {
  moveRecipePhotos,
  type Recipe,
  RECIPE_PHOTO_LIMIT,
  recipePhotoUrl,
  removeRecipePhoto,
  uploadRecipePhoto,
} from '@/entities/recipe';
import { ApiError } from '@/shared/api/client';
import { Button } from '@/shared/ui/Button';
import { dragToReorder } from '@/shared/ui/drag-reorder';
import { ErrorText } from '@/shared/ui/ErrorText';
import * as reorder from '@/shared/ui/reorder.css';

import * as css from './LibraryPage.css';

type RecipePhotosProps = {
  recipe: Recipe;
  /** Called after photos were added, moved or removed, so the recipe is read again. */
  onChanged: () => Promise<unknown>;
};

const moveTo = <T,>(list: readonly T[], from: number, to: number) => {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
};

/**
 * A recipe's example photos: the cover large, then every photo in a row of its own to put in
 * order or remove, and a button to add more up to `RECIPE_PHOTO_LIMIT`. The first is the cover.
 * Renders no container of its own, so it sits at the top of the recipe's sheet.
 * This is the only place in the app where an image is uploaded, and only on this explicit action.
 * @param props the recipe and a callback to refresh it after a change
 */
export const RecipePhotos = ({ recipe, onChanged }: RecipePhotosProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  // The address that did not load. Each photo has its own, so another is tried afresh.
  const [failedUrl, setFailedUrl] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // The order shown while a move is on its way to the server.
  const [moving, setMoving] = useState<readonly string[]>();
  // The row whose handle takes focus after a keyboard move or a removal, and what to tell a
  // screen reader about it.
  const [moved, setMoved] = useState<{ path: string; message: string }>();
  // Moves are sent one after another, so the last one pressed is the order that stays.
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(0);

  const paths = moving ?? recipe.photoPaths ?? [];
  const room = RECIPE_PHOTO_LIMIT - paths.length;
  const cover = recipePhotoUrl(paths[0]);

  // A moved row is put back as another node and a removed one is gone, so focus would drop to
  // the page. A lone photo has no handle; its remove button takes focus instead.
  useEffect(() => {
    if (moved) document.querySelector<HTMLElement>(`[data-photo="${moved.path}"] button`)?.focus();
  }, [moved]);

  /** Runs a change and reads the recipe again, whether it worked or not. */
  const run = async (action: () => Promise<unknown>, failure: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    let done = true;
    try {
      await action();
    } catch (cause) {
      // A full recipe, or one changed in another tab: the server says which.
      setError(cause instanceof ApiError && cause.status === 409 ? cause.message : failure);
      done = false;
    }
    await onChanged().catch(() => {});
    setBusy(false);
    return done;
  };

  const move = (from: number, to: number) => {
    const next = moveTo(paths, from, to);
    const turn = (latest.current += 1);
    setMoving(next);
    setError('');
    sending.current = sending.current
      .then(() => moveRecipePhotos(recipe.id, next))
      .then(onChanged)
      .catch(() => {
        // A later move sends the whole order again, so only the last one's outcome is news.
        if (turn === latest.current)
          setError('Could not move the photo. Reload to see the order that was saved.');
        return onChanged().catch(() => {});
      })
      .finally(() => {
        if (turn === latest.current) setMoving(undefined);
      });
  };

  const add = async (files: File[]) => {
    const taken = files.slice(0, room);
    const done = await run(async () => {
      // One at a time: the server puts each at the end, so they keep the order they were picked in.
      for (const file of taken) await uploadRecipePhoto(recipe.id, file);
    }, 'Could not upload a photo. Try again, or try a different image.');
    if (done && files.length > taken.length)
      setNotice(
        `A recipe holds up to ${RECIPE_PHOTO_LIMIT} photos. Added the first ${taken.length}.`,
      );
  };

  // Focus goes to the photo that takes its place, or the one above when it was the last.
  const remove = async (path: string, at: number) => {
    const next = paths[at + 1] ?? paths[at - 1];
    const done = await run(() => removeRecipePhoto(path), 'Could not remove the photo. Try again.');
    if (done && next) setMoved({ path: next, message: `Photo ${at + 1} removed` });
  };

  return (
    <>
      {cover && cover !== failedUrl && (
        <img
          className={css.photo}
          src={cover}
          alt={`Example shot with ${recipe.name}`}
          onError={() => setFailedUrl(cover)}
        />
      )}
      {cover && cover === failedUrl && (
        <p className={css.note} role="status">
          The photo could not be shown. Reload to try again.
        </p>
      )}

      {paths.length > 0 && (
        <>
          <p id="recipe-photo-move-hint" hidden>
            Drag to move, or use the up and down arrow keys. The first photo is the cover.
          </p>
          <VisuallyHidden aria-live="polite">{moved?.message}</VisuallyHidden>
          <ol className={css.photoList} aria-label="Example photos">
            {paths.map((path, at) => (
              <li key={path} className={css.photoRow} data-photo={path}>
                {paths.length > 1 && (
                  <button
                    type="button"
                    className={reorder.grip}
                    data-grip={path}
                    aria-label={`Move photo ${at + 1}`}
                    aria-describedby="recipe-photo-move-hint"
                    disabled={busy}
                    onPointerDown={event => dragToReorder(move)(event)}
                    onKeyDown={event => {
                      const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
                      const to = at + step;
                      if (!step || to < 0 || to >= paths.length) return;
                      event.preventDefault();
                      move(at, to);
                      setMoved({
                        path,
                        message: `${to + 1} of ${paths.length}${to === 0 ? ', the cover' : ''}`,
                      });
                    }}
                  >
                    ⠿
                  </button>
                )}
                <img className={css.photoThumb} src={recipePhotoUrl(path)} alt="" loading="lazy" />
                <span className={css.photoLabel}>{at === 0 ? 'Cover' : `Photo ${at + 1}`}</span>
                <button
                  type="button"
                  className={css.photoRemove}
                  aria-label={`Remove photo ${at + 1}`}
                  disabled={busy || moving !== undefined}
                  onClick={() => void remove(path, at)}
                >
                  <Icon svg={<IconXmarkLine />} />
                </button>
              </li>
            ))}
          </ol>
        </>
      )}

      {error && <ErrorText>{error}</ErrorText>}
      {notice && (
        <p className={css.note} role="status">
          {notice}
        </p>
      )}

      <input
        ref={inputRef}
        className={css.hiddenInput}
        type="file"
        accept="image/*"
        multiple
        tabIndex={-1}
        onChange={event => {
          const files = [...(event.target.files ?? [])];
          event.target.value = '';
          if (files.length > 0) void add(files);
        }}
      />
      <div className={css.toolbar}>
        {room > 0 && (
          <Button variant="plain" loading={busy} onClick={() => inputRef.current?.click()}>
            {paths.length > 0 ? 'Add photos' : 'Add example photos'}
          </Button>
        )}
        {/* Said where the choice is made: before a first photo is picked, and when it is full. */}
        <span className={css.note}>
          {paths.length === 0
            ? `Up to ${RECIPE_PHOTO_LIMIT}. Shrunk and stripped of location data before upload. Only you can see them.`
            : room <= 0
              ? // A failed removal can put a photo back past the limit; it still counts as full.
                `${paths.length} of ${RECIPE_PHOTO_LIMIT}. Remove one to add another.`
              : `${paths.length} of ${RECIPE_PHOTO_LIMIT}`}
        </span>
      </div>
    </>
  );
};
