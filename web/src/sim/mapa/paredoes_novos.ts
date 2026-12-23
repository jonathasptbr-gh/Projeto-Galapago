/**
 * OS PAREDÕES NOVOS: a parede da montanha feita de volumes. A planta da parede
 * é partida em células tortas, e cada uma é um bloco do `kit_rocha`, do chão
 * até um topo plano que passa do ponto mais alto da célula. Numa parede a
 * prumo isso dá colunas altas, com fendas entre elas; onde o lugar pede
 * (`escadaEm`), o topo é arredondado a um nível comum e as curvas do terreno
 * viram patamares, com capim em cima.
 *
 * Só desenho, e só onde ela não anda: nenhum ponto de bloco sai da parede
 * (inclinação de `ANDA` para cima), então rota, pulo e colisão são os do chão
 * de sempre. Puro em `(célula, semente)`: chunks vizinhos se encaixam.
 */
import { TAMANHO_CHUNK } from './campo';
import { type MalhaKit, malhaVazia, porBloco, porTufo } from './kit_rocha';
import { MONTANHA, RAIO_MACICO, primeiraMontanha, somaDaMontanha } from './montanha';
import { aguaPodeTocarArea, distanciaDaAguaDoRelevo, granitoDoRelevo } from './relevo';
import { clamp01, hash2, ruidoValor, smoothstep } from './ruido';

/** A opção PAREDÕES NOVOS (⚙ › TESTES DA VERSÃO), desligada. Muda pedras e lajes: quem a troca recarrega o jogo, e o Worker recebe o mesmo valor. */
export const PAREDOES_NOVOS = { ligada: false };

/** Tangente do chão em que ela ainda anda (45°) e a que o meio da célula precisa ter. */
export const ANDA = 1;
export const DE_PAREDE = 1.05;
/** Lado (u) da célula; a chance de uma faltar (as vizinhas crescem sobre ela), do trecho de feixes ao de faces grandes; e o quanto o sítio foge do meio. */
const CELULA = 1.5;
const FALTA: readonly [number, number] = [0.08, 0.66];
const TREME = 0.8;
/** Meia largura (u) da fenda entre dois blocos: quase todas finas, algumas fundas. */
const FENDA: readonly [number, number] = [0.012, 0.11];
/** O que uma coluna passa (u) do chão da célula: a comum, e a destacada. */
const PASSA = 0.9;
const DESTACA = 3.4;
/** Junto da borda de cima ela só recorta a silhueta (u). */
const NA_BORDA = 0.55;
/** O degrau (u) do patamar, a chance de um bloco juntar dois num só e o desnível entre vizinhos. */
const PATAMAR: readonly [number, number] = [0.95, 1.4];
const DOBRA = 0.26;
const DESNIVEL = 0.16;
/** Altura (u) sobre o pé da parede até onde há patamares, e a altura do chão em que o capim rareia. */
const ESCADA_ATE = 11;
const CAPIM: readonly [number, number] = [58, 84];
/** Folga (u) até a água. */
const DA_AGUA = 1.2;
/** Os andares da coluna: a altura (u) de cada um; cada um recua para a parede uma parte do que o chão recua ali. */
const ANDAR: readonly [number, number] = [2.2, 8.5];
const RECUA: readonly [number, number] = [0.15, 0.92];
/** O feixe: a chance de um andar se partir em lascas a prumo, a largura (u) delas e quanto (do andar) uma pode ser mais baixa. */
const FEIXE = 0.62;
const LASCA = 0.78;
const LASCA_BAIXA = 0.5;
/** A menor planta (u²) de uma peça: menos que isso é uma agulha. */
const MENOR = 0.22;
/** A parede mais a prumo (tangente) que ainda é escada: acima disso o patamar seria uma prateleira. */
const ESCADA_INGREME: readonly [number, number] = [1.6, 2.4];
/** Os blocos caídos no pé: um por célula deste lado (u), a chance, e a altura (u) que passam do chão: ela pisa neles sem se notar. */
const CELULA_CAIDO = 0.75;
const CAIDO = 0.95;
const CAIDO_ALTO: readonly [number, number] = [0.34, 1.1];
/** Quanto (u) o bloco entra no chão. */
const ENTRA = 0.35;
const S = 71011;

