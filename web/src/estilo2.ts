/**
 * ESTILO2 (estudo do operador, 2026-12-16; `docs/ESTUDO-ESTILO2.md`): o xBR,
 * atrás de `?estilo2=xbr`, base do modo Artístico, e a pintura dele (AC11a,
 * `?estilo2=pintura`, `estilo_pintura.ts`). Sem o parâmetro
 * este módulo nem é criado (`main.ts`): o quadro é o de sempre. A aquarela e
 * o chão pintado do estudo foram descartados pelo operador e o código saiu.
 *
 * O Pixel 1/3 da opção IMAGEM (a mesma câmera em degraus, travada na grade)
 * com a ampliação **xBR nível 2** (Hyllian) no lugar da crua. Escolhida contra
 * o MMPX (só 2×, grade inteira) e o ScaleFX (3× exato e em 4–5 passes com
 * alvos intermediários): o xBR-lv2 é um passe só, decide a borda pela fração
 * do texel e por isso aceita a escala não inteira e a afim do giro em degraus
 * do Pixel 1/3. 21 leituras por pixel da tela.
 */
import type * as THREE from 'three';
import type { Pipeline } from './render';
import { GanchoPixel, LEITURA_PADRAO, MARGEM_PIXEL } from './estilo_imagem';
import { ESCALA_PIXEL } from './sim/imagem';
import { estilo2DaUrl, pinturaDaUrl, type NomeEstilo2 } from './sim/estilo2';
import { GanchoPintura } from './estilo_pintura';

/** O estilo do endereço; `null` = o jogo de sempre. */
export const ESTILO2_INICIAL = estilo2DaUrl(typeof location !== 'undefined' ? location.search : '');

/** Troca exata de uma ocorrência (o trecho do shader mudou → erro claro). */
export function trocarUma(fonte: string, antigo: string, novo: string): string {
  const i = fonte.indexOf(antigo);
  if (i < 0 || fonte.indexOf(antigo, i + 1) >= 0) throw new Error(`estilo2: trecho mudou: ${antigo.slice(0, 40)}`);
  return fonte.slice(0, i) + novo + fonte.slice(i + antigo.length);
}

