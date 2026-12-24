/**
 * MA4d: as LAJES GRANDES da montanha — placas maciças de rocha assentadas no
 * chão, de ~2 a 8 u, no cume, nas cristas, nos patamares, na encosta de rocha e,
 * como placas da própria parede, no paredão. O cascalho enche as frestas.
 *
 * Nenhuma é cópia de outra: o chão de rocha é partido em GRUPOS (células tortas
 * de ~12 u, com um canal entre eles), e cada grupo em lajes que se encaixam,
 * compridas no rumo da curva de nível (o das camadas). Cada laje segue o plano
 * do chão embaixo dela e tem a sua grossura: o degrau é baixo.
 *
 * Não barram nem mudam a regra do chão: só levantam o corpo que passa por cima
 * (`alturaDaLajeEm`). O contorno viaja com o lote das pedras do chunk.
 * Puro em `(x, z, semente)`; memória por grupo.
 */
import { alturaJogoEm } from './altura_jogo';
import { bancadasNaArea } from './bancadas_serra';
import { TAMANHO_CHUNK } from './campo';
import { coberturaDaMontanha, coberturaVazia } from './cobertura_montanha';
import { noPeDaFormacao } from './formacoes_montanha';
import { MONTANHA, RAIO_MACICO, chaveDoMundo, primeiraMontanha, somaDaMontanha } from './montanha';
import { RESOLUCAO_RELEVO, aguaPodeTocarArea, distanciaDaAguaDoRelevo } from './relevo';
import { clamp01, hash2, ruidoValor, smoothstep } from './ruido';

export interface Laje {
  /** O contorno do topo (x, z, x, z, …), anti-horário visto de cima, e o meio dele. */
  borda: number[];
  x: number;
  z: number;
  /** Raio (u) do círculo em volta do meio que a contém. */
  raio: number;
  /** Raio (u) do círculo em volta do meio que cabe nela. */
  livre: number;
  /** O plano do topo: `y = a·x + b·z + c`. */
  a: number;
  b: number;
  c: number;
  /** Quanto (u, ao longo da normal) o corpo desce de cada ponto do contorno: até dentro do chão. */
  fundo: number[];

  /** 0..1: o tom sorteado, e quanto musgo tem. */
  tom: number;
  musgo: number;
  /** Alta demais para subir: barra, e o corpo não anda por cima. */
  barra?: true;
  /** Bloco da serra nova: quina larga e clara, cada face no seu tom e tufo nas juntas. */
  serra?: true;
}

/** Lado (u) da célula dos grupos, o quanto o sítio foge do meio dela e meia largura (u) do canal entre dois grupos. */
const GRUPO = 12;
const TREME_GRUPO = 0.7;
const CANAL: readonly [number, number] = [0.05, 0.22];
/** O tamanho (u) das lajes de um grupo, e o quanto são compridas no rumo da curva de nível. */
const TAMANHO: readonly [number, number] = [2.7, 5.4];
const COMPRIDA: readonly [number, number] = [1.25, 1.75];
/** Meia largura (u) da fresta entre duas lajes. */
export const FRESTA: readonly [number, number] = [0.02, 0.1];
/** Quanto o topo passa do ponto mais alto do chão embaixo (u), e a grossura a mais, sorteada. */
const PASSA = 0.03;
const GROSSA = 0.17;
/** O maior degrau (u, pela normal) da beira ao chão: no chão manso e na parede (tangente `EM_PAREDE`). */
const DEGRAU_MAX: readonly [number, number] = [0.64, 0.95];
/** Quanto (u) o corpo entra no chão. */
const ENTRA = 0.22;
/** A menor laje: área (u²) e raio do círculo que cabe nela (u). */
const AREA_MIN = 0.8;
/** Tangente da encosta acima da qual nenhuma laje assenta, e a partir da qual ela é placa de parede. */
const INGREME = 2.9;
const EM_PAREDE = 1.1;
/** Altura (u) do chão em que as lajes começam e em que cobrem quase toda a rocha; a parte coberta em cada ponta. */
const SOBE: readonly [number, number] = [14, 70];
const PARTE: readonly [number, number] = [0.4, 1];
/** A grama (0..1) acima da qual a laje não nasce, e a rocha e pedra que ela pede. */
const COM_GRAMA = 0.42;
const COM_ROCHA: readonly [number, number] = [0.3, 0.62];
/** Folga (u) até a água. */
const DA_AGUA = 0.9;
/** O maior raio (u) de uma laje: até onde a de um grupo pode chegar. */
const ALCANCE = 7;

