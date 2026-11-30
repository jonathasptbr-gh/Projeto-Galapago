import { Rng, smoothstep } from './rng';
import type { MapaDados, ObjetoMapa } from './mundo';
import { type Vec2, type Vec2i, clamp, distance } from './vec';
import type { Vec3 } from './vec3';
import { Agua } from './agua';

export const SEMENTE = 20261126;
export const X0 = -23;
export const Z0 = -39;
export const LARGURA = 46;
export const ALTURA = 62;
export const NIVEL_CHAO = 1;
export const ALTURA_NIVEL = 0.4;
export const FOLGA_AGUA = 0.25;
export const SUPERFICIE_RIO = -0.12;
export const FUNDO_RIO = -0.48;
export const CORRENTE_RIO = 0.9;
export const MARGEM_RIO = 0.55;
export const RAIO_MARGEM_RIO = 1;
export const VAU_CHAO = -0.05;
export const MARGEM_VAU = 0.35;
export const MEIA_TRILHA = 0.7;
export const VAUS = [-27.5, -9.5, 9.5];
export const MEIA_VAU = 0.9;
export const CLAREIRA: Vec3 = { x: -12, y: 0, z: 6 };
export const RAIO_CLAREIRA = 1.7;
export const INICIO: Vec2 = { x: 0, y: -3.5 };
export const ADVERSARIO: Vec2 = { x: 0, y: 3 };
export const TRONCOS: [number, number, number, number][] = [
  [-4.7, 0.8, -0.45, 1],
  [2.5, -9.8, 0.9, 0.82],
  [-9.8, -13.5, 1.2, 1.2],
];
export const COMPRIMENTO_TRONCO = 3.7;
export const ESPECIES = ['mata', 'figueira', 'emergente', 'arvoreta', 'palmeira'] as const;
export const VARIANTES: Record<string, number> = {
  mata: 2,
  figueira: 2,
  emergente: 1,
  arvoreta: 1,
  palmeira: 1,
};
export const MARGEM_ESPECIE = 5.5;
export const RAIO_ARVORETA = 9.5;
export const FAIXA_TRILHA = 3.6;

export type Especie = (typeof ESPECIES)[number];

export interface Arvore {
  x: number;
  z: number;
  yaw: number;
  escala: number;
  /**
   * Nível de jogo da célula (0..8), quando a árvore vem de outro gerador (a
   * janela procedural). Ausente = altura lida da `Mundo`, como no mapa fixo.
   */
  nivel?: number;
  especie?: Especie;
  variante?: number;
  altura?: number;
  largura?: number;
  inclinacao?: number;
  direcao?: number;
  tom?: number;
  matiz?: number;
}

export function rioX(z: number): number {
  return 1.65 * Math.sin(z * 0.19) + 1.05 * Math.sin(z * 0.38 + 0.5) + 0.7;
}

export function larguraRio(z: number): number {
  return 1.18 + 0.22 * Math.sin(z * 0.27 + 0.8);
}

export function direcaoRio(z: number): Vec2 {
  const dx = 1.65 * 0.19 * Math.cos(z * 0.19) + 1.05 * 0.38 * Math.cos(z * 0.38 + 0.5);
  const l = Math.hypot(dx, 1);
  return { x: dx / l, y: 1 / l };
}

export function trilhaX(z: number): number {
  return rioX(z) - 3.05 - Math.sin(z * 0.24) * 0.55;
}

export function vau(z: number): number {
  let w = 0;
  for (const zv of VAUS) {
    w = Math.max(w, 1 - smoothstep(MEIA_VAU * 0.6, MEIA_VAU + 0.3, Math.abs(z - zv)));
  }
  return w;
}

export function agua(x: number, z: number): boolean {
  return Math.abs(x - rioX(z)) < larguraRio(z) + FOLGA_AGUA && vau(z) < 0.5;
}

export function trilha(x: number, z: number): boolean {
  return Math.abs(x - trilhaX(z)) < MEIA_TRILHA;
}

export function clareira(x: number, z: number): boolean {
  return Math.hypot(x - CLAREIRA.x, z - CLAREIRA.z) < RAIO_CLAREIRA;
}

export function centroLocal(c: Vec2i): Vec2 {
  return { x: X0 + c.x + 0.5, y: Z0 + c.y + 0.5 };
}

export function celulaLocal(x: number, z: number): Vec2i {
  return { x: Math.floor(x - X0), y: Math.floor(z - Z0) };
}

export function origem3d(): Vec3 {
  return { x: -X0, y: NIVEL_CHAO * ALTURA_NIVEL, z: -Z0 };
}

