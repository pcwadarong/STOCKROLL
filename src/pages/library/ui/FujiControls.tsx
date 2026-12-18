import {
  FUJI_WHITE_BALANCE_CHOICES,
  type GridPoint,
  readShift,
  shiftChanges,
  shiftLabel,
  shiftSummary,
  SYSTEMS,
  WB_SHIFT,
} from '@/entities/recipe';
import { scaleText } from '@/shared/lib/field-value';
import type { FieldControl, FieldControlProps } from '@/shared/ui/RecordForm';
import { SettingField, TextFallback, useTextFallback } from '@/shared/ui/SettingField';

import { earlierOf, SegmentPair, ShiftGrid, textOf, WhiteBalanceControl } from './CameraControls';

import * as css from './CameraControls.css';

const optionsOf = (key: string) =>
  SYSTEMS.fujifilm.fields.find(field => field.key === key)?.options ?? [];

const AXES = {
  top: 'B+',
  bottom: 'B−',
  left: 'R−',
  right: 'R+',
  keys: 'Left and right change red, up and down change blue.',
};

/** White balance shift: red across (more to the right) and blue up (more toward the top). */
const FujiWbShift = ({ values, onChange, notes, baseline }: FieldControlProps) => {
  const r = textOf(values, 'wbShiftR');
  const b = textOf(values, 'wbShiftB');
  const reading = readShift(r, b);
  const { asText, focusProps } = useTextFallback(reading.kind !== 'other');
  const point = reading.kind === 'value' ? reading.value : undefined;
  const filled = Boolean(r.trim() || b.trim());

  const pick = (next: GridPoint) => {
    for (const [key, value] of Object.entries(shiftChanges({ wbShiftR: r, wbShiftB: b }, next)))
      onChange(key, value);
  };
  const was = earlierOf(baseline, values, ['wbShiftR', 'wbShiftB'], shiftSummary);
  const before = was !== undefined ? readShift(baseline?.wbShiftR, baseline?.wbShiftB) : undefined;

  return (
    <SettingField
      label="WB shift"
      shown={asText ? undefined : shiftSummary(r, b)}
      filled={filled}
      was={was}
      onClear={() => {
        onChange('wbShiftR', '');
        onChange('wbShiftB', '');
      }}
      notes={notes}
    >
      {labelId =>
        asText ? (
          <div className={css.rows} {...focusProps}>
            {(
              [
                ['wbShiftR', 'R', r],
                ['wbShiftB', 'B', b],
              ] as const
            ).map(([key, axis, text]) => (
              <div key={key} className={css.row}>
                <span id={`${labelId}-${axis}`} className={css.rowLabel}>
                  {axis}
                </span>
                <TextFallback
                  labelledBy={`${labelId}-${axis}`}
                  value={text}
                  onChange={value => onChange(key, value)}
                  why={`Not on the grid: ${scaleText(WB_SHIFT)} in whole steps.`}
                />
              </div>
            ))}
          </div>
        ) : (
          <ShiftGrid
            labelledBy={labelId}
            scale={WB_SHIFT}
            point={point}
            earlier={before?.kind === 'value' ? before.value : undefined}
            axes={AXES}
            tint="redBlue"
            say={shiftLabel}
            onPick={pick}
          />
        )
      }
    </SettingField>
  );
};

/**
 * Fujifilm settings the camera shows as one item though the recipe stores them as separate
 * fields or as one field with two forms, for `RecordForm`'s `controls`.
 */
export const FUJI_CONTROLS: readonly FieldControl[] = [
  {
    keys: ['grainStrength', 'grainSize'],
    render: props => (
      <SegmentPair
        {...props}
        label="Grain effect"
        main={{ key: 'grainStrength', label: 'Strength', options: optionsOf('grainStrength') }}
        detail={{ key: 'grainSize', label: 'Size', options: optionsOf('grainSize') }}
      />
    ),
  },
  {
    keys: ['whiteBalance'],
    render: props => (
      <WhiteBalanceControl {...props} choices={FUJI_WHITE_BALANCE_CHOICES} kelvinAfter="Custom 3" />
    ),
  },
  { keys: ['wbShiftR', 'wbShiftB'], render: props => <FujiWbShift {...props} /> },
];
