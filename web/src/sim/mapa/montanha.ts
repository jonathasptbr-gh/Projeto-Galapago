/**
 * MONTANHAS: uma a cada ~1500 u, somadas lisas ao relevo antes da hidrografia
 * (`relevo.baseJogo`): os rios já são traçados sobre o chão levantado;
 * paredões, rampas e pedras vêm depois da água (`paredoes.ts`,
 * `pedras_montanha.ts`).
 *
 * Cada maciço fica num encontro de três divisores de água (vértice do Voronoi
 * das bacias): os divisores viram cristas, os rios nascem lá em cima e descem
 * a três lagos no sopé. A primeira é a mais perto do começo; as outras saem de
 * uma malha presa a ela (`montanhaDoNo`). Os discos nunca se encostam: cada
 * ponto é de uma montanha ou de nenhuma (`montanhaEm`). Puro em `(x, z, semente)`.
 */

import { baciaEm, sitioBacia, PASSO_BACIA } from './bacia';
import { SERRA_DO_CLIMA, sal } from './campo';
import { MARGEM_FIRME, MARGEM_NO_CHAO, RELEVO_NOVO } from './relevo_opcao';
import { clamp01, hash2, ruidoValor, smoothstep, fbm } from './ruido';
import { hipot } from '../vec';

/** A montanha, fixa em todo mundo. */
export const MONTANHA = {
  /** @soTeste os testes desligam-na para comparar com o chão sem ela. */
  ligada: true,
};

/** Chave das memórias por semente: os mundos com e sem montanha, com e sem o relevo novo e a margem que segue o chão não se misturam. */
export function chaveDoMundo(semente: number): number {
  return semente + 2 ** 32 * ((MONTANHA.ligada ? 1 : 0) + (RELEVO_NOVO.ligada ? 2 : 0) + (MARGEM_NO_CHAO.ligada ? 4 : 0) + (MARGEM_FIRME.ligada ? 8 : 0));
}

/** Raio (u) da influência da primeira montanha: o pé do sopé. As outras têm o delas em `Macico.raio`. */
export const RAIO_MACICO = 537;
/** Raio (u) das outras: o miolo é o mesmo, o sopé é mais curto, para não tomarem o mundo. */
export const RAIO_DAS_OUTRAS = 420;
/** Soma (u) do sopé no fim dele, onde começa o núcleo. */
const ALTURA_SOPE = 9;
/** Raio (u) em que o sopé acaba de subir. */
const RAIO_NUCLEO = 247;
/** Soma (u) do cume principal sobre o sopé, mais um sorteio de até 3 u. */
const ALTURA_NUCLEO = 106;
/** Bacias (células da grade) em volta da do início que a montanha não toca. */
const ANEL_INICIO = 1;
/** Folga (u) entre o disco e essas bacias, e em quantos pontos da borda ela é conferida (um a cada ~7 u). */
const FOLGA_INICIO = 6;
const PONTOS_DA_BORDA = 384;
/** Até quantas células da grade se procura o lugar. */
const BUSCA = 6;
/** A malha das montanhas: o lado (u) e até quanto (u) cada uma sai do nó, à procura de um encontro de três divisores. */
export const LADO_DA_MALHA = 1500;
const SOLTA_DO_NO = 140;
/** Até onde (u) da origem um lugar ainda pode tocar as bacias do início. */
const PERTO_DO_INICIO = 2200;

const S_LUGAR = 14011;
const S_FORMA = 14029;
const S_TORCE = 14051;
const S_CRISTA = 14071;
const S_NO = 90001;

/** Quanto os sulcos abrem e fecham a pirâmide (fração da distância ao cume). */
const SULCO = 0.55;
/** Altura (u) do ruído de crista na encosta. */
const CRISTA = 9;

/** Quanto a pirâmide afina no alto (1: cone reto). */
const EXPOENTE_CUME = 1.15;

