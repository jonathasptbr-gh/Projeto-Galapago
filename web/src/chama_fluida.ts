/**
 * O FLUIDO DA CHAMA (VF1): um líquido de verdade, pequeno e um só para todo o fogo da tela. São duas faixas que dão a volta de lado, a do
 * fogo miúdo e a do fogo grande: o pé solta calor em manchas que vagueiam, o calor sobe, enrola, rasga e esfria em fumaça. Cada véu da
 * chama (`chama_view`) mostra um trecho diferente da faixa, e por isso o custo não cresce com o incêndio.
 *
 * Passo: levar a velocidade e pôr o empuxo; realçar os redemoinhos; tirar o que incha ou murcha (pressão); levar o calor e a fumaça.
 */
import * as THREE from 'three';

/** Células da velocidade e do calor, de lado e no alto das duas faixas juntas. */
const VEL = [192, 128] as const, COR = [384, 256] as const;
/** Largura da faixa por altura dela: o trecho de um véu guarda a proporção. */
export const VOLTA_DA_FAIXA = 3;
/** Fogueiras em cada faixa; o véu pega uma inteira. */
export const VAGAS = [10, 8] as const;
/** Passo fixo (s) e quantos cabem num quadro: no lento, o fogo desacelera em vez de estourar. */
const PASSO = 1 / 30, MAX_PASSOS = 2;
/** Passos até a chama nascer formada, e quantos por quadro: atrás da tela de carga, ou num piscar se o fogo já arde. */
const JA_FORMADA = 60, POR_QUADRO = 6;
/** Voltas da pressão: ela parte da do passo anterior, e poucas bastam. */
const VOLTAS = 6;

// Tudo em alturas de faixa por segundo. Cada faixa: y de 0 a 1, x de 0 a VOLTA_DA_FAIXA.
const COMUM = `precision highp float;
precision highp sampler2D;
in vec2 vU;
out vec4 o;
uniform sampler2D tV, tD, tP, tW;
uniform float uT, uDt;
const float L = ${VOLTA_DA_FAIXA.toFixed(1)};
/** O ar em volta do fogo já sobe junto: em ar parado a ponta viraria chapéu de cogumelo. */
const vec2 SOBE = vec2(0.0, 0.32);
const vec2 pV = vec2(1.0 / ${VEL[0]}.0, 1.0 / ${VEL[1]}.0), pD = vec2(1.0 / ${COR[0]}.0, 1.0 / ${COR[1]}.0);
const vec2 VAGAS = vec2(${VAGAS[0]}.0, ${VAGAS[1]}.0);
// A faixa (0 miúdo, 1 grande) e o lugar nela.
float faixa() { return step(0.5, vU.y); }
vec2 lugar() { return vec2(vU.x * L, fract(vU.y * 2.0)); }
// Do lugar na faixa à textura, sem vazar para a outra.
vec2 uvDe(vec2 p, float f, float meio) { return vec2(p.x / L, (clamp(p.y * 0.5, meio, 0.5 - meio)) + 0.5 * f); }
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// Ruído de valor que dá a volta em x a cada \`n\` células.
float rv(float x, float y, float n) {
  float i = floor(x), j = floor(y), a = fract(x), b = fract(y);
  a = a * a * (3.0 - 2.0 * a); b = b * b * (3.0 - 2.0 * b);
  float i0 = mod(i, n), i1 = mod(i + 1.0, n);
  return mix(mix(h1(vec2(i0, j)), h1(vec2(i1, j)), a), mix(h1(vec2(i0, j + 1.0)), h1(vec2(i1, j + 1.0)), a), b);
}
`;

