import { Snackbar, useSnackbarAdapter } from '@seed-design/react';
import { useCallback, useEffect, useRef } from 'react';

/**
 * Shows short messages at the bottom of the screen. Needs `Snackbar.RootProvider` above it.
 * @returns a function that shows a message; it stays the same between renders
 */
export const useNotice = () => {
  const adapter = useSnackbarAdapter();
  // The adapter changes whenever a snackbar opens or closes, which must not restart an effect.
  const snackbar = useRef(adapter);

  useEffect(() => {
    snackbar.current = adapter;
  }, [adapter]);

  return useCallback((message: string) => {
    snackbar.current.create({
      timeout: 6000,
      render: () => (
        <Snackbar.Root>
          <Snackbar.Content>
            <Snackbar.Message>{message}</Snackbar.Message>
          </Snackbar.Content>
          <Snackbar.HiddenCloseButton>Dismiss</Snackbar.HiddenCloseButton>
        </Snackbar.Root>
      ),
    });
  }, []);
};
