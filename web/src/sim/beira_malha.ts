/**
 * PLANTAS DA BEIRA (N3, 2026-12-13) — a malha gerada no jogo para a
 * taboa, como as raízes do barranco
 * (`raiz_malha`): puras e determinísticas (sem `three`, sem `Math.random`),
 * somadas ao asset da flora quando ele carrega (`flora_detalhada.comRaizes`).
 * O `flora.json` é o asset congelado da oficina e não muda.
 *
 * Espaço local: a touceira nasce em volta da origem e sobe em +Y. Formato do asset: `v` em trios, `c` uma
 * cor por vértice. O material é o da taboa (`flora_vento`, dupla
 * face), então folha é fita de uma face só, com o contorno macio recortado no
 * pixel (`fo`, `folha_recortada`).
 *
 * Altura (escala 1): taboa ~1,37 u, um pouco acima das hastes do junco
 * (`JUNCO_ALTURA`), com a folha fina, até o dobro da haste dele (R59).
 *
 * R60: cada folha e cada haste (com a espiga e a ponta) é um grupo (`fr`,
 * `frondes`, `pivo`), que o shader gira inteiro pelo pé (`sim/fronde`).
 *
 * N3b: o junco, a ciperácea e o nenúfar saíram daqui. Eram touceiras de
 * ~55–220 triângulos (e um `InstancedMesh` por variante por chunk); viraram
 * cartões de 4 triângulos na camada `beira` da grama (molhos cruzados; o
 * nenúfar, um cartão deitado que boia com a cheia)
 * (`sim/mapa/beira_plantas.cartoesDaBeira`, `grama_view`), que é o que deixa
 * a densidade de touceira fechada caber no orçamento.
 */
import { misturarHex } from './cor';
import { centrosDosGrupos, type GruposDeFronde } from './fronde';
import { lugarNaFolha } from './lugar_folha';
import { sorteio } from './rng';
import type { V3 } from './v3';

