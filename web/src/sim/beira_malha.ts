/**
 * PLANTAS DA BEIRA (N3, 2026-12-13) — malhas geradas no jogo para a
 * ciperácea, o junco, a taboa e o nenúfar, como as raízes do barranco
 * (`raiz_malha`): puras e determinísticas (sem `three`, sem `Math.random`),
 * somadas ao asset da flora quando ele carrega (`flora_detalhada.comRaizes`).
 * O `flora.json` é o asset congelado da oficina e não muda.
 *
 * Espaço local: a touceira nasce em volta da origem e sobe em +Y (o nenúfar
 * deita em y ≈ 0, a lâmina d'água). Formato do asset: `v` em trios, `c` uma
 * cor por vértice. O material é o do sub-bosque (vento por altura, dupla
 * face), então folha é fita de uma face só.
 *
 * Alturas (escala 1): ciperácea ~0,9 u (a umbela), junco ~1 u, taboa ~1,6 u (a espiga
 * marrom a ~1,3 u), nenúfar folhas de 0,1–0,2 u de raio rente à água. O capim
 * alto da beira (CB2) tem ~0,65 u em média: a ciperácea mistura com ele, o
 * junco e a taboa passam dele, como na natureza.
 */

export interface MalhaBeira {
  v: number[];
  c: string[];
  tri: number;
}

export type EspecieBeira = 'Ciperacea' | 'Junco' | 'Taboa' | 'Nenufar';
export const ESPECIES_BEIRA: readonly EspecieBeira[] = ['Ciperacea', 'Junco', 'Taboa', 'Nenufar'];
/** Variantes de cada espécie (`Beira_Junco_0`..). */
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
 * Ciperácea (a tiririca grande da beira): touceira de 12–16 folhas estreitas
 * e arqueadas, verde-azulada escura, com 3–5 hastes de ~0,8–1 u que passam do
 * capim e terminam na umbela em estrela com o cacho marrom.
 */
function ciperacea(r: () => number): MalhaBeira {
  const cons = new Construtor();
  const n = 12 + Math.floor(r() * 5);
  for (let f = 0; f < n; f++) {
    const ang = (f / n) * Math.PI * 2 + r() * 0.5;
    const comp = 0.6 + 0.25 * r();
    folhaArqueada(cons, ang, comp, 0.06 + 0.02 * r(), 0.15 + 0.4 * r(), 0.3 + 0.3 * r(), 3,
      '#22402c', r() < 0.3 ? '#6f8456' : '#4c6e4a', [(r() - 0.5) * 0.06, 0, (r() - 0.5) * 0.06]);
  }
  // Hastes acima do capim, cada uma com a umbela: 5–7 brácteas em estrela,
  // vergando para fora (é ela que se lê de cima), e o cacho de espiguetas
  // marrom no meio.
  const hastes = 3 + Math.floor(r() * 3);
  for (let h = 0; h < hastes; h++) {
    const ang = r() * Math.PI * 2;
    const alto = 0.78 + 0.22 * r();
    const lean = 0.06 + 0.1 * r();
    const dx = Math.cos(ang), dz = Math.sin(ang);
    cons.fita((t) => [dx * lean * t * t, alto * t, dz * lean * t * t], () => 0.03, [-dz, dx], 2, '#2c4a30', '#4f6c42');
    const topo: V3 = [dx * lean, alto, dz * lean];
    const nb = 5 + Math.floor(r() * 3);
    for (let b = 0; b < nb; b++) {
      const a2 = ang + (b / nb) * Math.PI * 2 + r() * 0.5;
      folhaArqueada(cons, a2, 0.26 + 0.12 * r(), 0.06, 1.1, 0.45, 2, '#2f5a3a', '#5d8a55', topo);
    }
    cons.prisma([topo[0], topo[1] - 0.005, topo[2]], 0.045, 0.04, 5, '#5e4428', '#7a5a34');
  }
  return cons.malha();
}

/**
 * Junco: moita de 18–26 hastes finas e eretas, verde-escuras, algumas com o
 * tufo marrom de flor de lado, perto do topo.
 */
