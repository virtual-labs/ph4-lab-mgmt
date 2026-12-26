const js = require("@eslint/js");
const globals = require("globals");
require("eslint-plugin-only-warn");

module.exports = [
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.browser, ...globals.es2021 },
    },
  },
];
