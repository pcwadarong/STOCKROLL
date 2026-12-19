import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';

import {
  blankSettings,
  DETAIL_FIELDS,
  FUJI_PHOTO_FIELDS,
  hasSettings,
  type ParsedRecipeText,
  type Recipe,
  RECIPE_FIELDS,
  type RecipeSettings,
  type RecipeSystem,
  type RecipeVersion,
  sameSettings,
  systemOf,
  SYSTEMS,
  toSettings,
  versionSlots,
  versionsOf,
} from '@/entities/recipe';
import { MissingRecord, RecordsGate } from '@/features/auth';
import { MESSAGES } from '@/shared/config/messages';
import { missingRequired, normalizeRecord, type RecordValues } from '@/shared/lib/record-field';
import { useGoBack, useReplaceEdit } from '@/shared/lib/use-go-back';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorText } from '@/shared/ui/ErrorText';
import { PageHeader } from '@/shared/ui/PageHeader';
import { Panel } from '@/shared/ui/Panel';
import { PickField } from '@/shared/ui/PickField';
import { type FieldControl, type FieldNote, RecordForm } from '@/shared/ui/RecordForm';
import { PageShell } from '@/widgets/page-shell';

import {
  addVersion,
  correctVersion,
  createRecipe,
  type RecipeDetails,
} from '../model/recipe-actions';
import { useRecipeLibrary } from '../model/use-recipe-library';

import { FUJI_CONTROLS } from './FujiControls';
import { type FillSource, flagText, PasteSettings } from './PasteSettings';
import { RICOH_CONTROLS } from './RicohControls';

import * as css from './LibraryPage.css';

/** Controls that stand in for plain inputs, for the systems whose menu is known. */
const CONTROLS: Partial<Record<RecipeSystem, readonly FieldControl[]>> = {
  fujifilm: FUJI_CONTROLS,
  ricoh: RICOH_CONTROLS,
};

/**
 * What the form is for. Chosen on the detail screen before editing, so the form never has to ask
 * afterwards what the change was meant to be.
 */
type Mode = 'new' | 'details' | 'correct' | 'version';

type Source = { label: string; system: RecipeSystem; settings: RecipeSettings };

type FormProps = {
  mode: Mode;
  recipe: Recipe | undefined;
  version: RecipeVersion | undefined;
  nextVersion: number;
  /** Settings the form starts from: the version being edited, or the recipe being copied. */
  initial: RecipeSettings;
  initialSystem: RecipeSystem;
  initialName: string;
  sources: readonly (Source & { value: string })[];
  onSubmit: (
    details: RecipeDetails,
    system: RecipeSystem,
    settings: RecipeSettings,
  ) => Promise<void>;
  onCancel: () => void;
};

const TITLES: Record<Exclude<Mode, 'new'>, (version: number, next: number) => string> = {
  details: () => 'Name and state',
  correct: version => `Correct v${version}`,
  version: (_version, next) => `New version — v${next}`,
};

