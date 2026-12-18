/**
 * Relevo contínuo: elevação → altura em unidades, por perfil (`dados/relevo.json`).
 *
 * Datum único: h = 0 cruza y = nivelMar. Sem degraus. Perfis:
 * - `jogo` (T2): o do jogo. Sem warp, sem faixa de borda, deslocado −0,5 para o
 *   CENTRO de cada célula `(x+0,5, z+0,5)` valer exatamente `elevacao(x, z)` —
 *   o mesmo ponto que a regra quantiza em `nivelDeJogo`. Assim o desenho e a
 *   regra concordam célula a célula, e a costa visual (curva de nível 0) passa
 *   entre as células de terra e de mar da regra.
 * - `referencia`/`morros` (T1): perfis de teste, com warp de domínio (a prévia saiu).
 *   `morros` não está no jogo (T4).
 *
 * Desde a G1 do habitat (2026-12-03) o mundo não tem borda nem mar: a faixa
 * que afundava a borda saiu, e a água fixa vem das bacias (`hidrografia.ts`).
 */
import cfg from '../../data/relevo.json';
import { SEMENTE_MUNDO, TAMANHO_CHUNK, elevacao, umidade } from './campo';
import { fbm, smoothstep } from './ruido';
import {
  aguaEm,
  aguaPodeTocar,
  baciasDescritasNaArea,
  bocasNaArea,
  type Bacia,
  decorDaMargem,
  hidroEm,
  margemVivaEm,
  tetoNivelAguaEm,
  type AguaFixa,
  type BocaRio,
  type DecorMargem,
  type HidroCelula,
  type MargemViva,
} from './hidrografia';

export type { AguaFixa, BocaRio, DecorMargem, HidroCelula, MargemViva } from './hidrografia';
import { moitasDaMata, plantasDaBeira, type PlantaBeira } from './beira_plantas';
import { CHAO_MATA } from '../chao_mata';
import { inclinacaoEm, receitaDaBeira, type ReceitaBeira } from '../beira_viva';
export type { PlantaBeira } from './beira_plantas';

/** Margem viva (A8b) no ponto: lado da curva do rio e perto da nascente. */
export function margemVivaDoRelevo(x: number, z: number, semente = SEMENTE_MUNDO): MargemViva {
  if (!aguaPodeTocar(x, z, 0, 0, semente, baseJogo)) return { curva: 0, nascente: 0, barranco: 0, gramado: 0, cascalho: 0, topoParede: 0, varzea: 0, nivel: Number.NaN, lama: 0, banhado: 0, causaHidrica: 0, laje: 0, lago: 0, corrente: 0, aoLongo: 0 };
  return margemVivaEm(x, z, semente, baseJogo);
}

/**
 * R7: receita da beira viva no ponto (`sim/beira_viva`) — a mesma que os
 * vértices do chão e da lâmina levam (`margem_chunk.vivaDoCampo`), para a
 * flora achar a linha da maré alta.
 */
export function receitaBeiraEm(x: number, z: number, semente = SEMENTE_MUNDO): ReceitaBeira {
  const v = margemVivaDoRelevo(x, z, semente);
  return receitaDaBeira(v, inclinacaoEm((a, b) => alturaProcedural(a, b, semente, 'jogo'), x, z));
}

/** Pedras, seixos e plantas da margem viva (A8b) com centro no retângulo. */
export function decorDaMargemDoRelevo(x0: number, z0: number, x1: number, z1: number, semente = SEMENTE_MUNDO): DecorMargem[] {
  if (!aguaPodeTocar(x0, z0, x1 - x0, z1 - z0, semente, baseJogo)) return [];
  return decorDaMargem(x0, z0, x1, z1, semente, baseJogo);
}

/**
 * N3b: as plantas da beira de um chunk inteiro, guardadas (as últimas
 * `MEMO_BEIRA_MAX`). A flora (taboa, nenúfar) e a grama (molhos de junco e
 * ciperácea) pedem o mesmo chunk: medido na N3, a consulta custa ~440 ms por
 * janela de 80 u (é o `aguaEm` perto da água, ~36 µs por ponto) e sem a
 * memória ela rodaria duas vezes.
 */
