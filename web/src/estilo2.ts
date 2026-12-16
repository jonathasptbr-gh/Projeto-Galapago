/**
 * ESTUDO ESTILO2 (pedido do operador, 2026-12-16; `docs/ESTUDO-ESTILO2.md`):
 * protótipo atrás de `?estilo2=`, no `Pipeline` e nos shaders da grama e do
 * chão. Sem o parâmetro este módulo nem é criado (`main.ts`) e os trechos de
 * `estilo2_glsl.ts` não entram em shader nenhum: o quadro é o de sempre.
 *
 * - **xbr**: o Pixel 1/3 da opção IMAGEM (a mesma câmera em degraus, travada
 *   na grade) com a ampliação **xBR nível 2** (Hyllian) no lugar da crua.
 *   Escolhida contra o MMPX (só 2×, grade inteira) e o ScaleFX (3× exato e em
 *   4–5 passes com alvos intermediários): o xBR-lv2 é um passe só, decide a
 *   borda pela fração do texel e por isso aceita a escala não inteira e a
 *   afim do giro em degraus do Pixel 1/3. 21 leituras por pixel da tela.
 * - **aquarela**: a cena em 1/2 e, no passe final, borda escurecida onde a
 *   cor muda, granulação do pigmento no relevo do papel, um leve vazamento
 *   (a leitura escorre ~1 texel por um campo lento) e o papel por cima em
 *   resolução CHEIA (`sim/estilo2.papelAquarela`). O modelo da cor é o de
 *   Bousseau et al. (2006): `C' = C − (C − C²)(d − 1)`, densidade `d` — a
 *   borda e o vale do papel escurecem na própria cor, sem contorno preto.
 * - **chao**: a grama baixa de cartões vira pincelada no shader do chão,
 *   longe do lobo (`estilo2_glsl.ts`).
 * - **aquarelachao**: aquarela + chão pintado.
 */
import * as THREE from 'three';
import type { Pipeline } from './render';
import { GanchoPixel, LEITURA_PADRAO, MARGEM_PIXEL } from './estilo_imagem';
import { ESCALA_PIXEL } from './sim/imagem';
import { ESCALA_AQUARELA, papelAquarela, partesEstilo2, type NomeEstilo2 } from './sim/estilo2';
import { UNIFORMS_PINTADO, trocarUma } from './estilo2_glsl';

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

/** Lado da textura do papel (1 texel = 1 pixel da tela). */
const LADO_PAPEL = 256;

/** Passe final da aquarela: leitura com vazamento e borda; pigmento e papel no fim. */
export function fragmentoAquarela(base: string): string {
  let f = trocarUma(base, 'varying vec2 vUv;', `varying vec2 vUv;
        uniform sampler2D tPapel;
        uniform vec4 uAquarela;`);
  f = trocarUma(f, LEITURA_PADRAO, `vec2 aqPx = 1.0 / uResolution;
          vec4 aqPapel = texture2D(tPapel, gl_FragCoord.xy / ${LADO_PAPEL.toFixed(1)});
          vec4 aqLento = texture2D(tPapel, gl_FragCoord.xy / 1024.0 + vec2(0.31, 0.17));
          float aqAguada = texture2D(tPapel, gl_FragCoord.xy / 2900.0 + vec2(0.63, 0.41)).g;
          // Vazamento: a cor escorre ~1 texel por um campo lento (não é desfoque).
          vec2 aqVaza = (aqLento.gb - 0.5) * (2.0 * uAquarela.z) * aqPx;
          vec3 col = texture2D(tScene, vUv + aqVaza).rgb;
          // Borda: onde a FORMA muda (copa × chão, água × margem) o pigmento se
          // acumula nos dois lados. Média perto (1,5 texel) contra média longe
          // (3,5 texels): a lâmina de grama sozinha não conta como borda.
          vec3 aqPerto = texture2D(tScene, vUv + vec2(1.5, 1.5) * aqPx).rgb + texture2D(tScene, vUv + vec2(-1.5, 1.5) * aqPx).rgb +
                         texture2D(tScene, vUv + vec2(1.5, -1.5) * aqPx).rgb + texture2D(tScene, vUv + vec2(-1.5, -1.5) * aqPx).rgb;
          vec3 aqLonge = texture2D(tScene, vUv + vec2(3.5, 0.0) * aqPx).rgb + texture2D(tScene, vUv - vec2(3.5, 0.0) * aqPx).rgb +
                         texture2D(tScene, vUv + vec2(0.0, 3.5) * aqPx).rgb + texture2D(tScene, vUv - vec2(0.0, 3.5) * aqPx).rgb;
          float aqBorda = smoothstep(0.03, 0.12, length(sqrt(max(aqPerto * 0.25, 0.0)) - sqrt(max(aqLonge * 0.25, 0.0))));`);
  return trocarUma(f, 'gl_FragColor = vec4(srgb, 1.0);', `float aqL = dot(srgb, LUMA);
          float aqD = 1.0 + uAquarela.x * (aqBorda - 0.2)
            + uAquarela.y * (0.5 - aqPapel.r) * (1.0 - 0.6 * aqL)
            + 0.22 * (aqAguada - 0.5);
          srgb = clamp(srgb - (srgb - srgb * srgb) * (aqD - 1.0), 0.0, 1.0);
          // O papel em resolução cheia: o relevo iluminado de lado.
          srgb = clamp(srgb * (1.0 + uAquarela.w * (aqPapel.a - 0.5)), 0.0, 1.0);
          gl_FragColor = vec4(srgb, 1.0);`);
}