const RecipeEditForm = ({
  mode,
  recipe,
  version,
  nextVersion,
  initial,
  initialSystem,
  initialName,
  sources,
  onSubmit,
  onCancel,
}: FormProps) => {
  const [values, setValues] = useState<RecordValues>({
    name: initialName,
    system: initialSystem,
    state: recipe?.state ?? 'candidate',
    note: recipe?.note ?? '',
    ...initial,
  });
  // Fields filled from pasted text or a photo, with the remark to show under each until it is
  // edited.
  const [guessed, setGuessed] = useState<Record<string, FieldNote>>({});
  // Counts the times the settings were replaced wholesale, which makes a shown paste result stale.
  const [wipes, setWipes] = useState(0);
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const system = systemOf({ system: values.system as RecipeSystem });
  const editsDetails = mode === 'new' || mode === 'details';
  const editsSettings = mode !== 'details';

  const fill = ({ settings, flags }: ParsedRecipeText, from: FillSource) => {
    // Text may give part of a recipe, so it adds to the form. A photo holds the whole look: what
    // it does not record is emptied rather than left over from before.
    const emptied = from === 'photo' ? FUJI_PHOTO_FIELDS : [];
    setValues(prev => ({
      ...prev,
      ...Object.fromEntries(emptied.map(key => [key, ''])),
      ...settings,
    }));
    // Every field that was filled says so: in red under it with what to check when it was
    // flagged (a field can carry two remarks), quietly beside its name otherwise, so a paste into
    // a half-filled form still shows which values it brought. A field filled again loses its old
    // remark.
    const filled = Object.fromEntries(
      Object.keys(settings).map((key): [string, FieldNote] => {
        const remarks = flags.filter(flag => flag.key === key).map(flagText);
        return [
          key,
          remarks.length > 0
            ? { text: remarks.join(' · '), tone: 'alert' }
            : { text: from === 'photo' ? 'From photo' : 'Pasted', tone: 'done' },
        ];
      }),
    );
    setGuessed(prev => ({
      ...Object.fromEntries(Object.entries(prev).filter(([key]) => !emptied.includes(key))),
      ...filled,
    }));
  };

  const change = (key: string, value: string) => {
    // Editing a field is the check the remark asked for. Switching system starts over.
    setGuessed(prev =>
      key === 'system' ? {} : Object.fromEntries(Object.entries(prev).filter(([k]) => k !== key)),
    );
    setValues(prev =>
      // Settings belong to a system. Changing it starts the settings over, so values from the
      // old system are not saved under the new one.
      key === 'system' && value !== prev.system
        ? { ...prev, ...blankSettings(), system: value }
        : { ...prev, [key]: value },
    );
  };

  // Picking a system by hand empties the settings, so a paste result shown for them is stale even
  // when the first system is picked again. The paste box switches with `change` and reads anew.
  const changeDetail = (key: string, value: string) => {
    if (key === 'system' && value !== system) setWipes(count => count + 1);
    change(key, value);
  };

  const copyFrom = (value: string) => {
    setSource(value);
    const chosen = sources.find(item => item.value === value);
    if (!chosen) return;
    // Copied settings replace everything, pasted guesses included.
    setGuessed({});
    setWipes(count => count + 1);
    setValues(prev => ({
      ...prev,
      ...blankSettings(),
      ...chosen.settings,
      system: chosen.system,
    }));
  };

  const submit = async () => {
    const details = normalizeRecord(RECIPE_FIELDS, values);
    const missing = editsDetails ? missingRequired(RECIPE_FIELDS, details) : [];
    if (missing.length > 0) return setError(MESSAGES.fillIn(missing));

    const settings = toSettings(system, values);
    // A version that records nothing, or repeats the one it started from, would only use up a
    // slot — and an empty v1 would hide the fact that the recipe has no settings yet.
    if (mode === 'version' && !hasSettings(settings))
      return setError('Enter at least one setting before saving a version.');
    if (mode !== 'new' && editsSettings && sameSettings(initial, settings))
      return setError('Nothing was changed, so there is nothing to save.');

    setBusy(true);
    setError('');
    try {
      await onSubmit(details as unknown as RecipeDetails, system, settings);
    } catch {
      setError(MESSAGES.saveFailed);
      setBusy(false);
    }
  };

  return (
    <>
      {/* The title and the save button already say what the other modes do. Only an overwrite
          is not visible from them. */}
      {mode === 'correct' && <p className={css.note}>Saving overwrites v{version?.version}.</p>}
      {error && <ErrorText>{error}</ErrorText>}

      {/* First on the form: pasting is the quickest way in, and it was easy to miss lower down. */}
      {editsSettings && (
        <PasteSettings
          system={system}
          wipes={wipes}
          onFill={fill}
          // The system is fixed once a recipe has settings.
          onSystem={mode === 'new' ? next => change('system', next) : undefined}
        />
      )}

      {editsDetails && (
        <RecordForm
          fields={mode === 'new' ? RECIPE_FIELDS : DETAIL_FIELDS}
          values={values}
          onChange={changeDetail}
        />
      )}

      {mode === 'new' && sources.length > 0 && (
        <PickField
          label="Copy settings from"
          value={source}
          options={sources}
          onChange={copyFrom}
        />
      )}

      {editsSettings && (
        <>
          <RecordForm
            fields={SYSTEMS[system].fields}
            values={values}
            onChange={change}
            notes={guessed}
            controls={CONTROLS[system]}
            // Every setting is optional, and an empty one already reads "Not set".
            tagOptional={false}
            // What changed is shown against the version being edited. A new recipe, or the first
            // version of one, has nothing to compare with — every value would read as new.
            baseline={mode !== 'new' && version ? initial : undefined}
          />
        </>
      )}

      <div className={css.actions}>
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="primary" loading={busy} onClick={() => void submit()}>
          {mode === 'correct'
            ? `Save v${version?.version}`
            : mode === 'version'
              ? `Save as v${nextVersion}`
              : 'Save recipe'}
        </Button>
      </div>
    </>
  );
};

