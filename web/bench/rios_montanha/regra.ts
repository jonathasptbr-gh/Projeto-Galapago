/**
 * ENSAIO (fora do jogo): a regra dos rios que levam às montanhas.
 *
 * Dois níveis, tudo puro em (lugar, semente):
 * 1. A MALHA: uma montanha por nó de uma malha de `LADO` u, torta e girada. O nó (0, 0) é a montanha de hoje, no
 *    mesmo lugar; o giro põe o começo do jogo no meio de uma casa. Cada casa (quatro montanhas nos cantos) é uma
 *    REGIÃO: a divisa passa pelos cumes, e toda a água dela acaba num lago grande ou pântano, perto do meio.
 * 2. AS BACIAS de 256 u de dentro da região dizem por onde o rio passa: o lago de umas ele atravessa, o de outras ele contorna.
 *
 * A região se descreve sozinha: nenhuma lê rio de outra, e o rio não chega à divisa. Por isso não há ciclo, nem ordem de visita.
 */
import { PASSO_BACIA, baciaEm, sitioBacia } from '../../src/sim/mapa/bacia';
import { sal } from '../../src/sim/mapa/campo';
// @ts-expect-error `junta.mjs` abre estas funções só no pacote do ensaio.
import { RAIO_MACICO, TIGELA, cume, calcularSoma, encontroDeDivisores, longeDoInicio, primeiraMontanha, vagas } from '../../src/sim/mapa/montanha';
import { alturaDoPerfil, elevacaoRelevo } from '../../src/sim/mapa/relevo';
import { fbm, hash2, ruidoValor, smoothstep } from '../../src/sim/mapa/ruido';
import { hipot } from '../../src/sim/vec';

/** Distância (u) entre montanhas vizinhas, antes da variação. */
export const LADO = 1500;
/** Até quanto (u) a montanha sai do nó: escolhe um encontro de três divisores ali perto. */
const SOLTA = 140;
/** Quanto (u) o chão sobe do lago do meio até a divisa da região. */
const RAMPA = 4.5;
/** Torção (u) da divisa, e o tamanho dela. Nula junto das montanhas. */
const TORCE = 70;
const TORCE_ESCALA = 260;

export const PASSO = 16;
/** O rio fica a pelo menos isto (u) da divisa da região. */
const LONGE_DA_DIVISA = 36;
const DISCO = 40;
const CHANCE_ATRAVESSA = 0.5;
const CHANCE_PANTANO = 0.3;
/** Soma (u) da montanha a partir da qual uma nascente é "na montanha" (acima do sopé). */
export const NA_MONTANHA = 9;
/** Queda mínima do nível por u de rio. */
const DESCE = 0.0022;

const S_NO = 90001, S_FORMA = 90011, S_FOZ = 90023, S_BACIA = 90031, S_FONTE = 90053, S_FORA = 90071, S_TORCE = 90089, S_VOLTA = 90107, S_ONDA = 90121;

export interface Monte { i: number; j: number; x: number; z: number; cumes: unknown[] }
export interface Lago { x: number; z: number; raio: number; pantano: boolean; tipo: 'atravessa' | 'largo' | 'fim' | 'longe'; nivel: number; molhado: boolean }
export interface Trecho {
  /** Pontos finais (x, z) da nascente à foz, e por ponto: nível, raio, chão antes do vale. */
  x: number[]; z: number[]; nivel: number[]; raio: number[]; chao: number[];
  deMontanha: boolean;
  /** Índice do rio em que deságua (−1: o lago do fim) e o ponto dele. */
  em: number; no: number;
  /** Nascente: a soma da montanha ali. */
  soma: number;
  /** Índices dos pontos que são centro de lago atravessado. */
  lagos: number[];
}
export interface Regiao { i: number; j: number; fim: Lago; lagos: Lago[]; rios: Trecho[]; calma: number; ms: number }

interface Malha { m0: Monte; ux: number; uz: number; gx0: number; gz0: number }
let malhas = new Map<number, Malha>();
let montes = new Map<string, Monte>();
let regioes = new Map<string, Regiao>();
export function esquecer(): void { malhas = new Map(); montes = new Map(); regioes = new Map(); }