/** De quanto em quanto (u) o terreno é conferido na beira da laje. */
const NA_BEIRA = 0.15;

const S_GRUPO = 66029;
const S_LAJE = 66107;

export type Ponto = readonly [number, number];

/** Corta o polígono convexo `p` pelo semiplano `nx·x + nz·z ≤ d`. */
export function cortar(p: Ponto[], nx: number, nz: number, d: number): Ponto[] {
  const out: Ponto[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], fa = nx * a[0] + nz * a[1] - d, fb = nx * b[0] + nz * b[1] - d;
    if (fa <= 0) out.push(a);
    if (fa > 0 !== fb > 0) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}

export function area(p: readonly Ponto[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}

/** O ponto está dentro do polígono convexo `p`? */
function noConvexo(p: readonly Ponto[], x: number, z: number): boolean {
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; if ((b[0] - a[0]) * (z - a[1]) < (b[1] - a[1]) * (x - a[0])) return false; }
  return true;
}

/** O sítio do grupo `(gx, gz)`. */
const sitio = (gx: number, gz: number, semente: number): Ponto => [
  (gx + 0.5 + TREME_GRUPO * (hash2(gx, gz, S_GRUPO + semente) - 0.5)) * GRUPO,
  (gz + 0.5 + TREME_GRUPO * (hash2(gx, gz, S_GRUPO + 1 + semente) - 0.5)) * GRUPO,
];

/** O contorno quebrado: cantos partidos e uma lasca que falta no meio da aresta comprida. */
export function quebrar(p: readonly Ponto[], h: (q: number) => number): Ponto[] {
  const n = p.length, out: Ponto[] = [];
  for (let i = 0; i < n; i++) {
    const antes = p[(i + n - 1) % n], aqui = p[i], depois = p[(i + 1) % n];
    const l0 = Math.hypot(antes[0] - aqui[0], antes[1] - aqui[1]), l1 = Math.hypot(depois[0] - aqui[0], depois[1] - aqui[1]);
    const corta = Math.min(0.3 * l0, 0.3 * l1, 0.06 + 0.4 * h(i) ** 2);
    const para = (q: Ponto, l: number, c: number): Ponto => [aqui[0] + ((q[0] - aqui[0]) * c) / l, aqui[1] + ((q[1] - aqui[1]) * c) / l];
    if (corta > 0.06) out.push(para(antes, l0, corta * (0.6 + 0.6 * h(i + 20))), para(depois, l1, corta));
    else out.push(aqui);
    if (l1 > 1.5) {
      // Para dentro: a vizinha nunca é tocada.
      const t = 0.35 + 0.3 * h(i + 40), dentro = 0.03 + 0.13 * h(i + 60);
      out.push([aqui[0] + (depois[0] - aqui[0]) * t - ((depois[1] - aqui[1]) / l1) * dentro, aqui[1] + (depois[1] - aqui[1]) * t + ((depois[0] - aqui[0]) / l1) * dentro]);
    }
  }
  return out;
}

