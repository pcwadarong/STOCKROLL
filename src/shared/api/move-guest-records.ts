import { callServer } from './collection';
import { countGuestRecords, dropGuestRecords, readGuestRecords } from './guest-store';
import { onAuthChange } from './session';

/** `occupied`: the account already has records of its own, so the user has to be asked first. */
export type MoveResult = { status: 'moved'; count: number } | { status: 'occupied' };

const listeners = new Set<() => void>();
let moving: Promise<MoveResult> | undefined;

const move = async (addToExisting: boolean): Promise<MoveResult> => {
  const records = readGuestRecords();
  const count = countGuestRecords();
  const { imported } = await callServer<{ imported: boolean }>('import', {
    method: 'POST',
    body: { records, addToExisting },
  });
  if (!imported) return { status: 'occupied' };
  // Only now: until the server has confirmed, this browser holds the one copy.
  dropGuestRecords(records);
  listeners.forEach(listener => listener());
  return { status: 'moved', count };
};

/**
 * Moves the records kept in this browser to the signed-in account, all of them or none. Repeating
 * it after a lost answer adds nothing twice: the server recognizes the records it already has.
 * @param addToExisting whether the user agreed to add them to an account that is not empty
 * @returns whether they were moved, and how many
 * @throws when signed out or the request fails; the records are then still in this browser
 */
export const moveGuestRecords = (addToExisting: boolean) => {
  moving ??= move(addToExisting).finally(() => {
    moving = undefined;
  });
  return moving;
};

/**
 * Runs a callback whenever everything read so far is out of date: the user signed in or out, or
 * this browser's records arrived in the account.
 * @param callback invoked after the change
 * @returns a function that stops listening
 */
export const onRecordsReplaced = (callback: () => void) => {
  const stop = onAuthChange(callback);
  listeners.add(callback);
  return () => {
    stop();
    listeners.delete(callback);
  };
};
