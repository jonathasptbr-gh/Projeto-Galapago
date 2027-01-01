/**
 * A ÁRVORE CORTADA (VF1e) — as malhas do que o golpe deixa, feitas das da árvore em pé. Lógica pura.
 *
 * O corte separa a malha do tronco num plano: embaixo fica o **toco**, em cima o **tronco**, e os dois fecham com a mesma tampa
 * redonda. O tronco e a copa guardam o tamanho que tinham de pé; deitados, só o lado de baixo cede, e tanto mais quanto mais
 * fundo entraria no chão. A ordem dos vértices é a mesma de pé e deitada: é ela que deixa a queda passar de uma à outra
 * (`emPe` → `v`) sem troca de malha. A face de baixo do tronco é o teto do [entalhe](./entalhe.ts): de pé, ainda não o atravessou.
 *
 * O espaço é o das caídas (`caidos_malha`): o tronco em +X a partir do toco, na escala do tronco deitado (`sim/corte`).
 */
import { DEITADA, SEP, centrosDosVertices, eixoDeitadoEm } from './arvore_deitada';
import { CORTE_DA_MADEIRA, FORMA_CORTADA, PREFIXO_CAIDO, PREFIXO_COPA_CAIDA, RECENTE } from './caidos_malha';
import { deitarCopa, type ComoDeita, type MalhaCopaDeitavel } from './copa_deitada';
import { misturarHex } from './cor';
import { curvarPonto, type CurvaArvore } from './curva_arvore';
import { ACHA, abrir, alturaDoTeto, fusteDe, fusteEm, passaDoFundo, tetoEm, type Fuste, type Teto } from './entalhe';
import { smoothstep } from './rng';
import { ENTERRA_PE, PE_SEM_RAIZ, pontosNoCorte } from './tronco_grosso';
import type { V3 } from './v3';
import { TAU } from './vec';

/** A altura do toco (u, escala 1): o pé da deitada pousa nele, na altura em que o eixo dela já nasce. */
export const TOCO = DEITADA.eixo.pe - RECENTE.raio;
/** De que lado do tronco ela caiu: as malhas deitadas são feitas em tantos giros, e a queda torce a diferença. */
export const GIROS = 8;
const PASSO_GIRO = TAU / GIROS;
/** Os lados da tampa, e a folga dela por dentro da casca. */
const LADOS = 24, DENTRO = 0.985;
/** Do corte até quanto do tronco (em raios dele) a casca passa de redonda à forma que tinha. */
const ARREDONDA = 1.6;
/** Quanto antes da tampa acaba a peça que o corte pega por dentro da casca (raios). */
const RECUA = 0.05;
/** A altura do aro que fecha a tampa por dentro da casca (raios). */
const ARO = 0.4;

const TOCO_DA_MALHA = `${PREFIXO_CAIDO}_toco`;
/** O nome da malha do toco de um tronco (`Troncos_<Espécie>_<n>`). */
export const nomeDoToco = (tronco: string): string => `${TOCO_DA_MALHA}${SEP}${tronco}`;
/** O nome da malha do tronco deitado, no giro `k`. */
export const nomeDoTroncoCortado = (tronco: string, k: number): string => `${FORMA_CORTADA}_${k}${SEP}${tronco}`;
/** O da copa deitada dele. */
export const nomeDaCopaCortada = (tronco: string, k: number): string => `${PREFIXO_COPA_CAIDA}_cortada_${k}${SEP}${tronco.replace('Troncos_', 'Folhas_')}`;
/** Que peça o nome pede: o giro do tronco ou da copa, `'toco'`, ou `null` se não é de árvore cortada. */
export function pecaCortada(nome: string): number | 'toco' | null {
  if (nome.startsWith(TOCO_DA_MALHA)) return 'toco';
  const m = /_(?:recente_1|cortada)_(\d)@/.exec(nome);
  return m ? Number(m[1]) : null;
}

/** O giro da malha (0 a `GIROS` − 1) de uma árvore de giro `emPe` que deita em `deitada` (rad), e o que sobra (rad). */
export function giroCortado(emPe: number, deitada: number): { k: number; sobra: number } {
  const g = (emPe - deitada) / PASSO_GIRO, n = Math.round(g);
  return { k: ((n % GIROS) + GIROS) % GIROS, sobra: (g - n) * PASSO_GIRO };
}


