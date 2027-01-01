import * as THREE from 'three';
import type { Fogo } from './sim/fogo';
import { ruidoValor } from './sim/mapa/ruido';
import { clamp01, smoothstep } from './sim/rng';

/**
 * A grama lê a queima (`sim/fogo`): uma textura de um texel por célula que diz
 * quanto do capim o fogo levou. Sem fogo na janela, o vértice não a lê. A
 * densidade da grama não muda.
 *
 * - **Natural:** a lâmina e o cartão somem e voltam por sorteio, cada um no seu
 *   ponto da queima; o que fica na beira está tostado, e o que volta é broto.
 * - **Artístico:** encurtam todos juntos e afundam.
 *
 * O capim cortado (`sistemas/corte`) vai na mesma textura: nos dois modos a
 * lâmina fica rente, verde, e a flor some.
 */

/** O que sobra de altura no capim queimado. */
const TOCO = 0.06;
/** Quanto a raiz do capim todo queimado desce (altura local), no Artístico: o toco some no chão, e o carpete não pinta de verde a mancha (`queima_chao`). */
const AFUNDA = 0.08;
/** O que sobra de altura no capim cortado. */
const RENTE = 0.22;
/** A que distância (m) da raiz a lâmina lê a marca: a beira da queimada não tem a forma da célula. */
const ESPALHA = 0.75;
/** A rebrota não anda por igual: manchas largas (por metro) vêm antes, até este tanto. */
const MANCHA = 0.42, ADIANTA = 0.4, SAL_REBROTA = 0x3b17;
/** De que ponto a que ponto da rebrota os brotos aparecem: no começo o chão ainda é carvão. */
const BROTA = [0.22, 1] as const;
/** Até que ponto da rebrota a beira segue tostada. */
const TOSTA = 0.35;
/** Em quanto tempo (s) a célula que a água ou a neve apagou no meio passa de queimada ao que de fato sobrou nela; com o tempo correndo, no que o capim leva para voltar esta fração. */
export const VIRADA_S = 60, VIRADA_DO_CAPIM = 0.25;
/** Até quantas células da marca a lâmina pode ler queima: `ESPALHA` mais o filtro da textura. */
const ALCANCE = 2;
/** O canal A do texel: a queima ou o corte perto, e o próprio capim cortado. */
const PERTO = 128, CORTADO = 255;

/** Do fogo que acaba de passar (0) ao que a célula tem de fato (1), sempre antes de o capim dela se fechar. Sem hora de apagar, a queima não é de agora: 1. */
export function viradaDaQueima(fogo: Fogo, i: number): number {
  if (fogo.calor[i] > 0) return 0;
  if (fogo.apagouEm[i] <= 0) return 1;
  const faz = fogo.relogio - fogo.apagouEm[i], voltou = fogo.rebrotou[i];
  return clamp01(Math.max(faz / VIRADA_S, voltou / VIRADA_DO_CAPIM, voltou > 0 ? voltou / (voltou + fogo.capimQueimado(i)) : 0));
}

/** Quanto a célula apagada já voltou ao verde no desenho (0 queimada, 1 inteira): o capim dela, com as manchas que vêm antes. */
export function rebrotaVista(fogo: Fogo, i: number): number {
  const c = 1 - fogo.capimQueimado(i);
  if (c <= 0 || c >= 1) return c;
  const x = fogo.origem[0] + (i % fogo.largura), z = fogo.origem[1] + Math.floor(i / fogo.largura);
  // O peso zera nas pontas, e a soma nunca anda para trás.
  return c + (ruidoValor(x * MANCHA, z * MANCHA, SAL_REBROTA) - 0.5) * ADIANTA * 4 * c * (1 - c);
}

/** `para` recebe `cheio` até `raio` células de onde o canal `de` tem algo, e 0 no resto. `linhas`: um byte por célula, de rascunho. */
export function alargarMarca(b: Uint8Array, linhas: Uint8Array, L: number, A: number, de: number, para: number, raio: number, cheio = 255): void {
  linhas.fill(0);
  for (let z = 0; z < A; z++) for (let x = 0; x < L; x++) {
    if (b[(z * L + x) * 4 + de]) linhas.fill(1, z * L + Math.max(0, x - raio), z * L + Math.min(L, x + raio + 1));
  }
  for (let z = 0; z < A; z++) for (let x = 0; x < L; x++) {
    let tem = 0;
    for (let k = Math.max(0, z - raio); k <= Math.min(A - 1, z + raio); k++) tem |= linhas[k * L + x];
    b[(z * L + x) * 4 + para] = tem * cheio;
  }
}

