import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { FORA_DO_BUILD } from './versao.ts';

/**
 * A impressão do que entra no build: `web/` menos o que fica fora dele, e `dados/`. O build grava a
 * sua em `dist/`, e os e2e só rodam se ela é a do código de agora: teste verde num build velho não prova nada.
 */
export const ARQUIVO_IMPRESSAO = 'impressao.json';
/** O que a máquina gera em `web/` (também no `.gitignore`). */
const GERADOS = ['dist', 'node_modules', 'test-results', 'playwright-report'];

function arquivos(dir: string, fora: readonly string[] = [], prefixo = ''): string[] {
  return readdirSync(join(dir, prefixo), { withFileTypes: true }).flatMap((e) => {
    const nome = prefixo + e.name;
    if (e.name.startsWith('.') || /\.(tmp|local)$/.test(e.name) || fora.includes(nome)) return [];
    return e.isDirectory() ? arquivos(dir, fora, `${nome}/`) : [nome];
  });
}

export function impressaoDoCodigo(dirWeb: string): string {
  const h = createHash('sha256');
  for (const [dir, fora] of [[dirWeb, [...FORA_DO_BUILD, ...GERADOS]], [resolve(dirWeb, '../dados'), []]] as const) {
    for (const nome of arquivos(dir, fora).sort()) h.update(`${nome}\0`).update(createHash('sha256').update(readFileSync(join(dir, nome))).digest());
    h.update('\n');
  }
  return h.digest('hex').slice(0, 16);
}

/** `erro`: o `dist/` não é deste código, e os e2e param; `aviso`: é, mas a versão saiu sem número. */
export function conferirBuild(dirWeb: string): { erro?: string; aviso?: string } {
  const dist = join(dirWeb, 'dist');
  if (!existsSync(join(dist, 'index.html'))) return { erro: 'sem build: rode `pnpm build` em web/ antes dos e2e' };
  const ler = (nome: string): Record<string, unknown> => {
    try { return JSON.parse(readFileSync(join(dist, nome), 'utf8')) as Record<string, unknown>; } catch { return {}; }
  };
  if (ler(ARQUIVO_IMPRESSAO).impressao !== impressaoDoCodigo(dirWeb)) {
    return { erro: 'build velho: web/ ou dados/ mudou depois dele, e os e2e testariam outro jogo. Rode `pnpm build` em web/' };
  }
  if (String(ler('version.json').versao ?? '.dev').endsWith('.dev')) {
    return { aviso: 'o build saiu sem número de versão (`.dev`), e 2 casos do smoke falham por isso. Em clone raso: `git fetch --unshallow origin main` e `pnpm build`' };
  }
  return {};
}
