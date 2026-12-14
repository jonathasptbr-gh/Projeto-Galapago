/**
 * ESTUDO PX — estilo de imagem (protótipo atrás de parâmetro de URL).
 *
 * Só existe com `?estilo=` no link; sem ele `instalarEstiloImagem` devolve
 * `null`, o `Pipeline` fica sem gancho e o quadro é o de sempre. Estudo, não
 * implementação definitiva: ver `docs/ESTUDO-PX-ESTILO.md`.
 *
 * - `pixel3` / `pixel4`: a cena num alvo de 1/3 ou 1/4 da resolução do perfil,
 *   ampliado sem suavização (cada texel vira um bloco). A câmera é travada na
 *   grade de texels (o desenho não "escorrega" meio pixel por quadro, que é o
 *   que faz a grama recortada cintilar) e o resto da posição volta como
 *   deslocamento inteiro na tela final, para o movimento não andar aos saltos.
 *   Sem FXAA e sem tilt-shift (desfoque em cima de pixel vira borrão); os
 *   feixes continuam, no passe em meia resolução do alvo pequeno.
 * - `pintura`: a cena em 1/2 da resolução + filtro de Kuwahara generalizado
 *   (8 setores, pesos polinomiais, Kyprianidis 2011) sobre a imagem menor,
 *   depois ampliada com suavização. Sem FXAA (o filtro já assenta as bordas).
 * - `pinturaleve`: a mesma ideia com o Kuwahara clássico (4 quadrantes de 3×3,
 *   25 leituras e quase nenhuma conta) — a alternativa barata.
 * - `meia`: controle do estudo — só a resolução de `pintura`, sem o filtro.
 *
 * Opções combináveis (também só no link): `&paleta=1` quantiza a cor (6 níveis
 * por canal) com pontilhado Bayer 4×4 preso ao mundo; `&alfa=a2c` liga MSAA 4×
 * no alvo pequeno e alpha-to-coverage nos materiais com recorte por alfa;
 * `&alfa=0.5` (número) troca o limiar do recorte desses materiais.
 */
import * as THREE from 'three';
import type { GanchoEstiloImagem, Pipeline } from './render';

export type NomeEstiloImagem = 'pixel3' | 'pixel4' | 'pintura' | 'pinturaleve' | 'meia';

export interface OpcoesEstiloImagem {
  nome: NomeEstiloImagem;
  paleta: boolean;
  /** `null` = recorte como está; `'a2c'` = alpha-to-coverage; número = novo limiar. */
  alfa: 'a2c' | number | null;
  /** Câmera travada na grade de texels (padrão); `&trava=0` solta, para comparar a cintilação. */
  trava: boolean;
}

/** Lê `?estilo=` (e `&paleta=`, `&alfa=`). Sem estilo conhecido: `null`. Pura, testada. */
export function estiloImagemPedido(busca: string): OpcoesEstiloImagem | null {
  const p = new URLSearchParams(busca);
  const nome = p.get('estilo');
  if (nome !== 'pixel3' && nome !== 'pixel4' && nome !== 'pintura' && nome !== 'pinturaleve' && nome !== 'meia') return null;
  const a = p.get('alfa');
  const limiar = a !== null && a !== 'a2c' ? Number(a) : NaN;
  return {
    nome,
    paleta: p.get('paleta') === '1',
    trava: p.get('trava') !== '0',
    alfa: a === 'a2c' ? 'a2c' : Number.isFinite(limiar) && limiar > 0 && limiar < 1 ? limiar : null,
  };
}

/** Escala do alvo da cena (% do buffer do perfil) de cada estilo. */
export const ESCALA_ESTILO: Record<NomeEstiloImagem, number> = {
  pixel3: 100 / 3,
  pixel4: 25,
  pintura: 50,
  pinturaleve: 50,
  meia: 50,
};

/**
 * Trava a posição da câmera na grade de texels: devolve o quanto ela andou
 * para trás em texels (0–1) em cada eixo da tela e o índice inteiro do texel.
 * Pura, testada.
 */
export function travarNaGrade(pos: number, texel: number): { travada: number; resto: number; indice: number } {
  const t = pos / texel;
  const indice = Math.floor(t);
  const resto = t - indice;
  return { travada: indice * texel, resto, indice };
}

