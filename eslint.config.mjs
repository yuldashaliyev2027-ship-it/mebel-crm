import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  { ignores: ["next-env.d.ts", ".next/**", "node_modules/**", "docs/**", "scripts/**", "ui-e2e-out/**"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // "_" bilan boshlangan nom — ataylab ishlatilmaydi (masalan, obyektdan maydonni chiqarib tashlash)
    rules: {
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_", ignoreRestSiblings: true }],
    },
  },
];
export default config;