const vazia = (): THREE.DataTexture => {
  const t = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.needsUpdate = true;
  return t;
};

/**
 * Os uniformes de `GLSL_QUEIMA`; em `uQueimaCaixa`, a origem (xz) e 1/tamanho
 * da janela (0: sem fogo). O texel: R, quanto do capim o fogo levou
 * (`Fogo.capimQueimado`); G, quanto falta às lâminas do Natural; B, o tostado;
 * A, se há queima ou corte ao alcance da lâmina (longe deles, uma leitura
 * basta) e, acima de `PERTO`, se ela foi cortada.
 */
export const UNIFORMES_QUEIMA = {
  tQueima: { value: vazia() },
  uQueimaCaixa: { value: new THREE.Vector4() },
  /** 1: o capim some por sorteio (Natural); 0: encurta e afunda (Artístico). */
  uQueimaSorteia: { value: 0 },
};

/**
 * `sobraDaQueima(p)`: a fração da altura que a planta de base `p` (xz de mundo)
 * tem; `afundaNaQueima(sobra)`: quanto a lâmina e o cartão descem com ela.
 * `laminaNaQueima(p, tom)`: o que a queima faz da lâmina de base `p` — largura,
 * altura, quanto desce e quanto ainda balança — e, em `tom`, quanto dela é
 * marca (x) e desta quanto é tostado, e não broto (y).
 */
export const GLSL_QUEIMA = `uniform sampler2D tQueima;
uniform vec4 uQueimaCaixa;
uniform float uQueimaSorteia;
vec4 queimaEm(vec2 p) {
  if (uQueimaCaixa.z <= 0.0) return vec4(0.0);
  vec2 q = (p - uQueimaCaixa.xy) * uQueimaCaixa.zw;
  if (min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0) return vec4(0.0);
  return texture2D(tQueima, q);
}
float cortado(vec4 q) { return smoothstep(${(PERTO / 255 + 0.1).toFixed(2)}, 0.9, q.a); }
float renteNoCorte(vec4 q) { return 1.0 - ${(1 - RENTE).toFixed(3)} * cortado(q); }
float sobraDaQueima(vec2 p) {
  vec4 q = queimaEm(p);
  return (1.0 - ${(1 - TOCO).toFixed(3)} * q.r) * renteNoCorte(q);
}
float afundaNaQueima(float sobra) { return ${(AFUNDA / (1 - TOCO)).toFixed(4)} * (1.0 - sobra); }
float queimaSorte(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float florNaQueima(vec2 p) {
  vec4 t = queimaEm(p);
  float q = max(t.r, cortado(t)), sorte = 0.6 * queimaSorte(p);
  return q <= 0.0 ? 1.0 : smoothstep(sorte + 0.1, sorte + 0.4, 1.0 - q);
}
vec4 laminaNaQueima(vec2 p, out vec2 tom) {
  tom = vec2(0.0);
  if (uQueimaCaixa.z <= 0.0) return vec4(1.0, 1.0, 0.0, 1.0);
  if (uQueimaSorteia < 0.5) {
    float sobra = sobraDaQueima(p);
    return vec4(1.0, sobra, afundaNaQueima(sobra), 1.0);
  }
  if (queimaEm(p).a <= 0.0) return vec4(1.0, 1.0, 0.0, 1.0);
  float a = 6.2832 * queimaSorte(p + 3.7), sorte = queimaSorte(p);
  vec4 q = queimaEm(p + vec2(cos(a), sin(a)) * ${ESPALHA.toFixed(2)} * queimaSorte(p.yx));
  float rente = renteNoCorte(q);
  if (q.g <= 0.0) return vec4(1.0, rente, 0.0, rente);
  float viva = 1.0 - q.g;
  tom = vec2(q.g, min(1.0, q.b / q.g));
  if (sorte >= viva * 1.04 - 0.02) return vec4(0.0);
  // A que acaba de brotar é miúda, e a de beira tostada, mais baixa.
  float porte = mix(0.2, 1.0, smoothstep(sorte, sorte + 0.6, viva)) * mix(0.55, 1.0, smoothstep(0.55, 0.95, viva));
  porte = viva >= 0.98 ? 1.0 : porte;
  return vec4(porte * mix(0.5, 1.0, porte), porte * rente, 0.0, porte * rente);
}
`;

