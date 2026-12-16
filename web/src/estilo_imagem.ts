/**
 * OPÇÃO DE IMAGEM nas configurações (decisão do operador, 2026-12-14, sobre o
 * estudo PX — `docs/ESTUDO-PX-ESTILO.md`). A lógica pura (escolha, degraus,
 * Automática) mora em `sim/imagem.ts`; aqui ela liga no `Pipeline`.
 *
 * - **Normal**: sem gancho e com o passe final de sempre — o quadro é o mesmo
 *   de antes da opção existir.
 * - **Pixel 1/3**: a cena num alvo de 1/3 da resolução do perfil, ampliada sem
 *   suavização. Contra a cintilação da grama recortada, a câmera que desenha o
 *   alvo pequeno anda só em degraus: posição travada na grade de texels, giro
 *   em degraus de 1,5°, inclinação de 1° e altura da vista de 10%. O passe
 *   final leva o alvo até a câmera de verdade por uma afim (exata no plano do
 *   foco), então na tela o movimento continua liso e os texels só trocam de
 *   conteúdo no degrau. Sem FXAA e sem tilt-shift (desfoque sobre pixel vira
 *   borrão); os feixes ficam, no passe em meia resolução do alvo pequeno. O
 *   HUD é HTML e continua nítido.
 * - **Automática** (D-L2): DPR com teto no da tela e escala de render que
 *   desce em degraus (100 → 85 → 70 → 50%) quando o FPS médio fica abaixo de
 *   45 e volta quando sobra. Não troca a qualidade nem a grama.
 */
import * as THREE from 'three';
import type { GanchoEstiloImagem, Pipeline } from './render';
import {
  DEGRAUS_PIXEL,
  ESCALA_PIXEL,
  ROTULO_IMAGEM,
  afimDeTresPontos,
  alturaEmDegrau,
  anguloEmDegrau,
  dprAuto,
  escalaAuto,
  estadoAutoInicial,
  passoAuto,
  travarNaGrade,
  type EstadoAuto,
  type NomeImagem,
} from './sim/imagem';

/**
 * Folga do alvo do pixel em volta da tela: o alvo desenha 6% a mais de mundo
 * (e tem 6% a mais de texels, o texel fica do mesmo tamanho) para a afim do
 * giro em degrau não ler fora dele nos cantos.
 */
export const MARGEM_PIXEL = 1.06;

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

/**
 * Passe final do pixel: o do `Pipeline` com a leitura da cena trocada. Cada
 * pixel da tela vai, pela afim `uPixM`/`uPixT`, ao texel do alvo pequeno que o
 * cobre, e tudo (profundidade, névoa, feixes) lê o centro desse texel.
 */
export function fragmentoPixel(base: string): string {
  const f = trocar(base, 'varying vec2 vUv;', `varying vec2 vUvTela;
        uniform vec4 uPixM;
        uniform vec2 uPixT;`);
  return trocar(f, LEITURA_PADRAO, `vec2 texelPx = floor(vec2(
            uPixM.x * vUvTela.x + uPixM.y * vUvTela.y,
            uPixM.z * vUvTela.x + uPixM.w * vUvTela.y) + uPixT);
          vec2 vUv = (texelPx + 0.5) / uResolution;
          vec3 col = texture2D(tScene, vUv).rgb;`);
}

/**
 * O gancho do Pixel 1/3, que o `Pipeline` chama nos três pontos do quadro.
 * `fragmento` monta o passe final (o estudo ESTILO2 troca a ampliação crua
 * pela xBR; `estilo2.ts`).
 */
export class GanchoPixel implements GanchoEstiloImagem {
  readonly material: THREE.ShaderMaterial;
  private readonly salvaPos = new THREE.Vector3();
  private readonly salvaQuat = new THREE.Quaternion();
  private readonly salvaFr = [0, 0, 0, 0];
  private readonly vistaReal = new THREE.Matrix4();
  private readonly projReal = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly cima = new THREE.Vector3();
  private readonly tras = new THREE.Vector3();
  private readonly pontos = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private readonly de: [number, number][] = [[0, 0], [0, 0], [0, 0]];
  private readonly para: [number, number][] = [[0, 0], [0, 0], [0, 0]];
  /** Degraus atuais (histerese); `null` até o primeiro quadro. */
  private giro: number | null = null;
  private inclinacao: number | null = null;
  private altura: number | null = null;
  private mexeu = false;

