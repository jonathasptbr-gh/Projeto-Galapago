import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { hashesDoPublico, serviceWorkerVersionado } from './build/service_worker.js';

const raiz = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig(({ command }) => ({
  base: './',
  plugins: [serviceWorkerVersionado()],
  // C-L4: o hash de cada arquivo de `public/` vai na URL (`src/arquivos.ts`).
  define: command === 'build' ? { __GALAPAGO_ARQUIVOS__: JSON.stringify(hashesDoPublico(raiz)) } : {},
  build: {
    target: 'es2022',
    sourcemap: false,
    rolldownOptions: {
      output: {
        // C-L4: o three num chunk próprio, que não muda entre deploys do jogo.
        codeSplitting: { groups: [{ name: 'three', test: /[\\/]node_modules[\\/](\.pnpm[\\/])?three[@\\/]/ }] },
      },
    },
  },
}));
