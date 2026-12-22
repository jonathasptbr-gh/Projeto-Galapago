import * as THREE from 'three';
import { cruz, ponto, sub, type V3 } from './sim/v3';

/**
 * R18e — FORMAS 3D DO ESQUILO E DO RATO (operador, 2026-12-18: "um 3d mais
 * completo como fizemos com os pássaros, sapos"). A mesma receita do pássaro
 * e do sapo (`microfauna_view.geometriaDasFormas`): a forma é desenhada na
 * malha instanciada que já existe, cada instância mostra só o desenho dela
 * (o resto colapsa num ponto no vértice) — nenhuma chamada a mais.
 *
 * Aqui ficam os blocos (corpo de anéis, tubo, perna) e os dois desenhos. A
 * animação é no vértice (`GLSL_BICHO_ANIMA`), pelo atributo `aOsso` de cada
 * vértice: (pivô x, pivô y, sinal da perna, peso da cauda).
 * - **Pernas**: giram no eixo z em volta do quadril/ombro pela `passada`
 *   (rad) × o sinal; o sinal alterna em diagonal (frente-esq. com trás-dir.),
 *   então as quatro patas se alternam na subida e na corrida.
 * - **Cauda**: gira em volta da base (no y, de lado, e no z, para cima), mais
 *   na ponta (o peso vai de 0 na base a 1 na ponta): balança e acompanha.
 *
 * Unidades da malha: +x é o focinho, y para cima, os pés em y = 0.
 */

/** Os tons de cada face (`aTom`): o dorso (a cor da instância), o ventre claro, o escuro (olho, nariz, unha) e o claro da pele (orelha, pata, cauda do rato). */
export const TOM_BICHO = { dorso: 0, ventre: 1, escuro: 4, pele: 2 } as const;

/** A malha em construção (não indexada): posição, parte, tom e osso. */
export interface MalhaBicho {
  pos: number[];
  parte: number[];
  tom: number[];
  osso: number[];
  /** R34: a outra posição do vértice (a cauda do esquilo esticada na corrida); no resto, a mesma. */
  estica: number[];
}

export function novaMalhaBicho(): MalhaBicho {
  return { pos: [], parte: [], tom: [], osso: [], estica: [] };
}

const SEM_OSSO: readonly [number, number, number, number] = [0, 0, 0, 0];

/** O triângulo `a, b, c` já está voltado para fora de `centro`? */
export function viradoParaFora(a: V3, b: V3, c: V3, centro: V3): boolean {
  const g: V3 = [(a[0] + b[0] + c[0]) / 3 - centro[0], (a[1] + b[1] + c[1]) / 3 - centro[1], (a[2] + b[2] + c[2]) / 3 - centro[2]];
  return ponto(cruz(sub(b, a), sub(c, a)), g) >= 0;
}

/** Um triângulo voltado para fora de `centro`, todo do mesmo osso. */
export function triBicho(m: MalhaBicho, a: V3, b: V3, c: V3, centro: V3, parte: number, tom: number, osso: readonly number[] = SEM_OSSO): void {
  triOsso(m, [a, b, c], [osso, osso, osso], centro, parte, tom);
}

/** As 20 faces do icosaedro de raio 1: o corpo mínimo do bicho miúdo. */
export function facesDoIcosaedro(): [V3, V3, V3][] {
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const p = ico.getAttribute('position');
  const v = (i: number): V3 => [p.getX(i), p.getY(i), p.getZ(i)];
  const faces: [V3, V3, V3][] = [];
  for (let i = 0; i < p.count; i += 3) faces.push([v(i), v(i + 1), v(i + 2)]);
  ico.dispose();
  return faces;
}

/** Estação de um corpo de anéis: (x, topo, ventre, meia-largura). */
export type Estacao = readonly [number, number, number, number];

