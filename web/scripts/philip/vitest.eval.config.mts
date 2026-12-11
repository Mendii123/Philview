// Vitest config for the Philip evaluation HARNESS only (scripts/philip/harness/philipEval.eval.ts).
// `npm run test` never loads this file: the default suite matches *.test.ts and this harness is *.eval.ts.
// Launched by scripts/philip/eval-philip.mjs, which also prepares PHILIP_EVAL_CONFIG.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

const root = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  root,
  plugins: [tsconfigPaths({ root })],
  test: {
    environment: 'node',
    include: ['scripts/philip/harness/philipEval.eval.ts'],
    testTimeout: 24 * 60 * 60 * 1000,
    fileParallelism: false,
    watch: false,
  },
});
