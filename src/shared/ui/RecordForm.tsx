import { Fragment, type ReactNode, useRef } from 'react';

import { Slider } from 'seed-design/ui/slider';
import { TextField, TextFieldInput, TextFieldTextarea } from 'seed-design/ui/text-field';

import {
  earlierValue,
  formatScaleValue,
  readOption,
  readScale,
  type Scale,
  scaleText,
} from '../lib/field-value';
import type { RecordField, RecordValues } from '../lib/record-field';

import { Segments } from './Options';
import { PickField } from './PickField';
import { type FieldNote, SettingField, TextFallback, useTextFallback } from './SettingField';
import { TouchGuard } from './TouchGuard';

import { labelTitle } from './label.css';
import * as css from './RecordForm.css';
import * as settingCss from './SettingField.css';

export type { FieldNote } from './SettingField';

/** What a control drawn for several fields at once is given. */
export type FieldControlProps = {
  values: RecordValues;
  onChange: (key: string, value: string) => void;
  /** Remarks for the fields it draws, already named by field where it draws more than one. */
  notes: readonly FieldNote[];
  /** The stored values the edit started from, to show what changed. */
  baseline?: Readonly<Record<string, string>>;
};

/**
 * One control that stands in for several consecutive fields of the form, such as a grid that sets
 * two values. It is drawn where the first of its fields would be.
 */
export type FieldControl = {
  keys: readonly string[];
  render: (props: FieldControlProps) => ReactNode;
};

type RecordFormProps = {
  fields: readonly RecordField[];
  values: RecordValues;
  onChange: (key: string, value: string) => void;
  /**
   * A remark per field key: `alert` under the field in red, for a value that needs a second look
   * before saving; `done` quietly beside the field's name, for one that was filled in for the
   * user.
   */
  notes?: Readonly<Record<string, FieldNote>>;
  /** Controls that draw several fields together, in place of the fields' own inputs. */
  controls?: readonly FieldControl[];
  /**
   * The stored values the edit started from. Each field this edit changed shows what it was.
   * Leave out when there is nothing to compare with, such as a new recipe.
   */
  baseline?: Readonly<Record<string, string>>;
  /**
   * Whether fields that are not required say "Optional". Turn off for a form where every field is
   * optional, where the tag on each one says nothing.
   */
  tagOptional?: boolean;
};

const textOf = (value: RecordValues[string]) =>
  value === null || value === undefined ? '' : String(value);

type PickedProps = {
  field: RecordField;
  value: string;
  onChange: (value: string) => void;
  notes: readonly FieldNote[];
  /** The stored text this edit replaced (empty when it was not set), or undefined if unchanged. */
  was?: string;
};

/** Writes an earlier value for reading; empty is "not set", not zero. */
const earlierText = (was: string | undefined, format: (text: string) => string = text => text) =>
  was === undefined ? undefined : was ? format(was) : 'not set';

/** A field picked from a few options side by side; other text stays text. */
const SegmentedField = ({ field, value, onChange, notes, was }: PickedProps) => {
  const options = field.options ?? [];
  const reading = readOption(
    value,
    options.map(option => option.value),
  );
  const { asText, focusProps } = useTextFallback(reading.kind !== 'other');
  return (
    <SettingField
      label={field.label}
      shown={asText ? undefined : value.trim()}
      filled={reading.kind !== 'empty'}
      was={earlierText(was)}
      onClear={() => onChange('')}
      notes={notes}
    >
      {labelId =>
        asText ? (
          <div {...focusProps}>
            <TextFallback
              labelledBy={labelId}
              value={value}
              onChange={onChange}
              why="Not one of the buttons."
            />
          </div>
        ) : (
          <Segments
            label={field.label}
            value={reading.kind === 'value' ? reading.value : ''}
            options={options}
            onChange={onChange}
          />
        )
      }
    </SettingField>
  );
};

type ScaleSliderProps = {
  label: string;
  scale: Scale;
  value: string;
  onChange: (value: string) => void;
};

/**
 * A slider over a scale that can also be "not set". Unset, the thumb rests faded at zero and the
 * filled track is hidden; a tap, a drag or an arrow key sets it.
 */
const ScaleSlider = ({ label, scale, value, onChange }: ScaleSliderProps) => {
  // Whether the slider reported a value during the current press. A drag's last value can land
  // after the release, while this render still reads as unset.
  const reported = useRef(false);
  const reading = readScale(value, scale);
  const unset = reading.kind !== 'value';
  const rest = Math.min(scale.max, Math.max(scale.min, 0));
  const format = (number: number) => formatScaleValue(number, scale);
  const write = (number: number | undefined) => {
    if (number !== undefined) onChange(format(number));
  };
  const marks = [...new Set([scale.min, rest, scale.max])];
  // Every stop between the ends, so it shows that the thumb snaps to steps.
  const stops = Array.from(
    { length: Math.round((scale.max - scale.min) / scale.step) - 1 },
    (_, index) => scale.min + (index + 1) * scale.step,
  );
  return (
    <div
      data-unset={unset || undefined}
      // A tap on the faded thumb changes nothing, so the slider reports nothing; the tap itself
      // says the resting value was meant. A tap anywhere else on the track reports a change.
      onPointerDown={() => {
        reported.current = false;
      }}
      onPointerUp={event => {
        if (unset && !reported.current && (event.target as Element).closest('[role="slider"]'))
          write(rest);
      }}
    >
      <Slider
        min={scale.min}
        max={scale.max}
        step={scale.step}
        values={[reading.kind === 'value' ? reading.value : rest]}
        onValuesChange={([next]) => {
          reported.current = true;
          write(next);
        }}
        hideRange={unset}
        ticks={stops}
        tickWeight="thick"
        markers={marks.map(mark => ({ value: mark, label: format(mark) }))}
        getAriaLabel={() => label}
        getAriaValuetext={number => (unset ? 'Not set' : format(number))}
        getValueIndicatorLabel={({ value: number }) => format(number)}
      />
    </div>
  );
};

