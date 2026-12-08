import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["node_modules/", "dist/"] },
  js.configs.recommended,
  {
    files: ["**/*.mjs"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: globals.node,
    },
    rules: {
      // O stdout é o canal do protocolo MCP: console.log corrompe a conversa.
      "no-console": ["error", { allow: ["error"] }],
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      eqeqeq: "error",
      "prefer-const": "error",
    },
  },
  {
    // A CLI do assistente imprime no terminal de propósito; a regra acima existe por causa
    // do stdout do server MCP, que não é este caso.
    files: ["assistente/**/*.mjs"],
    rules: { "no-console": "off" },
  },
  {
    // Código que roda no navegador (interface web do assistente): globais de browser, não de Node.
    files: ["assistente/web/**/*.js"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: globals.browser },
    rules: {
      "no-console": ["error", { allow: ["error"] }],
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      eqeqeq: "error",
      "prefer-const": "error",
    },
  },
];
