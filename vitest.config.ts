import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react() as any],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/testing/setup.tsx'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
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
      '@': path.resolve(__dirname, './src'),
      '@cf-tracker/shared-types': path.resolve(__dirname, './node_modules/@cf-tracker/shared-types/src'),
    },
  },
});