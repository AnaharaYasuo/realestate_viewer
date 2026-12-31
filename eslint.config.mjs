import { createRequire } from "node:module";
import babelParser from "@babel/eslint-parser";

const require = createRequire(import.meta.url);
const loadRule = (id) => {
  const mod = require(`eslint-plugin-sonarjs/cjs/${id}/rule.js`);
  return mod.rule || mod.default || mod;
};

const sonarjsPlugin = {
  rules: {
    "cognitive-complexity": loadRule("S3776"),
    "no-nested-conditional": loadRule("S3358"),
    "no-collapsible-if": loadRule("S1066"),
    "no-duplicated-branches": loadRule("S1871"),
    "no-identical-functions": loadRule("S4144"),
    "no-all-duplicated-branches": loadRule("S3923"),
    "no-redundant-boolean": loadRule("S1125"),
  },
};

export default [
  {
    ignores: [".next/**", "node_modules/**", "dist/**", "tests/**"],
  },
  {
    files: ["**/*.{ts,tsx,js,jsx,mjs,cjs}"],
    languageOptions: {
      parser: babelParser,
      parserOptions: {
        requireConfigFile: false,
        ecmaVersion: "latest",
        sourceType: "module",
        babelOptions: {
          presets: ["@babel/preset-typescript", "@babel/preset-react"],
        },
      },
    },
    plugins: {
      sonarjs: sonarjsPlugin,
    },
    rules: {
      "sonarjs/cognitive-complexity": ["error", 15],
      "sonarjs/no-nested-conditional": "error",
      "sonarjs/no-collapsible-if": "error",
      "sonarjs/no-duplicated-branches": "error",
      "sonarjs/no-identical-functions": "error",
      "sonarjs/no-all-duplicated-branches": "error",
      "sonarjs/no-redundant-boolean": "error",
    },
  },
];
