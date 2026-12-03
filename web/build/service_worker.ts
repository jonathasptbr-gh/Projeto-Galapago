import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

/** Lista determinística do build pronto, incluindo dados/modelos públicos. */
function arquivos(dir: string, prefixo = ''): string[] {
  return readdirSync(join(dir, prefixo), { withFileTypes: true }).flatMap((entry) => {
    const nome = prefixo + entry.name;
    return entry.isDirectory() ? arquivos(dir, nome + '/') : [nome];
  }).sort();
}

/** O hash inclui bytes dos assets, não só o Git HEAD (também funciona local). */
export function carimbarServiceWorker(dir: string): string {
  const lista = arquivos(dir).filter((nome) => nome !== 'sw.js' && nome !== 'version.json');
  const modelo = readFileSync(join(dir, 'sw.js'), 'utf8');
  if (!modelo.includes('__GALAPAGO_BUILD__') || !modelo.includes('__GALAPAGO_PRECACHE__')) {
    throw new Error('Service worker sem os marcadores de build');
  }
  const hash = createHash('sha256').update(modelo);
  for (const nome of lista) hash.update(nome + '\0').update(readFileSync(join(dir, nome)));
  const revisao = hash.digest('hex').slice(0, 20);
  writeFileSync(join(dir, 'sw.js'), modelo
    .replace('__GALAPAGO_BUILD__', revisao)
    .replace('__GALAPAGO_PRECACHE__', JSON.stringify(lista)));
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
