/**
 * RAÍZES DO BARRANCO (R2, ajuste do operador em 2026-12-13) — malhas pequenas
 * de raízes que pendem da borda do barranco, do tamanho da grama de cima.
 *
 * Geradas aqui, puras e determinísticas (sem `three`, sem `Math.random`), e
 * somadas ao asset da flora quando ele carrega (`flora_detalhada`): o
 * `flora.json` é o asset congelado da oficina (24 malhas, conferido byte a
 * byte), então as raízes não moram nele.
 *
 * Espaço local: a raiz nasce em volta da origem, desce em −Y e se inclina
 * para +Z — o lado da água; a instância gira +Z para fora da parede. Mesmo
 * formato do asset (`v` em trios, `c` uma cor por vértice, frente horária
 * vista de fora, a convenção que `makeGeometry` inverte).
 */

import { misturarHex } from './cor';
import { sorteio } from './rng';
import { cruz, ponto, sub, type V3 } from './v3';

export interface MalhaRaiz {
  v: number[];
  c: string[];
  tri: number;
}

/** Variantes geradas (`Raizes_0`..). */
export const VARIANTES_RAIZ = 3;
/**
 * Quanto a raiz desce por unidade que sai da parede, com folga (a malha se
 * inclina 0,3–0,42 para fora a cada 1 que desce, quase vertical): quem a planta estica o +Z
 * até a raiz descer menos que a encosta do chão desenhado.
 */
export const RAIZ_DESCE_POR_SAIR = 3.3;
/** Inclinação do chão desenhado (queda por u) a partir da qual ele é parede. */
export const RAIZ_PAREDE = 2;
/** Quanto a raiz pode esticar para fora seguindo a parede (ela não deita). */
export const RAIZ_ESTICA_MAX = 2;
/** Prefixo dos nomes no asset da flora. */
export const PREFIXO_RAIZ = 'Raizes';

/** Terra-raiz: mais escura junto ao chão, um pouco mais clara na ponta. */
const COR_BASE = '#5a4130';
const COR_PONTA = '#86694c';

/**
 * Uma variante: 3 a 5 fios de 0,15–0,35 u, cada um um tubo de 4 lados
 * afinando de ~2,5 cm a ~5 mm, que desce, se inclina para fora (a parede
 * também se inclina para a água) e ondula em curva; às vezes um galhinho. A
 * luz redonda quem dá é a `flora_detalhada` (`amaciarNormais`).
 */
export function malhaRaiz(variante: number): MalhaRaiz {
  const r = sorteio(0x52a12 + variante * 7919);
  const v: number[] = [];
  const c: string[] = [];
  const tri = (a: V3, b: V3, d: V3, cores: [string, string, string], fora: V3): void => {
    // Frente horária vista de fora (a convenção do asset).
    const ordem = ponto(cruz(sub(b, a), sub(d, a)), fora) > 0 ? [a, d, b] : [a, b, d];
    const cs = ponto(cruz(sub(b, a), sub(d, a)), fora) > 0 ? [cores[0], cores[2], cores[1]] : cores;
    for (const p of ordem) v.push(p[0], p[1], p[2]);
    c.push(...cs);
  };
  const fio = (inicio: V3, comprimento: number, raio0: number, lean: number, lateral: number, segs: number): ((t: number) => V3) => {
    const lados = 4;
    const centros: V3[] = [];
    const raios: number[] = [];
    const fase = r() * Math.PI * 2;
    const centro = (t: number): V3 => [
      inicio[0] + lateral * t + (Math.sin(fase + t * 5) - Math.sin(fase)) * 0.018,
      inicio[1] - comprimento * t,
      inicio[2] + lean * comprimento * t,
    ];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      centros.push(centro(t));
      raios.push(raio0 * (1 - 0.8 * t ** 0.8));
    }
    const anel = (s: number, k: number): V3 => {
      const a = (k / lados) * Math.PI * 2;
      const ce = centros[s];
      return [ce[0] + Math.cos(a) * raios[s], ce[1], ce[2] + Math.sin(a) * raios[s]];
    };
    for (let s = 0; s < segs; s++) {
      const c0 = misturarHex(COR_BASE, COR_PONTA, s / segs), c1 = misturarHex(COR_BASE, COR_PONTA, (s + 1) / segs);
      for (let k = 0; k < lados; k++) {
        const n = (k + 1) % lados;
        const a = anel(s, k), b = anel(s + 1, k), d = anel(s + 1, n), e = anel(s, n);
        const meio = centros[s];
        const fora: V3 = [(a[0] + e[0]) / 2 - meio[0], 0, (a[2] + e[2]) / 2 - meio[2]];
        tri(a, b, d, [c0, c1, c1], fora);
        tri(a, d, e, [c0, c1, c0], fora);
      }
    }
    // Ponta fechada.
    const fim = centros[segs], ponta: V3 = [fim[0], fim[1] - raios[segs] * 2, fim[2]];
    for (let k = 0; k < lados; k++) {
      const n = (k + 1) % lados;
      tri(anel(segs, k), anel(segs, n), ponta, [COR_PONTA, COR_PONTA, COR_PONTA], [0, -1, 0]);
    }
    return centro;
  };
  const fios = 3 + Math.floor(r() * 3);
  for (let f = 0; f < fios; f++) {
    const x = (r() - 0.5) * 0.14;
    const comprimento = 0.15 + 0.2 * r();
    const raio = 0.01 + 0.004 * r();
    const lean = 0.3 + 0.12 * r();
    const lateral = (r() - 0.5) * 0.06;
    const centro = fio([x, 0.02, -0.01], comprimento, raio, lean, lateral, 6);
    if (r() < 0.4) {
      // Galhinho saindo do meio do fio.
      const t = 0.35 + 0.3 * r();
      fio(centro(t), comprimento * 0.45, raio * 0.5, lean + 0.15, (r() - 0.5) * 0.08, 4);
    }
  }
  return { v, c, tri: c.length / 3 };
}

/** As variantes com os nomes do asset (`Raizes_0`..). */
export function malhasDeRaiz(): Record<string, MalhaRaiz> {
  const out: Record<string, MalhaRaiz> = {};
  for (let i = 0; i < VARIANTES_RAIZ; i++) out[`${PREFIXO_RAIZ}_${i}`] = malhaRaiz(i);
  return out;
}