/** Onde se corta a malha em pé e quanto ela cresce no espaço da deitada. */
export interface MedidaCortada {
  /** A altura do corte, e a escala (u da deitada por u da malha). */
  corte: number; k: number;
  /** O raio do tronco em volta do pé (u da malha) e a altura do eixo no pé da deitada (u dela). */
  raio: number; pe: number;
  /** As tampas: uma por fuste, no meio dele, que nem sempre é o pé da árvore. */
  discos: readonly Fuste[];
}

/** A volta mais fina que isto (da maior) não é um fuste: não ganha tampa. */
const FINA = 0.85;
/** A peça que o corte pega e acaba até esta altura acima dele (raios da tampa) é um resto do pé aberto. */
const RESTO_DO_PE = 4;

interface Caixa { x0: number; x1: number; z0: number; z1: number }
const juntar = (a: Caixa, b: Caixa): Caixa => ({ x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1) });
const grossura = (s: Caixa): number => (s.x1 - s.x0 + s.z1 - s.z0) / 4;


/** As alturas acima do corte em que se mede o fuste (raios dele), e até onde um ponto ainda é dele, e não de galho. */
const ALTURAS = [0.4, 0.8, 1.2, 2.2], DO_FUSTE = 1.3;
/** O fuste `f`, com o que ele afina e se inclina acima do corte `y`: nunca engrossa, que o galho e a raiz não são dele. */
function medirFuste(v: ArrayLike<number>, y: number, f: Fuste): Fuste {
  const sobe: (Fuste & { y: number })[] = [];
  let a = f;
  for (const h of ALTURAS) {
    let s: Caixa | null = null;
    pontosNoCorte(v, y + h * f.r, (x, z) => { if (Math.hypot(x - a.x, z - a.z) < DO_FUSTE * a.r) { const aqui = { x0: x, x1: x, z0: z, z1: z }; s = s ? juntar(s, aqui) : aqui; } });
    if (!s) break;
    const { x0, x1, z0, z1 } = s as Caixa;
    a = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.min(a.r, grossura(s)) };
    sobe.push({ ...a, y: h * f.r });
  }
  return { ...f, sobe };
}

/** O que a malha mostra na altura `y`: o raio médio em volta do pé e os fustes. */
function secaoNoPlano(v: ArrayLike<number>, y: number): { raio: number; discos: Fuste[] } {
  const pai = new Map<string, string>();
  const nome = (i: number): string => `${Math.round(v[i * 3] * 1e3)},${Math.round(v[i * 3 + 1] * 1e3)},${Math.round(v[i * 3 + 2] * 1e3)}`;
  const de = (c: string): string => { let p = c; while ((pai.get(p) ?? p) !== p) p = pai.get(p)!; return p; };
  /** As arestas do triângulo que cruzam o corte. */
  const cruzam = (t: number): { aresta: string; x: number; z: number }[] => [[0, 1], [1, 2], [2, 0]].flatMap(([p, q]) => {
    const i = (t * 3 + p) * 3, j = (t * 3 + q) * 3, a = v[i + 1] - y, b = v[j + 1] - y;
    if (a > 0 === b > 0) return [];
    return [{ aresta: [nome(i / 3), nome(j / 3)].sort().join('|'), x: v[i] + ((v[j] - v[i]) * a) / (a - b), z: v[i + 2] + ((v[j + 2] - v[i + 2]) * a) / (a - b) }];
  });
  const cortes = Array.from({ length: v.length / 9 }, (_, t) => cruzam(t));
  // A volta fechada de cada peça no corte.
  for (const c of cortes) if (c.length > 1) pai.set(de(c[1].aresta), de(c[0].aresta));
  const voltas = new Map<string, Caixa>(), rs: number[] = [];
  for (const { aresta, x, z } of cortes.flat()) {
    const aqui = { x0: x, x1: x, z0: z, z1: z }, volta = de(aresta);
    rs.push(Math.hypot(x, z));
    voltas.set(volta, juntar(voltas.get(volta) ?? aqui, aqui));
  }
  if (!rs.length) return { raio: 0.1, discos: [{ x: 0, z: 0, r: 0.1 }] };
  const ordem = [...voltas.values()].sort((a, b) => grossura(b) - grossura(a)), maior = grossura(ordem[0]), grossas = ordem.filter((s) => grossura(s) >= FINA * maior);
  const fustes: Caixa[] = [];
  for (const s of grossas) {
    // Dois pedaços do mesmo fuste se cruzam; o outro fuste fica ao lado.
    const x = (s.x0 + s.x1) / 2, z = (s.z0 + s.z1) / 2, j = fustes.findIndex((o) => x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1);
    if (j < 0) fustes.push(s);
    else fustes[j] = juntar(fustes[j], s);
  }
  const longe = Math.max(...rs), fora = rs.filter((r) => r > 0.4 * longe);

  return { raio: fora.reduce((s, r) => s + r, 0) / fora.length, discos: fustes.map((s) => medirFuste(v, y, { x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2, r: grossura(s) })) };
}