/** Quanto do relevo de hoje some no núcleo, e a altura (u) a que ele tende. */
const CALMA = 0.75;
const CHAO_NUCLEO = 6;

/** Um cume: pirâmide de faces irregulares (as arestas leem na câmera). */
interface Cume { x: number; z: number; alto: number; raio: number; faces: Float64Array; sal: number }

export interface Macico {
  /** O nó dela na malha: (0, 0) é a primeira. */
  i: number;
  j: number;
  x: number;
  z: number;
  cumes: Cume[];
  /** A semente dos sorteios só dela (gigantes, trilhas, formações): na primeira, a do mundo. */
  sorte: number;
  /** Raio (u) do disco: fora dele ela não muda nada. */
  raio: number;
  /** Até onde (u, do cume) os rios são de montanha, e onde voltam a ser os da planície. */
  rio: readonly [number, number];
  /** De onde a onde (u, do cume) o vale de montanha dá lugar à correção do lado do rio (`relevo_formas`). */
  lado: readonly [number, number];
  /** Até onde (u, do cume) vão as trilhas. */
  trilhas: number;
}
/** O que muda entre a primeira e as outras. */
const PRIMEIRA = { raio: RAIO_MACICO, rio: [361, 471], lado: [455, 490], trilhas: 348 } as const;
const OUTRA = { raio: RAIO_DAS_OUTRAS, rio: [325, 404], lado: [392, 416], trilhas: 312 } as const;

/** Chave das memórias por montanha: o mundo e o nó dela; a da primeira é a do mundo. */
export const chaveDaMontanha = (m: Macico, semente: number): number => ((m.i & 127) * 128 + (m.j & 127)) * 2 ** 36 + chaveDoMundo(semente);

/** Quantas montanhas cada memória de plano guarda: quem volta a uma delas não a refaz. */
const MONTANHAS_GUARDADAS = 24;
/** Guarda na memória por montanha e larga a que entrou há mais tempo, além do teto. */
export function guardarMontanha<T>(memo: Map<number, T>, chave: number, v: T, teto = MONTANHAS_GUARDADAS): T {
  memo.delete(chave);
  memo.set(chave, v);
  if (memo.size > teto) memo.delete(memo.keys().next().value!);
  return v;
}

/** Centro e raio do círculo pelos três sítios, se nenhum outro sítio cai nele. */
function encontroDeDivisores(a: [number, number], b: [number, number], c: [number, number], semente: number): [number, number] | null {
  const bx = b[0] - a[0], bz = b[1] - a[1], cx = c[0] - a[0], cz = c[1] - a[1];
  const d = 2 * (bx * cz - bz * cx);
  if (Math.abs(d) < 1) return null;
  const b2 = bx * bx + bz * bz, c2 = cx * cx + cz * cz;
  const ux = (cz * b2 - bz * c2) / d, uz = (bx * c2 - cx * b2) / d;
  const x = a[0] + ux, z = a[1] + uz;
  return baciaEm(x, z, semente).f1 >= hipot(ux, uz) - 1e-6 ? [x, z] : null;
}

/** O disco da montanha não encosta em nenhuma das bacias em volta do início? */
function longeDoInicio(x: number, z: number, gx0: number, gz0: number, semente: number): boolean {
  const dentro = (px: number, pz: number): boolean => {
    const b = baciaEm(px, pz, semente);
    return Math.abs(b.gx - gx0) <= ANEL_INICIO && Math.abs(b.gz - gz0) <= ANEL_INICIO;
  };
  for (let i = 0; i < PONTOS_DA_BORDA; i++) {
    const a = (i / PONTOS_DA_BORDA) * Math.PI * 2;
    if (dentro(x + (RAIO_MACICO + FOLGA_INICIO) * Math.cos(a), z + (RAIO_MACICO + FOLGA_INICIO) * Math.sin(a))) return false;
  }
  for (let gz = gz0 - ANEL_INICIO; gz <= gz0 + ANEL_INICIO; gz++) {
    for (let gx = gx0 - ANEL_INICIO; gx <= gx0 + ANEL_INICIO; gx++) {
      const [sx, sz] = sitioBacia(gx, gz, semente);
      if (hipot(sx - x, sz - z) < RAIO_MACICO + FOLGA_INICIO) return false;
    }
  }
  return true;
}