/** Troca `antigo` por `novo` em `fonte`; exige uma ocorrência só. */
function trocar(fonte: string, antigo: string, novo: string): string {
  const i = fonte.indexOf(antigo);
  if (i < 0 || fonte.indexOf(antigo, i + 1) >= 0) throw new Error(`estilo_imagem: trecho do passe final mudou: ${antigo.slice(0, 40)}`);
  return fonte.slice(0, i) + novo + fonte.slice(i + antigo.length);
}

const VERT_TELA = `
  varying vec2 vUvTela;
  void main() {
    vUvTela = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const LEITURA_PADRAO = 'vec3 col = uFxaa > 0.5 ? fxaa(vUv) : texture2D(tScene, vUv).rgb;';

/** Passe final do estilo: o do `Pipeline` com a leitura da cena trocada. */
function fragFinal(base: string, pixel: boolean, paleta: boolean): string {
  let f = trocar(base, 'varying vec2 vUv;', `varying vec2 vUvTela;
        uniform vec2 uPixOff;
        uniform vec2 uPixCam;`);
  const leitura = pixel
    ? // O texel do alvo pequeno que cobre este pixel da tela, com o resto da
      // câmera travada somado: tudo (profundidade, névoa, feixes) lê o centro do texel.
      `vec2 texelPx = floor(vUvTela * uResolution + uPixOff);
          vec2 vUv = (texelPx + 0.5) / uResolution;
          vec3 col = texture2D(tScene, vUv).rgb;`
    : `vec2 vUv = vUvTela;
          vec3 col = texture2D(tScene, vUv).rgb;`;
  f = trocar(f, LEITURA_PADRAO, leitura);
  if (paleta) {
    f = trocar(f, 'gl_FragColor = vec4(srgb, 1.0);', `{
            // Bayer 4×4 preso ao mundo: o índice do texel somado ao da câmera.
            vec2 q = mod(${pixel ? 'texelPx' : 'floor(gl_FragCoord.xy)'} + uPixCam, 4.0);
            vec2 q1 = mod(q, 2.0);
            vec2 q2 = floor(q / 2.0);
            float b = 4.0 * mod(2.0 * q1.x + 3.0 * q1.y, 4.0) + mod(2.0 * q2.x + 3.0 * q2.y, 4.0);
            float d = (b + 0.5) / 16.0;
            srgb = floor(srgb * 5.0 + d) / 5.0;
          }
          gl_FragColor = vec4(srgb, 1.0);`);
  }
  return f;
}

/**
 * Kuwahara generalizado (8 setores, pesos polinomiais — Kyprianidis, Semmo,
 * Kang e Döllner, 2011, versão isotrópica): para cada setor, a média e a
 * variância da vizinhança; setores de variância alta (que cruzam uma borda)
 * pesam pouco. Resultado: manchas de cor chapadas com bordas preservadas.
 */
const FRAG_KUWAHARA = `
  uniform sampler2D tFonte;
  uniform vec2 uTexel;
  varying vec2 vUvTela;
  const int RAIO = 3;
  const float ZETA = 2.0 / 3.0;
  const float ETA = 0.84;
  const float NITIDEZ = 8.0;

  void main() {
    vec4 m[8];
    vec3 s[8];
    for (int k = 0; k < 8; k++) { m[k] = vec4(0.0); s[k] = vec3(0.0); }
    for (int y = -RAIO; y <= RAIO; y++) {
      for (int x = -RAIO; x <= RAIO; x++) {
        vec2 v = vec2(float(x), float(y)) / float(RAIO);
        if (dot(v, v) > 1.0) continue;
        vec3 c = texture2D(tFonte, vUvTela + vec2(float(x), float(y)) * uTexel).rgb;
        float w[8];
        float soma = 0.0;
        float vxx = ZETA - ETA * v.x * v.x;
        float vyy = ZETA - ETA * v.y * v.y;
        float z;
        z = max(0.0, v.y + vxx); w[0] = z * z;
        z = max(0.0, -v.x + vyy); w[2] = z * z;
        z = max(0.0, -v.y + vxx); w[4] = z * z;
        z = max(0.0, v.x + vyy); w[6] = z * z;
        vec2 r = 0.70710678 * vec2(v.x - v.y, v.x + v.y);
        vxx = ZETA - ETA * r.x * r.x;
        vyy = ZETA - ETA * r.y * r.y;
        z = max(0.0, r.y + vxx); w[1] = z * z;
        z = max(0.0, -r.x + vyy); w[3] = z * z;
        z = max(0.0, -r.y + vxx); w[5] = z * z;
        z = max(0.0, r.x + vyy); w[7] = z * z;
        for (int k = 0; k < 8; k++) soma += w[k];
        float g = exp(-3.125 * dot(v, v)) / max(soma, 1e-5);
        for (int k = 0; k < 8; k++) {
          float wk = w[k] * g;
          m[k] += vec4(c * wk, wk);
          s[k] += c * c * wk;
        }
      }
    }
    vec4 saida = vec4(0.0);
    for (int k = 0; k < 8; k++) {
      vec3 media = m[k].rgb / max(m[k].w, 1e-5);
      vec3 var = abs(s[k] / max(m[k].w, 1e-5) - media * media);
      float sigma2 = var.r + var.g + var.b;
      float wk = 1.0 / (1.0 + pow(max(1000.0 * sigma2, 0.0), 0.5 * NITIDEZ));
      saida += vec4(media * wk, wk);
    }
    gl_FragColor = vec4(saida.rgb / max(saida.a, 1e-5), 1.0);
  }