function junco(r: () => number): MalhaBeira {
  const cons = new Construtor();
  const n = 18 + Math.floor(r() * 9);
  for (let f = 0; f < n; f++) {
    const ang = r() * Math.PI * 2;
    const raioBase = 0.07 * Math.sqrt(r());
    const ox = Math.cos(ang) * raioBase, oz = Math.sin(ang) * raioBase;
    const alto = 0.85 + 0.4 * r();
    const lean = 0.04 + 0.12 * r() + raioBase * 0.8;
    const giro = r() * Math.PI * 2;
    const dx = Math.cos(ang), dz = Math.sin(ang);
    cons.fita((t) => [ox + dx * lean * t * t, alto * t, oz + dz * lean * t * t], (t) => 0.026 * (1 - 0.5 * t),
      [Math.cos(giro), Math.sin(giro)], 3, '#2f4a25', r() < 0.25 ? '#8a8a4e' : '#5f7d3a');
    if (r() < 0.3) {
      const t = 0.72 + 0.12 * r();
      cons.prisma([ox + dx * lean * t * t + 0.012, alto * t, oz + dz * lean * t * t], 0.014, 0.05, 3, '#6a5434', '#7d6440');
    }
  }
  return cons.malha();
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

/**
 * Nenúfar: 3–6 folhas redondas com o corte em V, deitadas rente à água, de
 * raios diferentes; às vezes uma flor branca de miolo amarelo.
 */
function nenufar(r: () => number): MalhaBeira {
  const cons = new Construtor();
  const n = 3 + Math.floor(r() * 4);
  for (let f = 0; f < n; f++) {
    const ang = r() * Math.PI * 2;
    const dist = f === 0 ? 0 : 0.12 + 0.2 * r();
    const cx = Math.cos(ang) * dist, cz = Math.sin(ang) * dist;
    const raio = 0.1 + 0.1 * r();
    const corte = r() * Math.PI * 2;
    const y = 0.004 + 0.003 * f;
    const lados = 9;
    const centro: V3 = [cx, y + 0.004, cz];
    const meio = r() < 0.5 ? '#4f8a3a' : '#5c9440';
    const beira = '#3c6a30';
    const abre = 0.42;
    for (let k = 0; k < lados; k++) {
      const a0 = corte + abre / 2 + (k / lados) * (Math.PI * 2 - abre);
      const a1 = corte + abre / 2 + ((k + 1) / lados) * (Math.PI * 2 - abre);
      // Volta horária vista de cima (+Y): a convenção do asset, que o
      // `makeGeometry` inverte para a face de cima.
      cons.tri(centro, [cx + Math.cos(a1) * raio, y + 0.008, cz + Math.sin(a1) * raio],
        [cx + Math.cos(a0) * raio, y + 0.008, cz + Math.sin(a0) * raio], meio, beira, beira);
    }
  }
  if (r() < 0.4) {
    const fx = (r() - 0.5) * 0.2, fz = (r() - 0.5) * 0.2;
    const pet = 7;
    for (let k = 0; k < pet; k++) {
      const a = (k / pet) * Math.PI * 2;
      const b = a + Math.PI / pet;
      const base: V3 = [fx, 0.02, fz];
      cons.tri(base, [fx + Math.cos(a - 0.25) * 0.035, 0.05, fz + Math.sin(a - 0.25) * 0.035],
        [fx + Math.cos(a) * 0.07, 0.075, fz + Math.sin(a) * 0.07], '#e8e4d8', '#f4f1e8', '#fbf9f2');
      cons.tri(base, [fx + Math.cos(a) * 0.07, 0.075, fz + Math.sin(a) * 0.07],
        [fx + Math.cos(b) * 0.04, 0.05, fz + Math.sin(b) * 0.04], '#e8e4d8', '#fbf9f2', '#f4f1e8');
    }
    cons.prisma([fx, 0.03, fz], 0.016, 0.02, 5, '#d8b23a', '#e8c547');
  }
  return cons.malha();
}

const GERADORES: Record<EspecieBeira, (r: () => number) => MalhaBeira> = {
  Ciperacea: ciperacea,
  Junco: junco,
  Taboa: taboa,
  Nenufar: nenufar,
};

/** Uma variante de uma espécie. */
export function malhaBeira(especie: EspecieBeira, variante: number): MalhaBeira {
  const k = ESPECIES_BEIRA.indexOf(especie);
  return GERADORES[especie](sorteio(0xbe17a + k * 104729 + variante * 7919));
}

/** Todas as variantes com os nomes do asset (`Beira_Junco_0`..). */
export function malhasDaBeira(): Record<string, MalhaBeira> {
  const out: Record<string, MalhaBeira> = {};
  for (const e of ESPECIES_BEIRA) {
    for (let i = 0; i < VARIANTES_BEIRA; i++) out[`${PREFIXO_BEIRA}_${e}_${i}`] = malhaBeira(e, i);
  }
  return out;
}
