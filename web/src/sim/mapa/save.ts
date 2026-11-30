/**
 * Save do mundo procedural (F4) — só o que NÃO pode ser regenerado.
 *
 * O mapa não é salvo: semente + versão do gerador reproduzem o mundo. O save
 * guarda a posição do jogador e as EDIÇÕES (célula escavada, árvore removida)
 * em coordenadas de mundo, num dicionário esparso. Versão futura é recusada em
 * vez de carregar um mundo diferente por baixo dos pés.
 *
 * Puro: sem DOM, `Math.random`, `Date` ou storage. Quem grava/lê o arquivo é a
 * camada de apresentação.
 */

import { MUNDO_CELULAS } from './campo';

/** Versão do FORMATO do save. */
export const VERSAO_SAVE = 1;
/** Versão do GERADOR que produziu o mundo; muda quando o campo muda. */
export const VERSAO_GERADOR = 1;

export type TipoEdicao = 'escavado' | 'arvore_removida';

export interface SaveMapa {
  versao: number;
  gerador: number;
  semente: number;
  /** Posição do jogador em unidades de mundo (px / 32). */
  posicao: [number, number];
  /** `"x,z"` de célula de mundo -> edição. */
  edits: Record<string, TipoEdicao>;
}

const TIPOS: ReadonlySet<string> = new Set<TipoEdicao>(['escavado', 'arvore_removida']);
const CHAVE = /^-?\d+,-?\d+$/;
const MEIA = MUNDO_CELULAS / 2;

/** Chave estável de edição por célula de mundo. */
export function chaveEdicao(x: number, z: number): string {
  return `${x},${z}`;
}

/** Lê uma chave `"x,z"`; devolve `null` se o formato estiver errado. */
export function interpretarChave(chave: string): [number, number] | null {
  if (!CHAVE.test(chave)) return null;
  const [x, z] = chave.split(',').map(Number);
  if (!Number.isInteger(x) || !Number.isInteger(z)) return null;
  return [x, z];
}

function inteiro(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}

function finito(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Valida um save desconhecido. Devolve a lista de erros (vazia = válido).
 * Não lança: o chamador decide se quer mensagem ou exceção.
 */
export function validarSave(dado: unknown): string[] {
  const erros: string[] = [];
  if (typeof dado !== 'object' || dado === null || Array.isArray(dado)) {
    return ['save não é um objeto'];
  }
  const s = dado as Record<string, unknown>;

  if (!inteiro(s.versao) || s.versao < 1) erros.push('versao ausente ou inválida');
  else if (s.versao > VERSAO_SAVE) erros.push(`versao ${s.versao} é mais nova que ${VERSAO_SAVE}`);
  if (!inteiro(s.gerador) || s.gerador < 1) erros.push('gerador ausente ou inválido');
  else if (s.gerador > VERSAO_GERADOR) {
    erros.push(`gerador ${s.gerador} é mais novo que ${VERSAO_GERADOR}`);
  }
  if (!inteiro(s.semente) || s.semente < 0 || s.semente > 0x7fffffff) {
    erros.push('semente precisa ser inteiro em 0..2147483647');
  }
  if (!Array.isArray(s.posicao) || s.posicao.length !== 2) {
    erros.push('posicao precisa ser [x, z]');
  } else if (!finito(s.posicao[0]) || !finito(s.posicao[1])) {
    erros.push('posicao precisa de dois números finitos');
  }

  if (typeof s.edits !== 'object' || s.edits === null || Array.isArray(s.edits)) {
    erros.push('edits precisa ser um objeto');
  } else {
    for (const [chave, valor] of Object.entries(s.edits as Record<string, unknown>)) {
      const par = interpretarChave(chave);
      if (!par) {
        erros.push(`edição "${chave}" não é "x,z"`);
        continue;
      }
      if (par[0] < -MEIA || par[0] >= MEIA || par[1] < -MEIA || par[1] >= MEIA) {
        erros.push(`edição "${chave}" fora do mundo`);
      }
      if (typeof valor !== 'string' || !TIPOS.has(valor)) {
        erros.push(`edição "${chave}" tem tipo inválido`);
      }
    }
  }
  return erros;
}

/** Cria um save já validado (lança se algum campo estiver errado). */
export function criarSave(
  semente: number,
  posicao: [number, number],
  edits: Record<string, TipoEdicao> = {},
  gerador: number = VERSAO_GERADOR,
): SaveMapa {
  const save: SaveMapa = {
    versao: VERSAO_SAVE,
    gerador,
    semente,
    posicao: [posicao[0], posicao[1]],
    edits: { ...edits },
  };
  const erros = validarSave(save);
  if (erros.length) throw new Error(`save inválido: ${erros.join('; ')}`);
  return save;
}

/** Serializa em JSON estável (ordem das chaves de `edits` preservada). */
export function serializarSave(save: SaveMapa): string {
  const erros = validarSave(save);
  if (erros.length) throw new Error(`save inválido: ${erros.join('; ')}`);
  return JSON.stringify(save);
}

/** Lê e valida um JSON; lança `Error` com a lista de problemas. */
export function parseSave(texto: string): SaveMapa {
  let dado: unknown;
  try {
    dado = JSON.parse(texto);
  } catch {
    throw new Error('save não é JSON válido');
  }
  const erros = validarSave(dado);
  if (erros.length) throw new Error(`save inválido: ${erros.join('; ')}`);
  return dado as SaveMapa;
}

/** Edição de uma célula de mundo, se existir. */
export function edicaoEm(save: SaveMapa, x: number, z: number): TipoEdicao | undefined {
  return save.edits[chaveEdicao(x, z)];
}
