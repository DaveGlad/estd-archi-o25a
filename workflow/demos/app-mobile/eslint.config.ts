import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

/*
 * Flat configuration, in TypeScript, like every other configuration file in the agency's
 * projects. The type checked preset is the one that matters here: without a program, the
 * linter cannot see that an awaited value is not a promise or that a `catch` swallows an
 * error, and those are the defects that reach a device.
 */
export default defineConfig(
  {
    ignores: ['node_modules/**', 'reports/**', 'android/**', 'ios/**', '.expo/**'],
  },

  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,

  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // A floating promise in the offline queue means a code that was never sent and a
      // screen that says it was. Error, not warning.
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',

      // `any` would defeat the point of type checking the one module that decides whether
      // a customer's code is valid.
      '@typescript-eslint/no-explicit-any': 'error',

      // An unused argument prefixed with an underscore is deliberate; anything else is a
      // leftover.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },

  {
    // Tests reach into shapes on purpose, and a type assertion there is a statement about
    // the test rather than a hole in the domain.
    files: ['tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
);
