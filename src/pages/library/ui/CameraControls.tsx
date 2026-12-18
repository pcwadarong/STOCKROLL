import { VisuallyHidden } from '@seed-design/react';
import { type KeyboardEvent, type PointerEvent, useId, useState } from 'react';

import {
  gridCells,
  type GridPoint,
  gridPointAt,
  gridPosition,
  KELVIN,
  kelvinText,
  readWhiteBalance,
  stepGridPoint,
} from '@/entities/recipe';
import { earlierValue, readOption, type Scale } from '@/shared/lib/field-value';
import type { RecordValues } from '@/shared/lib/record-field';
import { Segments } from '@/shared/ui/Options';
import { PickField } from '@/shared/ui/PickField';
import type { FieldControlProps } from '@/shared/ui/RecordForm';
import { SettingField, TextFallback, useTextFallback } from '@/shared/ui/SettingField';
import { DRAG_HANDLE, TouchGuard } from '@/shared/ui/TouchGuard';
import { TextField, TextFieldInput } from 'seed-design/ui/text-field';

import * as css from './CameraControls.css';

/**
 * Reads a form value as text.
 * @param values form values
 * @param key field to read
 * @returns the text, empty when nothing is set
 */
export const textOf = (values: RecordValues, key: string) => {
  const value = values[key];
  return value === null || value === undefined ? '' : String(value);
};

/**
 * What several fields held before this edit, written by `describe`, when the edit changed any of
 * them.
 * @param baseline stored values the edit started from
 * @param values current form values
 * @param keys the fields the control sets
 * @param describe writes the earlier values for reading
 * @returns the text, "not set" when none of them was set, or undefined when nothing changed
 */
export const earlierOf = (
  baseline: FieldControlProps['baseline'],
  values: RecordValues,
  keys: readonly string[],
  describe: (...earlier: string[]) => string,
) => {
  if (!keys.some(key => earlierValue(baseline, key, textOf(values, key)) !== undefined))
    return undefined;
  const earlier = keys.map(key => baseline?.[key]?.trim() ?? '');
  return earlier.some(Boolean) ? describe(...earlier) : 'not set';
};

type RowProps = {
  label: string;
  /** Names the row for assistive technology, with the setting it belongs to. */
  fullLabel: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
};

/** One line of a two-line setting: a short name, then segments, or text for a value they lack. */
const SegmentRow = ({ label, fullLabel, value, options, onChange, disabled }: RowProps) => {
  const reading = readOption(
    value,
    options.map(option => option.value),
  );
  const { asText, focusProps } = useTextFallback(reading.kind !== 'other');
  const rowId = useId();
  return (
    <div className={css.row}>
      <span id={rowId} className={css.rowLabel}>
        {label}
      </span>
      {asText ? (
        <div {...focusProps}>
          <TextFallback
            labelledBy={rowId}
            value={value}
            onChange={onChange}
            why="Not one of the buttons."
          />
        </div>
      ) : (
        <Segments
          label={fullLabel}
          value={reading.kind === 'value' ? reading.value : ''}
          options={options}
          onChange={onChange}
          disabled={disabled}
        />
      )}
    </div>
  );
};

type SegmentLine = {
  /** Field the line sets. */
  key: string;
  label: string;
  options: readonly { value: string; label: string }[];
};

type SegmentPairProps = FieldControlProps & {
  label: string;
  /** The line that turns the setting on, with an "Off". */
  main: SegmentLine;
  /** The line that does nothing while the first one is off. */
  detail: SegmentLine;
};

/**
 * A setting in two lines under one name, such as grain: how strong, and how large.
 * @param props the form's values and handlers, the setting's name and its two lines
 */
export const SegmentPair = ({
  label,
  main,
  detail,
  values,
  onChange,
  notes,
  baseline,
}: SegmentPairProps) => {
  const lines = [main, detail];
  const texts = lines.map(line => textOf(values, line.key).trim());
  return (
    <SettingField
      label={label}
      shown={texts.filter(Boolean).join(', ')}
      filled={texts.some(Boolean)}
      was={earlierOf(
        baseline,
        values,
        lines.map(line => line.key),
        (...earlier) => earlier.filter(Boolean).join(', '),
      )}
      onClear={() => {
        for (const line of lines) onChange(line.key, '');
      }}
      notes={notes}
    >
      {() => (
        <div className={css.rows}>
          {lines.map(line => (
            <SegmentRow
              key={line.key}
              label={line.label}
              fullLabel={`${label} ${line.label.toLowerCase()}`}
              value={textOf(values, line.key)}
              options={line.options}
              onChange={value => onChange(line.key, value)}
              // Kept while it does nothing, for when the setting is turned on.
              disabled={line === detail && texts[0] === 'Off'}
            />
          ))}
        </div>
      )}
    </SettingField>
  );
};

// The picker's entry for a color temperature. Never stored: the temperature itself is.
const KELVIN_CHOICE = 'kelvin';

type WhiteBalanceProps = FieldControlProps & {
  /** The settings the camera lists by name, in menu order. */
  choices: readonly string[];
  /** The setting the menu's color temperature comes after. */
  kelvinAfter: string;
};

/**
 * White balance: a setting from the camera's list, or a color temperature typed in kelvin.
 * @param props the form's values and handlers, and the camera's list
 */