/** Os planos por mínimos quadrados: `y = a·x + b·z + c` em volta de `(mx, mz)`. */
function planoPor(pts: readonly (readonly [number, number, number])[], mx: number, mz: number): [number, number, number] {
  let sxx = 0, szz = 0, sxz = 0, sxy = 0, szy = 0, sy = 0, sx = 0, sz = 0;
  const n = pts.length;
  for (const [x, z, y] of pts) { const u = x - mx, v = z - mz; sx += u; sz += v; sy += y; sxx += u * u; szz += v * v; sxz += u * v; sxy += u * y; szy += v * y; }
  sxx -= (sx * sx) / n; szz -= (sz * sz) / n; sxz -= (sx * sz) / n; sxy -= (sx * sy) / n; szy -= (sz * sy) / n;
  const det = sxx * szz - sxz * sxz;
  if (!(det > 1e-9)) return [0, 0, sy / n];
  const a = (sxy * szz - szy * sxz) / det, b = (szy * sxx - sxy * sxz) / det;
  return [a, b, (sy - a * sx - b * sz) / n - a * mx - b * mz];
}

const cob = coberturaVazia();

/** Assenta a laje de contorno convexo `inteira` no chão; onde ele é torto demais para ela, parte-a em duas, até `partes` vezes. */
function assentar(inteira: Ponto[], h: (q: number) => number, semente: number, chao: (x: number, z: number) => number, partes = 4): Laje[] {
  const s = inteira.length < 3 ? 0 : area(inteira);
  if (s < AREA_MIN) return [];
  let x = 0, z = 0;
  for (let i = 0; i < inteira.length; i++) {
    const a = inteira[i], b = inteira[(i + 1) % inteira.length], w = (a[0] * b[1] - b[0] * a[1]) / (6 * s);
    x += (a[0] + b[0]) * w; z += (a[1] + b[1]) * w;
  }
  const p = quebrar(inteira, h);
  let raio = 0, perto = Infinity;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    raio = Math.max(raio, Math.hypot(a[0] - x, a[1] - z));
    perto = Math.min(perto, Math.abs((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) / l);
  }
  if (perto < 0.27 || raio > ALCANCE) return [];
  const pts: [number, number, number][] = [[x, z, chao(x, z)]];
  // O contorno inteiro primeiro (relido no degrau, abaixo), depois um anel de dentro.
  for (const [px, pz] of p) pts.push([px, pz, chao(px, pz)]);
  for (let i = 0; i < p.length; i += 2) { const px = x + (p[i][0] - x) * 0.55, pz = z + (p[i][1] - z) * 0.55; pts.push([px, pz, chao(px, pz)]); }
  let [a, b, c] = planoPor(pts, x, z);
  const inclina = Math.hypot(a, b);
  if (inclina > INGREME) return [];
  // Um pouco fora do prumo do chão: a luz separa uma laje da outra.
  const vira = h(80) * Math.PI * 2, tomba = 0.05 * h(81) ** 2;
  a += tomba * Math.cos(vira); b += tomba * Math.sin(vira); c -= tomba * (x * Math.cos(vira) + z * Math.sin(vira));
  let alto = -Infinity;
  for (const [px, pz, y] of pts) alto = Math.max(alto, y - a * px - b * pz - c);
  // O terreno desenhado, em triângulos: os vértices de dentro e o que passa pela beira. Sem isso ele furaria a laje em quinas da grade.
  const r = RESOLUCAO_RELEVO, lidos = new Map<number, number>();
  const vertice = (i: number, j: number): number => {
    const chave = i * 1048576 + j;
    let v = lidos.get(chave);
    if (v === undefined) lidos.set(chave, v = chao(i / r, j / r));
    return v;
  };
  for (let i = Math.ceil((x - raio) * r); i <= (x + raio) * r; i++) for (let j = Math.ceil((z - raio) * r); j <= (z + raio) * r; j++) {
    if (noConvexo(inteira, i / r, j / r)) alto = Math.max(alto, vertice(i, j) - (a * i + b * j) / r - c);
  }
  for (let q = 0; q < p.length; q++) {
    const [ax, az] = p[q], [bx, bz] = p[(q + 1) % p.length], n = Math.ceil(Math.hypot(bx - ax, bz - az) / NA_BEIRA);
    for (let k = 0; k < n; k++) {
      const px = ax + ((bx - ax) * k) / n, pz = az + ((bz - az) * k) / n, i = Math.floor(px * r), j = Math.floor(pz * r), fx = px * r - i, fz = pz * r - j;
      // Os dois triângulos da célula, como em `niveis.alturaEm`.
      const meio = fx >= fz ? vertice(i + 1, j) : vertice(i, j + 1), perto = 1 - Math.max(fx, fz), longe = Math.min(fx, fz);
      alto = Math.max(alto, perto * vertice(i, j) + longe * vertice(i + 1, j + 1) + (1 - perto - longe) * meio - a * px - b * pz - c);
    }
  }
  const cos = 1 / Math.hypot(1, a, b);
  c += alto + (PASSA + GROSSA * h(82) ** 1.5) / cos;
  const limite = DEGRAU_MAX[0] + (DEGRAU_MAX[1] - DEGRAU_MAX[0]) * smoothstep(0.2, EM_PAREDE, inclina);
  const fundo: number[] = [];
  let serve = true;
  for (const [px, pz, py] of pts.slice(1, 1 + p.length)) {
    const degrau = (a * px + b * pz + c - py) * cos;
    if (degrau > limite) serve = false;
    fundo.push(degrau + ENTRA);
  }
  if (!serve) {
    if (!partes || s < 2 * AREA_MIN) return [];
    // Atravessada no comprido, um pouco torta, com a fresta entre as duas.
    let nx = 1, nz = 0, longe = 0;
    for (const q of p) { const l = Math.hypot(q[0] - x, q[1] - z); if (l > longe) { longe = l; nx = (q[0] - x) / l; nz = (q[1] - z) / l; } }
    const g = 0.5 * (h(84 + partes) - 0.5), ax = nx * Math.cos(g) - nz * Math.sin(g), az = nx * Math.sin(g) + nz * Math.cos(g), d = ax * x + az * z, fresta = FRESTA[0] + (FRESTA[1] - FRESTA[0]) * h(88);
    const outra = (q: number): number => h(q + 200 * partes);
    return [...assentar(cortar(inteira, ax, az, d - fresta), h, semente, chao, partes - 1), ...assentar(cortar(inteira, -ax, -az, -d - fresta), outra, semente, chao, partes - 1)];
  }
  const umido = clamp01(ruidoValor(x / 6, z / 6, S_LAJE + 7 + semente) * 1.6 - 0.45);
  return [{ borda: p.flat(), x, z, raio, livre: perto, a, b, c, fundo, tom: h(83), musgo: umido * (1 - smoothstep(28, 62, pts[0][2])) }];
}

