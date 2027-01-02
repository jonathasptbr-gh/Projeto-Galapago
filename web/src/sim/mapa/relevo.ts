/**
 * Relevo contínuo: elevação → altura em unidades, pelo perfil `jogo` de
 * `dados/relevo.json` (o único).
 *
 * Datum único: h = 0 cruza y = nivelMar. Sem degraus. O perfil (T2) não tem
 * faixa de borda e é deslocado −0,5 para o CENTRO de cada célula
 * `(x+0,5, z+0,5)` valer exatamente `elevacao(x, z)` — o mesmo ponto que a
 * regra quantiza em `nivelDeJogo`. Assim o desenho e a regra concordam célula
 * a célula, e a costa visual (curva de nível 0) passa entre as células de
 * terra e de mar da regra.
 *
 * Desde a G1 do habitat (2026-12-03) o mundo não tem borda nem mar: a faixa
 * que afundava a borda saiu, e a água fixa vem das bacias (`hidrografia.ts`).
 */
import cfg from '../../../../dados/relevo.json';
import { SEMENTE_MUNDO, elevacao } from './campo';
import {
  aguaEm, turbidezEm,
  aguaPodeTocar,
  baciasDescritasNaArea,
  bocasNaArea,
  type Bacia,
  beiraDoAltoEm,
  decorDaMargem,
  type BeiraDoAlto,
  aguaPertoEm,
  foraDaAguaEm,
  distanciaDaAguaEm,
  hidroEm,
  lagoNoPonto,
  margemVivaEm,
  secoCerto,
  tetoNivelAguaEm,
  type AguaFixa,
  type BocaRio,
  type DecorMargem,
  type HidroCelula,
  type MargemViva,
} from './hidrografia';

export type { AguaFixa, BocaRio, DecorMargem, HidroCelula, MargemViva } from './hidrografia';
import type { PlantaBeira } from './beira_plantas';
import { CHAO_MATA } from '../chao_mata';
import { MONTANHA, RAIO_MACICO, chaveDoMundo, comMontanha, primeiraMontanha, somaDaMontanha } from './montanha';
import { deUmaVez, type AosPoucos } from '../aos_poucos';
import { indiceNivel, type CampoNiveis } from '../niveis';
import { pedraEm } from './montanha_pedra';

import { divisaDaMontanha, gigantesDaMontanha, eixosDasRampas, naRampaDaMontanha, paredaoEm, planoDaMontanha, type Gigante, type LongeDaAgua, type Plano } from './paredoes';
import { granitoEm, type DivisaDasRochas } from './rochas_montanha';
import { chaoComFormas, type ChaoDeBase } from './relevo_formas';
import { cachoeirasNaArea } from './cachoeiras';
import { aguasDaTrama, chegadaDaTravessia, pertoDeTravessia } from './travessias_montanha';
export type { PlantaBeira } from './beira_plantas';

/** Margem viva (A8b) no ponto: lado da curva do rio e perto da nascente. */
export function margemVivaDoRelevo(x: number, z: number, semente = SEMENTE_MUNDO): MargemViva {
  if (!aguaPodeTocar(x, z, 0, 0, semente, baseJogo)) return { curva: 0, nascente: 0, barranco: 0, gramado: 0, cascalho: 0, topoParede: 0, varzea: 0, nivel: Number.NaN, lama: 0, banhado: 0, causaHidrica: 0, laje: 0, lago: 0, corrente: 0, aoLongo: 0 };
  return margemVivaEm(x, z, semente, baseJogo);
}

/** Pedras, seixos e plantas da margem viva (A8b) com centro no retângulo. */
export function decorDaMargemDoRelevo(x0: number, z0: number, x1: number, z1: number, semente = SEMENTE_MUNDO): DecorMargem[] {
  if (!aguaPodeTocar(x0, z0, x1 - x0, z1 - z0, semente, baseJogo)) return [];
  return decorDaMargem(x0, z0, x1, z1, semente, baseJogo);
}

/** Ladrilhos de chunk que cada memória de plantas guarda (sai o usado há mais tempo). */
const MEMO_BEIRA_MAX = 96;

/** Guarda a lista de plantas por ladrilho de chunk; `calcular` só roda quando ela não está lá. */
export function guardarPorLadrilho(
  calcular: (tx: number, tz: number, semente: number) => PlantaBeira[],
): (tx: number, tz: number, semente: number) => PlantaBeira[] {
  const memo = new Map<string, PlantaBeira[]>();
  return (tx, tz, semente) => {
    // FL1: o fator do chão da mata muda as plantas (moitas a mais): entra na chave.
    const chave = `${chaveDoMundo(semente)}:${CHAO_MATA.fator}:${tx},${tz}`;
    const achada = memo.get(chave);
    if (achada) memo.delete(chave);
    const lista = achada ?? calcular(tx, tz, semente);
    memo.set(chave, lista);
    if (memo.size > MEMO_BEIRA_MAX) memo.delete(memo.keys().next().value as string);
    return lista;
  };
}