function cume(x: number, z: number, alto: number, raio: number, sorte: (q: number) => number): Cume {
  const n = 4 + Math.floor(sorte(0) * 2);
  const giro = sorte(1) * Math.PI * 2;
  const faces = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) {
    const a = giro + ((i + 0.5 * (sorte(2 + i) - 0.5)) / n) * Math.PI * 2;
    faces[i * 2] = Math.cos(a);
    faces[i * 2 + 1] = Math.sin(a);
  }
  return { x, z, alto, raio, faces, sal: Math.floor(sorte(9) * 1e6) };
}

const memo = new Map<number, Macico>();
let ultimaSemente = Number.NaN;
let ultimo: Macico | null = null;

/** A primeira montanha da semente: a mais perto do início que não toca as bacias dele. */
export function primeiraMontanha(semente: number): Macico {
  if (semente === ultimaSemente && ultimo) return ultimo;
  let m = memo.get(semente);
  if (!m) {
    m = criar(semente);
    if (memo.size > 16) memo.clear();
    memo.set(semente, m);
  }
  ultimaSemente = semente;
  ultimo = m;
  return m;
}

/** Os encontros de três divisores de que o sítio da célula é um. */
function* encontrosDaCelula(gx: number, gz: number, semente: number): Generator<[number, number]> {
  const a = sitioBacia(gx, gz, semente), viz: Array<[number, number]> = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dx || dz) viz.push(sitioBacia(gx + dx, gz + dz, semente));
  for (let i = 0; i < viz.length; i++) for (let j = i + 1; j < viz.length; j++) {
    const p = encontroDeDivisores(a, viz[i], viz[j], semente);
    if (p) yield p;
  }
}

function criar(semente: number): Macico {
  const { gx: gx0, gz: gz0 } = baciaEm(0, 0, semente);
  let lugar: [number, number] | null = null, perto = Infinity;
  for (let raio = 2; raio <= BUSCA && !(perto < (raio - 1.5) * PASSO_BACIA); raio++) {
    for (let gz = gz0 - raio; gz <= gz0 + raio; gz++) {
      for (let gx = gx0 - raio; gx <= gx0 + raio; gx++) {
        if (Math.max(Math.abs(gx - gx0), Math.abs(gz - gz0)) !== raio) continue;
        for (const p of encontrosDaCelula(gx, gz, semente)) {
          const d = hipot(p[0], p[1]);
          if (d < perto && longeDoInicio(p[0], p[1], gx0, gz0, semente)) {
            perto = d;
            lugar = p;
          }
        }
      }
    }
  }
  if (!lugar) throw new Error(`semente ${semente}: sem lugar para a montanha`);
  return { i: 0, j: 0, x: lugar[0], z: lugar[1], cumes: cumesDe(lugar[0], lugar[1], semente), sorte: semente, ...PRIMEIRA };
}

/** Os cumes da montanha de centro `(x, z)`, pela semente dos sorteios dela. */
function cumesDe(x: number, z: number, semente: number): Cume[] {
  const s0 = sal(S_FORMA, semente);
  const sorte = (k: number) => (q: number): number => hash2(k, q, s0);
  const alto = ALTURA_NUCLEO + 3 * hash2(0, 0, sal(S_LUGAR, semente));
  const cumes = [cume(x, z, alto, 215, sorte(1))];
  // Os cumes menores, em volta: uma serra curta, não um cone sozinho.
  const n = 2 + Math.floor(sorte(2)(0) * 2);
  const giro = sorte(2)(1) * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const q = sorte(10 + i);
    const a = giro + ((i + 0.5 * (q(20) - 0.5)) / n) * Math.PI * 2, d = 118 + 64 * q(21);
    cumes.push(cume(x + d * Math.cos(a), z + d * Math.sin(a), alto * (0.52 + 0.22 * q(22)), 144, q));
  }
  return cumes;
}