type Ponto = readonly [number, number];
type Chao = (x: number, z: number) => number;

/** Uma célula da parede, pronta. */
export interface Celula {
  x: number; z: number;
  pe: Ponto[];
  alto: number;
  verde: number;
  escada: boolean;
  /** A descida, o rumo dela, e as alturas em que os andares acabam (o último é o topo). */
  g: number; dx: number; dz: number;
  andares: number[];
  base: number;
}

/** Quanto (0..1) a parede ali é escada de patamares. */
const escadaEm = (x: number, z: number, semente: number): number => smoothstep(0.46, 0.54, ruidoValor(x / 15, z / 15, S + 50 + semente));

const chaveDe = (i: number, j: number): number => (i + 32768) * 65536 + j + 32768;

/** O sítio da célula, ou nada: a que falta. */
function sitio(i: number, j: number, semente: number): Ponto | null {
  const faces = smoothstep(0.38, 0.62, ruidoValor((i * CELULA) / 8, (j * CELULA) / 8, S + 54 + semente));
  if (hash2(i, j, S + semente) < FALTA[0] + (FALTA[1] - FALTA[0]) * faces) return null;
  return [(i + 0.5 + TREME * (hash2(i, j, S + 1 + semente) - 0.5)) * CELULA, (j + 0.5 + TREME * (hash2(i, j, S + 2 + semente) - 0.5)) * CELULA];
}

/** A tangente da encosta em `(x, z)` e o rumo da descida. */
function encosta(chao: Chao, x: number, z: number): [number, number, number] {
  const gx = chao(x + 0.4, z) - chao(x - 0.4, z), gz = chao(x, z + 0.4) - chao(x, z - 0.4), g = Math.hypot(gx, gz);
  return [g / 0.8, g > 0 ? -gx / g : 1, g > 0 ? -gz / g : 0];
}

