// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Libraries banned in CLAUDE.md ("Banned"). Applies everywhere. */
const bannedLibraryPatterns = [
  {
    group: ['redux', 'redux-*', 'react-redux', '@reduxjs/*'],
    message: 'Redux is banned: use Zustand (ADR 0008).',
  },
  { group: ['mobx', 'mobx-*'], message: 'MobX is banned: use Zustand (ADR 0008).' },
  { group: ['next', 'next/*'], message: 'Next.js is banned: Finxo is a Vite SPA (ADR 0003).' },
  {
    group: ['moment', 'moment-*', 'dayjs', 'dayjs/*'],
    message: 'moment/dayjs are banned: use date-fns if needed.',
  },
  {
    group: ['lodash', 'lodash/*', 'lodash-es'],
    message: 'Full lodash is banned: use a native method.',
  },
  { group: ['axios'], message: 'axios is banned.' },
  { group: ['styled-components', '@emotion/*'], message: 'CSS-in-JS is banned: use Tailwind.' },
  {
    group: [
      'chart.js',
      'chart.js/*',
      'react-chartjs-2',
      'echarts',
      'echarts-*',
      '@nivo/*',
      'highcharts',
      'highcharts-*',
    ],
    message:
      'Other chart libraries are banned: Sankey = d3-sankey, time series = Recharts (ADR 0006).',
  },
];

/** Class components are banned (CLAUDE.md). */
const classComponentSelectors = ['ClassDeclaration', 'ClassExpression'].flatMap((node) => [
  {
    selector: `${node}[superClass.name=/^(Pure)?Component$/]`,
    message: 'Class components are banned: use function components.',
  },
  {
    selector: `${node}[superClass.property.name=/^(Pure)?Component$/]`,
    message: 'Class components are banned: use function components.',
  },
]);

/**
 * Engine boundary (CLAUDE.md, ADR 0005, ADR 0014): `src/engine/**` may import only
 * `./sibling`, `@/engine/...` and `@/schemas/...`. No npm packages, no other layers,
 * no `..` (cross-folder engine imports use the `@/engine/` alias).
 * These options replace the global no-restricted-imports options for engine files,
 * which is fine: the allowlist already blocks every banned library.
 */
const engineBoundaryMessage =
  'src/engine may import only ./sibling, @/engine/… and @/schemas/… (no React, DOM, Dexie, fetch or other packages).';
const engineParentImportPattern = {
  regex: '(?:^|/)\\.\\.(?:/|$)',
  message: `${engineBoundaryMessage} Use @/engine/… instead of "..".`,
};
const engineImportPatterns = [
  { regex: '^(?!\\./|@/(?:engine|schemas)(?:/|$))', message: engineBoundaryMessage },
  engineParentImportPattern,
];

const engineTestImportPatterns = [
  {
    regex: '^(?!\\./|@/(?:engine|schemas)(?:/|$)|(?:vitest|fast-check)$)',
    message: `${engineBoundaryMessage} Engine tests may also import vitest and fast-check.`,
  },
  engineParentImportPattern,
];

const engineSyntaxBans = [
  { selector: 'ImportExpression', message: 'Dynamic import() is not allowed in src/engine.' },
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=0]",
    message: 'The engine never reads the clock: pass the start month in.',
  },
  {
    selector: "CallExpression[callee.name='Date']",
    message: 'The engine never reads the clock: pass the start month in.',
  },
  {
    selector: "MemberExpression[object.name='Date'][property.name='now']",
    message: 'The engine never reads the clock: pass the start month in.',
  },
  {
    selector: "MemberExpression[object.name='Math'][property.name='random']",
    message: 'The engine never calls Math.random(): pass a seeded RNG in.',
  },
];

const engineGlobalBans = [
  'window',
  'document',
  'navigator',
  'self',
  'globalThis',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'caches',
  'crypto',
  'performance',
  'importScripts',
  'postMessage',
].map((name) => ({
  name,
  message: `\`${name}\` is not allowed in src/engine: the engine is pure (ADR 0005).`,
}));

export default defineConfig([
  globalIgnores([
    'dist',
    'dev-dist',
    'coverage',
    'playwright-report',
    'test-results',
    'blob-report',
  ]),

  {
    // `eslint-disable` and other inline config comments are not allowed (CLAUDE.md).
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: 'error',
      reportUnusedInlineConfigs: 'error',
    },
  },

  {
    files: ['**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },

  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-ignore': true, 'ts-expect-error': true, 'ts-nocheck': true, 'ts-check': false },
      ],
      'no-restricted-imports': ['error', { patterns: bannedLibraryPatterns }],
      'no-restricted-syntax': ['error', ...classComponentSelectors],
    },
  },

  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat['recommended-latest'], reactRefresh.configs.vite],
    languageOptions: { globals: globals.browser },
  },

  {
    files: ['src/engine/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: engineImportPatterns }],
      'no-restricted-syntax': ['error', ...engineSyntaxBans],
      'no-restricted-globals': ['error', ...engineGlobalBans],
    },
  },

  {
    // Engine tests may also import the test runner and fast-check. Every other engine ban still applies.
    files: ['src/engine/**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: engineTestImportPatterns }],
    },
  },

  {
    files: ['**/*.{ts,tsx,js}'],
    languageOptions: { globals: globals.node },
    ignores: ['src/**'],
  },

  prettier,
]);
