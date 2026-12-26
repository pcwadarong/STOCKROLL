import IconXmarkLine from '@karrotmarket/react-monochrome-icon/IconXmarkLine';
import { Icon, VisuallyHidden } from '@seed-design/react';
import { useEffect, useState } from 'react';

import {
  cleanInstagram,
  defaultBlocks,
  moveToIndex,
  PROFILE_ACCENT_SWATCHES,
  PROFILE_BACKGROUND_SWATCHES,
  PROFILE_LIMITS,
  PROFILE_LINE_SIZES,
  PROFILE_MENUS,
  PROFILE_OPENINGS,
  PROFILE_PHOTO_LAYOUTS,
  PROFILE_SPACINGS,
  PROFILE_TYPES,
  type ProfileBlock,
  profileColors,
  type ProfileStyle,
  recipesOnPage,
  recipesToImport,
  TEXT_BLOCK_LIMIT,
} from '@/entities/profile';
import { RecordsGate, type SessionState, useSession } from '@/features/auth';
import { Button } from '@/shared/ui/Button';
import { Control, SwatchRow } from '@/shared/ui/Control';
import { controls } from '@/shared/ui/Control.css';
import { dragToReorder } from '@/shared/ui/drag-reorder';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Segments } from '@/shared/ui/Options';
import * as reorder from '@/shared/ui/reorder.css';
import { useFoldedStage } from '@/shared/ui/use-folded-stage';
import * as bench from '@/shared/ui/workbench.css';
import { AppBar } from '@/widgets/app-bar';
import { Checkbox } from 'seed-design/ui/checkbox';
import { TextField, TextFieldInput } from 'seed-design/ui/text-field';

import { type ProfileRecipe, useProfileRecipes } from '../model/use-profile-recipes';
import { NAME_PLACEHOLDER, useProfileStyle } from '../model/use-profile-style';

import { ProfileView } from './ProfileView';

import * as css from './ProfileEditPage.css';

const PREVIEW_WIDTHS = [
  { value: 'phone', label: 'Phone' },
  { value: 'wide', label: 'Wide' },
] as const;

type TextKey = 'name' | 'intro';

const TEXT_FIELDS: readonly { key: TextKey; label: string; placeholder: string }[] = [
  { key: 'name', label: 'Name', placeholder: NAME_PLACEHOLDER },
  { key: 'intro', label: 'Intro', placeholder: 'A line about what you shoot' },
];

