// @ts-check
const tseslint = require('typescript-eslint');

/** @type {import('eslint').Linter.Config[]} */
module.exports = [
  {
    files: ['src/**/*.ts'],
    languageOptions: {
      parser: tseslint.parser,
    },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: String.raw`^\.{1,2}/(?:.+/)?(?:http|auth)(?:/|$)`,
              message:
                'Import http and auth through the @/ alias, for example @/http/ledger-api or @/auth/session-store.',
            },
          ],
        },
      ],
    },
  },
];