export function terrenoCelula(c: Vec2i): string {
  const p = centroLocal(c);
  if (agua(p.x, p.y)) return '~';
  if (Math.abs(p.x - rioX(p.y)) < larguraRio(p.y) + FOLGA_AGUA) return 'v';
  if (trilha(p.x, p.y)) return 'p';
  if (clareira(p.x, p.y)) return ':';
  return ',';
}

function naMargemDoRio(x: number, z: number): boolean {
  return Math.abs(x - rioX(z)) - larguraRio(z) < MARGEM_ESPECIE;
}

function pertoDaClareira(x: number, z: number): boolean {
  return Math.hypot(x - CLAREIRA.x, z - CLAREIRA.z) < RAIO_ARVORETA;
}

function naBordaDaTrilha(x: number, z: number): boolean {
  return Math.abs(x - trilhaX(z)) < FAIXA_TRILHA;
}

function inicioLocal(): Vec2 {
  return { x: trilhaX(INICIO.y), y: INICIO.y };
}

function livreParaArvore(x: number, z: number): boolean {
  if (Math.abs(x - rioX(z)) < 3.25 || Math.abs(x - trilhaX(z)) < 1.25) return false;
  const ini = inicioLocal();
  if (clareira(x, z) || distance({ x, y: z }, ini) < 2) return false;
  const c = celulaLocal(x, z);
  return c.x >= 0 && c.y >= 0 && c.x < LARGURA && c.y < ALTURA;
}

export function arvores(semente: number = SEMENTE): Arvore[] {
  const r = new Rng(semente);
  const out: Arvore[] = [];
  for (let iz = 0; iz < 11; iz++) {
    for (let ix = 0; ix < 9; ix++) {
      const x = -21 + ix * 5.1 + r.range(-1.6, 1.6);
      const z = -36 + iz * 5.2 + r.range(-1.8, 1.8);
      const yaw = r.range(0, Math.PI * 2);
      const escala = r.range(0.78, 1.2);
      if (livreParaArvore(x, z)) out.push({ x, z, yaw, escala });
    }
  }
  for (const extra of [
    [-6.2, 4.4, 1.5, 1.06],
    [5.5, -1.5, 2.3, 1.0],
  ]) {
    if (livreParaArvore(extra[0], extra[1])) {
      out.push({ x: extra[0], z: extra[1], yaw: extra[2], escala: extra[3] });
    }
  }
  const r2 = new Rng(semente + 771);
  for (const a of out) {
    let e: Especie = 'mata';
    if (naMargemDoRio(a.x, a.z) && r2.next() < 0.7) e = 'palmeira';
    else if (pertoDaClareira(a.x, a.z) && r2.next() < 0.55) e = 'arvoreta';
    else if (naBordaDaTrilha(a.x, a.z) && r2.next() < 0.45) e = 'arvoreta';
    else {
      const sorte = r2.next();
      if (sorte < 0.1) e = 'emergente';
      else if (sorte < 0.3) e = 'figueira';
    }
    a.especie = e;
    const nv = VARIANTES[e];
    a.variante = nv > 1 ? r2.int(0, nv - 1) : 0;
    a.altura = r2.range(0.85, 1.25);
    a.largura = r2.range(0.88, 1.15);
    a.inclinacao = r2.range(0, 0.09);
    a.direcao = r2.range(0, Math.PI * 2);
    a.tom = r2.range(0.86, 1.14);
    a.matiz = r2.range(-0.04, 0.04);
  }
  return out;
}

export function celulasTronco(t: [number, number, number, number]): Vec2i[] {
  const dir = { x: Math.cos(t[2]), y: -Math.sin(t[2]) };
  const comp = COMPRIMENTO_TRONCO * t[3];
  const vistas = new Set<string>();
  const out: Vec2i[] = [];
  const n = Math.ceil(comp / 0.25);
  for (let i = 0; i <= n; i++) {
    const p = { x: t[0] + dir.x * comp * (i / n), y: t[1] + dir.y * comp * (i / n) };
    const c = celulaLocal(p.x, p.y);
    const k = `${c.x},${c.y}`;
    if (!vistas.has(k)) {
      vistas.add(k);
      out.push(c);
    }
  }
  return out;
}

function livrePerto(celulas: string[], ocupadas: Set<string>, c: Vec2i): Vec2i {
  for (let raio = 0; raio < 8; raio++) {
    for (let dz = -raio; dz <= raio; dz++) {
      for (let dx = -raio; dx <= raio; dx++) {
        const q = { x: c.x + dx, y: c.y + dz };
        if (q.x < 0 || q.y < 0 || q.x >= LARGURA || q.y >= ALTURA) continue;
        if (ocupadas.has(`${q.x},${q.y}`)) continue;
        const ch = celulas[q.y][q.x];
        if (ch === ',' || ch === 'p' || ch === ':') return q;
      }
    }
  }
  return c;
}

