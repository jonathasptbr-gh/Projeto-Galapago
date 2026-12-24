/**
 * LC2: as pedras da serra viva. A pedra é o próprio chão que sobressai: a
 * camada de rocha chega à superfície em fiadas (`serra_viva.pontoDaFiada`),
 * cortadas por vãos, com lajes rentes em volta e um ou dois blocos meio
 * enterrados do lado de baixo. No ponto mais alto de cada serra, o castelo de
 * pedra: rochas em ferradura, abertas para sotavento, com um vão que abriga.
 *
 * Puro: cada nó da fiada dá as mesmas pedras em qualquer janela.
 */
import { coroaDoCastelo } from './bancadas_serra';
import { elevacao, sal } from './campo';
import { clareirasPerto } from './clareiras';
import { MONTANHA, chaveDoMundo, pesoDaMontanha } from './montanha';
import { seloTocaArea, type EdicaoRelevo } from './edicao_relevo';
import { distanciaDaAguaDoRelevo, granitoDoRelevo } from './relevo';
import { hash2, ruidoValor, smoothstep } from './ruido';
import { ENTRE_FIADAS, SERRA_VIVA, expostoEm, naFiada, pontoDaFiada, rumoDasFiadas, rumoDoVento, serraEm } from './serra_viva';
import { LAJE, LOMBO, TORRE, type FormaPedra } from '../pedra_malha';

export interface PedraDaSerra {
  forma: Extract<FormaPedra, 'lombo' | 'laje' | 'torre' | 'bloco'>;
  x: number;
  z: number;
  /** Meia escala no chão, e a altura em escalas. */
  escala: number;
  alto: number;
  giro: number;
  /** Quanto (u) ela entra no chão. */
  afunda: number;
  /** Altura (u) do topo sobre o chão, no meio dela. */
  topo: number;
  /** Granito (0) ou rocha em camadas (1). */
  rocha: 0 | 1;
  /** Os círculos que barram; sem eles, ela pisa por cima. */
  pes?: ReadonlyArray<{ x: number; z: number; raio: number; altura: number }>;
  castelo?: true;
  /** A laje do vão do castelo: o abrigo dele. */
  abrigo?: number;
}

/** Passo (u) entre dois nós da fiada; de cada três seguidos, um é sempre vão. */
const PASSO = 3.4;
/** Quanto (u) as pedras de um nó se afastam dele. */
const ALCANCE_DO_NO = 4;
/** O chão até esta tangente leva pedra: acima dela a parede já é a rocha. */
const MANSO = 0.7;
/** Quanto (× a escala) a pedra pode afundar a mais para assentar na encosta. */
const AFUNDA_ATE = 0.4;
/** Distância (u) livre da água. */
const DA_AGUA = 2.2;

/** O castelo: um por célula deste lado (u), no ponto mais alto dela, se nenhum outro mais alto está a `LONGE` u. */
const CELULA_CASTELO = 96;
const AMOSTRA = 8;
const LONGE = 80;
/** A elevação mínima do lugar dele. */
const ALTO_DO_CASTELO = 0.78;
/** O raio (u) da ferradura e o do vão livre no meio. */
export const CASTELO = { raio: 3.7, vao: 1.6, ocupa: 6.5 } as const;

const S_NO = 62003;
const S_CASTELO = 62011;

export interface Castelo { x: number; z: number; /** Para onde a ferradura abre (rad). */ abre: number }

const picos = new Map<string, { x: number; z: number; h: number }>();
const castelos = new Map<string, Castelo | null>();
let mundoDosCastelos = Number.NaN;

function abrirMundo(semente: number): void {
  const mundo = chaveDoMundo(semente);
  if (mundo === mundoDosCastelos && castelos.size < 4096 && picos.size < 4096) return;
  picos.clear();
  castelos.clear();
  mundoDosCastelos = mundo;
}

/** O ponto mais alto da célula. */
function picoDaCelula(i: number, j: number, semente: number): { x: number; z: number; h: number } {
  const chave = `${i},${j}`;
  let p = picos.get(chave);
  if (!p) {
    p = { x: 0, z: 0, h: -1 };
    for (let b = AMOSTRA / 2; b < CELULA_CASTELO; b += AMOSTRA) for (let a = AMOSTRA / 2; a < CELULA_CASTELO; a += AMOSTRA) {
      const x = i * CELULA_CASTELO + a, z = j * CELULA_CASTELO + b, h = elevacao(x, z, semente);
      if (h > p.h) p = { x, z, h };
    }
    picos.set(chave, p);
  }
  return p;
}