export const WhiteBalanceControl = ({
  choices,
  kelvinAfter,
  values,
  onChange,
  notes,
  baseline,
}: WhiteBalanceProps) => {
  const value = textOf(values, 'whiteBalance');
  const reading = readWhiteBalance(value, choices);
  const options = choices.flatMap(choice => [
    { value: choice, label: choice },
    ...(choice === kelvinAfter ? [{ value: KELVIN_CHOICE, label: 'Color temperature (K)' }] : []),
  ]);
  // Picked "Color temperature" but no number typed yet: nothing to store, but the box stays.
  const [typingKelvin, setTypingKelvin] = useState(false);
  const { asText, focusProps } = useTextFallback(reading.kind !== 'other');
  const set = (next: string) => onChange('whiteBalance', next);
  const kelvin = reading.kind === 'kelvin' || (reading.kind === 'empty' && typingKelvin);

  return (
    <SettingField
      label="White balance"
      shown={asText ? undefined : value.trim()}
      filled={reading.kind !== 'empty'}
      was={earlierOf(baseline, values, ['whiteBalance'], earlier => earlier)}
      onClear={() => {
        setTypingKelvin(false);
        set('');
      }}
      notes={notes}
    >
      {labelId =>
        asText ? (
          <div {...focusProps}>
            <TextFallback
              labelledBy={labelId}
              value={value}
              onChange={set}
              why="Not a camera setting or a temperature in K."
            />
          </div>
        ) : (
          <div className={css.rows}>
            <PickField
              label="White balance setting"
              hideLabel
              value={kelvin ? KELVIN_CHOICE : reading.kind === 'preset' ? reading.value : ''}
              options={options}
              onChange={next => {
                setTypingKelvin(next === KELVIN_CHOICE);
                if (next === KELVIN_CHOICE) {
                  if (reading.kind !== 'kelvin') set('');
                } else set(next);
              }}
            />
            {kelvin && (
              <TextField
                value={reading.kind === 'kelvin' ? String(reading.kelvin) : ''}
                suffix="K"
                invalid={reading.kind === 'kelvin' && !reading.usual}
                // The range only matters once a number is outside it.
                errorMessage={`${KELVIN.min} to ${KELVIN.max} K, in steps of ${KELVIN.step}.`}
                onValueChange={({ value: digits }) => {
                  setTypingKelvin(true);
                  set(kelvinText(digits));
                }}
              >
                <TextFieldInput aria-label="Color temperature in kelvin" inputMode="numeric" />
              </TextField>
            )}
          </div>
        )
      }
    </SettingField>
  );
};

type ShiftGridProps = {
  /** Id of the visible label. */
  labelledBy: string;
  /** The steps of both axes. */
  scale: Scale;
  /** The chosen point, or undefined while nothing is set. */
  point: GridPoint | undefined;
  /** Where the point was before this edit, drawn hollow so the move reads on the grid itself. */
  earlier: GridPoint | undefined;
  /** What each end is called, and what the arrow keys change, told to assistive tech. */
  axes: { top: string; bottom: string; left: string; right: string; keys: string };
  /** Colors the grid is washed with toward each end. */
  tint: keyof typeof css.tints;
  /** Says a point for assistive tech. */
  say: (point: GridPoint) => string;
  onPick: (point: GridPoint) => void;
};

/**
 * White balance shift as cameras show it: one grid for both axes. Tap or drag to place the
 * point; arrow keys move it a step. A finger drags it from the point itself or sideways; a
 * vertical swipe elsewhere scrolls the page.
 * @param props the axes, the point and the handler that receives a picked one
 */
export const ShiftGrid = ({
  labelledBy,
  scale,
  point,
  earlier,
  axes,
  tint,
  say,
  onPick,
}: ShiftGridProps) => {
  const keysId = useId();
  const pickAt = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    onPick(
      gridPointAt(
        scale,
        (event.clientX - box.left) / box.width,
        (event.clientY - box.top) / box.height,
      ),
    );
  };
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = stepGridPoint(scale, point ?? { x: 0, y: 0 }, event.key);
    if (!next) return;
    event.preventDefault();
    onPick(next);
  };
  const at = point && gridPosition(scale, point);
  const from = earlier && gridPosition(scale, earlier);

  return (
    <TouchGuard>
      <div className={css.gridFrame}>
        <span className={css.axisTop} aria-hidden>
          {axes.top}
        </span>
        <span className={css.axisLeft} aria-hidden>
          {axes.left}
        </span>
        <div
          role="slider"
          tabIndex={0}
          aria-labelledby={labelledBy}
          aria-valuemin={scale.min}
          aria-valuemax={scale.max}
          aria-valuenow={point?.x}
          aria-valuetext={point ? say(point) : 'Not set'}
          aria-describedby={keysId}
          className={`${css.grid} ${css.tints[tint]}`}
          // One dot per cell, at the cell's centre, where `gridPosition` puts the point. The
          // tints under the dots fill the grid.
          style={{
            backgroundSize: `calc(100% / ${gridCells(scale)}) calc(100% / ${gridCells(scale)}), 100% 100%, 100% 100%`,
          }}
          onPointerDown={event => {
            event.currentTarget.setPointerCapture(event.pointerId);
            event.currentTarget.focus({ preventScroll: true, focusVisible: false });
            pickAt(event);
          }}
          onPointerMove={event => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) pickAt(event);
          }}
          onKeyDown={keyDown}
        >
          {from && (
            <span
              className={css.earlierMarker}
              style={{ left: `${from.left * 100}%`, top: `${from.top * 100}%` }}
            />
          )}
          {at && (
            <span
              className={css.marker}
              style={{ left: `${at.left * 100}%`, top: `${at.top * 100}%` }}
              {...DRAG_HANDLE}
            />
          )}
        </div>
        <span className={css.axisRight} aria-hidden>
          {axes.right}
        </span>
        <span className={css.axisBottom} aria-hidden>
          {axes.bottom}
        </span>
        {/* The axis names and colors show this; the keys are told only to assistive tech. */}
        <VisuallyHidden id={keysId}>{axes.keys}</VisuallyHidden>
      </div>
    </TouchGuard>
  );
};
