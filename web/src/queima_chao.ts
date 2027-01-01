import * as THREE from 'three';
import { ruidoPeriodico } from './nuvens';
import { alargarMarca, rebrotaVista, viradaDaQueima } from './queima_grama';
import type { EstadoQueima, Fogo } from './sim/fogo';
import { clamp01, smoothstep, sorteio } from './sim/rng';

/**
 * O CHÃO QUEIMADO: uma textura de um texel por célula com a marca do fogo
 * (`sim/fogo`), que o material do chão (`chao_view`) e a casca de lama leem com
 * filtro linear. A mancha segue o relevo e a luz do chão e não mostra a grade.
 * Sem marca na janela, o fragmento não lê textura nenhuma.
 *
 * - **Natural:** carvão e cinza em pó mesclado, com poucas brasas, que se abre
 *   até o verde. O texel guarda (calor, perto, idade, cobertura), e o desenho
 *   sai de um ruído girado, preso ao mundo.
 * - **Artístico:** o texel guarda a cor da marca, recortada pelo ruído do detalhe.
 */

/** A cor (linear) de cada estado da célula, no Artístico. */
const COR: Record<Exclude<EstadoQueima, 'viva'>, readonly [number, number, number]> = {
  queimando: [0.32, 0.09, 0.03],
  carbonizada: [0.05, 0.045, 0.04],
  cinza: [0.3, 0.29, 0.27],
  rebrota: [0.22, 0.2, 0.15],
};
/** No Artístico, a falta (`Fogo.faltaNa`) que já dá a mancha inteira: ela cresce com a chama até aqui, e abaixo disto se abre com a rebrota. */
const MARCA_CHEIA = 0.6;
/** No Natural, com este tanto do capim já queimado, a marca é cheia: antes, ela cresce com a chama. */
const MARCA_PEGA = 0.4;
/** Quanto (s) a brasa do chão leva para esfriar, em degraus: cada um é uma subida da textura. */
export const BRASA_S = 60;
const DEGRAUS_DA_BRASA = 6;
/** A partir desta idade a marca se desfaz, para sumir por inteiro quando o capim volta. */
const DESFAZ = 0.82;
/** Até quantas células da marca o desenho entorta a borda: fora disto o fragmento nem começa a conta. */
const PERTO = 2;

const LADO_PO = 256, CELULAS_PO = 32;
/** Lado (m) do grão do pó e o da casa em que cabe uma brasa. */
const GRAO = 0.028, BRASA = 0.17;

