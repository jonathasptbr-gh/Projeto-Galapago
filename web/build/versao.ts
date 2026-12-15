import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Versão do jogo no modelo alfa `0.S.P` (operador, 2026-12-15):
 * - S (série, mudança grande) vem de `web/versao.json`, editado à mão quando o
 *   operador decide subir a série;
 * - P (correções e incrementos) é contado pelo git: commits que tocam `web/`
 *   desde o último commit que mudou `web/versao.json`. Commit só de docs não
 *   muda a versão, porque o jogo publicado é o mesmo.
 * Fora do git (ou sem histórico suficiente) e no servidor de dev: `0.S.dev`.
 */
export const ARQUIVO_SERIE = 'versao.json';
export const PATCH_MAXIMO = 999;

export interface Versao {
  versao: string;
  serie: number;
  /** `null` quando não deu para contar (dev, fora do git, clone raso demais). */
  patch: number | null;
  /** Por que caiu em `.dev`, para o log do build. */
  motivo?: string;
}

export function lerSerie(dirWeb: string): number {
  const dados = JSON.parse(readFileSync(join(dirWeb, ARQUIVO_SERIE), 'utf8')) as { serie?: unknown };
  const serie = dados.serie;
  if (typeof serie !== 'number' || !Number.isInteger(serie) || serie < 1) {
    throw new Error(`${ARQUIVO_SERIE}: "serie" precisa ser inteiro ≥ 1 (veio ${JSON.stringify(serie)})`);
  }
  return serie;
}

export function formatarVersao(serie: number, patch: number | null): string {
  if (patch === null) return `0.${serie}.dev`;
  if (!Number.isInteger(patch) || patch < 0) throw new Error(`patch inválido: ${patch}`);
  if (patch > PATCH_MAXIMO) {
    throw new Error(
      `Versão 0.${serie}.${patch}: o último número passou de ${PATCH_MAXIMO}. ` +
        `Peça ao operador para subir a série em web/${ARQUIVO_SERIE} (0.${serie + 1}.0).`,
    );
  }
  return `0.${serie}.${patch}`;
}

function git(dirWeb: string, args: string[]): string {
  return execFileSync('git', ['-C', dirWeb, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

/** Conta P pelo git; devolve `null` + motivo quando não dá para confiar. */
function contarPatch(dirWeb: string): { patch: number | null; motivo?: string } {
  let base: string;
  try {
    base = git(dirWeb, ['log', '-1', '--format=%H', '--', ARQUIVO_SERIE]);
  } catch {
    return { patch: null, motivo: 'fora do git' };
  }
  if (!base) return { patch: null, motivo: `${ARQUIVO_SERIE} ainda sem commit` };
  // Clone raso: se o commit da série é a borda cortada, o log mente (a borda
  // "contém" o arquivo inteiro). Sem histórico, melhor `.dev` que número errado.
  if (git(dirWeb, ['rev-parse', '--is-shallow-repository']) === 'true') {
    const arquivoRaso = git(dirWeb, ['rev-parse', '--path-format=absolute', '--git-path', 'shallow']);
    const bordas = existsSync(arquivoRaso) ? readFileSync(arquivoRaso, 'utf8').split(/\s+/) : [];
    if (bordas.includes(base)) return { patch: null, motivo: 'clone raso sem o commit da série' };
  }
  // Sem merges: o merge de integração (gerência juntando duas frentes) não é
  // mudança nova do jogo; contá-lo faria a versão pular sem nada novo.
  const patch = Number(git(dirWeb, ['rev-list', '--count', '--no-merges', `${base}..HEAD`, '--', '.']));
  return { patch };
}

/**
 * `contar = false` (servidor de dev) não consulta o git: o código em edição
 * ainda não é nenhuma versão publicada.
 */
export function calcularVersao(dirWeb: string, contar = true): Versao {
  const serie = lerSerie(dirWeb);
  const { patch, motivo } = contar ? contarPatch(dirWeb) : { patch: null, motivo: 'servidor de dev' };
  return { versao: formatarVersao(serie, patch), serie, patch, ...(motivo ? { motivo } : {}) };
}
