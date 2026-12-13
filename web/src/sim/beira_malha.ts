/**
 * PLANTAS DA BEIRA (N3, 2026-12-13) — a malha gerada no jogo para a
 * taboa, como as raízes do barranco
 * (`raiz_malha`): puras e determinísticas (sem `three`, sem `Math.random`),
 * somadas ao asset da flora quando ele carrega (`flora_detalhada.comRaizes`).
 * O `flora.json` é o asset congelado da oficina e não muda.
 *
 * Espaço local: a touceira nasce em volta da origem e sobe em +Y. Formato do asset: `v` em trios, `c` uma
 * cor por vértice. O material é o do sub-bosque (vento por altura, dupla
 * face), então folha é fita de uma face só.
 *
 * Altura (escala 1): taboa ~1,6 u (a espiga marrom a ~1,3 u).
 *
 * N3b: o junco, a ciperácea e o nenúfar saíram daqui. Eram touceiras de
 * ~55–220 triângulos (e um `InstancedMesh` por variante por chunk); viraram
 * cartões de 4 triângulos na camada `beira` da grama (molhos cruzados; o
 * nenúfar, um cartão deitado que boia com a cheia)
 * (`sim/mapa/beira_plantas.cartoesDaBeira`, `grama_view`), que é o que deixa
 * a densidade de touceira fechada caber no orçamento.
 */

export interface MalhaBeira {
  v: number[];
  c: string[];
  tri: number;
}

export type EspecieBeira = 'Taboa';
export const ESPECIES_BEIRA: readonly EspecieBeira[] = ['Taboa'];
/** Semente de cada espécie (a mesma da N3, quando havia quatro). */
const SEMENTE_ESPECIE: Record<EspecieBeira, number> = { Taboa: 2 };
/** Variantes de cada espécie (`Beira_Taboa_0`..). */
export const VARIANTES_BEIRA = 2;
/** Prefixo dos nomes no asset da flora (`Beira_<Especie>_<n>`). */
export const PREFIXO_BEIRA = 'Beira';

type V3 = [number, number, number];

function sorteio(semente: number): () => number {
  let s = semente >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function misturar(a: string, b: string, t: number): string {
  const ca = parseInt(a.slice(1), 16), cb = parseInt(b.slice(1), 16);
  const canal = (k: number): number => {
    const x = (ca >> k) & 255, y = (cb >> k) & 255;
    return Math.round(x + (y - x) * Math.min(1, Math.max(0, t)));
  };
  return `#${((canal(16) << 16) | (canal(8) << 8) | canal(0)).toString(16).padStart(6, '0')}`;
}

class Construtor {
  v: number[] = [];
  c: string[] = [];
  tri(a: V3, b: V3, d: V3, ca: string, cb: string, cd: string): void {
    this.v.push(a[0], a[1], a[2], b[0], b[1], b[2], d[0], d[1], d[2]);
    this.c.push(ca, cb, cd);
  }
  malha(): MalhaBeira {
    return { v: this.v, c: this.c, tri: this.c.length / 3 };
  }
  /**
   * Fita (folha ou haste chata) de `segs` segmentos ao longo de `eixo(t)`,
   * largura `larg(t)` na direção horizontal `lado`; o último segmento fecha
   * em ponta. Cor de `base` a `ponta`.
   */
  fita(eixo: (t: number) => V3, larg: (t: number) => number, lado: [number, number], segs: number,
    base: string, ponta: string): void {
    const borda = (t: number, sinal: number): V3 => {
      const p = eixo(t), w = larg(t) * 0.5 * sinal;
      return [p[0] + lado[0] * w, p[1], p[2] + lado[1] * w];
    };
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs, t1 = (s + 1) / segs;
      const c0 = misturar(base, ponta, t0), c1 = misturar(base, ponta, t1);
      const a = borda(t0, -1), b = borda(t0, 1);
      if (s === segs - 1) {
        this.tri(a, b, eixo(1), c0, c0, c1);
      } else {
        const d = borda(t1, 1), e = borda(t1, -1);
        this.tri(a, b, d, c0, c0, c1);
        this.tri(a, d, e, c0, c1, c1);
      }
    }
  }
  /** Prisma vertical de `lados` lados (a espiga da taboa), com tampa em cone. */
  prisma(centro: V3, raio: number, altura: number, lados: number, cor: string, corTopo: string): void {
    const anel = (y: number, k: number): V3 => {
      const a = (k / lados) * Math.PI * 2;
      return [centro[0] + Math.cos(a) * raio, centro[1] + y, centro[2] + Math.sin(a) * raio];
    };
    const topo: V3 = [centro[0], centro[1] + altura + raio * 1.2, centro[2]];
    const fundo: V3 = [centro[0], centro[1] - raio * 0.8, centro[2]];
    for (let k = 0; k < lados; k++) {
      const n = (k + 1) % lados;
      this.tri(anel(0, k), anel(altura, k), anel(altura, n), cor, cor, cor);
      this.tri(anel(0, k), anel(altura, n), anel(0, n), cor, cor, cor);
      this.tri(anel(altura, k), topo, anel(altura, n), corTopo, corTopo, corTopo);
      this.tri(anel(0, k), anel(0, n), fundo, cor, cor, cor);
    }
  }
}

