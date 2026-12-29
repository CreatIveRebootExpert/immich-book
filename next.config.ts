import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["sharp", "playwright", "fontkit", "@prisma/client"],
  poweredByHeader: false,
  outputFileTracingExcludes: { "/*": ["./data/**", "./tests/**", "./docs/**", "./.env*"] },
  // Playwright liest browsers.json erst zur Laufzeit, die Abhängigkeitsanalyse findet sie nicht
  outputFileTracingIncludes: {
    "/api/projects/[[]id[]]/exports": ["./node_modules/playwright-core/**/*"],
    "/api/mcp": ["./node_modules/playwright-core/**/*"],
    "/api/projects/[[]id[]]/preview/[[]sheet[]]": ["./node_modules/playwright-core/**/*"],
  },
  devIndicators: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
