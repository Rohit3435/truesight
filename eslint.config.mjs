import nextVitals from "eslint-config-next/core-web-vitals";

// Next 16 ships a flat ESLint configuration; no legacy FlatCompat bridge is needed.
const eslintConfig = [
  ...nextVitals,
  { ignores: ["node_modules/**", ".next/**", "out/**", "build/**", "next-env.d.ts"] },
];

export default eslintConfig;