/** A numeric field set with a slider; a value the slider does not have stays text. */
const ScaleField = ({ field, value, onChange, notes, was }: PickedProps) => {
  const scale = field.scale!;
  const reading = readScale(value, scale);
  const { asText, focusProps } = useTextFallback(reading.kind !== 'other');
  return (
    <SettingField
      label={field.label}
      shown={
        asText ? undefined : reading.kind === 'value' ? formatScaleValue(reading.value, scale) : ''
      }
      filled={reading.kind !== 'empty'}
      was={earlierText(was, text => {
        const earlier = readScale(text, scale);
        return earlier.kind === 'value' ? formatScaleValue(earlier.value, scale) : text;
      })}
      onClear={() => onChange('')}
      notes={notes}
    >
      {labelId =>
        asText ? (
          <div {...focusProps}>
            <TextFallback
              labelledBy={labelId}
              value={value}
              onChange={onChange}
              why={`Not on the slider: ${scaleText(scale)} in ${scale.step === 1 ? 'whole' : scale.step} steps.`}
            />
          </div>
        ) : (
          <TouchGuard>
            <ScaleSlider label={field.label} scale={scale} value={value} onChange={onChange} />
          </TouchGuard>
        )
      }
    </SettingField>
  );
};

/**
 * Renders one input per field definition, with a heading above each group of fields.
 * Holds no state of its own.
 * @param props field definitions, current values, a change handler, optional per-field notes and
 *   optional controls that draw several fields together
 */
export const RecordForm = ({
  fields,
  values,
  onChange,
  notes,
  controls = [],
  baseline,
  tagOptional = true,
}: RecordFormProps) => (
  <div className={css.root}>
    {fields.map((field, index) => {
      const text = textOf(values[field.key]);
      // A heading opens each run of fields that share a group.
      const startsGroup = field.group !== undefined && field.group !== fields[index - 1]?.group;
      const heading = startsGroup && (
        <h4 className={`${labelTitle} ${css.heading}`}>{field.group}</h4>
      );
      const note = notes?.[field.key];
      const change = (next: string) => onChange(field.key, next);
      const was = earlierValue(baseline, field.key, text);

      const shared = controls.find(control => control.keys.includes(field.key));
      if (shared) {
        if (shared.keys[0] !== field.key)
          return heading && <Fragment key={field.key}>{heading}</Fragment>;
        // Where one control sets several fields, each remark says which field it is about.
        const named = shared.keys.flatMap(key => {
          const remark = notes?.[key];
          if (!remark) return [];
          const name = fields.find(item => item.key === key)?.label ?? key;
          // Where a value came from is said once for the control, so it needs no name.
          const named = shared.keys.length > 1 && remark.tone === 'alert';
          return [named ? { ...remark, text: `${name}: ${remark.text}` } : remark];
        });
        return (
          <Fragment key={field.key}>
            {heading}
            {shared.render({ values, onChange, notes: named, baseline })}
          </Fragment>
        );
      }

      if (field.type === 'segmented' || field.type === 'scale') {
        const Picked = field.type === 'segmented' ? SegmentedField : ScaleField;
        return (
          <Fragment key={field.key}>
            {heading}
            <Picked
              field={field}
              value={text}
              onChange={change}
              notes={note ? [note] : []}
              was={was}
            />
          </Fragment>
        );
      }

      // Beside the name: where the value came from, or else whether the field may stay empty.
      const indicator =
        note?.tone === 'done' ? note.text : field.required || !tagOptional ? undefined : 'Optional';
      const control =
        field.type === 'select' ? (
          <PickField
            label={field.label}
            indicator={indicator}
            description={field.hint}
            value={text}
            options={field.options ?? []}
            onChange={change}
          />
        ) : (
          <TextField
            label={field.label}
            indicator={indicator}
            description={field.hint}
            value={text}
            onValueChange={({ value: next }) => change(next)}
          >
            {field.type === 'multiline' ? (
              <TextFieldTextarea placeholder={field.placeholder} autoresize />
            ) : (
              <TextFieldInput
                placeholder={field.placeholder}
                inputMode={field.type === 'number' ? 'numeric' : undefined}
              />
            )}
          </TextField>
        );

      const below = [
        was !== undefined && (
          <p key="was" className={settingCss.wasLine}>
            Was {earlierText(was)}
          </p>
        ),
        note?.tone === 'alert' && (
          <p key="note" className={css.note}>
            {note.text}
          </p>
        ),
      ].filter(Boolean);

      return (
        <Fragment key={field.key}>
          {heading}
          {below.length > 0 ? (
            <div className={css.flagged}>
              {control}
              {below}
            </div>
          ) : (
            control
          )}
        </Fragment>
      );
    })}
  </div>
);
