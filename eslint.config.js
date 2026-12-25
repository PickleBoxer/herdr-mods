import js from "@eslint/js";

export default [
  { ignores: [".agents/", "agent-tasks/mods/agent-tabs/", "**/*.d.ts"] },
  js.configs.recommended,
  { files: ["agent-tasks/tests/**"], languageOptions: { globals: { process: "readonly", URL: "readonly" } } },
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
];
