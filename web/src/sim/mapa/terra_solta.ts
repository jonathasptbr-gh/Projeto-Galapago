/**
 * O QUE ESTÁ SOLTO NA TERRA NUA (LC5b): o cascalho, a pedra pequena e o graveto da trilha de bicho e da clareira de terra,
 * e a pedra maior, meio enterrada, que não sai do lugar. Cada célula de mundo sorteia as suas: a mesma célula dá as mesmas
 * em qualquer chunk ou janela. A folha vai com as folhas do chunk (`folhas_chao`).
 *
 * O lote de um chunk viaja dentro do lote da grama (`LoteGrama.terra`): nasce no Worker com ela e é refeito com ela.
 * Puro: sem `three`, DOM ou `Math.random`.
 */
import type { AosPoucos } from '../aos_poucos';
import type { CampoNiveis } from '../niveis';
import { naFaixa } from '../rng';
import { PE_DA_PECA } from '../terra_solta_malha';
import { alturaChao } from './altura_jogo';
import { TAMANHO_CHUNK } from './campo';
import { matrizDeitada } from './cartao_deitado';
import { fundoDeCratera, type EdicaoRelevo } from './edicao_relevo';
import { aguaComBordaEm } from './relevo';
import { BIOMAS_TERRA } from './campo';
import { pesosHabitat } from './habitat';
import { hash2, ruidoValor, smoothstep } from './ruido';
import { pertoDaTerra, terraFofa, terraNua } from './terra_nua';

/** O que a peça é, no primeiro número dela. */
export const PEDRA_FIRME = -1, PEDRA_SOLTA = 0, GRAVETO = 1;
/** Os números de cada peça: o que ela é, o tom (0..1) e a terra em que está (`terraFofa`). */
export const DADOS_DA_PECA = 3;

export interface LoteTerra {
  /** Matriz 4×4 por peça, deitada na encosta: as firmes, as pedras pequenas, os gravetos, a vaga da outra metade de cada um (tamanho zero) e o cascalho. */
  matrizes: Float32Array;
  dados: Float32Array;
  /** O primeiro graveto e quantos são: a vaga da metade do graveto `i` é a `i + gravetos[1]`. */
  gravetos: [number, number];
  /** Menor e maior altura do chão onde há peça. */
  baixo: number;
  alto: number;
}

/** Candidatos por célula de 1 u na terra inteira: cascalho, pedra pequena e graveto; a chance de cada um, no campo e na mata fechada. */
const CASCALHO = { vagas: 24, chance: [0.8, 0.5], raio: [0.016, 0.046] } as const;
const PEDRA = { vagas: 2, chance: [0.5, 0.42], raio: [0.05, 0.1] } as const;
const GRAVETOS = { vagas: 2, chance: [0.1, 0.5], meio: [0.13, 0.36], raio: [0.009, 0.019] } as const;
/** A pedra maior: a chance por célula e a meia largura (u). Mais da metade dela fica na terra. */
const MAIOR = { chance: 0.085, raio: [0.15, 0.29], pe: 0 } as const;
/** Quanto do chão (0..1) é pântano para não haver peça solta. */
const ENGOLE = 0.2, PANTANO = BIOMAS_TERRA.indexOf('pantano');
/** O cascalho se junta em manchas deste tamanho (u). */
const MANCHA = 0.9;
/** Encosta (gradiente) em que a peça já não para. */
const ESCORRE: readonly [number, number] = [0.7, 1.2];
const S_TERRA = 90017;