/** xBR-lv2 sobre o alvo pequeno; `p` é a posição contínua em texels (y para cima). */
const GLSL_XBR = `
  vec3 xbrT(vec2 e, float dx, float dy) {
    return texture2D(tScene, (e + vec2(dx, dy) + 0.5) / uResolution).rgb;
  }
  float xbrY(vec3 c) { return sqrt(max(dot(c, LUMA), 0.0)) * 48.0; }
  vec4 xbrDf(vec4 a, vec4 b) { return abs(a - b); }
  bvec4 xbrEq(vec4 a, vec4 b) { return lessThan(xbrDf(a, b), vec4(15.0)); }
  bvec4 xbrE(bvec4 a, bvec4 b) { return bvec4(a.x && b.x, a.y && b.y, a.z && b.z, a.w && b.w); }
  bvec4 xbrOu(bvec4 a, bvec4 b) { return bvec4(a.x || b.x, a.y || b.y, a.z || b.z, a.w || b.w); }
  vec4 xbrWd(vec4 a, vec4 b, vec4 c, vec4 d, vec4 e, vec4 f, vec4 g, vec4 h) {
    return xbrDf(a, b) + xbrDf(a, c) + xbrDf(d, e) + xbrDf(d, f) + 4.0 * xbrDf(g, h);
  }
  vec3 xbr(vec2 p) {
    vec2 e0 = floor(p);
    vec2 fr = p - e0;
    // O xBR conta y para baixo (B é o vizinho de cima).
    vec2 fp = vec2(fr.x, 1.0 - fr.y);
    vec3 A1 = xbrT(e0, -1.0, 2.0), B1 = xbrT(e0, 0.0, 2.0), C1 = xbrT(e0, 1.0, 2.0);
    vec3 A0 = xbrT(e0, -2.0, 1.0), A = xbrT(e0, -1.0, 1.0), B = xbrT(e0, 0.0, 1.0), C = xbrT(e0, 1.0, 1.0), C4 = xbrT(e0, 2.0, 1.0);
    vec3 D0 = xbrT(e0, -2.0, 0.0), D = xbrT(e0, -1.0, 0.0), E = xbrT(e0, 0.0, 0.0), F = xbrT(e0, 1.0, 0.0), F4 = xbrT(e0, 2.0, 0.0);
    vec3 G0 = xbrT(e0, -2.0, -1.0), G = xbrT(e0, -1.0, -1.0), H = xbrT(e0, 0.0, -1.0), I = xbrT(e0, 1.0, -1.0), I4 = xbrT(e0, 2.0, -1.0);
    vec3 G5 = xbrT(e0, -1.0, -2.0), H5 = xbrT(e0, 0.0, -2.0), I5 = xbrT(e0, 1.0, -2.0);
    vec4 b = vec4(xbrY(B), xbrY(D), xbrY(H), xbrY(F));
    vec4 c = vec4(xbrY(C), xbrY(A), xbrY(G), xbrY(I));
    vec4 e = vec4(xbrY(E));
    vec4 d = b.yzwx;
    vec4 f = b.wxyz;
    vec4 g = c.zwxy;
    vec4 h = b.zwxy;
    vec4 i = c.wxyz;
    vec4 i4 = vec4(xbrY(I4), xbrY(C1), xbrY(A0), xbrY(G5));
    vec4 i5 = vec4(xbrY(I5), xbrY(C4), xbrY(A1), xbrY(G0));
    vec4 h5 = vec4(xbrY(H5), xbrY(F4), xbrY(B1), xbrY(D0));
    vec4 f4 = h5.yzwx;
    vec4 fx = vec4(1.0, -1.0, -1.0, 1.0) * fp.y + vec4(1.0, 1.0, -1.0, -1.0) * fp.x;
    vec4 fxL = vec4(1.0, -1.0, -1.0, 1.0) * fp.y + vec4(0.5, 2.0, -0.5, -2.0) * fp.x;
    vec4 fxU = vec4(1.0, -1.0, -1.0, 1.0) * fp.y + vec4(2.0, 0.5, -2.0, -0.5) * fp.x;
    bvec4 r0 = xbrE(notEqual(e, f), notEqual(e, h));
    bvec4 r1 = xbrE(r0, xbrOu(xbrOu(xbrE(not(xbrEq(f, b)), not(xbrEq(h, d))),
      xbrE(xbrE(xbrEq(e, i), not(xbrEq(f, i4))), not(xbrEq(h, i5)))), xbrOu(xbrEq(e, g), xbrEq(e, c))));
    bvec4 r2L = xbrE(notEqual(e, g), notEqual(d, g));
    bvec4 r2U = xbrE(notEqual(e, c), notEqual(b, c));
    // A borda tem ~1 pixel da tela de largura (fwidth: texels por pixel).
    vec2 w = fwidth(p);
    float dl = clamp(max(w.x, w.y), 0.05, 0.5);
    vec4 delta = vec4(dl);
    vec4 deltaL = vec4(0.5, 1.0, 0.5, 1.0) * dl;
    vec4 deltaU = deltaL.yxwz;
    vec4 fx45i = clamp((fx + delta - vec4(1.5, 0.5, -0.5, 0.5) - vec4(0.25)) / (2.0 * delta), 0.0, 1.0);
    vec4 fx45 = clamp((fx + delta - vec4(1.5, 0.5, -0.5, 0.5)) / (2.0 * delta), 0.0, 1.0);
    vec4 fx30 = clamp((fxL + deltaL - vec4(1.0, 1.0, -0.5, 0.0)) / (2.0 * deltaL), 0.0, 1.0);
    vec4 fx60 = clamp((fxU + deltaU - vec4(2.0, 0.0, -1.0, 0.5)) / (2.0 * deltaU), 0.0, 1.0);
    vec4 wd1 = xbrWd(e, c, g, i, h5, f4, h, f);
    vec4 wd2 = xbrWd(h, d, i5, f, i4, b, e, i);
    bvec4 edri = xbrE(lessThanEqual(wd1, wd2), r0);
    bvec4 edr = xbrE(lessThan(wd1, wd2), r1);
    bvec4 edrL = xbrE(xbrE(lessThanEqual(2.0 * xbrDf(f, g), xbrDf(h, c)), r2L), edr);
    bvec4 edrU = xbrE(xbrE(greaterThanEqual(xbrDf(f, g), 2.0 * xbrDf(h, c)), r2U), edr);
    fx45 = vec4(edr) * fx45;
    fx30 = vec4(edrL) * fx30;
    fx60 = vec4(edrU) * fx60;
    fx45i = vec4(edri) * fx45i;
    bvec4 px = lessThanEqual(xbrDf(e, f), xbrDf(e, h));
    vec4 maximos = max(max(fx30, fx60), max(fx45, fx45i));
    vec3 res1 = mix(E, px.x ? F : H, maximos.x);
    res1 = mix(res1, px.z ? D : B, maximos.z);
    vec3 res2 = mix(E, px.y ? B : F, maximos.y);
    res2 = mix(res2, px.w ? H : D, maximos.w);
    vec3 d1 = abs(E - res1);
    vec3 d2 = abs(E - res2);
    return (d2.r + d2.g + d2.b) >= (d1.r + d1.g + d1.b) ? res2 : res1;
  }
`;

