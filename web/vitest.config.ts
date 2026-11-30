import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // A janela de 80×80 e os testes de terreno/grama passam de 5 s quando o
    // suite roda em paralelo; 20 s cobre sem esconder travamento real.
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
