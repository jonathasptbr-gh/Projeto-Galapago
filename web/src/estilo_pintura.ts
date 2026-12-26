/**
 * AC11a — o estilo de pintura do modo Artístico (`?estilo2=pintura`;
 * `docs/guias/render.md#opção-de-imagem`). Parte do xBR (`estilo2.ts`): a mesma câmera
 * em degraus do Pixel 1/3, o mesmo alvo de 1/3 e a mesma ampliação xBR-lv2.
 * Entre os dois entra um passe **no alvo pequeno** (1/9 dos pixels da tela).
 *
 * Rodada 1 do operador (2026-12-16): **contorno acima de tudo**, menos
 * detalhe perdido e **paleta própria**. A ordem do passe:
 *
 * 1. **borda** — salto de profundidade (do lado da forma da frente) e salto
 *    de valor; na borda o texel fica o original (sem mancha) e ganha uma
 *    linha no tom mais fundo da paleta da forma (nunca preto);
 * 2. **dentro, simples** — Kuwahara (raio 2) só com texels da mesma
 *    superfície, e só longe da borda; a criatura (perto do foco, cor pouco
 *    saturada) fica sem mancha e sem paleta, com silhueta;
 * 3. **material** — pelo matiz e pela altura sobre o foco: chão, copa (o
 *    verde alto), tronco, água, cinza (rocha, lobo) e destaque (fruto, flor,
 *    fogo: o matiz forte que não é verde nem água);
 * 4. **paleta** — cada material tem uma rampa própria de 5 tons, bem
 *    separadas entre si (chão quente e amarelado, copa fria e esmeralda,
 *    água turquesa, tronco castanho, cinza azulado); o valor da cena, em
 *    degraus, escolhe o tom; o destaque guarda o matiz dele, mais saturado;
 * 5. **longe em faixas** — 3 faixas para a cor da bruma do jogo (que segue o
 *    dia e a noite) puxada para o verde-azulado; a bruma lisa do passe final
 *    sai.
 *
 * Nenhuma rampa tem vermelho e azul acima do verde (sem rosa nem magenta; o
 * teste confere). O xBR amplia o resultado. Custa um desenho a mais (2
 * triângulos) no alvo pequeno.
 */
import * as THREE from 'three';
import type { GanchoEstiloImagem, Pipeline } from './render';
import { ESTILO_PADRAO } from './estilo';
import { GanchoPixel, trocarUma } from './estilo_imagem';
import { fragmentoXbr } from './estilo2';
import type { ParamPintura } from './sim/estilo2';
import { clamp } from './sim/rng';
import type { EtapaGpu } from './teste_gpu';

/** A linha da bruma lisa no passe final (a pintura faz a dela, em faixas). */
export const LINHA_BRUMA = 'float bruma = smoothstep(uBrumaIni, uBrumaFim, prof) * uBrumaForca;';
/** A leitura do alvo pela xBR (`estilo2.ts`), trocada pela do alvo pintado. */
export const LEITURA_XBR = 'return texture2D(tScene, (e + vec2(dx, dy) + 0.5) / uResolution).rgb;';

/** A bruma do jogo de dia: a força do longe cresce e cai com ela. */
const BRUMA_REFERENCIA = ESTILO_PADRAO.pos.brumaForca;

type Cor = readonly [number, number, number];
type Rampa = readonly [Cor, Cor, Cor, Cor, Cor];

/**
 * As rampas da paleta, do tom mais fundo ao mais claro, em cor de tela (sRGB
 * aproximado). O tom mais fundo de cada uma é o da linha do contorno.
 */
