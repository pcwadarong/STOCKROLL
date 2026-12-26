import { useState } from 'react';

import {
  cleanInstagram,
  inProfileOrder,
  moveInOrder,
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
  profileColors,
  type ProfileStyle,
  switchId,
} from '@/entities/profile';
import { RecordsGate, type SessionState, useSession } from '@/features/auth';
import { Button } from '@/shared/ui/Button';
import { Control, SwatchRow } from '@/shared/ui/Control';
import { controls } from '@/shared/ui/Control.css';
import { dragToReorder } from '@/shared/ui/drag-reorder';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Segments } from '@/shared/ui/Options';
import { useFoldedStage } from '@/shared/ui/use-folded-stage';
import * as bench from '@/shared/ui/workbench.css';
import { AppBar } from '@/widgets/app-bar';
import { TextField, TextFieldInput } from 'seed-design/ui/text-field';

import { type ProfileRecipe, useProfileRecipes } from '../model/use-profile-recipes';
import { NAME_PLACEHOLDER, useProfileStyle } from '../model/use-profile-style';

import { ProfileView } from './ProfileView';

import * as css from './ProfileEditPage.css';

const PREVIEW_WIDTHS = [
  { value: 'phone', label: 'Phone' },
  { value: 'wide', label: 'Wide' },
] as const;

type TextKey = 'name' | 'intro' | 'middle' | 'closing';

const TEXT_FIELDS: readonly { key: TextKey; label: string; placeholder: string }[] = [
  { key: 'name', label: 'Name', placeholder: NAME_PLACEHOLDER },
  { key: 'intro', label: 'Intro', placeholder: 'A line about what you shoot' },
  { key: 'middle', label: 'Middle line', placeholder: 'Set between the photos' },
  { key: 'closing', label: 'Closing line', placeholder: 'The last word on the page' },
];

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
      <Control label="Line type" hint="For the middle and closing lines.">
        <Segments
          label="Line type"
          value={style.lineType}
          options={PROFILE_TYPES}
          onChange={lineType => update({ lineType })}
        />
      </Control>
      <Control label="Line size">
        <Segments
          label="Line size"
          value={style.lineSize}
          options={PROFILE_LINE_SIZES}
          onChange={lineSize => update({ lineSize })}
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
    </div>
  </fieldset>
);