/**
 * Folha arqueada: sai da base inclinada `abre` (rad da vertical) no rumo
 * `ang`, sobe `comp` e verga para fora (a ponta pende com `verga`).
 */
function folhaArqueada(cons: Construtor, ang: number, comp: number, larg: number, abre: number, verga: number,
  segs: number, base: string, ponta: string, origem: V3 = [0, 0, 0]): void {
  const dx = Math.cos(ang), dz = Math.sin(ang);
  const eixo = (t: number): V3 => {
    // Ângulo da vertical cresce com t (a folha verga).
    const fora = comp * (Math.sin(abre) * t + verga * t * t);
    const cima = comp * (Math.cos(abre) * t - verga * 0.55 * t * t * t);
    return [origem[0] + dx * fora, origem[1] + cima, origem[2] + dz * fora];
  };
  cons.fita(eixo, (t) => larg * (1 - 0.75 * t), [-dz, dx], segs, base, ponta);
}

/**
 * Taboa: 7–10 folhas longas em fita, eretas e com a ponta caindo, verde-
 * amareladas; 1–3 hastes com a espiga marrom-escura (o "charuto") e a ponta
 * fina por cima.
 */
function taboa(r: () => number): MalhaBeira {
  const cons = new Construtor();
  const n = 7 + Math.floor(r() * 4);
  for (let f = 0; f < n; f++) {
    const ang = r() * Math.PI * 2;
    const comp = 1.2 + 0.45 * r();
    folhaArqueada(cons, ang, comp, 0.08 + 0.025 * r(), 0.06 + 0.12 * r(), 0.12 + 0.22 * r(), 4,
      '#46602f', r() < 0.3 ? '#a8aa62' : '#8a9c55', [(r() - 0.5) * 0.08, 0, (r() - 0.5) * 0.08]);
  }
  const hastes = 1 + Math.floor(r() * 3);
  for (let h = 0; h < hastes; h++) {
    const ang = r() * Math.PI * 2;
    const ox = Math.cos(ang) * 0.04, oz = Math.sin(ang) * 0.04;
    const alto = 1.15 + 0.3 * r();
    const lean = 0.03 + 0.05 * r();
    const dx = Math.cos(ang), dz = Math.sin(ang);
    cons.fita((t) => [ox + dx * lean * t, alto * t, oz + dz * lean * t], () => 0.018, [-dz, dx], 2, '#4d6533', '#6d7f45');
    const topo: V3 = [ox + dx * lean, alto, oz + dz * lean];
    cons.prisma(topo, 0.035, 0.2, 6, '#4a3020', '#5a3a26');
    // A ponta fina acima da espiga.
    cons.fita((t) => [topo[0], topo[1] + 0.2 + 0.16 * t, topo[2]], () => 0.01, [-dz, dx], 1, '#7a6a48', '#9a8a60');
  }
  return cons.malha();
}

const GERADORES: Record<EspecieBeira, (r: () => number) => MalhaBeira> = {
  Taboa: taboa,
};

/** Uma variante de uma espécie. */
export function malhaBeira(especie: EspecieBeira, variante: number): MalhaBeira {
  const k = SEMENTE_ESPECIE[especie];
  return GERADORES[especie](sorteio(0xbe17a + k * 104729 + variante * 7919));
}

/** Todas as variantes com os nomes do asset (`Beira_Taboa_0`..). */
export function malhasDaBeira(): Record<string, MalhaBeira> {
  const out: Record<string, MalhaBeira> = {};
  for (const e of ESPECIES_BEIRA) {
    for (let i = 0; i < VARIANTES_BEIRA; i++) out[`${PREFIXO_BEIRA}_${e}_${i}`] = malhaBeira(e, i);
  }
  return out;
}
