import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Proof files (raw Twitch readings) at www.hypewar.fun/evidence/..., forwarded to the API like every other call.
  async rewrites() {
    return [{ source: '/evidence/:path*', destination: '/api/hw/evidence/:path*' }];
  },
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
