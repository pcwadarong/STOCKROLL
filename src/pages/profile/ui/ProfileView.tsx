import { type CSSProperties, useEffect, useRef, useState } from 'react';

import {
  defaultBlocks,
  pageSections,
  profileColors,
  type ProfileLineSize,
  type ProfileStyle,
  recipesOnPage,
  UNKNOWN_RATIO,
  type WallRow,
  wallRows,
} from '@/entities/profile';
import { formatRecipeText } from '@/entities/recipe';
import { REDUCED_MOTION_QUERY } from '@/shared/config/responsive';

import type { ProfileRecipe } from '../model/use-profile-recipes';

import * as css from './ProfileView.css';

/** From this width a row aims at three portraits instead of two. Matches the stylesheet's `WIDE`. */
const WIDE_PX = 640;

const LINE_SCALE: Record<ProfileLineSize, number> = { s: 0.6, m: 1, l: 1.45 };

// `createVar` gives `var(--name)`; an inline style needs the bare `--name`.
const nameOf = (cssVar: string) => cssVar.slice(4, -1);

/** One photo on the wall. `at` is its place among its recipe's photos, from 0. */
type WallItem = { id: string; ratio: number; recipe: ProfileRecipe; url: string; at: number };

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
  // The menu takes the reader to a recipe's first photo; the name under it covers the rest.
  <figure
    className={`${css.figure} ${css.fadeIn}`}
    style={{ animationDelay: `${index * 30}ms`, flexGrow: item.ratio }}
    {...(item.at === 0 && { 'data-block': item.recipe.id, tabIndex: -1 })}
  >
    <img
      className={css.photo}
      style={{ aspectRatio: item.ratio }}
      src={item.url}
      alt={
        item.recipe.photoUrls.length > 1
          ? `Shot with ${item.recipe.name}, ${item.at + 1} of ${item.recipe.photoUrls.length}`
          : `Shot with ${item.recipe.name}`
      }
      loading="lazy"
      onLoad={event => {
        const { naturalWidth, naturalHeight } = event.currentTarget;
        if (naturalWidth && naturalHeight) onRatio(item.id, naturalWidth / naturalHeight);
      }}
    />
    {item.at === 0 && <figcaption className={css.caption}>{item.recipe.name}</figcaption>}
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
  /** Every recipe of the user, whether on the page or not. */
  recipes: readonly ProfileRecipe[];
  /** Name to show when the profile has none of its own. */
  fallbackName: string;
};

/**
 * The user's profile as a visitor sees it: the opening, a menu of the recipes on the page, then
 * the page's blocks top to bottom. Photo-only recipes in a row run together as one wall; a recipe
 * with its settings and a line of the user's own each stand on their own.
 * @param props the profile's style, the user's recipes and a name to fall back on
 */
