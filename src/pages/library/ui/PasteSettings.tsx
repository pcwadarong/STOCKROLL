import { VisuallyHidden } from '@seed-design/react';
import { useEffect, useRef, useState } from 'react';

import {
  betterSystem,
  type ParsedRecipeText,
  parseRecipeText,
  type PasteFlag,
  readRecipePhoto,
  type RecipeSystem,
  SYSTEMS,
} from '@/entities/recipe';
import { Button } from '@/shared/ui/Button';
import { TextField, TextFieldTextarea } from 'seed-design/ui/text-field';

import * as css from './LibraryPage.css';

/**
 * Says in a few words what to check about a pasted value, for the remark under its field.
 * @param flag what the reader flagged
 * @returns a short phrase naming the pasted text and what was made of it
 */
export const flagText = ({ kind, from, to }: PasteFlag) =>
  ({
    value: `“${from}” read as ${to}`,
    label: `Name was written “${from}”`,
    repeat: `Also given as ${from}`,
  })[kind];

// The first lines show that a whole recipe can be typed on one line.
const PLACEHOLDERS: Partial<Record<RecipeSystem, string>> = {
  fujifilm: 'classic neg dr400 wb auto r+3 b-5\nHighlight: -1  Shadow: +1',
  ricoh: 'positive film wb auto a2 g1\nSaturation: +1  Contrast (highlight): -2',
};

/** Where filled-in settings came from: typed or pasted text, or a photo's own record. */
export type FillSource = 'text' | 'photo';

type PasteSettingsProps = {
  /** System whose fields the text is read into. */
  system: RecipeSystem;
  /**
   * How many times the form's settings were replaced wholesale. A result shown for an earlier
   * count describes fields that no longer hold what it says, so it is hidden.
   */
  wipes: number;
  /**
   * Receives what the text yielded: the settings found (fields it does not mention are not
   * included), what to check among them, and where they came from.
   */
  onFill: (parsed: ParsedRecipeText, source: FillSource) => void;
  /**
   * Switches the recipe to another system. Left out when the system is fixed, in which case a
   * text written for another one is only pointed out.
   */
  onSystem?: (system: RecipeSystem) => void;
};

/**
 * Lets a recipe be pasted as text, or read from a Fujifilm photo, and sorted into the form's
 * fields. Both are read on the device and the photo goes nowhere; nothing is saved until the form
 * itself is saved, so every value can be checked first. What was filled, and what needs a second
 * look, is marked at each field by the form; this lists only what could not be used.
 * @param props the camera system and the handler that receives what the text yielded
 */
export const PasteSettings = ({ system, wipes, onFill, onSystem }: PasteSettingsProps) => {
  const [text, setText] = useState('');
  const [fills, setFills] = useState(0);
  const [shown, setShown] = useState<{
    parsed: ParsedRecipeText;
    system: RecipeSystem;
    wipes: number;
    /** The text it was read from. */
    text: string;
    /** Another system the text seems to be written for. */
    better: RecipeSystem | undefined;
  } | null>(null);
  // The pasted text stays for another try, but a result is only shown for the fields it filled:
  // switching system or copying from another recipe empties them.
  const current = shown?.system === system && shown.wipes === wipes ? shown : null;
  const result = current?.parsed ?? null;
  // The suggestion is about the text it was made from, not about what was typed since.
  const better = current?.text === text ? current.better : undefined;

  const fill = (into: RecipeSystem) => {
    const parsed = parseRecipeText(into, text);
    setShown({ parsed, system: into, wipes, text, better: betterSystem(into, text) });
    setFills(count => count + 1);
    setPhotoNote('');
    turn.current += 1;
    onFill(parsed, 'text');
  };

  const inputRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [photoNote, setPhotoNote] = useState('');
  // Reading takes a moment, and what was done meanwhile is newer: pasted text was filled in, or the
  // form was started over. Either moves this on, and a reading begun before that is dropped.
  const turn = useRef(0);
  useEffect(
    () => () => {
      turn.current += 1;
    },
    [system, wipes],
  );

  const fillFromPhoto = async (file: File) => {
    const started = turn.current;
    setReading(true);
    setPhotoNote('');
    setShown(null);
    const parsed = await readRecipePhoto(file).catch(() => undefined);
    setReading(false);
    if (turn.current !== started) return;
    if (!parsed)
      return setPhotoNote(
        'No Fujifilm settings in this photo. Pick the JPEG as the camera saved it; edited copies often lose them.',
      );
    setShown({ parsed, system, wipes, text, better: undefined });
    setFills(count => count + 1);
    // With nothing to put in, what the form holds is left alone: emptying it would only lose work.
    if (Object.keys(parsed.settings).length > 0) onFill(parsed, 'photo');
  };

  const resultRef = useRef<HTMLDivElement>(null);
  const filled = result ? Object.keys(result.settings).length : 0;

  return (
    <>
      <TextField label="Paste a recipe" value={text} onValueChange={({ value }) => setText(value)}>
        <TextFieldTextarea placeholder={PLACEHOLDERS[system]} />
      </TextField>
      <div className={css.toolbar}>
        <Button size="small" disabled={!text.trim()} onClick={() => fill(system)}>
          Fill in fields
        </Button>
        {/* Only Fujifilm's record of the settings can be read. */}
        {system === 'fujifilm' && (
          <>
            <input
              ref={inputRef}
              className={css.hiddenInput}
              type="file"
              accept="image/*"
              tabIndex={-1}
              onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void fillFromPhoto(file);
              }}
            />
            <Button size="small" loading={reading} onClick={() => inputRef.current?.click()}>
              Read from a photo
            </Button>
          </>
        )}
      </div>
      {/* What was filled is marked at each field below. Only what could not be used is listed
          here, because it shows up nowhere else. The count is for screen readers only: the
          field marks are not announced, so without it a paste that worked says nothing. */}
      <div ref={resultRef} role="status" tabIndex={-1} className={css.pasteResult}>
        {photoNote && system === 'fujifilm' && <p className={css.note}>{photoNote}</p>}
        {result && filled === 0 && <p className={css.pasteCount}>Nothing filled in</p>}
        {filled > 0 && (
          // Keyed by the paste, so a second paste that fills as many fields still changes the
          // region and is announced.
          <VisuallyHidden key={fills}>
            {`Filled ${filled} ${filled === 1 ? 'field' : 'fields'}`}
          </VisuallyHidden>
        )}
        {better && (
          <div className={css.pasteGroup}>
            <p className={css.note}>
              This reads like a {SYSTEMS[better].label} recipe, not {SYSTEMS[system].label}.
            </p>
            {onSystem && (
              <div className={css.toolbar}>
                <Button
                  size="small"
                  onClick={() => {
                    onSystem(better);
                    fill(better);
                    // The button goes away with the suggestion; keyboard focus stays here.
                    resultRef.current?.focus({ preventScroll: true });
                  }}
                >
                  Switch to {SYSTEMS[better].label}
                </Button>
              </div>
            )}
          </div>
        )}
        {result && result.unread.length > 0 && (
          <section className={css.pasteGroup}>
            <h4 className={css.pasteCount}>Not used {result.unread.length}</h4>
            <ul className={css.pasteUnread}>
              {result.unread.map((line, index) => (
                <li key={`${index}:${line}`}>{line}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
};
