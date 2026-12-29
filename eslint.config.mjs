import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      // React Compiler is not enabled in next.config.ts; disable compiler-only rules
      // that false-positive on async Server Components (Date.now) and intentional state sync effects.
      "react-hooks/purity": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/preserve-manual-memoization": "off",
      "react-hooks/immutability": "off",
      "react-hooks/refs": "off",
    },
  },
  {
    ignores: ["src/generated/**", ".next/**", "node_modules/**", "scripts/**"],
  },
];

export default eslintConfig;