const PhotoFields = ({
  style,
  update,
  photos,
  noPhotos,
}: {
  style: ProfileStyle;
  update: Update;
  photos: readonly ProfileRecipe[];
  noPhotos: string;
}) => {
  const ordered = inProfileOrder(photos, style.photoOrder);
  const ids = ordered.map(recipe => recipe.id);
  const startDrag = dragToReorder((from, to) => update({ photoOrder: moveToIndex(ids, from, to) }));
  return (
    <fieldset className={bench.group}>
      <legend className={bench.legend}>Photos</legend>
      <div className={controls}>
        <Control label="Layout" hint="Panoramas run across the full width.">
          <Segments
            label="Photo layout"
            value={style.photos}
            options={PROFILE_PHOTO_LAYOUTS}
            onChange={layout => update({ photos: layout })}
          />
        </Control>
      </div>
      {ordered.length === 0 ? (
        noPhotos && <p className={css.note}>{noPhotos}</p>
      ) : (
        <ol className={css.recipes}>
          {ordered.map((recipe, index) => {
            const onWall = !style.hiddenPhotos.includes(recipe.id);
            return (
              <li key={recipe.id} className={`${css.recipe} ${css.photoRow}`}>
                <span className={css.grip} aria-hidden onPointerDown={startDrag}>
                  ⠿
                </span>
                <img
                  className={onWall ? css.photoThumb : `${css.photoThumb} ${css.photoOff}`}
                  src={recipe.photoUrl}
                  alt=""
                  loading="lazy"
                />
                <span className={css.photoBody}>
                  <span className={css.recipeName}>{recipe.name}</span>
                  <span className={css.recipeTools}>
                    <Button
                      size="small"
                      aria-label={`Move the photo of ${recipe.name} up`}
                      disabled={index === 0}
                      onClick={() => update({ photoOrder: moveInOrder(ids, recipe.id, -1) })}
                    >
                      ↑
                    </Button>
                    <Button
                      size="small"
                      aria-label={`Move the photo of ${recipe.name} down`}
                      disabled={index === ordered.length - 1}
                      onClick={() => update({ photoOrder: moveInOrder(ids, recipe.id, 1) })}
                    >
                      ↓
                    </Button>
                    <Button
                      size="small"
                      pressed={onWall}
                      aria-label={`Show the photo of ${recipe.name} on the wall`}
                      onClick={() =>
                        update({ hiddenPhotos: switchId(style.hiddenPhotos, recipe.id, onWall) })
                      }
                    >
                      On wall
                    </Button>
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </fieldset>
  );
};

const RecipeFields = ({
  style,
  update,
  recipes,
}: {
  style: ProfileStyle;
  update: Update;
  recipes: readonly ProfileRecipe[];
}) => {
  const ids = recipes.map(recipe => recipe.id);
  const startDrag = dragToReorder((from, to) => update({ order: moveToIndex(ids, from, to) }));
  return (
    <fieldset className={bench.group}>
      <legend className={bench.legend}>Recipes</legend>
      <p className={css.note}>Settings stay hidden until you show them.</p>
      <ol className={css.recipes}>
        {recipes.map((recipe, index) => {
          const shown = !style.hidden.includes(recipe.id);
          const settings = style.shownSettings.includes(recipe.id);
          return (
            <li key={recipe.id} className={`${css.recipe} ${css.recipeRow}`}>
              <span className={css.grip} aria-hidden onPointerDown={startDrag}>
                ⠿
              </span>
              <span className={css.photoBody}>
                <span className={css.recipeHead}>
                  <span className={css.recipeNumber}>{String(index + 1).padStart(2, '0')}</span>
                  <span className={css.recipeName}>{recipe.name}</span>
                  <span className={css.recipeLook}>{recipe.look}</span>
                </span>
                <span className={css.recipeTools}>
                  <Button
                    size="small"
                    aria-label={`Move ${recipe.name} up`}
                    disabled={index === 0}
                    onClick={() => update({ order: moveInOrder(ids, recipe.id, -1) })}
                  >
                    ↑
                  </Button>
                  <Button
                    size="small"
                    aria-label={`Move ${recipe.name} down`}
                    disabled={index === recipes.length - 1}
                    onClick={() => update({ order: moveInOrder(ids, recipe.id, 1) })}
                  >
                    ↓
                  </Button>
                  <Button
                    size="small"
                    pressed={shown}
                    aria-label={`Show ${recipe.name} on the profile`}
                    onClick={() => update({ hidden: switchId(style.hidden, recipe.id, shown) })}
                  >
                    On profile
                  </Button>
                  <Button
                    size="small"
                    pressed={shown && settings}
                    disabled={!shown || recipe.lines.length === 0}
                    aria-label={`Show the settings of ${recipe.name}`}
                    onClick={() =>
                      update({ shownSettings: switchId(style.shownSettings, recipe.id, !settings) })
                    }
                  >
                    Settings
                  </Button>
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </fieldset>
  );
};

/**
 * Setting up the profile: the profile on the left as it will look, and on the right its look,
 * words, layout and which recipes it shows in what order. Every change is kept as it is made,
 * so leaving the screen keeps it.
 */
export const ProfileEditPage = () => {
  const { style, update } = useProfileStyle();
  const { recipes, ready, failed } = useProfileRecipes(style.order);
  const folded = useFoldedStage();
  const noPhotos = NO_PHOTOS[useSession().state.status];
  const [width, setWidth] = useState<'phone' | 'wide'>('phone');
  // Photos of recipes on the profile. A recipe left off takes its photo with it.
  const covers = recipes.filter(recipe => recipe.photoUrl && !style.hidden.includes(recipe.id));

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
            <PhotoFields style={style} update={update} photos={covers} noPhotos={noPhotos} />
          )}
          {ready && <RecipeFields style={style} update={update} recipes={recipes} />}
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
