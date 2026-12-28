const envHost = (() => {
  const raw = process.env.APP_URL?.trim();
  if (!raw) return [];
  try {
    return [new URL(raw).hostname];
  } catch {
    return [];
  }
})();

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  devIndicators: false,
  agentRules: false,
  experimental: {
    optimizePackageImports: ['lucide-react'],
    agentUpgrade: false,
    reactDebugChannel: false,
  },
  allowedDevOrigins: [
    '**.run.app',
    '*.run.app',
    '**.googleusercontent.com',
    '*.googleusercontent.com',
    'aistudio.google.com',
    'localhost',
    '127.0.0.1',
    ...envHost,
  ],
};

export default nextConfig;