/** A malha das montanhas da semente: a primeira e um dos eixos dela. O giro põe o começo do jogo no meio de quatro montanhas; sai da linha entre ele e a primeira, sem seno (igual em todo aparelho). */
interface Malha { semente: number; primeira: Macico; ux: number; uz: number; gx0: number; gz0: number; nos: Map<number, Macico>; casas: Map<number, readonly Macico[]> }
const malhas: Malha[] = [];
const MAX_MALHAS = 6;

function malhaDe(semente: number): Malha {
  const aberta = malhas[0];
  if (aberta?.semente === semente) return aberta;
  const k = malhas.findIndex((g) => g.semente === semente);
  let g = k < 0 ? null : malhas.splice(k, 1)[0];
  if (!g) {
    const primeira = primeiraMontanha(semente), d = hipot(primeira.x, primeira.z), dx = -primeira.x / d, dz = -primeira.z / d, b = baciaEm(0, 0, semente);
    g = { semente, primeira, ux: Math.SQRT1_2 * (dx + dz), uz: Math.SQRT1_2 * (dz - dx), gx0: b.gx, gz0: b.gz, nos: new Map(), casas: new Map() };
  }
  malhas.unshift(g);
  if (malhas.length > MAX_MALHAS) malhas.pop();
  return g;
}

/** A montanha do nó `(i, j)` da malha: o (0, 0) é a primeira. */
export function montanhaDoNo(i: number, j: number, semente: number): Macico {
  const g = malhaDe(semente);
  if (!i && !j) return g.primeira;
  const chave = (i + 0x8000) * 0x10000 + j + 0x8000;
  let m = g.nos.get(chave);
  if (!m) {
    m = criarNoNo(g, i, j);
    if (g.nos.size > 4096) g.nos.clear();
    g.nos.set(chave, m);
  }
  return m;
}

function criarNoNo(g: Malha, i: number, j: number): Macico {
  const { semente, primeira: p } = g, px = p.x + LADO_DA_MALHA * (i * g.ux - j * g.uz), pz = p.z + LADO_DA_MALHA * (i * g.uz + j * g.ux);
  const cx = Math.floor(px / PASSO_BACIA), cz = Math.floor(pz / PASSO_BACIA), s0 = sal(S_NO, semente);
  // Dos encontros a até `SOLTA_DO_NO` do nó, um sorteado; sem nenhum, o mais perto.
  let lugar: [number, number] | null = null, nota = Infinity, perto: [number, number] = [px, pz], dPerto = Infinity;
  for (let gz = cz - 2; gz <= cz + 2; gz++) for (let gx = cx - 2; gx <= cx + 2; gx++) for (const e of encontrosDaCelula(gx, gz, semente)) {
    const d = hipot(e[0] - px, e[1] - pz);
    if ((d >= dPerto && d > SOLTA_DO_NO) || (hipot(e[0], e[1]) < PERTO_DO_INICIO && !longeDoInicio(e[0], e[1], g.gx0, g.gz0, semente))) continue;
    if (d < dPerto) { dPerto = d; perto = e; }
    // O mesmo encontro aparece pelos três sítios, com o último bit diferente: a nota vem do lugar arredondado.
    const s = hash2(Math.round(e[0]), Math.round(e[1]), s0);
    if (d <= SOLTA_DO_NO && s < nota) { nota = s; lugar = e; }
  }
  const [x, z] = lugar ?? perto, sorte = Math.floor(hash2(i, j, s0) * 2 ** 31);
  return { i, j, x, z, cumes: cumesDe(x, z, sorte), sorte, ...OUTRA };
}

