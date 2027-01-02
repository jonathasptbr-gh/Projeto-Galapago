/**
 * Save do mundo procedural (F4) — só o que NÃO pode ser regenerado.
 *
 * O mapa não é salvo: semente + versão do gerador reproduzem o mundo. O que o
 * jogo lê de volta são os selos do RELEVO (cratera/aterro, T6), em coordenadas
 * de mundo e na ordem. `posicao` e `edits` (dicionário esparso de célula
 * escavada/árvore removida) continuam no formato por compatibilidade: o jogo
 * grava a posição e `edits` vazio, e não lê nenhum dos dois. Versão futura é
 * recusada em vez de carregar um mundo diferente por baixo dos pés.
 *
 * Puro: sem DOM, `Math.random`, `Date` ou storage. Quem grava/lê o arquivo é a
 * camada de apresentação.
 */

import { finito } from '../cfg';
import { LIMITE_COORDENADA } from './campo';
import { MAX_EDICOES_RELEVO, edicaoValida, type EdicaoRelevo } from './edicao_relevo';

/**
 * Versão do FORMATO do save. 2 (T6, 2026-12-03): `relevo`, a lista ordenada
 * de selos de cratera/aterro. 3 (2026-12-31): `queimada`. 4 (2027-01-01): `cortes`. Um save sem eles continua válido.
 */
export const VERSAO_SAVE = 4;
/**
 * Versão do GERADOR que produziu o mundo; muda quando o campo muda.
 * 2 (G1 do habitat, 2026-12-03): mundo sem mar e sem borda, bacias regionais.
 * 3 (B60, 2026-12-22): a lagoa de baixada acaba onde o rio desce.
 * 4 (2026-12-23): a montanha, o relevo novo (colinas, barrancos, ravinas) e as margens que seguem e seguram o chão, em todo mundo.
 * 5 (2026-12-24): a serra de degraus de rocha e coroa de pedra, que barra.
 * 6 (2026-12-24): a mata em zonas; as árvores mudam de lugar.
 * 7 (2026-12-24): a pedra solta tem forma única, e muda o que ela barra.
 * 8 (2026-12-24): a montanha de rocha em blocos, com caminhos gramados do pé ao cume.
 * 9 (2026-12-25): a cachoeira cai a prumo, em degraus.
 * 10 (2026-12-25): o leito desce manso da beira, e a lâmina não acaba no ar;
 * na montanha, blocos de pedra e trilhas perto da água mudam de lugar.
 * 11 (2026-12-25): na corredeira da montanha há mais pedra no meio da água.
 * 12 (2026-12-25): a queda alta em rio estreito passa apertada entre rochas.
 * 13 (2026-12-27): sai a pedra que cobria um tronco, e o cogumelo da parede e da laje.
 * 14 (2026-12-28): a floresta longa; o bioma e as árvores mudam de lugar.
 * 15 (2026-12-28): cada trecho da floresta longa tem a sua árvore dona.
 * 16 (2026-12-28): nela, a mata vai até a beira do rio, do córrego e do lago.
 * 17 (2026-12-28): as trilhas da montanha são uma trama; a pedra e as formações em volta mudam com elas.
 * 18 (2026-12-31): na coroa da montanha o chão ao lado do rio sobe até ele; o fundo entre duas lagoas é o da que dá a água.
 * 19 (2026-12-31): a laje da soleira da cachoeira acaba rente à borda, e o leito aparece antes dela.
 * 20 (2026-12-31): o fundo vivo dos lagos; o tronco que sai da água sustenta, e o peixe e o sapo contornam tronco e pedra.
 * 21 (2027-01-01): a urze sai da cova da árvore caída, e a moita, do pé da formação de pedra.
 * 22 (2027-01-02): uma montanha a cada ~1500 u, com trilhas, rios e quedas; a primeira é a de antes.
 * Edições de outro gerador não batem com o chão: quem carrega as descarta.
 */
export const VERSAO_GERADOR = 22;

export type TipoEdicao = 'escavado' | 'arvore_removida';

