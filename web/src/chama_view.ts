/**
 * O DESENHO DA CHAMA E DA FUMAÇA no Natural (VF1).
 *
 * 1. **O quadro pequeno** (1/3 do lado da tela), entre a cena e o passe final: primeiro a fumaça e as fagulhas, numa lista ordenada de trás
 *    para a frente; depois a chama com volume (`chama_volume`), que anda pelo ar que arde e põe a fumaça no fundo dela.
 * 2. **Por cima da tela** (`cenaPorCima`), depois do passe final, que amarelava o miolo claro: uma camada cola o quadro, apaga o que
 *    está atrás da cena pela profundidade dela, soma o clarão e acende o chão em volta pela cor que a cena já tem. O ar quente treme no
 *    passe final (`render`).
 */
import * as THREE from 'three';
import { glslHashSemSeno } from './glsl_comum';
import { LUZ_DOS_ELEMENTOS } from './luz_dos_elementos';
import { ruidoPeriodico } from './nuvens';
import type { Pipeline } from './render';
import { ALCANCE_DA_LUZ, type CampoDaChama, MAX_NUVENS, type Nuvem, nuvemEm, ordenarPorFundo } from './sim/chama';
import { criarChamaVolume } from './chama_volume';
import { CAMPOS_DA_CAIXA, MAX_CAIXAS, type MapaDoVolume } from './sim/chama_volume';
import { subirAte } from './subir_atributo';

/** Pixels da tela por pixel do quadro pequeno, em cada lado. */
export const FATOR_DA_CHAMA = 3;
/** Bolas por nuvem de fumaça; a alta, maior, tem uma a menos, e a rasteira, que se junta à do lado, duas. */
const BOLAS = 4;
/** Fagulhas que sobem com cada nuvem nova. */
const FAGULHAS = 3;

