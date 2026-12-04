import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Solana libs (Anchor's NodeWallet path) reference Node built-ins that are never
  // called in the browser — stub them out of the client bundle.
  webpack(config, { isServer }) {
    if (!isServer) {
      config.resolve.fallback = { ...(config.resolve.fallback ?? {}), fs: false, path: false, os: false, crypto: false };
    }
    return config;
  },
};

export default nextConfig;