export const RESOLUCAO_RELEVO = cfg.resolucao;
export const NIVEL_MAR_RELEVO = cfg.nivelMar;
export const VERSAO_RELEVO = cfg.versao;

/** O perfil do jogo: deslocamento da elevação e os nós da curva altura × elevação. */
const PERFIL: { deslocamento: number; pontos: number[][] } = cfg.perfis.jogo;

/** Hermite monótona (média harmônica das secantes). Não cria máximos extras
 * nem achata cada nó, ao contrário de smoothstep separado em cada faixa.
 */
export function alturaDoPerfil(h: number): number {
  if (!Number.isFinite(h)) throw new Error('elevação não finita');
  const pontos = PERFIL.pontos;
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
 * Elevação no ponto REAL `(x, z)`: a elevação da regra deslocada pelo perfil.
 * Não há borda: vale em todo o plano.
 */
export function elevacaoRelevo(x: number, z: number, semente = SEMENTE_MUNDO): number {
  if (![x, z].every(Number.isFinite) || !Number.isInteger(semente)) throw new Error('coordenada/semente inválida');
  return elevacao(x + PERFIL.deslocamento, z + PERFIL.deslocamento, semente);
}

/** Relevo do jogo SEM a água (a base que a hidrografia escava), com a montanha (M0) se a opção está ligada. */
export function baseJogo(x: number, z: number, semente: number): number {
  return comMontanha(alturaDoPerfil(elevacaoRelevo(x, z, semente)), x, z, semente);
}

/** Alguma bacia altera (leito, lago ou vale) esta área de mundo? */
export function aguaPodeTocarArea(x0: number, z0: number, largura: number, altura: number, semente = SEMENTE_MUNDO): boolean {
  return aguaPodeTocar(x0, z0, largura, altura, semente, baseJogo);
}

/** Distância à água, tipo e umidade da hidrografia no ponto (habitat, G1). */
export function hidroDoRelevo(x: number, z: number, semente = SEMENTE_MUNDO): HidroCelula {
  return hidroEm(x, z, semente, baseJogo);
}

/** O lago mais perto do ponto e a distância à beira dele (`lagoNoPonto`), no relevo do jogo. */
export function lagoDoRelevo(x: number, z: number, semente = SEMENTE_MUNDO): ReturnType<typeof lagoNoPonto> {
  return lagoNoPonto(x, z, semente, baseJogo);
}

/** Bocas dos rios nos lagos que tocam o retângulo (só desenho da pluma, A5b). */
export function bocasDoRelevo(x0: number, z0: number, x1: number, z1: number, semente = SEMENTE_MUNDO): BocaRio[] {
  return bocasNaArea(x0, z0, x1, z1, semente, baseJogo);
}

/** B52: as bacias do relevo do jogo que pontos do retângulo podem pedir (`baciasDescritasNaArea`). */
export function baciasDoRelevo(x0: number, z0: number, x1: number, z1: number, semente = SEMENTE_MUNDO): Bacia[] {
  return baciasDescritasNaArea(x0, z0, x1, z1, semente, baseJogo);
}

/** Lago e rio interiores em coordenadas de mundo: nível, direção e tipo. */
export function aguaFixaEm(x: number, z: number, semente = SEMENTE_MUNDO): AguaFixa | null {
  if (!aguaPodeTocar(x, z, 0, 0, semente, baseJogo)) return null;
  return aguaEm(x, z, semente, baseJogo).agua;
}

/** A turbidez do pântano no relevo do jogo (`turbidezEm`). */
export function turbidezDoRelevo(x: number, z: number, semente = SEMENTE_MUNDO): number {
  return turbidezEm(x, z, semente, baseJogo);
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

/** O chão já cortado pela água, sem a rocha da montanha. */
const chaoComAgua = (x: number, z: number, semente: number): number =>
  (aguaPodeTocar(x, z, 0, 0, semente, baseJogo) ? aguaEm(x, z, semente, baseJogo).chao : baseJogo(x, z, semente));
/** Distância (u, até `alcance`) à água do maciço liso, e o chão dele, para os degraus e as rampas da montanha. */
const longeDaAgua: LongeDaAgua = Object.assign(
  (x: number, z: number, alcance: number, semente: number) => distanciaDaAguaEm(x, z, alcance, semente, baseJogo), {
    chao: chaoComAgua,
    nivel: (x: number, z: number, semente: number) => (secoCerto(x, z, semente, baseJogo) ? null : aguaFixaEm(x, z, semente)?.nivel ?? null),
    quedas: (x0: number, z0: number, x1: number, z1: number, semente: number) => cachoeirasNaArea(x0, z0, x1, z1, semente),
    passo: (x: number, z: number, semente: number) => pertoDeTravessia(x, z, 6, semente),
    chegada: (x: number, z: number, semente: number) => chegadaDaTravessia(x, z, 6, semente),
    aguas: aguasDaTrama,
  });

/** O que a montanha de pedra lê do mundo. */
export const LONGE_DO_RELEVO = longeDaAgua;
/** Quanto (u) os blocos da montanha de pedra sobem do chão em cada ponto do campo, na ordem de `base`; `null` sem nenhum. */
export const blocosNoCampo = (c: CampoNiveis, semente: number): Float32Array | null => deUmaVez(blocosAosPoucos(c, semente));
/** `blocosNoCampo` fileira a fileira. */
export function* blocosAosPoucos(c: CampoNiveis, semente: number): AosPoucos<Float32Array | null> {
  const m = primeiraMontanha(semente), [x0, z0] = c.origem;
  if (!MONTANHA.ligada || Math.hypot(Math.max(x0 - m.x, 0, m.x - x0 - c.largura), Math.max(z0 - m.z, 0, m.z - z0 - c.altura)) >= RAIO_MACICO) return null;
  let sobem: Float32Array | null = null;
  for (let j = -1; j <= c.altura * c.resolucao + 1; j++) {
    for (let i = -1; i <= c.largura * c.resolucao + 1; i++) {
      const x = x0 + i / c.resolucao, z = z0 + j / c.resolucao;
      if (somaDaMontanha(x, z, semente) <= 0) continue;
      const { alto, miolo } = pedraEm(x, z, semente, longeDaAgua);
      if (alto > miolo) (sobem ??= new Float32Array(c.base.length))[indiceNivel(c, i, j)] = alto - miolo;
    }
    yield;
  }
  return sobem;
}
/** Há bloco da montanha de pedra a até `raio` (u) do ponto? Ali não se cava. */
export function naPedraDaMontanha(x: number, z: number, raio: number, semente: number): boolean {
  if (somaDaMontanha(x, z, semente) <= 0) return false;
  const tem = (a: number, b: number): boolean => pedraEm(a, b, semente, longeDaAgua).bloco !== null;
  for (let k = 0; k < 8; k++) if (tem(x + raio * Math.cos((k * Math.PI) / 4), z + raio * Math.sin((k * Math.PI) / 4))) return true;
  return tem(x, z);
}
/** Distância (u, até `alcance`) à água no ponto, aproximada: erra uns 4 u e salta até 8 (a `borda` de `aguaComBordaEm` acaba na caixa do rio). */
export const distanciaDaAguaDoRelevo = (x: number, z: number, alcance: number, semente: number): number => longeDaAgua(x, z, alcance, semente);

/** MA3: a água mais perto do ponto, até `alcance` (u): distância à linha dela, força da corrente e quanto é lago. */
export const beiraDoAltoDoRelevo = (x: number, z: number, alcance: number, semente: number): BeiraDoAlto => beiraDoAltoEm(x, z, alcance, semente, baseJogo);

/** 0..1: quanto o ponto está numa rampa da montanha. */
export const rampaDoRelevo = (x: number, z: number, semente: number): number => naRampaDaMontanha(x, z, semente, longeDaAgua);

/** Os eixos das rampas da montanha (`paredoes.eixosDasRampas`). */
export const rampasDoRelevo = (semente: number): Array<Array<readonly [number, number]>> => eixosDasRampas(semente, longeDaAgua);

/** Os paredões gigantes da montanha da semente, e o primeiro (o de melhor lugar) deles. */
export const gigantesDoRelevo = (semente: number): readonly Gigante[] => gigantesDaMontanha(semente, longeDaAgua);
export const giganteDoRelevo = (semente: number): Gigante => gigantesDoRelevo(semente)[0];

/** MA4: o plano da montanha da semente (`paredoes.Plano`). */
export const planoDoRelevo = (semente: number): Plano => planoDaMontanha(semente, longeDaAgua);
/** MA4: a divisa das duas rochas da montanha da semente, e quanto (0..1) a rocha no ponto é granito. */
export const divisaDoRelevo = (semente: number): DivisaDasRochas => divisaDaMontanha(semente, longeDaAgua);
export const granitoDoRelevo = (x: number, z: number, semente: number): number => granitoEm(divisaDoRelevo(semente), x, z);

/** O chão antes do relevo novo (RT8): cortado pela água, com a rocha da montanha. */
const chaoSemFormas = (x: number, z: number, semente: number): number => chaoComAgua(x, z, semente) + paredaoEm(x, z, semente, longeDaAgua);
/** O que as formas do relevo novo leem do mundo. */
export const BASE_DAS_FORMAS: ChaoDeBase = {
  chao: chaoSemFormas,
  borda: (x, z, semente) => (aguaPodeTocar(x, z, 0, 0, semente, baseJogo) ? aguaEm(x, z, semente, baseJogo).borda : -Infinity),
  fora: (x, z, semente) => foraDaAguaEm(x, z, semente, baseJogo),
  perto: (x, z, alcance, semente) => aguaPertoEm(x, z, alcance, semente, baseJogo),
};

/** Altura do chão do jogo no ponto: a base, escavada pela água onde ela toca. */
export function alturaProcedural(x: number, z: number, semente = SEMENTE_MUNDO): number {
  return chaoComFormas(x, z, semente, BASE_DAS_FORMAS);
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
