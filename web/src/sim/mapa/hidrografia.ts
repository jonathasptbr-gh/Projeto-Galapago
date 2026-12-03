/**
 * HIDROGRAFIA REGIONAL (G1 do habitat, 2026-12-03) — a água de cada bacia.
 *
 * Sem mar, a água não precisa chegar a lugar nenhum: cada bacia de
 * `bacia.ts` tem um **ponto terminal** (lago, ou lago pequeno cercado de
 * pântano) no ponto mais baixo perto do sítio e uma ou duas **nascentes** na
 * parte mais alta dela, ligadas por um rio meandrado que só desce
 * (nascente → riacho → rio → lago). É uma bacia fechada, local e analítica:
 * não há enchimento global nem rede até um mar.
 *
 * Tudo é função pura de `(x, z, semente)` e da `base` (relevo SEM água, em
 * unidades de mundo, passada por `relevo.ts` para não haver ciclo). A MESMA
 * consulta corta o leito na malha, informa o nível fixo à grade da água e dá
 * os dados de habitat (`hidroEm`): distância à água, tipo e umidade.
 *
 * Substitui os selos de 128 células da T5 (`agua_selo.ts`, removido).
 */

import { SEMENTE_MUNDO } from './campo';
import { PASSO_BACIA, baciaEm, sitioBacia } from './bacia';
import { hash2 } from './ruido';

export type BaseRelevo = (x: number, z: number, semente: number) => number;

/** Água fixa que bloqueia e que a grade da água recebe com nível próprio. */
export interface AguaFixa {
  nivel: number;
  direcao: { x: number; y: number };
  tipo: 'lago' | 'rio';
}

/** Tipo de água para o habitat (G2 e flora leem; o jogo ainda não). */
export type TipoAgua = 'nascente' | 'riacho' | 'rio' | 'lago' | 'pantano';

export interface Rio {
  /** Pontos da linha do rio (x, z intercalados), da nascente ao lago. */
  pontos: Float64Array;
  /** Nível da água em cada ponto: nunca sobe no sentido da corrente. */
  niveis: Float64Array;
  /** Comprimento total, em células. */
  comprimento: number;
  /** Maior corte do leito no relevo (unidades): alarga o vale. */
  corteMax: number;
  caixa: [number, number, number, number];
  /** Caixas de blocos de `BLOCO_RIO` segmentos (x0, z0, x1, z1 por bloco), sem margem. */
  blocos: Float64Array;
}

/** Segmentos por bloco de corte da busca do ponto mais próximo. */
const BLOCO_RIO = 8;

export interface Bacia {
  gx: number;
  gz: number;
  /** Centro do lago terminal. */
  lagoX: number;
  lagoZ: number;
  raioLago: number;
  nivelLago: number;
  /** O terminal é pântano: lago pequeno cercado de banhado (`RAIO_PANTANO`). */
  pantano: boolean;
  rios: Rio[];
  /** Caixa de tudo que a bacia altera (lago, rios, vale, banhado). */
  caixa: [number, number, number, number];
}

/** Nível mínimo do lago (o piso do relevo fica perto de 0,46). */
const NIVEL_MIN_LAGO = 0.46;
/** Fundo mínimo de lago e leito: sempre acima de y = 0,28 (o antigo mar). */
const LEITO_MIN = 0.34;
const PROF_LAGO = 0.32;
const RAIO_PANTANO = 16;
const CHANCE_PANTANO = 0.35;
const CHANCE_SEGUNDO_RIO = 0.55;
const RIO_MIN = 24;
const PASSO_RIO = 2;
const RAIO_NASCENTE = 0.85;
const RAIO_FOZ = 2.0;
/** Inclinação do flanco do vale cortado: 1 de altura para 1,6 de largura (~32°). */
const VALE = 1.6;
/** Alcance do tipo de água e da umidade, em células. */
export const ALCANCE_HIDRO = 32;

const S_PANTANO = 13001;
const S_RAIO = 13037;
const S_SEGUNDO = 13063;
const S_MEANDRO = 13093;
const S_FASE = 13121;

/** Cache por semente, chave numérica da célula de grade. */
const caches = new Map<number, Map<number, Bacia>>();