/** `capimNaQueima(cor, tom, alto)`: a cor da lâmina com a queima, na altura `alto` (0 pé, 1 ponta) dela. */
export const GLSL_QUEIMA_COR = `vec3 capimNaQueima(vec3 cor, vec2 tom, float alto) {
  if (tom.x <= 0.015) return cor;
  vec3 broto = mix(cor, vec3(0.16, 0.33, 0.045) * (0.5 + 0.8 * alto), 0.75 * smoothstep(0.1, 0.8, tom.x));
  vec3 tostado = cor * mix(vec3(1.0), vec3(0.62, 0.5, 0.36), smoothstep(0.0, 0.7, tom.x));
  tostado = mix(tostado, vec3(0.012, 0.015, 0.011), smoothstep(0.55, 1.15, 1.25 * tom.x + 0.35 * alto));
  return mix(broto, tostado, clamp(tom.y, 0.0, 1.0));
}
`;

/** Quem leva o estado do fogo à textura do capim. Só sobe quando um byte muda: a queimada fria passa dias parada. `sorteia`: o capim é o do Natural. */
export function criarPinturaDoCapim(): (fogo: Fogo | null, sorteia?: boolean, corte?: { readonly versao: number; readonly mato: ReadonlySet<string> }) => void {
  /** Os bytes da pintura de agora, antes de ir à textura. */
  let rascunho = new Uint8Array(4), linhas = new Uint8Array(1);
  const cortadas: number[] = [];
  /** A última pintura sem nada queimado: o capim cortado passa dias igual. */
  let fria: { fogo: Fogo; versao: number } | null = null;
  return (fogo, sorteia = false, corte) => {
    const caixa = UNIFORMES_QUEIMA.uQueimaCaixa.value;
    UNIFORMES_QUEIMA.uQueimaSorteia.value = Number(sorteia);
    const mato = corte?.mato.size ? corte.mato : null;
    if (fogo && mato && !fogo.nAtivos && fria?.fogo === fogo && fria.versao === corte!.versao) return;
    fria = fogo && mato && !fogo.nAtivos ? { fogo, versao: corte!.versao } : null;
    let marcas = 0;
    if (fogo && (fogo.nAtivos || mato)) {
      const n = fogo.largura * fogo.altura;
      if (linhas.length !== n) [rascunho, linhas] = [new Uint8Array(n * 4), new Uint8Array(n)];
      rascunho.fill(0);
      if (fogo.nAtivos) for (let i = 0; i < n; i++) {
        const q = fogo.capimQueimado(i);
        if (q <= 0) continue;
        marcas++;
        const o = i * 4, v = viradaDaQueima(fogo, i), r = rebrotaVista(fogo, i);
        const falta = q + (1 - smoothstep(BROTA[0], BROTA[1], r) - q) * v;
        rascunho[o] = Math.round(q * 255);
        rascunho[o + 1] = Math.round(falta * 255);
        rascunho[o + 2] = Math.round(falta * (1 - v * smoothstep(0, TOSTA, r)) * 255);
        rascunho[o + 3] = Math.min(rascunho[o], PERTO);
      }
      for (const c of mato ?? []) {
        const [x, z] = c.split(',').map(Number), i = { x: x - fogo.origem[0], y: z - fogo.origem[1] };
        if (!fogo.dentro(i)) continue;
        marcas++;
        rascunho[fogo.indice(i) * 4 + 3] = CORTADO;
      }
    }
    if (!fogo || !marcas) {
      caixa.set(0, 0, 0, 0);
      return;
    }
    const { largura: L, altura: A } = fogo;
    let t = UNIFORMES_QUEIMA.tQueima.value;
    if (t.image.width !== L || t.image.height !== A) {
      t.dispose();
      t = new THREE.DataTexture(new Uint8Array(L * A * 4), L, A, THREE.RGBAFormat, THREE.UnsignedByteType);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      UNIFORMES_QUEIMA.tQueima.value = t;
    }
    const dados = t.image.data as Uint8Array;
    let mudou = false;
    // (o A de quem está perto sai do R e do corte: só se refaz com eles)
    for (let i = 0; i < dados.length && !mudou; i++) mudou = (i & 3) < 3 ? dados[i] !== rascunho[i] : (dados[i] === CORTADO) !== (rascunho[i] === CORTADO);
    if (mudou) {
      cortadas.length = 0;
      if (mato) for (let i = 3; i < rascunho.length; i += 4) if (rascunho[i] === CORTADO) cortadas.push(i);
      alargarMarca(rascunho, linhas, L, A, 3, 3, ALCANCE, PERTO);
      for (const i of cortadas) rascunho[i] = CORTADO;
      dados.set(rascunho);
      t.needsUpdate = true;
    }
    caixa.set(fogo.origem[0], fogo.origem[1], 1 / L, 1 / A);
  };
}
