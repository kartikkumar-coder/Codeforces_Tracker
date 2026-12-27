import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  plugins: [react() as any],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/testing/setup.tsx'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    // A single worker thread avoids a stalled child-process pool on Windows.
    pool: 'threads',
    css: { include: [/atmosphere\.css/] },
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'lcov'],
      exclude: [
        'node_modules/',
        'src/testing/**',
        'src/**/__tests__/**',
        'src/**/*.d.ts',
        'src/main.tsx',
        'src/vite-env.d.ts',
        '**/*.config.*',
      ],
    },
    deps: {
      optimizer: {
        web: {
          include: ['react', 'react-dom', '@testing-library/react', 'recharts'],
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(rootDir, './src'),
      '@cf-tracker/shared-types': path.resolve(rootDir, './node_modules/@cf-tracker/shared-types/src'),
    },
  },
});
