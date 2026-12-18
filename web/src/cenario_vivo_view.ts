import * as THREE from 'three';
import type { JogadorMicro } from './sim/microfauna';
import { GLSL_FLOR_VENTO } from './sim/flor_vento';
import { GLSL_VENTO_PORTE } from './sim/vento_porte';
import { UNIFORME_SOPRO_BAIXO, criarUniformesPassagem } from './flora_vento';
import { uFloresNoVento } from './flores_vento_view';
import type { WindUniforms } from './world';
import type { UniformesVentoPorte } from './pendulo_view';
import { CenarioVivo, DEFS_CENA, maxPlantasCena, raioDoTroncoEm, type ContextoCena, type ExtraCena, type MundoCena, type Planta, type Ser } from './sim/cenario_vivo';
import { COMPRIMENTO_BICHO, GLSL_BICHO_ANIMA, TOM_BICHO, desenharEsquilo, disco, geometriaDaMalha, novaMalhaBicho, poseDoBicho, triBicho, triangulosDe, type V3 } from './bichos_forma';

/**
 * CENÁRIO VIVO (E3e): o desenho e a ligação. A regra é `sim/cenario_vivo.ts`.
 * Só vida visual, sem sombra, em no máximo CINCO chamadas com teto (a mesma
 * receita do E3d):
 * - **pontos** (`THREE.Points`): de longe, todo ser vira um ponto e cada flor
 *   além de `flor_perto_m` também (a folhagem rasteira de longe some na grama);
 * - **vagalumes** (`THREE.Points` aditivo): sempre pontos, piscando, de
 *   tamanho fixo na tela: na câmera alta um ponto de mundo some (sub-pixel).
 *   R10: cada um é um disco de borda suave (textura minúscula), miolo claro e
 *   halo saturado, piscando mais forte (`vagalume_novo`; fixo desde o R19);
 * - **formas** (`InstancedMesh` de UMA malha com três desenhos, R18e): o
 *   icosaedro (de perto, o corpo da libélula e da borboleta), o **esquilo**
 *   (`bichos_forma.desenharEsquilo`: corpo, cabeça com orelhas e focinho,
 *   cauda grande em S e quatro patas, animadas no vértice) e o **buraco** na
 *   casca (um disco escuro). Cada instância mostra só o desenho dela: nenhuma
 *   chamada a mais. O esquilo fica em forma a qualquer distância, no tamanho
 *   de leitura (`PISO_ESQUILO`, R18d: o mesmo de perto e de longe);
 * - **asas** (`InstancedMesh` de um quadrado): de perto, as duas asas da
 *   borboleta e da libélula, batendo. R10: borboleta e libélula quase no
 *   tamanho real ("não precisamos de insetos gigantes"), destacadas por cores
 *   mais vivas e um brilho leve (emissão por instância, atributo `brilho`).
 *   R17: o desenho vem de um atlas (`pixelsAtlasAsas`): a borboleta com a 2ª
 *   cor e o preto na borda e na mancha, até `borboleta_perto_m`; a libélula
 *   com dois pares batendo sem parar, agitados;
 * - **rasteira** (`InstancedMesh` de octaedro + cartão, `geometriaRasteira`):
 *   de perto, a flor (R17: cartão deitado com pétalas e miolo) e
 *   a moita da folhagem rasteira, refeitas só quando a lista ou o lado
 *   perto/longe muda. R10: o topo fica DENTRO da grama local
 *   (`flores_na_grama`), meio escondido às vezes; o ponto de longe acompanha.
 * Desligado (CENÁRIO VIVO: OFF), nada roda e nada se desenha.
 */

export interface MundoCenaView extends MundoCena {
  /** Altura visível do chão (ou da água) no ponto (m, mundo). */
  altura(x: number, z: number): number;
  /**
   * Quanto a grama cresce no ponto (1 o normal; maior na beira; abaixo de
   * 0,45 ela não nasce). Sem ele, 1.
   */
  grama?(x: number, z: number): number;
  /**
   * R17 (d): a planta não fica aqui (o fundo da cratera, onde grama,
   * sub-bosque e árvore também saem). Sem ele, fica em todo lugar.
   */
  semPlanta?(x: number, z: number): boolean;
  /**
   * AC19: adianta a conta da grama da área do ponto até o relógio `prazo`
   * (ms); `true` quando ela está pronta (`grama` ali não custa mais). Sem
   * ele, a grama sai inteira na 1ª consulta.
   */
  prepararGrama?(x: number, z: number, prazo: number): boolean;
}

/**
 * AC19: o preparo do chão das plantas novas, por quadro. O cenário vivo lê o
 * chão (altura, grama, cratera) das plantas que entram na lista aos poucos —
 * no máximo `orcamentoMs` por quadro (pelo menos uma planta ou uma linha da
 * grama) — e só redesenha a rasteira quando todas estão prontas; até lá fica
 * o desenho anterior. `relogio` é o de `performance.now()` (o teste troca).
 */
export const PREPARO_PLANTAS = {
  orcamentoMs: 2,
  /** Além de `flor_perto_m`, quanto a folhagem já entra preparada (m; > a diagonal da célula de 5 m). */
  folga_m: 8,
};
export interface OpcoesCenarioView {
  orcamentoMs?: number;
  relogio?: () => number;
}

/** Grama abaixo deste crescer não nasce (o `GRAMA_SOME` do `grama_lote`). */
const GRAMA_SOME = 0.45;

/**
 * Altura do topo da planta acima do chão (m). Na grama (R10): `fracao` (de
 * `h`, 0–1, fixo por planta) da grama local, nunca abaixo de `min_m` (fixo
 * desde o R19; o "acima da grama" de antes saiu com o botão FLORES).
 */
export function topoDaPlanta(crescer: number, h: number): number {
  const g = DEFS_CENA.desenho.flores_na_grama;
  const grama = crescer < GRAMA_SOME ? 0 : g.grama_m * crescer;
  return Math.max(g.min_m, grama * (g.fracao[0] + (g.fracao[1] - g.fracao[0]) * h));
}

/**
 * O disco do vagalume: `n`×`n` RGBA, alfa 1 no meio caindo suave a 0 na
 * borda; a cor vai do `miolo` (claro) no centro ao `halo` (saturado) na
 * metade. O pisca vem do vértice (cinza); o modo aditivo soma pelo alfa.
 */
