// @ts-check
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import jsxA11y from 'eslint-plugin-jsx-a11y-x';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      'playwright-report/**',
      'test-results/**',
      'apps/api/src/db/migrations/**',
      // Identity kit, kept as delivered (the app has its own adapted copy of the logo).
      'brand/**',
      // Plain browser script loaded before React (kept ES5 for the earliest possible paint).
      'apps/web/public/**',
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ['*.config.js'],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      // `onClick={() => setX(1)}` is idiomatic React; braces there would only add noise.
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      // Fastify plugins and route handlers are async by contract even when they do not await.
      '@typescript-eslint/require-await': 'off',
      eqeqeq: ['error', 'always'],
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },

  // The service worker is type-checked against the WebWorker lib, in its own tsconfig.
  {
    files: ['apps/web/src/sw.ts'],
    languageOptions: {
      parserOptions: { projectService: false, project: './apps/web/tsconfig.sw.json' },
    },
  },

  // Plain JS files (this config) are not part of any tsconfig: lint them without type info.
  {
    files: ['**/*.{js,mjs}'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { parserOptions: { projectService: false } },
  },

  // n8n Code node bodies: scripts with a top-level `return` and n8n's globals.
  {
    files: ['infra/n8n/code/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      parserOptions: { ecmaFeatures: { globalReturn: true } },
      globals: {
        $input: 'readonly',
        $: 'readonly',
        $now: 'readonly',
        // Replaced by build-workflow.mjs.
        __DOCUMENTI__: 'readonly',
        __CHAT_ID__: 'readonly',
      },
    },
  },

  // Runs inside the Scriptable app on the iPhone.
  {
    files: ['infra/iphone-widget/qg-widget.js'],
    languageOptions: {
      globals: Object.fromEntries(
        [
          'Alert',
          'args',
          'Color',
          'config',
          'Device',
          'DrawContext',
          'FileManager',
          'Font',
          'Keychain',
          'LinearGradient',
          'ListWidget',
          'Photos',
          'Point',
          'Rect',
          'Request',
          'Script',
          'Size',
        ].map((name) => [name, 'readonly']),
      ),
    },
  },

  // Backend, scripts and tooling configs run on Node.
  {
    files: [
      'apps/api/**/*.ts',
      'e2e/**/*.ts',
      'scripts/**/*.mjs',
      'infra/**/*.mjs',
      '*.config.{js,ts}',
      'apps/*/*.config.ts',
    ],
    languageOptions: { globals: globals.node },
  },
  // The CLI prints to the terminal by design.
  {
    files: [
      'apps/api/src/cli.ts',
      'apps/api/scripts/**/*.ts',
      'scripts/**/*.mjs',
      'infra/**/*.mjs',
    ],
    rules: { 'no-console': 'off' },
  },

  // Frontend: React hooks rules, accessibility, fast-refresh safety.
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-refresh': reactRefresh },
    extends: [reactHooks.configs.flat.recommended, jsxA11y.configs.recommended],
    rules: {
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  // shadcn/ui components are vendored as generated; they export variants next to components.
  {
    files: ['apps/web/src/components/ui/**/*.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },

  // Tests may use non-null assertions on values they just checked.
  {
    files: ['**/*.test.{ts,tsx}', '**/test/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
    },
  },

  // Must stay last: turns off formatting rules that would fight Prettier.
  prettier,
);
