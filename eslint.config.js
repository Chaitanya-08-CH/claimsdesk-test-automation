import js from '@eslint/js';
import playwright from 'eslint-plugin-playwright';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'src/api/schema.d.ts',
      '.claimsdesk',
      'performance',
      'eslint.config.js',
      'site',
      'playwright-report',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  { languageOptions: { parserOptions: { project: './tsconfig.json' } } },
  // Playwright reads which fixtures a fixture needs from this pattern, even when it needs none.
  {
    files: ['src/fixtures/**'],
    rules: { 'no-empty-pattern': ['error', { allowObjectPatternsAsParameters: true }] },
  },
  { files: ['tests/unit/**'], rules: { '@typescript-eslint/no-floating-promises': 'off' } },
  {
    files: ['tests/**/*.spec.ts'],
    extends: [playwright.configs['flat/recommended']],
    rules: {
      'playwright/no-wait-for-timeout': 'error',
      'playwright/no-focused-test': 'error',
      'playwright/no-skipped-test': 'error',
      // Helpers that hold several assertions are named expect...
      'playwright/expect-expect': ['error', { assertFunctionPatterns: ['^expect'] }],
      // Tests made from tables choose their expectation from the row.
      'playwright/no-conditional-in-test': 'off',
      'playwright/no-conditional-expect': 'off',
    },
  },
);
