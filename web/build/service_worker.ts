import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

/**
 * C-L4 — o que só uma qualidade usa fica FORA do precache obrigatório: a
 * página pede quando precisa (com `?v=<hash>`) e o service worker guarda a
 * cópia conferida. Na qualidade baixa a copa T3 nunca é baixada.
 */
export const SOB_DEMANDA: readonly string[] = [
  'data/flora_t3.bin',
  // Fim das copas de reserva: a copa em cartões é só da baixa.
  'data/flora_estilo_copas.json',
  // AU1: os sons baixam depois da abertura, um por vez (`audio/som_jogo.ts`).
  ...['passo_grama', 'passo_pedra', 'passo_folhas', 'passo_neve', 'passo_agua', 'comer', 'gole', 'respiracao', 'ganido',
    'vento', 'passaros', 'insetos', 'rio', 'chuva', 'fogo', 'passo_terra', 'ofego', 'sapo', 'mergulho', 'vento_pulo', 'trovao',
    // SM1: os sons de antes, baixados só por quem abre o TESTAR SONS.
    'vento_antigo', 'rio_antigo', 'fogo_antigo', 'passo_folhas_antigo', 'passo_agua_antigo', 'gole_antigo'].map((n) => `audio/${n}.ogg`),
];

/** Fora da lista do SW (rede sempre): o próprio script, o carimbo do CI, a impressão do código e o crédito dos sons, que o jogo não lê. */
const FORA = new Set(['sw.js', 'version.json', 'impressao.json', 'audio/CREDITOS.md']);

/** Lista determinística do diretório, incluindo dados/modelos públicos. */
function arquivos(dir: string, prefixo = ''): string[] {
  return readdirSync(join(dir, prefixo), { withFileTypes: true }).flatMap((entry) => {
    const nome = prefixo + entry.name;
    return entry.isDirectory() ? arquivos(dir, nome + '/') : [nome];
  }).sort();
}

/** O hash de conteúdo de um arquivo (o mesmo no build, na URL e no SW). */
export function hashDoConteudo(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex').slice(0, 16);
}

/** `caminho → hash` de cada arquivo do diretório (sem os de `FORA`). */
export function hashesDosArquivos(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(dir)) return out;
  for (const nome of arquivos(dir)) if (!FORA.has(nome)) out[nome] = hashDoConteudo(readFileSync(join(dir, nome)));
  return out;
}

/**
 * Preenche os marcadores do `sw.js` do build: a revisão (muda quando código
 * OU assets mudam, e é o que faz o navegador instalar a versão nova), o mapa
 * `caminho → hash` e a lista do que é sob demanda. O worker baixa só os
 * arquivos cujo hash ainda não está no cache.
 */
export function carimbarServiceWorker(dir: string): string {
  const mapa = hashesDosArquivos(dir);
  const modelo = readFileSync(join(dir, 'sw.js'), 'utf8');
  if (!modelo.includes('__GALAPAGO_BUILD__') || !modelo.includes('__GALAPAGO_PRECACHE__') || !modelo.includes('__GALAPAGO_SOB_DEMANDA__')) {
    throw new Error('Service worker sem os marcadores de build');
  }
  const hash = createHash('sha256').update(modelo);
  for (const [nome, h] of Object.entries(mapa)) hash.update(nome + '\0' + h + '\0');
  const revisao = hash.digest('hex').slice(0, 20);
  const sobDemanda = SOB_DEMANDA.filter((nome) => nome in mapa);
  writeFileSync(join(dir, 'sw.js'), modelo
    .replace('__GALAPAGO_BUILD__', revisao)
    .replace('__GALAPAGO_PRECACHE__', JSON.stringify(mapa))
    .replace('__GALAPAGO_SOB_DEMANDA__', JSON.stringify(sobDemanda)));
  return revisao;
}

export function serviceWorkerVersionado(): Plugin {
  return {
    name: 'galapago-service-worker-versionado',
    apply: 'build',
    writeBundle(opcoes) {
      carimbarServiceWorker(resolve(opcoes.dir ?? 'dist'));
    },
  };
}

/**
 * Os hashes dos arquivos de `public/` (dados, modelo, ícones) para o código:
 * `urlDoArquivo` põe `?v=<hash>` na URL, e a página de uma versão nunca recebe
 * o dado de outra (o SW guarda cada conteúdo pela sua chave).
 */
export function hashesDoPublico(raiz: string): Record<string, string> {
  return hashesDosArquivos(join(raiz, 'public'));
}