export function fazerCelula(i: number, j: number, semente: number, chao: Chao): Celula | null {
  const eu = sitio(i, j, semente);
  if (!eu) return null;
  // O meio dela é o meio do que nela é parede: a célula da borda também vira bloco, e não sobra parede nua.
  let [x, z] = eu;
  if (encosta(chao, x, z)[0] < DE_PAREDE) {
    let n = 0, sx = 0, sz = 0;
    for (let k = 0; k < 8; k++) {
      const X = eu[0] + 0.62 * CELULA * Math.cos(k * 0.7854), Z = eu[1] + 0.62 * CELULA * Math.sin(k * 0.7854);
      if (encosta(chao, X, Z)[0] >= DE_PAREDE) { n++; sx += X; sz += Z; }
    }
    if (n < 2) return null;
    x = sx / n; z = sz / n;
  }
  const [g, dx, dz] = encosta(chao, x, z);
  if (g < DE_PAREDE || somaDaMontanha(x, z, semente) <= 0) return null;
  const h = (q: number): number => hash2(i, j, S + 10 + q + semente);
  // A célula: as mediatrizes com os sítios em volta.
  let p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]): Ponto => [eu[0] + 2.6 * CELULA * a, eu[1] + 2.6 * CELULA * b]);
  for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) {
    const o = a || b ? sitio(i + a, j + b, semente) : null;
    if (!o) continue;
    const l = Math.hypot(o[0] - eu[0], o[1] - eu[1]), nx = (o[0] - eu[0]) / l, nz = (o[1] - eu[1]) / l;
    // A mesma fenda dos dois lados.
    const f = FENDA[0] + (FENDA[1] - FENDA[0]) * hash2(2 * i + a, 2 * j + b, S + 5 + semente) ** 3;
    p = cortar(p, nx, nz, nx * eu[0] + nz * eu[1] + l / 2 - f);
  }
  if (p.length < 3) return null;
  // O que sairia da parede volta para dentro dela.
  const dentro = p.map((q): Ponto => {
    // Do meio para fora, até onde a parede acaba: um patamar estreito no caminho também a acaba.
    let t = 0;
    while (t < 0.99 && encosta(chao, x + (q[0] - x) * (t + 0.1), z + (q[1] - z) * (t + 0.1))[0] >= ANDA) t += 0.1;
    return [x + (q[0] - x) * t, z + (q[1] - z) * t];
  });
  const pe = limpo(dentro);
  if (pe.length < 3 || areaDe(pe) < 0.2) return null;

  // O pé da parede e a borda dela, pelo rumo da descida.
  const y = chao(x, z);
  let base = y, d = 0;
  while (d < 7) { d += 0.8; const e = chao(x + dx * d, z + dz * d); if (base - e < 0.64 * ANDA) break; base = e; }
  const naBorda = encosta(chao, x - 1.3 * dx, z - 1.3 * dz)[0] < ANDA;
  // Escada ou coluna é do trecho, e não do bloco: o declive é o médio em volta.
  let declive = 0;
  for (let q = 0; q < 6; q++) declive += encosta(chao, x + 1.8 * Math.cos(q * 1.0472), z + 1.8 * Math.sin(q * 1.0472))[0] / 6;
  const escada = y - base < ESCADA_ATE && 0.46 + 0.08 * h(1) < escadaEm(x, z, semente) * (1 - smoothstep(ESCADA_INGREME[0], ESCADA_INGREME[1], declive));
  // O topo: torto na coluna, quase de nível no patamar; a coluna deita para dentro da parede.
  const torce = escada ? 0.05 : 0.22, ta = torce * (h(2) - 0.5) + (escada ? 0 : 0.1) * dx * -1, tb = torce * (h(3) - 0.5) - (escada ? 0 : 0.1) * dz;
  const deita = escada ? 0.04 : Math.min(0.5, 0.05 * g) * (0.4 + h(4)), k = escada ? 0.97 : 0.9 + 0.07 * h(5);
  const alto2 = pe.map((q): Ponto => [x + (q[0] - x) * k - dx * deita, z + (q[1] - z) * k - dz * deita]);
  let alto = chao(x, z);
  for (const q of alto2) alto = Math.max(alto, chao(q[0], q[1]) - ta * (q[0] - x) - tb * (q[1] - z));
  // De onde a frente dela parte.
  let baixo = Infinity;
  for (const q of pe) baixo = Math.min(baixo, chao(q[0], q[1]));
  const andares: number[] = [];
  if (escada) {
    // O mesmo degrau num bom trecho da parede: os patamares de vizinhas se emendam.
    const passo = PATAMAR[0] + (PATAMAR[1] - PATAMAR[0]) * hash2(Math.floor(x / 48), Math.floor(z / 48), S + 51 + semente);
    alto = Math.ceil((alto - 0.1) / passo) * passo;
    for (let v = (Math.floor(baixo / passo) + 1) * passo; v < alto - 0.1; v += passo) if (v - baixo > 0.3 && h(Math.round(v / passo) + 90) > DOBRA) andares.push(v - DESNIVEL * h(80 + andares.length));
    alto -= DESNIVEL * h(6) - 0.05;
  } else {
    // Em grupos: umas famílias de colunas mais altas que as outras.
    const grupo = smoothstep(0.35, 0.75, ruidoValor(x / 4.2, z / 4.2, S + 52 + semente));
    const sobe = PASSA * h(7) * (0.35 + grupo) + DESTACA * grupo * h(8) ** 3;
    alto += naBorda ? Math.min(sobe, NA_BORDA * h(9)) + 0.05 : 0.05 + sobe;
    for (let v = baixo; ;) {
      v += ANDAR[0] + (ANDAR[1] - ANDAR[0]) * h(80 + andares.length) ** 1.6;
      if (v > alto - 1.1) break;
      andares.push(v);
    }
  }
  andares.push(alto);
  const verde = (1 - smoothstep(CAPIM[0], CAPIM[1], alto)) * clamp01(escada ? 1.2 : 3 * ruidoValor(x / 7, z / 7, S + 53 + semente) - 1.4);
  return { x, z, pe, alto, verde, escada, g, dx, dz, andares, base: baixo };
}

/**
 * A malha dos blocos com a célula no chunk `(cx, cz)`, a partir do canto dele, ou `null` sem parede.
 * `fora` tira os que uma cratera alcança.
 */
