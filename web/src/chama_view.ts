/**
 * O DESENHO DA CHAMA E DA FUMAÇA no Natural (VF1): uma chama líquida, feita de véus em pé que mostram trechos de um fluido só (`chama_fluida`).
 *
 * 1. **O quadro pequeno** (1/3 do lado da tela), entre a cena e o passe final. Duas chamadas com a mesma lista, em que cada instância é um
 *    pedaço de meia célula que arde, a língua de uma planta ou uma nuvem de fumaça: primeiro o leito, a base deitada no chão, sem emenda
 *    entre pedaços; por cima, os véus e as bolas da fumaça. Elas só somam calor e corpo: a cor e o volume são do `RESOLVE`, num passe
 *    seguinte. O processador diz onde arde (`sim/chama`, `sim/chama_planta`) e ordena os pedaços, de trás para a frente.
 * 2. **Por cima da tela** (`cenaPorCima`), depois do passe final, que amarelava o miolo claro: uma camada cola o quadro, apaga o que
 *    está atrás da cena pela profundidade dela, soma o clarão e acende o chão em volta pela cor que a cena já tem.
 */
import * as THREE from 'three';
import { VAGAS, VOLTA_DA_FAIXA, criarChamaFluida } from './chama_fluida';
import { aoVoltarContexto } from './contexto_gl';
import { glslHashSemSeno } from './glsl_comum';
import { LUZ_DOS_ELEMENTOS } from './luz_dos_elementos';
import { ruidoPeriodico } from './nuvens';
import type { Pipeline } from './render';
import { PORTE, VEU, linguaMaisAlta, topoDoVeu } from './sim/chama_altura';
import { DA_PLANTA } from './sim/chama_planta';
import { ALCANCE_DA_LUZ, BASE_A_VISTA, CAMPOS, type CampoDaChama, LADRILHOS, type Nuvem, nuvemEm, ordenarPorFundo } from './sim/chama';
import { FRAGMENTO_GRUMOS, LEITO_F, LEITO_V, NIVEIS_DOS_GRUMOS, VERTICE_GRUMOS } from './chama_grumos';
import { criarChamaGotas } from './chama_gotas';
import { criarChamaVolume } from './chama_volume';
import type { MapaDoVolume } from './sim/chama_volume';
import { subirAte } from './subir_atributo';

/** ENSAIO: que chama se desenha: `atual` (véus), `volume` (o raio percorre o fogo). */
const ensaio = (): string => (globalThis as { __chama?: string }).__chama ?? 'volume';

/** Pixels da tela por pixel do quadro pequeno, em cada lado. */
export const FATOR_DA_CHAMA = 3;
/** Pedaços e nuvens num quadro. */
export const MAX_PEDACOS = 1800;
/** Bolas por nuvem de fumaça; a alta, maior, tem uma a menos, e a rasteira, que se junta à do lado, duas. */
const BOLAS = 4;
/** Fagulhas que sobem com cada nuvem nova. */
const FAGULHAS = 3;
/** A inclinação do chão nunca chega aqui: abaixo disto a instância é uma nuvem, e o que falta é quantas bolas ela tem. */
const NUVEM = -8;

/**
 * Por nível: véus por pedaço, que parte deles fica e quanto cada um alarga. De longe, ou com fogo demais na tela, menos e mais largos: o
 * incêndio cheio tem véu atrás de véu, e o que sai não se nota. No último o pedaço é a célula inteira (`INTEIRA`).
 */
export const NIVEIS = [[1, 1, 1], [1, 0.84, 1.03], [1, 0.72, 1.06], [3, 0.78, 1.1]] as const;
/** O nível em que a lista traz um pedaço por célula, e não quatro. */
export const INTEIRA = 3;
/** Pixels por metro abaixo dos quais o nível seguinte basta. */
const PX_POR_METRO = [50, 22, 11] as const;
/** Células à vista acima das quais o nível seguinte entra. */
const CELULAS = [105, 225, 400] as const;
/** Quanto a medida tem de voltar para o nível voltar: na divisa ele não pisca. */
const VOLTA = 0.85;

/** O nível deste quadro, com o do anterior. */
export function nivelDaChama(antes: number, pxPorMetro: number, celulas: number): number {
  let n = 0;
  for (let i = 0; i < CELULAS.length; i++) {
    const k = antes > i ? VOLTA : 1;
    if (pxPorMetro < PX_POR_METRO[i] / k || celulas > CELULAS[i] * k) n = i + 1;
  }
  return n;
}

const g = (v: number): string => v.toFixed(3);
/** Até onde o véu se pinta de lado: dali para fora a beira já comeu o calor todo. */
const BEIRA_DO_VEU = 0.9;
/** O leito fica este tanto acima do chão (m), entre o capim já curto, e a cena à frente dele até esta folga (m) não o tapa. */
const ALTO_DO_LEITO = 0.08, FOLGA_DO_LEITO = 0.12;
const LADO_RUIDO = 128;
const LINGUA = PORTE.lingua;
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
/** Metros por volta do ruído que segura as falhas e a frente torta: o deslocamento da base entra nele sem emenda. */
const VOLTA_RUIDO = 16;

/** O que o leito e os véus leem do fogo. */
const DO_FOGO = `
in vec4 iA, iB, iC;
uniform sampler2D tR, tC;
uniform vec4 uGrade;   // da base local ao texel do calor
uniform vec2 uFase;    // da base local ao ruído do mundo
uniform vec2 uVento;
uniform vec3 uOlhar;   // do chão ao olho
uniform vec3 uNivel;   // véus por pedaço, parte que fica, largura
uniform float uLinguas; // por pedaço
uniform float uT;
${glslHashSemSeno('h1')}float sv(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float calorCru(vec2 p) { return textureLod(tC, p * uGrade.xy + uGrade.zw, 0.0).r; }
// A base: onde o capim ou o arbusto ainda arde de verdade. O tronco e a brasa do mato miúdo não a têm.
float baseEm(vec2 p) { return textureLod(tC, p * uGrade.xy + uGrade.zw, 0.0).g; }
// O calor num ponto: a frente entra torta pelo ruído, e há falhas por dentro que abrem e fecham devagar, até sobrar o resto.
float calorEm(vec2 p, float resto) {
  vec2 q = p / ${VOLTA_RUIDO.toFixed(1)} + uFase;
  vec4 n = textureLod(tR, q, 0.0);
  float falha = textureLod(tR, q * 2.0 + vec2(uT * 0.006, -uT * 0.004), 0.0).g;
  return calorCru(p + (n.rg - 0.5) * 2.1) * mix(resto, 1.0, sv(0.2, 0.34, falha));
}
// O claro se junta em trechos de um a dois metros, que passeiam.
float miolo(vec2 p) { return 0.78 + 0.5 * sv(0.42, 0.72, textureLod(tR, (p / 16.0 + uFase) * 1.0 + vec2(-uT * 0.008, uT * 0.005), 0.0).a); }
`;