/** A malha: o eixo sai da linha entre a primeira montanha e a origem, sem seno (igual em todo aparelho). */
function malha(semente: number): Malha {
  let m = malhas.get(semente);
  if (!m) {
    const p = primeiraMontanha(semente), d = hipot(p.x, p.z), dx = -p.x / d, dz = -p.z / d, c = Math.SQRT1_2, b = baciaEm(0, 0, semente);
    malhas.set(semente, m = { m0: { i: 0, j: 0, x: p.x, z: p.z, cumes: p.cumes }, ux: c * (dx + dz), uz: c * (dz - dx), gx0: b.gx, gz0: b.gz });
  }
  return m;
}

/** A montanha do nó (i, j). */
export function monteEm(i: number, j: number, semente: number): Monte {
  const g = malha(semente);
  if (!i && !j) return g.m0;
  const chave = `${semente}:${i},${j}`;
  let m = montes.get(chave);
  if (m) return m;
  const px = g.m0.x + LADO * (i * g.ux - j * g.uz), pz = g.m0.z + LADO * (i * g.uz + j * g.ux);
  const cx = Math.floor(px / PASSO_BACIA), cz = Math.floor(pz / PASSO_BACIA);
  let lugar: [number, number] | null = null, nota = Infinity, perto: [number, number] = [px, pz], dPerto = Infinity;
  for (let gz = cz - 2; gz <= cz + 2; gz++) for (let gx = cx - 2; gx <= cx + 2; gx++) {
    const a = sitioBacia(gx, gz, semente), viz: Array<[number, number]> = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dx || dz) viz.push(sitioBacia(gx + dx, gz + dz, semente));
    for (let p = 0; p < 8; p++) for (let q = p + 1; q < 8; q++) {
      const e = encontroDeDivisores(a, viz[p], viz[q], semente) as [number, number] | null;
      if (!e) continue;
      const d = hipot(e[0] - px, e[1] - pz);
      if (d >= dPerto && d > SOLTA) continue;
      if (hipot(e[0], e[1]) < 2200 && !longeDoInicio(e[0], e[1], g.gx0, g.gz0, semente)) continue;
      if (d < dPerto) { dPerto = d; perto = e; }
      // O mesmo encontro aparece pelos três sítios: a nota vem do lugar arredondado.
      const s = hash2(Math.round(e[0]), Math.round(e[1]), sal(S_NO, semente));
      if (d <= SOLTA && s < nota) { nota = s; lugar = e; }
    }
  }
  const [x, z] = lugar ?? perto, s0 = (sal(S_FORMA, semente) + Math.floor(hash2(i, j, sal(S_NO, semente)) * 2 ** 30)) | 0;
  const sorte = (k: number) => (q: number): number => hash2(k, q, s0);
  const alto = 106 + 3 * sorte(0)(0), cumes = [cume(x, z, alto, 215, sorte(1))], n = 2 + Math.floor(sorte(2)(0) * 2), giro = sorte(2)(1) * Math.PI * 2;
  for (let k = 0; k < n; k++) {
    const q = sorte(10 + k), a = giro + ((k + 0.5 * (q(20) - 0.5)) / n) * Math.PI * 2, d = 118 + 64 * q(21);
    cumes.push(cume(x + d * Math.cos(a), z + d * Math.sin(a), alto * (0.52 + 0.22 * q(22)), 144, q));
  }
  montes.set(chave, m = { i, j, x, z, cumes });
  return m;
}

/** O nó mais perto de (x, z) na malha reta. */
function noPerto(x: number, z: number, semente: number): [number, number] {
  const g = malha(semente), dx = (x - g.m0.x) / LADO, dz = (z - g.m0.z) / LADO;
  return [dx * g.ux + dz * g.uz, -dx * g.uz + dz * g.ux];
}

/** As montanhas cujo disco alcança o ponto (em geral, nenhuma ou uma). */
function montesEm(x: number, z: number, semente: number, raio = RAIO_MACICO): Monte[] {
  const [a, b] = noPerto(x, z, semente), i0 = Math.round(a), j0 = Math.round(b), out: Monte[] = [];
  for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) {
    const m = monteEm(i, j, semente);
    if (hipot(x - m.x, z - m.z) < raio) out.push(m);
  }
  return out;
}

