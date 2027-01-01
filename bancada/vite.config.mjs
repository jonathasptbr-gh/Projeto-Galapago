import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const jogo = process.env.JOGO; // .../web
const req = createRequire('/home/user/Projeto-Galapago/web/package.json');
export default {
  root: import.meta.dirname, base: './', publicDir: resolve(jogo, 'public'), cacheDir: resolve(import.meta.dirname, 'cache_' + process.env.NOME),
  resolve: { alias: [{ find: '@jogo', replacement: resolve(jogo, 'src') }, { find: '@dados', replacement: resolve(jogo, '../dados') }, { find: /^three$/, replacement: '/home/user/Projeto-Galapago/web/node_modules/three/build/three.module.js' }] },
  define: { __GALAPAGO_VERSAO__: '"x"', __GALAPAGO_ESTAVEL__: 'null' },
  build: { outDir: resolve(import.meta.dirname, 'dist_' + process.env.NOME), emptyOutDir: true, target: 'es2022', minify: false },
  logLevel: 'warn',
};
