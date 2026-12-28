import js from "@eslint/js";

export default [
  { ignores: [".agents/", "agent-tasks/mods/agent-tabs/", "**/*.d.ts"] },
  js.configs.recommended,
  { files: ["*/tests/**"], languageOptions: { globals: { process: "readonly", URL: "readonly" } } },
  // Named in full, because ESLint skips a file without an extension when only a wildcard matches it.
  { files: ["*/mods/*/bin/agent-schedule", "*/mods/*/bin/*.js"], languageOptions: { globals: { console: "readonly", process: "readonly" } } },
  {
    rules: {
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-restricted-syntax": ["error", {
        selector: "Program > :not(ImportDeclaration) ~ ImportDeclaration",
        message: "Put imports first.",
      }],
      "no-use-before-define": ["error", { functions: false }],
    },
  },
  // Not in the tests, because their rows of made-up data read better on one line.
  { files: ["*/mods/**"], rules: { "max-len": ["error", { code: 140 }] } },
];
