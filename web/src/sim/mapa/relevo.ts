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
import { SEMENTE_MUNDO, TAMANHO_CHUNK, elevacao } from './campo';
import {
  aguaEm, turbidezEm,
  aguaPodeTocar,
  baciasDescritasNaArea,
  bocasNaArea,
  type Bacia,
  decorDaMargem,
  distanciaDaAguaEm,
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
import { chaveDoMundo, comMontanha } from './montanha';
import { giganteDaMontanha, eixosDasRampas, naRampaDaMontanha, paredaoEm, type Gigante, type LongeDaAgua } from './paredoes';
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
function guardarPorLadrilho(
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

/**
 * N3b: as plantas da beira de um chunk inteiro, guardadas. A flora (taboa,
 * nenúfar) e a grama (molhos de junco e ciperácea) pedem o mesmo chunk: a
 * consulta custa ~440 ms por janela de 80 u (é o `aguaEm` perto da água,
 * ~36 µs por ponto) e sem a memória ela rodaria duas vezes.
 */
const plantasDoLadrilho = guardarPorLadrilho((tx, tz, semente) => {
  const L = TAMANHO_CHUNK;
  const x0 = tx * L, z0 = tz * L;
  return aguaPodeTocar(x0, z0, L, L, semente, baseJogo) ? plantasDaBeira(x0, z0, x0 + L, z0 + L, semente, baseJogo) : [];
});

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

/** Só os juncos de `plantasDaBeiraDoRelevo`, sem a memória por chunk (para quem procura junco perto de um ponto). */
export function juncosDaBeiraDoRelevo(x0: number, z0: number, x1: number, z1: number, semente = SEMENTE_MUNDO): PlantaBeira[] {
  return aguaPodeTocar(x0, z0, x1 - x0, z1 - z0, semente, baseJogo) ? plantasDaBeira(x0, z0, x1, z1, semente, baseJogo, true) : [];
}

/**
 * FL1c: as moitas de esconder do meio da mata (`beira_plantas.moitasDaMata`)
 * com o ponto no retângulo, guardadas por ladrilho de chunk como as da beira
 * (a grama, o abrigo e a sombra pedem o mesmo chunk). Nada no 1×.
 */
const moitasMataDoLadrilho = guardarPorLadrilho((tx, tz, semente) => {
  const L = TAMANHO_CHUNK;
  return moitasDaMata(tx * L, tz * L, (tx + 1) * L, (tz + 1) * L, semente, (x, z) => aguaComBordaEm(x, z, semente).borda);
});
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

/** O chão já cortado pela água, sem os paredões. */
const chaoComAgua = (x: number, z: number, semente: number): number =>
  (aguaPodeTocar(x, z, 0, 0, semente, baseJogo) ? aguaEm(x, z, semente, baseJogo).chao : baseJogo(x, z, semente));
/** Distância (u, até `alcance`) à água do maciço liso, e o chão dele, para os degraus e as rampas da montanha. */
const longeDaAgua: LongeDaAgua = Object.assign(
  (x: number, z: number, alcance: number, semente: number) => distanciaDaAguaEm(x, z, alcance, semente, baseJogo), { chao: chaoComAgua });

/** Distância (u, até `alcance`) à água no ponto, contínua (a `borda` de `aguaComBordaEm` acaba na caixa do rio). */
export const distanciaDaAguaDoRelevo = (x: number, z: number, alcance: number, semente: number): number => longeDaAgua(x, z, alcance, semente);

/** 0..1: quanto o ponto está numa rampa da montanha. */
export const rampaDoRelevo = (x: number, z: number, semente: number): number => naRampaDaMontanha(x, z, semente, longeDaAgua);

/** Os eixos das rampas da montanha (`paredoes.eixosDasRampas`). */
export const rampasDoRelevo = (semente: number): Array<Array<readonly [number, number]>> => eixosDasRampas(semente, longeDaAgua);

/** O paredão gigante da montanha da semente. */
export const giganteDoRelevo = (semente: number): Gigante => giganteDaMontanha(semente, longeDaAgua);

/** Altura do chão do jogo no ponto: a base, escavada pela água onde ela toca. */
export function alturaProcedural(x: number, z: number, semente = SEMENTE_MUNDO): number {
  return chaoComAgua(x, z, semente) + paredaoEm(x, z, semente, longeDaAgua);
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