`;

/**
 * Kuwahara clássico (raio 2): os 4 quadrantes 3×3 em volta do pixel; fica a
 * média do quadrante de menor variância (mistura suave pelos pesos 1/(1+σ²·k)).
 */
const FRAG_KUWAHARA_LEVE = `
  uniform sampler2D tFonte;
  uniform vec2 uTexel;
  varying vec2 vUvTela;

  void main() {
    vec3 c[25];
    for (int y = 0; y < 5; y++) {
      for (int x = 0; x < 5; x++) {
        c[y * 5 + x] = texture2D(tFonte, vUvTela + vec2(float(x - 2), float(y - 2)) * uTexel).rgb;
      }
    }
    vec4 saida = vec4(0.0);
    for (int q = 0; q < 4; q++) {
      int ox = (q == 1 || q == 3) ? 2 : 0;
      int oy = q >= 2 ? 2 : 0;
      vec3 m = vec3(0.0);
      vec3 s = vec3(0.0);
      for (int y = 0; y < 3; y++) {
        for (int x = 0; x < 3; x++) {
          vec3 v = c[(oy + y) * 5 + ox + x];
          m += v;
          s += v * v;
        }
      }
      m /= 9.0;
      vec3 var = abs(s / 9.0 - m * m);
      float sigma2 = var.r + var.g + var.b;
      float w = 1.0 / (1.0 + pow(max(1000.0 * sigma2, 0.0), 4.0));
      saida += vec4(m * w, w);
    }
    gl_FragColor = vec4(saida.rgb / max(saida.a, 1e-5), 1.0);
  }