function chaveGrade(gx: number, gz: number): number {
  return (gx + 0x8000) * 0x10000 + (gz + 0x8000);
}

function sal(base: number, semente: number): number {
  return (base + semente) | 0;
}

function dentroDaBacia(x: number, z: number, gx: number, gz: number, semente: number): boolean {
  const b = baciaEm(x, z, semente);
  return b.gx === gx && b.gz === gz;
}

/** Ponto mais baixo da vizinhança do sítio, dentro da própria bacia. */
function terminal(gx: number, gz: number, semente: number, base: BaseRelevo): [number, number, number] {
  const [sx, sz] = sitioBacia(gx, gz, semente);
  let bx = sx, bz = sz, menor = base(sx, sz, semente);
  for (let iz = -6; iz <= 6; iz++) {
    for (let ix = -6; ix <= 6; ix++) {
      const px = sx + ix * 6, pz = sz + iz * 6;
      const h = base(px, pz, semente);
      if (h < menor && dentroDaBacia(px, pz, gx, gz, semente)) {
        menor = h;
        bx = px;
        bz = pz;
      }
    }
  }
  return [bx, bz, menor];
}

interface Nascente {
  x: number;
  z: number;
  h: number;
  raio: number;
}

/** Ponto mais alto de cada um dos 16 raios a partir do lago, ainda na bacia. */
function nascentes(
  lx: number, lz: number, gx: number, gz: number, semente: number, base: BaseRelevo,
): Nascente[] {
  const out: Nascente[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const cx = Math.cos(a), cz = Math.sin(a);
    let melhor: Nascente = { x: lx, z: lz, h: -Infinity, raio: i };
    for (let d = 12; d <= PASSO_BACIA * 1.1; d += 6) {
      const px = lx + cx * d, pz = lz + cz * d;
      const b = baciaEm(px, pz, semente);
      if (b.gx !== gx || b.gz !== gz || b.t > 0.88) break;
      const h = base(px, pz, semente);
      if (h > melhor.h) melhor = { x: px, z: pz, h, raio: i };
    }
    out.push(melhor);
  }
  return out;
}

/** Linha do rio com meandro que se apaga nas pontas (as pontas são exatas). */
function tracarRio(
  n: Nascente, lx: number, lz: number, nivelLago: number, raioLago: number,
  semente: number, base: BaseRelevo, salRio: number,
): Rio | null {
  const vx = lx - n.x, vz = lz - n.z;
  const comprimento = Math.hypot(vx, vz);
  if (comprimento < RIO_MIN) return null;
  const ux = vx / comprimento, uz = vz / comprimento;
  const amp = Math.min(9, comprimento * 0.06) * (0.6 + 0.8 * hash2(salRio, 1, sal(S_MEANDRO, semente)));
  const ciclos = 1.5 + 2 * hash2(salRio, 2, sal(S_MEANDRO, semente));
  const fase = hash2(salRio, 3, sal(S_FASE, semente)) * Math.PI * 2;
  const n1 = Math.max(2, Math.ceil(comprimento / PASSO_RIO));
  const pontos = new Float64Array((n1 + 1) * 2);
  const niveis = new Float64Array(n1 + 1);
  let nivel = Infinity, corteMax = 0;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i <= n1; i++) {
    const s = i / n1;
    const lado = amp * Math.sin(Math.PI * s) * Math.sin(Math.PI * 2 * ciclos * s + fase);
    const px = n.x + vx * s - uz * lado;
    const pz = n.z + vz * s + ux * lado;
    pontos[i * 2] = px;
    pontos[i * 2 + 1] = pz;
    const h = base(px, pz, semente);
    // Nunca sobe: o nível acompanha o chão quando ele desce e corta quando sobe.
    nivel = Math.min(nivel, h - (i === 0 ? 0.1 : 0.15));
    const dentroLago = Math.hypot(px - lx, pz - lz) < raioLago;
    niveis[i] = dentroLago ? nivelLago : Math.max(nivel, nivelLago);
    corteMax = Math.max(corteMax, h - Math.max(LEITO_MIN, niveis[i] - profundidade(s)));
    x0 = Math.min(x0, px); z0 = Math.min(z0, pz); x1 = Math.max(x1, px); z1 = Math.max(z1, pz);
  }
  const margem = RAIO_FOZ + Math.max(0, corteMax) * VALE + 1;
  const nBlocos = Math.ceil(n1 / BLOCO_RIO);
  const blocos = new Float64Array(nBlocos * 4);
  for (let k = 0; k < nBlocos; k++) {
    let bx0 = Infinity, bz0 = Infinity, bx1 = -Infinity, bz1 = -Infinity;
    for (let i = k * BLOCO_RIO; i <= Math.min(n1, (k + 1) * BLOCO_RIO); i++) {
      bx0 = Math.min(bx0, pontos[i * 2]); bx1 = Math.max(bx1, pontos[i * 2]);
      bz0 = Math.min(bz0, pontos[i * 2 + 1]); bz1 = Math.max(bz1, pontos[i * 2 + 1]);
    }
    blocos.set([bx0, bz0, bx1, bz1], k * 4);
  }
  return {
    pontos, niveis, comprimento, corteMax,
    caixa: [x0 - margem, z0 - margem, x1 + margem, z1 + margem],
    blocos,
  };
}