/** O castelo da célula `(i, j)`, ou `null`: só no topo que manda na serra em volta. */
export function casteloDaCelula(i: number, j: number, semente: number): Castelo | null {
  abrirMundo(semente);
  const chave = `${i},${j}`, pronto = castelos.get(chave);
  if (pronto !== undefined) return pronto;
  const p = picoDaCelula(i, j, semente);
  let c: Castelo | null = null;
  if (p.h >= ALTO_DO_CASTELO && pesoDaMontanha(p.x, p.z, semente) <= 0) {
    let manda = true;
    for (let b = -1; b <= 1 && manda; b++) for (let a = -1; a <= 1 && manda; a++) {
      const v = a || b ? picoDaCelula(i + a, j + b, semente) : p;
      if (v !== p && Math.hypot(v.x - p.x, v.z - p.z) < LONGE && (v.h > p.h || (v.h === p.h && (a < 0 || (a === 0 && b < 0))))) manda = false;
    }
    if (manda && distanciaDaAguaDoRelevo(p.x, p.z, CASTELO.ocupa + 3, semente) > CASTELO.ocupa + 2
      && !clareirasPerto(p.x - CASTELO.ocupa, p.z - CASTELO.ocupa, p.x + CASTELO.ocupa, p.z + CASTELO.ocupa, semente).length) {
      c = { x: p.x, z: p.z, abre: rumoDoVento(semente) + (hash2(i, j, sal(S_CASTELO, semente)) - 0.5) * 0.8 };
    }
  }
  castelos.set(chave, c);
  return c;
}

/** Os castelos que chegam a `folga` u do retângulo. */
export function castelosNaArea(x0: number, z0: number, x1: number, z1: number, semente: number, folga: number = CASTELO.ocupa): Castelo[] {
  const out: Castelo[] = [], f = folga;
  for (let j = Math.floor((z0 - f) / CELULA_CASTELO); j * CELULA_CASTELO < z1 + f; j++) for (let i = Math.floor((x0 - f) / CELULA_CASTELO); i * CELULA_CASTELO < x1 + f; i++) {
    const c = casteloDaCelula(i, j, semente);
    if (c && c.x > x0 - f && c.x < x1 + f && c.z > z0 - f && c.z < z1 + f) out.push(c);
  }
  return out;
}

type Chao = (x: number, z: number) => number;

/** Quanto (u) o chão cai abaixo do pé da pedra na volta dela: o que falta afundar para ela não ficar no ar. */
function falta(x: number, z: number, meia: number, funda: number, giro: number, base: number, chao: Chao): number {
  const y = chao(x, z), c = Math.cos(giro), s = Math.sin(giro);
  let pior = 0;
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.75, 0.75], [0.75, -0.75], [-0.75, 0.75], [-0.75, -0.75]] as const) {
    const lx = a * meia, lz = b * funda;
    pior = Math.max(pior, y - chao(x + lx * c + lz * s, z - lx * s + lz * c));
  }
  return Math.max(0, pior + 0.05 - base);
}

const rochaEm = (x: number, z: number, semente: number): 0 | 1 => (MONTANHA.ligada && granitoDoRelevo(x, z, semente) > 0.5 ? 0 : 1);