export const PALETA: Readonly<Record<'chao' | 'copa' | 'tronco' | 'agua' | 'cinza', Rampa>> = {
  // Primeiro plano quente: sombra verde-azulada funda até o dourado.
  chao: [[0.05, 0.17, 0.19], [0.16, 0.36, 0.2], [0.42, 0.58, 0.18], [0.64, 0.72, 0.26], [0.9, 0.84, 0.46]],
  // Copa fria e esmeralda, mais funda que o chão: a massa separa do campo.
  copa: [[0.02, 0.11, 0.12], [0.05, 0.27, 0.2], [0.14, 0.46, 0.24], [0.42, 0.68, 0.28], [0.74, 0.86, 0.44]],
  tronco: [[0.08, 0.07, 0.06], [0.22, 0.15, 0.09], [0.4, 0.27, 0.14], [0.6, 0.44, 0.24], [0.8, 0.66, 0.42]],
  agua: [[0.03, 0.16, 0.24], [0.07, 0.34, 0.42], [0.2, 0.56, 0.6], [0.48, 0.78, 0.76], [0.8, 0.94, 0.88]],
  cinza: [[0.07, 0.08, 0.12], [0.21, 0.23, 0.29], [0.42, 0.44, 0.48], [0.64, 0.64, 0.62], [0.86, 0.84, 0.78]],
};

function glslRampa(nome: string, r: Rampa): string {
  const v = (c: Cor) => `vec3(${c.map((x) => x.toFixed(3)).join(', ')})`;
  return `vec3 ${nome}(int k) {
    if (k <= 0) return ${v(r[0])};
    if (k == 1) return ${v(r[1])};
    if (k == 2) return ${v(r[2])};
    if (k == 3) return ${v(r[3])};
    return ${v(r[4])};
  }`;
}

const VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/** O passe da pintura no alvo pequeno (cor linear, antes do tone mapping). */
export function fragmentoPintura(raio: number): string {
  const r = clamp(Math.round(raio), 1, 3);
  return `
  #define RAIO ${r}
  uniform sampler2D tScene;
  uniform sampler2D tDepth;
  uniform vec2 uResolution;
  uniform float uNear;
  uniform float uFar;
  uniform float uExposicao;
  uniform vec3 uBrumaCor;
  uniform float uBrumaForca;
  uniform float uBrumaIni;
  uniform float uBrumaFim;
  uniform vec3 uCamPos;
  uniform vec3 uCamDir;
  uniform vec3 uCamDireita;
  uniform vec3 uCamCima;
  uniform vec2 uMeiaTela;
  uniform float uFoco;
  uniform float uPinTons;
  uniform float uPinFrio;
  uniform float uPinQuente;
  uniform float uPinLonge;
  uniform float uPinBorda;
  uniform float uPinPaleta;
  varying vec2 vUv;

  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
  // Frio azul-esverdeado e quente dourado, com o mesmo brilho (luma 1): o
  // vermelho só desce na sombra, então nada vai para o rosa.
  const vec3 FRIO = vec3(0.62, 0.95, 1.55) / 0.9232;
  const vec3 QUENTE = vec3(1.22, 1.04, 0.62) / 1.0479;
  const vec3 LONGE = vec3(0.80, 1.0, 1.32) / 0.9806;

  ${glslRampa('rChao', PALETA.chao)}
  ${glslRampa('rCopa', PALETA.copa)}
  ${glslRampa('rTronco', PALETA.tronco)}
  ${glslRampa('rAgua', PALETA.agua)}
  ${glslRampa('rCinza', PALETA.cinza)}

  vec3 cena(vec2 t) {
    return texture2D(tScene, (t + 0.5) / uResolution).rgb;
  }
  float prof(vec2 t) {
    return uNear + texture2D(tDepth, (t + 0.5) / uResolution).x * (uFar - uNear);
  }
  // Cor de tela aproximada (raiz da linear com a exposição) e de volta.
  vec3 tela(vec3 c) {
    return sqrt(max(c * uExposicao, 0.0));
  }
  vec3 linear(vec3 p) {
    return p * p / max(uExposicao, 1e-3);
  }
  float valor(vec3 c) {
    return sqrt(max(dot(c, LUMA) * uExposicao, 0.0));
  }
  // Um quadrante do Kuwahara: média (rgb) e variância da cor de tela (a).
  // Só entram texels da mesma superfície (profundidade perto da do centro).
  vec4 quadrante(vec2 t, vec2 s, float p0) {
    vec3 soma = vec3(0.0);
    vec3 sp = vec3(0.0);
    vec3 sp2 = vec3(0.0);
    float n = 0.0;
    for (int i = 0; i <= RAIO; i++) {
      for (int j = 0; j <= RAIO; j++) {
        vec2 o = t + s * vec2(float(i), float(j));
        float w = step(abs(prof(o) - p0), 0.35);
        vec3 c = cena(o);
        vec3 cp = tela(c);
        soma += c * w;
        sp += cp * w;
        sp2 += cp * cp * w;
        n += w;
      }
    }
    // O centro sempre entra (i = j = 0): n >= 1.
    vec3 m = sp / n;
    vec3 var = sp2 / n - m * m;
    return vec4(soma / n, var.r + var.g + var.b + 0.02 / n);
  }

  vec3 mundo(vec2 t, float pp) {
    vec2 ndc = (t + 0.5) / uResolution * 2.0 - 1.0;
    return uCamPos + uCamDireita * (ndc.x * uMeiaTela.x) + uCamCima * (ndc.y * uMeiaTela.y) + uCamDir * pp;
  }
  // A criatura: a câmera a segue (o foco está no corpo). Perto do foco no
  // plano e de cor pouco saturada (o pelo cinza-castanho; a grama em volta
  // tem o corpo na mesma altura, mas é verde cheio).
  float criaturaEm(vec3 pm, vec3 foco, vec3 c) {
    vec3 dd = pm - foco;
    vec3 cp = tela(c);
    float verde = cp.g - max(cp.r, cp.b);
    return (length(dd.xz) < 1.0 && abs(dd.y) < 1.2 && verde < 0.06) ? 1.0 : 0.0;
  }

  void main() {
    vec2 t = floor(vUv * uResolution);
    float d = texture2D(tDepth, (t + 0.5) / uResolution).x;
    bool chao = d < 0.9999;
    float p = uNear + d * (uFar - uNear);
    vec3 c0 = cena(t);
    float v0 = valor(c0);

    // 1. Borda: a forma da frente (os vizinhos mais longe na média: o chão
    // inclinado tem laplaciano ~0) e o salto de valor (do lado escuro).
    float pE = prof(t + vec2(1.0, 0.0));
    float pW = prof(t - vec2(1.0, 0.0));
    float pN = prof(t + vec2(0.0, 1.0));
    float pS = prof(t - vec2(0.0, 1.0));
    float lap = 0.25 * (pE + pW + pN + pS) - p;
    float bordaProf = chao ? smoothstep(0.2, 0.55, lap) : 0.0;
    vec3 cE = cena(t + vec2(1.0, 0.0));
    vec3 cW = cena(t - vec2(1.0, 0.0));
    vec3 cN = cena(t + vec2(0.0, 1.0));
    vec3 cS = cena(t - vec2(0.0, 1.0));
    float vMax = max(max(valor(cE), valor(cW)), max(valor(cN), valor(cS)));
    // Altura sobre o foco (a criatura): o verde alto é copa; no chão baixo
    // (grama) o salto de valor de cada lâmina não vira borda.
    vec3 focoMundo = uCamPos + uCamDir * uFoco;
    vec3 pm = mundo(t, p);
    // A criatura fica sem mancha nem paleta e ganha contorno na silhueta.
    float criatura = chao ? criaturaEm(pm, focoMundo, c0) : 0.0;
    float vizCriatura = min(min(criaturaEm(mundo(t + vec2(1.0, 0.0), pE), focoMundo, cE), criaturaEm(mundo(t - vec2(1.0, 0.0), pW), focoMundo, cW)),
                            min(criaturaEm(mundo(t + vec2(0.0, 1.0), pN), focoMundo, cN), criaturaEm(mundo(t - vec2(0.0, 1.0), pS), focoMundo, cS)));
    float silhueta = criatura * (1.0 - vizCriatura);
    float alto = smoothstep(1.3, 2.6, pm.y - focoMundo.y);
    vec3 cp0g = tela(c0);
    float grama = (cp0g.g > max(cp0g.r, cp0g.b) ? 1.0 : 0.0) * (1.0 - alto);
    float bordaValor = smoothstep(0.16, 0.3, vMax - v0) * (1.0 - grama);
    float borda = max(max(bordaProf, 0.6 * bordaValor), silhueta);
    // Perto de um salto de profundidade (dos dois lados) não há mancha.
    float nitido = max(smoothstep(0.25, 0.6, abs(lap)), bordaValor);

    // 2. Dentro, simples.
    vec4 q0 = quadrante(t, vec2(-1.0, -1.0), p);
    vec4 q1 = quadrante(t, vec2(1.0, -1.0), p);
    vec4 q2 = quadrante(t, vec2(-1.0, 1.0), p);
    vec4 q3 = quadrante(t, vec2(1.0, 1.0), p);
    vec4 m = q0;
    if (q1.a < m.a) m = q1;
    if (q2.a < m.a) m = q2;
    if (q3.a < m.a) m = q3;
    float vViz = 0.25 * (valor(q0.rgb) + valor(q1.rgb) + valor(q2.rgb) + valor(q3.rgb));
    vec3 cp0 = tela(c0);
    vec3 cpm = tela(m.rgb);
    // O texel de matiz bem diferente da mancha (fruto, flor, olho) fica.
    float guarda = smoothstep(0.07, 0.13, length((cp0 - dot(cp0, LUMA)) - (cpm - dot(cpm, LUMA))));
    guarda = max(guarda, criatura);
    float fica = max(nitido, guarda);
    vec3 col = mix(m.rgb, c0, fica);

    // Perspectiva atmosférica: a faixa do longe (0, 1/3, 2/3, 1).
    float faixa = 0.0;
    if (chao) {
      float a = smoothstep(uBrumaIni, mix(uBrumaIni, uBrumaFim, 0.45), p);
      faixa = min(floor(a * 3.0 + 0.35), 3.0) / 3.0;
    }

    // 3. Poucos tons: o valor em degraus (da vizinhança, longe da borda).
    float v = valor(col);
    float vd = mix(v, vViz, 0.5 * (1.0 - fica));
    float vq = (floor(vd * uPinTons) + 0.5) / uPinTons;
    vq = vd < 0.5 / uPinTons ? vd : vq;
    vec3 quant = col * (vq * vq) / max(v * v, 1e-5);

    // 4. Material e paleta.
    vec3 cp = tela(col);
    float lp = dot(cp, LUMA);
    float croma = length(cp - lp);
    float verde = cp.g - max(cp.r, cp.b);
    float azul = cp.b - cp.r;
    // Água: azul de fato (a grama na sombra fria também puxa para o azul, mas fica abaixo do verde).
    bool agua = cp.b > 0.6 * cp.g && azul > 0.05 && lp > 0.1;
    // O degrau do tom: 5 na escala de valor que a cena usa.
    int k = int(clamp(floor(vd / 0.95 * 5.0), 0.0, 4.0));
    vec3 pal;
    int kFundo = 0;
    bool destaque = false;
    if (!chao) {
      pal = rAgua(k);
    } else if (croma < 0.045) {
      pal = rCinza(k);
    } else if (agua) {
      pal = rAgua(k);
    } else if (verde > 0.0) {
      pal = alto > 0.5 ? rCopa(k) : rChao(k);
    } else if (croma > 0.2 && verde < -0.04) {
      destaque = true;
      pal = cp;
    } else if (cp.r > cp.g && cp.g >= cp.b) {
      pal = rTronco(k);
    } else {
      pal = rChao(k);
    }
    vec3 colPal;
    if (destaque) {
      // Fruto, flor, fogo: o matiz dele, mais cheio, no valor do degrau.
      vec3 sat = max(mix(vec3(lp), cp, 1.35), 0.0);
      colPal = linear(sat) * (vq * vq) / max(dot(linear(sat), LUMA) * uExposicao, 1e-5);
    } else {
      // O brilho fica entre o do tom e o do degrau da cena (a noite continua escura).
      float vPal = sqrt(max(dot(pal * pal, LUMA), 0.0));
      // No quase-preto (noite) o brilho é o da cena: a paleta só dá o matiz.
      float vAlvo = mix(vq, vPal, 0.5 * smoothstep(0.04, 0.22, vq));
      colPal = linear(pal * vAlvo / max(vPal, 1e-3));
    }
    // O texel guardado (criatura, fruto, flor) não vai para a paleta do
    // material em volta: fica com a cor dele em degraus.
    col = mix(quant, colPal, uPinPaleta * (1.0 - 0.85 * guarda));

    // Sombra fria e luz dourada (por cima da paleta, mais leve).
    float vivo = smoothstep(0.04, 0.22, vq);
    float ws = (1.0 - smoothstep(0.2, 0.5, vq)) * vivo * (destaque ? 0.3 : 1.0);
    float wl = smoothstep(0.45, 0.85, vq);
    col = mix(col, col * FRIO, ws * uPinFrio);
    col = mix(col, col * QUENTE, wl * uPinQuente);

    // 5. Longe em faixas (a bruma do jogo, mais fria).
    if (chao) {
      float kL = faixa * uPinLonge * clamp(uBrumaForca / ${BRUMA_REFERENCIA.toFixed(2)}, 0.0, 1.5);
      float l = dot(col, LUMA);
      col = mix(col, vec3(l), 0.4 * kL);
      // O longe vai para camadas verde-azuladas (o brilho é o da bruma do
      // jogo, que segue o dia e a noite).
      vec3 brumaFria = uBrumaCor * LONGE;
      vec3 tealLin = linear(vec3(0.5, 0.72, 0.72));
      vec3 teal = tealLin * dot(brumaFria, LUMA) / dot(tealLin, LUMA);
      col = mix(col, mix(brumaFria, teal, 0.7 * uPinPaleta), 0.6 * kL);
    }

    // 1b. A linha do contorno: o tom mais fundo do material (a cor dela, nunca preto).
    vec3 fundo = destaque ? linear(cp * 0.35) : linear(mix(cp * 0.3, rCopa(0) * 0.8 + rChao(0) * 0.2, 0.6));
    if (!destaque) {
      if (agua) fundo = linear(rAgua(0));
      else if (croma < 0.045) fundo = linear(rCinza(0));
      else if (verde <= 0.0 && cp.r > cp.g) fundo = linear(rTronco(0));
    }
    col = mix(col, fundo, borda * uPinBorda);

    gl_FragColor = vec4(col, 1.0);
  }
`;
}