function raioRio(s: number): number {
  return RAIO_NASCENTE + (RAIO_FOZ - RAIO_NASCENTE) * s;
}

function profundidade(s: number): number {
  return 0.18 + 0.12 * s;
}

/** Descrição completa da bacia `(gx, gz)`: lago terminal e rios. Em cache. */
export function descreverBacia(gx: number, gz: number, semente: number, base: BaseRelevo): Bacia {
  let cache = caches.get(semente);
  if (!cache) {
    if (caches.size > 8) caches.clear();
    cache = new Map();
    caches.set(semente, cache);
  }
  const chave = chaveGrade(gx, gz);
  const salvo = cache.get(chave);
  if (salvo) return salvo;
  const [lx, lz, fundo] = terminal(gx, gz, semente, base);
  const pantano = hash2(gx, gz, sal(S_PANTANO, semente)) < CHANCE_PANTANO;
  const raioLago = pantano ? 4 : 6 + 5 * hash2(gx, gz, sal(S_RAIO, semente));
  let aro = Infinity;
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI * 2) / 16;
    aro = Math.min(aro, base(lx + (raioLago - 0.2) * Math.cos(a), lz + (raioLago - 0.2) * Math.sin(a), semente));
  }
  const nivelLago = Math.max(NIVEL_MIN_LAGO, Math.min(fundo + 0.08, aro - 0.025));

  const candidatas = nascentes(lx, lz, gx, gz, semente, base);
  const ordem = [...candidatas].sort((a, b) => b.h - a.h || a.raio - b.raio);
  const escolhidas: Nascente[] = [];
  if (ordem[0] && Number.isFinite(ordem[0].h)) escolhidas.push(ordem[0]);
  if (escolhidas.length && hash2(gx, gz, sal(S_SEGUNDO, semente)) < CHANCE_SEGUNDO_RIO) {
    const primeira = escolhidas[0].raio;
    const outra = ordem.find((n) => Number.isFinite(n.h) && Math.min(Math.abs(n.raio - primeira), 16 - Math.abs(n.raio - primeira)) >= 5);
    if (outra) escolhidas.push(outra);
  }
  const rios: Rio[] = [];
  escolhidas.forEach((n, i) => {
    const rio = tracarRio(n, lx, lz, nivelLago, raioLago, semente, base, gx * 7919 + gz * 104729 + i);
    if (rio) rios.push(rio);
  });

  const alcanceLago = pantano ? RAIO_PANTANO : raioLago + 1;
  const caixa: [number, number, number, number] = [lx - alcanceLago, lz - alcanceLago, lx + alcanceLago, lz + alcanceLago];
  for (const r of rios) {
    caixa[0] = Math.min(caixa[0], r.caixa[0]);
    caixa[1] = Math.min(caixa[1], r.caixa[1]);
    caixa[2] = Math.max(caixa[2], r.caixa[2]);
    caixa[3] = Math.max(caixa[3], r.caixa[3]);
  }
  const bacia: Bacia = { gx, gz, lagoX: lx, lagoZ: lz, raioLago, nivelLago, pantano, rios, caixa };
  if (cache.size > 256) cache.clear();
  cache.set(chave, bacia);
  return bacia;
}

