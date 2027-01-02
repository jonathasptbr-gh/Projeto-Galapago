/**
 * O QUE HÁ NA TERRA NUA (LC5b): o cascalho, a pedra e o graveto da trilha de bicho e da clareira de terra. A maior parte está
 * presa, cortada pelo chão, e não sai do lugar; a solta é pequena e pousada. A pedra vem em grupinhos, mais na borda que no
 * meio pisado; o graveto cai das árvores, na terra e no capim sob elas. Cada célula de mundo sorteia as suas: a mesma
 * célula dá as mesmas em qualquer chunk ou janela. A folha vai com as folhas do chunk (`folhas_chao`).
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
import { raioDaCopa } from './folhas_chao';
import { aguaComBordaEm } from './relevo';
import { BIOMAS_TERRA } from './campo';
import { pesosHabitat } from './habitat';
import { hash2, ruidoValor, smoothstep } from './ruido';
import { pertoDaTerra, terraFofa, terraNua } from './terra_nua';
import type { ArvoreMapa } from './vegetacao';

/** O que a peça é, no primeiro número dela. */
export const PEDRA_FIRME = -1, PEDRA_SOLTA = 0, GRAVETO = 1, GRAVETO_PRESO = 2;
/** O galho caído no capim, pousado nele: o que o número passa deste é quanto (u) ele fica sobre o chão. O passo não o empurra; o vento, sim. */
export const GALHO_NO_CAPIM = 3;
export const sobreOChao = (oque: number): number => (oque >= GALHO_NO_CAPIM ? oque - GALHO_NO_CAPIM : 0);
/** A peça está presa ao chão: nada a move. */
export const presaAoChao = (oque: number): boolean => oque === PEDRA_FIRME || oque === GRAVETO_PRESO;
/** Os números de cada peça: o que ela é, o tom (0..1) e a terra em que está (`terraFofa`). */
export const DADOS_DA_PECA = 3;

export interface LoteTerra {
  /** Matriz 4×4 por peça, deitada na encosta: as presas e os galhos do capim, as pedras pequenas, os gravetos soltos, a vaga da outra metade de cada um (tamanho zero) e o cascalho. */
  matrizes: Float32Array;
  dados: Float32Array;
  /** O primeiro graveto solto e quantos são: a vaga da metade do graveto `i` é a `i + gravetos[1]`. */
  gravetos: [number, number];
  /** Menor e maior altura do chão onde há peça. */
  baixo: number;
  alto: number;
}

/** Das peças pequenas, a parte que está solta. */
const SOLTAS = 0.25;
/** Candidatos por célula de 1 u na terra inteira, dentro do grupinho: a chance de cada um, no campo e na mata fechada, e a meia largura (u) da solta e da presa. */
const CASCALHO = { vagas: 16, chance: [0.72, 0.5], raio: [0.016, 0.046], presa: [0.026, 0.056] } as const;
const PEDRA = { vagas: 2, chance: [0.26, 0.24], raio: [0.05, 0.1], presa: [0.06, 0.125] } as const;
/** A pedra maior: a chance por célula e a meia largura (u). */
const MAIOR = { chance: 0.045, raio: [0.15, 0.29] } as const;
/** O centro da presa em relação ao chão, na medida dela: mais da metade da pedra fica na terra, e do galho, torto, as pontas e mais de um terço dele. */
const ENTERRADA = 0.12, GALHO_ENTERRADO = 0.5;
/** Quanto (na grossura dele) o galho preso mergulha de uma ponta à outra. */
const MERGULHA = 0.8;
/** O grupinho de pedra: o tamanho (u) da mancha e do recorte dela, e de quanto a quanto do ruído ela vai do chão limpo ao cheio. */
const GRUPINHO = { mancha: 1.15, recorte: 0.38, de: 0.57, ate: 0.68 } as const;
/** Quanto da pedra o meio pisado perde, e a que distância (u) da grama ele começa. */
const PISADO = { tira: 0.72, longe: 0.5 } as const;
/**
 * O graveto: `porU2` é quantos caem por u² sob a copa de raio (u) `inteira`; a menor dá menos. Cheio até `cheio` raios do tronco, acaba
 * em `acaba`. Longe de toda copa, `perdido`. `nua`: a terra a partir da qual ele aparece entre a grama.
 */
const GRAVETOS = { vagas: 2, porU2: 0.34, maximo: 0.5, inteira: 3.4, cheio: 0.7, acaba: 1.5, perdido: 0.014, nua: 0.12, meio: [0.13, 0.36], raio: [0.009, 0.019], preso: [0.013, 0.027] } as const;
/** O galho no capim: quantos por u² sob a copa cheia, a distância (u) que ele guarda da terra nua, quanto fica sobre o chão e o quanto (gradiente) pende para uma ponta. */
const NO_CAPIM = { porU2: 0.2, maximo: 0.3, longe: 0.6, sobre: [0.06, 0.15], pende: 0.25, meio: [0.2, 0.48], raio: [0.01, 0.025] } as const;
/** Quanto do chão (0..1) é pântano para não haver peça solta. */
const ENGOLE = 0.2, PANTANO = BIOMAS_TERRA.indexOf('pantano');
/** Encosta (gradiente) em que a peça já não para. */
const ESCORRE: readonly [number, number] = [0.7, 1.2];
const S_TERRA = 90017;