/** As lajes do grupo `(gx, gz)`. */
function fazerGrupo(gx: number, gz: number, semente: number): Laje[] {
  const [cx, cz] = sitio(gx, gz, semente), chao = (x: number, z: number): number => alturaJogoEm(x, z, semente);
  const lisa = somaDaMontanha(cx, cz, semente);
  if (lisa < SOBE[0] - 8) return [];
  const y = chao(cx, cz), hg = (q: number): number => hash2(gx, gz, S_GRUPO + 10 + q + semente);
  const parte = PARTE[0] + (PARTE[1] - PARTE[0]) * smoothstep(SOBE[0], SOBE[1], y);
  // Em manchas: um grupo que falta no alto é uma clareira de cascalho entre os outros.
  if (y < SOBE[0] || 0.75 * hg(0) + 0.25 * ruidoValor(cx / 31, cz / 31, S_GRUPO + 5 + semente) > parte) return [];
  // O contorno do grupo: os meios entre os sítios, com o canal.
  let celula: Ponto[] = [[cx - GRUPO, cz - GRUPO], [cx + GRUPO, cz - GRUPO], [cx + GRUPO, cz + GRUPO], [cx - GRUPO, cz + GRUPO]];
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    if (!i && !j) continue;
    const [ox, oz] = sitio(gx + i, gz + j, semente), l = Math.hypot(ox - cx, oz - cz) || 1, nx = (ox - cx) / l, nz = (oz - cz) / l;
    // O mesmo canal para os dois lados.
    const canal = CANAL[0] + (CANAL[1] - CANAL[0]) * hash2(2 * gx + i, 2 * gz + j, S_GRUPO + 3 + semente);
    celula = cortar(celula, nx, nz, (nx * (cx + ox) + nz * (cz + oz)) / 2 - canal);
  }
  if (celula.length < 3) return [];
  const temAgua = aguaPodeTocarArea(cx - GRUPO, cz - GRUPO, 2 * GRUPO, 2 * GRUPO, semente);
  // O rumo: o da curva de nível; no chão plano, qualquer um.
  const gradX = chao(cx + 4, cz) - chao(cx - 4, cz), gradZ = chao(cx, cz + 4) - chao(cx, cz - 4);
  const rumo = Math.hypot(gradX, gradZ) > 0.9 ? Math.atan2(gradX, -gradZ) + 0.35 * (hg(1) - 0.5) : hg(1) * Math.PI;
  const co = Math.cos(rumo), si = Math.sin(rumo), estica = COMPRIDA[0] + (COMPRIDA[1] - COMPRIDA[0]) * hg(2);
  const lado = TAMANHO[0] + (TAMANHO[1] - TAMANHO[0]) * hg(3) ** 1.3;
  const ru = lado * Math.sqrt(estica), rv = lado / Math.sqrt(estica), nu = Math.ceil((1.45 * GRUPO) / ru), nv = Math.ceil((1.45 * GRUPO) / rv);
  // Os sítios das lajes, em fiadas desencontradas; um que falta deixa as vizinhas maiores.
  const vagas = new Map<number, Ponto>();
  const chave = (i: number, j: number): number => (j + 64) * 256 + i + 64;
  for (let j = -nv - 3; j <= nv + 3; j++) for (let i = -nu - 3; i <= nu + 3; i++) {
    const h = (q: number): number => hash2(gx * 97 + i, gz * 89 + j, S_LAJE + q + semente);
    if (h(0) < 0.2) continue;
    vagas.set(chave(i, j), [i + (j & 1 ? 0.5 : 0) + 0.62 * (h(1) - 0.5), j + 0.62 * (h(2) - 0.5)]);
  }
  const out: Laje[] = [];
  for (let j = -nv; j <= nv; j++) for (let i = -nu; i <= nu; i++) {
    const eu = vagas.get(chave(i, j));
    if (!eu) continue;
    let p = celula;
    const mx = eu[0] * ru, mz = eu[1] * rv, sx = cx + mx * co - mz * si, sz = cz + mx * si + mz * co;
    if (Math.hypot(sx - cx, sz - cz) > 1.6 * GRUPO) continue;
    for (let b = -3; b <= 3 && p.length > 2; b++) for (let a = -3; a <= 3 && p.length > 2; a++) {
      const v = a || b ? vagas.get(chave(i + a, j + b)) : undefined;
      if (!v) continue;
      // A mediatriz na grade esticada, levada ao mundo; o encaixe é o mesmo dos dois lados.
      const du = (v[0] - eu[0]) / ru, dv = (v[1] - eu[1]) / rv, nx = du * co - dv * si, nz = du * si + dv * co, l = Math.hypot(nx, nz);
      const meioU = ((v[0] + eu[0]) / 2) * ru, meioV = ((v[1] + eu[1]) / 2) * rv, px = cx + meioU * co - meioV * si, pz = cz + meioU * si + meioV * co;
      const fresta = FRESTA[0] + (FRESTA[1] - FRESTA[0]) * hash2(gx * 97 + 2 * i + a, gz * 89 + 2 * j + b, S_LAJE + 5 + semente);
      p = cortar(p, nx / l, nz / l, (nx * px + nz * pz) / l - fresta);
    }
    if (p.length < 3 || area(p) < AREA_MIN) continue;
    const h = (q: number): number => hash2(gx * 97 + i, gz * 89 + j, S_LAJE + 100 + q + semente);
    for (const laje of assentar(p, h, semente, chao)) {
    const c = coberturaDaMontanha(laje.x, laje.z, semente, chao, cob), rocha = c.pedra + c.rocha + 0.5 * c.terra;
    if (c.peso <= 0 || c.grama > COM_GRAMA || h(90) > smoothstep(COM_ROCHA[0], COM_ROCHA[1], rocha) || c.margem || c.queda > 0) continue;
    if (temAgua && distanciaDaAguaDoRelevo(laje.x, laje.z, laje.raio + DA_AGUA, semente) < laje.raio + DA_AGUA) continue;
    if (noPeDaFormacao(laje.x, laje.z, semente, 0.3 * laje.raio)) continue;
    out.push(laje);
    // Às vezes, outra mais fina por cima: um degrau.
    if (h(91) < 0.22 && laje.raio > 1.8 && Math.hypot(laje.a, laje.b) < 0.6) {
      const k = 0.45 + 0.2 * h(92), foge = 0.9 * (1 - k) * laje.livre * h(93), rumoF = h(94) * Math.PI * 2, dx = foge * Math.cos(rumoF), dz = foge * Math.sin(rumoF);
      const alto = 0.1 + 0.12 * h(95), borda = laje.borda.map((q, w) => (w % 2 ? laje.z + dz + (q - laje.z) * k : laje.x + dx + (q - laje.x) * k));
      out.push({ ...laje, borda, x: laje.x + dx, z: laje.z + dz, raio: laje.raio * k, livre: laje.livre * k, c: laje.c + alto, fundo: laje.fundo.map(() => alto + 0.06), tom: h(96) });
    }
    }
  }
  return out;
}