/** Assenta a pedra no chão: afunda o que faltar, e sem apoio encolhe ou não nasce. */
function assentar(p: Omit<PedraDaSerra, 'rocha' | 'topo' | 'pes'>, semente: number, chao: Chao): PedraDaSerra | null {
  for (let q = 0, escala = p.escala; q < 3; q++, escala *= 0.78) {
    const [meia, funda, base, topo] = p.forma === 'lombo' ? [LOMBO.meia, LOMBO.funda, LOMBO.base, LOMBO.topo]
      : p.forma === 'laje' ? [LAJE.largo, LAJE.largo, 0.08, LAJE.topo] : p.forma === 'torre' ? [0.85 * TORRE.largo, 0.7 * TORRE.largo, TORRE.base, TORRE.topo] : [0.7, 0.7, 0.3, 1.1];
    const f = falta(p.x, p.z, meia * escala, funda * escala, p.giro, p.forma === 'laje' ? base : base * escala * p.alto, chao);
    // A do vão fica sempre: é ela que leva o abrigo.
    if (!p.abrigo && f > (p.forma === 'laje' ? 0.07 : AFUNDA_ATE * escala * p.alto)) continue;
    const afunda = p.afunda * (escala / p.escala) + f, alto = topo * escala * p.alto - afunda;
    if (!p.abrigo && alto < (p.forma === 'laje' ? 0.01 : 0.08)) continue;
    const feita: PedraDaSerra = { ...p, escala, afunda, topo: alto, rocha: rochaEm(p.x, p.z, semente) };
    if (p.forma === 'lombo') {
      const c = Math.cos(p.giro), s = Math.sin(p.giro), raio = 0.86 * LOMBO.funda * escala, l = LOMBO.meia * escala - raio;
      feita.pes = [-1, 0, 1].map((e) => ({ x: p.x + e * l * c, z: p.z - e * l * s, raio, altura: alto }));
    } else if (p.forma === 'torre') feita.pes = [{ x: p.x, z: p.z, raio: 0.82 * escala, altura: alto }];
    else if (p.forma === 'bloco' && alto > 0.12) feita.pes = [{ x: p.x, z: p.z, raio: 0.72 * escala, altura: alto }];
    return feita;
  }
  return null;
}

/** As pedras do nó `(k, i)` da fiada: a que aflora, as lajes e os blocos dela. */
function doNo(k: number, i: number, semente: number, chao: Chao, out: PedraDaSerra[]): void {
  const s = sal(S_NO, semente), h = (q: number): number => hash2(k * 64 + q, i, s);
  // Um vão a cada três nós, no mínimo: a fiada nunca fecha a passagem.
  if ((((i + Math.floor(hash2(k, 7, s) * 3)) % 3) + 3) % 3 === 0) return;
  const p = pontoDaFiada(k, (i + 0.5 + 0.3 * (h(0) - 0.5)) * PASSO, semente);
  const serra = serraEm(p.x, p.z, semente);
  if (serra < 0.55) return;
  const exposto = expostoEm(p.x, p.z, semente);
  // Trechos da fiada: a camada aparece onde o solo é raso e some por baixo da terra.
  const trecho = 0.6 * ruidoValor(p.x / 17, p.z / 17, s + 1) + 0.4 * ruidoValor(p.x / 6, p.z / 6, s + 2);
  const forca = smoothstep(0.55, 0.85, serra) * smoothstep(0.62, 0.86, 0.62 * exposto + 0.66 * trecho);
  if (h(1) >= 0.95 * forca) return;
  if (distanciaDaAguaDoRelevo(p.x, p.z, DA_AGUA + 1, semente) < DA_AGUA) return;
  const gx = (chao(p.x + 1, p.z) - chao(p.x - 1, p.z)) / 2, gz = (chao(p.x, p.z + 1) - chao(p.x, p.z - 1)) / 2, g = Math.hypot(gx, gz);
  if (g > MANSO) return;
  // O lado de baixo da fiada (através dela), para onde os blocos caem.
  const a = rumoDasFiadas(semente), nx = -Math.sin(a), nz = Math.cos(a), baixo = gx * nx + gz * nz > 0 ? -1 : 1;
  const escala = 0.55 + 0.85 * h(2) ** 1.5 * (0.5 + 0.5 * exposto) + 0.25 * forca;
  const por = (q: Omit<PedraDaSerra, 'rocha' | 'topo' | 'pes'>): void => {
    if (serraEm(q.x, q.z, semente) < 0.5) return;
    const feita = assentar(q, semente, chao);
    if (feita) out.push(feita);
  };
  // A frente quebrada da camada (+Z da malha) olha para o lado de baixo.
  por({ forma: 'lombo', x: p.x, z: p.z, escala, alto: 0.75 + 0.45 * h(3), giro: -a + (baixo > 0 ? 0 : Math.PI) + (h(4) - 0.5) * 0.3, afunda: 0.06 * escala });
  const lajes = 1 + Math.floor(2.4 * h(5) * (0.4 + exposto));
  for (let q = 0; q < lajes; q++) {
    // Do lado de cima da fiada, onde a camada mergulha no chão, e nas pontas dela.
    const t = (h(10 + 4 * q) - 0.5) * 3.4, w = -baixo * (0.95 + 1.1 * h(11 + 4 * q)) * (0.6 + 0.5 * escala);
    por({ forma: 'laje', x: p.x + t * Math.cos(a) + w * nx, z: p.z + t * Math.sin(a) + w * nz, escala: 0.6 + 0.75 * h(12 + 4 * q), alto: 1, giro: -a + (h(13 + 4 * q) - 0.5) * 0.7, afunda: 0 });
  }
  if (h(6) < 0.55) {
    const n = h(7) < 0.35 ? 2 : 1;
    for (let q = 0; q < n; q++) {
      const t = (h(30 + 4 * q) - 0.5) * 2.4, w = baixo * (0.7 * escala + 0.35 + 0.9 * h(31 + 4 * q)), e = 0.14 + 0.2 * h(32 + 4 * q) ** 1.4;
      por({ forma: 'bloco', x: p.x + t * Math.cos(a) + w * nx, z: p.z + t * Math.sin(a) + w * nz, escala: e, alto: 0.8 + 0.3 * h(33 + 4 * q), giro: h(33 + 4 * q) * 6.28, afunda: 0.45 * e });
    }
  }
}