/** Quanto (0..1) o ponto é grupinho de pedra: o resto é chão limpo. */
const grupinhoEm = (x: number, z: number): number => smoothstep(GRUPINHO.de, GRUPINHO.ate,
  0.68 * ruidoValor(x / GRUPINHO.mancha, z / GRUPINHO.mancha, S_TERRA + 7) + 0.32 * ruidoValor(x / GRUPINHO.recorte, z / GRUPINHO.recorte, S_TERRA + 8));

interface Lugar { px: number; pz: number; h: (s: number) => number }
interface Copa { x: number; z: number; r: number }
/** Quanto (1: sob uma copa cheia) cai das árvores em volta no ponto. */
function caiEm(copas: readonly Copa[], x: number, z: number): number {
  let soma = 0;
  for (const a of copas) soma += Math.min(1, a.r / GRAVETOS.inteira) * (1 - smoothstep(GRAVETOS.cheio, GRAVETOS.acaba, Math.hypot(a.x - x, a.z - z) / a.r));
  return soma;
}

/**
 * As peças do chunk `(cx, cz)`; `null` onde não há nenhuma. `arvores`: as do chunk e as de até `ALCANCE_FOLHAS` u em volta.
 * Em pedaços; parando ou não, o resultado é o mesmo.
 */
export function* terraDoChunkAosPoucos(
  cx: number, cz: number, semente: number, campo: CampoNiveis | null | undefined, comGrama: (x: number, z: number) => boolean,
  crateras: readonly EdicaoRelevo[] = [], tira?: (x: number, z: number, folga: number) => boolean, arvores: readonly ArvoreMapa[] = [],
): AosPoucos<LoteTerra | null> {
  const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK, chao = (x: number, z: number): number => alturaChao(campo, x, z, semente);
  const grupo = (): { m: number[]; d: number[] } => ({ m: [], d: [] }), firmes = grupo(), pedras = grupo(), gravetos = grupo(), cascalho = grupo();
  const copas: Copa[] = arvores.map((a) => ({ x: a.x, z: a.z, r: raioDaCopa(a) }));
  /** O menor tanto de terra nua a `d` u do ponto: 1 no meio dela. */
  const terraEmVolta = (x: number, z: number, d: number): number => Math.min(terraNua(x + d, z, semente), terraNua(x - d, z, semente), terraNua(x, z + d, semente), terraNua(x, z - d, semente));
  /** O galho que caiu no capim da célula, ou `null`: quase todas não têm, e o sorteio vem antes da conta. */
  const galhoNoCapim = (x: number, z: number): Lugar | null => {
    const h = (s: number): number => hash2(x, z, S_TERRA + 600 + s), px = x + h(0), pz = z + h(1), d = NO_CAPIM.longe;
    if (h(2) >= NO_CAPIM.maximo || h(2) >= NO_CAPIM.porU2 * caiEm(copas, px, pz)) return null;
    return terraNua(px + d, pz, semente) + terraNua(px - d, pz, semente) + terraNua(px, pz + d, semente) + terraNua(px, pz - d, semente) > 0 ? null : { px, pz, h };
  };
  let baixo = Infinity, alto = -Infinity;
  for (let z = z0; z < z0 + TAMANHO_CHUNK; z++) {
    yield;
    for (let x = x0; x < x0 + TAMANHO_CHUNK; x++) {
      if (!comGrama(x, z)) continue;
      const doCapim = galhoNoCapim(x, z);
      if (!doCapim && !pertoDaTerra(x + 0.5, z + 0.5, semente)) continue;
      let algum = false;
      for (let q = 0; q < 9 && !algum; q++) algum = terraNua(x + (q % 3) / 2, z + Math.floor(q / 3) / 2, semente) > 0.15;
      if ((!algum && !doCapim) || aguaComBordaEm(x + 0.5, z + 0.5, semente).borda > -0.9) continue;
      // A lama do pântano, mais alta que a peça, a engole.
      if (pesosHabitat(x, z, undefined, undefined, undefined, undefined, semente)[PANTANO] > ENGOLE) continue;
      const fofa = terraFofa(x + 0.5, z + 0.5, semente), e = 0.3;
      const gx = (chao(x + 0.5 + e, z + 0.5) - chao(x + 0.5 - e, z + 0.5)) / (2 * e), gz = (chao(x + 0.5, z + 0.5 + e) - chao(x + 0.5, z + 0.5 - e)) / (2 * e);
      const fica = 1 - smoothstep(ESCORRE[0], ESCORRE[1], Math.hypot(gx, gz)), entre = (p: readonly [number, number]): number => p[0] + (p[1] - p[0]) * fofa;
      const livre = (px: number, pz: number, folga: number): boolean => !tira?.(px, pz, folga) && !(crateras.length && fundoDeCratera(crateras, px, pz));
      /** O lugar da peça `q`, ou `null` onde ela não cai: `folga` é o raio, e `nua`, a terra de que precisa. */
      const lugar = (sal: number, q: number, chance: number, folga: number, nua: number): Lugar | null => {
        const h = (s: number): number => hash2(x, z, S_TERRA + sal + q * 13 + s), px = x + h(0), pz = z + h(1);
        if (h(2) >= chance * fica || terraNua(px, pz, semente) < nua) return null;
        return livre(px, pz, folga) ? { px, pz, h } : null;
      };
      /** A pedra cai nos grupinhos, e menos no meio pisado, que é onde não há grama por perto. */
      const daPedra = (l: Lugar | null, grupo = true): l is Lugar => {
        if (!l || (grupo && l.h(3) >= grupinhoEm(l.px, l.pz))) return false;
        return l.h(4) >= PISADO.tira * smoothstep(0.6, 1, terraEmVolta(l.px, l.pz, PISADO.longe));
      };
      const por = (g: { m: number[]; d: number[] }, l: Lugar, giro: number, sx: number, sy: number, sz: number, oque: number, pe: number, mergulho = 0): void => {
        const y = chao(l.px, l.pz);
        matrizDeitada(g.m, l.px, y - pe * sy + sobreOChao(oque), l.pz, giro, sx, sy, sz, gx + mergulho * Math.cos(giro), gz + mergulho * Math.sin(giro));
        g.d.push(oque, l.h(9), fofa);
        baixo = Math.min(baixo, y); alto = Math.max(alto, y);
      };
      const porPedra = (l: Lugar, t: { raio: readonly [number, number]; presa: readonly [number, number] }, soltas: typeof pedras): void => {
        const solta = l.h(10) < SOLTAS, r = naFaixa(solta ? t.raio : t.presa, l.h(5) ** 1.5);
        por(solta ? soltas : firmes, l, l.h(6) * 2 * Math.PI, r * (1.02 + 0.38 * l.h(7)), r * (0.62 + 0.28 * l.h(8)), r, solta ? PEDRA_SOLTA : PEDRA_FIRME, solta ? PE_DA_PECA : ENTERRADA);
      };
      if (doCapim && livre(doCapim.px, doCapim.pz, 0.3) && doCapim.h(3) < fica) {
        const l = doCapim, raio = naFaixa(NO_CAPIM.raio, l.h(5)), meio = naFaixa(NO_CAPIM.meio, l.h(7)), sobre = naFaixa(NO_CAPIM.sobre, l.h(8)), pende = Math.min(NO_CAPIM.pende, (0.7 * sobre) / meio);
        por(firmes, l, l.h(6) * 2 * Math.PI, meio, raio, raio, GALHO_NO_CAPIM + sobre, PE_DA_PECA, (2 * l.h(4) - 1) * pende);
      }
      if (!algum) continue;
      for (let q = 0; q < CASCALHO.vagas; q++) {
        const l = lugar(0, q, entre(CASCALHO.chance), 0.04, 0.3);
        if (daPedra(l)) porPedra(l, CASCALHO, cascalho);
      }
      for (let q = 0; q < PEDRA.vagas; q++) {
        const l = lugar(300, q, entre(PEDRA.chance), 0.12, 0.4);
        if (daPedra(l)) porPedra(l, PEDRA, pedras);
      }
      for (let q = 0; q < GRAVETOS.vagas; q++) {
        const l = lugar(400, q, GRAVETOS.maximo / GRAVETOS.vagas, 0.3, GRAVETOS.nua);
        if (!l || l.h(3) * GRAVETOS.maximo >= GRAVETOS.perdido + GRAVETOS.porU2 * caiEm(copas, l.px, l.pz)) continue;
        const solto = l.h(10) < SOLTAS, raio = naFaixa(solto ? GRAVETOS.raio : GRAVETOS.preso, l.h(5)), meio = naFaixa(GRAVETOS.meio, l.h(7)), giro = l.h(6) * 2 * Math.PI;
        if (solto) por(gravetos, l, giro, meio, raio, raio, GRAVETO, PE_DA_PECA);
        else por(firmes, l, giro, meio, raio, raio, GRAVETO_PRESO, GALHO_ENTERRADO, (MERGULHA * raio) / meio);
      }
      const l = lugar(500, 0, MAIOR.chance, 0.3, 0.3);
      if (daPedra(l, false)) {
        const r = naFaixa(MAIOR.raio, l.h(5) ** 1.3);
        por(firmes, l, l.h(6) * 2 * Math.PI, r * (1 + 0.35 * l.h(7)), r * (0.6 + 0.2 * l.h(8)), r, PEDRA_FIRME, ENTERRADA);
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
