import { defineConfig } from 'vitest/config';

// Bench de tempo (L16): fora do gate, um worker só, para o cronômetro não
// medir a carga do suite paralelo. Rodar com `tools/bench.sh`.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['bench/**/*.test.ts'],
    maxWorkers: 1,
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