/** O castelo: seis rochas em ferradura, a maior no fundo, e a laje do vão. */
function doCastelo(c: Castelo, semente: number, chao: Chao, out: PedraDaSerra[]): void {
  const h = (q: number): number => hash2(Math.floor(c.x) * 32 + q, Math.floor(c.z), sal(S_CASTELO + 1, semente));
  const por = (p: Omit<PedraDaSerra, 'rocha' | 'topo' | 'pes'>): void => {
    const feita = assentar(p, semente, chao);
    if (feita) out.push({ ...feita, castelo: true });
  };
  // As do fundo se encostam numa massa só; as pontas da ferradura baixam e se soltam.
  for (const [q, volta, escala, alto] of [[0, 0, 1.9, 1.25], [1, 0.62, 1.45, 0.95], [2, -0.58, 1.65, 1.1], [3, 1.25, 1.1, 0.8], [4, -1.3, 1.2, 0.62]] as const) {
    const a = c.abre + Math.PI + volta + 0.16 * (h(q) - 0.5), r = CASTELO.raio + 0.6 * (h(q + 8) - 0.5);
    por({ forma: 'torre', x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, escala: escala * (0.94 + 0.14 * h(q + 16)), alto, giro: h(q + 24) * 6.28, afunda: 0.12 * escala });
  }
  por({ forma: 'laje', x: c.x, z: c.z, escala: 1.25, alto: 1, giro: 1.3, afunda: 0, abrigo: CASTELO.vao });
  por({ forma: 'laje', x: c.x + Math.cos(c.abre) * 2.4, z: c.z + Math.sin(c.abre) * 2.4, escala: 0.95, alto: 1, giro: 0.4, afunda: 0 });
}

/** Quanto do raio do bloco alto é o círculo que barra. */
const NO_PE = 0.86;
/** A cratera (qualquer das `crs`) tirou o bloco deste pé? A mesma conta de `lajesDoChunk`. */
export const peTirado = (crs: readonly EdicaoRelevo[], p: { x: number; z: number; raio: number }): boolean => {
  const r = p.raio / NO_PE;
  return crs.some((c) => seloTocaArea(c, p.x - r, p.z - r, 2 * r, 2 * r));
};

/** Na serra nova a pedra é laje (`bancadas_serra`); daqui sai só o chão do vão de cada castelo, que abriga e leva os círculos dos blocos altos. */
function vaosDosCastelos(x0: number, z0: number, x1: number, z1: number, semente: number, chao: Chao): PedraDaSerra[] {
  return castelosNaArea(x0, z0, x1, z1, semente).filter((c) => c.x >= x0 && c.x < x1 && c.z >= z0 && c.z < z1).map((c) => ({
    forma: 'laje' as const, x: c.x, z: c.z, escala: 1.1, alto: 1, giro: 1.3, afunda: 0.6, topo: 0, rocha: rochaEm(c.x, c.z, semente), abrigo: CASTELO.vao, castelo: true as const,
    pes: coroaDoCastelo(c, semente).filter((l) => l.barra).map((l) => ({ x: l.x, z: l.z, raio: NO_PE * l.raio, altura: l.a * l.x + l.b * l.z + l.c - chao(l.x, l.z) })),
  }));
}