const LEVA_V = `${COMUM}
void main() {
  float f = faixa();
  vec2 p = lugar(), v = texture(tV, vU).xy, q = p - uDt * (v + SOBE);
  vec2 n = texture(tV, uvDe(q, f, 0.5 * pV.y)).xy;
  vec2 d = texture(tD, vU).rg;
  // O quente sobe; a fumaça, já fria, ainda puxa um pouco. Um sopro torto e lento empurra de lado, mais no alto.
  n.y += uDt * (mix(7.5, 8.0, f) * d.r + 0.25 * d.g);
  float s = rv(p.x * mix(3.0, 2.0, f), uT * mix(1.1, 0.9, f) + p.y * 1.5 + 50.0 * f, L * mix(3.0, 2.0, f)) - 0.5;
  n.x += uDt * s * mix(4.6, 4.8, f) * smoothstep(0.0, 0.25, p.y);
  n *= exp(-uDt * (0.9 + 3.0 * smoothstep(0.75, 1.0, p.y)));
  n.y = q.y < 0.0 ? max(n.y, 0.0) : n.y;
  o = vec4(clamp(n, vec2(-3.0), vec2(3.0)), 0.0, 1.0);
}`;

const GIRO = `${COMUM}
void main() {
  float f = faixa(); vec2 p = lugar(), e = vec2(pV.x * L, pV.y * 2.0); float m = 0.5 * pV.y;
  float a = texture(tV, uvDe(p + vec2(e.x, 0.0), f, m)).y - texture(tV, uvDe(p - vec2(e.x, 0.0), f, m)).y;
  float b = texture(tV, uvDe(p + vec2(0.0, e.y), f, m)).x - texture(tV, uvDe(p - vec2(0.0, e.y), f, m)).x;
  o = vec4(0.5 * a / e.x - 0.5 * b / e.y, 0.0, 0.0, 1.0);
}`;

/** Realça o redemoinho que a grade miúda come e já conta quanto o campo incha, com a pressão do passo anterior ao lado. */
const REALCE = `${COMUM}
void main() {
  float f = faixa(); vec2 p = lugar(), e = vec2(pV.x * L, pV.y * 2.0); float m = 0.5 * pV.y;
  float c = texture(tW, vU).r;
  vec2 g = vec2(abs(texture(tW, uvDe(p + vec2(e.x, 0.0), f, m)).r) - abs(texture(tW, uvDe(p - vec2(e.x, 0.0), f, m)).r), abs(texture(tW, uvDe(p + vec2(0.0, e.y), f, m)).r) - abs(texture(tW, uvDe(p - vec2(0.0, e.y), f, m)).r));
  g /= length(g) + 1e-3;
  vec2 v = texture(tV, vU).xy + uDt * 0.085 * vec2(g.y, -g.x) * c;
  o = vec4(clamp(v, vec2(-3.0), vec2(3.0)), 0.0, 1.0);
}`;

const INCHA = `${COMUM}
void main() {
  float f = faixa(); vec2 p = lugar(), e = vec2(pV.x * L, pV.y * 2.0); float m = 0.5 * pV.y;
  float a = texture(tV, uvDe(p + vec2(e.x, 0.0), f, m)).x - texture(tV, uvDe(p - vec2(e.x, 0.0), f, m)).x;
  float cima = texture(tV, uvDe(p + vec2(0.0, e.y), f, m)).y, baixo = p.y - e.y < 0.0 ? 0.0 : texture(tV, uvDe(p - vec2(0.0, e.y), f, m)).y;
  // O gás que queima incha: o pé empurra para os lados antes de subir.
  float queima = texture(tD, vU).r * smoothstep(0.3, 0.0, p.y);
  o = vec4(texture(tP, vU).r * 0.9, 0.5 * a / e.x + 0.5 * (cima - baixo) / e.y - 0.35 * queima, 0.0, 1.0);
}`;

const PRESSAO = `${COMUM}
void main() {
  float f = faixa(); vec2 p = lugar(), e = vec2(pV.x * L, pV.y * 2.0), k = 1.0 / (e * e), c = texture(tP, vU).rg; float m = 0.5 * pV.y;
  float l = texture(tP, uvDe(p - vec2(e.x, 0.0), f, m)).r + texture(tP, uvDe(p + vec2(e.x, 0.0), f, m)).r;
  float b = texture(tP, uvDe(p - vec2(0.0, e.y), f, m)).r, a = p.y + e.y > 1.0 ? 0.0 : texture(tP, uvDe(p + vec2(0.0, e.y), f, m)).r;
  o = vec4((l * k.x + (a + b) * k.y - c.g) / (2.0 * (k.x + k.y)), c.g, 0.0, 1.0);
}`;