/** A medida do tronco cuja árvore vai até `topo` (u da malha) e tem o pé de altura `pe`. */
export function medirCortada(tronco: { v: ArrayLike<number> }, topo: number, pe: number): MedidaCortada {
  const enterra = ENTERRA_PE * (pe > 0 ? pe : PE_SEM_RAIZ), k = (DEITADA.fim + TOCO) / (topo - enterra), corte = enterra + TOCO / k;
  const secao = secaoNoPlano(tronco.v, corte);
  return { corte, k, ...secao, pe: TOCO + secao.raio * k };
}

/** O eixo da deitada: nasce apoiado no toco, com a grossura que o tronco tem ali, e chega ao das caídas do mapa. */
const eixoEm = (m: MedidaCortada, X: number): number => eixoDeitadoEm(X) + (m.pe - DEITADA.eixo.pe) * (1 - smoothstep(0, 1.8, X));
/** O que cede para baixo: inteiro junto do eixo, e cada vez menos perto do piso, que não passa. */
const cede = (u: number, folga: number): number => (u >= 0 ? u : -folga * (1 - Math.exp(u / folga)));

/** Como a cortada deita: no tamanho que tinha; só o lado de baixo cede. */
export function comoDeitaCortada(m: MedidaCortada): ComoDeita {
  return {
    k: m.k,
    ponto: (x, y, z, piso) => {
      const X = (y - m.corte) * m.k, eixo = eixoEm(m, X);
      return [X, eixo + cede(-x * m.k, eixo - piso), z * m.k];
    },
    achata: (x, X, piso) => (x <= 0 ? 1 : Math.max(0.2, Math.exp((-x * m.k) / (eixoEm(m, X) - piso)))),
  };
}

/** Uma peça da cortada: a malha deitada e, na mesma ordem, cada vértice com a árvore ainda de pé (`emPe`, no espaço da deitada; `casca`, no da malha do asset, de onde o desenho da casca sai). */
export interface PecaCortada { v: number[]; c: string[]; tri: number; emPe: Float32Array; casca: number[] }

/** A árvore em pé no espaço da deitada: o eixo dela é o do pé da deitada. */
function emPeDe(v: ArrayLike<number>, m: MedidaCortada): Float32Array {
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i += 3) {
    out[i] = (v[i + 1] - m.corte) * m.k;
    out[i + 1] = m.pe - v[i] * m.k;
    out[i + 2] = v[i + 2] * m.k;
  }
  return out;
}

/** A malha girada `k` passos em volta do tronco. */
function girar(v: ArrayLike<number>, k: number): number[] {
  const c = Math.cos(k * PASSO_GIRO), s = Math.sin(k * PASSO_GIRO), out = new Array<number>(v.length);
  for (let i = 0; i < v.length; i += 3) {
    out[i] = v[i] * c + v[i + 2] * s;
    out[i + 1] = v[i + 1];
    out[i + 2] = v[i + 2] * c - v[i] * s;
  }
  return out;
}

/** Um canto do polígono: o lugar e a cor. */
type Canto = [V3, string];
/** A parte do polígono em que `f` não é negativa. */
function recortar(poli: readonly Canto[], f: (p: V3) => number): Canto[] {
  const out: Canto[] = [], alto = poli.map(([p]) => f(p));
  for (let i = 0; i < poli.length; i++) {
    const j = (i + 1) % poli.length, [a, b] = [poli[i], poli[j]], fica = alto[i] >= 0;
    if (fica) out.push(a);
    if (fica === alto[j] >= 0 || alto[i] === alto[j]) continue;
    const u = alto[i] / (alto[i] - alto[j]);
    out.push([[0, 1, 2].map((e) => a[0][e] + (b[0][e] - a[0][e]) * u) as V3, fica ? a[1] : b[1]]);
  }
  return out;
}

