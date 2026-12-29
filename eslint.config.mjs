// ESLint (flat config) with Next.js' recommended rules, including React hooks and Core Web Vitals checks.
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  { ignores: [".next/**", ".netlify/**", "node_modules/**", "public/**", "scripts/**", "next-env.d.ts"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // src/components/Link.tsx switches off link pre-loading (it multiplied server calls ~30x); use it everywhere.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/components/Link.tsx"],
    rules: { "no-restricted-imports": ["error", { paths: [{ name: "next/link", message: 'Import Link from "@/components/Link" (no background pre-loading).' }] }] },
  },
];

export default config;