export function pixelsDiscoSuave(n: number, miolo = 0xffffff, halo = 0xffffff): Uint8Array {
  const px = new Uint8Array(n * n * 4);
  // Bytes sRGB direto do hex (a textura é sRGB; `THREE.Color` linearizaria).
  const rgb = (h: number): { r: number; g: number; b: number } => ({ r: ((h >> 16) & 255) / 255, g: ((h >> 8) & 255) / 255, b: (h & 255) / 255 });
  const cm = rgb(miolo), ch = rgb(halo);
  const r = n / 2;
  const suave = (a: number, b: number, v: number): number => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r;
      const a = 1 - suave(0.2, 1, d);
      const k = suave(0.15, 0.55, d);
      const i = (y * n + x) * 4;
      px[i] = Math.round((cm.r + (ch.r - cm.r) * k) * 255);
      px[i + 1] = Math.round((cm.g + (ch.g - cm.g) * k) * 255);
      px[i + 2] = Math.round((cm.b + (ch.b - cm.b) * k) * 255);
      px[i + 3] = Math.round(a * 255);
    }
  }
  return px;
}

/** Suave de `a` a `b` (0 a 1), como o `smoothstep` do GLSL. */
const suave = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Pinta `n`×`n` canais com 4×4 amostras por pixel (borda sem serrilhado e
 * mipmap justo de longe). `f(u, v)` devolve [r, g, b, a] em 0–1.
 */
function pintarAmostrado(px: Uint8Array, larguraPx: number, x0: number, n: number, f: (u: number, v: number) => [number, number, number, number]): void {
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const s = [0, 0, 0, 0];
      for (let j = 0; j < 4; j++) {
        for (let i = 0; i < 4; i++) {
          const r = f((x + (i + 0.5) / 4) / n, (y + (j + 0.5) / 4) / n);
          for (let k = 0; k < 4; k++) s[k] += r[k];
        }
      }
      const o = (y * larguraPx + x0 + x) * 4;
      for (let k = 0; k < 4; k++) px[o + k] = Math.round((s[k] / 16) * 255);
    }
  }
}

/**
 * R17 — o atlas das asas, `2n`×`n` RGBA (linha 0 = `v` 0): à esquerda a da
 * borboleta, à direita a da libélula. Na asa, `u` vai de trás (0) à frente
 * (1) do corpo e `v` da ponta (0) à raiz (1). Canais: r = peso da 2ª cor,
 * g = tinta preta, a = recorte (`discard` abaixo de 0,5).
 * - borboleta: asa da frente maior e a de trás arredondada; a de trás na 2ª
 *   cor, a borda larga e uma mancha na da frente em preto;
 * - libélula: comprida e clara, mais estreita na raiz, a nervura da frente e
 *   a manchinha escura perto da ponta (o pterostigma).
 */
export function pixelsAtlasAsas(n: number): Uint8Array {
  const px = new Uint8Array(2 * n * n * 4);
  const elipse = (u: number, t: number, cx: number, cy: number, rx: number, ry: number): number =>
    1 - ((u - cx) / rx) ** 2 - ((t - cy) / ry) ** 2;
  pintarAmostrado(px, 2 * n, 0, n, (u, v) => {
    const t = 1 - v;
    const frente = elipse(u, t, 0.6, 0.5, 0.38, 0.48);
    const tras = elipse(u, t, 0.3, 0.36, 0.29, 0.35);
    const dentro = Math.max(frente, tras);
    if (dentro <= 0) return [0, 0, 0, 0];
    // A borda preta só na parte de fora (perto do corpo a asa fica limpa).
    const borda = dentro < 0.42 && t > 0.3 ? 1 : 0;
    const mancha = Math.hypot(u - 0.66, t - 0.56) < 0.085 ? 1 : 0;
    const segunda = tras > frente ? 1 : 0;
    return [segunda, Math.max(borda, mancha), 0, 1];
  });
  pintarAmostrado(px, 2 * n, n, n, (u, v) => {
    const t = 1 - v;
    const meia = 0.5 * (0.5 + 0.5 * Math.min(1, t * 3));
    if (1 - ((u - 0.5) / meia) ** 2 - ((t - 0.5) / 0.5) ** 2 <= 0) return [0, 0, 0, 0];
    const estigma = t > 0.8 && t < 0.9 && u > 0.55 ? 0.9 : 0;
    const nervura = u > 0.5 + meia * 0.72 ? 0.35 : 0;
    return [0, Math.max(estigma, nervura), 0, 1];
  });
  return px;
}

/**
 * R17 — o cartão da flor de perto, `n`×`n` RGBA: cinco pétalas redondas em
 * volta do miolo. r = peso do miolo, g = sombreado (multiplica a cor: mais
 * escuro entre as pétalas e em volta do miolo), a = recorte.
 */
export function pixelsCartaoFlor(n: number): Uint8Array {
  const px = new Uint8Array(n * n * 4);
  pintarAmostrado(px, n, 0, n, (u, v) => {
    const qx = u * 2 - 1, qy = v * 2 - 1;
    const r = Math.hypot(qx, qy);
    const petala = Math.pow(Math.abs(Math.cos(2.5 * Math.atan2(qy, qx))), 0.6);
    if (r > 0.6 + 0.38 * petala) return [0, 0, 0, 0];
    const miolo = 1 - suave(0.24, 0.3, r);
    const sombra = (0.72 + 0.28 * petala) * (0.85 + 0.15 * suave(0.3, 0.5, r));
    return [miolo, miolo > 0.5 ? 1 : sombra, 0, 1];
  });
  return px;
}

/**
 * R17 — a rasteira numa malha só (uma chamada): o octaedro da moita (8
 * triângulos, `aParte` 0) e o cartão deitado da flor (2 triângulos, `aParte`
 * 1, `cartao` de lado em unidades do tamanho). O vértice fecha num ponto a
 * parte que não é a da instância (a moita sem cartão; a flor sem octaedro).
 */
export function geometriaRasteira(cartao: number): THREE.BufferGeometry {
  const oct = new THREE.OctahedronGeometry(1, 0);
  const plano = new THREE.PlaneGeometry(cartao, cartao).rotateX(-Math.PI / 2).toNonIndexed();
  const partes = [oct.index ? oct.toNonIndexed() : oct, plano];
  const g = new THREE.BufferGeometry();
  for (const nome of ['position', 'normal', 'uv']) {
    const tam = partes[0].getAttribute(nome).itemSize;
    const juntos = partes.flatMap((p) => Array.from(p.getAttribute(nome).array as Float32Array));
    g.setAttribute(nome, new THREE.Float32BufferAttribute(juntos, tam));
  }
  const nOct = partes[0].getAttribute('position').count, nPlano = plano.getAttribute('position').count;
  g.setAttribute('aParte', new THREE.Float32BufferAttribute([...new Array(nOct).fill(0), ...new Array(nPlano).fill(1)], 1));
  return g;
}