/**
 * O lado de cima ou de baixo do corte, com a casca redonda junto dele e as tampas (`discos`: as da malha já girada). Com `tetos`, a
 * de cima de uma árvore ainda de pé: aberta até eles, com tampa só no que se abriu.
 */
function metade(tronco: { v: ArrayLike<number>; c: readonly string[] }, m: MedidaCortada, acima: boolean, discos = m.discos, tetos: readonly Teto[] = []): { v: number[]; c: string[]; daCasca: number } {
  const v: number[] = [], c: string[] = [], lado = acima ? 1 : -1, emPe = tetos.length > 0;
  /** A altura do corte em `(x, z)`. */
  const noCorte = ([x, , z]: V3): number => m.corte + alturaDoTeto(tetos, x, z);
  const por = (p: V3, cor: string): void => {
    const d = fusteEm(fusteDe(discos, p[0], p[2]), p[1] - m.corte), r = Math.hypot(p[0] - d.x, p[2] - d.z) / d.r;
    // O galho e as peças de dentro ficam onde estão: empurradas para a beira, furariam a casca.
    const longe = Math.abs(p[1] - noCorte(p)), w = (1 - smoothstep(0, ARREDONDA * d.r, longe)) * smoothstep(0.55, 0.8, r);
    const f = w > 0 && r < 3 ? (r + (1 - r) * w) / r : 1;
    // O que é cortado dentro do tronco para um fio antes da tampa: rente a ela, riscava a madeira.
    const recua = r < 0.8 && longe < 1e-9 ? lado * RECUA * d.r : 0;
    const x = d.x + (p[0] - d.x) * f, z = d.z + (p[2] - d.z) * f;
    // A beira que anda para o lado acompanha o teto, que ali é mais alto ou mais baixo.
    v.push(x, p[1] + recua + (emPe ? w * (noCorte([x, 0, z]) - noCorte(p)) : 0), z);
    c.push(cor);
  };
  const P = (i: number): V3 => [tronco.v[i * 3], tronco.v[i * 3 + 1], tronco.v[i * 3 + 2]];
  const doCorte = [([, y]: V3): number => (y - m.corte) * lado], planos = [...doCorte, ...tetos.map((t) => ([x, y, z]: V3): number => y - m.corte - passaDoFundo(t, x, z))];
  const boca = m.corte + tetos.reduce((h, t) => Math.max(h, t.boca), 0);
  /** O triângulo passa pelo que se abriu? O galho baixo, longe do tronco ou acima da boca, não. */
  const naBoca = (ps: readonly V3[]): boolean => ps.some((p) => p[1] < boca) && ps.some(([x, , z]) => discos.some((d) => Math.hypot(x - d.x, z - d.z) < 2 * d.r));
  for (let t = 0; t + 2 < tronco.c.length; t += 3) {
    const ps = [P(t), P(t + 1), P(t + 2)], poli = (naBoca(ps) ? planos : doCorte).reduce<Canto[]>(recortar, ps.map((p, e) => [p, tronco.c[t + e]]));
    for (let k = 2; k < poli.length; k++) for (const q of [0, k - 1, k]) por(...poli[q]);
  }
  const daCasca = v.length, corDaCasca = c[0] ?? CORTE_DA_MADEIRA.casca, { casca, cerne, anel, miolo } = CORTE_DA_MADEIRA;
  /** A tampa: a beira escura da casca, a madeira clara, um anel e o miolo. */
  const aros: readonly (readonly [number, string])[] = [[DENTRO, casca], [0.9, cerne], [0.55, misturarHex(cerne, anel, 0.35)], [0.5, cerne], [0.12, miolo]];
  const tri = (d: Fuste, ps: readonly [V3, V3, V3], cs: readonly [string, string, string]): void => {
    // Vista de fora em sentido horário, como o asset: por cima no toco, por baixo no tronco.
    const cantos = (acima ? [0, 1, 2] : [0, 2, 1]).map((q): Canto => [ps[q], cs[q]]);
    // Com a árvore de pé, só o que se abriu, cada teto até onde é o mais alto.
    for (const t of emPe ? tetos : [null]) {
      const poli = !t ? cantos : tetos.reduce<Canto[]>((l, o) => recortar(l, ([x, , z]) => passaDoFundo(t, x, z) - (o === t ? 0 : passaDoFundo(o, x, z))), cantos);
      for (let k = 2; k < poli.length; k++) for (const q of [0, k - 1, k]) {
        const [[x0, y0, z0], cor] = poli[q];
        // No teto, o tronco já é mais fino que no fundo do corte.
        let [x, y, z] = [x0, y0, z0];
        for (let n = 0; n < (t ? ACHA : 1); n++) {
          y = y0 + (t ? passaDoFundo(t, x, z) : 0);
          const s = fusteEm(d, y - m.corte), k = s.r / d.r;
          x = s.x + (x0 - d.x) * k;
          z = s.z + (z0 - d.z) * k;
        }
        v.push(x, y, z);
        c.push(cor);
      }
    }
  };
  for (const d of discos) for (let k = 0; k < LADOS; k++) {
    const no = (j: number, q: number): V3 => [d.x + Math.cos((q / LADOS) * TAU) * aros[j][0] * d.r, m.corte, d.z + Math.sin((q / LADOS) * TAU) * aros[j][0] * d.r];
    for (let j = 0; j + 1 < aros.length; j++) {
      const [a, b] = [aros[j][1], aros[j + 1][1]];
      tri(d, [no(j, k), no(j + 1, k), no(j, k + 1)], [a, b, a]);
      tri(d, [no(j, k + 1), no(j + 1, k), no(j + 1, k + 1)], [a, b, b]);
    }
    // Um aro curto por dentro da casca: onde os pedaços do tronco não se tocam, a tampa não fica no ar.
    const aro = ([x, , z]: V3): V3 => [x, m.corte + lado * ARO * d.r, z], [a, b] = [no(0, k), no(0, k + 1)];
    tri(d, [a, b, aro(a)], [corDaCasca, corDaCasca, corDaCasca]);
    tri(d, [b, aro(b), aro(a)], [corDaCasca, corDaCasca, corDaCasca]);
    const fim = aros.length - 1;
    tri(d, [no(fim, k), [d.x, m.corte, d.z], no(fim, k + 1)], [aros[fim][1], miolo, aros[fim][1]]);
  }
  return { v, c, daCasca };
}

