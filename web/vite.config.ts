import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { dadosSemTextos } from './build/dados_sem_textos.js';
import { ARQUIVO_IMPRESSAO, impressaoDoCodigo } from './build/impressao.js';
import { hashesDoPublico, serviceWorkerVersionado } from './build/service_worker.js';
import { calcularVersao, ultimaEstavel, type Versao } from './build/versao.js';

const raiz = fileURLToPath(new URL('.', import.meta.url));

/** `dist/version.json` com a versão e a última estável, se houver (o CI acrescenta o SHA no carimbo), e a impressão do código, que os e2e conferem. */
function versaoNoBuild(v: Versao, estavel: string | null): Plugin {
  let impressao = '';
  return {
    name: 'galapago-versao',
    apply: 'build',
    // No começo: o que mudar durante o build fica de fora dele.
    buildStart() {
      impressao = impressaoDoCodigo(raiz);
    },
    writeBundle(opcoes) {
      const dir = resolve(opcoes.dir ?? 'dist');
      writeFileSync(join(dir, 'version.json'), JSON.stringify({ versao: v.versao, ...(estavel ? { estavel } : {}) }) + '\n');
      writeFileSync(join(dir, ARQUIVO_IMPRESSAO), JSON.stringify({ impressao }) + '\n');
    },
  };
}

export default defineConfig(({ command }) => {
  // Versão 0.S.P (build/versao.ts): só o build conta pelo git; o dev é `0.S.dev`.
  const versao = calcularVersao(raiz, command === 'build');
  const estavel = command === 'build' ? ultimaEstavel(raiz) : null;
  if (command === 'build') {
    console.log(`Galápago ${versao.versao}${versao.motivo ? ` (${versao.motivo})` : ''}`);
  }
  return {
    base: './',
    // O jogo importa JSON de `../dados`, fora da pasta do Vite: sem isto o
    // servidor de dev responde 403 e o `pnpm dev` não abre.
    server: { fs: { allow: [resolve(raiz, '..')] } },
    plugins: [dadosSemTextos(), serviceWorkerVersionado(), versaoNoBuild(versao, estavel)],
    worker: { plugins: () => [dadosSemTextos()] },
    define: {
      __GALAPAGO_VERSAO__: JSON.stringify(versao.versao),
      __GALAPAGO_ESTAVEL__: JSON.stringify(estavel),
      // C-L4: o hash de cada arquivo de `public/` vai na URL (`src/arquivos.ts`).
      ...(command === 'build' ? { __GALAPAGO_ARQUIVOS__: JSON.stringify(hashesDoPublico(raiz)) } : {}),
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      rolldownOptions: {
        output: {
          // C-L4: o three num chunk próprio, que não muda entre deploys do jogo.
          // O `fflate` fica fora: só o navegador sem `DecompressionStream` o executa (o service worker guarda a cópia).
          codeSplitting: { groups: [{ name: 'three', test: /[\\/]node_modules[\\/](\.pnpm[\\/])?three[@\\/](?!.*fflate)/ }] },
        },
      },
    },
  };
});
