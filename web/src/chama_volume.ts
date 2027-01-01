/**
 * ENSAIO: A CHAMA COM VOLUME DE VERDADE. Cada pixel do quadro pequeno anda pelo ar em poucos passos, só entre a entrada e a saída das
 * colunas que ardem, e soma o fogo que atravessa: grosso e fino, frente e fundo saem do lugar, e não de uma figura virada para a câmera.
 *  1. `INTERVALO`: as caixas das colunas dizem, por pixel, onde o raio entra e onde sai (mistura MIN).
 *  2. `MARCHA`: os passos. A forma vem do mapa (`sim/chama_volume`) torcida por um ruído em três dimensões que sobe.
 */
import * as THREE from 'three';
import { CAMADAS, VOXEIS_POR_METRO } from './sim/chama_folhagem';
import { CAMPOS_DA_CAIXA, type MapaDoVolume, POR_METRO } from './sim/chama_volume';

const LADO = 32;
/** Ruído em três dimensões que se repete: R, G e B, três nuvens largas; A, uma fina, já torcida por elas. */
function ruido3d(): THREE.Data3DTexture {
  const N = LADO, h = (x: number, y: number, z: number, n: number, s: number): number => {
    const v = Math.sin((((x % n) + n) % n) * 127.1 + (((y % n) + n) % n) * 311.7 + (((z % n) + n) % n) * 74.7 + s * 19.3) * 43758.5453;
    return v - Math.floor(v);
  };
  const macio = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  const valor = (x: number, y: number, z: number, n: number, s: number): number => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = macio(x - i), v = macio(y - j), w = macio(z - k);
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
uniform vec3 uFrente, uOlho;
out highp float vF;
void main() {
  vec3 p = vec3(iQ.x + position.x * iQ.z, mix(iQ.w, iY, position.y), iQ.y + position.z * iQ.z);
  vF = dot(p - uOlho, uFrente);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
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
uniform float uT, uYMapa, uTemCopa;
uniform vec4 uFundura;
in vec2 vU;
in vec4 vPerto, vLonge;
layout(location = 0) out vec4 oCor;
layout(location = 1) out vec4 oFundo;
const int N = 32;
const float CORPO = 14.0, VAPOR = 1.1; // quanto tapam, por metro
float sv(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
// O fogo num ponto: negativo fora, até 1 no miolo. \`alto\`: 0 no pé, 1 na ponta.
float dobra = 0.0; // claro nas cristas, escuro entre elas
float vapor = 0.0; // o véu de fogo em volta do corpo: ralo, sobe mais alto e se desfia
float chao = 0.0, pula = 0.0; // o chão da última coluna lida e quanto ar há até o fogo dela (m)
float forma(vec3 p, out float alto) {
  float sobe = uT * 1.7;
  vec4 w = texture(t3, vec3(p.x, p.y * 0.55 - sobe * 0.55, p.z) / 3.6);
  float y = max(p.y - chao, 0.0);
  vec2 torto = (w.rg - 0.5) * (0.4 + 0.35 * min(y, 1.6)) - uVento * (y * 0.25 + y * y * 0.05);
  vec2 q = p.xz + torto, uv = q * uMapa.xy + uMapa.zw;
  vec4 m = textureLod(tM, uv, 0.0);
  chao = m.r + uYMapa;
  y = p.y - chao;
  float solto = m.b;
  // A beira do fogo é funda logo: devagar, o cordão viraria um rolo mole.
  m.b *= sv(0.02, 0.42, m.b);
  // Ar sem fogo: nem lê o resto, e o raio anda mais depressa.
  alto = vapor = 0.0;
  bool embaixo = m.b > 0.02 && y < m.g * 2.7;
  vec4 c = uTemCopa > 0.5 ? textureLod(tN, uv, 0.0) : vec4(0.0);
  // A folhagem e a madeira deste ponto: pouco torta e pouco levada pelo vento, para a chama ficar presa ao que arde.
  vec2 v = c.g + c.b > 0.02 ? textureLod(tF3, vec3((p.xz + (w.rg - 0.5) * 0.45 - uVento * 0.22) * uMapa.xy + uMapa.zw, y * uAlto), 0.0).rg : vec2(0.0);
  bool planta = v.r * c.b > 0.01 || v.g * c.g > 0.01;
  pula = planta ? 0.0 : c.g + c.b > 0.02 ? 0.12 : max(0.0, m.b > 0.02 ? y - m.g * 2.7 : 0.3);
  if (!embaixo && !planta) return -0.5;
  // As línguas: picos largos que nascem, sobem e somem no lugar; entre eles o fogo é baixo, mas não acaba.
  vec4 l = texture(t3, vec3(q.x, uT * 0.55, q.y) / 1.9 + vec3(0.37, 0.0, 0.11));
  float pico = sv(0.36, 0.74, l.b * 0.6 + l.a * 0.4);
  // A beira do fogo é falha: focos pegados e soltos, com vãos entre eles; o meio segue cheio.
  m.b = max(0.0, m.b - 0.95 * sv(1.0, 0.5, solto) * sv(0.62, 0.34, l.g * 0.7 + l.a * 0.3));
  float H = m.g * (0.26 + 2.5 * pico * pico);
  // Fios em pé: finos de lado, compridos para cima, e correm para o alto.
  float n = texture(t3, vec3(q.x, p.y * 0.2 - sobe * 0.5, q.y) / 1.7 + w.brg * 0.16).a - 0.5;
  dobra = n * 0.9 + (w.b - 0.5) * 0.35;
  alto = y / H;
  // No alto a língua se parte: onde a nuvem que sobe é rala, abre um vão, e a ponta segue solta até sumir.
  float sobeN = clamp(alto, 0.0, 1.3), parte = sv(0.45, 1.0, alto) * sv(0.52, 0.34, w.b);
  float d = m.b * (1.02 - alto * (0.62 + 0.24 * alto)) - 0.14 + n * (0.5 + 1.5 * sobeN) * m.b - 0.55 * parte;
  d = min(d, (y + 0.12) * 5.0) - sv(1.9, 2.65, y / m.g); // A mais alta também acaba em ponta, e não no teto do mapa.
  if (!embaixo) d = -0.5;
  else {
    float av = y / (H * 1.45 + 0.25);
    vapor = sv(0.0, 0.55, solto * 1.35 * (1.0 - av * av) - 0.1 + (n * 1.7 + (w.a - 0.5) * 0.9) * (0.35 + 0.65 * min(av, 1.0)) * solto) * sv(-0.1, 0.15, y);
  }
  if (planta) {
    // A língua sai da folha e do galho e sobe; o sorteio dela diz até onde, e a ponta afina sozinha.
    // Acima da folha ela afina em fios, se parte e some.
    float parteP = sv(0.54, 0.34, w.b), solta = 1.0 - 0.55 * pico * c.b;
    float folha = c.b < 0.02 ? -0.5 : v.r - solta + n * (0.9 + 1.5 * (1.0 - v.r)) - 0.5 * sv(0.8, 0.4, v.r) * parteP;
    float ateOnde = 1.0 - sv(c.r, c.r + 0.9, y), casca = c.g < 0.02 ? -0.5 : v.g * ateOnde * (0.5 + 0.5 * c.g) - 0.74 + 0.45 * pico + n * (0.9 + 1.3 * (1.0 - v.g)) - 0.4 * sv(0.8, 0.4, v.g) * parteP;
    float e = max(folha, casca) * 0.85;
    vapor = max(vapor, 0.6 * sv(-0.3, 0.15, e + n * 0.3) * sv(0.05, 0.35, max(v.r * c.b, v.g * c.g)));
    if (e > d) { d = e; dobra = dobra * 1.3 - 0.05; alto = clamp(1.0 - (folha > casca ? v.r : v.g), 0.0, 1.0); }
  }
  return d;
}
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
  vec3 C = vec3(0.0);
  float A = 0.0, D = 0.0, somaF = 0.0, antes = 0.0, andou = 0.0;
  bool fumou = nevoa < 0.004;
  if (I.x < 900.0) {
    // O fim da cena: o mais fundo de quatro pontos do pixel largo; a camada corta rente depois.
    float z = max(max(textureLod(tProf, vU + uPasso * vec2(0.33, 0.33), 0.0).r, textureLod(tProf, vU + uPasso * vec2(-0.33, 0.33), 0.0).r), max(textureLod(tProf, vU + uPasso * vec2(0.33, -0.33), 0.0).r, textureLod(tProf, vU - uPasso * vec2(0.33, 0.33), 0.0).r));
    vec4 q = vPerto + uFundura * z;
    float cena = dot(q.xyz / q.w - uOlho, uFrente);
    float porM = length(dir), t = max(I.x, 1.2), fim = min(-I.y, cena + 0.3 / porM), passo = 0.08 / porM, cresce = 1.0;
    // Iguais enquanto cabem no trecho; no trecho longo crescem, mais finos na frente, que é o que se vê.
    if (fim - t > passo * float(N)) cresce = 1.04;
    passo = max(passo, (fim - t) / 80.0);
    chao = (a + dir * (t - da)).y - 0.6;
    // Quatro começos num quadrado de dois por dois: a curva que amplia o quadro os soma, e vale por quatro vezes os passos.
    vec2 par = mod(floor(gl_FragCoord.xy), 2.0);
    t += passo * (par.x * 0.5 + abs(par.x - par.y) * 0.25 + 0.125);
    for (int i = 0; i < N; i++) {
      if (t > fim || A > 0.97) break;
      if (!fumou && t > fundoS) { C += (1.0 - A) * fumaca * rala; somaF = (1.0 - A) * nevoa; A += somaF; D += somaF * fundoS; fumou = true; }
      float alto, d = forma(a + dir * (t - da), alto), anda = d > -0.1 || vapor > 0.0 ? passo : max(passo * 1.5, 0.6 * pula / porM);
      float corpo = CORPO * sv(0.0, 0.58, d), ralo = VAPOR * vapor * (1.0 - sv(0.0, 0.2, d)), junto = corpo + ralo;
      if (junto + antes > 0.0) {
        // A média com o passo de antes: sem ela a entrada do raio deixaria curvas de nível.
        float k = (1.0 - exp(-0.5 * (junto + antes) * andou * porM)) * (1.0 - A) * sv(1.4, 4.0, t), h = clamp(alto, 0.0, 1.0);
        float calor = clamp(0.13 + 1.15 * max(d, 0.0) + dobra * 1.15 + 0.1 * (1.0 - 2.0 * h), 0.08, 0.76), so = ralo / max(junto, 1e-3);
        // O véu acende mais do que tapa: por ele se vê o que está atrás.
        C += k * mix(cor(calor), cor(0.27 - 0.1 * h), so); k *= 1.0 - 0.45 * so; A += k; D += k * t;
      }
      antes = junto; andou = anda;
      t += anda;
      passo *= cresce;
    }
  }
  if (!fumou) { float k = (1.0 - A) * nevoa; C += fumaca * (1.0 - A) * rala; somaF = k; A += k; D += k * fundoS; }
  oCor = vec4(C, A);
  oFundo = vec4(D, somaF, 0.0, A);
}`;

export function criarChamaVolume(U: Record<string, THREE.IUniform>, UC: Record<string, THREE.IUniform>) {
  const MAX = 900, cubo = new THREE.BoxGeometry(2, 1, 2).translate(0, 0.5, 0), geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', cubo.getAttribute('position'));
  geo.setIndex(cubo.getIndex());
  const Q = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage), Y = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iQ', Q);
  geo.setAttribute('iY', Y);
  const intervalo = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    name: 'chama-intervalo', glslVersion: THREE.GLSL3, uniforms: { uOlho: UC.uOlho, uFrente: UC.uFrente }, vertexShader: VERTICE_INTERVALO,
    fragmentShader: 'in highp float vF; layout(location = 0) out highp vec4 o; void main() { o = vec4(vF, -vF, 0.0, 0.0); }',
    side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  }));
  intervalo.frustumCulled = false;
  const cenaI = new THREE.Scene();
  cenaI.add(intervalo);
  const alvoI = new THREE.WebGLRenderTarget(1, 1, { format: THREE.RGFormat, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const semFolha = new THREE.Data3DTexture(new Uint8Array(2), 1, 1, 1);
  semFolha.format = THREE.RGFormat;
  semFolha.needsUpdate = true;
  let tF3: THREE.Data3DTexture | null = null, de: object | null = null, vezF = -1;
  let tM: THREE.DataTexture | null = null, tN: THREE.DataTexture | null = null, vez = -1;
  const UV = {
    tI: { value: alvoI.texture }, tB: U.tB, tC: U.tC, tFumo: { value: null as THREE.Texture | null }, tFumoF: { value: null as THREE.Texture | null }, tProf: UC.tProf, tM: { value: null as THREE.Texture | null }, tN: { value: null as THREE.Texture | null },
    t3: { value: ruido3d() }, tF3: { value: semFolha }, uAlto: { value: VOXEIS_POR_METRO / CAMADAS }, uMapa: { value: new THREE.Vector4() }, uOlho: UC.uOlho, uFrente: UC.uFrente, uLuz: U.uLuz, uVento: U.uVento, uPasso: { value: new THREE.Vector2() }, uT: U.uT, uYMapa: { value: 0 }, uTemCopa: { value: 0 }, uFundura: UC.uFundura, uVolta: UC.uVolta, uCaixa: UC.uCaixa,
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
  const meia = (v: Float32Array): Uint16Array => { const u = new Uint16Array(v.length); for (let i = 0; i < v.length; i++) if (v[i]) u[i] = THREE.DataUtils.toHalfFloat(v[i]); return u; };
  const folha = (w: number, h: number): THREE.DataTexture => {
    const t = new THREE.DataTexture(new Uint16Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    return t;
  };
  return {
    material: marcha.material, uniforms: UV, alvoI, meia,
    pintar(r: THREE.WebGLRenderer, cam: THREE.Camera, mapa: MapaDoVolume, base: readonly [number, number, number], fumo: THREE.WebGLRenderTarget, para: THREE.WebGLRenderTarget): void {
      if (!tM || !tN || tM.image.width !== mapa.largura || tM.image.height !== mapa.altura) { tM?.dispose(); tN?.dispose(); tM = folha(mapa.largura, mapa.altura); tN = folha(mapa.largura, mapa.altura); vez = -1; }
      if (vez !== mapa.vez) {
        vez = mapa.vez;
        tM.image.data = meia(mapa.baixo) as never; tM.needsUpdate = true;
        if (mapa.temCopa || UV.uTemCopa.value) { tN.image.data = meia(mapa.copa) as never; tN.needsUpdate = true; }
      }
      if (mapa.temCopa && (de !== mapa.folhagem || vezF !== mapa.folhagem.vez)) {
        const { folhagem: F } = mapa;
        if (!tF3 || de !== F) {
          tF3?.dispose();
          tF3 = new THREE.Data3DTexture(F.dados as never, F.W, F.H, CAMADAS);
          tF3.format = THREE.RGFormat;
          tF3.minFilter = tF3.magFilter = THREE.LinearFilter;
          UV.tF3.value = tF3;
        }
        de = F; vezF = F.vez; tF3.needsUpdate = true;
      }
      UV.tM.value = tM; UV.tN.value = tN;
      UV.uTemCopa.value = mapa.temCopa ? 1 : 0;
      UV.uMapa.value.set(1 / mapa.celulas, 1 / mapa.fileiras, (base[0] - mapa.origem[0]) / mapa.celulas, (base[2] - mapa.origem[1]) / mapa.fileiras);
      UV.uYMapa.value = mapa.yBase - base[1];
      const n = Math.min(MAX, mapa.nCaixas), q = Q.array, y = Y.array;
      for (let i = 0; i < n; i++) {
        const p = i * CAMPOS_DA_CAIXA, c = mapa.caixas;
        q[i * 4] = c[p] - base[0]; q[i * 4 + 1] = c[p + 1] - base[2]; q[i * 4 + 2] = c[p + 2]; q[i * 4 + 3] = c[p + 3] - base[1]; y[i] = c[p + 4] - base[1];
      }
      Q.needsUpdate = Y.needsUpdate = true;
      geo.instanceCount = n;
      if (alvoI.width !== para.width || alvoI.height !== para.height) alvoI.setSize(para.width, para.height);
      UV.uPasso.value.set(1 / para.width, 1 / para.height);
      [UV.tFumo.value, UV.tFumoF.value] = fumo.textures;
      const auto = r.autoClear;
      r.setRenderTarget(alvoI);
      r.setClearColor(new THREE.Color(1000, 1000, 1000), 1000);
      r.render(cenaI, cam);
      r.setClearColor(0, 0);
      r.setRenderTarget(para);
      r.render(cenaM, cam);
      r.autoClear = auto;
    },
  };
}
void POR_METRO;