export interface MapaNatureza extends MapaDados {
  inicio: [number, number];
  adversarios: { celula: [number, number]; semente: number }[];
}

export function mundoDict(semente: number = SEMENTE): MapaNatureza {
  const celulas: string[] = [];
  for (let cz = 0; cz < ALTURA; cz++) {
    let linha = '';
    for (let cx = 0; cx < LARGURA; cx++) linha += terrenoCelula({ x: cx, y: cz });
    celulas.push(linha);
  }
  const objetos: ObjetoMapa[] = [];
  const ocupadas = new Set<string>();
  for (const a of arvores(semente)) {
    const c = celulaLocal(a.x, a.z);
    const k = `${c.x},${c.y}`;
    if (ocupadas.has(k)) continue;
    ocupadas.add(k);
    objetos.push({ tipo: 'arvore', celula: [c.x, c.y], copa: 46 } as ObjetoMapa);
  }
  for (const t of TRONCOS) {
    for (const c of celulasTronco(t)) {
      const k = `${c.x},${c.y}`;
      if (ocupadas.has(k) || c.x < 0 || c.y < 0 || c.x >= LARGURA || c.y >= ALTURA) continue;
      ocupadas.add(k);
      objetos.push({ tipo: 'tronco', celula: [c.x, c.y], bloqueia: true });
    }
  }
  const ini = celulaLocal(inicioLocal().x, inicioLocal().y);
  const adv = livrePerto(celulas, ocupadas, celulaLocal(trilhaX(ADVERSARIO.y) + 2.5, ADVERSARIO.y));
  return {
    _leia: 'Gerado por sim/natureza.ts (mapa de testes NATUREZA); não editar à mão.',
    celula_px: 32,
    celulas,
    inicio: [ini.x, ini.y],
    objetos,
    adversarios: [{ celula: [adv.x, adv.y], semente: 7 }],
  } as MapaNatureza;
}

// --- o campo de água do mapa (porte de `sim/natureza.gd::agua_mapa`) ---------

/** Seção de cfg como dicionário (mesma regra de `Agua._secao`). */
const comoRegistro = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/**
 * O CAMPO DE ÁGUA do mapa (Fase B do pacote de água): a grade da sim com o
 * riacho como célula FIXA de `agua.ts` (nível constante, fluxo prescrito,
 * umidade 1), a faixa de margem úmida e o cascalho do vau. O resto é terra seca.
 *
 * Este é o ÚNICO lugar que traduz a regra do mapa para o campo; o desenho só lê,
 * e o laço principal avança `passo`. `cfg` é o de `web/src/data/agua.json`
 * (ausente/parcial cai no PADRAO da Fase A). Não muda `mundoDict`: a água do rio
 * continua bloqueando pela célula "~".
 */
export function aguaMapa(cfg: unknown = {}): Agua {
  const g = new Agua(LARGURA, ALTURA, cfg);
  // Os números de projeto vêm de web/src/data/agua.json (cfg ausente/parcial
  // cai nas constantes acima): o leito/superfície/correnteza e a faixa/piso de
  // margem.
  const dcfg = comoRegistro(cfg);
  const secRio = comoRegistro(dcfg['rio']);
  const secCampo = comoRegistro(dcfg['campo']);
  const superficie = Agua.num(secRio, 'superficie', SUPERFICIE_RIO);
  const fundo = Agua.num(secRio, 'fundo', FUNDO_RIO);
  const corrente = Math.max(0.0, Agua.num(secRio, 'corrente', CORRENTE_RIO));
  const margem = clamp(Agua.num(secCampo, 'margem_umidade', MARGEM_RIO), 0.0, 1.0);
  const raioMargem = Math.max(0.0, Agua.num(secCampo, 'margem_raio', RAIO_MARGEM_RIO));
  const profundidade = Math.max(0.0, superficie - fundo);
  for (let cz = 0; cz < ALTURA; cz++) {
    for (let cx = 0; cx < LARGURA; cx++) {
      const c: Vec2i = { x: cx, y: cz };
      const p = centroLocal(c);
      const d = Math.abs(p.x - rioX(p.y));
      g.definirChao(c, 0.0);
      if (agua(p.x, p.y)) {
        // LEITO: nível fixo, correnteza na tangente do canal
        g.definirChao(c, fundo);
        g.rio(c, profundidade, direcaoRio(p.y), corrente);
      } else if (d < larguraRio(p.y) + raioMargem) {
        if (vau(p.y) >= 0.5) {
          // VAU: cascalho acima da água, úmido só pela travessia
          g.definirChao(c, VAU_CHAO);
          g.margem(c, Math.min(margem, MARGEM_VAU));
        } else {
          // MARGEM: terra firme, mas úmida pela proximidade do rio
          g.margem(c, margem);
        }
      }
    }
  }
  return g;
}