export interface CenarioVivoView {
  /** R18: `extra` traz os abalos e o vento que leva os voadores. */
  quadro(dt: number, j: JogadorMicro, ctx: ContextoCena, m: MundoCenaView, fugindo: readonly { x: number; z: number }[], extra?: ExtraCena): void;
  chamar(x: number, z: number, m: MundoCenaView, noite: boolean): number;
  /**
   * R17 (d): o chão mudou (cratera, aterro): relê a altura das plantas e dos
   * seres no próximo quadro (antes a flor ficava no ar sobre a cratera).
   */
  chaoMudou(): void;
  /**
   * AC19: monta as manchas e a rasteira em volta de `(x, z)` de uma vez (a
   * abertura, atrás da tela de carregamento): o 1º quadro do jogo já as acha.
   */
  antecipar(x: number, z: number, posicao: number, m: MundoCenaView): void;
  /** AC19: ms da rasteira no último quadro (o chão das plantas novas e o refazer), para o registro (`vida_plantas`). */
  plantasMs(): number;
  readonly sim: CenarioVivo;
  estado(): Record<string, unknown>;
}

const MAX = DEFS_CENA.populacao.max + 16;
const MAX_FORMAS = MAX * 2;
/** R17: a libélula tem quatro asas (dois pares); a borboleta, duas. */
const MAX_ASAS = MAX * 4;
/** R17: o miolo de uma flor sem espécie conhecida (amarelo-ouro). */
const MIOLO_PADRAO = 0xf2c21a;
const COR = { esquilo: 0x8a4e2a, corpoBorboleta: 0x2a2420, buraco: 0x120c08 };

/** R18e: o desenho de cada instância das formas (`aPoseCena.x`). */
export const DESENHO_CENA = { ico: 0, esquilo: 1, buraco: 2 } as const;
/** R18e: as partes da malha (`aParte`): o icosaedro, o corpo do esquilo, o que se mexe nele (patas e cauda) e o buraco. */
const PARTE_CENA = { ico: 0, esquilo: 1, esquiloMove: 2, buraco: 3 } as const;
/** R18e: triângulos por desenho (a instância processa todos; só os dela ganham pixel). */
export const TRIANGULOS_CENA = { ico: 20, esquilo: triangulosDe(desenharEsquilo), buraco: 8 } as const;
/**
 * R18e/R18d: o comprimento desenhado do esquilo (m, focinho à ponta da
 * cauda), o mesmo de perto e de longe. O real é ~0,4 m; o piso de leitura é o
 * de longe (antes, de longe, um ponto de 0,13 m que se perdia), no padrão do
 * pássaro (0,5 m).
 */
export const PISO_ESQUILO = 0.5;
/** R18e: o raio do buraco na casca (m) e quanto o esquilo encolhe dentro dele (fração do tamanho que sobra). */
export const BURACO = { raio: 0.075, encolhe: 0.35 } as const;

/**
 * R18e: a malha única das formas do cenário — o icosaedro (raio 1), o
 * esquilo (unidades da malha, `COMPRIMENTO_BICHO.esquilo`) e o buraco (disco
 * de raio 1 virado para +x, o miolo um pouco à frente para abraçar a casca).
 */
export function geometriaDoCenario(): THREE.BufferGeometry {
  const m = novaMalhaBicho();
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const ip = ico.getAttribute('position');
  for (let i = 0; i < ip.count; i += 3) {
    const v = (k: number): V3 => [ip.getX(i + k), ip.getY(i + k), ip.getZ(i + k)];
    triBicho(m, v(0), v(1), v(2), [0, 0, 0], PARTE_CENA.ico, TOM_BICHO.dorso);
  }
  ico.dispose();
  desenharEsquilo(m, PARTE_CENA.esquilo, PARTE_CENA.esquiloMove);
  disco(m, [0, 0, 0], [0, 1, 0], [0, 0, 1], 1, 8, PARTE_CENA.buraco, TOM_BICHO.escuro, -0.12);
  return geometriaDaMalha(m);
}

/**
 * R18e: o esquilo e o buraco no material das formas (por cima do brilho, no
 * mesmo programa). `aPoseCena` por instância: (desenho, passada, cauda, toca);
 * a toca (0–1) escurece o esquilo que entra no buraco.
 */