/** As montanhas da malha com o disco a menos de `folga` (u) do retângulo. */
function discosPerto(x0: number, z0: number, x1: number, z1: number, folga: number, semente: number): Macico[] {
  const g = malhaDe(semente), cx = (x0 + x1) / 2 - g.primeira.x, cz = (z0 + z1) / 2 - g.primeira.z, a = (cx * g.ux + cz * g.uz) / LADO_DA_MALHA, b = (cz * g.ux - cx * g.uz) / LADO_DA_MALHA;
  // Mais do que a montanha sai do nó, com o maior disco: nenhuma escapa.
  const r = (hipot(x1 - x0, z1 - z0) / 2 + folga + RAIO_MACICO + 2 * SOLTA_DO_NO) / LADO_DA_MALHA, out: Macico[] = [];
  for (let j = Math.ceil(b - r); j <= b + r; j++) for (let i = Math.ceil(a - r); i <= a + r; i++) {
    const m = montanhaDoNo(i, j, semente);
    if (hipot(Math.max(x0 - m.x, 0, m.x - x1), Math.max(z0 - m.z, 0, m.z - z1)) < m.raio + folga) out.push(m);
  }
  return out;
}

/** As montanhas cujo disco toca o retângulo; nenhuma com a opção desligada. */
export const montanhasNaArea = (x0: number, z0: number, x1: number, z1: number, semente: number): Macico[] =>
  (MONTANHA.ligada ? discosPerto(x0, z0, x1, z1, 0, semente) : []);

/** Até quantos u do disco a montanha ainda conta em `montanhasPerto`. */
export const COROA = 60;
/** Lado (u) da casa em que se guarda quem está perto: a conta por ponto é a mais repetida do mundo. */
const CASA = 64;
let casaI = Number.NaN, casaJ = Number.NaN, casaDe = Number.NaN, naCasa: readonly Macico[] = [];

/** As montanhas com o disco a menos de `COROA` u da casa do ponto: quase sempre nenhuma ou uma. */
export function montanhasPerto(x: number, z: number, semente: number): readonly Macico[] {
  const i = Math.floor(x / CASA), j = Math.floor(z / CASA);
  if (i === casaI && j === casaJ && semente === casaDe) return naCasa;
  const { casas } = malhaDe(semente), chave = (i + 0x100000) * 0x200000 + j + 0x100000;
  let l = casas.get(chave);
  if (!l) {
    if (casas.size > 8192) casas.clear();
    casas.set(chave, l = discosPerto(i * CASA, j * CASA, (i + 1) * CASA, (j + 1) * CASA, COROA, semente));
  }
  casaI = i;
  casaJ = j;
  casaDe = semente;
  return naCasa = l;
}

/** A montanha em cujo disco o ponto está; `null` fora de todos. Não olha a opção. */
export function montanhaEm(x: number, z: number, semente: number): Macico | null {
  for (const m of montanhasPerto(x, z, semente)) if (hipot(x - m.x, z - m.z) < m.raio) return m;
  return null;
}

/** As montanhas da semente por distância (u) do ponto ao disco, a mais perto primeiro, até `alcance` u. */
export const montanhasPorPerto = (x: number, z: number, alcance: number, semente: number): Macico[] => {
  const d = (m: Macico): number => hipot(x - m.x, z - m.z) - m.raio;
  return MONTANHA.ligada ? discosPerto(x, z, x, z, alcance, semente).sort((a, b) => d(a) - d(b)) : [];
};

/** Senos e cossenos do giro do domínio em cada oitava (~37° a mais em cada). */
const GIROS = [0.61, 1.26, 1.91].map((a) => [Math.cos(a), Math.sin(a)] as const);

/** Crista 0..1 com o domínio girado em cada oitava: as cristas não seguem os eixos x e z. */
export function cristas(x: number, z: number, salt: number, freq = 1 / 52): number {
  let soma = 0, norma = 0, amp = 1;
  for (let i = 0; i < GIROS.length; i++) {
    const [c, s] = GIROS[i];
    const n = 1 - Math.abs(2 * ruidoValor((x * c - z * s) * freq, (x * s + z * c) * freq, salt + i * 1013) - 1);
    soma += amp * n * n;
    norma += amp;
    amp *= 0.42;
    freq *= 2;
  }
  return soma / norma;
}

