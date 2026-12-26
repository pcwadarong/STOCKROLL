import { type CSSProperties, useEffect, useRef, useState } from 'react';

import {
  profileColors,
  type ProfileStyle,
  UNKNOWN_RATIO,
  wallPhotos,
  type WallRow,
  wallRows,
} from '@/entities/profile';
import { formatRecipeText } from '@/entities/recipe';

import type { ProfileRecipe } from '../model/use-profile-recipes';

import * as css from './ProfileView.css';

/** Rows of photos above the middle line. */
const ROWS_BEFORE_LINE = 2;

/** From this width a row aims at three portraits instead of two. Matches the stylesheet's `WIDE`. */
const WIDE_PX = 640;

const LINE_SCALE = { s: 0.6, m: 1, l: 1.45 } as const;

// `createVar` gives `var(--name)`; an inline style needs the bare `--name`.
const nameOf = (cssVar: string) => cssVar.slice(4, -1);

type WallItem = { id: string; ratio: number; recipe: ProfileRecipe };

const useWidth = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
};

const Photo = ({
  item,
  index,
  onRatio,
}: {
  item: WallItem;
  index: number;
  onRatio: (id: string, ratio: number) => void;
}) => (
  <figure
    className={`${css.figure} ${css.fadeIn}`}
    style={{ animationDelay: `${index * 30}ms`, flexGrow: item.ratio }}
  >
    <img
      className={css.photo}
      style={{ aspectRatio: item.ratio }}
      src={item.recipe.photoUrl}
      alt={`Shot with ${item.recipe.name}`}
      loading="lazy"
      onLoad={event => {
        const { naturalWidth, naturalHeight } = event.currentTarget;
        if (naturalWidth && naturalHeight) onRatio(item.id, naturalWidth / naturalHeight);
      }}
    />
    <figcaption className={css.caption}>{item.recipe.name}</figcaption>
  </figure>
);

const Rows = ({
  rows,
  onRatio,
}: {
  rows: WallRow<WallItem>[];
  onRatio: (id: string, ratio: number) => void;
}) => {
  let shown = 0;
  return rows.map(row => (
    <div key={row.photos[0]?.id} className={css.wallRow}>
      {row.photos.map(item => {
        shown += 1;
        return <Photo key={item.id} item={item} index={shown} onRatio={onRatio} />;
      })}
      {row.spare > 0 && <span aria-hidden style={{ flexGrow: row.spare }} />}
    </div>
  ));
};

type ProfileViewProps = {
  style: ProfileStyle;
  /** Every recipe in display order, hidden ones included. */
  recipes: readonly ProfileRecipe[];
  /** Name to show when the profile has none of its own. */
  fallbackName: string;
};

/**
 * The user's profile as a visitor sees it: the opening, the recipe menu, the photos and the
 * user's own lines. Picking a recipe folds the menu down to it, shows its settings when the
 * user chose to share them, then its photos, then the rest.
 * @param props the profile's style, the recipes to show and a name to fall back on
 */
