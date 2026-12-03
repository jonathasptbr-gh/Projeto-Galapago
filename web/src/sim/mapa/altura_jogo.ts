/**
 * ALTURA DO CHÃO DO JOGO (T2 do relevo orgânico) — a consulta única.
 *
 * O terreno desenhado é a malha de triângulos do perfil `jogo` (2 segmentos por
 * célula). Lobo, adversário, grama, flora, POIs, caminho, câmera e água leem a
 * altura AQUI, pela MESMA interpolação triangular da malha — nada mais de
 * `nivel × 0,4` solto. A regra de andar/pular continua por célula (T3 não
 * autorizada): o perfil `jogo` põe o centro de cada célula exatamente na
 * elevação que a regra quantiza, então os dois concordam a meio passo.
 *
 * Puro: sem `three`, DOM ou `Math.random`.
 */
import { alturaEm, chaoDaCelula, criarCampoNiveis, type CampoNiveis } from '../niveis';
import { SEMENTE_MUNDO } from './campo';
import { NIVEL_MAR_RELEVO, RESOLUCAO_RELEVO, alturaProcedural } from './relevo';

/** O perfil do jogo. */
export const PERFIL_JOGO = 'jogo' as const;

/** Superfície do mar (y). */
export const Y_MAR_JOGO = NIVEL_MAR_RELEVO;

/** Altura procedural do perfil do jogo num vértice da treliça (Float32, como no campo). */
function amostraJogo(x: number, z: number, semente: number): number {
  return Math.fround(alturaProcedural(x, z, semente, PERFIL_JOGO));
}

/** Campo de níveis do jogo para o retângulo de células `[x0, x0+largura) × [z0, z0+altura)`. */
export function campoDoJogo(
  x0: number,
  z0: number,
  largura: number,
  altura: number,
  semente: number = SEMENTE_MUNDO,
): CampoNiveis {
  return criarCampoNiveis([x0, z0], largura, altura, RESOLUCAO_RELEVO, (x, z) =>
    alturaProcedural(x, z, semente, PERFIL_JOGO),
  );
}

/**
 * Altura do chão em QUALQUER ponto do mundo, sem campo pronto: os três vértices
 * do triângulo calculados na hora. Dá o mesmo valor que `alturaEm` num campo que
 * cubra o ponto (mesma treliça, mesmo arredondamento Float32, mesma diagonal).
 * Custa 3 amostras do ruído: serve para pontos soltos, não para laços grandes.
 */
export function alturaJogoEm(x: number, z: number, semente: number = SEMENTE_MUNDO): number {
  if (!Number.isFinite(x) || !Number.isFinite(z)) throw new RangeError('ponto não finito');
  const r = RESOLUCAO_RELEVO;
  const u = x * r, v = z * r;
  const ix = Math.floor(u), iz = Math.floor(v);
  const fx = u - ix, fz = v - iz;
  const a = amostraJogo(ix / r, iz / r, semente);
  const d = amostraJogo((ix + 1) / r, (iz + 1) / r, semente);
  if (fx >= fz) {
    const b = amostraJogo((ix + 1) / r, iz / r, semente);
    return a * (1 - fx) + d * fz + b * (fx - fz);
  }
  const s = amostraJogo(ix / r, (iz + 1) / r, semente);
  return a * (1 - fz) + s * (fz - fx) + d * fx;
}

/**
 * Inclinação (graus) do chão do jogo em qualquer ponto, sem campo pronto: o
 * mesmo triângulo e as mesmas diferenças de `niveis.inclinacaoEm` (3 amostras).
 * Independe da janela — a vegetação usa este para a mesma árvore sumir ou
 * ficar venha de que janela vier.
 */
export function inclinacaoJogoEm(x: number, z: number, semente: number = SEMENTE_MUNDO): number {
  if (!Number.isFinite(x) || !Number.isFinite(z)) throw new RangeError('ponto não finito');
  const r = RESOLUCAO_RELEVO;
  const u = x * r, v = z * r;
  const ix = Math.floor(u), iz = Math.floor(v);
  let dx: number, dz: number;
  if (u - ix >= v - iz) {
    const a = amostraJogo(ix / r, iz / r, semente);
    const b = amostraJogo((ix + 1) / r, iz / r, semente);
    const d = amostraJogo((ix + 1) / r, (iz + 1) / r, semente);
    dx = b - a;
    dz = d - b;
  } else {
    const a = amostraJogo(ix / r, iz / r, semente);
    const s = amostraJogo(ix / r, (iz + 1) / r, semente);
    const d = amostraJogo((ix + 1) / r, (iz + 1) / r, semente);
    dx = d - s;
    dz = s - a;
  }
  return (Math.atan(Math.hypot(dx, dz) * r) * 180) / Math.PI;
}

/** O ponto `(x, z)` cai dentro do campo (bordas inclusas)? */
export function dentroDoCampo(c: CampoNiveis, x: number, z: number): boolean {
  return (
    x >= c.origem[0] && z >= c.origem[1] && x <= c.origem[0] + c.largura && z <= c.origem[1] + c.altura
  );
}

/**
 * Altura do chão: do campo quando ele cobre o ponto, senão calculada na hora.
 * `campo` ausente (mapa sem relevo) também cai no cálculo direto.
 */
export function alturaChao(
  campo: CampoNiveis | null | undefined,
  x: number,
  z: number,
  semente: number = SEMENTE_MUNDO,
): number {
  if (campo && dentroDoCampo(campo, x, z)) return alturaEm(campo, x, z);
  return alturaJogoEm(x, z, semente);
}

/**
 * Altura do chão com o campo grampeado nas bordas — para semeio em laço grande
 * em que o ponto fora do campo é descartado depois (a margem da grama): nunca
 * paga o cálculo direto.
 */
export function alturaChaoGrampeada(campo: CampoNiveis, x: number, z: number): number {
  const cx = Math.min(campo.origem[0] + campo.largura, Math.max(campo.origem[0], x));
  const cz = Math.min(campo.origem[1] + campo.altura, Math.max(campo.origem[1], z));
  return alturaEm(campo, cx, cz);
}

/**
 * Base de um objeto de pegada `raio` (tronco, rocha) numa encosta: o MENOR chão
 * entre o centro e quatro pontos da pegada, para nada flutuar no lado baixo.
 */
export function baseNaPegada(
  chaoEm: (x: number, z: number) => number,
  x: number,
  z: number,
  raio: number,
): number {
  let menor = chaoEm(x, z);
  for (const [dx, dz] of [[raio, 0], [-raio, 0], [0, raio], [0, -raio]]) {
    menor = Math.min(menor, chaoEm(x + dx, z + dz));
  }
  return menor;
}

/** O que fica visível em cima: chão ou, se ele estiver submerso, a superfície do mar. */
export function alturaVisivel(chao: number): number {
  return Math.max(chao, Y_MAR_JOGO);
}

/** Chão médio da célula de mundo `(x, z)` (a água de grade usa este). */
export function chaoMedioDaCelula(campo: CampoNiveis, x: number, z: number): number {
  return chaoDaCelula(campo, x, z, 'media');
}
