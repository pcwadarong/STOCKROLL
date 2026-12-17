import { onScale, type Scale } from '@/shared/lib/field-value';

/** Color temperatures the X-T50 and the GR III and IV offer: 2500–10000 K, 10 K apart (manuals). */
export const KELVIN: Scale = { min: 2500, max: 10000, step: 10 };

const KELVIN_TEXT = /^(\d+)\s*k$/i;

/**
 * What a stored white balance means to the picker: a listed setting, a color temperature, or text
 * it cannot show (kept as written).
 */
export type WhiteBalanceReading =
  | { kind: 'empty' }
  | { kind: 'preset'; value: string }
  | { kind: 'kelvin'; kelvin: number; usual: boolean }
  | { kind: 'other' };

/**
 * Reads a stored white balance. "5600K", "5600 K" and "5600k" are all color temperatures; the
 * number is shown and the text is left as it is until the number is edited.
 * @param text stored value
 * @param choices the settings the camera lists by name
 * @returns what kind of white balance it is
 */
export const readWhiteBalance = (
  text: string | undefined,
  choices: readonly string[],
): WhiteBalanceReading => {
  const trimmed = text?.trim() ?? '';
  if (!trimmed) return { kind: 'empty' };
  if (choices.includes(trimmed)) return { kind: 'preset', value: trimmed };
  const kelvin = trimmed.match(KELVIN_TEXT);
  if (kelvin) {
    const value = Number(kelvin[1]);
    return { kind: 'kelvin', kelvin: value, usual: onScale(value, KELVIN) };
  }
  return { kind: 'other' };
};

/**
 * Tells why a white balance is not one the picker can show.
 * @param text the white balance
 * @param choices the settings the camera lists by name
 * @returns the reason, or undefined when the picker can show it
 */
export const whiteBalanceMisfit = (text: string, choices: readonly string[]) => {
  const reading = readWhiteBalance(text, choices);
  if (reading.kind === 'other') return 'not a white balance the camera lists';
  if (reading.kind !== 'kelvin' || reading.usual) return undefined;
  return reading.kelvin < KELVIN.min || reading.kelvin > KELVIN.max
    ? `outside ${KELVIN.min} to ${KELVIN.max} K`
    : `not in ${KELVIN.step} K steps`;
};

/**
 * Writes a color temperature typed as digits the way white balance stores it.
 * @param digits what was typed in the Kelvin box
 * @returns "5600K", or empty when nothing was typed
 */
export const kelvinText = (digits: string) => {
  const number = digits.replace(/\D/g, '');
  return number ? `${Number(number)}K` : '';
};