/** O toco, no espaço da árvore em pé: desenha-se com a matriz dela. */
export function malhaDoToco(tronco: { v: ArrayLike<number>; c: readonly string[] }, m: MedidaCortada): Omit<PecaCortada, 'emPe'> {
  const { v, c } = metade(tronco, m, false);
  return { v, c, tri: c.length / 3, casca: v };
}

/** O tronco inteiro da árvore de pé com o corte aberto até `tetos`, no espaço dela: o toco e o que há acima. */
export function malhaEntalhada(tronco: { v: ArrayLike<number>; c: readonly string[] }, m: MedidaCortada, tetos: readonly Teto[]): { v: number[]; c: string[] } {
  const baixo = metade(tronco, m, false), cima = metade(tronco, m, true, m.discos, tetos);
  return { v: [...baixo.v, ...cima.v], c: [...baixo.c, ...cima.c] };
}

/** O tronco deitado, com os galhos, no giro `k`. A face do corte abre para cima, o lado de onde o golpe veio. */
export function malhaDoTroncoCortado(tronco: { v: ArrayLike<number>; c: readonly string[] }, m: MedidaCortada, k: number): PecaCortada {

  const virar = <F extends Fuste>(f: F): F => { const [x, , z] = girar([f.x, 0, f.z], k); return { ...f, x, z }; };
  const discos = m.discos.map((d) => ({ ...virar(d), sobe: d.sobe?.map(virar) }));
  const cima = metade({ v: girar(tronco.v, k), c: tronco.c }, m, true, discos), { centros, peca } = centrosDosVertices(cima.v), { ponto } = comoDeitaCortada(m), teto = [tetoEm(discos, -1, 0, 1)];
  const v: number[] = new Array(cima.v.length), porTampa = (cima.v.length - cima.daCasca) / discos.length;
  // O resto do pé aberto, sem ponta por onde achar o meio dos anéis, anda com a tampa.
  const alturas = new Map<number, [number, number]>();
  for (let i = 0; i < cima.daCasca; i += 3) {
    const y = cima.v[i + 1], [y0, y1] = alturas.get(peca[i / 3]) ?? [y, y];
    alturas.set(peca[i / 3], [Math.min(y0, y), Math.max(y1, y)]);
  }
  for (let i = 0; i < cima.daCasca; i += 3) {
    const d = discos.reduce((a, b) => (Math.hypot(cima.v[i] - b.x, cima.v[i + 2] - b.z) < Math.hypot(cima.v[i] - a.x, cima.v[i + 2] - a.z) ? b : a)), [y0, y1] = alturas.get(peca[i / 3])!;
    if (y0 < m.corte + RECUA * d.r + 1e-6 && y1 < m.corte + RESTO_DO_PE * d.r) centros.set([d.x, cima.v[i + 1], d.z], i);
  }
  // A tampa anda inteira, pelo meio dela.
  for (let i = cima.daCasca; i < cima.v.length; i += 3) { const d = discos[Math.floor((i - cima.daCasca) / porTampa)]; centros.set([d.x, m.corte, d.z], i); }
  for (let i = 0; i < v.length; i += 3) {
    // Cada anel anda pelo centro dele: o galho que encosta no chão continua redondo.
    const g = ponto(centros[i], centros[i + 1], centros[i + 2], DEITADA.chaoGalho);
    const [x, y, z] = abrir(teto, discos, cima.v[i], g[0] / m.k + cima.v[i + 1] - centros[i + 1], cima.v[i + 2]);
    v[i] = y * m.k;
    v[i + 1] = g[1] - (x - centros[i]) * m.k;
    v[i + 2] = g[2] + (z - centros[i + 2]) * m.k;
  }
  return { v, c: cima.c, tri: cima.c.length / 3, emPe: emPeDe(cima.v, m), casca: girar(cima.v, GIROS - k) };
}