export function paredeDoChunk(cx: number, cz: number, semente: number, chao: Chao, fora?: (x: number, z: number) => boolean): MalhaKit | null {
  if (!PAREDOES_NOVOS.ligada || !MONTANHA.ligada) return null;
  const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK, m = primeiraMontanha(semente);
  if (Math.hypot(x0 + TAMANHO_CHUNK / 2 - m.x, z0 + TAMANHO_CHUNK / 2 - m.z) > RAIO_MACICO + TAMANHO_CHUNK) return null;
  // O chão numa grade de 0,5 u, lido uma vez por ponto.
  const lidos = new Map<number, number>(), no = (a: number, b: number): number => {
    const c = chaveDe(a, b);
    let v = lidos.get(c);
    if (v === undefined) lidos.set(c, v = chao(a / 2, b / 2));
    return v;
  };
  const liso: Chao = (x, z) => {
    const u = x * 2, v = z * 2, a = Math.floor(u), b = Math.floor(v), fx = u - a, fz = v - b;
    const meio = fx >= fz ? no(a + 1, b) : no(a, b + 1), perto = 1 - Math.max(fx, fz), longe = Math.min(fx, fz);
    return perto * no(a, b) + longe * no(a + 1, b + 1) + (1 - perto - longe) * meio;
  };

  const temAgua = aguaPodeTocarArea(x0 - 4, z0 - 4, TAMANHO_CHUNK + 8, TAMANHO_CHUNK + 8, semente), out = malhaVazia();
  for (let j = Math.floor(z0 / CELULA) - 1; j * CELULA < z0 + TAMANHO_CHUNK; j++) for (let i = Math.floor(x0 / CELULA) - 1; i * CELULA < x0 + TAMANHO_CHUNK; i++) {
    const eu = sitio(i, j, semente);
    if (!eu || eu[0] < x0 || eu[0] >= x0 + TAMANHO_CHUNK || eu[1] < z0 || eu[1] >= z0 + TAMANHO_CHUNK) continue;
    const c = fazerCelula(i, j, semente, liso);
    if (!c || fora?.(c.x, c.z) || (temAgua && distanciaDaAguaDoRelevo(c.x, c.z, 4, semente) < DA_AGUA + CELULA)) continue;
    por(out, c, (q) => hash2(i, j, S + 200 + q + semente), x0, z0, liso, granitoDoRelevo(c.x, c.z, semente) > 0.5);
  }
  caidos(out, x0, z0, semente, liso, (x, z) => !!fora?.(x, z) || (temAgua && distanciaDaAguaDoRelevo(x, z, 4, semente) < DA_AGUA));
  return out.pos.length ? out : null;
}

/** Corta o contorno pelo semiplano `nx·x + nz·z ≤ d`. */
function cortar(p: readonly Ponto[], nx: number, nz: number, d: number): Ponto[] {
  const out: Ponto[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], fa = nx * a[0] + nz * a[1] - d, fb = nx * b[0] + nz * b[1] - d;
    if (fa <= 0) out.push(a);
    if (fa <= 0 !== fb <= 0) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}

const areaDe = (p: readonly Ponto[]): number => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + (a[0] * b[1] - b[0] * a[1]) / 2; }, 0);

/**
 * O contorno na parte em que o chão passa de `v`: a frente é a curva de nível, com um ponto dela no
 * meio, e as células vizinhas a cortam no mesmo lugar. É o que emenda os patamares.
 */
