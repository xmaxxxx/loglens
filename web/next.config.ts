import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // On Vercel, vercel.json sends /api to the Python service. Elsewhere, use the local one.
  async rewrites() {
    if (process.env.VERCEL) return [];
    const api = process.env.LOGLENS_API_URL ?? "http://127.0.0.1:5000";
    return [{ source: "/api/:path*", destination: `${api}/api/:path*` }];
  },
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