/** Passe final do xBR: o do Pixel 1/3 com a leitura da cor pela xBR. */
export function fragmentoXbr(base: string): string {
  let f = trocarUma(base, 'varying vec2 vUv;', `varying vec2 vUvTela;
        uniform vec4 uPixM;
        uniform vec2 uPixT;`);
  f = trocarUma(f, 'void main() {', `${GLSL_XBR}
        void main() {`);
  return trocarUma(f, LEITURA_PADRAO, `vec2 texelCont = vec2(
            uPixM.x * vUvTela.x + uPixM.y * vUvTela.y,
            uPixM.z * vUvTela.x + uPixM.w * vUvTela.y) + uPixT;
          vec2 texelPx = floor(texelCont);
          vec2 vUv = (texelPx + 0.5) / uResolution;
          vec3 col = xbr(texelCont);`);
}

/** O estudo ligado: troca de estilo na hora (`__GALAPAGO__.estilo2.usar`). */
export class Estilo2 {
  nome: NomeEstilo2 = 'normal';
  private xbr: GanchoPixel | null = null;
  /** AC11a: a pintura (`estilo_pintura.ts`); `ajustar` troca os números na hora. */
  pintura: GanchoPintura | null = null;

  constructor(private readonly p: Pipeline, private readonly foco: THREE.Vector3) {}

  usar(nome: NomeEstilo2): void {
    const p = this.p;
    this.nome = nome;
    if (nome !== 'pintura') this.pintura?.soltarAlvo();
    if (nome === 'pintura') {
      this.pintura ??= new GanchoPintura(p, this.foco, pinturaDaUrl(typeof location !== 'undefined' ? location.search : ''));
      this.pintura.reiniciar();
      p.estiloImagem = this.pintura;
      p.trocarMaterialFinal(this.pintura.material);
      p.setScale(ESCALA_PIXEL * MARGEM_PIXEL);
      return;
    }
    if (nome === 'xbr') {
      this.xbr ??= new GanchoPixel(p, this.foco, fragmentoXbr);
      this.xbr.reiniciar();
      p.estiloImagem = this.xbr;
      p.trocarMaterialFinal(this.xbr.material);
      p.setScale(ESCALA_PIXEL * MARGEM_PIXEL);
      return;
    }
    p.estiloImagem = null;
    p.trocarMaterialFinal(null);
    p.setScale(100);
  }
}