const LADO_RUIDO = 128;
/** Quatro ruídos que se repetem: duas nuvens, uma crista e uma nuvem fina. */
function texturaDoRuido(): THREE.DataTexture {
  const n = LADO_RUIDO * LADO_RUIDO, dados = new Uint8Array(n * 4);
  const canais: readonly [number[], boolean][] = [[[8, 16, 32], false], [[10, 20, 40], false], [[8, 16, 32], true], [[20, 40], false]];
  canais.forEach(([oitavas, crista], c) => {
    const soma = new Float32Array(n);
    let a = 1, menor = Infinity, maior = -Infinity;
    for (const celulas of oitavas) {
      const r = ruidoPeriodico(LADO_RUIDO, celulas, 4001 + c * 97 + celulas);
      for (let i = 0; i < n; i++) soma[i] += a * (crista ? 1 - Math.abs(2 * r[i] - 1) : r[i]);
      a *= 0.5;
    }
    for (const v of soma) { menor = Math.min(menor, v); maior = Math.max(maior, v); }
    for (let i = 0; i < n; i++) dados[i * 4 + c] = ((soma[i] - menor) / (maior - menor)) * 255;
  });
  const t = new THREE.DataTexture(dados, LADO_RUIDO, LADO_RUIDO, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
const VERTICE = `
in vec4 iA, iB, iC;    // iA: centro e raio; iB: idade, sorteio, força, bolas; iC: o pé dela e como anda
uniform sampler2D tC;
uniform vec4 uGrade;   // da base local ao texel do calor
uniform vec2 uVento;
uniform vec3 uOlhar;   // do chão ao olho
uniform float uT;
out vec4 vP;           // posição na bola, girada e reta
out vec4 vD;           // calor (negativo: fumaça), sorteio, força, fundo
out float vI;          // idade da fumaça; na fagulha, -1
out float vH;          // quanto do fogo de baixo a ilumina
${glslHashSemSeno('h1')}float sv(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float calorCru(vec2 p) { return textureLod(tC, p * uGrade.xy + uGrade.zw, 0.0).r; }
void some() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vP = vec4(0.0); vD = vec4(0.0); vI = 0.0; vH = 1.0; }
void main() {
  float k = position.z, bolas = iB.w, u = iB.x, s = iB.y, forca, calor, sorte, r;
  vec2 lado, eixo = vec2(1.0, 0.0);
  vec3 c;
  vI = -1.0;
  vH = 1.0;
  if (k >= bolas) {
    // As fagulhas que sobem com a fumaça nova: cada uma nasce no fogo, sobe torta e se apaga. A rasteira não as tem.
    float j = k - bolas, z = h1(vec2(s * 213.0, j)), g = uT * (0.28 + 0.3 * z) + z * 9.0, t = fract(g), gira = 6.28 * h1(vec2(s * 77.0 + j, mod(floor(g), 512.0)));
    if (bolas < ${(BOLAS - 1.5).toFixed(1)} || j > ${(FAGULHAS - 0.5).toFixed(1)} || u > 0.7) { some(); return; }
    c = iA.xyz + vec3(cos(gira) * (0.25 + 0.5 * t) + 0.14 * sin(t * 11.0 + gira), t * (1.6 + 1.8 * z) - 0.5, sin(gira) * (0.25 + 0.5 * t) + 0.14 * cos(t * 9.0 + gira)) + 0.6 * t * vec3(uVento.x, 0.0, uVento.y);
    r = 0.065 * (1.0 - 0.6 * t); calor = 0.9 - 0.4 * t; sorte = z;
    forca = sv(0.0, 0.08, t) * sv(1.0, 0.6, t) * sv(0.7, 0.4, u); lado = vec2(0.7, 1.4);
  } else {
    // Uma nuvem: bolas em volta do centro, que se esticam no rumo em que ela anda.
    float a = 6.2832 * (s + k * 0.27) + u * (s - 0.5) * 3.0, e = 0.3 + 0.4 * h1(vec2(s * 91.0, k));
    c = iA.xyz + iA.w * vec3(cos(a) * e, (h1(vec2(s * 57.0, k)) - 0.4) * 0.8, sin(a) * e);
    r = iA.w * (0.62 + 0.34 * h1(vec2(s * 33.0, k)));
    sorte = h1(vec2(s * 71.0, k));
    vec2 rumo = (viewMatrix * vec4(iC.yzw, 0.0)).xy;
    eixo = normalize(rumo + vec2(1e-4, 0.0));
    lado = vec2(1.2 + 0.45 * u, 1.0);
    // Nascida entre as línguas, ela esconde parte do fogo; a que já subiu rareia onde o taparia visto daqui, e o incêndio não some inteiro.
    float subiu = c.y - iC.x, acima = uOlhar.y > 0.3 ? max(0.0, subiu) / uOlhar.y : 0.0;
    forca = iB.z * (1.0 - 0.8 * sv(1.5, 4.5, subiu) * sv(0.1, 0.55, calorCru(c.xz - uOlhar.xz * acima)));
    if (forca < 0.1) { some(); return; }
    calor = -(0.01 + 0.99 * (1.0 - sv(0.0, 0.3, u)) * min(1.0, iB.z));
    vI = u;
    vH = textureLod(tC, c.xz * uGrade.xy + uGrade.zw, 0.0).b * (1.0 - sv(1.0, 7.0, subiu));
  }
  vec4 m = viewMatrix * vec4(c, 1.0);
  // Colada à câmera, a bola sozinha taparia a tela: ela some antes de chegar lá.
  forca *= sv(1.4, 4.0, -m.z);
  if (forca < 0.02) { some(); return; }
  vec2 q = position.xy * lado;
  vP = vec4(position.xy, eixo * q.x + vec2(-eixo.y, eixo.x) * q.y);
  vD = vec4(calor, sorte, forca, -m.z);
  m.xy += vP.zw * r;
  gl_Position = projectionMatrix * m;
}`;

/** A cor do calor, de 0 a 1, em raiz (o fragmento eleva ao quadrado): brasa, vermelho, laranja, amarelo e quase branco. */
function texturaDaBrasa(): THREE.DataTexture {
  const n = 128, dados = new Uint8Array(n * 4), sv = THREE.MathUtils.smoothstep;
  const paradas: readonly [readonly number[], number, number][] = [[[0.86, 0.085, 0.006], 0.02, 0.24], [[1, 0.27, 0.014], 0.2, 0.46], [[1, 0.56, 0.05], 0.46, 0.74], [[1, 0.86, 0.34], 0.7, 1]];
  for (let i = 0; i < n; i++) {
    const c = [0.3, 0.014, 0.002], h = (i + 0.5) / n;
    for (const [cor, de, ate] of paradas) for (let k = 0; k < 3; k++) c[k] += (cor[k] - c[k]) * sv(h, de, ate);
    c.forEach((v, k) => { dados[i * 4 + k] = Math.sqrt(v) * 255; });
    dados[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(dados, n, 1);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const FRAGMENTO = `
uniform sampler2D tR;
uniform float uT, uNoite;
uniform vec3 uSol;
in vec4 vP;
in vec4 vD;
in float vI;
in float vH;
layout(location = 0) out vec4 oCor;
layout(location = 1) out vec4 oFundo;
void main() {
  oCor = oFundo = vec4(0.0);
  float longe = dot(vP.xy, vP.xy);
  if (longe >= 1.0) return; // O canto do quadrado: nada a somar.
  if (vI >= 0.0) {
    // Fumaça: a bola entra torcida e comida pelo ruído, cada vez mais, até sobrar fiapo; clara do lado da luz.
    vec2 w = texture(tR, vP.xy * 0.12 + vD.y * 5.0).rg - 0.5;
    vec2 p = vP.xy + w * (0.5 + 1.3 * vI);
    float d = 1.0 - dot(p, p), fio = (texture(tR, p * vec2(0.14, 0.34) + vD.y * 3.0 - vec2(uT * 0.02, 0.0)).b - 0.5) * (0.35 + 0.65 * smoothstep(0.1, 0.5, vI)), m = texture(tR, vP.xy * 0.3 + w * 0.4 + vD.y - vec2(0.0, uT * 0.03)).a - 0.5;
    float borda = (1.0 - smoothstep(0.3, 0.9, longe + fio * 1.1 + m * 0.5)) * min(1.0, 5.0 - 5.0 * longe);
    // O corpo dela enrola: rolos largos que passam por dentro da bola enquanto ela anda.
    float rolo = texture(tR, (vP.xy + w * 0.6) * vec2(0.13, 0.17) + vD.y * 11.0 - vec2(0.0, uT * 0.012)).a;
    float f = mix(0.3, 1.0, smoothstep(0.3, 0.72, rolo)) * smoothstep(0.02, 0.85, d * 0.9 + (m * 0.9 + fio * 1.1) * (1.25 - 0.8 * d) - 0.35 * vI) * borda * vD.z;
    vec3 N = normalize(vec3(vP.zw + w * 0.9, sqrt(max(d, 0.0)) + 0.05));
    float l = clamp(dot(N, uSol) * 0.55 + 0.45 + m * 0.35, 0.0, 1.0), aceso = -vD.x - 0.01;
    float brilho = mix(0.05, 0.3, l) + 0.03 * l * uNoite;
    float brasa = aceso * (0.24 + 0.16 * uNoite) * (0.6 - 0.4 * vP.w) * (0.5 + 0.8 * (1.0 - l)) + vH * (0.07 + 0.3 * uNoite) * (1.15 - l) * (0.6 + 1.6 * max(0.0, m + 0.2));
    oCor = vec4(0.0, 0.0, brilho * f, f);
    oFundo = vec4(vD.w * f, f, brasa * f, f);
    return;
  }
  // A fagulha: uma bola macia de beira irregular, quente no meio.
  float d = 1.0 - longe, n = texture(tR, vP.xy * 0.2 + vD.y * 7.0 + vec2(0.0, uT * 0.12)).g - 0.5;
  float a = smoothstep(0.0, 0.95, d + n * 1.1 * (1.15 - d)) * vD.z;
  oCor = vec4((vD.x * (0.64 + 0.44 * d) + n * 0.22 - 0.09 * vP.y) * a, 0.3 * a, 0.0, a);
  oFundo = vec4(vD.w * a, 0.0, 0.0, a);
}`;

/**
 * O clarão: a chama borrada (R) e a distância dela (G), num quadro de `FATOR_DO_CLARAO` vezes menos lado. É mancha larga e muda devagar:
 * contada uma vez ali, sai de cada pixel da tela.
 */
const FATOR_DO_CLARAO = 4;
/** O tremor do ar quente: quanto desvia, o tamanho da onda (m) e a pressa com que sobe (m/s). */
const AR_QUENTE = { desvio: 0.085, onda: 0.42, sobe: 1.9 };
const CLARAO = `
uniform sampler2D tF, tD;
uniform vec2 uPixel;
uniform float uMetro;
varying highp vec2 vU;
void main() {
  float c = textureLod(tF, vU, 3.8).r * 0.42 + textureLod(tF, vU + uPixel * vec2(7.0, 4.0), 4.4).r * 0.34 + textureLod(tF, vU + uPixel * vec2(-5.0, -8.0), 5.1).r * 0.6;
  // O ar quente (B) e a distância dele (A): a chama arrastada para cima, cada vez mais larga e mais fraca.
  float quente = 0.0, longe = 0.0, peso = 1e-4;
  for (int i = 0; i < 5; i++) {
    highp vec2 u = vU - vec2(0.0, uPixel.y * uMetro * (float(i) * 0.55 - 0.15));
    float l = 2.6 + float(i) * 0.35, f = textureLod(tF, u, l).r * (1.0 - float(i) * 0.19);
    quente = max(quente, f);
    longe += f * textureLod(tD, u, l).r / max(textureLod(tF, u, l).a, 1e-3); peso += f;
  }
  gl_FragColor = vec4(max(0.0, c * c / (c + 0.09) - 0.035), textureLod(tD, vU, 4.4).r / max(textureLod(tF, vU, 4.4).a, 1e-3), smoothstep(0.02, 0.4, quente), longe / peso);
}`;

const COLA = `
const float MOLE = 0.5;
uniform highp sampler2D tProf;
uniform sampler2D tF, tD, tCena, tC, tH;
uniform highp vec4 uFundura;   // quanto o ponto do mundo (homogêneo, a partir da base) anda por unidade de profundidade
uniform highp vec3 uOlho;
uniform vec3 uFrente;
uniform vec4 uGrade;
uniform vec2 uVeu;
uniform highp vec2 uPixel;
uniform float uClarao, uAcende, uToma;
uniform vec3 uArCor;   // a névoa da cena, com a exposição e o tom da tela
uniform vec2 uAr;
varying highp vec2 vU;
varying highp vec4 vQ;
// O quadro pequeno ampliado por uma curva suave: a média de dois pontos deixaria um degrau de três pixels em toda beira inclinada.
vec4 chamaEm(highp vec2 u) {
  highp vec2 t = u / uPixel - 0.5, i = floor(t), f = t - i, f2 = f * f, f3 = f2 * f;
  highp vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, g = w0 + w1;
  highp vec2 a = (i - 0.5 + w1 / g) * uPixel, b = (i + 1.5 + w3 / (1.0 - g)) * uPixel;
  // Entre o quadro e a metade dele somem os quatro começos do raio (MARCHA).
  return mix(mix(textureLod(tF, b, MOLE), textureLod(tF, vec2(a.x, b.y), MOLE), g.x), mix(textureLod(tF, vec2(b.x, a.y), MOLE), textureLod(tF, a, MOLE), g.x), g.y);
}
vec3 emSrgb(vec3 c) { return 1.055 * pow(max(c, vec3(0.0)) + 0.0006, vec3(1.0 / 2.4)) - 0.05; }
void main() {
  highp float z = texture2D(tProf, vU).r;
  highp vec4 q = vQ + uFundura * z;
  highp vec3 p = q.xyz / q.w;
  highp float fundo = dot(p - uOlho, uFrente);
  // Longe do fogo basta a leitura larga.
  vec4 f = textureLod(tF, vU, 1.0);
  highp vec2 dF = textureLod(tD, vU, 1.0).rg / max(f.a, 1e-3);
  if (f.a > 0.0) f = chamaEm(vU);
  // A cena na frente da chama a tapa, com um palmo de passagem: o tronco no meio do fogo não a corta em fio. A fumaça (dF.y) entra pelo
  // capim com mais folga: rente ao chão, a borda dele a cortaria em linha reta.
  float a = mix(smoothstep(0.12, 0.74, f.a), smoothstep(0.02, 0.7, f.a), min(1.0, dF.y)) * smoothstep(-0.3 - 0.9 * dF.y, 0.15, fundo - dF.x);
  // Some com a distância do fogo, e não com a do que está atrás: contra o céu, a chama acabaria numa linha reta no horizonte.
  float veu = 1.0 - smoothstep(uVeu.x, uVeu.y, fundo), veuF = f.a > 0.004 ? 1.0 - smoothstep(uVeu.x, uVeu.y, min(fundo, dF.x)) : veu, luz = textureLod(tC, p.xz * uGrade.xy + uGrade.zw, 0.0).b;
  // O clarão é do ar em volta do fogo: a copa bem na frente dele fica quase sem.
  highp vec2 h = texture2D(tH, vU).rg;
  float c = h.x * uClarao * (0.2 + 0.8 * smoothstep(-5.0, -1.0, fundo - h.y));
  if (a < 0.004 && c < 0.002 && luz * uAcende < 0.03) { gl_FragColor = vec4(0.0); return; }
  vec3 fogo = a < 0.004 ? vec3(0.0) : emSrgb(f.rgb / max(f.a, 1e-3));
  // A névoa que já cobre a cena cobre a fumaça; a chama brilha através dela.
  fogo = mix(fogo, uArCor, smoothstep(uAr.x, uAr.y, dF.x) * (0.35 + 0.65 * clamp(dF.y, 0.0, 1.0)));
  if (a > 0.98) { gl_FragColor = vec4(fogo, 1.0) * veuF; return; }
  vec3 cena = texture2D(tCena, vU).rgb;
  // De noite ela também toma o lugar do azul que o passe final pôs: só somada, o chão perto do fogo sairia cinza.
  float toma = min(0.88, luz * uToma);
  // A luz do fogo guarda a cor do que alcança (a copa segue verde) e um tanto da claridade, que a noite já azulou.
  vec3 acesa = cena * mix(vec3(1.0), vec3(1.0, 0.7, 0.35), toma) + mix(cena, vec3(max(cena.r, max(cena.g, cena.b))), 0.35) * vec3(1.0, 0.4, 0.05) * luz * uAcende + vec3(1.0, 0.27, 0.03) * c;
  gl_FragColor = vec4(fogo * a * veuF + (emSrgb(acesa) - emSrgb(cena) * (1.0 - toma)) * (1.0 - a) * veu, a * veuF + toma * (1.0 - a) * veu);
}`;

export interface QuadroDaChama {
  /** Onde há fogo; `null`: só fumaça. */
  readonly volume: MapaDoVolume | null;
  readonly nuvens: readonly Nuvem[];
  readonly campo: CampoDaChama;
  /** O ponto do mundo de onde tudo se mede: números pequenos na GPU, longe da origem. */
  readonly base: readonly [number, number, number];
  readonly tempo: number;
  /** O vento na chama (m/s). */
  readonly vento: { readonly x: number; readonly y: number };
  readonly luz: THREE.Color;
  /** Rumo do sol ou da lua. */
  readonly sol: THREE.Vector3;
  readonly nevoa: THREE.Scene['fog'];
}

export function criarChamaView(pipeline: Pick<Pipeline, 'renderer' | 'cenaPorCima' | 'uniforms' | 'antesDoFinal'>) {
  const r = pipeline.renderer, nQuads = BOLAS + FAGULHAS;
  const geo = new THREE.InstancedBufferGeometry(), cantos = new Float32Array(nQuads * 12), indices = new Uint16Array(nQuads * 6);
  for (let k = 0; k < nQuads; k++) {
    [-1, -1, k, 1, -1, k, 1, 1, k, -1, 1, k].forEach((v, i) => { cantos[k * 12 + i] = v; });
    [0, 1, 2, 0, 2, 3].forEach((v, i) => { indices[k * 6 + i] = k * 4 + v; });
  }
  geo.setAttribute('position', new THREE.BufferAttribute(cantos, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  const inst = (nome: string): THREE.InstancedBufferAttribute => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX_NUVENS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(nome, a);
    return a;
  };
  const A = inst('iA'), B = inst('iB'), C = inst('iC');
  const tCalor = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  tCalor.minFilter = tCalor.magFilter = THREE.LinearFilter;
  const U = {
    tR: { value: texturaDoRuido() }, tB: { value: texturaDaBrasa() }, tC: { value: tCalor }, uGrade: { value: new THREE.Vector4() },
    uVento: { value: new THREE.Vector2() }, uOlhar: { value: new THREE.Vector3(0, 1, 0) }, uT: { value: 0 },
    uSol: { value: new THREE.Vector3(0, 1, 0) }, uLuz: { value: new THREE.Color(1, 1, 1) }, uNoite: LUZ_DOS_ELEMENTOS.uElNoite,
  };
  const mistura = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } as const;
  const fumaca = new THREE.Mesh(geo, new THREE.ShaderMaterial({ name: 'chama-fumaca', glslVersion: THREE.GLSL3, uniforms: U, vertexShader: VERTICE, fragmentShader: FRAGMENTO, ...mistura }));
  fumaca.frustumCulled = false;
  const cenaF = new THREE.Scene(), camF = new THREE.Camera();
  cenaF.add(fumaca);
  camF.matrixAutoUpdate = camF.matrixWorldAutoUpdate = false;

  let alvo: THREE.WebGLRenderTarget | null = null, cru: THREE.WebGLRenderTarget | null = null;
  const alvoH = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const doPasse = pipeline.uniforms, UC = {
    tProf: doPasse.tDepth, tCena: doPasse.tScene, uVeu: doPasse.uVeu,
    tF: { value: null as THREE.Texture | null }, tD: { value: null as THREE.Texture | null }, tH: { value: null as THREE.Texture | null }, tC: U.tC, uGrade: U.uGrade,
    uVolta: { value: new THREE.Matrix4() }, uFundura: { value: new THREE.Vector4() }, uOlho: { value: new THREE.Vector3() }, uFrente: { value: new THREE.Vector3() }, uPixel: { value: new THREE.Vector2() },
    uCaixa: { value: new THREE.Vector4(-1, -1, 1, 1) }, uClarao: { value: 0 }, uAcende: { value: 0 }, uToma: { value: 0 },
    uArCor: { value: new THREE.Color() }, uAr: { value: new THREE.Vector2(1e4, 2e4) },
  };
  /** A névoa da cena, com a exposição e o tom do passe final, que não passa por cima da camada. */
  const porAr = ({ color, near, far }: THREE.Fog): void => {
    const c = UC.uArCor.value.copy(color).multiplyScalar(doPasse.uExposicao.value), b = doPasse.uBranco.value;
    const l = Math.max(1e-5, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
    c.multiplyScalar((1 + l / (b * b)) / (1 + l)).convertLinearToSRGB();
    UC.uAr.value.set(near, far);
  };
  const quad = new THREE.BufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const cola = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    name: 'chama-cola', uniforms: UC, fragmentShader: COLA, ...mistura,
    vertexShader: 'uniform vec4 uCaixa; uniform mat4 uVolta; varying highp vec2 vU; varying highp vec4 vQ; void main() { vec2 p = mix(uCaixa.xy, uCaixa.zw, position.xy); vU = p * 0.5 + 0.5; vQ = uVolta * vec4(p, -1.0, 1.0); gl_Position = vec4(p, 0.0, 1.0); }',
  }));
  const uMetro = { value: 30 };
  const clarao = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    name: 'chama-clarao', uniforms: { tF: UC.tF, tD: UC.tD, uPixel: UC.uPixel, uMetro }, fragmentShader: CLARAO, depthTest: false, depthWrite: false,
    vertexShader: 'varying highp vec2 vU; void main() { vU = position.xy; gl_Position = vec4(position.xy * 2.0 - 1.0, 0.0, 1.0); }',
  }));
  clarao.frustumCulled = false;
  const cenaH = new THREE.Scene();
  cenaH.add(clarao);
  cola.name = 'fogo:chama';
  cola.frustumCulled = false;
  cola.visible = false;
  cola.renderOrder = -10; // Embaixo do pontilhado do caminho.
  pipeline.cenaPorCima.add(cola);

  const fundo = new Float32Array(MAX_NUVENS), ordem = new Uint32Array(MAX_NUVENS), aVista: Nuvem[] = [], ondeNuvem = new Float32Array(MAX_NUVENS * 5), naTela = new Uint16Array(MAX_CAIXAS), nuvem = { x: 0, y: 0, z: 0, r: 0, idade: 0 };
  const PV = new THREE.Matrix4(), ponto = new THREE.Vector4(), corAntes = new THREE.Color(), olhar = new THREE.Vector3();
  const caixa = [1, 1, -1, -1];
  let agora: QuadroDaChama | null = null, aquecido = false, desenhadas = 0, ardem = 0;

  /** A caixa já é a tela inteira. */
  const toda = (): boolean => caixa[0] === -1 && caixa[1] === -1 && caixa[2] === 1 && caixa[3] === 1;
  const volume = criarChamaVolume(U, UC);
  /** O quadrado da tela que a camada pinta ganha o ponto, com `raio` metros em volta. */
  const abrir = (x: number, y: number, z: number, raio: number): void => {
    ponto.set(x, y, z, 1).applyMatrix4(PV);
    if (ponto.w <= -raio) return; // Inteiro atrás do olho.
    if (ponto.w <= 0.05) { caixa[0] = caixa[1] = -1; caixa[2] = caixa[3] = 1; return; }
    const e = camF.projectionMatrix.elements, rx = (raio * e[0]) / ponto.w, ry = (raio * e[5]) / ponto.w, nx = ponto.x / ponto.w, ny = ponto.y / ponto.w;
    caixa[0] = Math.max(-1, Math.min(caixa[0], nx - rx));
    caixa[1] = Math.max(-1, Math.min(caixa[1], ny - ry));
    caixa[2] = Math.min(1, Math.max(caixa[2], nx + rx));
    caixa[3] = Math.min(1, Math.max(caixa[3], ny + ry));
  };

  const foraDaTela = (x: number, y: number, z: number, raio: number): boolean => {
    const { x: px, y: py, w } = ponto.set(x, y, z, 1).applyMatrix4(PV), e = camF.projectionMatrix.elements;
    return w <= -raio || (w > 0.05 && (Math.abs(px) - raio * e[0] > w || Math.abs(py) - raio * e[5] > w));
  };

  const alvoDe = (w: number, h: number): THREE.WebGLRenderTarget => {
    const lw = Math.max(1, Math.round(w / FATOR_DA_CHAMA)), lh = Math.max(1, Math.round(h / FATOR_DA_CHAMA));
    if (!alvo) alvo = new THREE.WebGLRenderTarget(lw, lh, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
    else if (alvo.width !== lw || alvo.height !== lh) alvo.setSize(lw, lh);
    if (!cru) cru = new THREE.WebGLRenderTarget(lw, lh, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    else if (cru.width !== lw || cru.height !== lh) cru.setSize(lw, lh);
    alvoH.setSize(Math.ceil(lw / FATOR_DO_CLARAO), Math.ceil(lh / FATOR_DO_CLARAO));
    [UC.tF.value, UC.tD.value] = alvo.textures;
    UC.tH.value = alvoH.texture;
    UC.uPixel.value.set(1 / lw, 1 / lh);
    return alvo;
  };

  /** As caixas do fogo à vista, em `naTela`, e a parte da tela que elas tomam, com o clarão e a luz no chão em volta. */
  function verFogo(mapa: MapaDoVolume, base: QuadroDaChama['base']): void {
    const c = mapa.caixas;
    for (let i = 0; i < mapa.nCaixas; i++) {
      const p = i * CAMPOS_DA_CAIXA, x = c[p] - base[0], z = c[p + 1] - base[2], y0 = c[p + 3] - base[1], meia = (c[p + 4] - c[p + 3]) / 2, raio = Math.hypot(c[p + 2] * 1.42, meia);
      if (foraDaTela(x, y0 + 0.8, z, 4.5) && foraDaTela(x, y0 + meia, z, raio)) continue;
      naTela[ardem++] = i;
      if (toda()) continue;
      abrir(x, y0 + 0.8, z, 4.5);
      abrir(x, y0 + meia, z, raio);
    }
  }

  /** As nuvens à vista, ordenadas, e a `caixa` aberta para o que se vê delas e do fogo. */
  function encher(q: QuadroDaChama): void {
    const { base } = q, vista = camF.matrixWorldInverse.elements, a = A.array, b = B.array, c = C.array, sv = THREE.MathUtils.smoothstep;
    // A nuvem inteira fora da tela não entra: a rasteira cobre o chão em volta, e quase toda ela está ali.
    let n = 0;
    for (const v of q.nuvens) {
      nuvemEm(v, q.tempo, nuvem);
      const x = nuvem.x - base[0], y = nuvem.y - base[1], z = nuvem.z - base[2];
      if (foraDaTela(x, y, z, nuvem.r * 2.5)) continue;
      aVista[n] = v;
      const p = n * 5;
      ondeNuvem[p] = x; ondeNuvem[p + 1] = y; ondeNuvem[p + 2] = z; ondeNuvem[p + 3] = nuvem.r; ondeNuvem[p + 4] = nuvem.idade;
      fundo[n++] = vista[2] * x + vista[6] * y + vista[10] * z;
    }
    desenhadas = n;
    ardem = 0;
    if (q.volume) verFogo(q.volume, base);
    // De noite a luz no chão se vê até onde ela chega: cortada na margem do dia, faria uma linha reta.
    if (!q.campo.vazio && U.uNoite.value > 0.02) {
      const { caixa: [x0, z0, x1, z1], origem: [ox, oz] } = q.campo;
      for (const x of [x0, x1]) for (const z of [z0, z1]) abrir(x + ox - base[0], 0, z + oz - base[2], ALCANCE_DA_LUZ);
    }
    ordenarPorFundo(fundo, n, ordem);
    for (let k = 0; k < n; k++) {
      const i = ordem[k], o = k * 4, p = i * 5, v = aVista[i], x = ondeNuvem[p], y = ondeNuvem[p + 1], z = ondeNuvem[p + 2], raio = ondeNuvem[p + 3], u = ondeNuvem[p + 4];
      a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = raio;
      b[o] = u; b[o + 1] = v.semente; b[o + 3] = v.rasteira ? BOLAS - 2 : v.dura ? BOLAS - 1 : BOLAS;
      b[o + 2] = 0.8 * sv(u, 0.02, 0.28) * Math.min(1, u / 0.05) * (1 - sv(u, 0.45, 1)) * Math.min(1, v.forca * 1.25) * v.densa * (v.rasteira ? 0.6 : 1);
      c[o] = v.y - base[1] - 0.5; c[o + 1] = v.vx; c[o + 2] = v.vy; c[o + 3] = v.vz;
      abrir(x, y, z, raio * 3);
    }
    subirAte(A, n);
    subirAte(B, n);
    subirAte(C, n);
    geo.instanceCount = n;
  }

  function pintar(camera: THREE.Camera, w: number, h: number): void {
    const q = agora;
    if (!q && aquecido) return;
    camF.projectionMatrix.copy(camera.projectionMatrix);
    camF.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    caixa.fill(1, 0, 2).fill(-1, 2);
    if (q) {
      const { campo, base } = q, e = camera.matrixWorldInverse.elements, f = camF.matrixWorldInverse.copy(camera.matrixWorldInverse).elements;
      for (let i = 0; i < 3; i++) f[12 + i] = e[i] * base[0] + e[4 + i] * base[1] + e[8 + i] * base[2] + e[12 + i];
      camF.matrixWorld.copy(camF.matrixWorldInverse).invert();
      PV.multiplyMatrices(camF.projectionMatrix, camF.matrixWorldInverse);
      UC.uVolta.value.copy(PV).invert();
      UC.uFundura.value.fromArray(UC.uVolta.value.elements, 8).multiplyScalar(2);
      UC.uOlho.value.setFromMatrixPosition(camF.matrixWorld);
      olhar.set(f[2], f[6], f[10]).normalize();
      U.uOlhar.value.copy(olhar);
      UC.uFrente.value.copy(olhar).negate();
      U.uGrade.value.set(1 / campo.largura, 1 / campo.altura, (base[0] - campo.origem[0]) / campo.largura, (base[2] - campo.origem[1]) / campo.altura);
      U.uT.value = q.tempo % 2048;
      U.uVento.value.set(q.vento.x, q.vento.y);
      U.uLuz.value.copy(q.luz);
      U.uSol.value.copy(q.sol).transformDirection(camera.matrixWorldInverse);
      const noite = U.uNoite.value, treme = 0.94 + 0.06 * Math.sin(q.tempo * 7.3) * Math.sin(q.tempo * 4.1 + 1);
      UC.uClarao.value = (0.18 + 0.2 * noite) * treme;
      UC.uAcende.value = (0.4 + 21 * noite) * treme;
      UC.uToma.value = 1.9 * noite;
      if (q.nevoa instanceof THREE.Fog) porAr(q.nevoa);
      encher(q);
      cola.visible = caixa[2] > caixa[0] && caixa[3] > caixa[1];
      UC.uCaixa.value.fromArray(caixa);
      // O ar quente treme o que está atrás do fogo, no passe final; só com fumaça não há calor.
      const px = (camera.projectionMatrix.elements[5] * h) / 2 / (camera.projectionMatrix.elements[11] < 0 ? Math.max(1, UC.uOlho.value.length()) : 1);
      uMetro.value = px / FATOR_DA_CHAMA;
      doPasse.tArQuente.value = alvoH.texture;
      doPasse.uArQuente.value.set(cola.visible && ardem ? (px * AR_QUENTE.desvio) / h : 0, h / (px * AR_QUENTE.onda), q.tempo * AR_QUENTE.sobe / AR_QUENTE.onda % 1024);
      if (!cola.visible) return;
    } else {
      // No aquecimento: compila tudo e cria os alvos, sem fogo nenhum; a camada, fora da tela.
      geo.instanceCount = 1;
      UC.uCaixa.value.setScalar(3);
      cola.visible = true;
    }
    const antes = r.getRenderTarget(), alfa = r.getClearAlpha(), limpa = r.autoClear, pronto = alvoDe(w, h);
    r.getClearColor(corAntes);
    r.setClearColor(0, 0);
    r.autoClear = true;
    r.setRenderTarget(cru);
    r.render(cenaF, camF);
    if (q) volume.pintar(r, camF, q.volume, naTela, ardem, q.base, cru!, pronto);
    else volume.aquecer(r, camF, pronto);
    r.setRenderTarget(alvoH);
    r.render(cenaH, camF);
    r.setRenderTarget(antes);
    r.autoClear = limpa;
    r.setClearColor(corAntes, alfa);
    aquecido = true;
  }
  pipeline.antesDoFinal = pintar;

  return {
    /** O que o próximo desenho mostra; `null`: nada arde nem fumega. */
    mostrar(q: QuadroDaChama | null): void {
      agora = q;
      if (!q) { cola.visible = false; doPasse.uArQuente.value.x = 0; return; }
      cola.visible = true;
      const { campo } = q;
      if (tCalor.image.data !== campo.pixels) {
        tCalor.dispose();
        tCalor.image = { data: campo.pixels, width: campo.largura, height: campo.altura } as never;
        tCalor.needsUpdate = true;
      }
    },
    /** O campo andou: a textura sobe no próximo desenho. */
    calorMudou(): void {
      tCalor.needsUpdate = true;
    },
    /** Para os testes e a bancada. */
    conta: () => ({ nuvens: agora?.nuvens.length ?? 0, nuvensNaTela: agora ? desenhadas : 0, caixas: agora ? ardem : 0, caixa: [...caixa] }),
  };
}