function texturaPapel(): THREE.DataTexture {
  const t = new THREE.DataTexture(papelAquarela(LADO_PAPEL), LADO_PAPEL, LADO_PAPEL, THREE.RGBAFormat);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

const VERT_TELA = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/** As forças da aquarela (borda, granulação, vazamento em texels, papel); `&aq=b,g,v,p` muda. */
function forcasAquarela(): THREE.Vector4 {
  const v = new THREE.Vector4(0.45, 0.6, 1.0, 0.16);
  const s = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('aq') : null;
  const n = (s ?? '').split(',').map(Number);
  if (n.length === 4 && n.every(Number.isFinite)) v.set(n[0], n[1], n[2], n[3]);
  return v;
}

/** O que o laço passa por quadro (vento das árvores e a grama da janela). */
export interface QuadroEstilo2 {
  loboX: number;
  loboZ: number;
  vento: { dir: THREE.Vector2; forca: number; tempo: number };
  grama: Record<string, THREE.IUniform> | null;
}

/** O estudo ligado: troca de estilo na hora e os uniforms do chão pintado. */
export class Estilo2 {
  nome: NomeEstilo2 = 'normal';
  /** Os uniforms do chão pintado (captura e calibração no navegador). */
  readonly pintado = UNIFORMS_PINTADO;
  private xbr: GanchoPixel | null = null;
  private aquarela: THREE.ShaderMaterial | null = null;

  constructor(private readonly p: Pipeline, private readonly foco: THREE.Vector3) {}

  usar(nome: NomeEstilo2): void {
    const p = this.p;
    const partes = partesEstilo2(nome);
    const liga = UNIFORMS_PINTADO.uPintado.value as THREE.Vector3;
    liga.x = liga.z = partes.chao ? 1 : 0;
    this.nome = nome;
    if (partes.pixel) {
      this.xbr ??= new GanchoPixel(p, this.foco, fragmentoXbr);
      this.xbr.reiniciar();
      p.estiloImagem = this.xbr;
      p.trocarMaterialFinal(this.xbr.material);
      p.setScale(ESCALA_PIXEL * MARGEM_PIXEL);
      return;
    }
    p.estiloImagem = null;
    if (partes.aquarela) {
      if (!this.aquarela) {
        p.uniforms.tPapel = { value: texturaPapel() };
        p.uniforms.uAquarela = { value: forcasAquarela() };
        this.aquarela = new THREE.ShaderMaterial({
          uniforms: p.uniforms,
          depthTest: false,
          depthWrite: false,
          vertexShader: VERT_TELA,
          fragmentShader: fragmentoAquarela(p.fragmentoFinal),
        });
      }
      p.trocarMaterialFinal(this.aquarela);
      p.setScale(ESCALA_AQUARELA);
      return;
    }
    p.trocarMaterialFinal(null);
    p.setScale(100);
  }

  /** Por quadro: o lobo, o vento e as cores da grama para o chão pintado. */
  quadro(q: QuadroEstilo2): void {
    const u = UNIFORMS_PINTADO;
    const lobo = u.uPintadoLobo.value as THREE.Vector4;
    lobo.x = q.loboX;
    lobo.y = q.loboZ;
    (u.uPintadoVento.value as THREE.Vector4).set(q.vento.dir.x, q.vento.dir.y, q.vento.forca, q.vento.tempo);
    const g = q.grama;
    if (!g) return;
    (u.uPintadoGramaA.value as THREE.Vector3).copy(g.uGramaA.value as THREE.Vector3);
    (u.uPintadoGramaB.value as THREE.Vector3).copy(g.uGramaB.value as THREE.Vector3);
    (u.uPintadoBaseCor.value as THREE.Vector3).copy(g.uGramaBaseCor.value as THREE.Vector3);
    const tom = u.uPintadoTom.value as THREE.Vector3;
    tom.x = g.uGramaBaseTom.value as number;
    tom.y = g.uGramaPontaTom.value as number;
  }
}
