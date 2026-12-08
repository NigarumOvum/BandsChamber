import type { NextConfig } from "next";
import { AlphaTabWebPackPlugin } from "@coderline/alphatab-webpack";
import withPWAInit from "@ducanh2912/next-pwa";

const withPWA = withPWAInit({
  dest: "public",
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: true,
  reloadOnOnline: true,
  disable: process.env.NODE_ENV === "development",
  extendDefaultRuntimeCaching: true,
  workboxOptions: {
    importScripts: ["clear-api-cache.js"],
    disableDevLogs: true,
    runtimeCaching: [
      {
        urlPattern: ({ sameOrigin, url: { pathname } }) =>
          sameOrigin && pathname.startsWith("/api/"),
        method: "GET",
        handler: "NetworkOnly",
        options: { cacheName: "apis" },
      },
    ],
  },
});

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  // Tuner needs the mic; everything else stays locked down.
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

// Report-only first: watch the console for violations (liquid-glass inline
// styles, PayPal SDK, optional sample CDN) before flipping to an enforcing
// Content-Security-Policy header.
const cspReportOnly = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://www.paypal.com https://www.sandbox.paypal.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://www.paypal.com https://www.sandbox.paypal.com",
  "worker-src 'self' blob:",
  "frame-src 'self' https://www.paypal.com https://www.sandbox.paypal.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const nextConfig: NextConfig = {
  /* config options here */
  turbopack: {},
  webpack(config) {
    config.output.hashFunction = "sha256";
    config.plugins.push(
      new AlphaTabWebPackPlugin({
        // Static AlphaTab assets are versioned under public/alphatab. Avoid
        // re-emitting them from every Next compiler during Vercel builds.
        assetOutputDir: false,
      }),
    );
    return config;
  },
  // libSQL ships native bindings plus dynamic requires; keep it out of the bundle.
  serverExternalPackages: ["@libsql/client", "@libsql/kysely-libsql", "kysely", "libsql"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          ...securityHeaders,
          { key: "Content-Security-Policy-Report-Only", value: cspReportOnly },
        ],
      },
    ];
  },
};

export default withPWA(nextConfig);
