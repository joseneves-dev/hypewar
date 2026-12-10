'use client';
import { useMemo } from 'react';
import { useAnchorWallet, useConnection } from '@solana/wallet-adapter-react';
import type { PmAmmClient } from '@pm-amm/sdk';
import { signingClient } from './pmAmmLib';

export { quoteBuy } from './pmAmmLib';

/** pm-AMM client that signs with the connected wallet (null when no wallet). Loads the SDK with the page: for pages
 *  that need it at once (My picks). The bet slip uses useLazyPmAmm instead. */
export function usePmAmm(): PmAmmClient | null {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  return useMemo(() => (wallet ? signingClient(connection, wallet) : null), [connection, wallet]);
}