/**
 * Form for creating a recipe or changing one. The route and query decide the mode:
 * `/recipes/new` (optionally `?from=<recipe>&v=<n>` to copy), and `/recipes/:id/edit` with
 * `?mode=details|correct|version&v=<n>`.
 */
export const RecipeEditPage = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { recipes, versions, ready, saveRecipe, reload } = useRecipeLibrary();

  const recipe = id ? recipes.find(item => item.id === id) : undefined;
  const requested = params.get('mode');
  const mode: Mode = !id
    ? 'new'
    : requested === 'details' || requested === 'correct'
      ? requested
      : 'version';

  const history = recipe ? versionsOf(versions, recipe.id) : [];
  const version = history.find(item => String(item.version) === params.get('v')) ?? history[0];
  const nextVersion = (history[0]?.version ?? 0) + 1;

  // Copying: `/recipes/new?from=<recipe id>&v=<n>`.
  const original = recipes.find(item => item.id === params.get('from'));
  const copied = original
    ? (versionsOf(versions, original.id).find(item => String(item.version) === params.get('v')) ??
      versionsOf(versions, original.id)[0])
    : undefined;

  const goBack = useGoBack(recipe ? `/recipes/${recipe.id}` : '/recipes');
  const showSaved = useReplaceEdit();

  const sources = recipes.flatMap(item => {
    const latest = versionsOf(versions, item.id)[0];
    return latest
      ? [
          {
            value: item.id,
            label: `${item.name} (${SYSTEMS[systemOf(item)].label})`,
            system: systemOf(item),
            settings: latest.settings,
          },
        ]
      : [];
  });

  const submit: FormProps['onSubmit'] = async (details, system, settings) => {
    if (mode === 'new') {
      const created = await createRecipe({ ...details, system }, settings);
      await reload();
      return void navigate(`/recipes/${created.id}`, { replace: true });
    }
    if (!recipe) return;
    if (mode === 'details') await saveRecipe({ ...recipe, ...details });
    else if (mode === 'correct' && version)
      await correctVersion(recipe, version, settings, version.id === history[0]?.id);
    else await addVersion(recipe, versions, settings);
    await reload();
    showSaved(`/recipes/${recipe.id}`);
  };

  const missing = mode !== 'new' && !recipe;
  const blocked =
    mode === 'version' && versionSlots(history.length).full
      ? 'All version slots are used. Delete a version you no longer need, or copy to a new recipe.'
      : mode === 'correct' && !version
        ? 'This recipe has no version to correct yet.'
        : '';

  return (
    <PageShell
      back={recipe ? `/recipes/${recipe.id}` : '/recipes'}
      title={mode === 'new' ? 'New recipe' : 'Edit recipe'}
      tabs={false}
    >
      <PageHeader
        title={recipe?.name ?? 'New recipe'}
        lead={recipe ? SYSTEMS[systemOf(recipe)].label : undefined}
      />

      <RecordsGate what="recipes">
        {/* A new recipe's page title already says it; the other modes name the version. */}
        <Panel
          title={mode === 'new' ? undefined : TITLES[mode](version?.version ?? 0, nextVersion)}
        >
          {!ready || missing ? (
            ready ? (
              <MissingRecord what="recipe" />
            ) : (
              <EmptyState title="Loading">One moment.</EmptyState>
            )
          ) : blocked ? (
            <EmptyState title="Not available" action={<Button onClick={goBack}>Back</Button>}>
              {blocked}
            </EmptyState>
          ) : (
            <RecipeEditForm
              key={`${mode}:${id}:${version?.id}:${copied?.id}`}
              mode={mode}
              recipe={recipe}
              version={version}
              nextVersion={nextVersion}
              initial={mode === 'new' ? (copied?.settings ?? {}) : (version?.settings ?? {})}
              initialSystem={recipe ? systemOf(recipe) : original ? systemOf(original) : 'fujifilm'}
              initialName={recipe?.name ?? (original ? `${original.name} (copy)` : '')}
              sources={sources}
              onSubmit={submit}
              onCancel={goBack}
            />
          )}
        </Panel>
      </RecordsGate>
    </PageShell>
  );
};
