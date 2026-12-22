import { readdirSync, readFileSync } from "node:fs";
import type { NextConfig } from "next";
import { releaseProblems } from "./lib/release.ts";

if (process.env.VERCEL_ENV === "production") {
  const pictures = readdirSync("public/hero").map((name) => ({ name, data: readFileSync(`public/hero/${name}`) }));
  const problems = releaseProblems(process.env, pictures);
  if (problems.length > 0) throw new Error(`This build must not go out:\n- ${problems.join("\n- ")}`);
}

const dev = process.env.NODE_ENV === "development";
const contentSecurityPolicy = [
  "default-src 'self'",
  // A nonce would make every page dynamic. React needs eval only while developing.
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "connect-src 'self'",
  "object-src 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join("; ");

const config: NextConfig = {
  poweredByHeader: false,
  typedRoutes: true,
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  async headers() {
    return [
      {
        // The API sends headers of its own, and on the host these would replace them.
        source: "/((?!api/v1/).*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  async rewrites() {
    const backend = process.env.BACKEND_URL || "http://127.0.0.1:8000";
    return {
      beforeFiles: [{ source: "/api/v1/:path*", destination: `${backend}/api/v1/:path*` }],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default config;