function comFormaDoEsquilo(mat: THREE.MeshLambertMaterial): void {
  const antes = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    antes.call(mat, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aParte;
attribute float aTom;
attribute vec4 aOsso;
attribute vec4 aPoseCena;
${GLSL_BICHO_ANIMA}
bool cenaMostra() {
  float d = aPoseCena.x;
  if (d < 0.5) return aParte < 0.5;
  if (d < 1.5) return aParte > 0.5 && aParte < 2.5;
  return aParte > 2.5;
}`)
      .replace('#include <color_vertex>', `#include <color_vertex>
#ifdef USE_INSTANCING_COLOR
  vec3 cenaCor = instanceColor.rgb;
  if (aTom > 0.5 && aTom < 1.5) cenaCor = mix(cenaCor, vec3(0.86, 0.74, 0.55), 0.7);
  else if (aTom > 1.5 && aTom < 2.5) cenaCor = mix(cenaCor, vec3(0.7, 0.42, 0.38), 0.55);
  else if (aTom > 3.5) cenaCor = vec3(0.025, 0.02, 0.018);
  vColor.rgb = cenaCor * (1.0 - 0.85 * aPoseCena.w);
#endif`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
vec3 cenaP = position;
if (aParte > 1.5 && aParte < 2.5) {
  // As patas (passada) e a cauda (balança e ergue), no vértice.
  float curvaCauda = 0.5 * sin(aPoseCena.z * 1.7);
  cenaP = bichoAnima(position, aOsso, aPoseCena.y, aPoseCena.z, curvaCauda);
  objectNormal = bichoAnimaNormal(objectNormal, aOsso, aPoseCena.y, aPoseCena.z, curvaCauda);
}
if (!cenaMostra()) cenaP = vec3(0.0);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
transformed = cenaP;`);
  };
  mat.customProgramCacheKey = () => 'cenario-formas-r18e';
}

/**
 * R18e: para onde o esquilo aponta. `rumo` (rad, no chão) e `incl` (rad, o
 * focinho para cima +, para baixo −). No tronco subindo (e entrando no
 * buraco), de frente para a casca e de cabeça para cima; **saindo do buraco e
 * descendo, de costas para o tronco e de cabeça para baixo**; no chão, de nível.
 */
export function orientacaoDoEsquilo(s: Ser, t: number): { rumo: number; incl: number; noTronco: boolean; desce: boolean } {
  const noTronco = s.estado === 'no_tronco' || s.sobe > 0;
  if (noTronco) {
    const desce = s.saindo || (s.estado === 'livre' && s.sobe > 0);
    return desce ? { rumo: s.ang, incl: -Math.PI / 2, noTronco, desce } : { rumo: s.ang + Math.PI, incl: Math.PI / 2, noTronco, desce };
  }
  let rumo: number;
  if (s.estado === 'fugindo') rumo = Math.atan2(s.trZ - s.z, s.trX - s.x);
  else if (s.alvo) rumo = Math.atan2(s.alvo.z - s.z, s.alvo.x - s.x);
  else rumo = s.fase * 6.28 + 0.4 * Math.sin(t * 0.3);
  return { rumo, incl: 0, noTronco, desce: false };
}

/** Emissão leve por instância: `brilho` × a própria cor (0 = só a luz da cena). */
function comBrilho(mat: THREE.MeshLambertMaterial): void {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float brilho;\nvarying float vBrilho;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBrilho = brilho;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBrilho;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vBrilho;');
  };
  mat.customProgramCacheKey = () => 'cenario-brilho';
}

/**
 * R17: o desenho das asas pelo atlas (`pixelsAtlasAsas`): recorte, 2ª cor
 * (`asaInfo.rgb`, por instância) e tinta preta; `asaInfo.w` escolhe a metade
 * (0 borboleta, 1 libélula). Vem por cima do brilho (`comBrilho`), no mesmo
 * programa: nenhuma chamada a mais.
 */
function comDesenhoDasAsas(mat: THREE.MeshLambertMaterial, atlas: THREE.Texture, tinta: number): void {
  const antes = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    antes.call(mat, sh, r);
    sh.uniforms.uAsasAtlas = { value: atlas };
    sh.uniforms.uAsaTinta = { value: tinta };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 asaInfo;\nvarying vec4 vAsaInfo;\nvarying vec2 vAsaUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAsaInfo = asaInfo;\nvAsaUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uAsasAtlas;\nuniform float uAsaTinta;\nvarying vec4 vAsaInfo;\nvarying vec2 vAsaUv;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec4 asaDesenho = texture2D(uAsasAtlas, vec2((vAsaUv.x + vAsaInfo.w) * 0.5, vAsaUv.y));
      if (asaDesenho.a < 0.5) discard;
      diffuseColor.rgb = mix(diffuseColor.rgb, vAsaInfo.rgb, asaDesenho.r) * (1.0 - uAsaTinta * asaDesenho.g);`);
  };
  mat.customProgramCacheKey = () => 'cenario-asas-r17';
}

/** Textura de dados pequena, com mipmap (de longe o desenho vira a média). */
function texturaDeDados(px: Uint8Array, w: number, h: number): THREE.DataTexture {
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** R11: o vento que a rasteira lê (os MESMOS uniforms da grama e das árvores). */
export interface VentoDaRasteira {
  wind: WindUniforms;
  porte: UniformesVentoPorte;
}

/**
 * R11 (`sim/flor_vento`): a rasteira balança como o capim da mesma altura no
 * mesmo ponto — brisa, rajada e o sopro do bote pela mola rápida do B41. A
 * cabeça da flor anda inteira com a ponta (a haste é invisível); a moita de
 * folhagem dobra pelo alto e o pé fica. A instância só gira em Y e escala:
 * o empurrão do mundo vai ao local pelas colunas. `aRasteira` = (altura do
 * topo em m, 1 = cabeça rígida / 0 = moita). `uFloresNoVento` 0: parada.
 */
export const GLSL_RASTEIRA_VENTO = `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 rasteiraBase = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
        mat3 rasteiraRot = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
        float rasteiraH = max(aRasteira.x, 0.05);
        float rasteiraPeso = aRasteira.y > 0.5 ? 1.0 : clamp(0.5 + 0.5 * position.y, 0.0, 1.0);
        vec2 rasteiraEmpurra = florEmpurra(rasteiraBase.xz, rasteiraH) * (uFloresNoVento * rasteiraPeso);
        // A haste não estica: a ponta desce o que a inclinação pede.
        float rasteiraK = min(0.95, length(rasteiraEmpurra) / rasteiraH);
        vec3 rasteiraM = vec3(rasteiraEmpurra.x, -rasteiraH * (1.0 - sqrt(max(1.0 - rasteiraK * rasteiraK, 0.0))), rasteiraEmpurra.y);
        transformed += vec3(
          dot(rasteiraRot[0], rasteiraM) / max(dot(rasteiraRot[0], rasteiraRot[0]), 1e-6),
          dot(rasteiraRot[1], rasteiraM) / max(dot(rasteiraRot[1], rasteiraRot[1]), 1e-6),
          dot(rasteiraRot[2], rasteiraM) / max(dot(rasteiraRot[2], rasteiraRot[2]), 1e-6));
      #endif`;

/**
 * R17: a parte que não é da instância fecha num ponto (triângulos
 * degenerados, nem rasterizam); o cartão da flor leva o miolo e as pétalas.
 */
const GLSL_RASTEIRA_PARTE = `
      vRasteiraParte = aParte;
      vRasteiraUv = uv;
      vMiolo = aMiolo;
      transformed *= 1.0 - abs(aParte - step(0.5, aRasteira.y));`;

const GLSL_FLOR_CARTAO = `#include <color_fragment>
      if (vRasteiraParte > 0.5) {
        vec4 florDesenho = texture2D(uFlorCartao, vRasteiraUv);
        if (florDesenho.a < 0.5) discard;
        diffuseColor.rgb = mix(diffuseColor.rgb, vMiolo, florDesenho.r) * florDesenho.g;
      }`;

/** R11: liga o vento da flor no material da rasteira (só uniforms; nenhuma chamada a mais). R17: e o cartão da flor. */
function comVentoDaFlor(mat: THREE.MeshLambertMaterial, vento: VentoDaRasteira, cartao: THREE.Texture): void {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uVentoTime = vento.wind.time;
    sh.uniforms.uVentoDir = vento.wind.dir;
    sh.uniforms.uVentoForca = vento.wind.force;
    sh.uniforms.uRajadas = vento.porte.uRajadas;
    sh.uniforms.uBrisas = vento.porte.uBrisas;
    sh.uniforms.uVentoBase = vento.porte.uVentoBase;
    sh.uniforms.uSopro = vento.porte.uSopro ?? { value: new Float32Array(8) };
    sh.uniforms.uSoproBaixo = UNIFORME_SOPRO_BAIXO; // B50f: os sopros somados (onda e mola)
    sh.uniforms.uFloresNoVento = uFloresNoVento;
    sh.uniforms.uFlorCartao = { value: cartao };
    sh.vertexShader =
      `uniform float uVentoTime;\nuniform vec2 uVentoDir;\nuniform float uVentoForca;\nuniform float uFloresNoVento;\nattribute vec2 aRasteira;\nattribute float aParte;\nattribute vec3 aMiolo;\nvarying float vRasteiraParte;\nvarying vec2 vRasteiraUv;\nvarying vec3 vMiolo;\n${GLSL_VENTO_PORTE}${GLSL_FLOR_VENTO}` +
      sh.vertexShader.replace('#include <begin_vertex>', GLSL_RASTEIRA_VENTO + GLSL_RASTEIRA_PARTE);
    sh.fragmentShader = `uniform sampler2D uFlorCartao;\nvarying float vRasteiraParte;\nvarying vec2 vRasteiraUv;\nvarying vec3 vMiolo;\n` +
      sh.fragmentShader.replace('#include <color_fragment>', GLSL_FLOR_CARTAO);
  };
  mat.customProgramCacheKey = () => 'cenario-rasteira-vento-r17';
}