  constructor(
    private readonly p: Pipeline,
    private readonly foco: THREE.Vector3,
    fragmento: (base: string) => string = fragmentoPixel
  ) {
    const u = p.uniforms;
    u.uPixM = { value: new THREE.Vector4(1, 0, 0, 1) };
    u.uPixT = { value: new THREE.Vector2() };
    this.material = new THREE.ShaderMaterial({
      uniforms: u,
      depthTest: false,
      depthWrite: false,
      vertexShader: VERT_TELA,
      fragmentShader: fragmento(p.fragmentoFinal),
    });
  }

  /** Volta aos degraus do zero (ao religar o modo). */
  reiniciar(): void {
    this.giro = this.inclinacao = this.altura = null;
  }

  aoRedimensionar(alvo: THREE.WebGLRenderTarget): void {
    alvo.texture.minFilter = THREE.NearestFilter;
    alvo.texture.magFilter = THREE.NearestFilter;
  }

  antesDaCena(_cena: THREE.Object3D, camera: THREE.Camera, alvo: THREE.WebGLRenderTarget): void {
    const u = this.p.uniforms;
    // Desfoque sobre pixel vira borrão: sem tilt-shift (o meio fica só com os feixes).
    u.uTilt.value = 0;
    this.mexeu = false;
    if (!(camera instanceof THREE.OrthographicCamera)) {
      (u.uPixM.value as THREE.Vector4).set(alvo.width, 0, 0, alvo.height);
      (u.uPixT.value as THREE.Vector2).set(0, 0);
      return;
    }
    camera.updateMatrixWorld();
    this.salvaPos.copy(camera.position);
    this.salvaQuat.copy(camera.quaternion);
    this.salvaFr[0] = camera.left;
    this.salvaFr[1] = camera.right;
    this.salvaFr[2] = camera.top;
    this.salvaFr[3] = camera.bottom;
    this.vistaReal.copy(camera.matrixWorldInverse);
    this.projReal.copy(camera.projectionMatrix);
    this.mexeu = true;

    // Giro e inclinação da câmera de verdade (o eixo +Z dela aponta para trás).
    const e = camera.matrixWorld.elements;
    this.tras.set(e[8], e[9], e[10]).normalize();
    const giro = Math.atan2(this.tras.x, this.tras.z);
    const inclinacao = -Math.asin(THREE.MathUtils.clamp(this.tras.y, -1, 1));
    const distancia = camera.position.distanceTo(this.foco);
    const altura = (camera.top - camera.bottom) / camera.zoom;
    this.giro = anguloEmDegrau(giro, this.giro, DEGRAUS_PIXEL.giro);
    this.inclinacao = anguloEmDegrau(inclinacao, this.inclinacao, DEGRAUS_PIXEL.inclinacao);
    this.altura = alturaEmDegrau(altura, this.altura);

    // A câmera que desenha o alvo: os degraus, em volta do mesmo foco.
    const ci = Math.cos(this.inclinacao);
    this.tras.set(ci * Math.sin(this.giro), -Math.sin(this.inclinacao), ci * Math.cos(this.giro));
    camera.position.copy(this.foco).addScaledVector(this.tras, distancia);
    camera.lookAt(this.foco);
    const k = (this.altura * MARGEM_PIXEL) / altura;
    camera.left *= k;
    camera.right *= k;
    camera.top *= k;
    camera.bottom *= k;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    // Posição travada na grade de texels dessa câmera.
    const m = camera.matrixWorld.elements;
    this.dir.set(m[0], m[1], m[2]).normalize();
    this.cima.set(m[4], m[5], m[6]).normalize();
    const texel = (camera.right - camera.left) / camera.zoom / alvo.width;
    const gx = travarNaGrade(camera.position.dot(this.dir), texel);
    const gy = travarNaGrade(camera.position.dot(this.cima), texel);
    camera.position.addScaledVector(this.dir, -gx.resto * texel).addScaledVector(this.cima, -gy.resto * texel);
    camera.updateMatrixWorld();

    // A afim tela → texel do alvo, pelo plano do foco (exata para posição e
    // altura; no giro e na inclinação, exata no chão do foco).
    const pts = this.pontos;
    pts[0].copy(this.foco);
    pts[1].copy(this.foco).x += 1;
    pts[2].copy(this.foco).z += 1;
    for (let i = 0; i < 3; i++) {
      this.v.copy(pts[i]).applyMatrix4(this.vistaReal).applyMatrix4(this.projReal);
      this.de[i][0] = (this.v.x + 1) / 2;
      this.de[i][1] = (this.v.y + 1) / 2;
      this.v.copy(pts[i]).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
      this.para[i][0] = ((this.v.x + 1) / 2) * alvo.width;
      this.para[i][1] = ((this.v.y + 1) / 2) * alvo.height;
    }
    const af = afimDeTresPontos(this.de, this.para);
    if (af) {
      (u.uPixM.value as THREE.Vector4).set(af.a, af.b, af.c, af.d);
      (u.uPixT.value as THREE.Vector2).set(af.tx, af.ty);
    }

    // Névoa, bruma e feixes reconstroem o mundo pela profundidade do alvo:
    // com a câmera que o desenhou.
    (u.uCamPos.value as THREE.Vector3).copy(camera.position);
    (u.uCamDireita.value as THREE.Vector3).copy(this.dir);
    (u.uCamCima.value as THREE.Vector3).copy(this.cima);
    (u.uCamDir.value as THREE.Vector3).set(-m[8], -m[9], -m[10]).normalize();
    (u.uMeiaTela.value as THREE.Vector2).set(
      (camera.right - camera.left) / (2 * camera.zoom),
      (camera.top - camera.bottom) / (2 * camera.zoom)
    );
  }