const VAGA = vagas.length - 4;
/** O que as montanhas fazem no ponto: quanto do chão de baixo some e quanto se soma. */
export function somaEm(x: number, z: number, semente: number): { some: number; soma: number } {
  let some = 0, soma = 0;
  for (const m of montesEm(x, z, semente)) {
    calcularSoma(m, hipot(x - m.x, z - m.z), x, z, semente, VAGA);
    some = Math.max(some, vagas[VAGA + 2]);
    soma += vagas[VAGA + 3];
    vagas[VAGA] = Number.NaN;
  }
  return { some, soma };
}

const lado = (a: Monte, b: Monte, x: number, z: number): number => (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);

/** A região do ponto e a distância (u) à divisa mais perto. A conta de cada divisa é a mesma dos dois lados. */
export function regiaoEm(x: number, z: number, semente: number): { i: number; j: number; divisa: number } {
  let calma = 1;
  const s = sal(S_TORCE, semente);
  for (const m of montesEm(x, z, semente, 560)) calma = Math.min(calma, smoothstep(240, 560, hipot(x - m.x, z - m.z)));
  if (calma > 0) {
    const a = x / TORCE_ESCALA, b = z / TORCE_ESCALA;
    const wx = 2 * TORCE * calma * (fbm(a, b, s, 2) - 0.5), wz = 2 * TORCE * calma * (fbm(a + 40, b + 40, s + 7, 2) - 0.5);
    x += wx; z += wz;
  }
  const [a, b] = noPerto(x, z, semente), i0 = Math.floor(a), j0 = Math.floor(b);
  for (const [di, dj] of VOLTA) {
    const i = i0 + di, j = j0 + dj, A = monteEm(i, j, semente), B = monteEm(i + 1, j, semente), C = monteEm(i + 1, j + 1, semente), D = monteEm(i, j + 1, semente);
    const e0 = lado(A, B, x, z), e1 = lado(B, C, x, z), e2 = lado(D, C, x, z), e3 = lado(A, D, x, z);
    if (e0 >= 0 && e1 >= 0 && e2 < 0 && e3 < 0) {
      return { i, j, divisa: Math.min(e0 / hipot(B.x - A.x, B.z - A.z), e1 / hipot(C.x - B.x, C.z - B.z), -e2 / hipot(C.x - D.x, C.z - D.z), -e3 / hipot(D.x - A.x, D.z - A.z)) };
    }
  }
  throw new Error(`(${x}, ${z}) sem região na semente ${semente}`);
}
const VOLTA = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const;

/** O fim das águas da região: o fundo de uma bacia perto do meio; na do começo do jogo, o lago do começo. */
export function fimDaRegiao(i: number, j: number, semente: number): Lago {
  const g = malha(semente), s = sal(S_FOZ, semente);
  const b0 = baciaEm(0, 0, semente), [ox, oz] = sitioBacia(b0.gx, b0.gz, semente), r0 = regiaoEm(ox, oz, semente);
  const doInicio = r0.i === i && r0.j === j;
  let x = ox, z = oz;
  if (!doInicio) {
    const u = 0.36 + 0.28 * hash2(i, j, s), v = 0.36 + 0.28 * hash2(i, j, s + 1);
    const A = monteEm(i, j, semente), B = monteEm(i + 1, j, semente), C = monteEm(i + 1, j + 1, semente), D = monteEm(i, j + 1, semente);
    const px = (1 - v) * ((1 - u) * A.x + u * B.x) + v * ((1 - u) * D.x + u * C.x), pz = (1 - v) * ((1 - u) * A.z + u * B.z) + v * ((1 - u) * D.z + u * C.z);
    const b = baciaEm(px, pz, semente);
    [x, z] = sitioBacia(b.gx, b.gz, semente);
  }
  void g;
  const pantano = !doInicio && hash2(i, j, s + 2) < CHANCE_PANTANO;
  return { x, z, pantano, tipo: 'fim', nivel: 0, molhado: true, raio: doInicio ? 24 : pantano ? 42 : 28 + 14 * hash2(i, j, s + 3) };
}

/** O chão de base da regra nova, antes dos vales: o de hoje, a rampa da região e as montanhas. */
export function baseNova(x: number, z: number, semente: number, reg = regiaoEm(x, z, semente)): number {
  const fim = fimGuardado(reg.i, reg.j, semente), d = hipot(x - fim.x, z - fim.z), { some, soma } = somaEm(x, z, semente);
  const h = alturaDoPerfil(elevacaoRelevo(x, z, semente)) + RAMPA * smoothstep(0, 1, d / (d + reg.divisa + 1e-9));
  return h + some * (6 - h) + soma;
}
const fins = new Map<string, Lago>();
const fimGuardado = (i: number, j: number, semente: number): Lago => {
  const k = `${semente}:${TIGELA.quanto}:${i},${j}`;
  let f = fins.get(k);
  if (!f) { if (fins.size > 400) fins.clear(); fins.set(k, f = fimDaRegiao(i, j, semente)); }
  return f;
};