/** Passe final da pintura: o do xBR lendo o alvo pintado, sem a bruma lisa. */
export function fragmentoFinalPintura(base: string): string {
  let f = fragmentoXbr(base);
  f = trocarUma(f, LEITURA_XBR, 'return texture2D(tPintura, (e + vec2(dx, dy) + 0.5) / uResolution).rgb;');
  f = trocarUma(f, 'uniform vec2 uPixT;', 'uniform vec2 uPixT;\n        uniform sampler2D tPintura;');
  return trocarUma(f, LINHA_BRUMA, 'float bruma = 0.0;');
}

/**
 * O gancho da pintura: o do Pixel 1/3 (câmera em degraus) e, depois da cena,
 * o passe da pintura no alvo pequeno.
 */
export class GanchoPintura implements GanchoEstiloImagem {
  readonly material: THREE.ShaderMaterial;
  private readonly pixel: GanchoPixel;
  private readonly cena = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private alvoPintura: THREE.WebGLRenderTarget | null = null;
  /** `false` só na etapa `pintura` do TESTE DE GPU. */
  passeLigado = true;

  constructor(private readonly p: Pipeline, foco: THREE.Vector3, param: ParamPintura) {
    this.pixel = new GanchoPixel(p, foco, fragmentoFinalPintura);
    this.material = this.pixel.material;
    const u = p.uniforms;
    u.tPintura = { value: null };
    u.uPinTons = { value: param.tons };
    u.uPinFrio = { value: param.frio };
    u.uPinQuente = { value: param.quente };
    u.uPinLonge = { value: param.longe };
    u.uPinBorda = { value: param.borda };
    u.uPinPaleta = { value: param.paleta };
    const mat = new THREE.ShaderMaterial({
      uniforms: u,
      depthTest: false,
      depthWrite: false,
      vertexShader: VERT,
      fragmentShader: fragmentoPintura(param.raio),
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    this.cena.add(quad);
  }

  /** Troca os números na hora (o raio só vale ao recarregar: está no programa). */
  ajustar(param: Partial<ParamPintura>): void {
    const u = this.p.uniforms;
    if (param.tons !== undefined) u.uPinTons.value = param.tons;
    if (param.frio !== undefined) u.uPinFrio.value = param.frio;
    if (param.quente !== undefined) u.uPinQuente.value = param.quente;
    if (param.longe !== undefined) u.uPinLonge.value = param.longe;
    if (param.borda !== undefined) u.uPinBorda.value = param.borda;
    if (param.paleta !== undefined) u.uPinPaleta.value = param.paleta;
  }

  reiniciar(): void {
    this.pixel.reiniciar();
  }

  aoRedimensionar(alvo: THREE.WebGLRenderTarget): void {
    this.pixel.aoRedimensionar(alvo);
    this.alvoPintura?.dispose();
    const t = new THREE.WebGLRenderTarget(alvo.width, alvo.height, { depthBuffer: false, stencilBuffer: false });
    t.texture.colorSpace = alvo.texture.colorSpace;
    t.texture.minFilter = THREE.NearestFilter;
    t.texture.magFilter = THREE.NearestFilter;
    t.texture.generateMipmaps = false;
    this.alvoPintura = t;
    this.p.uniforms.tPintura.value = t.texture;
  }

  /** Ao sair do modo: solta só o alvo (voltar redimensiona e faz outro); os programas ficam prontos. */
  soltarAlvo(): void {
    this.alvoPintura?.dispose();
    this.alvoPintura = null;
    this.p.uniforms.tPintura.value = null;
  }

  antesDaCena(cena: THREE.Object3D, camera: THREE.Camera, alvo: THREE.WebGLRenderTarget): void {
    if (!this.alvoPintura || this.alvoPintura.width !== alvo.width || this.alvoPintura.height !== alvo.height) {
      this.aoRedimensionar(alvo);
    }
    this.pixel.antesDaCena(cena, camera, alvo);
  }

  depoisDaCena(camera: THREE.Camera): void {
    this.pixel.depoisDaCena(camera);
    if (!this.passeLigado) return;
    const r = this.p.renderer;
    r.setRenderTarget(this.alvoPintura);
    r.render(this.cena, this.camera);
  }
}

/**
 * TESTE DE GPU: com a pintura ligada, a etapa `pintura` tira só o passe dela
 * (o final continua lendo o último alvo pintado; o jogo está parado). Sem a
 * pintura, nenhuma etapa a mais.
 */
export function etapasPintura(p: Pipeline): EtapaGpu[] {
  const g = p.estiloImagem;
  if (!(g instanceof GanchoPintura)) return [];
  return [
    {
      id: 'pintura',
      rotulo: 'pintura do modo Artístico (passe em 1/3)',
      aplicar: () => {
        g.passeLigado = false;
        return () => {
          g.passeLigado = true;
        };
      },
    },
  ];
}
