/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // postgres.js использует нативные net/tls — не даём webpack бандлить его в RSC
    serverComponentsExternalPackages: ['postgres', 'bcryptjs'],
  },
};

export default nextConfig;