class Monte2 {
  private c: number[] = []; private v: number[] = [];
  get vazio(): boolean { return !this.c.length; }
  push(c: number, v: number): void {
    const a = this.c, b = this.v; let i = a.length; a.push(c); b.push(v);
    while (i > 0) { const p = (i - 1) >> 1; if (a[p] <= c) break; a[i] = a[p]; b[i] = b[p]; i = p; }
    a[i] = c; b[i] = v;
  }
  pop(): number {
    const a = this.c, b = this.v, out = b[0], c = a.pop()!, v = b.pop()!, n = a.length;
    if (n) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && a[k + 1] < a[k]) k++; if (a[k] >= c) break; a[i] = a[k]; b[i] = b[k]; i = k; } a[i] = c; b[i] = v; }
    return out;
  }
}

/** Onde um rio cruza outro, ou a si mesmo, fora do encontro: os pares de rios e o lugar. */
export function cruzamentos(rios: Array<Pick<Trecho, 'x' | 'z'>>): Array<{ a: number; b: number; x: number; z: number }> {
  const LADO_CASA = 32, casas = new Map<number, number[]>(), segs: number[][] = [], out: Array<{ a: number; b: number; x: number; z: number }> = [];
  rios.forEach((r, id) => { for (let k = 1; k < r.x.length; k++) segs.push([r.x[k - 1], r.z[k - 1], r.x[k], r.z[k], id, k]); });
  const de = (a: number[], x: number, z: number): number => (a[2] - a[0]) * (z - a[1]) - (a[3] - a[1]) * (x - a[0]);
  segs.forEach((g, i) => {
    for (let z = Math.floor(Math.min(g[1], g[3]) / LADO_CASA); z <= Math.floor(Math.max(g[1], g[3]) / LADO_CASA); z++) for (let x = Math.floor(Math.min(g[0], g[2]) / LADO_CASA); x <= Math.floor(Math.max(g[0], g[2]) / LADO_CASA); x++) {
      const k = (x + 50000) * 100003 + z;
      let c = casas.get(k);
      if (!c) casas.set(k, c = []);
      for (const j of c) {
        const o = segs[j];
        if (o[4] === g[4] && Math.abs(o[5] - g[5]) < 2) continue;
        if (de(g, o[0], o[1]) * de(g, o[2], o[3]) < -1e-9 && de(o, g[0], g[1]) * de(o, g[2], g[3]) < -1e-9) out.push({ a: o[4], b: g[4], x: g[0], z: g[1] });
      }
      c.push(i);
    }
  });
  return out;
}