export function criarCenarioVivoView(scene: THREE.Scene, semente: number, vento?: VentoDaRasteira, opcoes: OpcoesCenarioView = {}): CenarioVivoView {
  const sim = new CenarioVivo(semente);
  const relogio = opcoes.relogio ?? ((): number => performance.now());
  // FL1: o teto da rasteira cresce com o fator do chão da mata (lido ao criar, depois do `main` fixá-lo).
  const MAX_PLANTAS = maxPlantasCena();
  const MAX_PONTOS = MAX + MAX_PLANTAS;
  const D = DEFS_CENA.desenho;
  const VN = D.vagalume_novo, BN = D.borboleta_nova, LN = D.libelula_nova;

  const instancias = (geo: THREE.BufferGeometry, max: number, nome: string, lado: THREE.Side = THREE.FrontSide): THREE.InstancedMesh => {
    const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff, side: lado }), max);
    im.name = nome;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    im.frustumCulled = false;
    im.castShadow = false;
    im.receiveShadow = false;
    im.count = 0;
    return im;
  };
  const comAtributoBrilho = (im: THREE.InstancedMesh, max: number): THREE.InstancedBufferAttribute => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    a.setUsage(THREE.DynamicDrawUsage);
    im.geometry.setAttribute('brilho', a);
    comBrilho(im.material as THREE.MeshLambertMaterial);
    return a;
  };
  // R18e: uma malha só com o icosaedro, o esquilo e o buraco (`geometriaDoCenario`).
  const formas = instancias(geometriaDoCenario(), MAX_FORMAS, 'cenario-formas', THREE.DoubleSide);
  const brilhoFormas = comAtributoBrilho(formas, MAX_FORMAS);
  const poseCena = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FORMAS * 4), 4);
  poseCena.setUsage(THREE.DynamicDrawUsage);
  formas.geometry.setAttribute('aPoseCena', poseCena);
  comFormaDoEsquilo(formas.material as THREE.MeshLambertMaterial);
  // A asa: um quadrado no plano do chão, da raiz (z = 0) à ponta (z = 1).
  const asaGeo = new THREE.PlaneGeometry(1, 1);
  asaGeo.rotateX(-Math.PI / 2);
  asaGeo.translate(0, 0, 0.5);
  const asas = instancias(asaGeo, MAX_ASAS, 'cenario-asas', THREE.DoubleSide);
  const brilhoAsas = comAtributoBrilho(asas, MAX_ASAS);
  // R17: a 2ª cor e a metade do atlas (0 borboleta, 1 libélula) por asa.
  const asaInfo = new THREE.InstancedBufferAttribute(new Float32Array(MAX_ASAS * 4), 4);
  asaInfo.setUsage(THREE.DynamicDrawUsage);
  asas.geometry.setAttribute('asaInfo', asaInfo);
  const DT = D.detalhe;
  comDesenhoDasAsas(asas.material as THREE.MeshLambertMaterial, texturaDeDados(pixelsAtlasAsas(DT.textura_px), 2 * DT.textura_px, DT.textura_px), DT.tinta);
  const rasteira = instancias(geometriaRasteira(DT.cartao_flor), MAX_PLANTAS, 'cenario-rasteira');
  rasteira.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  // R11: a altura do topo e o tipo (cabeça/moita) por instância, para o vento.
  const aRasteira = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PLANTAS * 2), 2);
  rasteira.geometry.setAttribute('aRasteira', aRasteira);
  // R17: a cor do miolo de cada flor (a da espécie; a moita não usa).
  const aMiolo = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PLANTAS * 3), 3);
  rasteira.geometry.setAttribute('aMiolo', aMiolo);
  const mioloDaCor = new Map<number, number>();
  for (const [nome, cor] of Object.entries(DEFS_CENA.flores)) if (DT.miolos[nome] !== undefined) mioloDaCor.set(cor, DT.miolos[nome]);
  comVentoDaFlor(rasteira.material as THREE.MeshLambertMaterial, vento ?? {
    wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0 } },
    porte: criarUniformesPassagem(),
  }, texturaDeDados(pixelsCartaoFlor(DT.textura_px), DT.textura_px, DT.textura_px));

  const novosPontos = (max: number, nome: string, mat: THREE.PointsMaterial): { pos: Float32Array; cor: Float32Array; geo: THREE.BufferGeometry; obj: THREE.Points } => {
    const pos = new Float32Array(max * 3), cor = new Float32Array(max * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(cor, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    const obj = new THREE.Points(geo, mat);
    obj.name = nome;
    obj.frustumCulled = false;
    return { pos, cor, geo, obj };
  };
  const pontos = novosPontos(MAX_PONTOS, 'cenario-pontos', new THREE.PointsMaterial({ size: D.ponto_m, vertexColors: true, sizeAttenuation: true }));
  const disco = new THREE.DataTexture(pixelsDiscoSuave(VN.textura_px, VN.miolo, VN.halo), VN.textura_px, VN.textura_px, THREE.RGBAFormat);
  disco.colorSpace = THREE.SRGBColorSpace;
  disco.magFilter = THREE.LinearFilter;
  disco.minFilter = THREE.LinearFilter;
  disco.generateMipmaps = false;
  disco.needsUpdate = true;
  // R10: o vagalume é o disco suave (fixo desde o R19).
  const luzes = novosPontos(MAX, 'cenario-vagalumes', new THREE.PointsMaterial({
    map: disco, size: VN.px, vertexColors: true, sizeAttenuation: false, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  scene.add(formas, asas, rasteira, pontos.obj, luzes.obj);

  const o = new THREE.Object3D();
  o.rotation.order = 'YXZ';
  const c = new THREE.Color(), c2 = new THREE.Color();
  /** Altura do chão de cada ser (só reconsulta quando ele anda) e de cada planta. */
  const alturas = new Map<string, { x: number; z: number; y: number }>();
  const alturaSer = (s: Ser, x: number, z: number, m: MundoCenaView, tol: number): number => {
    const a = alturas.get(s.id);
    if (a && Math.abs(a.x - x) < tol && Math.abs(a.z - z) < tol) return a.y;
    const y = m.altura(x, z);
    alturas.set(s.id, { x, z, y });
    return y;
  };
  let chaoPlantas = new WeakMap<Planta, { chao: number; crescer: number; fora: boolean }>();
  const chaoPlanta = (p: Planta, m: MundoCenaView): { chao: number; crescer: number; fora: boolean } => {
    let a = chaoPlantas.get(p);
    if (a === undefined) {
      a = { chao: m.altura(p.x, p.z), crescer: m.grama ? m.grama(p.x, p.z) : 1, fora: m.semPlanta?.(p.x, p.z) ?? false };
      chaoPlantas.set(p, a);
    }
    return a;
  };

  let tempo = 0;
  /** As plantas de longe (pontos) ficam no começo do buffer de pontos, refeitas com a rasteira. */
  let pontosPlantas = 0;
  let versaoDesenhada = -1;
  let refX = Infinity, refZ = Infinity;
  let ultimos = { formas: 0, asas: 0, rasteira: 0, pontos: 0, vagalumes: 0, chamadas: 0 };

  const ponto = (alvo: { pos: Float32Array; cor: Float32Array }, i: number, x: number, y: number, z: number, cor: THREE.Color, k = 1): void => {
    alvo.pos[i * 3] = x; alvo.pos[i * 3 + 1] = y; alvo.pos[i * 3 + 2] = z;
    alvo.cor[i * 3] = cor.r * k; alvo.cor[i * 3 + 1] = cor.g * k; alvo.cor[i * 3 + 2] = cor.b * k;
  };

  /**
   * AC19: o chão das plantas da lista nova, aos poucos (`PREPARO_PLANTAS`).
   * O cache do chão não é mais zerado a cada lista: a planta da mancha é o
   * mesmo objeto (guardado em `sim.manchas`) e o chão dela só muda com o
   * relevo (`chaoMudou`). `true` quando a lista inteira está pronta.
   */
  let versaoPreparo = -1, iPreparo = 0, msPlantas = 0;
  const preparo = { quadros: 0, plantas: 0, maiorPorQuadro: 0 };
  const prepararPlantas = (j: JogadorMicro, m: MundoCenaView, orcamentoMs: number): boolean => {
    if (versaoPreparo !== sim.versaoPlantas) {
      versaoPreparo = sim.versaoPlantas;
      iPreparo = 0;
    }
    const lista = sim.plantas;
    const prazo = relogio() + orcamentoMs;
    const alcance = D.flor_perto_m + PREPARO_PLANTAS.folga_m;
    let feitas = 0;
    let pronta = true;
    for (; iPreparo < lista.length; iPreparo++) {
      const p = lista[iPreparo];
      if (chaoPlantas.has(p) || (!p.flor && Math.hypot(p.x - j.x, p.z - j.z) > alcance)) continue;
      if (feitas > 0 && relogio() >= prazo) { pronta = false; break; }
      // A área de grama nova é a conta cara: ela anda por linhas, e a planta espera.
      if (m.prepararGrama && !m.prepararGrama(p.x, p.z, prazo)) { pronta = false; feitas++; break; }
      chaoPlanta(p, m);
      feitas++;
    }
    if (feitas > 0) {
      preparo.quadros++;
      preparo.plantas += feitas;
      preparo.maiorPorQuadro = Math.max(preparo.maiorPorQuadro, feitas);
    }
    return pronta;
  };

  /** A rasteira de perto e as flores de longe (pontos): só quando a lista muda ou ela anda 1,5 m. */
  const refazerPlantas = (j: JogadorMicro, m: MundoCenaView, orcamentoMs: number): void => {
    if (sim.versaoPlantas === versaoDesenhada && Math.hypot(j.x - refX, j.z - refZ) < 1.5) return;
    // AC19: lista nova — o desenho anterior fica até o chão de todas estar lido.
    if (sim.versaoPlantas !== versaoDesenhada && !prepararPlantas(j, m, orcamentoMs)) return;
    versaoDesenhada = sim.versaoPlantas;
    refX = j.x;
    refZ = j.z;
    let nr = 0, np = 0;
    for (const p of sim.plantas) {
      const longe = Math.hypot(p.x - j.x, p.z - j.z) > D.flor_perto_m;
      if (longe && !p.flor) continue;
      const { chao, crescer, fora } = chaoPlanta(p, m);
      if (fora) continue;
      // Fração fixa por planta (o lugar dela): umas mais escondidas que outras.
      const h = (Math.abs(Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453)) % 1;
      const topo = topoDaPlanta(crescer, h);
      c.setHex(p.cor);
      if (longe) {
        ponto(pontos, np++, p.x, chao + topo, p.z, c);
        continue;
      }
      // A flor: o cartão deitado com o miolo (R17) no topo; a folhagem: uma
      // moita baixa com o topo no topo (nunca abaixo do chão).
      if (p.flor) {
        o.position.set(p.x, chao + topo, p.z);
        o.scale.set(p.tam, p.tam * 0.5, p.tam);
      } else {
        o.position.set(p.x, chao + Math.max(p.tam * 0.15, topo - p.tam * 0.4), p.z);
        o.scale.set(p.tam, p.tam * 0.4, p.tam * 0.8);
      }
      o.rotation.set(0, (p.x * 7.3 + p.z * 3.1) % 6.28, 0);
      o.updateMatrix();
      rasteira.setMatrixAt(nr, o.matrix);
      rasteira.setColorAt(nr, c);
      aRasteira.setXY(nr, topo, p.flor ? 1 : 0);
      c2.setHex(mioloDaCor.get(p.cor) ?? MIOLO_PADRAO);
      aMiolo.setXYZ(nr, c2.r, c2.g, c2.b);
      nr++;
    }
    rasteira.count = nr;
    rasteira.instanceMatrix.needsUpdate = true;
    aRasteira.needsUpdate = true;
    aMiolo.needsUpdate = true;
    if (rasteira.instanceColor) rasteira.instanceColor.needsUpdate = true;
    pontosPlantas = np;
  };

  return {
    sim,
    quadro(dt, j, ctx, m, fugindo, extra) {
      tempo += dt;
      // R10: borboleta e libélula no tamanho novo (fixo desde o R19).
      const kb = BN.x;
      sim.passo(dt, j, ctx, m, fugindo, extra);
      const tPlantas = relogio();
      refazerPlantas(j, m, opcoes.orcamentoMs ?? PREPARO_PLANTAS.orcamentoMs);
      msPlantas = relogio() - tPlantas;
      if (alturas.size > MAX * 4) alturas.clear();
      let nf = 0, na = 0, np = pontosPlantas, nl = 0;
      /** `cor2` a 2ª cor do desenho; `metade` a do atlas (0 borboleta, 1 libélula). */
      const asa = (x: number, y: number, z: number, rumo: number, bate: number, larg: number, comp: number, cor: THREE.Color, brilho: number, cor2: THREE.Color, metade: number): void => {
        for (const lado of [1, -1]) {
          if (na >= MAX_ASAS) return;
          o.position.set(x, y, z);
          o.rotation.set(bate * lado, -rumo, 0);
          o.scale.set(larg, 1, comp * lado);
          o.updateMatrix();
          asas.setMatrixAt(na, o.matrix);
          asas.setColorAt(na, cor);
          brilhoAsas.setX(na, brilho);
          asaInfo.setXYZW(na, cor2.r, cor2.g, cor2.b, metade);
          na++;
        }
      };
      const corpo = (x: number, y: number, z: number, rumo: number, ex: number, ey: number, ez: number, cor: THREE.Color, brilho = 0): void => {
        if (nf >= MAX_FORMAS) return;
        o.position.set(x, y, z);
        o.rotation.set(0, -rumo, 0);
        o.scale.set(ex, ey, ez);
        o.updateMatrix();
        formas.setMatrixAt(nf, o.matrix);
        formas.setColorAt(nf, cor);
        brilhoFormas.setX(nf, brilho);
        poseCena.setXYZW(nf, DESENHO_CENA.ico, 0, 0, 0);
        nf++;
      };
      /** R18e: o esquilo em forma (a qualquer distância) e o buraco na casca dele, quando está à vista. */
      const esquilo = (s: Ser, t: number): void => {
        const or = orientacaoDoEsquilo(s, t);
        // A altura do chão no pé do tronco (não ao lado, onde o chão pode ser outro).
        const yChao = or.noTronco ? alturaSer(s, s.trX, s.trZ, m, 0.3) : alturaSer(s, s.x, s.z, m, 0.3);
        const ca = Math.cos(s.ang), sa = Math.sin(s.ang);
        if (s.buraco > 0.01 && nf < MAX_FORMAS) {
          // O círculo escuro na casca, do lado em que ele sobe, logo abaixo do 1º galho; aparece e some crescendo/encolhendo.
          const rb = raioDoTroncoEm(s.trR, s.trG) + 0.012;
          const k = s.buraco * s.buraco * (3 - 2 * s.buraco);
          o.position.set(s.trX + ca * rb, yChao + s.trG, s.trZ + sa * rb);
          o.rotation.set(0, -s.ang, 0);
          o.scale.setScalar(BURACO.raio * k);
          o.updateMatrix();
          formas.setMatrixAt(nf, o.matrix);
          formas.setColorAt(nf, c.setHex(COR.buraco));
          brilhoFormas.setX(nf, 0);
          poseCena.setXYZW(nf, DESENHO_CENA.buraco, 0, 0, 0);
          nf++;
        }
        if (s.toca >= 0.999 || nf >= MAX_FORMAS) return;
        const climbing = or.noTronco && s.estado === 'no_tronco' && !s.saindo && s.sobe < s.trG;
        const descendo = or.desce && (s.saindo || (s.alvo !== null && s.sobe > s.alvo.sobe));
        const correndo = s.estado === 'fugindo' || (s.alvo !== null && s.sobe <= 0);
        const andando = climbing || descendo || correndo || (s.toca > 0 && s.toca < 1);
        const p = poseDoBicho(t, s.fase, andando, s.estado === 'fugindo' ? 3.4 : climbing ? 2.6 : 1.8);
        // Entrando (ou saindo), encolhe e entra na casca.
        const k = (PISO_ESQUILO / COMPRIMENTO_BICHO.esquilo) * (1 - (1 - BURACO.encolhe) * s.toca);
        let x = s.x, y: number, z = s.z;
        if (or.noTronco) {
          // Os pés na casca (o corpo da sim fica a 7 cm dela), o corpo para fora.
          const r = raioDoTroncoEm(s.trR, s.sobe) + 0.012 - s.toca * 0.05;
          x = s.trX + ca * r;
          z = s.trZ + sa * r;
          y = yChao + s.sobe;
        } else {
          y = yChao + (correndo ? Math.abs(Math.sin(t * 13)) * 0.06 : 0);
        }
        o.position.set(x, y, z);
        o.rotation.set(0, -or.rumo, or.incl);
        o.scale.setScalar(k);
        o.updateMatrix();
        formas.setMatrixAt(nf, o.matrix);
        formas.setColorAt(nf, c.setHex(COR.esquilo));
        brilhoFormas.setX(nf, 0);
        poseCena.setXYZW(nf, DESENHO_CENA.esquilo, p.passada, p.cauda, s.toca);
        nf++;
      };
      for (const s of sim.seres.values()) {
        const t = tempo + s.fase * 17;
        // R18c: no clima ruim some aos poucos (o voador desce para a vegetação e encolhe; o esquilo, na copa).
        const al = s.alfa;
        if (al <= 0.02) continue;
        if (s.esp === 'vagalume') {
          // Deriva lenta sobre o capim e pisca (aditivo: apagado some).
          // R18: levado pelo vento (`der`), o enxame se espalha e sobe; depois volta.
          const dv = s.der;
          const x = s.casaX + (dv?.ox ?? 0) + Math.cos(t * 0.31 + s.fase * 7) * 0.9;
          const z = s.casaZ + (dv?.oz ?? 0) + Math.sin(t * 0.27 + s.fase * 5) * 0.9;
          const y = alturaSer(s, s.casaX, s.casaZ, m, 0.5) + s.alto + 0.3 * Math.sin(t * 0.5 + s.fase * 3) + 0.6 * (dv?.disp ?? 0);
          const brilho = Math.pow(Math.max(0, Math.sin(t * 1.7 + s.fase * 20)), 3);
          // Novo: a cor está na textura (miolo e halo); o vértice só dá o pisca.
          if (nl < MAX) {
            ponto(luzes, nl++, x, y - (1 - al) * s.alto, z, c.setRGB(1, 1, 1), (VN.brilho[0] + (VN.brilho[1] - VN.brilho[0]) * brilho) * al);
          }
          continue;
        }
        let x = s.x, z = s.z, y: number, rumo: number;
        if (s.esp === 'borboleta' || s.esp === 'libelula') {
          const lib = s.esp === 'libelula';
          // Laço em volta do lugar; a libélula mais larga e mais rápida.
          const r = lib ? 2 : 1.2, w = lib ? 0.9 : 0.5;
          // R18: empurrada pelo vento ou por um abalo (`der`), retoma o laço depois.
          const ox = s.der?.ox ?? 0, oz = s.der?.oz ?? 0;
          const fx = (tt: number): number => s.casaX + ox + Math.cos(tt * w + s.fase * 6) * r + Math.sin(tt * 1.3) * 0.3;
          const fz = (tt: number): number => s.casaZ + oz + Math.sin(tt * w * 1.4 + s.fase * 4) * r * 0.8;
          x = fx(t);
          z = fz(t);
          rumo = Math.atan2(fz(t + 0.05) - z, fx(t + 0.05) - x);
          y = alturaSer(s, s.casaX, s.casaZ, m, 0.5) + s.alto * (0.3 + 0.7 * al) + (lib ? 0.08 * Math.sin(t * 2) : 0.22 * Math.abs(Math.sin(t * 2.6))) + 0.5 * (s.der?.disp ?? 0);
        } else {
          // R18e: o esquilo (e o buraco dele) em forma, a qualquer distância.
          esquilo(s, t);
          continue;
        }
        // R17: a borboleta segue forma (com o desenho) mais longe; são poucas.
        const longe = Math.hypot(x - j.x, z - j.z) > (s.esp === 'borboleta' ? DT.borboleta_perto_m : D.perto_m);
        if (s.esp === 'borboleta') {
          const cores = BN.cores;
          const k = Math.floor(s.fase * cores.length) % cores.length;
          c.setHex(cores[k]);
          c2.setHex(DT.cores2_borboleta[k % DT.cores2_borboleta.length]);
        } else c.setHex(LN.corpo);
        if (longe) {
          if (np < MAX_PONTOS) ponto(pontos, np++, x, y, z, c);
          continue;
        }
        if (s.esp === 'borboleta') {
          const kba = kb * al;
          asa(x, y, z, rumo, 0.9 * Math.sin(t * 16), 0.09 * kba, 0.11 * kba, c, BN.brilho, c2, 0);
          corpo(x, y, z, rumo, 0.05 * kba, 0.015 * kba, 0.015 * kba, c.setHex(COR.corpoBorboleta));
        } else {
          const kl = LN.x * al;
          corpo(x, y, z, rumo, 0.1 * kl, 0.014 * kl, 0.014 * kl, c, LN.brilho);
          // R17: dois pares batendo sem parar, agitados: ritmo próprio de cada
          // uma (~8–10 Hz), o par de trás defasado e um tremor na amplitude.
          const LB = DT.libelula_bate;
          const fase = t * (LB.rad_s[0] + (LB.rad_s[1] - LB.rad_s[0]) * ((s.fase * 7.31) % 1));
          const amp = LB.amplitude * (1 - LB.tremor + LB.tremor * Math.sin(t * 7.3 + s.fase * 11));
          c.setHex(LN.asa);
          const ux = Math.cos(rumo) * kl, uz = Math.sin(rumo) * kl;
          asa(x + ux * 0.04, y + 0.01 * kl, z + uz * 0.04, rumo, amp * Math.sin(fase), 0.035 * kl, 0.1 * kl, c, LN.brilho, c, 1);
          asa(x + ux * 0.004, y + 0.01 * kl, z + uz * 0.004, rumo, amp * Math.sin(fase - LB.fase_tras), 0.035 * kl, 0.095 * kl, c, LN.brilho, c, 1);
        }
      }
      formas.count = nf;
      formas.visible = nf > 0;
      formas.instanceMatrix.needsUpdate = true;
      if (formas.instanceColor) formas.instanceColor.needsUpdate = true;
      brilhoFormas.needsUpdate = true;
      poseCena.needsUpdate = true;
      asas.count = na;
      asas.visible = na > 0;
      asas.instanceMatrix.needsUpdate = true;
      if (asas.instanceColor) asas.instanceColor.needsUpdate = true;
      brilhoAsas.needsUpdate = true;
      asaInfo.needsUpdate = true;
      rasteira.visible = rasteira.count > 0;
      pontos.geo.setDrawRange(0, np);
      pontos.obj.visible = np > 0;
      (pontos.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (pontos.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      luzes.geo.setDrawRange(0, nl);
      luzes.obj.visible = nl > 0;
      (luzes.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (luzes.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      const chamadas = [nf, na, rasteira.count, np, nl].filter((n) => n > 0).length;
      ultimos = { formas: nf, asas: na, rasteira: rasteira.count, pontos: np, vagalumes: nl, chamadas };
    },
    chamar(x, z, m, noite) {
      return sim.chamar(x, z, m, noite);
    },
    chaoMudou() {
      chaoPlantas = new WeakMap();
      alturas.clear();
      versaoDesenhada = -1;
      versaoPreparo = -1;
    },
    antecipar(x, z, posicao, m) {
      sim.prepararManchas(x, z, m, posicao);
      refazerPlantas({ x, z, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false }, m, Infinity);
    },
    plantasMs: () => msPlantas,
    estado() {
      return { ...sim.estado(), desenho: { ...ultimos }, preparo: { ...preparo, pontosPlantas } };
    },
  };
}