export interface SaveMapa {
  versao: number;
  gerador: number;
  semente: number;
  /** Posição do jogador em unidades de mundo (px / 32). */
  posicao: [number, number];
  /** `"x,z"` de célula de mundo -> edição. */
  edits: Record<string, TipoEdicao>;
  /** T6: selos do relevo em coordenadas de mundo, NA ORDEM em que foram feitos. */
  relevo?: EdicaoRelevo[];
  /** O que queimou (`sim/queimada`, que lê e confere o texto). */
  queimada?: string;
  /** O que foi cortado (`sim/corte`, idem). */
  cortes?: string;
}

const TIPOS: ReadonlySet<string> = new Set<TipoEdicao>(['escavado', 'arvore_removida']);
const CHAVE = /^-?\d+,-?\d+$/;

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
      if (par.some((v) => v < -LIMITE_COORDENADA || v >= LIMITE_COORDENADA)) {
        erros.push(`edição "${chave}" fora do limite de coordenadas`);
      }
      if (typeof valor !== 'string' || !TIPOS.has(valor)) {
        erros.push(`edição "${chave}" tem tipo inválido`);
      }
    }
  }
  if (s.queimada !== undefined && typeof s.queimada !== 'string') erros.push('queimada precisa ser um texto');
  if (s.cortes !== undefined && typeof s.cortes !== 'string') erros.push('cortes precisa ser um texto');
  if (s.relevo !== undefined) {
    if (!Array.isArray(s.relevo)) erros.push('relevo precisa ser uma lista');
    else {
      if (s.relevo.length > MAX_EDICOES_RELEVO) erros.push(`relevo passa de ${MAX_EDICOES_RELEVO} selos`);
      s.relevo.forEach((e, i) => {
        if (!edicaoValida(e)) erros.push(`selo de relevo ${i} inválido`);
        else if (Math.abs(e.x) > LIMITE_COORDENADA + 8 || Math.abs(e.z) > LIMITE_COORDENADA + 8) erros.push(`selo de relevo ${i} fora do limite de coordenadas`);
      });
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
  relevo: readonly EdicaoRelevo[] = [],
  queimada = '',
  cortes = '',
): SaveMapa {
  const save: SaveMapa = {
    versao: VERSAO_SAVE,
    gerador,
    semente,
    posicao: [posicao[0], posicao[1]],
    edits: { ...edits },
    relevo: relevo.map((e) => ({ x: e.x, z: e.z, raio: e.raio, altura: e.altura })),
    ...(queimada && { queimada }),
    ...(cortes && { cortes }),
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

/**
 * O save guardado de uma semente, lido pelo jogo. `relevo` são os selos a
 * aplicar; `protegido` marca um save de um build MAIS NOVO (versão ou
 * gerador acima dos deste build): ele é recusado e não pode ser sobrescrito,
 * senão as edições feitas no build novo se perdem (RV-B B18). `aviso` é o
 * rótulo e a mensagem do log.
 */
export interface LeituraSave {
  relevo: EdicaoRelevo[];
  queimada?: string;
  cortes?: string;
  protegido: boolean;
  aviso?: [string, string];
}

export function lerSaveDaSemente(texto: string | null, semente: number): LeituraSave {
  if (!texto) return { relevo: [], protegido: false };
  let save: SaveMapa;
  try {
    save = parseSave(texto);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { relevo: [], protegido: saveMaisNovo(texto), aviso: ['GALAPAGO_SAVE_INVALIDO', msg] };
  }
  if (save.semente !== semente) return { relevo: [], protegido: false };
  if (save.gerador !== VERSAO_GERADOR) {
    return {
      relevo: [],
      protegido: false,
      aviso: ['GALAPAGO_SAVE_GERADOR_ANTIGO', `gerador ${save.gerador}: edições descartadas`],
    };
  }
  return { relevo: (save.relevo ?? []).map((e) => ({ ...e })), ...(save.queimada && { queimada: save.queimada }), ...(save.cortes && { cortes: save.cortes }), protegido: false };
}

function saveMaisNovo(texto: string): boolean {
  try {
    const d = JSON.parse(texto) as Record<string, unknown> | null;
    if (typeof d !== 'object' || d === null) return false;
    return (inteiro(d.versao) && d.versao > VERSAO_SAVE) || (inteiro(d.gerador) && d.gerador > VERSAO_GERADOR);
  } catch {
    return false;
  }
}