function acima(p: readonly Ponto[], chao: Chao, v: number, dx: number, dz: number): Ponto[] {
  const dentro = p.map((q) => chao(q[0], q[1]) > v), n = p.length, comeco = dentro.findIndex((d, i) => !d && dentro[(i + n - 1) % n]);
  if (comeco < 0) return dentro[0] ? [...p] : [];
  const corte = (a: Ponto, b: Ponto): Ponto => {
    let s = 0, t = 1;
    for (let k = 0; k < 6; k++) { const m = (s + t) / 2; if (chao(a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m) > v) s = m; else t = m; }
    return [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
  };
  const sai = corte(p[(comeco + n - 1) % n], p[comeco]);
  let fim = comeco;
  while (!dentro[fim % n]) fim++;
  const entra = corte(p[fim % n], p[(fim + n - 1) % n]), M: Ponto = [(sai[0] + entra[0]) / 2, (sai[1] + entra[1]) / 2];
  let s = -0.5, t = 0.5;
  for (let k = 0; k < 6; k++) { const m = (s + t) / 2; if (chao(M[0] + dx * m, M[1] + dz * m) > v) s = m; else t = m; }
  const out: Ponto[] = [[M[0] + dx * s, M[1] + dz * s], entra];
  for (let k = fim; k < comeco + n; k++) if (dentro[k % n]) out.push(p[k % n]);
  out.push(sai);
  return out;
}

/** Os cantos de fora partidos: é a face estreita entre duas que pega a luz. */
function quinas(p: readonly Ponto[], dx: number, dz: number, h: (q: number) => number): Ponto[] {
  const n = p.length, out: Ponto[] = [];
  let mx = 0, mz = 0;
  for (const q of p) { mx += q[0] / n; mz += q[1] / n; }
  for (let k = 0; k < n; k++) {
    const a = p[(k + n - 1) % n], b = p[k], c = p[(k + 1) % n], l0 = Math.hypot(a[0] - b[0], a[1] - b[1]), l1 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const dobra = ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) / (l0 * l1), q = Math.min(0.28 * l0, 0.28 * l1, 0.07 + 0.11 * h(k));
    if (dobra < 0.5 || q < 0.04 || (b[0] - mx) * dx + (b[1] - mz) * dz < 0) { out.push(b); continue; }
    out.push([b[0] + ((a[0] - b[0]) * q) / l0, b[1] + ((a[1] - b[1]) * q) / l0], [b[0] + ((c[0] - b[0]) * q) / l1, b[1] + ((c[1] - b[1]) * q) / l1]);
  }
  return out;
}

/** O contorno sem os pontos colados um no outro. */
const limpo = (p: readonly Ponto[]): Ponto[] => p.filter((q, i) => { const o = p[(i + 1) % p.length]; return Math.hypot(q[0] - o[0], q[1] - o[1]) > 0.07; });