/** Tudo da região (i, j): o lago do fim, os lagos das bacias e os rios, da nascente à foz. */
export function regiao(i: number, j: number, semente: number): Regiao {
  const chave = `${semente}:${i},${j}`, salva = regioes.get(chave);
  if (salva) return salva;
  const t0 = performance.now(), fim: Lago = { ...fimDaRegiao(i, j, semente) };
  const cantos = [monteEm(i, j, semente), monteEm(i + 1, j, semente), monteEm(i + 1, j + 1, semente), monteEm(i, j + 1, semente)];
  const xs = cantos.map((m) => m.x), zs = cantos.map((m) => m.z), F = 2 * TORCE;
  const cx0 = Math.floor((Math.min(...xs) - F) / PASSO), cz0 = Math.floor((Math.min(...zs) - F) / PASSO);
  const nx = Math.ceil((Math.max(...xs) + F) / PASSO) - cx0 + 1, nz = Math.ceil((Math.max(...zs) + F) / PASSO) - cz0 + 1, N = nx * nz;
  const X = (c: number): number => (cx0 + (c % nx)) * PASSO, Z = (c: number): number => (cz0 + Math.floor(c / nx)) * PASSO;
  const h = new Float64Array(N).fill(Number.NaN), divisa = new Float64Array(N), volta = new Float64Array(N);
  const sv = sal(S_VOLTA, semente);
  for (let c = 0; c < N; c++) {
    const x = X(c), z = Z(c), r = regiaoEm(x, z, semente);
    if (r.i !== i || r.j !== j || r.divisa < LONGE_DA_DIVISA) continue;
    h[c] = baseNova(x, z, semente, r);
    divisa[c] = r.divisa;
    volta[c] = 1 + 3 * smoothstep(0.35, 0.65, ruidoValor(x / 150, z / 150, sv + 2)) + 2.6 * smoothstep(0.35, 0.65, ruidoValor(x / 70, z / 70, sv)) + 1.2 * smoothstep(0.35, 0.65, ruidoValor(x / 31, z / 31, sv + 1)) + 1.5 * (1 - smoothstep(LONGE_DA_DIVISA, 90, r.divisa));
  }

  // Os lagos das bacias de dentro. Na encosta da montanha não há: lá são os lagos do alto.
  const lagos: Lago[] = [], sb = sal(S_BACIA, semente);
  const gx0 = Math.floor(Math.min(...xs) / PASSO_BACIA) - 1, gx1 = Math.floor(Math.max(...xs) / PASSO_BACIA) + 1;
  const gz0 = Math.floor(Math.min(...zs) / PASSO_BACIA) - 1, gz1 = Math.floor(Math.max(...zs) / PASSO_BACIA) + 1;
  for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
    const [x, z] = sitioBacia(gx, gz, semente), r = regiaoEm(x, z, semente);
    if (r.i !== i || r.j !== j || (x === fim.x && z === fim.z) || somaEm(x, z, semente).soma > 5) continue;
    if (hipot(x - fim.x, z - fim.z) < fim.raio + DISCO + 30) continue;
    const passa = r.divisa > LONGE_DA_DIVISA + DISCO + PASSO && hash2(gx, gz, sb) < CHANCE_ATRAVESSA, pantano = hash2(gx, gz, sb + 1) < CHANCE_PANTANO;
    lagos.push({ x, z, pantano, tipo: passa ? 'atravessa' : 'largo', nivel: 0, molhado: false, raio: passa ? 12 + 8 * hash2(gx, gz, sb + 2) : pantano ? 6 : 7 + 5 * hash2(gx, gz, sb + 2) });
  }
  // Nó extra por lago em que o rio entra: o do fim é N, os atravessados vêm depois. Dentro do disco só se anda reto até o centro.
  const nos = [fim, ...lagos.filter((l) => l.tipo === 'atravessa')], portas: number[][] = nos.map(() => []), disco = new Int16Array(N).fill(-1);
  const raioDisco = (l: Lago): number => (l.tipo === 'fim' ? l.raio + 22 : DISCO);
  for (let c = 0; c < N; c++) {
    if (Number.isNaN(h[c])) continue;
    const x = X(c), z = Z(c);
    nos.forEach((l, k) => { if (hipot(x - l.x, z - l.z) < raioDisco(l)) disco[c] = k; });
    for (const l of lagos) if (l.tipo === 'largo' && hipot(x - l.x, z - l.z) < DISCO + 4) disco[c] = 9999;
  }
  const portaDe = new Int16Array(N).fill(-1);
  for (let c = 0; c < N; c++) if (!Number.isNaN(h[c]) && disco[c] < 0) for (const d of [1, -1, nx, -nx]) {
    const k = disco[c + d];
    if (k >= 0 && k < 9999 && portaDe[c] < 0) { portaDe[c] = k; portas[k].push(c); }
  }
  const T = N + nos.length, desce = new Int32Array(T).fill(-2); // −2: sem rio; −1: o fim
  const custoAteFim = new Float64Array(T), caminho: number[][] = [], donos = new Int16Array(T).fill(-1), fora = new Uint8Array(T), nasce = new Uint8Array(T), junto = new Uint8Array(N);
  const px = (c: number): number => (c < N ? X(c) : nos[c - N].x), pz = (c: number): number => (c < N ? Z(c) : nos[c - N].z);
  desce[N] = -1;

  const custo = new Float64Array(T), para = new Int32Array(T), feito = new Uint8Array(T);
  /** Do que já é rio para fora: quanto custa a água de cada célula chegar a ele. `fino`: o riacho de fora, que só deságua em rio de montanha. */
  const espalhar = (fino: boolean): void => {
    custo.fill(Infinity); para.fill(-2); feito.fill(0);
    const monte = new Monte2();
    for (let c = 0; c < T; c++) if (desce[c] !== -2 && !nasce[c] && !(fino && (c >= N || fora[c] || portaDe[c] >= 0))) { custo[c] = 0.3 * custoAteFim[c]; monte.push(custo[c], c); }
    const tentar = (u: number, v: number, len: number, hu: number, hv: number, fator: number): void => {
      if (feito[v] || desce[v] !== -2) return;
      const c = custo[u] + len * fator * (1 + 0.05 * Math.max(0, hv - 1)) + 45 * Math.max(0, hu - hv);
      if (c < custo[v]) { custo[v] = c; para[v] = u; monte.push(c, v); }
    };
    while (!monte.vazio) {
      const u = monte.pop();
      if (feito[u]) continue;
      feito[u] = 1;
      if (u >= N) {
        const l = nos[u - N];
        for (const v of portas[u - N]) tentar(u, v, hipot(X(v) - l.x, Z(v) - l.z), 0, h[v], 1);
        continue;
      }
      if (!fino && portaDe[u] > 0) {
        const v = N + portaDe[u], l = nos[portaDe[u]];
        tentar(u, v, hipot(X(u) - l.x, Z(u) - l.z), h[u], h[u], 0.7);
      }
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const v = u + dx + dz * nx;
        if (Number.isNaN(h[v]) || disco[v] >= 0) continue;
        // Na diagonal, entre duas células de rio, o novo cruzaria o antigo.
        if (dx && dz && desce[u + dx] !== -2 && desce[u + dz * nx] !== -2) continue;
        tentar(u, v, PASSO * (dx && dz ? Math.SQRT2 : 1), h[u], h[v], volta[v] * (junto[v] ? 2.5 : 1));
      }
    }
  };
  const nascer = (c: number, deFora: boolean): void => {
    const k = caminho.length, out = [c];
    nasce[c] = 1;
    let u = c;
    while (desce[u] === -2) { const p = para[u]; desce[u] = p; donos[u] = k; fora[u] = deFora ? 1 : 0; out.push(p); u = p; }
    for (let q = out.length - 2; q >= 0; q--) custoAteFim[out[q]] = custoAteFim[out[q + 1]] + hipot(px(out[q]) - px(out[q + 1]), pz(out[q]) - pz(out[q + 1]));
    // Dali em diante, correr ao lado deste rio custa caro: o que chega perto deságua.
    for (const c of out) if (c < N) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const v = c + dx + dz * nx; if (v >= 0 && v < N) junto[v] = 1; }
    caminho.push(out);
  };
  const celula = (x: number, z: number): number => Math.round(x / PASSO) - cx0 + nx * (Math.round(z / PASSO) - cz0);
  const livre = (c: number): boolean => c >= 0 && c < N && !Number.isNaN(h[c]) && disco[c] < 0 && desce[c] === -2;

  // As nascentes da montanha: 3 a 5 em cada canto, nas dobras da encosta. Primeiro a principal de cada canto.
  const fontes: Array<{ c: number; ordem: number }> = [];
  cantos.forEach((m, q) => {
    const s = (sal(S_FONTE, semente) + Math.floor(hash2(m.i, m.j, S_FONTE) * 2 ** 30) + q) | 0, cand: Array<{ c: number; nota: number }> = [];
    for (let k = 0; k < 160; k++) {
      const dx = (hash2(k, 0, s) - 0.5) * 460, dz = (hash2(k, 1, s) - 0.5) * 460, r = hipot(dx, dz);
      if (r < 75 || r > 230) continue;
      const c = celula(m.x + dx, m.z + dz);
      if (!livre(c) || cand.some((o) => o.c === c) || somaEm(X(c), Z(c), semente).soma < 22) continue;
      const viz = [c - 2, c + 2, c - 2 * nx, c + 2 * nx].filter((v) => !Number.isNaN(h[v]));
      cand.push({ c, nota: viz.reduce((a, v) => a + h[v], 0) / viz.length - h[c] });
    }
    cand.sort((a, b) => b.nota - a.nota || a.c - b.c);
    const quantas = 3 + Math.floor(3 * hash2(0, 2, s)), boas: number[] = [];
    for (const o of cand) {
      if (boas.length >= quantas) break;
      if (boas.every((b) => hipot(X(b) - X(o.c), Z(b) - Z(o.c)) >= 62)) { fontes.push({ c: o.c, ordem: boas.length }); boas.push(o.c); }
    }
  });
  fontes.sort((a, b) => a.ordem - b.ordem);
  let daMontanha = 0;
  for (const f of fontes) {
    if (!livre(f.c)) continue;
    espalhar(false);
    if (para[f.c] === -2) continue;
    nascer(f.c, false);
    daMontanha++;
  }
  // As de fora: uma para cada três da montanha, riacho curto que só deságua em rio de montanha.
  const querFora = Math.floor(daMontanha / 3), sf = (sal(S_FORA, semente) + Math.floor(hash2(i, j, S_FORA) * 2 ** 30)) | 0, postas: number[] = [];
  for (let k = 0, suja = true; k < 1500 && postas.length < querFora; k++) {
    const c = Math.floor(hash2(k, 0, sf) * nx) + nx * Math.floor(hash2(k, 1, sf) * nz);
    if (!livre(c) || divisa[c] < 60 || postas.some((p) => hipot(X(p) - X(c), Z(p) - Z(c)) < 200)) continue;
    if (suja) { espalhar(true); suja = false; }
    if (para[c] === -2 || somaEm(X(c), Z(c), semente).soma > 2) continue;
    let comp = 0;
    for (let u = c; desce[u] === -2; u = para[u]) comp += hipot(px(u) - px(para[u]), pz(u) - pz(para[u]));
    if (comp < 80 || comp > 260) continue;
    nascer(c, true);
    postas.push(c);
    suja = true;
  }

  // Quanta água passa: nascentes de montanha e de fora acima de cada ponto, e o caminho mais comprido.
  const qm = new Float64Array(T), qf = new Float64Array(T), longo = new Float64Array(T), minimo = new Float64Array(T).fill(Infinity), filhos = new Int16Array(T);
  for (let c = 0; c < T; c++) if (desce[c] >= 0) filhos[desce[c]]++;
  const fila: number[] = [];
  for (const q of caminho) { if (fora[q[0]]) qf[q[0]]++; else qm[q[0]]++; fila.push(q[0]); }
  const chaoDe = (c: number): number => (c < N ? h[c] : baseNova(nos[c - N].x, nos[c - N].z, semente));
  const ordem: number[] = [];
  while (fila.length) {
    const u = fila.pop()!, v = desce[u];
    ordem.push(u);
    minimo[u] = Math.min(minimo[u], chaoDe(u));
    if (v < 0) continue;
    qm[v] += qm[u]; qf[v] += qf[u];
    longo[v] = Math.max(longo[v], longo[u] + hipot(px(u) - px(v), pz(u) - pz(v)));
    // O vale corta o morro que o rio acha no caminho; o riacho de fora não manda no nível do rio dele.
    if (!(fora[u] && !fora[v])) minimo[v] = Math.min(minimo[v], minimo[u]);
    if (--filhos[v] === 0) fila.push(v);
  }
  if (ordem.length !== caminho.reduce((a, q) => a + q.length - 1, 0) + 1) throw new Error(`região ${chave}: ciclo`);
  // O nível sobe do fim às nascentes, nunca menos que `DESCE`: a água não tem como subir rio abaixo.
  const nivel = new Float64Array(T);
  for (let k = ordem.length - 1; k >= 0; k--) {
    const u = ordem[k], v = desce[u];
    if (v < 0) { nivel[u] = Math.min(minimo[u], chaoDe(u)) - 0.15; continue; }
    nivel[u] = Math.max(nivel[v] + DESCE * hipot(px(u) - px(v), pz(u) - pz(v)), minimo[u] - 0.15);
  }
  const raio = (c: number): number => (fora[c] ? 0.6 + Math.min(0.25, 0.001 * longo[c]) : 0.55 + 0.75 * Math.sqrt(qm[c]) + 0.1 * qf[c] + Math.min(0.6, 0.0005 * longo[c]));

  // A linha final: a média móvel tira os degraus da grade e a onda do lugar entorta. A de cada rio acaba na do rio em que deságua.
  const fx = new Float64Array(T).fill(Number.NaN), fz = new Float64Array(T);
  const so = sal(S_ONDA, semente);
  const rios: Trecho[] = caminho.map((q) => {
    const n = q.length;
    let x = q.map(px), z = q.map(pz);
    const ultimo = q[n - 1], preso = q.map((c, k) => c >= N || (k === n - 1 && n > 1));
    if (!Number.isNaN(fx[ultimo])) { x[n - 1] = fx[ultimo]; z[n - 1] = fz[ultimo]; }
    for (let p = 0; p < 3; p++) {
      const a = x.slice(), b = z.slice();
      for (let k = 1; k < n - 1; k++) if (!preso[k]) { a[k] = 0.25 * x[k - 1] + 0.5 * x[k] + 0.25 * x[k + 1]; b[k] = 0.25 * z[k - 1] + 0.5 * z[k] + 0.25 * z[k + 1]; }
      x = a; z = b;
    }
    q.forEach((c, k) => { if (Number.isNaN(fx[c])) { fx[c] = x[k]; fz[c] = z[k]; } });
    return {
      x, z, nivel: q.map((c) => nivel[c]), raio: q.map((c, k) => (k === n - 1 ? raio(q[Math.max(0, n - 2)]) : raio(c))), chao: q.map(chaoDe), deMontanha: !fora[q[0]],
      em: ultimo === N ? -1 : donos[ultimo], no: ultimo === N ? -1 : caminho[donos[ultimo]].indexOf(ultimo), soma: somaEm(X(q[0]), Z(q[0]), semente).soma,
      lagos: q.flatMap((c, k) => (c > N && k < n - 1 ? [k] : [])),
    };
  });
  const onda = (x: number, z: number, forca: number): [number, number] => {
    let f = forca;
    for (const l of nos) f = Math.min(f, forca * smoothstep(0, l.tipo === 'fim' ? 50 : 40, hipot(x - l.x, z - l.z) - 0.4 * l.raio));
    const w = (q: number): number => 40 * (ruidoValor(x / 62 + 60 * q, z / 62, so + q) - 0.5) + 10 * (ruidoValor(x / 23 + 60 * q, z / 23, so + 5 + q) - 0.5);
    return [x + f * w(0), z + f * w(1)];
  };
  // Em ponto fino antes da onda: a curva é do lugar, igual para quem se junta.
  const entortar = (forca: number): Array<{ o: Trecho; de: number[] }> => rios.map((r) => {
    const o: Trecho = { ...r, x: [], z: [], nivel: [], raio: [], chao: [], lagos: [] }, de: number[] = [];
    for (let k = 0; k < r.x.length; k++) {
      if (r.lagos.includes(k)) o.lagos.push(o.x.length);
      de.push(o.x.length);
      const P = k + 1 < r.x.length ? 4 : 1;
      for (let s = 0; s < P; s++) {
        const t = s / P, e = (a: number[]): number => (P === 1 ? a[k] : a[k] + (a[k + 1] - a[k]) * t), [x, z] = onda(e(r.x), e(r.z), forca);
        o.x.push(x); o.z.push(z); o.nivel.push(e(r.nivel)); o.raio.push(e(r.raio)); o.chao.push(e(r.chao));
      }
    }
    return { o, de };
  });
  // A onda que faria um rio cruzar outro (ou a si mesmo) se acalma até não cruzar.
  let fios = entortar(1), calma = 1;
  while (calma > 0.05 && cruzamentos(fios.map((f) => f.o)).length) fios = entortar(calma -= 0.1);
  const finais = fios.map(({ o }) => ({ ...o, no: o.em < 0 ? -1 : fios[o.em].de[o.no] }));
  fim.nivel = nivel[N];
  nos.forEach((l, k) => { if (k && desce[N + k] !== -2) { l.nivel = nivel[N + k]; l.molhado = true; } });
  for (const l of lagos) if (l.tipo === 'atravessa' && !l.molhado) { l.tipo = 'longe'; l.raio = l.pantano ? 6 : Math.min(l.raio, 12); }
  const out: Regiao = { i, j, fim, lagos, rios: finais, calma, ms: performance.now() - t0 };
  regioes.set(chave, out);
  return out;
}

/** As regiões que tocam o quadrado de `meio` u para cada lado da origem. */
export function regioesNaArea(meio: number, semente: number): Regiao[] {
  const vistas = new Set<string>();
  for (let z = -meio; z <= meio; z += 100) for (let x = -meio; x <= meio; x += 100) { const r = regiaoEm(x, z, semente); vistas.add(`${r.i},${r.j}`); }
  return [...vistas].sort().map((k) => { const [i, j] = k.split(',').map(Number); return regiao(i, j, semente); });
}