const VERTICE = `${DO_FOGO}
out vec4 vP;           // posição na bola, girada e reta
out vec4 vD;           // calor (negativo: fumaça), sorteio, força, fundo
out float vI;          // idade da fumaça; na faísca, -1; no véu, -2; no véu de uma planta, -3
out float vH;          // altura do ponto acima do chão (m)
void some() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vP = vec4(0.0); vD = vec4(0.0); vI = 0.0; vH = 1.0; }

// O véu: altura da chama (m), calor, sorteio, quanto aparece, a faixa do fluido (0 miúda, 1 grande) e se é língua de planta, que se vê
// sozinha: essa pega uma fogueira inteira do fluido, e não um pedaço cortado. Ele mostra uma vaga da faixa, com a
// fumaça por cima, e fica em pé, um pouco virado para a câmera alta: de cima a chama em pé encurtaria.
void veu(vec3 pe, float alto, float calor, float sorte, float forca, float faixa, float sozinha) {
  vec3 dir = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), cima = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float vagas = mix(${VAGAS[0]}.0, ${VAGAS[1]}.0, faixa), y = (position.y * 0.5 + 0.5) * (fract(sorte * 17.0) < 0.62 ? ${g(VEU.chama)} : ${g(VEU.fumaca)}), todo = alto * ${g(1 / VEU.lingua)}, h = y * todo, x = position.x * ${g(BEIRA_DO_VEU)}, abre = faixa > 0.5 ? 0.85 : 1.2, meia = abre * ${VOLTA_DA_FAIXA.toFixed(1)} / vagas * uNivel.z;
  vec3 q = pe + dir * x * meia * todo + (vec3(0.0, 1.0, 0.0) + ${g(VEU.vira)} * cima) * h * ${g(VEU.reto)};
  q.xz += uVento * (h * 0.25 + h * h * 0.05);
  q.y -= 0.04;
  vec4 m = viewMatrix * vec4(q, 1.0);
  forca *= sv(1.4, 4.0, -m.z);
  if (forca < 0.02) { some(); return; }
  float vira = fract(sorte * 53.0) < 0.5 ? -1.0 : 1.0;
  vP = vec4(x, y, (sozinha > 0.5 ? (floor(sorte * vagas) + 0.5) / vagas : fract(sorte * 7.31)) + vira * x * abre / vagas, faixa);
  vD = vec4(calor, sorte, forca, -m.z);
  vI = sozinha > 0.5 ? -3.0 : -2.0;
  vH = h;
  gl_Position = projectionMatrix * m;
}

void main() {
  float k = position.z, forca = 1.0, calor, sorte, r;
  vec2 lado = vec2(1.0), eixo = vec2(1.0, 0.0);
  vec3 c;
  vI = -1.0;
  vH = 1.0;
  if (iB.w < ${NUVEM.toFixed(1)}) {
    // Uma nuvem: bolas em volta do centro, que se esticam no rumo em que ela anda. iA: centro e raio; iB: idade, sorteio, força, bolas.
    float bolas = ${NUVEM.toFixed(1)} - iB.w;
    if (k >= bolas) {
      // As fagulhas que sobem com a fumaça nova: cada uma nasce no fogo, sobe torta e se apaga. A rasteira não as tem.
      float j = k - bolas, z = h1(vec2(iB.y * 213.0, j)), g = uT * (0.28 + 0.3 * z) + z * 9.0, t = fract(g), gira = 6.28 * h1(vec2(iB.y * 77.0 + j, mod(floor(g), 512.0)));
      if (bolas < ${(BOLAS - 1.5).toFixed(1)} || j > ${(FAGULHAS - 0.5).toFixed(1)} || iB.x > 0.7) { some(); return; }
      c = iA.xyz + vec3(cos(gira) * (0.25 + 0.5 * t) + 0.14 * sin(t * 11.0 + gira), t * (1.6 + 1.8 * z) - 0.5, sin(gira) * (0.25 + 0.5 * t) + 0.14 * cos(t * 9.0 + gira)) + 0.6 * t * vec3(uVento.x, 0.0, uVento.y);
      r = 0.065 * (1.0 - 0.6 * t); calor = 0.9 - 0.4 * t; sorte = z;
      forca = sv(0.0, 0.08, t) * sv(1.0, 0.6, t) * sv(0.7, 0.4, iB.x); lado = vec2(0.7, 1.4);
      vec4 m = viewMatrix * vec4(c, 1.0);
      forca *= sv(1.4, 4.0, -m.z);
      vP = vec4(position.xy, position.xy * lado);
      vD = vec4(calor, sorte, forca, -m.z);
      m.xy += vP.zw * r;
      gl_Position = projectionMatrix * m;
      return;
    }
    float u = iB.x, s = iB.y, a = 6.2832 * (s + k * 0.27) + u * (s - 0.5) * 3.0, e = 0.3 + 0.4 * h1(vec2(s * 91.0, k));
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
  } else if (iB.w < -5.0) {
    // A língua de uma planta: iA o pé e a altura; iB.y o calor e iB.z o feitio; iC.y o sorteio.
    float s = iC.y, pulso = 0.5 + 0.5 * sin(uT * (1.2 + 1.5 * fract(s * 7.3)) + 6.28 * s);
    if (k < 0.5 && fract(s * 29.0) > uNivel.y) { some(); return; }
    // A do tronco vem um palmo para o lado da câmera: a casca não a corta ao meio.
    if (k < 0.5) { veu(iA.xyz + (iB.z > 0.5 && iB.z < 1.5 ? 0.36 * vec3(normalize(uOlhar.xz + 1e-4), 0.0).xzy : vec3(0.0)), iA.w * (0.85 + 0.2 * pulso), iB.y, s, sv(0.05, 0.3, iB.y), iB.z > 1.5 ? 1.0 : 0.0, 1.0); return; }
    // A faísca que sai dela e sobe torta.
    float u = uT * (0.35 + 0.3 * fract(s * 3.1)) + s * 9.0 + k * 0.37, t = fract(u), g = mod(floor(u), 512.0);
    if (k > 1.5 || h1(vec2(s * 331.0, g)) > 0.3 * iB.y) { some(); return; }
    c = iA.xyz + vec3(0.35 * sin(t * 7.0 + s * 40.0) + uVento.x * t, iA.w * 0.5 + t * (1.6 + 2.0 * fract(s * 5.0)), 0.35 * cos(t * 6.0 + s * 31.0) + uVento.y * t);
    r = 0.045 * (1.0 - t * t);
    calor = 0.72 - 0.35 * t; sorte = s; forca = sv(0.0, 0.1, t); lado = vec2(0.7, 1.5);
  } else {
    // iA: centro e altura da planta que arde; iB: lados e inclinação do chão; iC: ânimo, sorteio.
    // Véus de pé no chão, virados para a câmera: a chama é desenhada neles, e não feita de bolas.
    float semente = iC.y * 977.0, j = k + 1.0;
    #define S(i, n) h1(vec2(semente + (i) * 1.37, (n) + 0.5))
    if (k >= uNivel.x || S(47.0, j) > uNivel.y) { some(); return; }
    vec2 p = iA.xz + (vec2(S(41.0, j), S(42.0, j)) - 0.5) * iB.xy * 1.15;
    float qs = sv(0.1, 0.62, calorEm(p, 0.12)), sa = S(48.0, j), base = sv(${g(BASE_A_VISTA + 0.04)}, 0.32, baseEm(p));
    if (qs < 0.3 || base < 0.1 || S(46.0, j) > qs * 2.2 || S(43.0, j) > base * 1.6) { some(); return; }
    float porte = min(${g(PORTE.teto)}, ${g(PORTE.vezes)} * pow(max(iA.w, 1e-3), ${g(PORTE.exp)})), animo = mix(1.0, iC.x, 0.5 + 0.5 * sv(${g(PORTE.corpo[0])}, ${g(PORTE.corpo[1])}, iA.w));
    float pulso = 0.5 + 0.5 * sin(uT * (1.3 + 1.4 * S(49.0, j)) + 6.28 * S(50.0, j));
    float alt = max(${g(LINGUA.baixa)}, porte * (${g(LINGUA.sorte[0])} + ${g(LINGUA.sorte[1])} * sa * sa) * (${g(LINGUA.pulso[0])} + ${g(LINGUA.pulso[1])} * pulso) * (${g(LINGUA.calor[0])} + ${g(LINGUA.calor[1])} * qs) * mix(1.0, animo, ${g(LINGUA.animo)}));
    veu(vec3(p.x, iA.y + dot(p - iA.xz, iB.zw), p.y), alt, 0.6 + 0.4 * qs, S(44.0, j), base, j < 1.5 ? step(0.5, S(45.0, j)) * step(0.6, qs) : 0.0, 0.0);
    return;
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

/** O leito: o ladrilho inteiro deitado no chão. O calor é o dos quatro cantos, que o ladrilho do lado também lê. */
const VERTICE_LEITO = `${DO_FOGO}
out vec4 vL;           // o ponto no ruído do mundo, calor e borda
out vec2 vM;           // miolo e fundo
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vL = vec4(0.0);
  vM = vec2(0.0);
  if (iB.w < -5.0) return;
  float cz = mod(iC.z, ${LADRILHOS.toFixed(1)}), lado = uLinguas > 1.5 ? 1.0 : 0.5;
  vec2 p = (vec2((iC.z - cz) / ${LADRILHOS.toFixed(1)}, cz) - ${(LADRILHOS / 2).toFixed(1)}) * 0.5 + position.xy * lado, d = p - iA.xz;
  vec4 m = viewMatrix * vec4(p.x, iA.y + ${ALTO_DO_LEITO} + dot(d, iB.zw) + iC.w * d.x * d.y, p.y, 1.0);
  // Fora do que a lista traz não há ladrilho: a borda acaba antes, pelo calor cru.
  vL = vec4(p / ${VOLTA_RUIDO.toFixed(1)} + uFase, sv(0.12, 0.6, calorEm(p, 0.45)), sv(${BASE_A_VISTA.toFixed(2)}, 0.34, baseEm(p)) * sv(1.4, 4.0, -m.z));
  vM = vec2(miolo(p), -m.z);
  gl_Position = projectionMatrix * m;
}`;
const FRAGMENTO_LEITO = `
uniform sampler2D tR;
uniform float uT;
in vec4 vL;
in vec2 vM;
layout(location = 0) out vec4 oCor;
layout(location = 1) out vec4 oFundo;
void main() {
  oCor = oFundo = vec4(0.0);
  if (vL.w < 0.004) return;
  // Ferve no lugar, com veios que correm, e a beira se estende em línguas rasteiras. Mais escuro que a chama em pé, que aparece contra ele.
  vec2 w = texture(tR, vL.xy * 4.0 + vec2(uT * 0.016, uT * 0.011)).rg - 0.5;
  float n = texture(tR, vL.xy * 7.0 + w * 0.22 - vec2(uT * 0.019, uT * 0.031)).b - 0.5;
  float a = smoothstep(0.36, 0.86, vL.w * (0.55 + 0.5 * vL.z) + (n + w.x) * 0.7) * smoothstep(0.0, 0.2, vL.w) * 0.8;
  // O corpo do fogo (RESOLVE) o junta com o das línguas: daqui vem o vermelho e o laranja do pé.
  float h = 0.2 + 0.14 * vL.z * vM.x + n * 0.34;
  oCor = vec4(h * a, 0.5 * a, 0.0, a);
  oFundo = vec4((vM.y - ${FOLGA_DO_LEITO}) * a, 0.0, 0.0, a);
}`;

const FRAGMENTO = `
uniform sampler2D tR, tFluido, tFluidoAntes;
uniform float uFracao;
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
  if (vI < -1.5) {
    // O véu: um trecho do fluido. A beira come o calor, e não a cor: a chama do trecho do lado acaba em ponta, e não em corte reto.
    float y = vP.y, lado = abs(vP.x), solta = max(vP.w, step(vI, -2.5));
    vec2 uv = vec2(vP.z, min(mix(0.012, 0.03, vP.w) + y * 0.47, 0.496) + 0.5 * vP.w), d = mix(texture(tFluidoAntes, uv).rg, texture(tFluido, uv).rg, uFracao);
    // Quem enfraquece encolhe, e não fica transparente. O pé se abre do nada, mais devagar na folhagem, onde não há capim que o esconda.
    float n = texture(tR, vec2(vP.x * 0.16, y * 0.35 - uT * 0.05) + vD.y * 7.0).g - 0.5;
    bool alta = fract(vD.y * 17.0) >= 0.62;
    float quente = d.r * (0.6 + 0.5 * vD.x) * (1.12 - 0.5 * y) - 1.2 * smoothstep(alta ? 0.66 : 0.52, alta ? ${g(VEU.fumaca)} : ${g(VEU.chama)}, y + 0.2 * n) - 1.3 * smoothstep(0.5, 0.98, lado + 0.3 * n) - 0.55 * (1.0 - vD.z), fino = max(0.16, 2.2 * fwidth(quente));
    // Beira macia: quem desenha o contorno é o corpo já somado. Em volta da língua vai um corpo mole, que a liga à do lado.
    float pe = smoothstep(0.0, mix(0.07, 0.16, solta), y - 0.04 * solta - mix(0.22, 0.34, step(vI, -2.5)) * lado * lado + 0.12 * n);
    float a = smoothstep(0.0, 0.1 + fino, quente) * pe * 0.86;
    float corpo = (1.0 - smoothstep(0.1, 1.0, lado)) * (1.0 - smoothstep(0.08, 0.5, y + 0.1 * n)) * pe * (0.35 + 0.65 * vD.x) * vD.z;
    float f = smoothstep(0.03, 0.8, d.g) * (1.0 - smoothstep(0.35, 0.95, lado)) * smoothstep(0.2, 0.45, y) * (1.0 - smoothstep(0.5, ${g(VEU.fumaca)}, y)) * float(alta) * mix(0.1, 0.24, vP.w) * vD.z * (1.0 - a);
    if (a + f + corpo < 0.004) discard;
    float peso = max(a, 0.3 * corpo), cobre = peso + f;
    oCor = vec4(quente * a + 0.12 * corpo * (1.0 - a), corpo * 0.55 + a * 0.5, 0.17 * f, cobre);
    oFundo = vec4(vD.w * cobre, f, f * (0.05 + 0.13 * uNoite) * vD.x * exp(-3.5 * y), cobre);
    return;
  }
  float longe = dot(vP.xy, vP.xy);
  if (longe >= 1.0) return; // O canto do quadrado: nada a somar.
  if (vI >= 0.0) {
    // Fumaça: a bola entra torcida e comida pelo ruído, cada vez mais, até sobrar fiapo; clara do lado da luz.
    vec2 w = texture(tR, vP.xy * 0.12 + vD.y * 5.0).rg - 0.5;
    vec2 p = vP.xy + w * (0.5 + 1.3 * vI);
    float d = 1.0 - dot(p, p), fio = (texture(tR, p * vec2(0.14, 0.34) + vD.y * 3.0 - vec2(uT * 0.02, 0.0)).b - 0.5) * (0.35 + 0.65 * smoothstep(0.1, 0.5, vI)), m = texture(tR, vP.xy * 0.3 + w * 0.4 + vD.y - vec2(0.0, uT * 0.03)).a - 0.5;
    float borda = (1.0 - smoothstep(0.3, 0.9, longe + fio * 1.1 + m * 0.5)) * min(1.0, 5.0 - 5.0 * longe);
    // O corpo dela é a fumaça do fluido, que enrola e passa por dentro da bola enquanto ela anda.
    vec2 uv = vec2(vD.y + (vP.x + w.x * 0.6) * 0.13, 0.5 + 0.5 * (0.5 + 0.34 * (vP.y + w.y * 0.6)));
    float rolo = mix(texture(tFluidoAntes, uv).g, texture(tFluido, uv).g, uFracao);
    float f = mix(0.3, 1.0, smoothstep(0.02, 0.5, rolo)) * smoothstep(0.02, 0.85, d * 0.9 + (m * 0.9 + fio * 1.1) * (1.25 - 0.8 * d) - 0.35 * vI) * borda * vD.z;
    vec3 N = normalize(vec3(vP.zw + w * 0.9, sqrt(max(d, 0.0)) + 0.05));
    float l = clamp(dot(N, uSol) * 0.55 + 0.45 + m * 0.35, 0.0, 1.0), aceso = -vD.x - 0.01;
    float brilho = mix(0.05, 0.3, l) + 0.03 * l * uNoite;
    float brasa = aceso * (0.24 + 0.16 * uNoite) * (0.6 - 0.4 * vP.w) * (0.5 + 0.8 * (1.0 - l)) + vH * (0.07 + 0.3 * uNoite) * (1.15 - l) * (0.6 + 1.6 * max(0.0, m + 0.2));
    oCor = vec4(0.0, 0.0, brilho * f, f);
    oFundo = vec4(vD.w * f, f, brasa * f, f);
    return;
  }
  // A faísca: uma bola macia de beira irregular, quente no meio.
  float d = 1.0 - longe, n = texture(tR, vP.xy * 0.2 + vD.y * 7.0 + vec2(0.0, uT * 0.12)).g - 0.5;
  float a = smoothstep(0.0, 0.95, d + n * 1.1 * (1.15 - d)) * vD.z;
  oCor = vec4((vD.x * (0.64 + 0.44 * d) + n * 0.22 - 0.09 * vP.y) * a, 0.3 * a, 0.0, a);
  oFundo = vec4(vD.w * a, 0.0, 0.0, a);
}`;

/**
 * O CORPO DO FOGO: as línguas chegam aqui como calor somado, e não como figuras coladas. A cor, a beira e o relevo saem do todo: a crista
 * fica amarela, o vão entre duas chamas fica vermelho, e a de trás, mais escura que a da frente. É o que dá volume e junta uma na outra.
 * Entra: calor, corpo, brilho da fumaça e cobertura; fundo, fumaça e brasa dela. Sai o que a cola espera: cor e fundo.
 */
const RESOLVE = `precision highp float;
precision highp sampler2D;
uniform sampler2D tCalor, tFundo, tB;
uniform vec2 uPasso;
uniform vec3 uLuz;
in vec2 vU;
layout(location = 0) out vec4 oCor;
layout(location = 1) out vec4 oFundo;
// A altura do relevo: o calor da língua e, por baixo, o corpo que a liga às outras.
float relevo(vec4 c) { return c.r + 0.3 * (1.0 - exp(-1.2 * c.g)); }
void main() {
  vec4 c = texture(tCalor, vU), d = texture(tFundo, vU);
  oCor = oFundo = vec4(0.0);
  if (c.a < 0.004 && c.g < 0.004) return;
  // A meia distância dos quatro vizinhos tira o degrau do quadro pequeno.
  vec4 m = vec4(0.0);
  float perto = 0.0, largo = 0.0, fundo = d.r / max(d.a, 1e-3), atras = 0.0, soma = 1e-3;
  for (int i = 0; i < 4; i++) {
    vec2 e = i == 0 ? vec2(1.0, 0.3) : i == 1 ? vec2(-0.3, 1.0) : i == 2 ? vec2(-1.0, -0.3) : vec2(0.3, -1.0);
    vec4 b = texture(tCalor, vU + e * 1.25 * uPasso);
    m += b * 0.25;
    perto += relevo(b);
    vec2 g = vU + e.yx * 5.0 * uPasso;
    largo += relevo(texture(tCalor, g));
    vec4 v = texture(tFundo, g);
    atras += v.r; soma += v.a;
  }
  perto *= 0.25; largo *= 0.25;
  // O contorno sai mais mole que a cor: a camada o aperta já no pixel da tela, sem a escada do quadro pequeno.
  float beira = mix(c.r, m.r, 0.55);
  c = mix(c, m, 0.1);
  float h = relevo(c);
  float esq = relevo(texture(tCalor, vU - vec2(2.0, -1.0) * uPasso)), dir = relevo(texture(tCalor, vU + vec2(2.0, -1.0) * uPasso));
  // Crista e vão; lado de lá e de cá; frente e trás.
  float crista = (h - perto) * 0.5 + (h - largo) * 0.42, lado = clamp(esq - dir, -0.4, 0.4) * 0.22, frente = clamp(atras / soma - fundo, -1.5, 1.5) * 0.07;
  float fumo = min(d.g, c.a), cheio = 1.0 - exp(-1.2 * c.g);
  float a = smoothstep(0.02, 0.7, beira * 1.1 + 0.4 * cheio * cheio);
  // Dentro do corpo o vão ainda brilha: só a beira de fora chega ao vermelho escuro.
  float t = clamp(0.1 + 0.66 * h * h + 0.1 * h + 0.08 * cheio + crista + lado + frente * a, mix(0.15, 0.24, cheio), 0.8);
  vec3 k = texture(tB, vec2(t, 0.5)).rgb;
  float nevoa = clamp(fumo, 0.0, 1.0);
  vec3 fumaca = c.b * mix(vec3(dot(uLuz, vec3(0.3, 0.59, 0.11))), uLuz, 0.17) + vec3(1.0, 0.24, 0.035) * d.b;
  a *= 1.0 - 0.6 * nevoa;
  float todo = a + nevoa * (1.0 - a);
  oCor = vec4(k * k * a + fumaca * (1.0 - a), todo);
  oFundo = vec4(fundo * todo, nevoa * (1.0 - a), 0.0, todo);
}`;

/**
 * O clarão: a chama borrada (R) e a distância dela (G), num quadro de `FATOR_DO_CLARAO` vezes menos lado. É mancha larga e muda devagar:
 * contada uma vez ali, sai de cada pixel da tela.
 */
const FATOR_DO_CLARAO = 4;
/** ENSAIO: o tremor do ar quente: quanto desvia, o tamanho da onda (m) e a pressa com que sobe (m/s). */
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
uniform highp sampler2D tProf;
uniform sampler2D tF, tD, tCena, tC, tH;
uniform highp vec4 uFundura;   // quanto o ponto do mundo (homogêneo, a partir da base) anda por unidade de profundidade
uniform highp vec3 uOlho;
uniform vec3 uFrente;
uniform vec4 uGrade;
uniform vec2 uVeu;
uniform highp vec2 uPixel;
uniform float uClarao, uAcende, uToma, uMole;
uniform vec3 uArCor;   // a névoa da cena, com a exposição e o tom da tela
uniform vec2 uAr;
varying highp vec2 vU;
varying highp vec4 vQ;
// O quadro pequeno ampliado por uma curva suave: a média de dois pontos deixaria um degrau de três pixels em toda beira inclinada.
vec4 chamaEm(highp vec2 u) {
  highp vec2 t = u / uPixel - 0.5, i = floor(t), f = t - i, f2 = f * f, f3 = f2 * f;
  highp vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, g = w0 + w1;
  highp vec2 a = (i - 0.5 + w1 / g) * uPixel, b = (i + 1.5 + w3 / (1.0 - g)) * uPixel;
  // ENSAIO: entre o quadro e a metade dele somem os quatro começos do raio.
  float lod = 0.55 * uMole;
  return mix(mix(textureLod(tF, b, lod), textureLod(tF, vec2(a.x, b.y), lod), g.x), mix(textureLod(tF, vec2(b.x, a.y), lod), textureLod(tF, a, lod), g.x), g.y);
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
  float a = mix(smoothstep(0.06, mix(0.46, 0.84, uMole), f.a), smoothstep(0.02, 0.7, f.a), min(1.0, dF.y)) * smoothstep(-0.3 - 0.9 * dF.y, 0.15, fundo - dF.x);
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
  /** O que `listarChama` devolveu, a partir de `base`: a célula inteira ou em quatro, como o `nivel()` pede. */
  readonly pedacos: Float32Array;
  readonly nPedacos: number;
  readonly volume?: MapaDoVolume | null;
  /** Quantos deles são do chão; os outros são línguas de planta. */
  readonly noChao: number;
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
  const r = pipeline.renderer, nQuads = Math.max(BOLAS, 12, ...NIVEIS.map(([veus]) => veus));
  const geo = new THREE.InstancedBufferGeometry(), cantos = new Float32Array(nQuads * 12), indices = new Uint16Array(nQuads * 6);
  for (let k = 0; k < nQuads; k++) {
    [-1, -1, k, 1, -1, k, 1, 1, k, -1, 1, k].forEach((v, i) => { cantos[k * 12 + i] = v; });
    [0, 1, 2, 0, 2, 3].forEach((v, i) => { indices[k * 6 + i] = k * 4 + v; });
  }
  geo.setAttribute('position', new THREE.BufferAttribute(cantos, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  const inst = (nome: string): THREE.InstancedBufferAttribute => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PEDACOS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(nome, a);
    return a;
  };
  const A = inst('iA'), B = inst('iB'), C = inst('iC');
  const tCalor = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  tCalor.minFilter = tCalor.magFilter = THREE.LinearFilter;
  const fluido = criarChamaFluida(r);
  aoVoltarContexto(r, fluido.esquecer);
  const U = {
    tFluido: fluido.textura, tFluidoAntes: fluido.anterior, uFracao: fluido.fracao, tR: { value: texturaDoRuido() }, tB: { value: texturaDaBrasa() }, tC: { value: tCalor }, uGrade: { value: new THREE.Vector4() }, uFase: { value: new THREE.Vector2() },
    uVento: { value: new THREE.Vector2() }, uOlhar: { value: new THREE.Vector3(0, 1, 0) }, uNivel: { value: new THREE.Vector3(...NIVEIS[0]) }, uLinguas: { value: 1 }, uT: { value: 0 },
    uSol: { value: new THREE.Vector3(0, 1, 0) }, uLuz: { value: new THREE.Color(1, 1, 1) }, uNoite: LUZ_DOS_ELEMENTOS.uElNoite,
  };
  const mistura = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } as const;
  const grumos = new THREE.Mesh(geo, new THREE.ShaderMaterial({ name: 'chama-grumos', glslVersion: THREE.GLSL3, uniforms: U, vertexShader: VERTICE, fragmentShader: FRAGMENTO, ...mistura }));
  // O leito desce antes de todos: assim o ladrilho da frente não corta o pé da língua de trás. A lista é a mesma.
  const geoLeito = new THREE.InstancedBufferGeometry();
  geoLeito.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0], 3));
  geoLeito.setIndex([0, 1, 2, 0, 2, 3]);
  for (const nome of ['iA', 'iB', 'iC']) geoLeito.setAttribute(nome, geo.getAttribute(nome));
  const leito = new THREE.Mesh(geoLeito, new THREE.ShaderMaterial({ name: 'chama-leito', glslVersion: THREE.GLSL3, uniforms: U, vertexShader: VERTICE_LEITO, fragmentShader: FRAGMENTO_LEITO, ...mistura }));
  leito.renderOrder = -1;
  const daqui = [grumos.material, leito.material], deAntes = [new THREE.ShaderMaterial({ name: 'chama-antiga', glslVersion: THREE.GLSL3, uniforms: U, vertexShader: VERTICE_GRUMOS, fragmentShader: FRAGMENTO_GRUMOS, ...mistura }), new THREE.ShaderMaterial({ name: 'chama-antiga-leito', glslVersion: THREE.GLSL3, uniforms: U, vertexShader: LEITO_V, fragmentShader: LEITO_F, ...mistura })];
  grumos.frustumCulled = leito.frustumCulled = false;
  const cenaF = new THREE.Scene(), camF = new THREE.Camera();
  cenaF.add(leito, grumos);
  camF.matrixAutoUpdate = camF.matrixWorldAutoUpdate = false;

  let alvo: THREE.WebGLRenderTarget | null = null, cru: THREE.WebGLRenderTarget | null = null;
  const alvoH = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const doPasse = pipeline.uniforms, UC = {
    tProf: doPasse.tDepth, tCena: doPasse.tScene, uVeu: doPasse.uVeu,
    tF: { value: null as THREE.Texture | null }, tD: { value: null as THREE.Texture | null }, tH: { value: null as THREE.Texture | null }, tC: U.tC, uGrade: U.uGrade,
    uVolta: { value: new THREE.Matrix4() }, uFundura: { value: new THREE.Vector4() }, uOlho: { value: new THREE.Vector3() }, uFrente: { value: new THREE.Vector3() }, uPixel: { value: new THREE.Vector2() },
    uCaixa: { value: new THREE.Vector4(-1, -1, 1, 1) }, uClarao: { value: 0 }, uAcende: { value: 0 }, uToma: { value: 0 }, uMole: { value: 0 },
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
  const UR = { tCalor: { value: null as THREE.Texture | null }, tFundo: { value: null as THREE.Texture | null }, tB: U.tB, uPasso: { value: new THREE.Vector2() }, uLuz: U.uLuz, uCaixa: UC.uCaixa };
  const corpo = new THREE.Mesh(quad, new THREE.RawShaderMaterial({
    name: 'chama-corpo', glslVersion: THREE.GLSL3, uniforms: UR, fragmentShader: RESOLVE, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    // Só a parte da tela que o fogo toma.
    vertexShader: 'uniform vec4 uCaixa; in vec3 position; out vec2 vU; void main() { vec2 p = mix(uCaixa.xy, uCaixa.zw, position.xy); vU = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }',
  })), cenaR = new THREE.Scene();
  corpo.frustumCulled = false;
  cenaR.add(corpo);
  clarao.frustumCulled = false;
  const cenaH = new THREE.Scene();
  cenaH.add(clarao);
  cola.name = 'fogo:chama';
  cola.frustumCulled = false;
  cola.visible = false;
  cola.renderOrder = -10; // Embaixo do pontilhado do caminho.
  pipeline.cenaPorCima.add(cola);

  const fundo = new Float32Array(MAX_PEDACOS), ordem = new Uint32Array(MAX_PEDACOS), aVista: Nuvem[] = [], ondeNuvem = new Float32Array(MAX_PEDACOS * 5), nuvem = { x: 0, y: 0, z: 0, r: 0, idade: 0 };
  const PV = new THREE.Matrix4(), ponto = new THREE.Vector4(), corAntes = new THREE.Color(), olhar = new THREE.Vector3();
  const caixa = [1, 1, -1, -1];
  let agora: QuadroDaChama | null = null, nivel = 0, aquecido = false, desenhadas = 0;

  /** A caixa já é a tela inteira. */
  const toda = (): boolean => caixa[0] === -1 && caixa[1] === -1 && caixa[2] === 1 && caixa[3] === 1;
  const volume = criarChamaVolume(U, UC), gotas = criarChamaGotas(U);
  (globalThis as { __volume?: unknown }).__volume = { ...volume, grumos, leito, alvos: () => [alvo, cru], mapa: () => agora?.volume, conta: () => ({ instancias: geo.instanceCount, caixa: [...caixa], nivel }) };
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
    [UR.tCalor.value, UR.tFundo.value] = cru.textures;
    UR.uPasso.value.set(1 / lw, 1 / lh);
    alvoH.setSize(Math.ceil(lw / FATOR_DO_CLARAO), Math.ceil(lh / FATOR_DO_CLARAO));
    [UC.tF.value, UC.tD.value] = alvo.textures;
    UC.tH.value = alvoH.texture;
    UC.uPixel.value.set(1 / lw, 1 / lh);
    return alvo;
  };

  /** Junta os pedaços e as nuvens numa lista só, ordenada, e abre a `caixa` para o que se vê deles. */
  function encher(q: QuadroDaChama): void {
    const { pedacos: P, base } = q, vista = camF.matrixWorldInverse.elements, a = A.array, b = B.array, c = C.array;
    // A nuvem inteira fora da tela não entra: a rasteira cobre o chão em volta, e quase toda ela está ali.
    let nN = 0;
    for (const v of q.nuvens) {
      if (nN >= MAX_PEDACOS) break;
      nuvemEm(v, q.tempo, nuvem);
      const x = nuvem.x - base[0], y = nuvem.y - base[1], z = nuvem.z - base[2];
      if (foraDaTela(x, y, z, nuvem.r * 2.5)) continue;
      aVista[nN] = v;
      const p = nN++ * 5;
      ondeNuvem[p] = x; ondeNuvem[p + 1] = y; ondeNuvem[p + 2] = z; ondeNuvem[p + 3] = nuvem.r; ondeNuvem[p + 4] = nuvem.idade;
    }
    desenhadas = nN;
    // ENSAIO: no volume só as nuvens vão para a lista; os pedaços abrem a caixa.
    const soFumo = ensaio() !== 'atual' && ensaio() !== 'antiga', nP = Math.min(q.nPedacos, MAX_PEDACOS - nN), n = soFumo ? nN : nP + nN;
    const largo = NIVEIS[nivel][2];
    let planta = NaN, animo = NaN, lingua = 0;
    for (let i = 0; i < nP; i++) {
      const p = i * CAMPOS;
      fundo[i] = vista[2] * P[p] + vista[6] * P[p + 1] + vista[10] * P[p + 2];
      if (toda()) continue;
      // A margem é a do clarão e a da luz no chão de dia.
      abrir(P[p], P[p + 1] + 0.8, P[p + 2], 4.5);
      // O véu mais alto daqui, deitado pelo vento (a conta do vértice). Os pedaços da mesma célula vêm seguidos, com a mesma altura.
      const daPlanta = P[p + 6] === DA_PLANTA;
      if (daPlanta || P[p + 7] !== planta || P[p + 8] !== animo) { lingua = daPlanta ? 1.05 * P[p + 7] : linguaMaisAlta(P[p + 7], P[p + 8]); planta = daPlanta ? NaN : P[p + 7]; animo = P[p + 8]; }
      const h = topoDoVeu(lingua), leva = h * 0.25 + h * h * 0.05;
      abrir(P[p] + q.vento.x * leva, P[p + 1] + h * VEU.reto, P[p + 2] + q.vento.y * leva, h * VEU.reto * VEU.vira + lingua * VEU.largo * largo);
    }
    // De noite a luz no chão se vê até onde ela chega: cortada na margem do dia, faria uma linha reta.
    if (!q.campo.vazio && U.uNoite.value > 0.02) {
      const { caixa: [x0, z0, x1, z1], origem: [ox, oz] } = q.campo;
      for (const x of [x0, x1]) for (const z of [z0, z1]) abrir(x + ox - base[0], 0, z + oz - base[2], ALCANCE_DA_LUZ);
    }
    for (let i = 0; i < nN; i++) {
      const p = i * 5;
      fundo[nP + i] = vista[2] * ondeNuvem[p] + vista[6] * ondeNuvem[p + 1] + vista[10] * ondeNuvem[p + 2];
    }
    if (soFumo) for (let i = 0; i < nN; i++) fundo[i] = fundo[nP + i];
    ordenarPorFundo(fundo, n, ordem);
    for (let k = 0; k < n; k++) {
      const i = ordem[k] + (soFumo ? nP : 0), o = k * 4;
      if (i < nP) {
        const p = i * CAMPOS;
        a[o] = P[p]; a[o + 1] = P[p + 1]; a[o + 2] = P[p + 2]; a[o + 3] = P[p + 7];
        b[o] = P[p + 3]; b[o + 1] = P[p + 4]; b[o + 2] = P[p + 5]; b[o + 3] = P[p + 6];
        c[o] = P[p + 8]; c[o + 1] = P[p + 9]; c[o + 2] = P[p + 10]; c[o + 3] = P[p + 11];
        continue;
      }
      const v = aVista[i - nP], p = (i - nP) * 5, x = ondeNuvem[p], y = ondeNuvem[p + 1], z = ondeNuvem[p + 2], raio = ondeNuvem[p + 3], u = ondeNuvem[p + 4], sv = THREE.MathUtils.smoothstep;
      a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = raio;
      b[o] = u; b[o + 1] = v.semente; b[o + 3] = NUVEM - (v.rasteira ? BOLAS - 2 : v.dura ? BOLAS - 1 : BOLAS);
      b[o + 2] = 0.8 * sv(u, 0.02, 0.28) * Math.min(1, u / 0.05) * (1 - sv(u, 0.45, 1)) * Math.min(1, v.forca * 1.25) * v.densa * (v.rasteira ? 0.6 : 1);
      c[o] = v.y - base[1] - 0.5; c[o + 1] = v.vx; c[o + 2] = v.vy; c[o + 3] = v.vz;
      abrir(x, y, z, raio * 3);
    }
    subirAte(A, n);
    subirAte(B, n);
    subirAte(C, n);
    geo.instanceCount = geoLeito.instanceCount = n;
  }

  function pintar(camera: THREE.Camera, w: number, h: number): void {
    const q = agora;
    if (!q && aquecido) {
      if (!fluido.formado()) fluido.andar(0);
      return;
    }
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
      const fase = (v: number): number => ((v / VOLTA_RUIDO) % 1 + 1) % 1;
      U.uFase.value.set(fase(base[0]), fase(base[2]));
      U.uT.value = q.tempo % 2048;
      U.uVento.value.set(q.vento.x, q.vento.y);
      U.uLuz.value.copy(q.luz);
      U.uSol.value.copy(q.sol).transformDirection(camera.matrixWorldInverse);
      const noite = U.uNoite.value, treme = 0.94 + 0.06 * Math.sin(q.tempo * 7.3) * Math.sin(q.tempo * 4.1 + 1);
      UC.uClarao.value = (0.18 + 0.2 * noite) * treme;
      UC.uAcende.value = (0.4 + 21 * noite) * treme;
      UC.uToma.value = 1.9 * noite;
      if (q.nevoa instanceof THREE.Fog) porAr(q.nevoa);
      const px = (camera.projectionMatrix.elements[5] * h) / 2 / (camera.projectionMatrix.elements[11] < 0 ? Math.max(1, UC.uOlho.value.length()) : 1);
      uMetro.value = (px * UC.uPixel.value.y > 0 ? px / (h * UC.uPixel.value.y) : 30);
      // ENSAIO: o ar quente treme o que está atrás do fogo, no passe final.
      doPasse.tArQuente.value = alvoH.texture;
      doPasse.uArQuente.value.set(ensaio() === 'volume' ? (px * AR_QUENTE.desvio) / h : 0, h / (px * AR_QUENTE.onda), q.tempo * AR_QUENTE.sobe / AR_QUENTE.onda % 1024);
      const [veus] = NIVEIS[nivel], proximo = nivelDaChama(nivel, px, q.noChao / (nivel === INTEIRA ? 1 : 4) + (q.nPedacos - q.noChao) / 4);
      U.uNivel.value.fromArray(NIVEIS[nivel]);
      const antiga = ensaio() === 'antiga';
      [grumos.material, leito.material] = antiga ? deAntes : daqui;
      if (antiga) U.uNivel.value.fromArray(NIVEIS_DOS_GRUMOS[nivel]);
      U.uLinguas.value = nivel === INTEIRA ? 2 : 1;
      geo.setDrawRange(0, Math.max(BOLAS + FAGULHAS, antiga ? NIVEIS_DOS_GRUMOS[nivel][0] + NIVEIS_DOS_GRUMOS[nivel][1] : veus) * 6);
      encher(q);
      cola.visible = caixa[2] > caixa[0] && caixa[3] > caixa[1];
      UC.uCaixa.value.fromArray(caixa);
      // Vale do próximo quadro em diante: a lista deste veio no feitio do nível de agora.
      nivel = proximo;
      if (!cola.visible) { doPasse.uArQuente.value.x = 0; return; }
    } else {
      // No aquecimento: compila tudo e cria os alvos, sem fogo nenhum; a camada, fora da tela.
      geo.instanceCount = geoLeito.instanceCount = 1;
      UC.uCaixa.value.setScalar(3);
      cola.visible = true;
    }
    const antes = r.getRenderTarget(), alfa = r.getClearAlpha(), limpa = r.autoClear;
    r.getClearColor(corAntes);
    r.setClearColor(0, 0);
    r.autoClear = true;
    const emVolume = q?.volume && ensaio() !== 'atual' && ensaio() !== 'antiga';
    UC.uMole.value = emVolume ? 1 : 0;
    if (!emVolume) fluido.andar(q ? q.tempo : 0);
    const pronto = alvoDe(w, h);
    r.setRenderTarget(q && ensaio() === 'antiga' ? pronto : cru);
    r.render(cenaF, camF);
    if (emVolume && ensaio() === 'gotas') gotas.pintar(r, camF, q.volume!, q.base, q.tempo, q.vento, cru!, pronto);
    else if (emVolume) volume.pintar(r, camF, q.volume!, q.base, cru!, pronto);
    else if (!q || ensaio() !== 'antiga') {
      r.setRenderTarget(pronto);
      r.render(cenaR, camF);
    }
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
    nivel: () => nivel,
    /** O campo andou: a textura sobe no próximo desenho. */
    calorMudou(): void {
      tCalor.needsUpdate = true;
    },
    /** Para os testes e a bancada. */
    conta: () => ({ instancias: geo.instanceCount, nuvens: agora?.nuvens.length ?? 0, nuvensNaTela: agora ? desenhadas : 0, nivel, grumos: agora ? agora.nPedacos * NIVEIS[nivel][0] * NIVEIS[nivel][1] + desenhadas * BOLAS : 0, caixa: [...caixa] }),
  };
}
