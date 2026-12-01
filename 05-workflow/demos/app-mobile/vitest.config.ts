import { defineConfig } from 'vitest/config';

/*
 * Unit tests on the business logic, and nothing else.
 *
 * No React Native renderer, and that is a decision rather than an omission. Mocking the
 * renderer proves that a mock behaves like a mock; what actually breaks on mobile, a
 * permission prompt, a keyboard covering a field, a crash on cold start, only exists on a
 * real runtime and belongs to the device run described in the Jenkinsfile.
 *
 * What IS unit tested is the part that is pure and that would be expensive to get wrong:
 * the check character, the prize table and the offline queue's state machine.
 */
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],

    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov'],
      reportsDirectory: 'reports/coverage',
      include: ['src/domaine/**/*.ts'],
      // A threshold the pipeline enforces. The domain is small and pure, so there is no
      // honest reason for it to be partially covered; the screens are excluded above
      // because covering them here would mean mocking the renderer.
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 85,
        statements: 90,
      },
    },
  },
});