function naCaixa(c: [number, number, number, number], x0: number, z0: number, x1: number, z1: number): boolean {
  return x1 >= c[0] && x0 <= c[2] && z1 >= c[1] && z0 <= c[3];
}

/** Última vizinhança 3×3 consultada (a consulta por vértice repete a célula). */
let vizinhancaChave = NaN;
let vizinhancaSemente = NaN;
let vizinhancaBase: BaseRelevo | null = null;
let vizinhanca: Bacia[] = [];

/** Bacias cuja caixa toca o retângulo (as 3×3 células de grade vizinhas bastam). */
function baciasNaArea(
  x0: number, z0: number, x1: number, z1: number, semente: number, base: BaseRelevo,
): Bacia[] {
  const out: Bacia[] = [];
  const cx0 = Math.floor(x0 / PASSO_BACIA), cx1 = Math.floor(x1 / PASSO_BACIA);
  const cz0 = Math.floor(z0 / PASSO_BACIA), cz1 = Math.floor(z1 / PASSO_BACIA);
  if (cx0 === cx1 && cz0 === cz1) {
    const chave = chaveGrade(cx0, cz0);
    if (chave !== vizinhancaChave || semente !== vizinhancaSemente || base !== vizinhancaBase) {
      const lista: Bacia[] = [];
      for (let gz = cz0 - 1; gz <= cz0 + 1; gz++) {
        for (let gx = cx0 - 1; gx <= cx0 + 1; gx++) lista.push(descreverBacia(gx, gz, semente, base));
      }
      vizinhanca = lista;
      vizinhancaChave = chave;
      vizinhancaSemente = semente;
      vizinhancaBase = base;
    }
    for (const b of vizinhanca) if (naCaixa(b.caixa, x0, z0, x1, z1)) out.push(b);
    return out;
  }
  for (let gz = cz0 - 1; gz <= cz1 + 1; gz++) {
    for (let gx = cx0 - 1; gx <= cx1 + 1; gx++) {
      const b = descreverBacia(gx, gz, semente, base);
      if (naCaixa(b.caixa, x0, z0, x1, z1)) out.push(b);
    }
  }
  return out;
}

interface PontoRio {
  distancia: number;
  /** 0 na nascente, 1 no lago. */
  s: number;
  nivel: number;
  dx: number;
  dz: number;
}

/** Ponto mais próximo da linha do rio, com nível e direção interpolados. */
function pontoNoRio(r: Rio, x: number, z: number): PontoRio {
  const n = r.niveis.length - 1;
  let melhor: PontoRio = { distancia: Infinity, s: 0, nivel: r.niveis[0], dx: 0, dz: 0 };
  const nBlocos = r.blocos.length / 4;
  for (let k = 0; k < nBlocos; k++) {
    const ex = Math.max(r.blocos[k * 4] - x, 0, x - r.blocos[k * 4 + 2]);
    const ez = Math.max(r.blocos[k * 4 + 1] - z, 0, z - r.blocos[k * 4 + 3]);
    if (Math.hypot(ex, ez) >= melhor.distancia) continue;
    const fim = Math.min(n, (k + 1) * BLOCO_RIO);
    for (let i = k * BLOCO_RIO; i < fim; i++) {
      const ax = r.pontos[i * 2], az = r.pontos[i * 2 + 1];
      const bx = r.pontos[i * 2 + 2], bz = r.pontos[i * 2 + 3];
      const sx = bx - ax, sz = bz - az;
      const l2 = sx * sx + sz * sz;
      const u = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / l2)) : 0;
      const d = Math.hypot(x - (ax + sx * u), z - (az + sz * u));
      if (d < melhor.distancia) {
        const l = Math.sqrt(l2) || 1;
        melhor = {
          distancia: d,
          s: (i + u) / n,
          nivel: r.niveis[i] + (r.niveis[i + 1] - r.niveis[i]) * u,
          dx: sx / l,
          dz: sz / l,
        };
      }
    }
  }
  return melhor;
}

function sino(q: number): number {
  return q >= 1 ? 0 : (1 - q * q) ** 2;
}