const SOLTA = `${COMUM}
void main() {
  float f = faixa(); vec2 p = lugar(), e = vec2(pV.x * L, pV.y * 2.0); float m = 0.5 * pV.y;
  vec2 g = vec2(texture(tP, uvDe(p + vec2(e.x, 0.0), f, m)).r - texture(tP, uvDe(p - vec2(e.x, 0.0), f, m)).r, (p.y + e.y > 1.0 ? 0.0 : texture(tP, uvDe(p + vec2(0.0, e.y), f, m)).r) - texture(tP, uvDe(p - vec2(0.0, e.y), f, m)).r);
  o = vec4(texture(tV, vU).xy - 0.5 * g / e, 0.0, 1.0);
}`;

/** O calor (R) e a fumaça (G). O pé acende em manchas que andam e pulsam; o calor cai em linha reta, o que dá ponta à chama. */
const LEVA_D = `${COMUM}
void main() {
  float f = faixa(); vec2 p = lugar(); float m = 0.5 * pD.y;
  vec2 v = texture(tV, vU).xy, meio = texture(tV, uvDe(p - 0.5 * uDt * v, f, 0.5 * pV.y)).xy, q = p - uDt * (meio + SOBE);
  vec2 d = texture(tD, uvDe(q, f, m)).rg;
  if (q.y > 1.0) d = vec2(0.0);
  // Uma fogueira por vaga: ela vagueia, pulsa e se parte em manchas.
  float n = mix(VAGAS.x, VAGAS.y, f), vaga = floor(p.x * n / L), larga = L / n, s = h1(vec2(vaga, 7.0 + 30.0 * f));
  float x = (fract(p.x * n / L) - 0.5) * larga + 0.05 * sin(uT * (0.9 + s) + 6.28 * s), pulso = 0.5 + 0.5 * sin(uT * (1.7 + 1.6 * s) + 20.0 * s);
  float b = rv(p.x * mix(16.0, 12.0, f), uT * 1.5 + 90.0 * f, L * mix(16.0, 12.0, f));
  float fonte = smoothstep(0.32, 0.62, (1.0 - abs(x) / (larga * (mix(0.46, 0.34, f) + 0.11 * pulso))) * 0.75 + (b - 0.5) * 0.6 + 0.14) * smoothstep(0.07, 0.015, p.y);
  // O ar entra aos pedaços: onde ele entra, o calor some antes, e a ponta rasga.
  // Entre duas vagas o fogo é baixo, mas não acaba: é o que liga uma língua à outra.
  fonte = max(fonte, 0.3 * smoothstep(0.25, 0.6, b) * smoothstep(0.07, 0.015, p.y));
  float ar = rv(p.x * 9.0, (p.y - uT * 0.9) * 6.0 + 40.0 * f, L * 9.0);
  float frio = mix(2.0, 1.8, f) * (0.2 + 1.5 * ar * ar + 1.0 * (1.0 - d.r)) * (1.0 + 2.5 * smoothstep(0.34, 0.6, p.y)), antes = d.r;
  d.r = max(0.0, d.r - uDt * frio);
  d.r = max(d.r, mix(d.r, 1.0, min(1.0, fonte * uDt * 16.0)));
  // O que esfria vira fumaça, que rareia devagar.
  d.g = (d.g + 1.5 * (antes - d.r > 0.0 ? antes - d.r : 0.0) * smoothstep(0.55, 0.1, antes)) * exp(-uDt * (0.55 + 2.5 * smoothstep(0.7, 1.0, p.y)));
  o = vec4(d, 0.0, 1.0);
}`;