const grupos = new Map<number, Laje[]>();
let mundoDosGrupos = Number.NaN;

/** As lajes que podem tocar o retângulo `[x0, x1) × [z0, z1)`. */
export function lajesNaArea(x0: number, z0: number, x1: number, z1: number, semente: number): Laje[] {
  const daSerra = bancadasNaArea(x0, z0, x1, z1, semente);
  if (!MONTANHA.ligada) return daSerra;
  const m = primeiraMontanha(semente);
  if (Math.hypot(Math.max(x0 - m.x, 0, m.x - x1), Math.max(z0 - m.z, 0, m.z - z1)) >= RAIO_MACICO) return daSerra;
  const mundo = chaveDoMundo(semente);
  if (mundo !== mundoDosGrupos || grupos.size > 3000) { grupos.clear(); mundoDosGrupos = mundo; }
  const out: Laje[] = daSerra, F = GRUPO;
  for (let gz = Math.floor((z0 - F) / GRUPO); gz * GRUPO < z1 + F; gz++) for (let gx = Math.floor((x0 - F) / GRUPO); gx * GRUPO < x1 + F; gx++) {
    const chave = gx * 1048576 + gz;
    let g = grupos.get(chave);
    if (!g) grupos.set(chave, g = fazerGrupo(gx, gz, semente));
    for (const l of g) if (l.x + l.raio > x0 && l.x - l.raio < x1 && l.z + l.raio > z0 && l.z - l.raio < z1) out.push(l);
  }
  return out;
}

