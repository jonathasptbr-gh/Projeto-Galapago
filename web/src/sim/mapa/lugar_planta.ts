/**
 * O LUGAR ESCOLHE A PLANTA (LC8): sombra, umidade e altura decidem quem nasce
 * no chão. A tabela por espécie é `lugares` em `dados/flora_especies.json`. A
 * planta sorteada fora do lugar dela não some: dá a vez à certa dali
 * (`certaDali`), no mesmo ponto. Puro, só com o clima do mundo: não olha o
 * tronco vizinho, que mudaria na divisa dos chunks e quando a árvore cai.
 */
import registro from '../../../../dados/flora_especies.json';
import { ESPECIES_F2, especiesDoBloco, BLOCO_F2, type EspecieF2 } from '../flora_f2';
import { climaEm } from './beira_plantas';
import { sombraNaZona } from './mata_zonas';
import { ABRIGA, RAIO_PLANTA } from './mancha_contato';
import { hash2, smoothstep } from './ruido';

interface GostoDaPlanta {
  /** Sombra de mata que aceita, 0 (campo aberto) a 1 (mata fechada). */
  sombra: number[];
  /** Umidade do chão que aceita, 0 a 1. */
  umido: number[];
  /** Com esta umidade ou mais, dispensa a sombra. */
  sol_com_umido?: number;
  /** Serra (0–1) até onde sobe. */
  alto: number;
}
const GOSTOS = (registro as unknown as { lugares: Record<string, GostoDaPlanta> }).lugares;

export interface LugarDaPlanta { bioma: string; sombra: number; umido: number; alto: number }

/** A umidade do chão de cada bioma. */
const UMIDADE: Readonly<Record<string, number>> = { pantano: 1, margem: 0.8, floresta: 0.5, planicie: 0.25, montanha: 0.3 };

export function lugarEm(x: number, z: number, bioma: string, semente: number): LugarDaPlanta {
  const c = climaEm(x, z, semente);
  // No brejo quem escolhe é a água: a clareira da mata não muda as plantas dele.
  return { bioma, sombra: bioma === 'pantano' ? c.mata : sombraNaZona(c.mata, x, z, semente), umido: UMIDADE[bioma] ?? UMIDADE.planicie, alto: bioma === 'montanha' ? Math.max(c.serra, 0.5) : c.serra };
}

/** Meia largura da passagem entre servir e não servir: na borda da mata as duas se misturam. */
const BORDA = 0.12;
const dentro = (v: number, a: number, b: number): number =>
  (a <= 0 ? 1 : smoothstep(a - BORDA, a + BORDA, v)) * (b >= 1 ? 1 : 1 - smoothstep(b - BORDA, b + BORDA, v));

/** 0..1: quanto o lugar serve à espécie. A que não está na tabela serve em toda parte. */
export function quantoServe(especie: string, l: LugarDaPlanta): number {
  const g = GOSTOS[especie];
  if (!g) return 1;
  const sombra = g.sol_com_umido !== undefined && l.umido >= g.sol_com_umido ? 1 : dentro(l.sombra, g.sombra[0], g.sombra[1]);
  return sombra * (l.umido >= g.umido[0] && l.umido <= g.umido[1] ? 1 : 0) * dentro(l.alto, 0, g.alto);
}

/** O peso da espécie no bioma; a beira e o pântano sob a mata aceitam também as da mata, e no alto, as da montanha. */
function nichoNoLugar(e: EspecieF2, l: LugarDaPlanta): number {
  if (l.alto >= 0.5 && e.nicho.montanha) return e.nicho.montanha;
  const n = e.nicho[l.bioma] ?? 0;
  return n > 0 || l.sombra < 0.5 || (l.bioma !== 'margem' && l.bioma !== 'pantano') ? n : e.nicho.floresta ?? 0;
}

const S_CERTA = 61027;
const S_FICA = 61961;

/**
 * A espécie certa para o ponto, no lugar de uma que não serve ali: de
 * preferência uma que o chunk já desenha; senão a que o bloco sorteia pelo
 * nicho, uma só por bloco (uma chamada a mais, no máximo). `abriga`: a que
 * saiu escondia, e a que entra também tem de esconder. `null`: nenhuma serve.
 */
export function certaDali(wx: number, wz: number, l: LugarDaPlanta, semente: number, abriga: boolean): EspecieF2 | null {
  const bx = Math.floor(wx / BLOCO_F2), bz = Math.floor(wz / BLOCO_F2);
  const serve = (e: EspecieF2): boolean => (!abriga || ABRIGA[e.chave] === true) && nichoNoLugar(e, l) > 0 && quantoServe(e.chave, l) >= 0.5;
  const daqui = especiesDoBloco(bx, bz, semente).filter(serve);
  if (daqui.length) return daqui[Math.floor(hash2(wx, wz, S_CERTA) * daqui.length)];
  let melhor: EspecieF2 | null = null, chave = -1;
  ESPECIES_F2.forEach((e, i) => {
    if (!serve(e)) return;
    const k = Math.pow(Math.max(1e-9, hash2(bx, bz, S_CERTA + 1 + i * 131 + (semente | 0) * 7)), 1 / nichoNoLugar(e, l));
    if (k > chave) { chave = k; melhor = e; }
  });
  return melhor;
}

/**
 * A planta que troca de lugar com a sorteada `chave` (de escala `escala`) no
 * ponto, ou `null` se ela serve ali ou nada serve melhor. O raio que esconde
 * é o da que saiu, até onde a escala da espécie deixa.
 */
export function trocaDoLugar(
  chave: string, escala: number, wx: number, wz: number, l: LugarDaPlanta, semente: number,
): { especie: EspecieF2; escala: number } | null {
  if (hash2(wx, wz, S_FICA) < quantoServe(chave, l)) return null;
  const especie = certaDali(wx, wz, l, semente, ABRIGA[chave] === true);
  if (!especie || especie.chave === chave) return null;
  const raio = (RAIO_PLANTA[chave] ?? 0.3) * escala / (RAIO_PLANTA[especie.chave] ?? 0.3);
  return { especie, escala: Math.min(especie.escala[1], Math.max(0.5 * especie.escala[0], raio)) };
}
