import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'android/app/src/main/assets/public', '.claude']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: { ...globals.browser, __APP_VERSION__: 'readonly', __BUILD_SHA__: 'readonly' },
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      // `const { secret, ...rest } = row` is how we drop a field
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]', ignoreRestSiblings: true }],
    },
  },
  {
    // Cypress specs run in the browser with Mocha/Chai and Cypress globals;
    // config and scripts run in Node.
    files: ['cypress/**/*.js'],
    languageOptions: { globals: { ...globals.mocha, cy: 'readonly', Cypress: 'readonly', expect: 'readonly', assert: 'readonly' } },
  },
  {
    files: ['cypress.config.js', 'scripts/**/*.{js,mjs}', 'api/**/*.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // shadcn/ui files export cva variants, and contexts their hook, next to the component
    files: ['src/components/ui/**/*.jsx', 'src/contexts/**/*.jsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
])