/** R e G: ruído macio, cada um com a sua semente; B e A: o sorteio de cada grão. Com mipmap, o pó de longe vira mancha e não cintila. */
function texturaDoPo(): THREE.DataTexture {
  const n = LADO_PO * LADO_PO, dados = new Uint8Array(n * 4), sorte = sorteio(90417);
  for (let c = 0; c < 2; c++) {
    const largo = ruidoPeriodico(LADO_PO, CELULAS_PO, 611 + c), fino = ruidoPeriodico(LADO_PO, 71, 877 + c);
    for (let i = 0; i < n; i++) dados[i * 4 + c] = Math.round((0.7 * largo[i] + 0.3 * fino[i]) * 255);
  }
  for (let i = 0; i < n; i++) for (let c = 2; c < 4; c++) dados[i * 4 + c] = Math.floor(sorte() * 256);
  const t = new THREE.DataTexture(dados, LADO_PO, LADO_PO, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function textura(L: number, A: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(L * A * 4), L, A, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Os uniformes de `GLSL_QUEIMA_CHAO`; em `uQueimaChaoCaixa`, a origem (xz) e 1/tamanho da janela (0: sem marca). */
export const UNIFORMES_QUEIMA_CHAO = {
  tQueimaChao: { value: textura(1, 1) },
  uQueimaChaoCaixa: { value: new THREE.Vector4() },
  tQueimaPo: { value: texturaDoPo() },
  /** 1: a marca do Natural, em pó; 0: a do Artístico. */
  uQueimaChaoPo: { value: 0 },
};

/** A matriz do ruído do pó: girada (nenhum rumo segue os eixos do mapa), com `fx` × `fz` manchas por metro. */
const giro = (graus: number, fx: number, fz = fx): string => {
  const c = Math.cos((graus * Math.PI) / 180), s = Math.sin((graus * Math.PI) / 180);
  return `mat2(${[fx * c, fz * s, -fx * s, fz * c].map((v) => (v / CELULAS_PO).toFixed(6)).join(', ')})`;
};

/**
 * `chaoQueimado(cor, p, dx, dy, ruido, grao, tom, brasa)`: a cor do chão em
 * `p` (xz de mundo) com a queimada por cima, clareada por `tom`, e em `brasa` o
 * que ela acende. `dx`/`dy` são as derivadas de `p` na tela, tiradas fora de
 * qualquer desvio; `ruido` e `grao`, os do detalhe, só o Artístico usa.
 */
export const GLSL_QUEIMA_CHAO = `uniform sampler2D tQueimaChao;
uniform vec4 uQueimaChaoCaixa;
uniform sampler2D tQueimaPo;
uniform float uQueimaChaoPo;
vec4 queimaDoChao(vec2 p, float ruido) {
  vec2 q = (p - uQueimaChaoCaixa.xy) * uQueimaChaoCaixa.zw;
  if (min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0) return vec4(0.0);
  vec4 t = texture2D(tQueimaChao, q);
  return vec4(t.rgb / max(t.a, 0.004), smoothstep(0.35, 0.65, t.a + (ruido - 0.5) * 0.6));
}
vec3 comQueima(vec3 cor, vec4 queima, float ruido, float grao) {
  return mix(cor, queima.rgb * (0.4 + 0.6 * ruido + 0.5 * grao), queima.a * 0.9);
}
vec3 brasaDaQueima(vec4 queima) {
  return queima.rgb * clamp((queima.r - 1.6 * queima.g) * 5.7, 0.0, 1.0) * queima.a;
}
vec4 poEm(mat2 giro, vec2 p, vec2 dx, vec2 dy) { return textureGrad(tQueimaPo, giro * p, giro * dx, giro * dy); }
vec3 queimadaEmPo(vec3 cor, vec2 p, vec2 dx, vec2 dy, float tom, out vec3 brasa) {
  brasa = vec3(0.0);
  vec2 lugar = (p - uQueimaChaoCaixa.xy) * uQueimaChaoCaixa.zw;
  if (min(lugar.x, lugar.y) < 0.0 || max(lugar.x, lugar.y) > 1.0 || texture2D(tQueimaChao, lugar).g <= 0.0) return cor;
  float grande = 1.5 * (poEm(${giro(38, 0.42)}, p, dx, dy).r - 0.5);
  float meio = 1.5 * (poEm(${giro(71, 1.27)}, p, dx, dy).g - 0.5);
  float pente = 1.5 * (poEm(${giro(-27, 1.1, 6.5)}, p, dx, dy).r - 0.5);
  vec2 s = poEm(${giro(17, CELULAS_PO / (LADO_PO * GRAO))}, p, dx, dy).ba;
  // A borda: a célula de 1 m entra torcida pelo ruído e penteada; o que resta dela vira pó.
  vec4 q = texture2D(tQueimaChao, lugar + (vec2(0.891, 0.454) * pente * 1.1 + vec2(grande, meio) * 0.9) * uQueimaChaoCaixa.zw);
  float calor = q.r / max(q.a, 0.004), idade = q.b / max(q.a, 0.004);
  float tem = smoothstep(0.12, 0.88, q.a) * 1.06 - 0.03;
  // Pó mesclado: o sorteio do grão só entorta o limite, que é macio. De perto lê como pó, de longe como mancha.
  float fica = smoothstep(-0.3, 0.3, tem - s.x * 0.6 - 0.2) * smoothstep(0.0, 0.1, q.a);
  float velho = smoothstep(-0.28, 0.28, smoothstep(0.1, 0.95, idade + grande * 0.45 + meio * 0.2) - s.y * 0.6 - 0.2);
  vec3 tostada = mix(vec3(0.045, 0.034, 0.019), vec3(0.1, 0.075, 0.036), clamp(s.x * 0.5 + grande + 0.25, 0.0, 1.0)) * tom;
  vec3 fora = mix(cor, tostada, smoothstep(0.0, 0.3, q.a) * 0.85 * (1.0 - smoothstep(0.4, 0.9, idade)));
  // Onde a fuligem já saiu aparece a terra tostada, que só depois volta à cor do lugar.
  vec3 terra = mix(cor, tostada, (1.0 - smoothstep(0.52, 0.98, idade + grande * 0.3 + (s.x - 0.5) * 0.3)) * smoothstep(0.3, 0.7, q.a));
  vec3 carvao = mix(vec3(0.0085, 0.0105, 0.0085), vec3(0.018, 0.02, 0.0165), s.x * s.x * 0.7 + 0.3 * smoothstep(-0.2, 0.3, meio));
  float cinza = smoothstep(-0.02, 0.4, grande * 0.9 + meio * 0.55 + pente * 0.3) * (1.0 - smoothstep(0.08, 0.36, idade));
  vec3 po = mix(vec3(0.05, 0.051, 0.05), vec3(0.42, 0.415, 0.39), cinza * s.y * (0.4 + 0.6 * s.y) + 0.12 * cinza);
  carvao = mix(carvao, po, smoothstep(0.05, 0.95, cinza * (0.35 + 0.95 * s.x)) * 0.9) * tom;
  // Poucas brasas, macias, juntas onde o ruído deixa.
  if (calor > 0.0) {
    vec2 u = ${giro(53, CELULAS_PO / BRASA)} * p, casa = floor(u);
    vec2 h = textureGrad(tQueimaPo, (casa + 0.5) * ${(1 / LADO_PO).toFixed(8)}, vec2(0.0), vec2(0.0)).ba;
    float junta = smoothstep(-0.05, 0.3, meio + 0.4 * grande), tem = step(0.84, fract(h.x * 37.0 + h.y * 11.0));
    float ponto = 1.0 - smoothstep(0.0, 0.14 + 0.12 * h.y, length(u - casa - 0.5 - (h - 0.5) * 0.45));
    brasa = vec3(1.0, 0.24, 0.03) * min(1.0, 2.0 * ponto) * tem * junta * calor * fica * (1.0 - velho);
    // O talo que ainda arde: um fio torto e curto, aceso aos pedaços.
    float fio = abs(poEm(${giro(-41, 4.2)}, p, dx, dy).g - 0.5), onde = smoothstep(0.56, 0.68, poEm(${giro(22, 1.6)}, p, dx, dy).r);
    brasa += vec3(1.0, 0.34, 0.06) * (1.0 - smoothstep(0.006, 0.034, fio)) * onde * calor * fica * (1.0 - velho) * 1.2;
  }
  return mix(fora, mix(carvao, terra, velho), fica);
}
vec3 chaoQueimado(vec3 cor, vec2 p, vec2 dx, vec2 dy, float ruido, float grao, float tom, out vec3 brasa) {
  if (uQueimaChaoPo > 0.5) return queimadaEmPo(cor, p, dx, dy, tom, brasa);
  vec4 queima = queimaDoChao(p, ruido) * vec4(vec3(tom), 1.0);
  brasa = brasaDaQueima(queima);
  return comQueima(cor, queima, ruido, grao);
}
`;

/** Quanto a célula ainda guarda de brasa (0..1), em degraus: acesa, tudo; apagada, esfria em `BRASA_S`, ou na hora se a água chega a ela. */
export function brasaDoChao(fogo: Fogo, i: number): number {
  if (fogo.calor[i] > 0) return 1;
  // (0: sem hora de apagar, a queima não é de agora)
  if (fogo.apagouEm[i] <= 0 || fogo.semBrasa[i]) return 0;
  return Math.ceil(clamp01(1 - (fogo.relogio - fogo.apagouEm[i]) / BRASA_S) * DEGRAUS_DA_BRASA) / DEGRAUS_DA_BRASA;
}

/** No Natural, quanto da marca a chama abriu na célula (0..1), pelo capim que levou: a fagulha quase não marca o chão. Apagada, conta também o capim que já voltou. */
function marcaDaChama(fogo: Fogo, i: number): number {
  const capim = fogo.capimQueimado(i) + (fogo.calor[i] > 0 ? 0 : fogo.rebrotou[i]);
  return Math.min(1, Math.max(0.01, fogo.carga.capim[i] > 0 ? capim : fogo.faltaNa(i)) / MARCA_PEGA);
}

/** Os quatro números (0..1) do texel da célula com marca. */
type Texel = readonly [number, number, number, number];
const SEM_MARCA: Texel = [0, 0, 0, 0];
function doNatural(fogo: Fogo, i: number): Texel {
  const vira = viradaDaQueima(fogo, i), volta = rebrotaVista(fogo, i), idade = vira * volta;
  const nasce = marcaDaChama(fogo, i), a = nasce + (1 - smoothstep(DESFAZ, 1, volta) - nasce) * vira;
  return a > 0 ? [a * brasaDoChao(fogo, i) * (1 - smoothstep(0, 0.15, idade)), 1, a * idade, a] : SEM_MARCA;
}
function doArtistico(fogo: Fogo, i: number): Texel {
  const estado = fogo.estado({ x: i % fogo.largura, y: Math.floor(i / fogo.largura) });
  if (estado === 'viva') return SEM_MARCA;
  const a = Math.min(1, Math.max(0.01, fogo.faltaNa(i)) / MARCA_CHEIA), [r, g, b] = COR[estado];
  return [r * a, g * a, b * a, a];
}

/** Quem leva a marca do fogo à textura do chão. Só sobe quando um byte muda. `po`: a marca é a do Natural. */
export function criarPinturaDoChao(): (fogo: Fogo | null, po?: boolean) => void {
  /** Os bytes da pintura de agora, antes de ir à textura; e o rascunho de `alargarMarca`. */
  let rascunho = new Uint8Array(4), linhas = new Uint8Array(1);
  return (fogo, po = false) => {
    const caixa = UNIFORMES_QUEIMA_CHAO.uQueimaChaoCaixa.value;
    UNIFORMES_QUEIMA_CHAO.uQueimaChaoPo.value = Number(po);
    let marcas = 0;
    if (fogo?.nAtivos) {
      const { largura: L, altura: A } = fogo, n = L * A;
      if (linhas.length !== n) [rascunho, linhas] = [new Uint8Array(n * 4), new Uint8Array(n)];
      rascunho.fill(0);
      for (let i = 0; i < n; i++) {
        if (!(fogo.calor[i] > 0 || (fogo.queimado[i] > 0 && !fogo.exposta[i]))) continue;
        const v = po ? doNatural(fogo, i) : doArtistico(fogo, i);
        if (v[3] <= 0) continue;
        marcas++;
        for (let k = 0; k < 4; k++) rascunho[i * 4 + k] = Math.round(v[k] * 255);
      }
      if (marcas && po) alargarMarca(rascunho, linhas, L, A, 1, 1, PERTO);
    }
    if (!fogo || !marcas) {
      caixa.set(0, 0, 0, 0);
      return;
    }
    const { largura: L, altura: A } = fogo;
    let t = UNIFORMES_QUEIMA_CHAO.tQueimaChao.value;
    if (t.image.width !== L || t.image.height !== A) {
      t.dispose();
      t = UNIFORMES_QUEIMA_CHAO.tQueimaChao.value = textura(L, A);
    }
    const dados = t.image.data as Uint8Array;
    let mudou = false;
    for (let i = 0; i < dados.length && !mudou; i++) mudou = dados[i] !== rascunho[i];
    if (mudou) {
      dados.set(rascunho);
      t.needsUpdate = true;
    }
    caixa.set(fogo.origem[0], fogo.origem[1], 1 / L, 1 / A);
  };
}