`;

/** O gancho que o `Pipeline` chama nos três pontos do quadro. */
class EstiloImagem implements GanchoEstiloImagem {
  private readonly pixel: boolean;
  private readonly materialFinal: THREE.ShaderMaterial;
  private readonly pintura: { cena: THREE.Scene; material: THREE.ShaderMaterial; alvo: THREE.WebGLRenderTarget } | null;
  private readonly salva = new THREE.Vector3();
  private readonly direita = new THREE.Vector3();
  private readonly cima = new THREE.Vector3();
  private quadros = 0;
  private readonly materiaisVistos = new WeakSet<THREE.Material>();

  constructor(private readonly p: Pipeline, readonly opcoes: OpcoesEstiloImagem) {
    this.pixel = opcoes.nome === 'pixel3' || opcoes.nome === 'pixel4';
    const u = p.uniforms;
    u.uPixOff = { value: new THREE.Vector2() };
    u.uPixCam = { value: new THREE.Vector2() };
    this.materialFinal = new THREE.ShaderMaterial({
      uniforms: u,
      depthTest: false,
      depthWrite: false,
      vertexShader: VERT_TELA,
      fragmentShader: fragFinal(p.fragmentoFinal, this.pixel, opcoes.paleta),
    });
    if (opcoes.nome === 'pintura' || opcoes.nome === 'pinturaleve') {
      const material = new THREE.ShaderMaterial({
        uniforms: { tFonte: { value: null }, uTexel: { value: new THREE.Vector2(1, 1) } },
        depthTest: false,
        depthWrite: false,
        vertexShader: VERT_TELA,
        fragmentShader: opcoes.nome === 'pintura' ? FRAG_KUWAHARA : FRAG_KUWAHARA_LEVE,
      });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
      quad.frustumCulled = false;
      const cena = new THREE.Scene();
      cena.add(quad);
      this.pintura = { cena, material, alvo: new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }) };
    } else {
      this.pintura = null;
    }
    p.trocarMaterialFinal(this.materialFinal);
  }

  aoRedimensionar(alvo: THREE.WebGLRenderTarget): void {
    const filtro = this.pixel ? THREE.NearestFilter : THREE.LinearFilter;
    alvo.texture.minFilter = filtro;
    alvo.texture.magFilter = filtro;
    const pt = this.pintura;
    if (!pt) return;
    pt.alvo.dispose();
    pt.alvo = new THREE.WebGLRenderTarget(alvo.width, alvo.height, { depthBuffer: false, stencilBuffer: false });
    pt.alvo.texture.minFilter = THREE.LinearFilter;
    pt.alvo.texture.magFilter = THREE.LinearFilter;
    pt.alvo.texture.generateMipmaps = false;
    pt.material.uniforms.tFonte.value = alvo.texture;
    (pt.material.uniforms.uTexel.value as THREE.Vector2).set(1 / alvo.width, 1 / alvo.height);
    // O passe final (e o tilt-shift) leem a imagem pintada.
    this.p.uniforms.tScene.value = pt.alvo.texture;
  }

  antesDaCena(cena: THREE.Object3D, camera: THREE.Camera, alvo: THREE.WebGLRenderTarget): void {
    if (this.opcoes.alfa !== null && this.quadros++ % 90 === 0) this.ajustarRecortes(cena);
    if (!this.pixel) return;
    // Desfoque sobre pixel vira borrão: sem tilt-shift (o meio fica só com os feixes).
    this.p.uniforms.uTilt.value = 0;
    if (!this.opcoes.trava || !(camera instanceof THREE.OrthographicCamera)) return;
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    this.direita.set(e[0], e[1], e[2]).normalize();
    this.cima.set(e[4], e[5], e[6]).normalize();
    const texel = (camera.right - camera.left) / camera.zoom / alvo.width;
    this.salva.copy(camera.position);
    const gx = travarNaGrade(camera.position.dot(this.direita), texel);
    const gy = travarNaGrade(camera.position.dot(this.cima), texel);
    camera.position.addScaledVector(this.direita, -gx.resto * texel).addScaledVector(this.cima, -gy.resto * texel);
    camera.updateMatrixWorld();
    (this.p.uniforms.uPixOff.value as THREE.Vector2).set(gx.resto, gy.resto);
    (this.p.uniforms.uPixCam.value as THREE.Vector2).set(((gx.indice % 4) + 4) % 4, ((gy.indice % 4) + 4) % 4);
  }

  depoisDaCena(camera: THREE.Camera, renderer: THREE.WebGLRenderer, quadCamera: THREE.Camera): void {
    if (this.pixel && this.opcoes.trava) {
      camera.position.copy(this.salva);
      camera.updateMatrixWorld();
    }
    const pt = this.pintura;
    if (pt) {
      renderer.setRenderTarget(pt.alvo);
      renderer.render(pt.cena, quadCamera);
    }
  }

  /** Recorte por alfa: alpha-to-coverage ou outro limiar nos materiais com `alphaTest`. */
  private ajustarRecortes(cena: THREE.Object3D): void {
    cena.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (!m) return;
      for (const mat of Array.isArray(m) ? m : [m]) {
        if (this.materiaisVistos.has(mat) || !(mat.alphaTest > 0)) continue;
        this.materiaisVistos.add(mat);
        if (this.opcoes.alfa === 'a2c') mat.alphaToCoverage = true;
        else if (typeof this.opcoes.alfa === 'number') mat.alphaTest = this.opcoes.alfa;
        mat.needsUpdate = true;
      }
    });
  }
}

/**
 * Liga o estilo pedido no link ao `Pipeline` (escala do alvo, gancho, passe
 * final próprio). Sem `?estilo=`: não faz nada e devolve `null`.
 */
export function instalarEstiloImagem(p: Pipeline, busca: string): EstiloImagem | null {
  const opcoes = estiloImagemPedido(busca);
  if (!opcoes) return null;
  let estilo: EstiloImagem;
  try {
    estilo = new EstiloImagem(p, opcoes);
  } catch (e) {
    console.warn(e);
    return null;
  }
  p.estiloImagem = estilo;
  if (opcoes.alfa === 'a2c') p.msaa = 4;
  p.setScale(ESCALA_ESTILO[opcoes.nome]);
  return estilo;
}