export function criarChamaFluida(r: THREE.WebGLRenderer) {
  const par = ([w, h]: readonly [number, number], formato: THREE.PixelFormat): THREE.WebGLRenderTarget[] => [0, 1].map(() => new THREE.WebGLRenderTarget(w, h, {
    format: formato, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping,
  }));
  const V = par(VEL, THREE.RGFormat), P = par(VEL, THREE.RGFormat), D = par(COR, THREE.RGFormat), [W] = par(VEL, THREE.RedFormat);
  const U = { tV: { value: null as THREE.Texture | null }, tD: { value: null as THREE.Texture | null }, tP: { value: null as THREE.Texture | null }, tW: { value: W.texture as THREE.Texture | null }, uT: { value: 0 }, uDt: { value: PASSO } };
  const passe = (nome: string, fragmentShader: string): THREE.RawShaderMaterial => new THREE.RawShaderMaterial({
    name: `chama-fluida-${nome}`, glslVersion: THREE.GLSL3, uniforms: U, fragmentShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    vertexShader: 'in vec3 position; out highp vec2 vU; void main() { vU = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  });
  const levaV = passe('leva', LEVA_V), giro = passe('giro', GIRO), realce = passe('realce', REALCE), incha = passe('incha', INCHA), pressao = passe('pressao', PRESSAO), solta = passe('solta', SOLTA), levaD = passe('calor', LEVA_D);
  const malha = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), levaV), cena = new THREE.Scene(), camera = new THREE.Camera();
  malha.frustumCulled = false;
  cena.add(malha);
  const textura = { value: D[0].texture }, anterior = { value: D[1].texture }, fracao = { value: 1 };
  let antes = -1, sobra = 0, t = 0, corridos = 0;

  const pinta = (m: THREE.RawShaderMaterial, para: THREE.WebGLRenderTarget): void => {
    malha.material = m;
    r.setRenderTarget(para);
    r.render(cena, camera);
  };
  const troca = (par2: THREE.WebGLRenderTarget[], u: { value: THREE.Texture | null }): void => { par2.reverse(); u.value = par2[0].texture; };

  function passo(): void {
    U.uT.value = t = (t + PASSO) % 4096;
    U.tV.value = V[0].texture; U.tP.value = P[0].texture; U.tD.value = D[0].texture;
    pinta(levaV, V[1]); troca(V, U.tV);
    pinta(giro, W);
    pinta(realce, V[1]); troca(V, U.tV);
    pinta(incha, P[1]); troca(P, U.tP);
    for (let i = 0; i < VOLTAS; i++) { pinta(pressao, P[1]); troca(P, U.tP); }
    pinta(solta, V[1]); troca(V, U.tV);
    pinta(levaD, D[1]); troca(D, U.tD);
    textura.value = D[0].texture;
    anterior.value = D[1].texture;
  }

  return {
    /** O calor (R) e a fumaça (G): metade de baixo, o fogo miúdo; a de cima, o grande. */
    textura,
    /** O estado de um passo atrás e quanto do último já vale: o desenho mistura os dois, e o fogo não anda aos trancos. */
    anterior, fracao,
    /** A GPU devolveu as texturas vazias: o fluido se forma de novo. */
    esquecer(): void { corridos = 0; },
    formado: (): boolean => corridos >= JA_FORMADA,
    /** Anda até `tempo` (s). Até a chama estar formada, corre alguns passos por quadro. */
    andar(tempo: number): void {
      const guarda = r.getRenderTarget();
      if (corridos < JA_FORMADA) for (let i = 0; i < POR_QUADRO; i++, corridos++) passo();
      else {
        sobra = Math.min(sobra + Math.max(0, tempo - antes), MAX_PASSOS * PASSO);
        for (; sobra >= PASSO - 1e-4; sobra -= PASSO) passo();
      }
      fracao.value = Math.min(1, sobra / PASSO);
      antes = tempo;
      r.setRenderTarget(guarda);
    },
  };
}
