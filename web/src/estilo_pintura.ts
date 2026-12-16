/**
 * AC11a — o estilo de pintura do modo Artístico (`?estilo2=pintura`;
 * `docs/ESTUDO-ARTISTICO.md`). Parte do xBR (`estilo2.ts`): a mesma câmera
 * em degraus do Pixel 1/3, o mesmo alvo de 1/3 e a mesma ampliação xBR-lv2.
 * Entre os dois entra um passe **no alvo pequeno** (1/9 dos pixels da tela)
 * que pinta a cena:
 *
 * 1. **manchas chapadas** — Kuwahara de 4 quadrantes (a média do quadrante de
 *    menor variância): a grama e a folhagem viram manchas arredondadas e a
 *    borda entre massas fica onde estava;
 * 2. **perspectiva atmosférica em faixas** — pela profundidade, o longe vai
 *    em 3 faixas para a cor da bruma (a do jogo, que segue o dia e a noite),
 *    um pouco mais fria, mais clara e menos saturada; a bruma lisa do passe
 *    final sai (ela é esta);
 * 3. **poucos tons** — o valor (claro-escuro) em degraus: cada forma fica com
 *    2–4 tons;
 * 4. **sombra colorida** — os degraus escuros puxam para azul-esverdeado frio
 *    e os claros para dourado, sem rosa nem magenta (o vermelho nunca sobe na
 *    sombra); a cor de base continua a da estação;
 * 5. **contorno de forma** — onde a forma está na frente de outra (salto de
 *    profundidade), um escurecido na cor dela, sem linha preta.
 *
 * O xBR amplia o resultado: os degraus de cor viram contornos lisos, como
 * recorte de guache. Névoa baixa, feixes e o acerto de cor do passe final
 * continuam os de sempre. Custa um desenho a mais (2 triângulos) no alvo
 * pequeno, com 4·(raio+1)² + 5 leituras por texel.
 */
import * as THREE from 'three';
import type { GanchoEstiloImagem, Pipeline } from './render';
import { GanchoPixel } from './estilo_imagem';
import { fragmentoXbr, trocarUma } from './estilo2';
import type { ParamPintura } from './sim/estilo2';
import type { EtapaGpu } from './teste_gpu';

/** A linha da bruma lisa no passe final (a pintura faz a dela, em faixas). */
export const LINHA_BRUMA = 'float bruma = smoothstep(uBrumaIni, uBrumaFim, prof) * uBrumaForca;';
/** A leitura do alvo pela xBR (`estilo2.ts`), trocada pela do alvo pintado. */
export const LEITURA_XBR = 'return texture2D(tScene, (e + vec2(dx, dy) + 0.5) / uResolution).rgb;';

/** A bruma do jogo de dia (`dados/estilo.json`, `pos.bruma_forca`): a força do longe cresce e cai com ela. */
const BRUMA_REFERENCIA = 0.08;

const VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/** O passe da pintura no alvo pequeno (cor linear, antes do tone mapping). */
export function fragmentoPintura(raio: number): string {
  const r = Math.max(1, Math.min(3, Math.round(raio)));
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
  uniform float uPinTons;
  uniform float uPinFrio;
  uniform float uPinQuente;
  uniform float uPinLonge;
  uniform float uPinBorda;
  varying vec2 vUv;

  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
  // Frio azul-esverdeado e quente dourado, com o mesmo brilho (luma 1): o
  // vermelho só desce na sombra, então nada vai para o rosa.
  const vec3 FRIO = vec3(0.62, 0.95, 1.55) / 0.9232;
  const vec3 QUENTE = vec3(1.22, 1.04, 0.62) / 1.0479;
  const vec3 LONGE = vec3(0.80, 1.0, 1.32) / 0.9806;

  vec3 cena(vec2 t) {
    return texture2D(tScene, (t + 0.5) / uResolution).rgb;
  }
  float prof(vec2 t) {
    return uNear + texture2D(tDepth, (t + 0.5) / uResolution).x * (uFar - uNear);
  }
  float valor(vec3 c) {
    return sqrt(max(dot(c, LUMA) * uExposicao, 0.0));
  }
  // Um quadrante do Kuwahara: média (rgb) e variância da cor perceptual (a).
  // Só entram texels da mesma superfície (profundidade perto da do centro):
  // a criatura, um fruto ou um bicho em cima da grama não se misturam com ela.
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
        vec3 cp = sqrt(max(c * uExposicao, 0.0));
        soma += c * w;
        sp += cp * w;
        sp2 += cp * cp * w;
        n += w;
      }
    }
    // O centro sempre entra (i = j = 0): n >= 1.
    vec3 m = sp / n;
    vec3 var = sp2 / n - m * m;
    // Poucos texels da superfície = média pouco confiável: pesa como variância.
    return vec4(soma / n, var.r + var.g + var.b + 0.02 / n);
  }

  void main() {
    vec2 t = floor(vUv * uResolution);
    float d = texture2D(tDepth, (t + 0.5) / uResolution).x;
    bool chao = d < 0.9999;
    float p = uNear + d * (uFar - uNear);
    // 1. Manchas chapadas.
    vec4 q0 = quadrante(t, vec2(-1.0, -1.0), p);
    vec4 q1 = quadrante(t, vec2(1.0, -1.0), p);
    vec4 q2 = quadrante(t, vec2(-1.0, 1.0), p);
    vec4 q3 = quadrante(t, vec2(1.0, 1.0), p);
    vec4 m = q0;
    if (q1.a < m.a) m = q1;
    if (q2.a < m.a) m = q2;
    if (q3.a < m.a) m = q3;
    vec3 col = m.rgb;
    // O degrau se decide pelo valor da vizinhança (média dos 4 quadrantes),
    // não do texel: a grama não pisca entre dois degraus.
    float vViz = 0.25 * (valor(q0.rgb) + valor(q1.rgb) + valor(q2.rgb) + valor(q3.rgb));
    // Destaque: o texel de matiz bem diferente da mancha (fruto, flor, olho,
    // a criatura cinza na grama verde) fica com a cor dele. Verde sobre verde
    // continua chapado.
    vec3 c0 = cena(t);
    vec3 cp0 = sqrt(max(c0 * uExposicao, 0.0));
    vec3 cpm = sqrt(max(col * uExposicao, 0.0));
    float guarda = smoothstep(0.07, 0.13, length((cp0 - dot(cp0, LUMA)) - (cpm - dot(cpm, LUMA))));
    col = mix(col, c0, guarda);

    // 5. Contorno: esta forma está na frente da vizinha.
    float borda = 0.0;
    if (chao) {
      float salto = max(max(prof(t + vec2(1.0, 0.0)), prof(t - vec2(1.0, 0.0))),
                        max(prof(t + vec2(0.0, 1.0)), prof(t - vec2(0.0, 1.0)))) - p;
      borda = smoothstep(0.3, 0.8, salto);
    }

    // 2. Perspectiva atmosférica em 3 faixas (a bruma do jogo, mais fria).
    if (chao) {
      // A tela vertical alcança só o começo da bruma: as faixas ocupam a
      // primeira metade dela (do foco até o topo da tela, na partida).
      float a = smoothstep(uBrumaIni, mix(uBrumaIni, uBrumaFim, 0.45), p);
      float faixa = min(floor(a * 3.0 + 0.35), 3.0) / 3.0;
      float k = faixa * uPinLonge * clamp(uBrumaForca / ${BRUMA_REFERENCIA.toFixed(2)}, 0.0, 1.5);
      float l = dot(col, LUMA);
      col = mix(col, vec3(l), 0.5 * k);
      col = mix(col, uBrumaCor * LONGE, 0.65 * k);
    }

    // 3. Poucos tons: o valor em degraus, o matiz fica.
    float v = valor(col);
    float vd = mix(v, vViz, 0.65 * (1.0 - guarda));
    float vq = (floor(vd * uPinTons) + 0.5) / uPinTons;
    // O primeiro degrau não levanta o quase-preto (noite): ali o valor fica.
    vq = vd < 0.5 / uPinTons ? vd : vq;
    col *= (vq * vq) / max(v * v, 1e-5);
    // Frio e saturação crescem com o valor: o escuro da noite não vira azul puro.
    float vivo = smoothstep(0.04, 0.22, vq);

    // 4. Sombra fria e saturada, luz dourada.
    float ws = (1.0 - smoothstep(0.2, 0.5, vq)) * vivo * (1.0 - 0.6 * guarda);
    float wl = smoothstep(0.45, 0.85, vq);
    col = mix(col, col * FRIO, ws * uPinFrio);
    float ls = dot(col, LUMA);
    // A sombra troca parte do matiz pelo frio (multiplicar só deixa o verde mais escuro).
    col = mix(col, ls * FRIO, 0.2 * ws * uPinFrio);
    col = max(mix(vec3(ls), col, 1.0 + 0.35 * ws * uPinFrio), 0.0);
    col = mix(col, col * QUENTE, wl * uPinQuente);

    col *= 1.0 - borda * uPinBorda;
    // Na borda a cor fica mais cheia (guache), não mais cinza.
    float lb = dot(col, LUMA);
    col = max(mix(vec3(lb), col, 1.0 + 0.4 * borda * uPinBorda), 0.0);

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
  }

  reiniciar(): void {
    this.pixel.reiniciar();
  }

  aoRedimensionar(alvo: THREE.WebGLRenderTarget): void {
    this.pixel.aoRedimensionar(alvo);
    this.alvoPintura?.dispose();
    const t = new THREE.WebGLRenderTarget(alvo.width, alvo.height, { depthBuffer: false, stencilBuffer: false });
    t.texture.minFilter = THREE.NearestFilter;
    t.texture.magFilter = THREE.NearestFilter;
    t.texture.generateMipmaps = false;
    this.alvoPintura = t;
    this.p.uniforms.tPintura.value = t.texture;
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
