import tseslint from "typescript-eslint";
export default [
  ...tseslint.configs.recommended,
  { rules: { "@typescript-eslint/no-non-null-assertion": "off" } },
];
