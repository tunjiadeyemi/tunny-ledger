// @ts-check
const tseslint = require('typescript-eslint');
const importGroups = require('./eslint/import-groups');

/** @type {import('eslint').Linter.Config[]} */
module.exports = [
  {
    files: ['src/**/*.ts'],
    languageOptions: {
      parser: tseslint.parser,
    },
    plugins: {
      tunji: {
        rules: {
          'import-groups': importGroups,
        },
      },
    },
    rules: {
      'tunji/import-groups': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: String.raw`^\.{1,2}/(?:.+/)?(?:http|auth)(?:/|$)`,
              message:
                'Import http and auth through the @/ alias, for example @/core/http/ledger-api or @/core/auth/session-store.',
            },
          ],
        },
      ],
    },
  },
];
