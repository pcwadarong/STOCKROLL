import {
  compensationLabel,
  compensationText,
  type GridPoint,
  readCompensation,
  RICOH_WHITE_BALANCES,
  SYSTEMS,
  WB_COMPENSATION,
} from '@/entities/recipe';
import { readOption } from '@/shared/lib/field-value';
import { PickField } from '@/shared/ui/PickField';
import type { FieldControl, FieldControlProps } from '@/shared/ui/RecordForm';
import { SettingField, TextFallback, useTextFallback } from '@/shared/ui/SettingField';

import { earlierOf, SegmentPair, ShiftGrid, textOf, WhiteBalanceControl } from './CameraControls';

const optionsOf = (key: string) =>
  SYSTEMS.ricoh.fields.find(field => field.key === key)?.options ?? [];

const LOOKS = optionsOf('simulation');
const LOOK_NAMES = LOOKS.map(option => option.value);

/**
 * Image Control from the camera's list. A look the list does not have stays text: this used to
 * be a typed field, and the GR IV Monochrome has looks of its own.
 */
const RicohLook = ({ values, onChange, notes, baseline }: FieldControlProps) => {
  const value = textOf(values, 'simulation');
  const reading = readOption(value, LOOK_NAMES);
  const { asText, focusProps } = useTextFallback(reading.kind !== 'other');
  const set = (next: string) => onChange('simulation', next);
  return (
    <SettingField
      label="Image control"
      shown={asText ? undefined : value.trim()}
      filled={reading.kind !== 'empty'}
      was={earlierOf(baseline, values, ['simulation'], earlier => earlier)}
      onClear={() => set('')}
      notes={notes}
    >
      {labelId =>
        asText ? (
          <div {...focusProps}>
            <TextFallback
              labelledBy={labelId}
              value={value}
              onChange={set}
              why="Not on the GR III or GR IV list."
            />
          </div>
        ) : (
          <PickField
            label="Image control"
            hideLabel
            value={reading.kind === 'value' ? reading.value : ''}
            options={LOOKS}
            onChange={set}
          />
        )
      }
    </SettingField>
  );
};

const AXES = {
  top: 'G',
  bottom: 'M',
  left: 'B',
  right: 'A',
  keys: 'Left and right change blue and amber, up and down change green and magenta.',
};

/** White balance fine adjustment: blue to amber across, magenta to green up, as on the camera. */
const RicohWbCompensation = ({ values, onChange, notes, baseline }: FieldControlProps) => {
  const value = textOf(values, 'wbCompensation');
  const reading = readCompensation(value);
  const { asText, focusProps } = useTextFallback(reading.kind !== 'other');
  const point = reading.kind === 'value' ? reading.value : undefined;
  const was = earlierOf(baseline, values, ['wbCompensation'], earlier => earlier);
  const before = was === undefined ? undefined : readCompensation(baseline?.wbCompensation);
  const set = (next: string) => onChange('wbCompensation', next);
  const pick = (next: GridPoint) => {
    // Landing where it already is keeps the text exactly as stored.
    if (point?.x !== next.x || point?.y !== next.y) set(compensationText(next));
  };
  return (
    <SettingField
      label="WB compensation"
      shown={asText ? undefined : point ? compensationText(point) : ''}
      filled={reading.kind !== 'empty'}
      was={was}
      onClear={() => set('')}
      notes={notes}
    >
      {labelId =>
        asText ? (
          <div {...focusProps}>
            <TextFallback
              labelledBy={labelId}
              value={value}
              onChange={set}
              why={`Not on the grid. Write it like A:2 G:1, up to ${WB_COMPENSATION.max} each way.`}
            />
          </div>
        ) : (
          <ShiftGrid
            labelledBy={labelId}
            scale={WB_COMPENSATION}
            point={point}
            earlier={before?.kind === 'value' ? before.value : undefined}
            axes={AXES}
            tint="amberGreen"
            say={compensationLabel}
            onPick={pick}
          />
        )
      }
    </SettingField>
  );
};

/** Ricoh settings the camera shows as a list, a grid or one item, for `RecordForm`'s `controls`. */
export const RICOH_CONTROLS: readonly FieldControl[] = [
  { keys: ['simulation'], render: props => <RicohLook {...props} /> },
  {
    keys: ['grainEffect', 'grainSize'],
    render: props => (
      <SegmentPair
        {...props}
        label="Grain effect"
        main={{ key: 'grainEffect', label: 'Strength', options: optionsOf('grainEffect') }}
        detail={{ key: 'grainSize', label: 'Size (GR IV)', options: optionsOf('grainSize') }}
      />
    ),
  },
  {
    keys: ['whiteBalance'],
    render: props => (
      <WhiteBalanceControl
        {...props}
        choices={RICOH_WHITE_BALANCES}
        kelvinAfter="Manual White Balance"
      />
    ),
  },
  { keys: ['wbCompensation'], render: props => <RicohWbCompensation {...props} /> },
];