/** Anel de 6 pontos de uma estação: topo, cima-esq., baixo-esq., ventre, baixo-dir., cima-dir. */
export function anel([x, t, b, w]: Estacao): V3[] {
  return [[x, t, 0], [x, b + 0.72 * (t - b), 0.86 * w], [x, b + 0.22 * (t - b), w], [x, b, 0], [x, b + 0.22 * (t - b), -w], [x, b + 0.72 * (t - b), -0.86 * w]];
}

/** O tom de cada lado do anel: dorso no alto e nos flancos, ventre embaixo. */
const tomDoAnel = (i: number): number => (i === 2 || i === 3 ? TOM_BICHO.ventre : TOM_BICHO.dorso);

/** Corpo de anéis (6 lados) da frente (`estacoes[0]`) para trás, fechado nas pontas `frente` e `tras`. 6 × (2 × estações) triângulos. */
export function corpoDeAneis(m: MalhaBicho, estacoes: readonly Estacao[], frente: V3, tras: V3, parte: number, tomFrente?: number): void {
  const aneis = estacoes.map(anel);
  for (let i = 0; i < 6; i++) {
    const i2 = (i + 1) % 6;
    const e0 = estacoes[0];
    triBicho(m, frente, aneis[0][i], aneis[0][i2], [e0[0] - 0.03, (e0[1] + e0[2]) / 2, 0], parte, tomFrente ?? tomDoAnel(i));
    for (let s = 0; s + 1 < aneis.length; s++) {
      const A = aneis[s], B = aneis[s + 1];
      const c: V3 = [(estacoes[s][0] + estacoes[s + 1][0]) / 2, (estacoes[s][1] + estacoes[s][2]) / 2, 0];
      triBicho(m, A[i], B[i], B[i2], c, parte, tomDoAnel(i));
      triBicho(m, A[i], B[i2], A[i2], c, parte, tomDoAnel(i));
    }
    const ult = aneis[aneis.length - 1], eu = estacoes[estacoes.length - 1];
    triBicho(m, tras, ult[i2], ult[i], [eu[0] + 0.03, (eu[1] + eu[2]) / 2, 0], parte, tomDoAnel(i));
  }
}

/**
 * Um tubo (`lados` lados) ao longo de `pontos` (no plano xy, z = 0), com o
 * raio de cada ponto, fechado nas pontas: a cauda. O peso da cauda vai de 0
 * na base a 1 na ponta, em volta do pivô `base`. `achata` (≤ 1) achata o
 * tubo de lado (a cauda do esquilo é mais larga que funda). R34: `esticado`
 * é o mesmo tubo noutra pose (pontos e raios), para o vértice passar de uma à
 * outra; o osso guarda quanto (rad) cada anel gira entre as duas.
 */
export function tubo(
  m: MalhaBicho, pontos: readonly V3[], raios: readonly number[], lados: number, parte: number, tom: number, base: readonly [number, number], achata = 1,
  esticado?: { pontos: readonly V3[]; raios: readonly number[] },
): void {
  const n = pontos.length;
  const A = aneisDoTubo(pontos, raios, lados, achata);
  const E = esticado ? aneisDoTubo(esticado.pontos, esticado.raios, lados, achata) : A;
  const aneis = A.aneis;
  const peso = (k: number): number => k / (n - 1);
  const giro = (k: number): number => Math.atan2(Math.sin(E.angulos[k] - A.angulos[k]), Math.cos(E.angulos[k] - A.angulos[k]));
  const osso = (k: number): number[] => [base[0], base[1], esticado ? giro(k) : 0, Math.max(1e-3, peso(k))];
  /** O triângulo dos pontos `i` dos anéis `k`, voltado para fora de `centro`. */
  const tri = (ks: [number, number, number], is: [number, number, number], centro: V3): void => triOsso(
    m, [aneis[ks[0]][is[0]], aneis[ks[1]][is[1]], aneis[ks[2]][is[2]]], [osso(ks[0]), osso(ks[1]), osso(ks[2])], centro, parte, tom,
    [E.aneis[ks[0]][is[0]], E.aneis[ks[1]][is[1]], E.aneis[ks[2]][is[2]]],
  );
  for (let k = 0; k + 1 < n; k++) {
    const c: V3 = [(pontos[k][0] + pontos[k + 1][0]) / 2, (pontos[k][1] + pontos[k + 1][1]) / 2, (pontos[k][2] + pontos[k + 1][2]) / 2];
    for (let i = 0; i < lados; i++) {
      const i2 = (i + 1) % lados;
      // O osso é o do ponto de cada vértice (a ponta gira mais que a base).
      tri([k, k + 1, k + 1], [i, i, i2], c);
      tri([k, k + 1, k], [i, i2, i2], c);
    }
  }
  // As tampas (a da base fica dentro do corpo; a da ponta fecha a cauda).
  for (const k of [0, n - 1]) {
    const dentro: V3 = k === 0 ? pontos[1] : pontos[n - 2];
    for (let i = 1; i + 1 < lados; i++) tri([k, k, k], [0, i, i + 1], dentro);
  }
}