/** As peças soltas do chunk `(cx, cz)` e as pedras maiores dele; `null` onde não há terra nua. Em pedaços; parando ou não, o resultado é o mesmo. */
export function* terraDoChunkAosPoucos(
  cx: number, cz: number, semente: number, campo: CampoNiveis | null | undefined, comGrama: (x: number, z: number) => boolean,
  crateras: readonly EdicaoRelevo[] = [], tira?: (x: number, z: number, folga: number) => boolean,
): AosPoucos<LoteTerra | null> {
  const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK, chao = (x: number, z: number): number => alturaChao(campo, x, z, semente);
  const grupo = (): { m: number[]; d: number[] } => ({ m: [], d: [] }), firmes = grupo(), pedras = grupo(), gravetos = grupo(), cascalho = grupo();
  let baixo = Infinity, alto = -Infinity;
  for (let z = z0; z < z0 + TAMANHO_CHUNK; z++) {
    yield;
    for (let x = x0; x < x0 + TAMANHO_CHUNK; x++) {
      if (!comGrama(x, z) || !pertoDaTerra(x + 0.5, z + 0.5, semente)) continue;
      let algum = false;
      for (let q = 0; q < 9 && !algum; q++) algum = terraNua(x + (q % 3) / 2, z + Math.floor(q / 3) / 2, semente) > 0.15;
      if (!algum || aguaComBordaEm(x + 0.5, z + 0.5, semente).borda > -0.9) continue;
      // A lama do pântano, mais alta que a peça, a engole.
      if (pesosHabitat(x, z, undefined, undefined, undefined, undefined, semente)[PANTANO] > ENGOLE) continue;
      const fofa = terraFofa(x + 0.5, z + 0.5, semente), e = 0.3;
      const gx = (chao(x + 0.5 + e, z + 0.5) - chao(x + 0.5 - e, z + 0.5)) / (2 * e), gz = (chao(x + 0.5, z + 0.5 + e) - chao(x + 0.5, z + 0.5 - e)) / (2 * e);
      const fica = 1 - smoothstep(ESCORRE[0], ESCORRE[1], Math.hypot(gx, gz)), entre = (p: readonly [number, number]): number => p[0] + (p[1] - p[0]) * fofa;
      /** O lugar da peça `q`, ou `null` onde ela não cai: `folga` é o raio, e `nua`, a terra de que precisa. */
      const lugar = (sal: number, q: number, chance: number, folga: number, nua: number): { px: number; pz: number; h: (s: number) => number } | null => {
        const h = (s: number): number => hash2(x, z, S_TERRA + sal + q * 11 + s), px = x + h(0), pz = z + h(1);
        if (h(2) >= chance * fica) return null;
        const t = terraNua(px, pz, semente);
        if (t < nua || h(3) >= smoothstep(nua, 0.9, t) + 0.25) return null;
        return tira?.(px, pz, folga) || (crateras.length && fundoDeCratera(crateras, px, pz)) ? null : { px, pz, h };
      };
      const por = (g: { m: number[]; d: number[] }, px: number, pz: number, giro: number, sx: number, sy: number, sz: number, oque: number, tom: number, pe = PE_DA_PECA): void => {
        const y = chao(px, pz);
        matrizDeitada(g.m, px, y - pe * sy, pz, giro, sx, sy, sz, gx, gz);
        g.d.push(oque, tom, fofa);
        baixo = Math.min(baixo, y); alto = Math.max(alto, y);
      };
      for (let q = 0; q < CASCALHO.vagas; q++) {
        const l = lugar(0, q, entre(CASCALHO.chance), 0.04, 0.3);
        if (!l || l.h(4) > 0.25 + 1.2 * smoothstep(0.3, 0.65, ruidoValor(l.px / MANCHA, l.pz / MANCHA, S_TERRA + 7))) continue;
        const r = naFaixa(CASCALHO.raio, l.h(5) ** 1.5);
        por(cascalho, l.px, l.pz, l.h(6) * 2 * Math.PI, r * (1 + 0.4 * l.h(7)), r * (0.65 + 0.3 * l.h(8)), r, PEDRA_SOLTA, l.h(9));
      }
      for (let q = 0; q < PEDRA.vagas; q++) {
        const l = lugar(300, q, entre(PEDRA.chance), 0.12, 0.45);
        if (!l) continue;
        const r = naFaixa(PEDRA.raio, l.h(5) ** 1.4);
        por(pedras, l.px, l.pz, l.h(6) * 2 * Math.PI, r * (1.05 + 0.35 * l.h(7)), r * (0.6 + 0.25 * l.h(8)), r, PEDRA_SOLTA, l.h(9));
      }
      for (let q = 0; q < GRAVETOS.vagas; q++) {
        const l = lugar(400, q, entre(GRAVETOS.chance), 0.3, 0.35);
        if (!l) continue;
        const raio = naFaixa(GRAVETOS.raio, l.h(5));
        por(gravetos, l.px, l.pz, l.h(6) * 2 * Math.PI, naFaixa(GRAVETOS.meio, l.h(7)), raio, raio, GRAVETO, l.h(9));
      }
      const l = lugar(500, 0, MAIOR.chance, 0.3, 0.3);
      if (l) {
        const r = naFaixa(MAIOR.raio, l.h(5) ** 1.3);
        por(firmes, l.px, l.pz, l.h(6) * 2 * Math.PI, r * (1 + 0.35 * l.h(7)), r * (0.6 + 0.2 * l.h(8)), r, PEDRA_FIRME, l.h(9), MAIOR.pe);
      }
    }
  }
  if (baixo > alto) return null;
  const n = gravetos.d.length / DADOS_DA_PECA, vagas = { m: new Array<number>(n * 16).fill(0), d: gravetos.d }, todos = [firmes, pedras, gravetos, vagas, cascalho];
  return {
    matrizes: Float32Array.from(todos.flatMap((g) => g.m)), dados: Float32Array.from(todos.flatMap((g) => g.d)),
    gravetos: [(firmes.d.length + pedras.d.length) / DADOS_DA_PECA, n], baixo, alto,
  };
}

/** Os buffers que atravessam o Worker sem cópia. */
export const buffersDaTerra = (l: LoteTerra): ArrayBuffer[] => [l.matrizes.buffer as ArrayBuffer, l.dados.buffer as ArrayBuffer];