/** O ponto está sobre a laje, com `folga` u em volta? */
export function sobreALaje(l: Laje, x: number, z: number, folga = 0): boolean {
  if ((x - l.x) ** 2 + (z - l.z) ** 2 > (l.raio + folga) ** 2) return false;
  // O contorno não é convexo (a lasca que falta): conta os cruzamentos e, com folga, a distância à beira.
  const p = l.borda, n = p.length;
  let dentro = false, d2 = Infinity;
  for (let i = 0; i < n; i += 2) {
    const ax = p[i], az = p[i + 1], bx = p[(i + 2) % n], bz = p[(i + 3) % n], ex = bx - ax, ez = bz - az;
    if (az > z !== bz > z && x < ax + (ex * (z - az)) / ez) dentro = !dentro;
    if (!folga) continue;
    const t = clamp01(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1));
    d2 = Math.min(d2, (x - ax - ex * t) ** 2 + (z - az - ez * t) ** 2);
  }
  return folga > 0 ? dentro || d2 <= folga * folga : dentro && d2 >= folga * folga;
}

/** Pergunta repetida sobre uma lista de lajes: as de cada célula de 2 u ficam à mão. */
export function sobLajes(lajes: readonly Laje[]): ((x: number, z: number) => boolean) | null {
  if (!lajes.length) return null;
  const grade = new Map<string, Laje[]>();
  return (x, z) => {
    const i = Math.floor(x / 2), j = Math.floor(z / 2), chave = `${i},${j}`;
    let l = grade.get(chave);
    if (!l) grade.set(chave, l = lajes.filter((q) => Math.abs(q.x - 2 * i - 1) < q.raio + 1 && Math.abs(q.z - 2 * j - 1) < q.raio + 1));
    return l.some((q) => sobreALaje(q, x, z, 0));
  };
}

