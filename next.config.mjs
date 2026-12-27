
/**
 * MBY Studio — Next.js configuration
 *
 * Rôle :
 * - activer le mode strict React ;
 * - conserver des URL cohérentes avec une barre oblique finale ;
 * - préparer la navigation bilingue FR/EN.
 */

 /** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The validator loads pdf-lib from the packaged filesystem in a child process.
  outputFileTracingIncludes: {
    "/admin/api/infrastructure/invoices": [
      "./node_modules/pdf-lib/**",
      "./node_modules/@pdf-lib/**",
      "./node_modules/pako/**",
      "./node_modules/tslib/**",
      "./certificates/supabase-root-2021.crt",
    ],
  },
  trailingSlash: true,
  async headers() {
    // Preserve the existing public SEO behavior.
    const publicHeaders =
      process.env.VERCEL_ENV === "production"
        ? []
        : [
            {
              source: "/:path*",
              headers: [
                {
                  key: "X-Robots-Tag",
                  value: "noindex, follow",
                },
              ],
            },
          ];

    // ADM-UI.04 / D03.03-C05-E06-H01
    // Administrative routes must never be indexed.
    // Keep this specific rule after the general rule.
    return [
      ...publicHeaders,
      {
        source: "/admin/:path*",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow",
          },
        ],
      },
    ];
  },
  // T4.07.6 - Permanent redirect to French homepage.
  async redirects() {
    return [
      {
        source: "/",
        destination: "/fr/",
        permanent: true,
      },
      {source: "/projects/:slug/", destination: "/fr/projects/:slug/", permanent: true},
    ];
  },
};

export default nextConfig;