/** Os anéis do tubo e o ângulo (rad, no plano xy) dele em cada ponto. */
function aneisDoTubo(pontos: readonly V3[], raios: readonly number[], lados: number, achata: number): { aneis: V3[][]; angulos: number[] } {
  const n = pontos.length;
  const aneis: V3[][] = [], angulos: number[] = [];
  for (let k = 0; k < n; k++) {
    const a = pontos[Math.max(0, k - 1)], b = pontos[Math.min(n - 1, k + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    // Base do anel: a normal no plano xy e o eixo z.
    const nx = -ty, ny = tx;
    const r = raios[k];
    const anelK: V3[] = [];
    for (let i = 0; i < lados; i++) {
      const ang = (i / lados) * Math.PI * 2;
      const c = Math.cos(ang) * r, s = Math.sin(ang) * r * achata;
      anelK.push([pontos[k][0] + nx * c, pontos[k][1] + ny * c, pontos[k][2] + s]);
    }
    aneis.push(anelK);
    angulos.push(Math.atan2(ty, tx));
  }
  return { aneis, angulos };
}

/** Um triângulo voltado para fora de `centro`, com o osso e a outra posição de cada vértice. */
function triOsso(
  m: MalhaBicho, v: [V3, V3, V3], ossos: [readonly number[], readonly number[], readonly number[]], centro: V3, parte: number, tom: number, estica = v,
): void {
  const ordem = viradoParaFora(v[0], v[1], v[2], centro) ? [0, 1, 2] : [0, 2, 1];
  for (const i of ordem) {
    m.pos.push(v[i][0], v[i][1], v[i][2]);
    m.parte.push(parte);
    m.tom.push(tom);
    m.osso.push(...ossos[i]);
    m.estica.push(...estica[i]);
  }
}

/**
 * Uma perna: um prisma de 4 lados do quadril (`de`, largura `w0`) ao pé
 * (`ate`, largura `w1`) e a pata espalmada no chão. Gira no quadril pela
 * passada × `sinal` (±1). 10 triângulos.
 */
export function perna(m: MalhaBicho, de: V3, ate: V3, w0: number, w1: number, sinal: number, parte: number, tomPata: number = TOM_BICHO.pele): void {
  const osso = [de[0], de[1], sinal, 0];
  const quad = (p: V3, w: number): V3[] => [[p[0] + w, p[1], p[2]], [p[0], p[1], p[2] + w], [p[0] - w, p[1], p[2]], [p[0], p[1], p[2] - w]];
  const A = quad(de, w0), B = quad(ate, w1);
  const c: V3 = [(de[0] + ate[0]) / 2, (de[1] + ate[1]) / 2, (de[2] + ate[2]) / 2];
  for (let i = 0; i < 4; i++) {
    const i2 = (i + 1) % 4;
    triBicho(m, A[i], B[i], B[i2], c, parte, TOM_BICHO.dorso, osso);
    triBicho(m, A[i], B[i2], A[i2], c, parte, TOM_BICHO.dorso, osso);
  }
  // A pata: um losango deitado à frente do pé.
  const f = w1 * 2.6;
  const p0: V3 = [ate[0] - w1, ate[1], ate[2]], p1: V3 = [ate[0] + f, ate[1], ate[2] + w1 * 1.2], p2: V3 = [ate[0] + f, ate[1], ate[2] - w1 * 1.2];
  const cima: V3 = [ate[0], ate[1] + 1, ate[2]];
  triBicho(m, p0, p1, p2, [ate[0], ate[1] - 1, ate[2]], parte, tomPata, osso);
  triBicho(m, p0, p2, p1, cima, parte, tomPata, osso);
}

/** Uma pirâmide de base triangular (orelha pontuda, nariz): 3 triângulos. */
export function piramide(m: MalhaBicho, base: [V3, V3, V3], topo: V3, parte: number, tom: number): void {
  const c: V3 = [(base[0][0] + base[1][0] + base[2][0]) / 3, (base[0][1] + base[1][1] + base[2][1]) / 3, (base[0][2] + base[1][2] + base[2][2]) / 3];
  for (let i = 0; i < 3; i++) triBicho(m, base[i], base[(i + 1) % 3], topo, c, parte, tom);
}

/** Um disco (leque de `lados` triângulos) no plano dado pelos eixos `u` e `v`, em volta de `centro`. */
export function disco(m: MalhaBicho, centro: V3, u: V3, v: V3, raio: number, lados: number, parte: number, tom: number, fundo = 0): void {
  // `fundo`: o miolo afunda na direção da normal (u × v), para o disco abraçar uma superfície curva.
  const n = cruz(u, v);
  const meio: V3 = [centro[0] - n[0] * fundo, centro[1] - n[1] * fundo, centro[2] - n[2] * fundo];
  const fora: V3 = [meio[0] - n[0], meio[1] - n[1], meio[2] - n[2]];
  for (let i = 0; i < lados; i++) {
    const a0 = (i / lados) * Math.PI * 2, a1 = ((i + 1) / lados) * Math.PI * 2;
    const p = (a: number): V3 => [
      centro[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * raio,
      centro[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * raio,
      centro[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * raio,
    ];
    // Virado para +n (o centro de referência fica atrás, em −n).
    triBicho(m, meio, p(a0), p(a1), fora, parte, tom);
  }
}

// ---------------------------------------------------------------------------
// Os desenhos.

/** Comprimento da malha (focinho à ponta da cauda), para o tamanho real. */
export const COMPRIMENTO_BICHO = { esquilo: 0.99, rato: 1.22 } as const;

/** R34: o sinal da perna do esquilo no osso: o par da frente e o de trás. */
export const PATA = { frente: 1, tras: -1 } as const;
/** R34: a cauda do esquilo esticada na corrida: o mesmo comprimento, quase reta atrás do corpo e um pouco mais fina. */
const CAUDA_ESTICADA = {
  pontos: [[-0.21, 0.15, 0], [-0.36, 0.19, 0], [-0.53, 0.22, 0], [-0.7, 0.225, 0], [-0.86, 0.205, 0], [-0.98, 0.17, 0]] as V3[],
  raios: [0.05, 0.095, 0.115, 0.11, 0.09, 0.035],
};

/**
 * O ESQUILO (operador: "completo"): corpo, cabeça com orelhas pontudas e
 * focinho, olhos e nariz escuros, a cauda grande e peluda em S (larga, mais
 * achatada de lado) e as quatro patas (as de trás mais fortes). `parte`: o
 * corpo e a cabeça; `parteMove`: pernas e cauda (o vértice as anima).
 */
export function desenharEsquilo(m: MalhaBicho, parte: number, parteMove: number): void {
  // Corpo baixo e roliço (a garupa mais larga), rente ao chão.
  corpoDeAneis(m, [[0.2, 0.2, 0.06, 0.08], [0.07, 0.235, 0.05, 0.105], [-0.08, 0.245, 0.05, 0.12], [-0.19, 0.2, 0.06, 0.095]], [0.25, 0.17, 0], [-0.25, 0.13, 0], parte);
  // Cabeça redonda e focinho curto.
  corpoDeAneis(m, [[0.24, 0.3, 0.13, 0.082], [0.33, 0.28, 0.15, 0.07]], [0.42, 0.2, 0], [0.18, 0.24, 0], parte);
  for (const l of [1, -1]) {
    // Orelha curta e pontuda (o tufo), um pouco para trás e para fora.
    piramide(m, [[0.24, 0.29, 0.035 * l], [0.29, 0.285, 0.05 * l], [0.25, 0.275, 0.072 * l]], [0.245, 0.36, 0.062 * l], parte, TOM_BICHO.dorso);
    // Olho grande e escuro no lado da cabeça.
    triBicho(m, [0.315, 0.268, 0.071 * l], [0.355, 0.245, 0.064 * l], [0.315, 0.222, 0.073 * l], [0.29, 0.24, 0], parte, TOM_BICHO.escuro);
  }
  // Nariz.
  piramide(m, [[0.405, 0.215, 0], [0.405, 0.19, 0.016], [0.405, 0.19, -0.016]], [0.43, 0.2, 0], parte, TOM_BICHO.escuro);
  // Cauda em S, grande e peluda (mais larga que o corpo): sobe da garupa, curva para trás e volta na ponta.
  tubo(
    m,
    [[-0.21, 0.15, 0], [-0.34, 0.22, 0], [-0.42, 0.38, 0], [-0.38, 0.56, 0], [-0.44, 0.7, 0], [-0.56, 0.74, 0]],
    [0.05, 0.12, 0.145, 0.14, 0.115, 0.05], 6, parteMove, TOM_BICHO.dorso, [-0.21, 0.15], 0.75, CAUDA_ESTICADA,
  );
  // Patas curtas: as da frente finas, as de trás fortes (a coxa larga, dobrada). R34: os pares vão juntos, aos saltos.
  for (const l of [1, -1]) {
    perna(m, [0.15, 0.1, 0.055 * l], [0.19, 0, 0.06 * l], 0.022, 0.013, PATA.frente, parteMove);
    perna(m, [-0.11, 0.12, 0.09 * l], [-0.03, 0, 0.095 * l], 0.05, 0.02, PATA.tras, parteMove);
  }
}

/**
 * O RATO: corpo comprido, focinho fino, orelhas redondas (discos), olhos
 * escuros, a cauda fina e comprida rente ao chão e as quatro patas curtas.
 */
export function desenharRato(m: MalhaBicho, parte: number, parteMove: number): void {
  corpoDeAneis(m, [[0.2, 0.15, 0.05, 0.08], [0.04, 0.185, 0.04, 0.1], [-0.14, 0.18, 0.04, 0.1], [-0.24, 0.125, 0.05, 0.07]], [0.25, 0.12, 0], [-0.29, 0.09, 0], parte);
  corpoDeAneis(m, [[0.24, 0.17, 0.06, 0.062], [0.36, 0.125, 0.06, 0.04]], [0.47, 0.085, 0], [0.19, 0.12, 0], parte);
  for (const l of [1, -1]) {
    // Orelha redonda: um disco em pé, virado para a frente e para fora.
    disco(m, [0.255, 0.21, 0.06 * l], [0, 1, 0], [0.35, 0, 0.94 * l], 0.045, 6, parte, TOM_BICHO.pele);
    triBicho(m, [0.33, 0.15, 0.052 * l], [0.36, 0.135, 0.045 * l], [0.33, 0.12, 0.053 * l], [0.3, 0.12, 0], parte, TOM_BICHO.escuro);
  }
  piramide(m, [[0.465, 0.1, 0], [0.465, 0.075, 0.013], [0.465, 0.075, -0.013]], [0.49, 0.085, 0], parte, TOM_BICHO.escuro);
  // Cauda fina e comprida, quase no chão (quatro lados).
  tubo(m, [[-0.27, 0.08, 0], [-0.42, 0.04, 0.02], [-0.58, 0.025, 0.06], [-0.75, 0.025, 0.04]], [0.022, 0.016, 0.011, 0.005], 4, parteMove, TOM_BICHO.pele, [-0.27, 0.08]);
  for (const l of [1, -1]) {
    perna(m, [0.15, 0.08, 0.055 * l], [0.19, 0, 0.065 * l], 0.022, 0.013, l, parteMove);
    perna(m, [-0.15, 0.09, 0.07 * l], [-0.1, 0, 0.075 * l], 0.03, 0.015, -l, parteMove);
  }
}

/**
 * GLSL: a pose do vértice do bicho — `passada` (rad) gira as pernas no
 * quadril (× o sinal), `cauda` (rad) balança a cauda de lado e `curva` (rad)
 * a ergue, as duas mais na ponta. Define `bichoAnima` e `bichoAnimaNormal`.
 */
export const GLSL_BICHO_ANIMA = `
vec3 bichoGiraY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); }
vec3 bichoGiraZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }
vec3 bichoAnima(vec3 p, vec4 osso, float passada, float cauda, float curva) {
  if (osso.w > 0.0) {
    vec3 piv = vec3(osso.x, osso.y, 0.0);
    return piv + bichoGiraY(bichoGiraZ(p - piv, curva * osso.w), cauda * osso.w);
  }
  if (abs(osso.z) > 0.5) {
    vec3 piv = vec3(osso.x, osso.y, p.z);
    return piv + bichoGiraZ(p - piv, passada * osso.z);
  }
  return p;
}
vec3 bichoAnimaNormal(vec3 n, vec4 osso, float passada, float cauda, float curva) {
  if (osso.w > 0.0) return bichoGiraY(bichoGiraZ(n, curva * osso.w), cauda * osso.w);
  if (abs(osso.z) > 0.5) return bichoGiraZ(n, passada * osso.z);
  return n;
}`;

/**
 * R34/R25: a forma do buraco do esquilo no vértice (unidades da malha): o raio
 * da dobra na boca, até onde (m da malha) o corpo entra na madeira antes de
 * se achatar, quanto ele se espreme ao passar e a altura do que passa.
 */
const TOCA_ESQUILO = { dobra: 0.06, fundo: 0.14, espreme: 0.8, baixa: 0.14 } as const;
/** R25: somado (a cabeça entra) ou tirado (a cabeça sai) da boca em `aCorpo.w`, para o vértice saber de que lado está o buraco. */
export const BOCA_LADO = 10;

/**
 * GLSL: o ESQUILO (R34) — `pose` = (o desenho, par da frente rad, par de trás
 * rad, cauda de lado rad) e `corpo` = (arqueia, estica, curva, boca):
 * - **arqueia** (−1 a 1): a espinha. Negativo, o corpo se alonga e as costas
 *   baixam (o salto esticado); positivo, encurta e arqueia (as patas juntas).
 * - **estica** (0–1): a cauda, do S em pé à reta atrás do corpo; **curva** (rad)
 *   a ondula na vertical, mais na ponta.
 * - **boca** (R25): onde (x da malha) está a beira do buraco, ± `BOCA_LADO`. O
 *   que passou dela dobra para dentro da madeira; 0 = sem buraco.
 */
export const GLSL_ESQUILO = `
vec2 esquiloEspinha(vec2 p, float a) {
  float x = clamp(p.x, -0.32, 0.42);
  return vec2(p.x * (1.0 - 0.13 * a), p.y + a * 0.055 * (1.0 - (x * x) / 0.0576));
}
vec3 esquiloPonto(vec3 p, vec3 esticada, vec4 osso, vec4 pose, vec4 corpo) {
  vec3 q;
  if (osso.w > 0.0) {
    vec3 piv = vec3(osso.x, osso.y, 0.0);
    q = mix(p, esticada, corpo.y) - piv;
    q = piv + bichoGiraY(bichoGiraZ(q, corpo.z * osso.w), pose.w * osso.w);
    q.xy += esquiloEspinha(piv.xy, corpo.x) - piv.xy;
  } else if (abs(osso.z) > 0.5) {
    vec3 piv = vec3(osso.x, osso.y, p.z);
    q = piv + bichoGiraZ(p - piv, osso.z > 0.0 ? pose.y : pose.z);
    q.xy += esquiloEspinha(piv.xy, corpo.x) - piv.xy;
  } else q = vec3(esquiloEspinha(p.xy, corpo.x), p.z);
  return q;
}
// Quanto o vértice passou da beira do buraco (negativo: falta).
float esquiloAlemDaBoca(vec3 q, float boca) {
  if (abs(boca) < 1.0) return -9.0;
  float lado = sign(boca);
  return lado * q.x - (lado * boca - ${BOCA_LADO.toFixed(1)});
}
float esquiloNaToca(vec3 q, float boca) { return max(0.0, esquiloAlemDaBoca(q, boca)); }
vec3 esquiloEntra(vec3 q, float boca) {
  // Chegando à boca ele se abaixa (as orelhas e a cauda também): o que passa cabe no buraco.
  float s = esquiloAlemDaBoca(q, boca);
  q.y = mix(q.y, min(q.y, ${TOCA_ESQUILO.baixa.toFixed(3)}), smoothstep(-0.16, 0.0, s));
  if (s <= 0.0) return q;
  float lado = sign(boca), r = ${TOCA_ESQUILO.dobra.toFixed(3)}, a = min(s / r, 1.5708), alem = max(0.0, s - r * 1.5708);
  float aperta = mix(1.0, ${TOCA_ESQUILO.espreme.toFixed(3)}, min(1.0, s / 0.12));
  float y = max(0.0, q.y) * aperta;
  return vec3(q.x - lado * s + lado * (r + y) * sin(a), max(-${TOCA_ESQUILO.fundo.toFixed(3)}, -r + (r + y) * cos(a) - alem), q.z * aperta);
}
vec3 esquiloNormal(vec3 n, vec4 osso, vec4 pose, vec4 corpo, float s) {
  if (osso.w > 0.0) n = bichoGiraY(bichoGiraZ(n, corpo.z * osso.w + corpo.y * osso.z), pose.w * osso.w);
  else if (abs(osso.z) > 0.5) n = bichoGiraZ(n, osso.z > 0.0 ? pose.y : pose.z);
  return s > 0.0 ? bichoGiraZ(n, -sign(corpo.w) * min(s / ${TOCA_ESQUILO.dobra.toFixed(3)}, 1.5708)) : n;
}`;

/** A malha pronta (posição, parte, tom e osso), com as normais chapadas. */
export function geometriaDaMalha(m: MalhaBicho): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3));
  g.setAttribute('aParte', new THREE.Float32BufferAttribute(m.parte, 1));
  g.setAttribute('aTom', new THREE.Float32BufferAttribute(m.tom, 1));
  g.setAttribute('aOsso', new THREE.Float32BufferAttribute(m.osso, 4));
  g.setAttribute('aEstica', new THREE.Float32BufferAttribute(m.estica, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** R34: o corpo do esquilo desenhado, alisado de um quadro para o outro. */
export interface CorpoEsquilo {
  /** A fase do salto (rad; soma, nunca pula) e quanto dele há (0 parado, 1 correndo). */
  fase: number;
  corre: number;
  /** A cauda esticada (0–1), sentado olhando (0–1), o rumo e a inclinação (rad). */
  estica: number;
  senta: number;
  rumo: number;
  incl: number;
}
/** R34: o que o vértice recebe e quanto o corpo sobe (unidades da malha) e inclina (rad). */
export interface PoseEsquilo { frente: number; tras: number; cauda: number; arqueia: number; estica: number; curva: number; pula: number; incl: number }

/** R34: o salto do esquilo — o comprimento (m) devagar e correndo, e a velocidade (m/s) da corrida cheia. */
const SALTO_ESQUILO = { curto: 0.3, longo: 0.8, corrida: 3.2 } as const;

/**
 * R34: um quadro do esquilo que anda a `v` m/s. Ele corre aos SALTOS: os dois
 * pés de trás empurram juntos, o corpo se estica no ar com as patas da frente
 * adiante, elas tocam, e o corpo se arqueia com as de trás passando à frente.
 * Quanto mais rápido, mais longo o salto e mais esticada a cauda, que ondula
 * atrasada do corpo; parado, ela volta ao S, com um tremor de vez em quando.
 */
export function moverEsquilo(e: CorpoEsquilo, dt: number, t: number, sorte: number, v: number, sentado: boolean): PoseEsquilo {
  const S = SALTO_ESQUILO;
  const u = Math.min(1, v / S.corrida), perto = (tau: number): number => 1 - Math.exp(-dt / tau);
  e.fase = (e.fase + (dt * v * Math.PI * 2) / (S.curto + (S.longo - S.curto) * u)) % (Math.PI * 2);
  e.corre += ((v > 0.05 ? 0.45 + 0.55 * u : 0) - e.corre) * perto(0.07);
  e.estica += (Math.min(1, u * 1.35) - e.estica) * perto(u > e.estica ? 0.12 : 0.35);
  e.senta += ((sentado ? 1 : 0) - e.senta) * perto(0.18);
  const c = Math.cos(e.fase), s = Math.sin(e.fase), k = e.corre;
  // Parado: a cauda balança devagar e, de vez em quando, treme depressa.
  const ciclo = (t * 0.23 + sorte * 3) % 1, tremor = ciclo < 0.16 ? Math.sin((ciclo / 0.16) * Math.PI) * Math.sin(t * 34) : 0;
  const parado = (1 - k) * (1 - e.estica);
  return {
    frente: k * (0.15 + 0.95 * c) + 0.9 * e.senta * (1 - k),
    // (sentado, o pé de trás desfaz o giro do corpo e fica chato no chão)
    tras: k * (0.1 - 0.95 * Math.cos(e.fase - 0.35)) - SENTADO * e.senta * (1 - k),
    cauda: parado * (0.2 * Math.sin(t * 1.3 + sorte * 9) + 0.3 * tremor) + 0.07 * k * Math.sin(e.fase * 0.5),
    arqueia: -k * c + 0.3 * parado,
    estica: e.estica,
    curva: 0.3 * k * e.estica * Math.sin(e.fase - 1.3) + parado * (0.07 * Math.sin(t * 0.9 + sorte * 5) + 0.12 * tremor) - 0.35 * e.senta * (1 - k),
    pula: k * k * 0.13 * Math.max(0, 0.35 + 0.65 * c),
    incl: -0.24 * k * s + SENTADO * e.senta * (1 - k),
  };
}
/** R34: quanto (rad) o esquilo se ergue sentado, olhando. */
const SENTADO = 0.75;

/**
 * A pose das pernas e da cauda no instante `t` (s): `passada` (rad) das
 * patas pela velocidade (parado, quase nada), `cauda` (rad) o balanço de lado
 * e `curva` (rad) a cauda erguendo e baixando — mais rápidas correndo.
 */
export function poseDoBicho(t: number, fase: number, andando: boolean, ritmo: number): { passada: number; cauda: number; curva: number } {
  const ph = t * ritmo * Math.PI * 2 + fase * 6.28;
  const passada = andando ? 0.55 * Math.sin(ph) : 0;
  const cauda = (andando ? 0.18 : 0.28) * Math.sin(t * (andando ? ritmo * 3.1 : 1.3) + fase * 9) + (andando ? 0 : 0.12 * Math.sin(t * 0.37 + fase * 4));
  const curva = andando ? 0.1 * Math.sin(ph + 1.2) : 0.06 * Math.sin(t * 0.9 + fase * 5);
  return { passada, cauda, curva };
}