export const ProfileView = ({ style, recipes, fallbackName }: ProfileViewProps) => {
  const { ref, width } = useWidth();
  const [pickedId, setPickedId] = useState<string>();
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const [copied, setCopied] = useState('');
  const backRef = useRef<HTMLButtonElement>(null);
  // The recipe that was open last, so leaving it puts focus back on its row.
  const leftId = useRef<string>(undefined);

  const pick = (id: string | undefined) => {
    leftId.current = id ? undefined : pickedId;
    setPickedId(id);
  };

  useEffect(() => {
    // Picking swaps the menu for the recipe, so focus would fall to the page. Keep it in place.
    if (pickedId) backRef.current?.focus();
    else if (leftId.current)
      ref.current?.querySelector<HTMLElement>(`[data-recipe="${leftId.current}"]`)?.focus();
  }, [pickedId, ref]);

  const colors = profileColors(style);
  const visible = recipes.filter(recipe => !style.hidden.includes(recipe.id));
  const picked = visible.find(recipe => recipe.id === pickedId);
  const name = style.name.trim() || fallbackName;
  const perRow = style.photos === 'single' ? 1 : width >= WIDE_PX ? 3 : 2;

  const withPhoto = visible.filter(recipe => recipe.photoUrl);
  const onWall = wallPhotos(withPhoto, style);
  // A photo picked to open the page is used even when it is off the wall; otherwise the first
  // photo on the wall opens it.
  const coverRecipe =
    style.opening === 'photo'
      ? (withPhoto.find(recipe => recipe.id === style.cover) ?? onWall[0])
      : undefined;

  const toItem = (recipe: ProfileRecipe): WallItem => ({
    id: recipe.id,
    ratio: ratios[recipe.id] ?? UNKNOWN_RATIO,
    recipe,
  });
  const onRatio = (id: string, ratio: number) =>
    setRatios(current => (current[id] === ratio ? current : { ...current, [id]: ratio }));

  const ownPhotos = picked && onWall.includes(picked) ? [toItem(picked)] : [];
  const others = onWall.filter(recipe => recipe.id !== picked?.id).map(toItem);
  // The wall is broken into rows once and the middle line goes between two of them, so it never
  // forces a short run of photos into an odd row.
  const otherRows = wallRows(others, perRow);
  const split = style.middle.trim() ? ROWS_BEFORE_LINE : otherRows.length;
  const before = picked ? [] : otherRows.slice(0, split);
  const after = picked ? otherRows : otherRows.slice(split);

  const lineClass = css.line[style.lineType];
  const shared = picked && style.shownSettings.includes(picked.id) && picked.lines.length > 0;

  const copy = async (recipe: ProfileRecipe) => {
    try {
      await navigator.clipboard.writeText(
        formatRecipeText(recipe.name, recipe.system, recipe.settings),
      );
      setCopied(recipe.id);
    } catch {
      setCopied('');
    }
  };

  const rootStyle = {
    [nameOf(css.pageColor)]: colors.page,
    [nameOf(css.inkColor)]: colors.ink,
    [nameOf(css.accentColor)]: colors.accent,
    [nameOf(css.lineScale)]: String(LINE_SCALE[style.lineSize]),
  } as CSSProperties;

  const instagram = style.instagram && (
    <a
      className={css.link}
      href={`https://www.instagram.com/${style.instagram}/`}
      target="_blank"
      rel="noreferrer"
    >
      @{style.instagram}
    </a>
  );

  const rowBody = (recipe: ProfileRecipe, index: number) => (
    <>
      <span className={css.number}>{String(index + 1).padStart(2, '0')}</span>
      <span className={css.rowName}>{recipe.name}</span>
      <span className={css.rowLook}>{recipe.look}</span>
    </>
  );

  const menu = picked ? (
    <div className={`${css.picked} ${css.enter}`} key={picked.id}>
      <button ref={backRef} type="button" className={css.back} onClick={() => pick(undefined)}>
        ← All recipes
      </button>
      <h2 className={css.row}>{rowBody(picked, visible.indexOf(picked))}</h2>
      {shared && (
        <>
          <dl className={css.settings} aria-label={`${picked.name} settings`}>
            {picked.lines.map(line => (
              <div key={line.label} className={css.settingRow}>
                <dt className={css.settingLabel}>{line.label}</dt>
                <dd className={css.settingValue}>{line.value}</dd>
              </div>
            ))}
          </dl>
          <div className={css.actions}>
            <button type="button" className={css.action} onClick={() => void copy(picked)}>
              {copied === picked.id ? 'Copied' : 'Copy settings'}
            </button>
          </div>
        </>
      )}
    </div>
  ) : style.menu === 'swipe' ? (
    <ul className={css.swipe}>
      {visible.map((recipe, index) => (
        <li key={recipe.id} className={css.swipeItem}>
          <button
            type="button"
            className={css.card}
            data-recipe={recipe.id}
            onClick={() => pick(recipe.id)}
          >
            {recipe.photoUrl ? (
              <img className={css.thumb} src={recipe.photoUrl} alt="" loading="lazy" />
            ) : (
              <span className={css.emptyThumb} />
            )}
            <span className={css.number}>{String(index + 1).padStart(2, '0')}</span>
            <span className={css.rowName}>{recipe.name}</span>
            <span className={css.rowLook}>{recipe.look}</span>
          </button>
        </li>
      ))}
    </ul>
  ) : (
    <ul className={css.list}>
      {visible.map((recipe, index) => (
        <li key={recipe.id}>
          <button
            type="button"
            className={css.row}
            data-recipe={recipe.id}
            onClick={() => pick(recipe.id)}
          >
            {rowBody(recipe, index)}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className={`${css.root} ${css.spacing[style.spacing]}`} style={rootStyle}>
      {coverRecipe && (
        <header className={css.cover}>
          <img className={css.coverImage} src={coverRecipe.photoUrl} alt="" />
          <div className={css.coverText}>
            <h1 className={`${css.name[style.nameType]} ${css.coverName}`}>{name}</h1>
            {style.intro && <p className={css.coverIntro}>{style.intro}</p>}
            {instagram}
          </div>
        </header>
      )}

      <div ref={ref} className={css.content}>
        {!coverRecipe && (
          <header className={css.head}>
            <h1 className={css.name[style.nameType]}>{name}</h1>
            {style.intro && <p className={css.intro}>{style.intro}</p>}
            {instagram}
          </header>
        )}

        {visible.length > 0 ? (
          <nav className={css.menu} aria-label="Recipes">
            {!picked && <h2 className={css.menuTitle}>Recipes</h2>}
            {menu}
          </nav>
        ) : (
          <p className={css.empty}>No recipes on the profile yet.</p>
        )}

        {picked && ownPhotos.length > 0 && (
          <section className={css.wall} aria-label={`Shot with ${picked.name}`} key={picked.id}>
            <Rows rows={wallRows(ownPhotos, perRow)} onRatio={onRatio} />
          </section>
        )}

        {before.length > 0 && (
          <section className={css.wall} aria-label="Photos">
            <Rows rows={before} onRatio={onRatio} />
          </section>
        )}

        {!picked && style.middle.trim() && <p className={lineClass}>{style.middle}</p>}

        {after.length > 0 && (
          <section className={css.wall} aria-label={picked ? 'Other photos' : 'More photos'}>
            {picked && <h2 className={css.wallTitle}>Other photos</h2>}
            <Rows rows={after} onRatio={onRatio} />
          </section>
        )}

        {style.closing.trim() && <p className={`${lineClass} ${css.closing}`}>{style.closing}</p>}
      </div>
    </div>
  );
};