export interface MalhaBeira extends GruposDeFronde {
  v: number[];
  c: string[];
  /** O lugar na folha de cada vértice (`lugarNaFolha`); zero na espiga. */
  fo: number[];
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

/** Onde a folha dobra, em 1/12 do comprimento (o passo de `lugarNaFolha`): mais junto no alto, onde ela verga mais. */
const FOLHA_JUNTAS = [0, 3, 5, 8, 10, 12].map((k) => k / 12);
/** A haste vale como o meio de uma folha: a mesma cor da estação, sem recorte. */
const NA_HASTE = lugarNaFolha('fita', 10 / 12, 0.5);

class Construtor {
  v: number[] = [];
  c: string[] = [];
  private readonly fo: number[] = [];
  private readonly fr: number[] = [];
  private grupo = -1;
  /** Os triângulos daqui em diante são de um grupo novo (uma folha ou uma haste). */
  novoGrupo(): void {
    this.grupo++;
  }
  tri(a: V3, b: V3, d: V3, ca: string, cb: string, cd: string, fo: readonly number[] = [0, 0, 0]): void {
    this.v.push(a[0], a[1], a[2], b[0], b[1], b[2], d[0], d[1], d[2]);
    this.fo.push(...fo);
    this.c.push(ca, cb, cd);
    this.fr.push(this.grupo);
  }
  malha(): MalhaBeira {
    return { v: this.v, c: this.c, fo: this.fo, tri: this.c.length / 3, ...centrosDosGrupos(this.v, this.fr) };
  }
  /** Fita de largura constante ao longo de `eixo(t)`, na direção horizontal `lado`: o contorno da folha quem corta é o pixel (`lugarNaFolha`). */
  folha(eixo: (t: number) => V3, meia: number, lado: [number, number], base: string, ponta: string): void {
    const borda = (t: number, sinal: number): V3 => {
      const p = eixo(t);
      return [p[0] + lado[0] * meia * sinal, p[1], p[2] + lado[1] * meia * sinal];
    };
    for (let s = 0; s + 1 < FOLHA_JUNTAS.length; s++) {
      const t0 = FOLHA_JUNTAS[s], t1 = FOLHA_JUNTAS[s + 1], c0 = misturarHex(base, ponta, t0), c1 = misturarHex(base, ponta, t1);
      const a = borda(t0, -1), b = borda(t0, 1), d = borda(t1, 1), e = borda(t1, -1);
      const na = (t: number, v: number): number => lugarNaFolha('fita', t, v);
      this.tri(a, b, d, c0, c0, c1, [na(t0, 0), na(t0, 1), na(t1, 1)]);
      this.tri(a, d, e, c0, c1, c1, [na(t0, 0), na(t1, 1), na(t1, 0)]);
    }
  }
  /**
   * Peça redonda em volta de `eixo(y)`: um anel de `lados` lados por `[altura, raio, cor]`. O raio zero fecha em
   * ponta; `lugar`, o `fo` da peça inteira. A luz redonda quem dá é a `flora_detalhada` (`amaciarNormais`).
   */
  torno(eixo: (y: number) => V3, lados: number, aneis: readonly (readonly [number, number, string])[], lugar = 0): void {
    const no = ([y, raio]: readonly [number, number, string], k: number): V3 => {
      const c = eixo(y), a = (k / lados) * Math.PI * 2;
      return [c[0] + Math.cos(a) * raio, c[1], c[2] + Math.sin(a) * raio];
    };
    for (let s = 0; s + 1 < aneis.length; s++) {
      const p = aneis[s], q = aneis[s + 1];
      for (let k = 0; k < lados; k++) {
        if (q[1] > 0) this.tri(no(p, k), no(q, k + 1), no(q, k), p[2], q[2], q[2], [lugar, lugar, lugar]);
        if (p[1] > 0) this.tri(no(p, k), no(p, k + 1), no(q, k + 1), p[2], p[2], q[2], [lugar, lugar, lugar]);
      }
    }
  }
}

/**
 * Folha arqueada: sai da base inclinada `abre` (rad da vertical) no rumo
 * `ang`, sobe `comp` e verga para fora (a ponta pende com `verga`).
 */
function folhaArqueada(cons: Construtor, ang: number, comp: number, larg: number, abre: number, verga: number,
  base: string, ponta: string, origem: V3): void {
  const dx = Math.cos(ang), dz = Math.sin(ang);
  cons.folha((t) => {
    // Ângulo da vertical cresce com t (a folha verga).
    const fora = comp * (Math.sin(abre) * t + verga * t * t);
    return [origem[0] + dx * fora, origem[1] + comp * (Math.cos(abre) * t - verga * 0.55 * t * t * t), origem[2] + dz * fora];
  }, larg / 2, [-dz, dx], base, ponta);
}

/** A cor da espiga. */
const ESPIGA = '#4a3020';

/**
 * Taboa: 7–10 folhas longas em fita, eretas e com a ponta caindo, verde-
 * amareladas; 1–3 hastes redondas em arco, com a espiga marrom-escura de topo e
 * pé arredondados (o "charuto") e a ponta fina por cima.
 */
function taboa(r: () => number): MalhaBeira {
  const cons = new Construtor();
  const n = 7 + Math.floor(r() * 4);
  for (let f = 0; f < n; f++) {
    const ang = r() * Math.PI * 2;
    const comp = 0.97 + 0.36 * r();
    cons.novoGrupo();
    folhaArqueada(cons, ang, comp, 0.048 + 0.014 * r(), 0.06 + 0.12 * r(), 0.12 + 0.22 * r(),
      '#46602f', r() < 0.3 ? '#a8aa62' : '#8a9c55', [(r() - 0.5) * 0.06, 0, (r() - 0.5) * 0.06]);
  }
  const hastes = 1 + Math.floor(r() * 3);
  for (let h = 0; h < hastes; h++) {
    const ang = r() * Math.PI * 2;
    const ox = Math.cos(ang) * 0.03, oz = Math.sin(ang) * 0.03;
    const alto = 0.98 + 0.23 * r();
    const lean = 0.035 + 0.055 * r();
    const dx = Math.cos(ang), dz = Math.sin(ang);
    cons.novoGrupo();
    // A haste, a espiga e a ponta seguem o mesmo arco: cada uma nasce por dentro da outra, sem emenda à vista.
    const arco = (y: number): V3 => { const sai = lean * (y / alto) ** 2; return [ox + dx * sai, y, oz + dz * sai]; };
    cons.torno(arco, 3, [0, 0.5, 1].map((t) => [alto * t, 0.0085 - 0.0015 * t, misturarHex('#4d6533', '#6d7f45', t)] as const), NA_HASTE);
    const R = 0.026;
    cons.torno(arco, 6, [
      [alto - 0.55 * R, 0, ESPIGA], [alto, 0.76 * R, ESPIGA], [alto + 0.02, R, ESPIGA],
      [alto + 0.135, R, ESPIGA], [alto + 0.155, 0.76 * R, '#5a3a26'], [alto + 0.155 + 0.55 * R, 0, '#5a3a26'],
    ]);
    // A ponta fina acima da espiga.
    cons.torno(arco, 3, [[alto + 0.155, 0.007, '#7a6a48'], [alto + 0.28, 0, '#9a8a60']]);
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