/** O ponto está sobre alguma laje da montanha ou da serra nova, com ou sem ela na cena? */
export const naLajeDaMontanha = (x: number, z: number, semente: number): boolean => lajesNaArea(x - 0.01, z - 0.01, x + 0.01, z + 0.01, semente).some((l) => sobreALaje(l, x, z));

/** As lajes desenhadas, por chunk: a cena as entrega quando monta o chunk (`entregarLajes`) e as tira com ele. */
const naCena = new Map<string, (readonly Laje[])[]>();
let trocas = 0;
/** Sobe a cada chunk de lajes que entra ou sai: quem guarda altura confere por ele. */
export const versaoDasLajes = (): number => trocas;
const daCena = (cx: number, cz: number): string => `${cx},${cz}`;

/** Põe as lajes do chunk na cena; a função devolvida as tira. Vale a última que entrou e ainda está: a do chunk refeito, e de novo a velha se ele for descartado antes da troca. */
export function entregarLajes(cx: number, cz: number, lajes: readonly Laje[]): () => void {
  const chave = daCena(cx, cz);
  const pilha = naCena.get(chave) ?? [], minha = [...lajes];
  naCena.set(chave, pilha);
  pilha.push(minha);
  trocas++;
  return () => {
    const i = pilha.indexOf(minha);
    if (i < 0) return;
    pilha.splice(i, 1);
    if (!pilha.length && naCena.get(chave) === pilha) naCena.delete(chave);
    trocas++;
  };
}

/** A altura (u) do topo da laje `l` no ponto. */
const topo = (l: Laje, x: number, z: number): number => l.a * x + l.b * z + l.c;

/** A laje mais alta sob o ponto, das que estão na cena. */
export function lajeSob(x: number, z: number): Laje | null {
  if (!naCena.size) return null;
  let qual: Laje | null = null;
  const cx = Math.floor(x / TAMANHO_CHUNK), cz = Math.floor(z / TAMANHO_CHUNK);
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const lista = naCena.get(daCena(cx + i, cz + j))?.at(-1);
    if (lista) for (const l of lista) if (!l.barra && sobreALaje(l, x, z) && (!qual || topo(l, x, z) > topo(qual, x, z))) qual = l;
  }
  return qual;
}

/** A altura (u) do topo da laje sob o ponto; `-Infinity` sem nenhuma. */
export function alturaDaLajeEm(x: number, z: number): number {
  const l = lajeSob(x, z);
  return l ? topo(l, x, z) : -Infinity;
}