// Unique enough for a list one person edits by hand on one device.
const newTextId = () => `text-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

type Update = (patch: Partial<ProfileStyle>) => void;

/**
 * What to say when there are no photos to pick from. Photos need an account, so a guest would
 * otherwise be told to add one and find no way to.
 */
const NO_PHOTOS: Record<SessionState['status'], string> = {
  'signed-in': 'Add an example photo to a recipe on its page, and it shows up here.',
  'signed-out':
    'Photos are kept private, so they need an account. Sign in under Me, then add an example photo to a recipe.',
  unavailable: 'Photos need an account, and sign-in is not set up on this build.',
  unreachable: 'Could not connect, so photos cannot be shown. Check your connection.',
  loading: '',
};

const LookFields = ({
  style,
  update,
  covers,
  noPhotos,
}: {
  style: ProfileStyle;
  update: Update;
  covers: readonly ProfileRecipe[];
  noPhotos: string;
}) => {
  const { accentFallback } = profileColors(style);
  const cover = covers.find(recipe => recipe.id === style.cover) ?? covers[0];
  return (
    <fieldset className={bench.group}>
      <legend className={bench.legend}>Look</legend>
      <div className={controls}>
        <Control label="Page color">
          <SwatchRow
            label="Page color"
            value={style.background}
            fallback={style.background}
            swatches={PROFILE_BACKGROUND_SWATCHES}
            onChange={background => update({ background })}
          />
        </Control>
        <Control
          label="Accent"
          hint={
            accentFallback
              ? 'Too close to the page color to read, so the text color is used.'
              : undefined
          }
        >
          <SwatchRow
            label="Accent"
            value={style.accent}
            fallback={style.accent}
            swatches={PROFILE_ACCENT_SWATCHES}
            onChange={accent => update({ accent })}
          />
        </Control>
        <Control label="Name type">
          <Segments
            label="Name type"
            value={style.nameType}
            options={PROFILE_TYPES}
            onChange={nameType => update({ nameType })}
          />
        </Control>
        <Control
          label="Opens with"
          hint={
            style.opening === 'photo' && covers.length === 0 ? noPhotos || undefined : undefined
          }
        >
          <Segments
            label="What the page opens with"
            value={style.opening}
            options={PROFILE_OPENINGS}
            onChange={opening => update({ opening })}
          />
        </Control>
        {style.opening === 'photo' && covers.length > 0 && (
          <Control label="Opening photo">
            <ul className={css.covers}>
              {covers.map(recipe => (
                <li key={recipe.id}>
                  <button
                    type="button"
                    className={css.cover}
                    aria-label={recipe.name}
                    aria-pressed={recipe.id === cover?.id}
                    onClick={() => update({ cover: recipe.id })}
                  >
                    <img className={css.coverImage} src={recipe.photoUrl} alt="" loading="lazy" />
                  </button>
                </li>
              ))}
            </ul>
          </Control>
        )}
      </div>
    </fieldset>
  );
};

const WordFields = ({ style, update }: { style: ProfileStyle; update: Update }) => (
  <fieldset className={bench.group}>
    <legend className={bench.legend}>Words</legend>
    <div className={controls}>
      {TEXT_FIELDS.map(field => (
        <TextField
          key={field.key}
          size="medium"
          label={field.label}
          maxGraphemeCount={PROFILE_LIMITS[field.key]}
          value={style[field.key]}
          onValueChange={({ value }) => update({ [field.key]: value })}
        >
          <TextFieldInput inputMode="text" placeholder={field.placeholder} />
        </TextField>
      ))}
      <Control label="Text type" hint="For the text you add to the page.">
        <Segments
          label="Text type"
          value={style.lineType}
          options={PROFILE_TYPES}
          onChange={lineType => update({ lineType })}
        />
      </Control>
      <TextField
        size="medium"
        label="Instagram"
        value={style.instagram}
        onValueChange={({ value }) => update({ instagram: cleanInstagram(value) })}
      >
        <TextFieldInput inputMode="text" placeholder="username" autoCapitalize="none" />
      </TextField>
    </div>
  </fieldset>
);

const LayoutFields = ({ style, update }: { style: ProfileStyle; update: Update }) => (
  <fieldset className={bench.group}>
    <legend className={bench.legend}>Layout</legend>
    <div className={controls}>
      <Control
        label="Spacing"
        hint={style.spacing === 'tight' ? 'Photos without captions.' : undefined}
      >
        <Segments
          label="Spacing"
          value={style.spacing}
          options={PROFILE_SPACINGS}
          onChange={spacing => update({ spacing })}
        />
      </Control>
      <Control label="Recipe menu">
        <Segments
          label="Recipe menu"
          value={style.menu}
          options={PROFILE_MENUS}
          onChange={menu => update({ menu })}
        />
      </Control>
      <Control label="Photos" hint="Photos keep their shape. Each row fills the width.">
        <Segments
          label="Photo layout"
          value={style.photos}
          options={PROFILE_PHOTO_LAYOUTS}
          onChange={photos => update({ photos })}
        />
      </Control>
    </div>
  </fieldset>
);

const PageFields = ({
  blocks,
  setBlocks,
  recipes,
  noPhotos,
}: {
  blocks: readonly ProfileBlock[];
  setBlocks: (blocks: ProfileBlock[]) => void;
  recipes: readonly ProfileRecipe[];
  noPhotos: string;
}) => {
  const [importing, setImporting] = useState(false);
  const [added, setAdded] = useState<string>();
  // The row whose handle takes focus after a keyboard move or a removal, and what to tell a
  // screen reader about it.
  const [moved, setMoved] = useState<{ id: string; message: string }>();
  const byId = new Map(recipes.map(recipe => [recipe.id, recipe]));
  // A recipe deleted since it was put on the page has nothing to show; its block is left out.
  const listed = blocks.filter(block => block.kind === 'text' || byId.has(block.id));
  const left = recipesToImport(listed, recipes);
  const anyPhoto = recipes.some(recipe => recipe.photoUrl);

  // A new text block is empty, so the cursor goes straight to it.
  useEffect(() => {
    if (added)
      document.querySelector<HTMLInputElement>(`[data-text-block="${added}"] input`)?.focus();
  }, [added]);

  // A moved row is put back as another node and a removed one is gone, so focus would drop to
  // the page.
  useEffect(() => {
    if (moved) document.querySelector<HTMLElement>(`[data-grip="${moved.id}"]`)?.focus();
  }, [moved]);

  const move = (from: number, to: number) => setBlocks(moveToIndex(listed, from, to));
  const change = (id: string, patch: Partial<ProfileBlock>) =>
    setBlocks(
      listed.map(block => (block.id === id ? ({ ...block, ...patch } as ProfileBlock) : block)),
    );
  // Focus goes to the row that takes its place, or the one above when it was the last.
  const remove = (id: string, name: string) => {
    const at = listed.findIndex(block => block.id === id);
    const next = listed[at + 1] ?? listed[at - 1];
    setBlocks(listed.filter(block => block.id !== id));
    if (next) setMoved({ id: next.id, message: `${name} removed` });
  };
  const startDrag = dragToReorder(move);
  const grip = (id: string, name: string, index: number) => (
    <button
      type="button"
      className={reorder.grip}
      data-grip={id}
      aria-label={`Move ${name}`}
      aria-describedby="profile-move-hint"
      onPointerDown={startDrag}
      onKeyDown={event => {
        const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
        const to = index + step;
        if (!step || to < 0 || to >= listed.length) return;
        event.preventDefault();
        move(index, to);
        setMoved({ id, message: `${name}, ${to + 1} of ${listed.length}` });
      }}
    >
      ⠿
    </button>
  );
  const removeButton = (id: string, name: string) => (
    <button
      type="button"
      className={reorder.remove}
      aria-label={`Remove ${name} from the page`}
      onClick={() => remove(id, name)}
    >
      <Icon svg={<IconXmarkLine />} />
    </button>
  );
  const addText = () => {
    const id = newTextId();
    setBlocks([...listed, { kind: 'text', id, text: '', size: 'm' }]);
    setAdded(id);
  };

  return (
    <fieldset className={bench.group}>
      <legend className={bench.legend}>Page</legend>
      <p className={css.note}>
        Top to bottom, as the page reads. Settings stay hidden unless you tick Show settings.
      </p>
      {!anyPhoto && noPhotos && <p className={css.note}>{noPhotos}</p>}
      <p id="profile-move-hint" hidden>
        Drag to move, or use the up and down arrow keys.
      </p>
      <VisuallyHidden aria-live="polite">{moved?.message}</VisuallyHidden>
      {listed.length > 0 && (
        <ol className={css.recipes}>
          {listed.map((block, index) => {
            if (block.kind === 'text') {
              return (
                <li
                  key={block.id}
                  className={`${css.recipe} ${css.photoRow}`}
                  data-text-block={block.id}
                >
                  {grip(block.id, `the text ${block.text || 'block'}`, index)}
                  <span className={css.textMark} aria-hidden>
                    T
                  </span>
                  <span className={css.photoBody}>
                    <TextField
                      size="medium"
                      label="Text"
                      maxGraphemeCount={TEXT_BLOCK_LIMIT}
                      value={block.text}
                      onValueChange={({ value }) => change(block.id, { text: value })}
                    >
                      <TextFieldInput inputMode="text" placeholder="Words between the photos" />
                    </TextField>
                    <Segments
                      label="Text size"
                      value={block.size}
                      options={PROFILE_LINE_SIZES}
                      onChange={size => change(block.id, { size })}
                    />
                  </span>
                  {removeButton(block.id, `the text ${block.text || 'block'}`)}
                </li>
              );
            }
            const recipe = byId.get(block.id)!;
            const hidden = block.show === 'photo' && !recipe.photoUrl;
            const bare = block.show === 'settings' && recipe.lines.length === 0;
            return (
              <li key={block.id} className={`${css.recipe} ${css.photoRow}`}>
                {grip(block.id, recipe.name, index)}
                {recipe.photoUrl ? (
                  <img
                    className={hidden ? `${css.photoThumb} ${css.photoOff}` : css.photoThumb}
                    src={recipe.photoUrl}
                    alt=""
                    loading="lazy"
                  />
                ) : (
                  <span className={css.textMark} aria-hidden />
                )}
                <span className={css.photoBody}>
                  <span className={css.recipeName}>{recipe.name}</span>
                  <Checkbox
                    label="Show settings"
                    checked={block.show === 'settings'}
                    onCheckedChange={on => change(block.id, { show: on ? 'settings' : 'photo' })}
                    inputProps={{ 'aria-label': `Show settings of ${recipe.name}` }}
                  />
                  {hidden && (
                    <span className={css.note}>
                      No example photo yet. Show settings to put it on the page.
                    </span>
                  )}
                  {bare && <span className={css.note}>No settings saved yet.</span>}
                </span>
                {removeButton(block.id, recipe.name)}
              </li>
            );
          })}
        </ol>
      )}
      <div className={css.addBar}>
        <Button
          size="small"
          aria-expanded={importing}
          aria-controls="profile-import"
          onClick={() => setImporting(open => !open)}
        >
          Import recipe
        </Button>
        <Button size="small" onClick={addText}>
          Add text
        </Button>
      </div>
      {importing && (
        <div id="profile-import" className={css.importList}>
          {recipes.length === 0 ? (
            <p className={css.note}>Make a recipe first, then bring it in here.</p>
          ) : left.length === 0 ? (
            <p className={css.note}>Every recipe is on the page.</p>
          ) : (
            <ul className={css.recipes}>
              {left.map(recipe => (
                <li key={recipe.id} className={`${css.recipe} ${css.importRow}`}>
                  {recipe.photoUrl ? (
                    <img className={css.photoThumb} src={recipe.photoUrl} alt="" loading="lazy" />
                  ) : (
                    <span className={css.textMark} aria-hidden />
                  )}
                  <span className={css.recipeName}>{recipe.name}</span>
                  <Button
                    size="small"
                    aria-label={`Add ${recipe.name}`}
                    onClick={() =>
                      setBlocks([
                        ...listed,
                        {
                          kind: 'recipe',
                          id: recipe.id,
                          show: recipe.photoUrl ? 'photo' : 'settings',
                        },
                      ])
                    }
                  >
                    Add
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </fieldset>
  );
};

/**
 * Setting up the profile: the profile on the left as it will look, and on the right its look,
 * words, layout and the page's blocks top to bottom. Every change is kept as it is made, so
 * leaving the screen keeps it.
 */
export const ProfileEditPage = () => {
  const { style, update } = useProfileStyle();
  const { recipes, ready, failed } = useProfileRecipes();
  const folded = useFoldedStage();
  const noPhotos = NO_PHOTOS[useSession().state.status];
  const [width, setWidth] = useState<'phone' | 'wide'>('phone');
  // Until the user changes the page it holds every recipe with a photo; the first change keeps it.
  const blocks = style.blocks ?? defaultBlocks(recipes);
  // Photos of recipes on the page. A recipe taken off takes its photo with it.
  const covers = recipesOnPage(blocks, recipes).filter(recipe => recipe.photoUrl);

  return (
    <div className={bench.page}>
      <AppBar back="/profile" title="Edit profile" />
      <main className={bench.root}>
        <section
          aria-label="Preview"
          className={folded ? `${bench.stage} ${bench.stageFolded}` : bench.stage}
        >
          <div className={width === 'phone' ? `${css.screen} ${css.phone}` : css.screen}>
            {ready && (
              <ProfileView style={style} recipes={recipes} fallbackName={NAME_PLACEHOLDER} />
            )}
          </div>
          <Segments
            label="Preview width"
            value={width}
            options={PREVIEW_WIDTHS}
            onChange={setWidth}
          />
        </section>

        <aside className={bench.panel} aria-label="Profile settings">
          <h1 className={bench.legend}>Edit profile</h1>
          <RecordsGate what="recipes">
            {failed && (
              <EmptyState title="Could not load your recipes">
                Reload the page to try again.
              </EmptyState>
            )}
          </RecordsGate>
          <LookFields style={style} update={update} covers={covers} noPhotos={noPhotos} />
          <WordFields style={style} update={update} />
          <LayoutFields style={style} update={update} />
          {ready && (
            <PageFields
              blocks={blocks}
              setBlocks={next => update({ blocks: next })}
              recipes={recipes}
              noPhotos={noPhotos}
            />
          )}
          <div className={bench.actions}>
            <Button variant="primary" className={bench.action} to="/profile">
              Done
            </Button>
          </div>
        </aside>
      </main>
    </div>
  );
};
