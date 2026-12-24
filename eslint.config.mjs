import tseslint from 'typescript-eslint';
import obsidianmd from 'eslint-plugin-obsidianmd';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/target/**',
      '**/dist/**',
      'apps/obsidian-plugin/src/wasm-pkg/*.js',
      'apps/obsidian-plugin/main.js',
      'main.js',
    ],
  },
  ...obsidianmd.configs.recommended.map((config) => ({
    ...config,
    files: ['apps/obsidian-plugin/src/**/*.ts'],
  })),
  {
    files: ['apps/obsidian-plugin/src/**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  ...tseslint.configs.recommended.map((config) => ({
    ...config,
    files: ['tests/**/*.ts'],
  })),
  {
    files: ['tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
);
