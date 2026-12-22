import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // The optimiser of next/image rewrites the file and can drop the AI label in its XMP metadata.
      "@next/next/no-img-element": "off",
    },
  },
  globalIgnores([".next/**", "next-env.d.ts", "lib/api/types.gen.ts", "playwright-report/**", "test-results/**"]),
]);
