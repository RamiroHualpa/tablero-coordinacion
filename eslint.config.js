import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/dist-demo/**', '**/node_modules/**', '**/coverage/**', '.venv/**', '**/*.config.js', 'app/src/validadores/generados/*.js'],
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
  },
  {
    files: ['app/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['error', { allowConstantExport: true }],
    },
  },
  {
    // supabase-js entra solo por el adaptador de `app/src/datos/`: lo demás usa `ClienteDatos`.
    files: ['app/**/*.{ts,tsx}'],
    ignores: ['app/src/datos/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@supabase/*'],
              message: 'Usá ClienteDatos (app/src/datos/cliente.ts): supabase-js solo se importa dentro de app/src/datos/.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['contrato/**/*.ts', 'supabase/**/*.ts', '**/vite.config.ts'],
    languageOptions: { globals: globals.node },
  },
);