/** As pedras com o ponto em `[x0, x1) × [z0, z1)`; `chao` é a altura do chão desenhado. */
export function pedrasDaSerra(x0: number, z0: number, x1: number, z1: number, semente: number, chao: Chao): PedraDaSerra[] {
  if (!SERRA_VIVA.ligada || !Number.isFinite(semente)) return [];
  if (SERRA_VIVA.nova) return vaosDosCastelos(x0, z0, x1, z1, semente, chao);
  const m = ALCANCE_DO_NO, out: PedraDaSerra[] = [], castelo = castelosNaArea(x0, z0, x1, z1, semente);
  const cantos = [[x0 - m, z0 - m], [x1 + m, z0 - m], [x0 - m, z1 + m], [x1 + m, z1 + m]].map(([x, z]) => naFiada(x, z, semente));
  // A ondulação varia dentro da área: um nó a mais para cada lado cobre a diferença.
  const de = (v: number[], p: number): number => Math.floor(Math.min(...v) / p) - 1, ate = (v: number[], p: number): number => Math.ceil(Math.max(...v) / p) + 1;
  const ts = cantos.map((c) => c.t), ws = cantos.map((c) => c.w);
  for (let k = de(ws, ENTRE_FIADAS); k <= ate(ws, ENTRE_FIADAS); k++) for (let i = de(ts, PASSO); i <= ate(ts, PASSO); i++) {
    const p = pontoDaFiada(k, (i + 0.5) * PASSO, semente);
    if (p.x < x0 - m || p.x > x1 + m || p.z < z0 - m || p.z > z1 + m) continue;
    // Em volta do castelo a pedra é a dele.
    if (castelosNaArea(p.x, p.z, p.x, p.z, semente, CASTELO.ocupa + 2.5).length) continue;
    doNo(k, i, semente, chao, out);
  }
  for (const c of castelo) doCastelo(c, semente, chao, out);
  return out.filter((p) => p.x >= x0 && p.x < x1 && p.z >= z0 && p.z < z1);
}

/** `sobPedra` para muitos pontos: cada um só olha as pedras que chegam à célula dele. */
export function sobPedras(pedras: readonly PedraDaSerra[], folga: number): (x: number, z: number) => boolean {
  const porCelula = new Map<number, PedraDaSerra[]>(), chave = (i: number, k: number): number => i * 1048576 + k;
  for (const p of pedras) {
    const r = LOMBO.meia * p.escala + folga;
    for (let k = Math.floor(p.z - r); k <= Math.floor(p.z + r); k++) for (let i = Math.floor(p.x - r); i <= Math.floor(p.x + r); i++) {
      const q = chave(i, k), lista = porCelula.get(q);
      if (lista) lista.push(p); else porCelula.set(q, [p]);
    }
  }
  return (x, z) => {
    const lista = porCelula.get(chave(Math.floor(x), Math.floor(z)));
    return !!lista && sobPedra(lista, x, z, folga);
  };
}

/** Se o ponto está debaixo de uma das pedras: ali não nasce planta. */
export function sobPedra(pedras: readonly PedraDaSerra[], x: number, z: number, folga = 0): boolean {
  for (const p of pedras) {
    const dx = x - p.x, dz = z - p.z, alcance = (p.forma === 'lombo' ? LOMBO.meia : LAJE.largo) * p.escala + folga;
    if (Math.abs(dx) > alcance || Math.abs(dz) > alcance) continue;
    const c = Math.cos(p.giro), s = Math.sin(p.giro), lx = dx * c - dz * s, lz = dx * s + dz * c;
    const [a, b] = p.forma === 'lombo' ? [LOMBO.meia, LOMBO.funda] : p.forma === 'laje' ? [LAJE.largo, 0.7 * LAJE.largo] : [0.78, 0.78];
    if ((lx / (a * p.escala + folga)) ** 2 + (lz / (b * p.escala + folga)) ** 2 < 1) return true;
  }
  return false;
}

