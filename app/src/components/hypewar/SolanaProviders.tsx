'use client';
/* Solana connection + wallet context. Wallets (Phantom, Solflare, Backpack…) are
   discovered via Wallet Standard, so no wallet list is bundled. Devnet only. */
import { useMemo, type ReactNode } from 'react';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import '../../styles/wallet-adapter.css'; // the package's styles minus their Google Fonts import
import { RPC_URL } from '../../hypewar/config';
import { GuestWalletAdapter } from '../../hypewar/guestWallet';
import { GuestAutoFund } from '../../hypewar/usePlayNow';

export function SolanaProviders({ children }: { children: ReactNode }) {
  // Wallet Standard wallets are discovered automatically; the guest wallet is our own (devnet test key).
  const wallets = useMemo(() => [new GuestWalletAdapter()], []);
  return (
    <ConnectionProvider endpoint={RPC_URL} config={{ commitment: 'confirmed' }}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider><GuestAutoFund />{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