const MEMO_BEIRA = new Map<string, PlantaBeira[]>();
const MEMO_BEIRA_MAX = 96;
function plantasDoLadrilho(tx: number, tz: number, semente: number): PlantaBeira[] {
  // FL1: o fator do chão da mata muda a beira (moitas a mais): entra na chave.
  const chave = `${semente}:${CHAO_MATA.fator}:${tx},${tz}`;
  const memo = MEMO_BEIRA.get(chave);
  if (memo) {
    MEMO_BEIRA.delete(chave);
    MEMO_BEIRA.set(chave, memo);
    return memo;
  }
  const L = TAMANHO_CHUNK;
  const x0 = tx * L, z0 = tz * L;
  const lista = aguaPodeTocar(x0, z0, L, L, semente, baseJogo) ? plantasDaBeira(x0, z0, x0 + L, z0 + L, semente, baseJogo) : [];
  MEMO_BEIRA.set(chave, lista);
  if (MEMO_BEIRA.size > MEMO_BEIRA_MAX) MEMO_BEIRA.delete(MEMO_BEIRA.keys().next().value as string);
  return lista;
}

/**
 * N3: ciperácea, junco, taboa e nenúfar da beira com o ponto no retângulo.
 * N3b: o retângulo é partido nos ladrilhos dos chunks; o ladrilho inteiro sai
 * da memória e a sobra (a faixa da borda) é calculada na hora.
 */
export function plantasDaBeiraDoRelevo(x0: number, z0: number, x1: number, z1: number, semente = SEMENTE_MUNDO): PlantaBeira[] {
  if (!aguaPodeTocar(x0, z0, x1 - x0, z1 - z0, semente, baseJogo)) return [];
  const L = TAMANHO_CHUNK;
  const out: PlantaBeira[] = [];
  for (let tx = Math.floor(x0 / L); tx * L < x1; tx++) {
    for (let tz = Math.floor(z0 / L); tz * L < z1; tz++) {
      const ax = tx * L, az = tz * L;
      if (ax >= x0 && az >= z0 && ax + L <= x1 && az + L <= z1) {
        for (const p of plantasDoLadrilho(tx, tz, semente)) out.push(p);
        continue;
      }
      const ra = Math.max(ax, x0), rb = Math.min(ax + L, x1);
      const sa = Math.max(az, z0), sb = Math.min(az + L, z1);
      if (ra < rb && sa < sb && aguaPodeTocar(ra, sa, rb - ra, sb - sa, semente, baseJogo)) {
        for (const p of plantasDaBeira(ra, sa, rb, sb, semente, baseJogo)) out.push(p);
      }
    }
  }
  return out;
}

/**
 * FL1c: as moitas de esconder do meio da mata (`beira_plantas.moitasDaMata`)
 * com o ponto no retângulo, guardadas por ladrilho de chunk como as da beira
 * (a grama, o abrigo e a sombra pedem o mesmo chunk). Nada no 1×.
 */
const MEMO_MOITA_MATA = new Map<string, PlantaBeira[]>();
function moitasMataDoLadrilho(tx: number, tz: number, semente: number): PlantaBeira[] {
  const chave = `${semente}:${CHAO_MATA.fator}:${tx},${tz}`;
  const memo = MEMO_MOITA_MATA.get(chave);
  if (memo) {
    MEMO_MOITA_MATA.delete(chave);
    MEMO_MOITA_MATA.set(chave, memo);
    return memo;
  }
  const L = TAMANHO_CHUNK;
  const lista = moitasDaMata(tx * L, tz * L, (tx + 1) * L, (tz + 1) * L, semente, (x, z) => aguaComBordaEm(x, z, semente).borda);
  MEMO_MOITA_MATA.set(chave, lista);
  if (MEMO_MOITA_MATA.size > MEMO_BEIRA_MAX) MEMO_MOITA_MATA.delete(MEMO_MOITA_MATA.keys().next().value as string);
  return lista;
}
export function moitasDaMataDoRelevo(x0: number, z0: number, x1: number, z1: number, semente = SEMENTE_MUNDO): PlantaBeira[] {
  if (CHAO_MATA.fator <= 1) return [];
  const L = TAMANHO_CHUNK;
  const out: PlantaBeira[] = [];
  for (let tx = Math.floor(x0 / L); tx * L < x1; tx++) {
    for (let tz = Math.floor(z0 / L); tz * L < z1; tz++) {
      for (const p of moitasMataDoLadrilho(tx, tz, semente)) {
        if (p.x >= x0 && p.x < x1 && p.z >= z0 && p.z < z1) out.push(p);
      }
    }
  }
  return out;
}