/** Põe a célula na malha: os andares, de baixo para cima, cada um recuado; alguns em feixes de lascas. */
function por(out: MalhaKit, c: Celula, h: (q: number) => number, x0: number, z0: number, chao: Chao, granito: boolean): void {
  const { dx, dz } = c, tx = -dz, tz = dx;
  let frente = -Infinity, esq = Infinity, dir = -Infinity;
  for (const q of c.pe) { frente = Math.max(frente, q[0] * dx + q[1] * dz); const u = q[0] * tx + q[1] * tz; esq = Math.min(esq, u); dir = Math.max(dir, u); }
  // O plano do topo da célula, para os andares de baixo terem a mesma torção, mais mansa.
  const tomDela = (granito ? 1.04 : 0.95) * (0.88 + 0.26 * h(0));
  let de = c.base, tufo = 0;
  const folhas = 1 - smoothstep(CAPIM[0], CAPIM[1], c.alto);
  for (let k = 0; k < c.andares.length; k++) {
    const ultimo = k === c.andares.length - 1, ate = c.andares[k], H = ate - de, r = (q: number): number => h(100 + 40 * k + q);
    // Até onde a frente pode recuar sem entrar no chão, na altura em que o andar começa: o primeiro ponto dela que o toca manda, e o chão nunca fura a face.
    let sobra = 0;
    const toca = (q: number): boolean => [0.2, 0.5, 0.8].some((w) => { const m = esq + (dir - esq) * w; return chao(dx * (frente - q) + tx * m, dz * (frente - q) + tz * m) > de + 0.3; });
    if (!c.escada) while (sobra < 3 && !toca(sobra + 0.1)) sobra += 0.1;
    const recuo = sobra * (RECUA[0] + (RECUA[1] - RECUA[0]) * r(0));
    const inteiro = limpo(c.escada ? (k ? acima(c.pe, chao, de - 0.04, dx, dz) : c.pe) : cortar(c.pe, dx, dz, frente - recuo));
    if (inteiro.length < 3) { de = ate; continue; }
    const largo = dir - esq, lascas = !c.escada && H > 1.3 && largo > 1.5 * LASCA && r(2) < FEIXE ? Math.min(3, Math.max(2, Math.round((largo / LASCA) * (0.6 + 0.5 * r(3))))) : 1;
    let u = esq;
    for (let l = 0; l < lascas; l++) {
      const w = l === lascas - 1 ? dir : u + (largo / lascas) * (0.75 + 0.5 * r(4 + l)), meia = l ? 0.035 : 0;
      let p: Ponto[] = lascas === 1 ? inteiro : cortar(cortar(inteiro, tx, tz, w), -tx, -tz, -u - meia);
      u = w;
      const menos = lascas > 1 ? LASCA_BAIXA * H * r(8 + l) : 0, atras = lascas > 1 ? 0.3 * r(12 + l) : 0;
      if (atras > 0) p = cortar(p, dx, dz, frente - recuo - atras);
      p = limpo(p);
      if (p.length < 3 || areaDe(p) < MENOR) continue;
      p = quinas(p, dx, dz, (q) => r(60 + 8 * l + q));
      const topo = ate - menos, alturaDele = topo - de, m = p.length;
      let mx = 0, mz = 0;
      for (const q of p) { mx += q[0] / m; mz += q[1] / m; }
      const torce = c.escada ? 0.05 : 0.5, cai = c.escada ? 0 : 0.35 * r(26) - 0.05, ta = torce * (r(16 + l) - 0.5) - cai * dx, tb = torce * (r(20 + l) - 0.5) - cai * dz;
      // Deita para a parede, e a lasca também para o lado.
      const deita = Math.min(0.55, (c.escada ? 0.04 : 0.05 + 0.08 * r(25)) * alturaDele), lado = lascas > 1 ? 0.14 * Math.min(4, alturaDele) * (r(24) - 0.5) : 0;
      const cima: [number, number, number][] = [], baixo: [number, number, number][] = [], faces: boolean[] = [], expostas: boolean[] = [];
      for (let i = 0; i < m; i++) {
        const [a, b] = p[i], o = p[(i + 1) % m], e = Math.hypot(o[0] - a, o[1] - b) || 1, frontal = ((o[1] - b) * dx - (o[0] - a) * dz) / e;
        let X = a - dx * deita + tx * lado, Z = b - dz * deita + tz * lado, y = topo + ta * (a - mx) + tb * (b - mz);
        // Nada se debruça sobre o chão em que ela anda; do lado de cima, só recorta a borda.
        for (let v = 1; v > 0.3 && encosta(chao, X, Z)[0] < ANDA; v -= 0.15) { X = mx + (a - mx) * v; Z = mz + (b - mz) * v; }
        if ((a - mx) * dx + (b - mz) * dz < 0.1 && encosta(chao, X - 0.5 * dx, Z - 0.5 * dz)[0] < ANDA) y = Math.min(y, chao(X, Z) + NA_BORDA);
        cima.push([X - x0, y, Z - z0]);
        baixo.push([a - x0, Math.min(y - 0.1, k ? de - 0.25 - LASCA_BAIXA * 2 : chao(a, b) - ENTRA), b - z0]);
        const nx = (o[1] - b) / e, nz = -(o[0] - a) / e, aVista = chao((a + o[0]) / 2 + 0.12 * nx, (b + o[1]) / 2 + 0.12 * nz) < y - 0.08;
        // A face que olha para dentro da parede, ou que o chão cobre, ninguém vê.
        expostas.push(aVista && frontal > (c.escada ? 0.25 : -0.3));
        faces.push(aVista && frontal > -0.45);
      }
      const verde = ultimo || c.escada ? c.verde : c.verde * (r(28) < 0.22 && recuo > 0.3 ? 1 : 0.1);
      porBloco(out, { topo: cima, pe: baixo, faces, expostas, tom: tomDela * (0.92 + 0.16 * r(30 + l)), verde: menos > 0.25 ? 0 : verde, chanfro: 0.05 + 0.06 * r(34), grande: true });
      // Folhagem nas juntas da parede, no canto de um andar.
      if (!c.escada && r(37 + l) < 0.3 * folhas) {
        const q = cima.reduce((a, b) => ((b[0] - a[0]) * dx + (b[2] - a[2]) * dz + 0.6 * (r(38) - 0.5) * ((b[0] - a[0]) * tx + (b[2] - a[2]) * tz) > 0 ? b : a));
        porTufo(out, q[0] - 0.12 * dx, q[1] - 0.05, q[2] - 0.12 * dz, 0.2 + 0.14 * r(39), 7, (v) => h(900 + 60 * (4 * k + l) + v), 0.3);
      }
      // Tufos na beira do degrau.
      const tufos = menos <= 0.25 && verde > 0.4 ? (c.escada ? 2 + Math.floor(2.5 * r(36)) : r(36) < 0.5 ? 1 : 0) : 0;
      for (let t = 0; t < tufos; t++, tufo++) {
        const q = cima[Math.floor(h(3 + tufo) * m)], s = 0.45 + 0.4 * h(13 + tufo), X = mx - x0 - dx * deita, Z = mz - z0 - dz * deita;
        porTufo(out, X + (q[0] - X) * s, topo + (q[1] - topo) * s, Z + (q[2] - Z) * s, 0.3 + 0.25 * h(23 + tufo), 6, (v) => h(600 + 60 * tufo + v));
      }
    }
    de = ate;
  }
}

