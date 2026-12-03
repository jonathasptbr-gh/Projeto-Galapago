import { defineConfig } from 'vite';
import { serviceWorkerVersionado } from './build/service_worker.js';

export default defineConfig({
  base: './',
  plugins: [serviceWorkerVersionado()],
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