export type PerfilRelevo = keyof typeof cfg.perfis;
export const RESOLUCAO_RELEVO = cfg.resolucao;
export const NIVEL_MAR_RELEVO = cfg.nivelMar;
export const VERSAO_RELEVO = cfg.versao;

interface ConfigPerfil {
  warp: number;
  deslocamento: number;
  pontos: number[][];
}

function perfilDe(perfil: PerfilRelevo): ConfigPerfil {
  const p = (cfg.perfis as Record<string, ConfigPerfil>)[perfil];
  if (!p) throw new Error(`perfil de relevo desconhecido: ${String(perfil)}`);
  return p;
}

/** Hermite monótona (média harmônica das secantes). Não cria máximos extras
 * nem achata cada nó, ao contrário de smoothstep separado em cada faixa.
 */
export function alturaDoPerfil(h: number, perfil: PerfilRelevo): number {
  if (!Number.isFinite(h)) throw new Error('elevação não finita');
  const pontos = perfilDe(perfil).pontos;
  const ultimo = pontos.length - 1;
  if (h <= pontos[0][0]) return pontos[0][1];
  if (h >= pontos[ultimo][0]) return pontos[ultimo][1];
  let i = 0;
  while (h > pontos[i + 1][0]) i++;
  const secante = (k: number): number =>
    (pontos[k + 1][1] - pontos[k][1]) / (pontos[k + 1][0] - pontos[k][0]);
  const tangente = (k: number): number => {
    if (k === 0) return secante(0);
    if (k === ultimo) return secante(ultimo - 1);
    const a = secante(k - 1), b = secante(k);
    return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  };
  const [x0, y0] = pontos[i], [x1, y1] = pontos[i + 1];
  const d = x1 - x0, t = (h - x0) / d, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * d * tangente(i) +
    (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * d * tangente(i + 1);
}

/**
 * Elevação no ponto REAL `(x, z)` para o perfil: a elevação da regra deslocada
 * (jogo) ou com warp de domínio (prévias). Não há borda: vale em todo o plano.
 */
export function elevacaoRelevo(
  x: number,
  z: number,
  semente = SEMENTE_MUNDO,
  perfil: PerfilRelevo = 'referencia',
): number {
  if (![x, z].every(Number.isFinite) || !Number.isInteger(semente)) throw new Error('coordenada/semente inválida');
  const p = perfilDe(perfil);
  const px = x + p.deslocamento;
  const pz = z + p.deslocamento;
  if (p.warp <= 0) return elevacao(px, pz, semente);
  const e = cfg.warpEscala;
  const dx = (fbm(px / e, pz / e, (semente + 8101) | 0, 2) - 0.5) * 2 * p.warp;
  const dz = (fbm(px / e, pz / e, (semente + 9103) | 0, 2) - 0.5) * 2 * p.warp;
  return elevacao(px + dx, pz + dz, semente);
}

/** Relevo do jogo SEM a água (a base que a hidrografia escava). */
export function baseJogo(x: number, z: number, semente: number): number {
  return alturaDoPerfil(elevacaoRelevo(x, z, semente, 'jogo'), 'jogo');
}

/** Alguma bacia altera (leito, lago ou vale) esta área de mundo? */
export function aguaPodeTocarArea(x0: number, z0: number, largura: number, altura: number, semente = SEMENTE_MUNDO): boolean {
  return aguaPodeTocar(x0, z0, largura, altura, semente, baseJogo);
}

/** Distância à água, tipo e umidade da hidrografia no ponto (habitat, G1). */
export function hidroDoRelevo(x: number, z: number, semente = SEMENTE_MUNDO): HidroCelula {
  return hidroEm(x, z, semente, baseJogo);
}

/** Lago e rio interiores em coordenadas de mundo: nível, direção e tipo. */
/** Bocas dos rios nos lagos que tocam o retângulo (só desenho da pluma, A5b). */
export function bocasDoRelevo(x0: number, z0: number, x1: number, z1: number, semente = SEMENTE_MUNDO): BocaRio[] {
  return bocasNaArea(x0, z0, x1, z1, semente, baseJogo);
}

/** B52: as bacias do relevo do jogo que pontos do retângulo podem pedir (`baciasDescritasNaArea`). */
export function baciasDoRelevo(x0: number, z0: number, x1: number, z1: number, semente = SEMENTE_MUNDO): Bacia[] {
  return baciasDescritasNaArea(x0, z0, x1, z1, semente, baseJogo);
}

export function aguaFixaEm(x: number, z: number, semente = SEMENTE_MUNDO): AguaFixa | null {
  if (!aguaPodeTocar(x, z, 0, 0, semente, baseJogo)) return null;
  return aguaEm(x, z, semente, baseJogo).agua;
}

/**
 * L1.1: limite superior do nível de `aguaFixaEm` (`-Infinity`: não há água
 * fixa). Onde ele não passa do chão, a água não muda máximo nenhum com o chão.
 */
export function tetoAguaFixaEm(x: number, z: number, semente = SEMENTE_MUNDO): number {
  if (!aguaPodeTocar(x, z, 0, 0, semente, baseJogo)) return -Infinity;
  return tetoNivelAguaEm(x, z, semente, baseJogo);
}

/**
 * A água fixa e o contorno analítico dela no ponto (A5c): `borda` é a
 * distância com sinal até a beira da lâmina (positiva dentro, `-Infinity`
 * longe de toda água). A margem do desenho (`agua_margem`) a usa onde o chão
 * ainda está abaixo do nível, para a linha d'água não seguir a treliça.
 */
export function aguaComBordaEm(x: number, z: number, semente = SEMENTE_MUNDO): { agua: AguaFixa | null; borda: number } {
  if (!aguaPodeTocar(x, z, 0, 0, semente, baseJogo)) return { agua: null, borda: -Infinity };
  const { agua, borda } = aguaEm(x, z, semente, baseJogo);
  return { agua, borda };
}

export function alturaProcedural(
  x: number,
  z: number,
  semente = SEMENTE_MUNDO,
  perfil: PerfilRelevo = 'referencia',
): number {
  if (perfil === 'jogo') {
    if (!aguaPodeTocar(x, z, 0, 0, semente, baseJogo)) return baseJogo(x, z, semente);
    return aguaEm(x, z, semente, baseJogo).chao;
  }
  return alturaDoPerfil(elevacaoRelevo(x, z, semente, perfil), perfil);
}

/** Materiais da prévia T1: praia, montanha, floresta, planície (ordem legada).
 * Sem rótulo dominante nem teste binário de drenagem. A areia sob o mar
 * mantém a interpolação da costa bem definida; oceano não é um material.
 * O jogo (T2) NÃO usa estes: lê os pesos das células da regra (relevo_chunk).
 */
export function pesosRelevo(x: number, z: number, h: number, semente = SEMENTE_MUNDO): number[] {
  const praia = 1 - smoothstep(0.02, 0.14, h);
  const montanha = smoothstep(0.48, 0.64, h) * (1 - praia);
  const floresta = (1 - praia - montanha) * smoothstep(0.42, 0.58, umidade(x, z, h, semente)) *
    (1 - smoothstep(0.52, 0.70, h));
  return [praia, montanha, floresta, Math.max(0, 1 - praia - montanha - floresta)];
}

/** RGBA8 com soma EXATA 255 (restos maiores recebem os bytes restantes). */
export function pesosEmBytes(pesos: readonly number[]): number[] {
  const soma = pesos.reduce((a, b) => a + b, 0);
  if (pesos.length !== 4 || !pesos.every((v) => Number.isFinite(v) && v >= 0) || !Number.isFinite(soma) || soma <= 0) {
    throw new Error('pesos inválidos');
  }
  const exatos = pesos.map((p) => p / soma * 255), bytes = exatos.map(Math.floor);
  const ordem = [0, 1, 2, 3].sort((a, b) => (exatos[b] - bytes[b]) - (exatos[a] - bytes[a]) || a - b);
  const falta = 255 - bytes.reduce((a, b) => a + b, 0);
  for (let i = 0; i < falta; i++) bytes[ordem[i]]++;
  return bytes;
}