/**
 * A copa deitada no giro `k`, com todas as folhas. Conta do pé do tronco e no tamanho de pé (`medida.k` a menos que o tronco): o shader
 * sorteia a folha que cai e o porte da nova pela matriz da instância, e assim ela é a mesma de pé, caindo e no chão.
 */
export function copaCortada<M extends MalhaCopaDeitavel>(copa: M, m: MedidaCortada, k: number): Omit<M, 'p'> & { tri: number; emPe: Float32Array } {
  const girada = { ...copa, v: girar(copa.v, k), n: girar(copa.n, k) };
  const deitada = deitarCopa(girada, 1, null, comoDeitaCortada(m));
  return { ...deitada, v: deitada.v.map((p, i) => (i % 3 ? p : p + RECENTE.centroCopa) / m.k), emPe: emPeDe(girada.v, m) };
}

/** O que falta à malha em pé para ser a da árvore que estava ali. */
export interface JeitoEmPe {
  /** A escala dela (largura e altura) sobre a da deitada, que na encosta é um pouco menor, e o que a malha deitada girou a menos (rad). */
  largura: number; altura: number; sobra: number;
  /** A curva dela, na malha em pé, e o giro da malha deitada. */
  curva: CurvaArvore | null; giro: number;
  /** O corte que a derrubou, na malha em pé; sem ele, a base é reta. */
  tetos?: readonly Teto[];
}
/** Os vértices de pé (`emPe`) como a árvore os tinha, com a largura, o giro e a curva dela. */
export function vestirEmPe(emPe: Float32Array, m: MedidaCortada, { largura, altura, sobra, curva, giro, tetos }: JeitoEmPe): Float32Array {
  const out = new Float32Array(emPe.length), c = Math.cos(sobra), s = Math.sin(sobra), cg = Math.cos(giro * PASSO_GIRO), sg = Math.sin(giro * PASSO_GIRO);
  for (let i = 0; i < emPe.length; i += 3) {
    let X = emPe[i], x = (m.pe - emPe[i + 1]) / m.k, z = emPe[i + 2] / m.k;
    if (tetos) {
      const p = abrir(tetos, m.discos, x * cg - z * sg, X / m.k, z * cg + x * sg);
      x = p[0] * cg + p[2] * sg;
      z = p[2] * cg - p[0] * sg;
      X = p[1] * m.k;
    }
    if (curva) {
      // Volta ao giro da árvore, curva e gira de novo.
      const p = curvarPonto([x * cg - z * sg, X / m.k + m.corte, z * cg + x * sg], curva);
      x = p[0] * cg + p[2] * sg;
      z = p[2] * cg - p[0] * sg;
      X = (p[1] - m.corte) * m.k;
    }
    out[i] = X * altura;
    out[i + 1] = m.pe - (x * c + z * s) * largura * m.k;
    out[i + 2] = (z * c - x * s) * largura * m.k;
  }
  return out;
}

/** Quanto a árvore que tomba já tem da forma deitada, pela parte do caminho: o lado de baixo só cede perto do chão. */
export const deitando = (parte: number): number => smoothstep(0.45, 1, parte);
