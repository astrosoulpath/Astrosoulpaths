import { PRIVATE_PREFIXES, PRIVATE_ROBOTS } from './src/lib/seo';
import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname),
  },

  compress: true,

  poweredByHeader: false,

  reactStrictMode: true,

  images: {
    formats: [
      "image/avif",
      "image/webp",
    ],

    minimumCacheTTL: 60 * 60 * 24 * 30,

    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },

      {
        protocol: "http",
        hostname: "localhost",
      },
    ],
  },

  experimental: {
    // Bound prerender fan-out on small staging/build hosts; default follows CPU count.
    cpus: 2,
    optimizePackageImports: [
      "lucide-react",
    ],
  },

  async headers() {
    return [
      ...PRIVATE_PREFIXES.map(prefix => ({ source: `/${prefix}/:path*`, headers: [{ key: "X-Robots-Tag", value: PRIVATE_ROBOTS }] })),
      { source: "/health", headers: [{ key: "X-Robots-Tag", value: PRIVATE_ROBOTS }] },
      {
        source: "/(.*)",

        headers: [
          {
            key: "X-Frame-Options",
            value: "DENY",
          },

          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },

          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },

          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(self)",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