export const ProfileView = ({ style, recipes, fallbackName }: ProfileViewProps) => {
  const { ref, width } = useWidth();
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const [copied, setCopied] = useState('');

  const colors = profileColors(style);
  const name = style.name.trim() || fallbackName;
  const perRow = style.photos === 'single' ? 1 : width >= WIDE_PX ? 3 : 2;
  const blocks = style.blocks ?? defaultBlocks(recipes);
  const sections = pageSections(blocks, recipes);
  const onPage = recipesOnPage(blocks, recipes);
  const numberOf = (recipe: ProfileRecipe) => String(onPage.indexOf(recipe) + 1).padStart(2, '0');

  const withPhoto = onPage.filter(recipe => recipe.photoUrl);
  // A photo picked to open the page is used while its recipe is on the page; otherwise the first.
  const coverRecipe =
    style.opening === 'photo'
      ? (withPhoto.find(recipe => recipe.id === style.cover) ?? withPhoto[0])
      : undefined;

  // Every photo of a recipe goes on the wall, in the order the recipe keeps them.
  const toItems = (recipe: ProfileRecipe): WallItem[] =>
    recipe.photoUrls.map((url, at) => ({
      id: url,
      ratio: ratios[url] ?? UNKNOWN_RATIO,
      recipe,
      url,
      at,
    }));
  const onRatio = (id: string, ratio: number) =>
    setRatios(current => (current[id] === ratio ? current : { ...current, [id]: ratio }));

  // Takes the reader to a recipe on the page, and focus with them so a screen reader follows.
  const goTo = (id: string) => {
    const target = ref.current?.querySelector<HTMLElement>(`[data-block="${id}"]`);
    if (!target) return;
    const still = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  };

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

  const menu =
    style.menu === 'swipe' ? (
      <ul className={css.swipe}>
        {onPage.map(recipe => (
          <li key={recipe.id} className={css.swipeItem}>
            <button type="button" className={css.card} onClick={() => goTo(recipe.id)}>
              {recipe.photoUrl ? (
                <img className={css.thumb} src={recipe.photoUrl} alt="" loading="lazy" />
              ) : (
                <span className={css.emptyThumb} />
              )}
              <span className={css.number}>{numberOf(recipe)}</span>
              <span className={css.rowName}>{recipe.name}</span>
              <span className={css.rowLook}>{recipe.look}</span>
            </button>
          </li>
        ))}
      </ul>
    ) : (
      <ul className={css.list}>
        {onPage.map(recipe => (
          <li key={recipe.id}>
            <button type="button" className={css.row} onClick={() => goTo(recipe.id)}>
              <span className={css.number}>{numberOf(recipe)}</span>
              <span className={css.rowName}>{recipe.name}</span>
              <span className={css.rowLook}>{recipe.look}</span>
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

        {onPage.length > 0 ? (
          <nav className={css.menu} aria-label="Recipes">
            <h2 className={css.menuTitle}>Recipes</h2>
            {menu}
          </nav>
        ) : (
          <p className={css.empty}>Nothing on the profile yet.</p>
        )}

        {sections.map(section => {
          if (section.kind === 'text') {
            const scale = { [nameOf(css.lineScale)]: String(LINE_SCALE[section.block.size]) };
            return (
              <p key={section.block.id} className={css.line[style.lineType]} style={scale}>
                {section.block.text}
              </p>
            );
          }
          if (section.kind === 'photos') {
            return (
              <section key={section.recipes[0]?.id} className={css.wall} aria-label="Photos">
                <Rows rows={wallRows(section.recipes.flatMap(toItems), perRow)} onRatio={onRatio} />
              </section>
            );
          }
          const { recipe } = section;
          return (
            <section
              key={recipe.id}
              className={css.recipeBlock}
              data-block={recipe.id}
              tabIndex={-1}
              aria-labelledby={`profile-${recipe.id}`}
            >
              {recipe.photoUrl && (
                <img
                  className={css.blockPhoto}
                  src={recipe.photoUrl}
                  alt={`Shot with ${recipe.name}`}
                  loading="lazy"
                />
              )}
              <div className={css.blockBody}>
                <h2 id={`profile-${recipe.id}`} className={css.blockTitle}>
                  <span className={css.number}>{numberOf(recipe)}</span>
                  <span className={css.rowName}>{recipe.name}</span>
                  <span className={css.rowLook}>{recipe.look}</span>
                </h2>
                {recipe.lines.length > 0 && (
                  <>
                    <dl className={css.settings} aria-label={`${recipe.name} settings`}>
                      {recipe.lines.map(line => (
                        <div key={line.label} className={css.settingRow}>
                          <dt className={css.settingLabel}>{line.label}</dt>
                          <dd className={css.settingValue}>{line.value}</dd>
                        </div>
                      ))}
                    </dl>
                    <div className={css.actions}>
                      <button
                        type="button"
                        className={css.action}
                        onClick={() => void copy(recipe)}
                      >
                        {copied === recipe.id ? 'Copied' : 'Copy settings'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
