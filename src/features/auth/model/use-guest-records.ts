import { useSyncExternalStore } from 'react';

import { countGuestRecords, onGuestRecordsChange } from '@/shared/api/guest-store';

/**
 * Follows how many records are kept in this browser rather than in an account.
 * @returns the number of records, a recipe counting once however many versions it has
 */
export const useGuestRecordCount = () =>
  useSyncExternalStore(onGuestRecordsChange, countGuestRecords);

/**
 * Words a number of records.
 * @param count how many
 * @returns e.g. "1 record" or "5 records"
 */
export const recordCount = (count: number) => `${count} ${count === 1 ? 'record' : 'records'}`;