/** Chão escavado e, se houver lâmina, o nível fixo local. */
export function aguaEm(
  x: number, z: number, semente: number, base: BaseRelevo,
): { chao: number; agua: AguaFixa | null } {
  const original = base(x, z, semente);
  let chao = original;
  let agua: AguaFixa | null = null;
  let rio: AguaFixa | null = null;
  for (const b of baciasNaArea(x, z, x, z, semente, base)) {
    const r = Math.hypot(x - b.lagoX, z - b.lagoZ);
    if (r < b.raioLago) {
      const k = sino(r / b.raioLago);
      chao = Math.min(chao, original - Math.max(0, original - Math.max(LEITO_MIN, b.nivelLago - PROF_LAGO)) * k);
      if (r < b.raioLago * 0.93 && chao < b.nivelLago - 0.008) {
        agua = { nivel: b.nivelLago, direcao: { x: 0, y: 0 }, tipo: 'lago' };
      }
    }
    for (const rr of b.rios) {
      if (!naCaixa(rr.caixa, x, z, x, z)) continue;
      const p = pontoNoRio(rr, x, z);
      const raio = raioRio(p.s);
      const corte = original - Math.max(LEITO_MIN, p.nivel - profundidade(p.s));
      if (corte > 0) {
        const largura = raio + corte * VALE;
        const nucleo = raio * 0.4;
        if (p.distancia < largura) {
          const k = p.distancia <= nucleo ? 1 : sino((p.distancia - nucleo) / (largura - nucleo));
          chao = Math.min(chao, original - corte * k);
        }
      }
      if (!rio && p.distancia < raio * 0.7 && chao < p.nivel - 0.008) {
        rio = { nivel: p.nivel, direcao: { x: p.dx, y: p.dz }, tipo: 'rio' };
      }
    }
  }
  return { chao, agua: agua ?? rio };
}

/** Rejeição barata: nenhuma bacia altera esta área (sem amostrar o relevo). */
export function aguaPodeTocar(
  x0: number, z0: number, largura: number, altura: number, semente: number, base: BaseRelevo,
): boolean {
  return baciasNaArea(x0, z0, x0 + largura, z0 + altura, semente, base).length > 0;
}

export interface HidroCelula {
  /** Distância até a água mais próxima (borda do lago ou eixo do rio), até `ALCANCE_HIDRO`. */
  distAgua: number;
  /** Distância até o eixo do rio mais próximo, até `ALCANCE_HIDRO`. */
  distRio: number;
  /** Tipo da água mais próxima; `null` além do alcance. */
  tipoAgua: TipoAgua | null;
  /** 0..1: 1 junto à água e no banhado, 0 além do alcance. */
  umidadeHidro: number;
}

/** Dados de habitat da hidrografia num ponto (G1; consumo na G2 e na flora). */
export function hidroEm(x: number, z: number, semente: number = SEMENTE_MUNDO, base: BaseRelevo): HidroCelula {
  let dist = ALCANCE_HIDRO;
  let distRio = ALCANCE_HIDRO;
  let tipo: TipoAgua | null = null;
  let banhado = 0;
  const a = ALCANCE_HIDRO;
  for (const b of baciasNaArea(x - a, z - a, x + a, z + a, semente, base)) {
    const r = Math.hypot(x - b.lagoX, z - b.lagoZ);
    const dLago = Math.max(0, r - b.raioLago);
    if (dLago < dist) {
      dist = dLago;
      tipo = b.pantano ? 'pantano' : 'lago';
    }
    if (b.pantano) banhado = Math.max(banhado, sino(r / RAIO_PANTANO));
    for (const rr of b.rios) {
      if (!naCaixa(rr.caixa, x - a, z - a, x + a, z + a)) continue;
      const p = pontoNoRio(rr, x, z);
      distRio = Math.min(distRio, p.distancia);
      if (p.distancia < dist) {
        dist = p.distancia;
        tipo = p.s < 0.12 ? 'nascente' : p.s < 0.5 ? 'riacho' : 'rio';
      }
    }
  }
  if (banhado > 0.05 && (tipo === null || tipo === 'pantano' || dist > 2)) tipo = 'pantano';
  const perto = dist >= ALCANCE_HIDRO ? 0 : Math.exp(-dist / 8);
  return { distAgua: dist, distRio, tipoAgua: tipo, umidadeHidro: Math.max(perto, banhado) };
}