/**
 * Memória do último ponto de cada vaga (o preparo do chunk pede o mesmo ponto
 * várias vezes): `x`, `z`, quanto do chão de hoje some e quanto se soma. Só
 * poupa conta; o valor é o mesmo sem ela.
 */
export const VAGAS = 1 << 16;
/** Duas metades: a dos pontos da treliça de 0,5 u e a dos meios dela (os texels da neve), que não se expulsam. */
const vagas = new Float64Array(VAGAS * 8).fill(Number.NaN);
let sementeDasVagas = Number.NaN;

/** A vaga (0..`VAGAS` − 1) de `(x, z)`, pelo lugar: em 128 × 128 u, dois pontos da treliça de 0,5 u nunca disputam a mesma. */
export function vagaDoPonto(x: number, z: number): number {
  return ((Math.floor(x * 2) & 255) << 8) | (Math.floor(z * 2) & 255);
}

/** O chão `h` (u) de hoje em `(x, z)` com a montanha somada; `h` fora dela e com a opção desligada. */
export function comMontanha(h: number, x: number, z: number, semente: number): number {
  const v = MONTANHA.ligada ? vagaDe(x, z, semente) : -1;
  return v < 0 ? h : h + vagas[v + 2] * (CHAO_NUCLEO - h) + vagas[v + 3];
}

/** O que a montanha lisa soma ao chão (u), sem o relevo de base: a encosta que os degraus (`paredoes.ts`) cortam. */
export function somaDaMontanha(x: number, z: number, semente: number): number {
  const v = vagaDe(x, z, semente);
  return v < 0 ? 0 : vagas[v + 3];
}

/** A vaga com a conta de `(x, z)`; −1 fora dos maciços. */
function vagaDe(x: number, z: number, semente: number): number {
  const m = montanhaEm(x, z, semente);
  if (!m) return -1;
  if (semente !== sementeDasVagas) {
    vagas.fill(Number.NaN);
    sementeDasVagas = semente;
  }
  const v = (vagaDoPonto(x, z) + (Math.floor(x * 4) & 1) * VAGAS) * 4;
  if (vagas[v] !== x || vagas[v + 1] !== z) {
    vagas[v] = x;
    vagas[v + 1] = z;
    calcularSoma(m, hipot(x - m.x, z - m.z), x, z, semente, v);
  }
  return v;
}

