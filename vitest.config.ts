import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@tenanthub/database': path.resolve(__dirname, 'packages/database/src/index.ts'),
      '@tenanthub/authorization': path.resolve(__dirname, 'packages/authorization/src/index.ts'),
      '@tenanthub/contracts': path.resolve(__dirname, 'packages/contracts/src/index.ts'),
      jose: path.resolve(__dirname, 'apps/api/node_modules/jose'),
    },
  },
  test: {
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
