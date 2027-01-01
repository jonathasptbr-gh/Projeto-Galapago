/**
 * A CHAMA COM VOLUME (VF1). Cada pixel do quadro pequeno anda pelo ar em poucos passos, só entre a entrada e a saída das
 * colunas que ardem, e soma o fogo que atravessa: grosso e fino, frente e fundo saem do lugar, e não de uma figura virada para a câmera.
 *  1. `INTERVALO`: as caixas das colunas dizem, por pixel, onde o raio entra e onde sai (mistura MIN).
 *  2. `MARCHA`: os passos. A forma vem do mapa (`sim/chama_volume`) torcida por um ruído em três dimensões que sobe.
 */
import * as THREE from 'three';
import { CAMADAS, VOXEIS_POR_METRO } from './sim/chama_folhagem';
import { subirAte } from './subir_atributo';
import { quintico } from './sim/mapa/ruido';
import { CAMPOS_DA_CAIXA, MAX_CAIXAS, type MapaDoVolume } from './sim/chama_volume';

/** O passo do raio (m). */
const PASSO_M = 0.08;
const LADO = 32;
/** Ruído em três dimensões que se repete: R, G e B, três nuvens largas; A, uma fina, já torcida por elas. */
function ruido3d(): THREE.Data3DTexture {
  const N = LADO, h = (x: number, y: number, z: number, n: number, s: number): number => {
    const v = Math.sin((((x % n) + n) % n) * 127.1 + (((y % n) + n) % n) * 311.7 + (((z % n) + n) % n) * 74.7 + s * 19.3) * 43758.5453;
    return v - Math.floor(v);
  };
  const valor = (x: number, y: number, z: number, n: number, s: number): number => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = quintico(x - i), v = quintico(y - j), w = quintico(z - k);
    let soma = 0;
    for (let c = 0; c < 8; c++) { const a = c & 1, b = (c >> 1) & 1, d = c >> 2; soma += h(i + a, j + b, k + d, n, s) * (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w); }
    return soma;
  };
  const dados = new Uint8Array(N * N * N * 4), canais = [0, 1, 2, 3].map(() => new Float32Array(N * N * N));
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = z * N * N + y * N + x, p = [x / N, y / N, z / N], w = [0, 1, 2].map((s) => valor(p[0] * 4, p[1] * 4, p[2] * 4, 4, s) * 0.7 + valor(p[0] * 8, p[1] * 8, p[2] * 8, 8, s + 5) * 0.3);
    for (let s = 0; s < 3; s++) canais[s][o] = w[s];
    const q = p.map((v, k) => v + (w[k] - 0.5) * 0.3);
    canais[3][o] = valor(q[0] * 6, q[1] * 6, q[2] * 6, 6, 11) * 0.68 + valor(q[0] * 12, q[1] * 12, q[2] * 12, 12, 12) * 0.32;
  }
  canais.forEach((c, s) => {
    let a = Infinity, b = -Infinity;
    for (const v of c) { a = Math.min(a, v); b = Math.max(b, v); }
    c.forEach((v, i) => { dados[i * 4 + s] = ((v - a) / (b - a)) * 255; });
  });
  const t = new THREE.Data3DTexture(dados, N, N, N);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const VERTICE_INTERVALO = `
in vec4 iQ; in float iY;
uniform vec3 uOlho;
out highp vec3 vP;
flat out highp vec3 vDe, vAte;
void main() {
  vec3 p = vec3(iQ.x + position.x * iQ.z, mix(iQ.w, iY, position.y), iQ.y + position.z * iQ.z);
  vP = p - uOlho;
  vDe = vec3(iQ.x - iQ.z, iQ.w, iQ.y - iQ.z) - uOlho;
  vAte = vec3(iQ.x + iQ.z, iY, iQ.y + iQ.z) - uOlho;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

/** Só as faces de trás: a entrada do raio se conta, e não some quando a câmera está dentro da caixa. */
const PONTO_INTERVALO = `
uniform highp vec3 uFrente;
in highp vec3 vP;
flat in highp vec3 vDe, vAte;
layout(location = 0) out highp vec4 o;
void main() {
  highp vec3 d = mix(vP, vec3(1e-5), lessThan(abs(vP), vec3(1e-5))), e = min(vDe / d, vAte / d);
  highp float sai = dot(vP, uFrente);
  o = vec4(sai * clamp(max(e.x, max(e.y, e.z)), 0.0, 1.0), -sai, 0.0, 0.0);
}`;

export const MARCHA = `
precision highp float;
precision highp sampler2D;
precision highp sampler3D;
uniform sampler2D tI, tB, tC, tFumo, tFumoF, tProf, tM, tN;
uniform sampler3D t3, tF3;
uniform float uAlto;
uniform vec4 uMapa;      // da base ao mapa
uniform vec3 uOlho, uFrente, uLuz;
uniform vec2 uVento, uPasso;
uniform float uT, uYMapa, uTemCopa, uPasso0;
uniform vec4 uFundura;
in vec2 vU;
in vec4 vPerto, vLonge;
layout(location = 0) out vec4 oCor;
layout(location = 1) out vec4 oFundo;
const int N = 32;
const float CORPO = 14.0, VAPOR = 1.1; // quanto tapam, por metro
float sv(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
// O fogo num ponto: negativo fora, até 1 no miolo. \`alto\`: 0 no pé, 1 na ponta.
float cheio = 1.0; // no arbusto a chama é rala: a planta se vê no meio dela
float dobra = 0.0; // claro nas cristas, escuro entre elas
float vapor = 0.0; // o véu de fogo em volta do corpo: ralo, sobe mais alto e se desfia
bool tapada = false; // atrás da folha que se vê: ali a chama dela não passa por cima
float chao = 0.0, pula = 0.0; // o chão da última coluna lida e quanto ar há até o fogo dela (m)
float forma(vec3 p, out float alto) {
  float sobe = uT * 1.7;
  vec4 w = texture(t3, vec3(p.x, p.y * 0.55 - sobe * 0.55, p.z) / 3.6);
  float y = max(p.y - chao, 0.0);
  // O vento deita a língua, e a ventania não a tira da caixa dela.
  vec2 sopro = uVento * (y * 0.25 + y * y * 0.05), torto = (w.rg - 0.5) * (0.4 + 0.35 * min(y, 1.6)) - sopro / (1.0 + length(sopro));
  vec2 q = p.xz + torto, uv = q * uMapa.xy + uMapa.zw;
  vec4 m = textureLod(tM, uv, 0.0);
  chao = m.r + uYMapa;
  y = p.y - chao;
  float solto = m.b;
  // A beira do fogo é funda logo: devagar, o cordão viraria um rolo mole.
  m.b *= sv(0.02, 0.42, m.b);
  // Ar sem fogo: nem lê o resto, e o raio anda mais depressa.
  alto = vapor = 0.0;
  bool embaixo = m.b > 0.02 && y < m.g;
  // O arbusto só manda até a altura dele: a árvore que arde acima não muda.
  float moita = embaixo ? m.a : 0.0;
  cheio = 1.0 - 0.75 * moita;
  // A folhagem e a madeira deste ponto, e o chão delas: pouco tortas e quase nada levadas pelo vento, para a chama ficar presa ao que arde.
  vec2 uvP = (p.xz + (w.rg - 0.5) * 0.45 - 0.35 * uVento / (1.0 + length(uVento))) * uMapa.xy + uMapa.zw, v = vec2(0.0);
  vec4 c = uTemCopa > 0.5 ? textureLod(tN, uvP, 0.0) : vec4(0.0);
  float yP = y;
  if (c.g + c.b > 0.02) { yP = p.y - textureLod(tM, uvP, 0.0).r - uYMapa; v = textureLod(tF3, vec3(uvP, yP * uAlto), 0.0).rg; }
  bool planta = v.r * c.b > 0.01 || v.g * c.g > 0.01;
  pula = planta ? 0.0 : c.g + c.b > 0.02 ? 0.12 : max(0.0, m.b > 0.02 ? y - m.g : 0.3);
  if (!embaixo && !planta) return -0.5;
  // As línguas: picos largos que nascem, sobem e somem no lugar; entre eles o fogo é baixo, mas não acaba.
  // A chama baixa tem língua fina: larga como a da alta, leria como massa.
  float rasa = sv(1.5, 0.5, m.g) * (1.0 - m.a), fino = 1.0 + 0.7 * rasa + 1.6 * moita, noChao = embaixo ? rasa : 0.0;
  vec4 l = texture(t3, vec3(q.x * fino, uT * 0.55, q.y * fino) / 1.9 + vec3(0.37, 0.0, 0.11));
  float pico = sv(0.36 + 0.1 * noChao, 0.74 + 0.08 * noChao, mix(l.a, l.b * 0.6 + l.a * 0.4, sv(0.5, 1.5, m.g)));
  // A beira do fogo é falha: focos pegados e soltos, com vãos entre eles; o meio segue cheio.
  // No arbusto não há vãos, e alguma língua está sempre alta: o pequeno, sozinho, sumiria.
  m.b = max(0.0, m.b - 0.95 * (1.0 - m.a) * sv(1.0, 0.5, solto) * sv(0.62, 0.34, l.g * 0.7 + l.a * 0.3));
  pico = mix(pico, max(0.12 + 0.95 * sv(0.42, 0.64, l.a), 0.9 * sv(0.9, 1.0, m.a)), moita);
  pico *= 1.0 - 0.55 * rasa * sv(0.6, 0.3, w.g);
  // Poucas pontas altas sobre um fogo baixo: todas iguais, leriam como grumos.
  float H = m.g * (0.1 + 0.93 * pico * pico * mix(1.0, pico, rasa)) * (1.0 + 0.2 * rasa);
  // Fios em pé: finos de lado, compridos para cima, e correm para o alto.
  float n = texture(t3, vec3(q.x * fino, p.y * 0.2 - sobe * 0.5, q.y * fino) / 1.7 + w.brg * 0.16).a - 0.5;
  dobra = n * 0.9 + (w.b - 0.5) * 0.35 - 0.5 * rasa * (0.62 - pico * (0.55 + 0.9 * w.g));
  alto = y / H;
  // No alto a língua se parte: onde a nuvem que sobe é rala, abre um vão, e a ponta segue solta até sumir.
  float sobeN = clamp(alto, 0.0, 1.3), parte = sv(0.45, 1.0, alto) * sv(0.52, 0.34, w.b);
  float d = m.b * (1.02 - alto * (0.74 + 0.2 * rasa + 0.24 * alto)) - 0.14 + n * (0.5 + 1.5 * sobeN + 0.7 * m.a) * m.b - 0.55 * parte;
  d = min(d, (y + 0.12) * 5.0) - sv(0.7, 0.98, y / m.g); // A mais alta também acaba em ponta, e não no teto do mapa.
  if (!embaixo) d = -0.5;
  else {
    float av = y / (H * 1.45 + 0.15);
    vapor = sv(0.0, 0.55, solto * 1.35 * (1.0 - av * av) - 0.1 + (n * 1.7 + (w.a - 0.5) * 0.9) * (0.35 + 0.65 * min(av, 1.0)) * solto) * sv(-0.1, 0.15, y);
  }
  if (planta) {
    // A língua sai da folha e do galho e sobe; o sorteio dela diz até onde, e a ponta afina sozinha.
    // Acima da folha ela afina em fios, se parte e some.
    float parteP = sv(0.54, 0.34, w.b), solta = 1.34 - 0.8 * pico * c.b;
    float folha = c.b < 0.02 || tapada ? -0.5 : v.r - solta + n * (0.9 + 1.5 * (1.0 - v.r)) - 0.5 * sv(0.8, 0.4, v.r) * parteP;
    float ateOnde = 1.0 - sv(c.r, c.r + 0.9, yP), casca = c.g < 0.02 ? -0.5 : v.g * ateOnde * (0.5 + 0.5 * c.g) - 0.82 - 0.3 * sv(1.2, 3.0, yP) - 1.1 * c.b * sv(0.02, 0.2, v.r) + 0.5 * pico + n * (0.9 + 1.3 * (1.0 - v.g)) - 0.4 * sv(0.8, 0.4, v.g) * parteP;
    float e = max(folha, casca) * 0.85;
    vapor = max(vapor, 0.6 * sv(-0.3, 0.15, e + n * 0.3) * sv(0.05, 0.35, max(v.r * c.b, v.g * c.g)));
    if (e > d) { d = e; cheio = 1.0; dobra = dobra * 1.3 - 0.05; alto = clamp(1.0 - (folha > casca ? v.r : v.g), 0.0, 1.0); }
  }
  return d;
}
float fundoEm(float z) { vec4 q = vPerto + uFundura * z; return dot(q.xyz / q.w - uOlho, uFrente); }
vec3 cor(float t) { vec3 k = textureLod(tB, vec2(t, 0.5), 0.0).rgb; return k * k; }
void main() {
  oCor = oFundo = vec4(0.0);
  vec2 I = texelFetch(tI, ivec2(gl_FragCoord.xy), 0).rg;
  vec4 s = texelFetch(tFumo, ivec2(gl_FragCoord.xy), 0), sf = texelFetch(tFumoF, ivec2(gl_FragCoord.xy), 0);
  float nevoa = clamp(s.a, 0.0, 1.0), fundoS = sf.r / max(sf.a, 1e-3);
  vec3 a = vPerto.xyz / vPerto.w, b = vLonge.xyz / vLonge.w;
  float da = dot(a - uOlho, uFrente), db = dot(b - uOlho, uFrente);
  vec3 dir = (b - a) / (db - da);
  // Sobre o fogo ela é rala: cheia, sujaria o claro.
  float rala = 1.0 - 0.93 * sv(0.03, 0.3, textureLod(tC, (a + dir * (fundoS - da)).xz * uMapa.xy + uMapa.zw, 0.0).r);
  rala = mix(rala, 1.0, min(1.0, s.r * 4.0));
  nevoa *= rala;
  if (I.x > 900.0 && nevoa < 0.004) return;
  // O que veio da lista: a fumaça e, no calor (R), as fagulhas que ela leva.
  vec3 fumaca = cor(0.66) * 1.5 * s.r + s.b * mix(vec3(dot(uLuz, vec3(0.3, 0.59, 0.11))), uLuz, 0.17) + vec3(1.0, 0.24, 0.035) * sf.b;
  vec3 C = vec3(0.0), Cf = C;
  float A = 0.0, D = 0.0, Af = 0.0, Df = 0.0, somaF = 0.0, antes = 0.0, andou = 0.0;
  bool fumou = nevoa < 0.004;
  if (I.x < 900.0) {
    // O fim da cena: o mais fundo de quatro pontos do pixel largo; a camada corta rente depois.
    vec4 zs = vec4(textureLod(tProf, vU + uPasso * vec2(0.33, 0.33), 0.0).r, textureLod(tProf, vU + uPasso * vec2(-0.33, 0.33), 0.0).r, textureLod(tProf, vU + uPasso * vec2(0.33, -0.33), 0.0).r, textureLod(tProf, vU - uPasso * vec2(0.33, 0.33), 0.0).r);
    float cena = fundoEm(max(max(zs.x, zs.y), max(zs.z, zs.w))), cenaPerto = uTemCopa > 0.5 ? fundoEm(min(min(zs.x, zs.y), min(zs.z, zs.w))) : 0.0;
    float porM = length(dir), t = max(I.x, 1.2), fim = min(-I.y, cena + 0.3 / porM), passo = uPasso0 / porM, cresce = 1.0;
    // Iguais enquanto cabem no trecho; no trecho longo crescem, mais finos na frente, que é o que se vê.
    if (fim - t > passo * float(N)) cresce = 1.04;
    passo = max(passo, (fim - t) / 80.0);
    chao = (a + dir * (t - da)).y - 0.6;
    // Quatro começos num quadrado de dois por dois: a curva que amplia o quadro os soma, e vale por quatro vezes os passos.
    vec2 par = mod(floor(gl_FragCoord.xy), 2.0);
    t += passo * (par.x * 0.5 + abs(par.x - par.y) * 0.25 + 0.125);
    for (int i = 0; i < N; i++) {
      if (t > fim || A > 0.97) break;
      if (!fumou && t > fundoS) { Cf = C; Af = A; Df = D; fumou = true; }
      tapada = t * porM > cenaPerto * porM + 0.1;
      float alto, d = forma(a + dir * (t - da), alto), anda = d > -0.1 || vapor > 0.0 ? passo : max(passo * 1.5, 0.6 * pula / porM);
      float corpo = CORPO * cheio * sv(0.0, 0.4, d), ralo = VAPOR * vapor * (1.0 - sv(0.0, 0.2, d)), junto = corpo + ralo;
      if (junto + antes > 0.0) {
        // A média com o passo de antes: sem ela a entrada do raio deixaria curvas de nível.
        float k = (1.0 - exp(-0.5 * (junto + antes) * andou * porM)) * (1.0 - A) * sv(1.4, 4.0, t), h = clamp(alto, 0.0, 1.0);
        float calor = clamp(0.13 + 0.95 * max(d, 0.0) + dobra * 1.45 + 0.1 * (1.0 - 2.0 * h), 0.08, 0.76), so = ralo / max(junto, 1e-3);
        // O véu acende mais do que tapa: por ele se vê o que está atrás.
        C += k * mix(cor(calor), cor(0.27 - 0.1 * h), so); k *= 1.0 - 0.45 * so; A += k; D += k * t;
      }
      antes = junto; andou = anda;
      t += anda;
      passo *= cresce;
    }
  }
  // A fumaça entra no fundo dela, rala e morna diante do fogo que a ilumina: cinza cheio sobre o laranja daria um borrão rosado.
  if (nevoa >= 0.004) {
    if (!fumou) { Cf = C; Af = A; Df = D; }
    float atras = A - Af, k = 1.0 - 0.72 * sv(0.0, 0.5, atras), n = nevoa * k;
    somaF = (1.0 - Af) * n;
    C = Cf + (1.0 - Af) * fumaca * rala * k * mix(vec3(1.0), vec3(1.0, 0.55, 0.3), sv(0.0, 0.5, atras)) + (C - Cf) * (1.0 - n);
    D = Df + somaF * fundoS + (D - Df) * (1.0 - n);
    A = Af + somaF + atras * (1.0 - n);
  }
  oCor = vec4(C, A);
  oFundo = vec4(D, somaF, 0.0, A);
}`;

const CANTO = new THREE.Vector2(), CANTO2 = new THREE.Vector2(), CAIXA2 = new THREE.Box2(), CANTO3 = new THREE.Vector3(), CANTO4 = new THREE.Vector3(), CAIXA3 = new THREE.Box3(), LONGE = new THREE.Color(1000, 1000, 1000);

export function criarChamaVolume(U: Record<string, THREE.IUniform>, UC: Record<string, THREE.IUniform>) {
  const MAX = MAX_CAIXAS, cubo = new THREE.BoxGeometry(2, 1, 2).translate(0, 0.5, 0), geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', cubo.getAttribute('position'));
  geo.setIndex(cubo.getIndex());
  const Q = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage), Y = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iQ', Q);
  geo.setAttribute('iY', Y);
  const intervalo = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    name: 'chama-intervalo', glslVersion: THREE.GLSL3, uniforms: { uOlho: UC.uOlho, uFrente: UC.uFrente }, vertexShader: VERTICE_INTERVALO,
    fragmentShader: PONTO_INTERVALO, side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  }));
  intervalo.frustumCulled = false;
  const cenaI = new THREE.Scene();
  cenaI.add(intervalo);
  const alvoI = new THREE.WebGLRenderTarget(1, 1, { format: THREE.RGFormat, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const semFolha = new THREE.Data3DTexture(new Uint8Array(2), 1, 1, 1);
  semFolha.format = THREE.RGFormat;
  semFolha.needsUpdate = true;
  const UV = {
    tI: { value: alvoI.texture }, tB: U.tB, tC: U.tC, tFumo: { value: null as THREE.Texture | null }, tFumoF: { value: null as THREE.Texture | null }, tProf: UC.tProf, tM: { value: null as THREE.Texture | null }, tN: { value: null as THREE.Texture | null },
    t3: { value: ruido3d() }, tF3: { value: semFolha }, uAlto: { value: VOXEIS_POR_METRO / CAMADAS }, uPasso0: { value: PASSO_M }, uMapa: { value: new THREE.Vector4() }, uOlho: UC.uOlho, uFrente: UC.uFrente, uLuz: U.uLuz, uVento: U.uVento, uPasso: { value: new THREE.Vector2() }, uT: U.uT, uYMapa: { value: 0 }, uTemCopa: { value: 0 }, uFundura: UC.uFundura, uVolta: UC.uVolta, uCaixa: UC.uCaixa,
  };
  const quad = new THREE.BufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const marcha = new THREE.Mesh(quad, new THREE.RawShaderMaterial({
    name: 'chama-marcha', glslVersion: THREE.GLSL3, uniforms: UV, fragmentShader: MARCHA, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    vertexShader: 'precision highp float; uniform vec4 uCaixa; uniform mat4 uVolta; in vec3 position; out vec2 vU; out vec4 vPerto, vLonge; void main() { vec2 p = mix(uCaixa.xy, uCaixa.zw, position.xy); vU = p * 0.5 + 0.5; vPerto = uVolta * vec4(p, -1.0, 1.0); vLonge = uVolta * vec4(p, 1.0, 1.0); gl_Position = vec4(p, 0.0, 1.0); }',
  }));
  marcha.frustumCulled = false;
  const cenaM = new THREE.Scene();
  cenaM.add(marcha);
  /** Uma folha do mapa: a cópia em 16 bits e a textura, que sobe só o pedaço que mudou. */
  const folhaDe = (w: number, h: number) => {
    const dados = new Uint16Array(w * h * 4), nova = (): THREE.DataTexture => new THREE.DataTexture(dados, w, h, THREE.RGBAFormat, THREE.HalfFloatType), t = nova();
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    // Nunca se liga: só empresta os dados ao pedaço que sobe.
    const envio = nova();
    return {
      t, w, h,
      subir(r: THREE.WebGLRenderer, v: Float32Array, [x0, z0, x1, z1]: readonly number[]): void {
        if (x1 <= x0) return;
        for (let z = z0; z < z1; z++) for (let i = (z * w + x0) * 4, n = (z * w + x1) * 4; i < n; i++) dados[i] = v[i] === 0 ? 0 : THREE.DataUtils.toHalfFloat(v[i]);
        r.copyTextureToTexture(envio, t, CAIXA2.set(CANTO.set(x0, z0), CANTO2.set(x1, z1)), CANTO);
      },
      soltar: (): void => t.dispose(),
    };
  };
  let baixo: ReturnType<typeof folhaDe> | null = null, copa: ReturnType<typeof folhaDe> | null = null, tF3: THREE.Data3DTexture | null = null, envioF: THREE.Data3DTexture | null = null, de: MapaDoVolume | null = null, vez = -1;
  const volumeDe = ({ dados, W, H }: MapaDoVolume['folhagem']): THREE.Data3DTexture => {
    const t = new THREE.Data3DTexture(dados as never, W, H, CAMADAS);
    t.format = THREE.RGFormat;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    return t;
  };
  /** O mapa das árvores: inteiro quando a janela anda; senão, só o quadrado da que acaba de pegar. */
  const subirFolhagem = (r: THREE.WebGLRenderer, F: MapaDoVolume['folhagem']): void => {
    if (!F.dados.length) return;
    if (!tF3 || !envioF || tF3.image.data !== (F.dados as never)) {
      tF3?.dispose();
      tF3 = UV.tF3.value = volumeDe(F);
      envioF = volumeDe(F);
      F.inteiro = true;
    }
    if (F.inteiro) tF3.needsUpdate = true;
    else for (const [x, z, w, h] of F.mudou) r.copyTextureToTexture(envioF, tF3, CAIXA3.set(CANTO3.set(x, z, 0), CANTO4.set(x + w, z + h, CAMADAS)), CANTO3);
    F.inteiro = false;
    F.mudou.length = 0;
  };
  return {
    /** Sem fogo, atrás da tela de carga: compila os dois passes. */
    aquecer(r: THREE.WebGLRenderer, cam: THREE.Camera, para: THREE.WebGLRenderTarget): void {
      geo.instanceCount = 1;
      r.setRenderTarget(alvoI);
      r.render(cenaI, cam);
      r.setRenderTarget(para);
      r.render(cenaM, cam);
    },
    /** O mapa e as caixas à vista sobem para a GPU. */
    levar(r: THREE.WebGLRenderer, mapa: MapaDoVolume, caixas: Uint16Array, n: number, base: readonly [number, number, number]): void {
      if (!baixo || !copa || baixo.w !== mapa.largura || baixo.h !== mapa.altura) { baixo?.soltar(); copa?.soltar(); baixo = folhaDe(mapa.largura, mapa.altura); copa = folhaDe(mapa.largura, mapa.altura); de = null; }
      if (de !== mapa || vez !== mapa.vez) {
        // Quem perdeu um passo no meio, ou trocou de mapa, sobe tudo.
        const inteira = de !== mapa || mapa.vez !== vez + 1, pedaco = inteira ? [0, 0, mapa.largura, mapa.altura] : mapa.mudou;
        baixo.subir(r, mapa.baixo, pedaco);
        if (mapa.temCopa || UV.uTemCopa.value || inteira) copa.subir(r, mapa.copa, pedaco);
        de = mapa; vez = mapa.vez;
      }
      subirFolhagem(r, mapa.folhagem);
      UV.tM.value = baixo.t; UV.tN.value = copa.t;
      UV.uTemCopa.value = mapa.temCopa ? 1 : 0;
      UV.uMapa.value.set(1 / mapa.celulas, 1 / mapa.fileiras, (base[0] - mapa.origem[0]) / mapa.celulas, (base[2] - mapa.origem[1]) / mapa.fileiras);
      UV.uYMapa.value = mapa.yBase - base[1];
      const q = Q.array, y = Y.array;
      for (let i = 0; i < n; i++) {
        const p = caixas[i] * CAMPOS_DA_CAIXA, c = mapa.caixas;
        q[i * 4] = c[p] - base[0]; q[i * 4 + 1] = c[p + 1] - base[2]; q[i * 4 + 2] = c[p + 2]; q[i * 4 + 3] = c[p + 3] - base[1]; y[i] = c[p + 4] - base[1];
      }
      subirAte(Q, n);
      subirAte(Y, n);
    },
    /** `caixas`: quais das do mapa estão à vista, `n` delas. */
    pintar(r: THREE.WebGLRenderer, cam: THREE.Camera, mapa: MapaDoVolume | null, caixas: Uint16Array, n: number, base: readonly [number, number, number], fumo: THREE.WebGLRenderTarget, para: THREE.WebGLRenderTarget): void {
      geo.instanceCount = mapa ? n : 0;
      if (mapa) this.levar(r, mapa, caixas, n, base);
      if (alvoI.width !== para.width || alvoI.height !== para.height) alvoI.setSize(para.width, para.height);
      UV.uPasso.value.set(1 / para.width, 1 / para.height);
      [UV.tFumo.value, UV.tFumoF.value] = fumo.textures;
      const auto = r.autoClear;
      r.setRenderTarget(alvoI);
      r.setClearColor(LONGE, 1000);
      r.render(cenaI, cam);
      r.setClearColor(0, 0);
      r.setRenderTarget(para);
      r.render(cenaM, cam);
      r.autoClear = auto;
    },
  };
}