/** Os blocos caídos: na rampa do pé, entre a parede e o chão manso, meio enterrados e baixos. */
function caidos(out: MalhaKit, x0: number, z0: number, semente: number, chao: Chao, fora: (x: number, z: number) => boolean): void {
  for (let j = Math.floor(z0 / CELULA_CAIDO); j * CELULA_CAIDO < z0 + TAMANHO_CHUNK; j++) for (let i = Math.floor(x0 / CELULA_CAIDO); i * CELULA_CAIDO < x0 + TAMANHO_CHUNK; i++) {
    const h = (q: number): number => hash2(i, j, S + 900 + q + semente);
    if (h(0) > CAIDO) continue;
    const x = (i + h(1)) * CELULA_CAIDO, z = (j + h(2)) * CELULA_CAIDO;
    if (x < x0 || x >= x0 + TAMANHO_CHUNK || z < z0 || z >= z0 + TAMANHO_CHUNK) continue;
    const [g, dx, dz] = encosta(chao, x, z);
    if (g > 2.6 || g < 0.12 || somaDaMontanha(x, z, semente) <= 0) continue;
    // Tem parede logo acima?
    let perto = 0;
    for (const d of [0.6, 1.2, 1.9]) if (encosta(chao, x - dx * d, z - dz * d)[0] > 1.5) { perto = 1 - d / 3; break; }
    if (h(3) > 1.5 * perto || fora(x, z)) continue;
    // Onde ela já não anda, podem ser grandes.
    const naRampa = [0, 1, 2, 3, 4, 5].every((k) => encosta(chao, x + 0.7 * Math.cos(k * 1.047), z + 0.7 * Math.sin(k * 1.047))[0] > ANDA) ? smoothstep(ANDA + 0.05, ANDA + 0.35, g) : 0;
    const raio = 0.18 + (0.36 + 0.35 * naRampa) * h(4) ** 2 + 0.15 * perto, n = 4 + Math.floor(2.99 * h(5)), giro = h(6) * 6.28, y = chao(x, z);
    const sobe = Math.min(CAIDO_ALTO[0] + (CAIDO_ALTO[1] - CAIDO_ALTO[0]) * naRampa, raio * (0.55 + (0.6 + 0.6 * naRampa) * h(7)));
    const ta = -0.7 * g * dx + 0.3 * (h(8) - 0.5), tb = -0.7 * g * dz + 0.3 * (h(9) - 0.5), topo: [number, number, number][] = [], pe: [number, number, number][] = [];
    for (let k = 0; k < n; k++) {
      const a = giro + ((k + 0.5 * h(10 + k)) * Math.PI * 2) / n, r = raio * (0.8 + 0.4 * h(20 + k)), c = Math.cos(a), s = Math.sin(a);
      topo.push([x + 0.8 * r * c - x0, y + sobe + (ta * c + tb * s) * r, z + 0.8 * r * s - z0]);
      pe.push([x + r * c - x0, chao(x + r * c, z + r * s) - 0.15, z + r * s - z0]);
    }
    porBloco(out, { topo, pe, faces: Array<boolean>(n).fill(true), tom: 0.9 + 0.25 * h(30), verde: 0, chanfro: 0.05, grande: false });
  }
}
