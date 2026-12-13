import js from "@eslint/js";
import globals from "globals";

export default [
  js.configs.recommended,
  {
    files: ["js/**/*.js"],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "module",
      // MapLibre GL loads as a classic script and sets a global.
      globals: { ...globals.browser, maplibregl: "readonly" },
    },
  },
];