/** Escreve na vaga `v` o quanto o chão de hoje some e o quanto se soma em `(x, z)`, a `r` do cume. */
function calcularSoma(m: Macico, r: number, x: number, z: number, semente: number, v: number): void {
  const st = sal(S_TORCE, semente);
  // O contorno entortado: nada no cume (fica onde foi posto) nem no pé (a borda é exata).
  const torce = 44 * smoothstep(0, 90, r) * (1 - smoothstep(m.raio * 0.7, m.raio, r));
  const px = x + torce * (fbm(x / 85, z / 85, st, 2) - 0.5), pz = z + torce * (fbm(x / 85 + 41, z / 85 + 17, st, 2) - 0.5);
  const rr = hipot(px - m.x, pz - m.z);
  const sope = ALTURA_SOPE * clamp01((m.raio - rr) / (m.raio - RAIO_NUCLEO)) ** 1.7;
  let nucleo = 0;
  for (const c of m.cumes) {
    const cx = px - c.x, cz = pz - c.z;
    const rc = hipot(cx, cz);
    let ro = 0;
    for (let i = 0; i < c.faces.length; i += 2) ro = Math.max(ro, cx * c.faces[i] + cz * c.faces[i + 1]);
    // Nem com o sulco mais fundo o ponto entra na pirâmide: nada a somar.
    if ((0.75 * ro + 0.25 * rc) * (1 - SULCO / 2) >= c.raio) continue;
    // Sulcos e contrafortes que descem do cume: o ruído anda no ângulo, então nenhum fecha em tigela.
    if (rc > 0) {
      const cos = cx / rc, sen = cz / rc, e = rc / 90;
      const n = 0.65 * ruidoValor(cos * 1.9 + e + 50, sen * 1.9 + 50, c.sal) + 0.35 * ruidoValor(cos * 4.3 + 90, sen * 4.3 + e + 90, c.sal + 1);
      ro = (0.75 * ro + 0.25 * rc) * (1 + SULCO * (n - 0.5));
    }
    const h = c.alto * clamp01(1 - ro / c.raio) ** EXPOENTE_CUME;
    if (h > nucleo) nucleo = h;
  }
  const forca = smoothstep(0, 14, nucleo) * smoothstep(0, 26, r);
  const crista = forca > 0 ? forca * CRISTA * (cristas(x, z, sal(S_CRISTA, semente)) - 0.45) : 0;
  const { t } = baciaEm(x, z, semente);
  // No núcleo a serra baixa de hoje, com as cristas em grade, some sob a montanha.
  vagas[v + 2] = CALMA * smoothstep(0, 12, nucleo);
  vagas[v + 3] = Math.max(0, (sope + nucleo) * (0.35 + 0.65 * smoothstep(0.2, 0.9, t)) + crista);
}

/**
 * 0..1: quanto o ponto está na encosta (0 fora dela e com a opção desligada).
 * Ali o rio não enche baixada nem abre garganta, e corre no fundo de um vale (`medirVale`).
 */
export function pesoDaMontanha(x: number, z: number, semente: number): number {
  if (!MONTANHA.ligada) return 0;
  const m = montanhaEm(x, z, semente);
  return m ? 1 - smoothstep(m.rio[0], m.rio[1], hipot(x - m.x, z - m.z)) : 0;
}

/** Altura (u) do chão a partir da qual nenhuma árvore nasce na montanha; antes dela já rareiam (`flora_montanha`). */
export const LINHA_ARVORE_MONTANHA = 66;

/** MA1: a inclinação (u por u) acima da qual nenhuma planta de chão nasce na montanha: 30°. */
const ENCOSTA_SEM_PLANTA = Math.tan(Math.PI / 6);
/** RT8: idem na parede de barranco e ravina, fora dela: a encosta gramada chega a ~40°. */
const BARRANCO_SEM_PLANTA = Math.tan((40 * Math.PI) / 180);

/** MA1: o ponto é encosta da montanha íngreme demais para planta de chão? `chao` é a altura do chão desenhado. */
export function encostaSemPlanta(x: number, z: number, semente: number, chao: (x: number, z: number) => number): boolean {
  const limite = pesoDaMontanha(x, z, semente) > 0 ? ENCOSTA_SEM_PLANTA : RELEVO_NOVO.ligada ? BARRANCO_SEM_PLANTA : Infinity;
  return limite < Infinity
    && hipot(chao(x + 0.5, z) - chao(x - 0.5, z), chao(x, z + 0.5) - chao(x, z - 0.5)) > limite;
}

/**
 * A altitude de bioma (com o ruído de borda, `bordaH` de `campo`) na montanha:
 * quem decide a serra ali é a cobertura do chão (`serra`, 0..1, de
 * `cobertura_montanha.serraDaCobertura`), não a elevação do ruído de base, que
 * não conhece o maciço. Fora dela (`peso` 0) devolve `bordaH`.
 */
export function bordaDaMontanha(bordaH: number, peso: number, serra: number): number {
  return peso > 0 ? bordaH + peso * (SERRA_DO_CLIMA[0] - 0.02 + (SERRA_DO_CLIMA[1] - SERRA_DO_CLIMA[0] + 0.04) * serra - bordaH) : bordaH;
}