  depoisDaCena(camera: THREE.Camera): void {
    if (!this.mexeu || !(camera instanceof THREE.OrthographicCamera)) return;
    camera.position.copy(this.salvaPos);
    camera.quaternion.copy(this.salvaQuat);
    camera.left = this.salvaFr[0];
    camera.right = this.salvaFr[1];
    camera.top = this.salvaFr[2];
    camera.bottom = this.salvaFr[3];
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}

/**
 * A opção de imagem ligada no `Pipeline`. `aplicar` troca o modo na hora (o
 * programa do Pixel 1/3 compila na primeira vez que ele é escolhido);
 * `ajustarAuto` recebe o FPS medido e mexe na escala só na Automática.
 */
export class ModoImagem {
  nome: NomeImagem = 'normal';
  private pixel: GanchoPixel | null = null;
  private auto: EstadoAuto = estadoAutoInicial();

  constructor(
    private readonly p: Pipeline,
    private readonly foco: THREE.Vector3,
    private readonly dprTela: () => number = () => window.devicePixelRatio || 1
  ) {}

  /** O DPR a usar com o perfil de qualidade: com teto no da tela só na Automática. */
  dprPara(dprPerfil: number): number {
    return this.nome === 'auto' ? dprAuto(dprPerfil, this.dprTela()) : dprPerfil;
  }

  get rotulo(): string {
    return this.nome === 'auto' ? `${ROTULO_IMAGEM.auto} · ${Math.round(escalaAuto(this.auto))}%` : ROTULO_IMAGEM[this.nome];
  }

  aplicar(nome: NomeImagem, dprPerfil: number): void {
    const p = this.p;
    if (nome === 'pixel3') {
      if (!this.pixel) {
        try {
          this.pixel = new GanchoPixel(p, this.foco);
        } catch (e) {
          // O passe final mudou e a troca não achou o trecho: fica a Normal.
          console.warn(e);
          nome = 'normal';
        }
      }
    }
    this.nome = nome;
    const dpr = this.dprPara(dprPerfil);
    if (nome === 'pixel3' && this.pixel) {
      this.pixel.reiniciar();
      p.estiloImagem = this.pixel;
      p.trocarMaterialFinal(this.pixel.material);
      p.dpr = dpr;
      p.setScale(ESCALA_PIXEL * MARGEM_PIXEL);
      return;
    }
    p.estiloImagem = null;
    p.trocarMaterialFinal(null);
    this.auto = estadoAutoInicial();
    const escala = nome === 'auto' ? escalaAuto(this.auto) : 100;
    if (p.dpr !== dpr || p.scale !== escala) {
      p.dpr = dpr;
      p.setScale(escala);
    }
  }

  /**
   * FPS médio de uma janela de `dt` s. Na Automática, pode trocar a escala de
   * render; devolve `true` quando trocou (o rótulo muda).
   */
  ajustarAuto(fps: number, dt: number): boolean {
    if (this.nome !== 'auto') return false;
    const antes = escalaAuto(this.auto);
    this.auto = passoAuto(this.auto, fps, dt);
    const escala = escalaAuto(this.auto);
    if (escala === antes) return false;
    this.p.setScale(escala);
    return true;
  }
}
