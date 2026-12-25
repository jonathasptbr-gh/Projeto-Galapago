import { A_MAIS_MAX, VISTA_LARGA, tetoNaVista } from './sim/vista_larga';
import * as THREE from 'three';
import type { JogadorMicro } from './sim/microfauna';
import { leituraContinua, type TrocaDeJanela } from './sim/continuidade';
import { GLSL_FLOR_VENTO } from './sim/flor_vento';
import { GLSL_VENTO_PORTE, GLSL_VENTO_TOPO } from './sim/vento_porte';
import { subirAte } from './subir_atributo';
import { VistaDosBichos } from './vista_bichos';
import { criarUniformesPassagem, ligarVentoPorte, type UniformesPassagem } from './flora_vento';
import { GLSL_PASSAGEM } from './sim/passagem';
import type { WindUniforms } from './world';
import type { UniformesVentoPorte } from './pendulo_view';
import { CASCA_M, CenarioVivo, DEFS_CENA, maxPlantasCena, meiaLarguraNaCasca, pontoNaCasca, type ContextoCena, type ExtraCena, type MundoCena, type Planta, type Ser } from './sim/cenario_vivo';
import {
  BOCA_LADO, COMPRIMENTO_BICHO, GLSL_BICHO_ANIMA, GLSL_ESQUILO, TOM_BICHO, desenharEsquilo, disco, facesDoIcosaedro, geometriaDaMalha, moverEsquilo,
  novaMalhaBicho, triBicho, type CorpoEsquilo,
} from './bichos_forma';
import { virarPara } from './sim/imagem';
import { GRAMA_SOME } from './sim/grama_lote';
import { smoothstep } from './sim/rng';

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
 * - **rasteira** (`InstancedMesh` de roseta + cartão, `geometriaRasteira`):
 *   de perto, a flor (R17: cartão deitado com pétalas e miolo) e
 *   a roseta da folhagem rasteira, refeitas só quando a lista ou o lado
 *   perto/longe muda. R10: o topo fica DENTRO da grama local
 *   (`flores_na_grama`), meio escondido às vezes; o ponto de longe acompanha.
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
}

/**
 * AC19: o preparo do chão das plantas novas, por quadro. O cenário vivo lê o
 * chão (altura, grama, cratera) das plantas que entram na lista aos poucos —
 * no máximo `orcamentoMs` por quadro (pelo menos uma planta) — e só redesenha a rasteira quando todas estão prontas; até lá fica
 * o desenho anterior. `relogio` é o de `performance.now()` (o teste troca).
 */
export const PREPARO_PLANTAS = {
  orcamentoMs: 2,
  /** Além de `flor_perto_m`, quanto a folhagem já entra preparada (m; > a diagonal da célula de 5 m). */
  folga_m: 8,
};
/** DS20: a leitura do chão de uma planta olha até tantos m em volta dela (a encosta). */
const FOLGA_CHAO_M = 2;
/** DS20: com tantas mudanças do chão guardadas, tudo é relido, aos poucos, e a lista recomeça. */
export const MAX_EDICOES = 256;
export interface OpcoesCenarioView {
  /** A câmera que desenha a cena: os seres fora da vista dela ficam sem desenho. Sem ela, todos. */
  camera?: () => THREE.Camera | null;
  orcamentoMs?: number;
  relogio?: () => number;
}

/**
 * Altura do topo da planta acima do chão (m). Na grama (R10): `fracao` (de
 * `h`, 0–1, fixo por planta) da grama local, nunca abaixo de `min_m`.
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
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r;
      const a = 1 - smoothstep(0.2, 1, d);
      const k = smoothstep(0.15, 0.55, d);
      const i = (y * n + x) * 4;
      px[i] = Math.round((cm.r + (ch.r - cm.r) * k) * 255);
      px[i + 1] = Math.round((cm.g + (ch.g - cm.g) * k) * 255);
      px[i + 2] = Math.round((cm.b + (ch.b - cm.b) * k) * 255);
      px[i + 3] = Math.round(a * 255);
    }
  }
  return px;
}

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
    const miolo = 1 - smoothstep(0.24, 0.3, r);
    const sombra = (0.72 + 0.28 * petala) * (0.85 + 0.15 * smoothstep(0.3, 0.5, r));
    return [miolo, miolo > 0.5 ? 1 : sombra, 0, 1];
  });
  return px;
}

/** As folhas da roseta: as de fora deitadas, as de dentro de pé (rumo em voltas, comprimento, altura do meio e da ponta). */
const FOLHAS_ROSETA: readonly (readonly [number, number, number, number])[] = [
  [0.0, 1.0, 0.15, -0.55], [0.21, 0.86, 0.3, -0.3], [0.4, 0.98, 0.1, -0.6], [0.61, 0.84, 0.35, -0.2], [0.8, 0.94, 0.2, -0.45],
  [0.1, 0.5, 0.55, 1.0], [0.45, 0.56, 0.45, 0.85], [0.74, 0.46, 0.5, 0.95],
];

/**
 * A folhagem rasteira: uma roseta de folhas soltas, do raio 1, com o pé em
 * y = -1 (2 triângulos por folha, dobrada no meio). `uv`: x de borda a borda,
 * y do pé à ponta. No chão nu ela aparece inteira: tem de ler como planta.
 */
function geometriaRoseta(): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [];
  for (const [volta, comp, meio, ponta] of FOLHAS_ROSETA) {
    const a = volta * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), larg = 0.17 + 0.09 * comp;
    const v = (r: number, lado: number, y: number, t: number): readonly [number[], number[]] =>
      [[c * r - s * lado * larg, y, s * r + c * lado * larg], [0.5 + 0.5 * lado, t]];
    const pe = v(0.04, 0, -1, 0), esq = v(comp * 0.55, -1, meio, 0.5), dir = v(comp * 0.55, 1, meio, 0.5), fim = v(comp, 0, ponta, 1);
    for (const [p, t] of [pe, dir, esq, esq, dir, fim]) { pos.push(...p); uv.push(...t); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/**
 * R17 — a rasteira numa malha só (uma chamada): a roseta da folhagem (16
 * triângulos, `aParte` 0), o cartão deitado da flor (2 triângulos, `aParte`
 * 1, `cartao` de lado em unidades do tamanho) e o caule dela (R39: um prisma
 * de 3 lados, 6 triângulos, `aParte` 2; `y` vai de 0 no chão a 1 na flor e o
 * vértice o estica até o chão). O vértice fecha num ponto a parte que não é a
 * da instância (a folhagem sem cartão nem caule; a flor sem roseta).
 */
export function geometriaRasteira(cartao: number): THREE.BufferGeometry {
  const plano = new THREE.PlaneGeometry(cartao, cartao).rotateX(-Math.PI / 2).toNonIndexed();
  const caule = new THREE.CylinderGeometry(1, 1, 1, 3, 1, true).translate(0, 0.5, 0).toNonIndexed();
  const partes = [geometriaRoseta(), plano, caule];
  const g = new THREE.BufferGeometry();
  for (const nome of ['position', 'normal', 'uv']) {
    const tam = partes[0].getAttribute(nome).itemSize;
    const juntos = partes.flatMap((p) => Array.from(p.getAttribute(nome).array as Float32Array));
    g.setAttribute(nome, new THREE.Float32BufferAttribute(juntos, tam));
  }
  g.setAttribute('aParte', new THREE.Float32BufferAttribute(partes.flatMap((p, i) => new Array<number>(p.getAttribute('position').count).fill(i)), 1));
  return g;
}

export interface CenarioVivoView {
  /** R18: `extra` traz os abalos e o vento que leva os voadores. B74: `escala` é a do alvo da cena (1 = tela), que o vagalume, em px, acompanha. */
  quadro(dt: number, j: JogadorMicro, ctx: ContextoCena, m: MundoCenaView, fugindo: readonly { x: number; z: number }[], extra?: ExtraCena, escala?: number): void;
  chamar(x: number, z: number, m: MundoCenaView, noite: boolean): number;
  /**
   * R17 (d): o chão mudou (cratera, aterro): relê a altura das plantas e dos
   * seres no próximo quadro (antes a flor ficava no ar sobre a cratera).
   */
  chaoMudou(onde: { x: number; z: number; raio: number }): void;
  /** DS20: a janela andou: relê só o chão do que ela alcança e o dos `lugares` (lajes que entraram ou saíram), do quadro seguinte em diante. */
  janelaMudou(troca: TrocaDeJanela, lugares?: readonly { x: number; z: number; raio: number }[]): void;
  /** B62: a lista de árvores mudou; os esquilos relêem os troncos (com `troca`, só os que ela alcança). */
  troncosMudaram(troca?: TrocaDeJanela): void;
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

const MAX = tetoNaVista(DEFS_CENA.populacao.max, DEFS_CENA.populacao.raio_m, A_MAIS_MAX) + 16;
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
/**
 * R18e/R18d: o comprimento desenhado do esquilo (m, focinho à ponta da
 * cauda), o mesmo de perto e de longe. O real é ~0,4 m; o piso de leitura é o
 * de longe (antes, de longe, um ponto de 0,13 m que se perdia), no padrão do
 * pássaro (0,5 m).
 */
export const PISO_ESQUILO = 0.5;
/** O queixo do esquilo, visto dos pés (unidades da malha e rad), e a altura (m) no tronco abaixo da qual ele pode tocar o chão. */
const CABECA = { raio: 0.415, angulo: 0.268 } as const, PE_DO_TRONCO_M = 0.5;
/** A queda (m/s) do esquilo desenhado, no máximo. */
const QUEDA_MS = 6;
/** R18e: o raio do buraco na casca (m) e a fração da largura do tronco em que ele cabe. */
const BURACO = { raio: 0.075, cabe: 0.8 } as const;
/** R25: da beira do buraco (onde o corpo começa a dobrar) ao meio dele, e até onde o esquilo anda para caber inteiro (unidades da malha). */
const PASSA_BOCA = { meio: 0.17, entra: 0.92, sai: 0.36 } as const;

/**
 * R18e: a malha única das formas do cenário — o icosaedro (raio 1), o
 * esquilo (unidades da malha, `COMPRIMENTO_BICHO.esquilo`) e o buraco (disco
 * de raio 1 virado para +x, o miolo um pouco à frente para abraçar a casca).
 */
export function geometriaDoCenario(): THREE.BufferGeometry {
  const m = novaMalhaBicho();
  for (const [a, b, c] of facesDoIcosaedro()) triBicho(m, a, b, c, [0, 0, 0], PARTE_CENA.ico, TOM_BICHO.dorso);
  desenharEsquilo(m, PARTE_CENA.esquilo, PARTE_CENA.esquiloMove);
  disco(m, [0, 0, 0], [0, 1, 0], [0, 0, 1], 1, 8, PARTE_CENA.buraco, TOM_BICHO.escuro, -0.12);
  return geometriaDaMalha(m);
}

/**
 * R18e: o esquilo e o buraco no material das formas (por cima do brilho, no
 * mesmo programa). Por instância, `aPoseCena` (desenho, patas da frente,
 * patas de trás, cauda) e `aCorpo` (arqueia, estica, curva, boca):
 * `GLSL_ESQUILO`. O que passou da boca do buraco escurece.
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
attribute vec3 aEstica;
attribute vec4 aPoseCena;
attribute vec4 aCorpo;
${GLSL_BICHO_ANIMA}
${GLSL_ESQUILO}
bool cenaMostra() {
  float d = aPoseCena.x;
  if (d < 0.5) return aParte < 0.5;
  if (d < 1.5) return aParte > 0.5 && aParte < 2.5;
  return aParte > 2.5;
}`)
      .replace('#include <color_vertex>', `#include <color_vertex>
bool cenaEsquilo = aPoseCena.x > 0.5 && aPoseCena.x < 1.5;
vec3 cenaP = cenaEsquilo ? esquiloPonto(position, aEstica, aOsso, aPoseCena, aCorpo) : position;
float cenaToca = cenaEsquilo ? esquiloNaToca(cenaP, aCorpo.w) : 0.0;
#ifdef USE_INSTANCING_COLOR
  vec3 cenaCor = instanceColor.rgb;
  if (aTom > 0.5 && aTom < 1.5) cenaCor = mix(cenaCor, vec3(0.86, 0.74, 0.55), 0.7);
  else if (aTom > 1.5 && aTom < 2.5) cenaCor = mix(cenaCor, vec3(0.7, 0.42, 0.38), 0.55);
  else if (aTom > 3.5) cenaCor = vec3(0.025, 0.02, 0.018);
  vColor.rgb = cenaCor * (1.0 - 0.85 * min(1.0, cenaToca / 0.15));
#endif`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
if (cenaEsquilo) {
  objectNormal = esquiloNormal(objectNormal, aOsso, aPoseCena, aCorpo, cenaToca);
  cenaP = esquiloEntra(cenaP, aCorpo.w);
}
if (!cenaMostra()) cenaP = vec3(0.0);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
transformed = cenaP;`);
  };
  mat.customProgramCacheKey = () => 'cenario-formas-r34';
}

/**
 * R18e: para onde o esquilo aponta. `rumo` (rad, no chão) e `incl` (rad, o
 * focinho para cima +, para baixo −). No tronco subindo, de frente para a
 * casca e de cabeça para cima (R25: e entra no buraco de cabeça); **saindo do buraco e
 * descendo, de costas para o tronco e de cabeça para baixo**; no chão, de nível.
 * Sem a árvore, cai de nível, de costas para onde ela estava.
 */
export function orientacaoDoEsquilo(s: Ser, t: number): { rumo: number; incl: number; noTronco: boolean; desce: boolean } {
  const noTronco = s.estado === 'no_tronco' || (s.sobe > 0 && s.estado !== 'sem_arvore');
  if (noTronco) {
    const desce = s.saindo || s.recua || (s.estado === 'livre' && s.sobe > 0);
    return desce ? { rumo: s.ang, incl: -Math.PI / 2, noTronco, desce } : { rumo: s.ang + Math.PI, incl: Math.PI / 2, noTronco, desce };
  }
  let rumo: number;
  if (s.estado === 'fugindo') rumo = Math.atan2(s.trZ - s.z, s.trX - s.x);
  else if (s.alvo) rumo = Math.atan2(s.alvo.z - s.z, s.alvo.x - s.x);
  else if (s.estado === 'sem_arvore') rumo = s.ang;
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

/** R39: o raio do caule (m): mais grosso que o de verdade, para dar um pixel e meio na câmera de jogo. */
const CAULE_RAIO = 0.012;

/**
 * R11 (`sim/flor_vento`): a rasteira balança como o capim da mesma altura no
 * mesmo ponto — brisa, rajada e o sopro do bote pela mola rápida do B41. A
 * cabeça da flor anda inteira com a ponta e o caule vai do chão até ela; a
 * moita de folhagem dobra pelo alto e o pé fica. A instância só gira em Y e escala:
 * o empurrão do mundo vai ao local pelas colunas. `aRasteira` = (altura do
 * topo em m, 1 = cabeça rígida / 0 = moita).
 */
export const GLSL_RASTEIRA_VENTO = `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 rasteiraBase = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
        mat3 rasteiraRot = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
        float rasteiraH = max(aRasteira.x, 0.05);
        // R39: o caule, da flor (a origem da instância) ao chão, rasteiraH abaixo.
        if (aParte > 1.5) {
          transformed.xz = position.xz * ${CAULE_RAIO.toFixed(4)} / max(length(rasteiraRot[0]), 1e-4);
          transformed.y = (position.y - 1.0) * rasteiraH / max(length(rasteiraRot[1]), 1e-4);
        }
        float rasteiraPeso = aParte > 1.5 ? position.y : aRasteira.y > 0.5 ? 1.0 : clamp(0.5 + 0.5 * position.y, 0.0, 1.0);
        vec2 rasteiraEmpurra = florEmpurra(rasteiraBase.xz, rasteiraH) * rasteiraPeso;
        // FL1: só a flor acena para a criatura que passa; a moita fica.
        if (aRasteira.y > 0.5) rasteiraEmpurra += florAceno(rasteiraBase.xz, rasteiraH) * rasteiraPeso;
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
      transformed *= 1.0 - abs(min(aParte, 1.0) - step(0.5, aRasteira.y));`;

const GLSL_FLOR_CARTAO = `#include <color_fragment>
      if (vRasteiraParte > 1.5) {
        diffuseColor.rgb = vec3(0.2, 0.33, 0.12);
      } else if (vRasteiraParte < 0.5) {
        // A folha: escura no pé, clara na ponta, com a nervura.
        float florNervura = 1.0 - smoothstep(0.02, 0.09, abs(vRasteiraUv.x - 0.5));
        diffuseColor.rgb *= mix(0.5, 1.15, vRasteiraUv.y) * (1.0 + 0.3 * florNervura);
      } else {
        vec4 florDesenho = texture2D(uFlorCartao, vRasteiraUv);
        if (florDesenho.a < 0.5) discard;
        diffuseColor.rgb = mix(diffuseColor.rgb, vMiolo, florDesenho.r) * florDesenho.g;
      }`;

/** R11: liga o vento da flor no material da rasteira (só uniforms; nenhuma chamada a mais). R17: e o cartão da flor. */
function comVentoDaFlor(mat: THREE.MeshLambertMaterial, vento: VentoDaRasteira, cartao: THREE.Texture): void {
  mat.onBeforeCompile = (sh) => {
    ligarVentoPorte(sh.uniforms, vento.wind, vento.porte);
    // FL1: a passada da criatura, os mesmos buffers da grama.
    const { uPassagem, uPassagemCaixa, uPassagemGrupos } = vento.porte as UniformesPassagem;
    Object.assign(sh.uniforms, { uPassagem, uPassagemCaixa, uPassagemGrupos });
    sh.uniforms.uFlorCartao = { value: cartao };
    sh.vertexShader =
      `${GLSL_VENTO_TOPO}attribute vec2 aRasteira;\nattribute float aParte;\nattribute vec3 aMiolo;\nvarying float vRasteiraParte;\nvarying vec2 vRasteiraUv;\nvarying vec3 vMiolo;\n${GLSL_VENTO_PORTE}${GLSL_PASSAGEM}${GLSL_FLOR_VENTO}` +
      sh.vertexShader.replace('#include <begin_vertex>', GLSL_RASTEIRA_VENTO + GLSL_RASTEIRA_PARTE);
    sh.fragmentShader = `uniform sampler2D uFlorCartao;\nvarying float vRasteiraParte;\nvarying vec2 vRasteiraUv;\nvarying vec3 vMiolo;\n` +
      sh.fragmentShader.replace('#include <color_fragment>', GLSL_FLOR_CARTAO);
  };
  mat.customProgramCacheKey = () => 'cenario-rasteira-vento-lc8';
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
  // R34: a espinha, a cauda e a boca do buraco (só o esquilo usa).
  const corpoCena = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FORMAS * 4), 4);
  corpoCena.setUsage(THREE.DynamicDrawUsage);
  formas.geometry.setAttribute('aCorpo', corpoCena);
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
  // Dos dois lados: a folha de dentro da roseta que se inclina para a câmera mostra o avesso.
  const rasteira = instancias(geometriaRasteira(DT.cartao_flor), MAX_PLANTAS, 'cenario-rasteira', THREE.DoubleSide);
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
  const pontos = novosPontos(MAX_PONTOS, 'cenario-pontos', new THREE.PointsMaterial({ size: D.ponto_m, vertexColors: true, sizeAttenuation: false }));
  const disco = new THREE.DataTexture(pixelsDiscoSuave(VN.textura_px, VN.miolo, VN.halo), VN.textura_px, VN.textura_px, THREE.RGBAFormat);
  disco.colorSpace = THREE.SRGBColorSpace;
  disco.magFilter = THREE.LinearFilter;
  disco.minFilter = THREE.LinearFilter;
  disco.generateMipmaps = false;
  disco.needsUpdate = true;
  // R10: o vagalume é o disco suave (fixo desde o R19).
  const matLuzes = new THREE.PointsMaterial({
    map: disco, size: VN.px, vertexColors: true, sizeAttenuation: false, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  });
  const luzes = novosPontos(MAX, 'cenario-vagalumes', matLuzes);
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
  let chaoPlantas = new WeakMap<Planta, { chao: number; crescer: number; fora: boolean; edicao: number }>();
  /** B72: os lugares em que o relevo mudou desde a última leitura geral, e as trocas de janela; a planta que um mais novo que a leitura dela alcança é relida. */
  const edicoes: ({ x: number; z: number; raio: number } | TrocaDeJanela)[] = [];
  const alcanca = (e: (typeof edicoes)[number], x: number, z: number): boolean => ('antes' in e ? !leituraContinua(e, x, z, FOLGA_CHAO_M) : (x - e.x) ** 2 + (z - e.z) ** 2 <= e.raio ** 2);
  const chaoValido = (p: Planta): boolean => {
    const a = chaoPlantas.get(p);
    if (!a) return false;
    for (; a.edicao < edicoes.length; a.edicao++) if (alcanca(edicoes[a.edicao], p.x, p.z)) return false;
    return true;
  };
  const chaoPlanta = (p: Planta, m: MundoCenaView): { chao: number; crescer: number; fora: boolean } => {
    let a = chaoPlantas.get(p);
    if (a === undefined || !chaoValido(p)) {
      a = {
        chao: m.altura(p.x, p.z), crescer: m.grama ? m.grama(p.x, p.z) : 1, fora: m.semPlanta?.(p.x, p.z) ?? false, edicao: edicoes.length,
      };
      chaoPlantas.set(p, a);
    }
    return a;
  };

  let tempo = 0;
  /** As plantas de longe (pontos) ficam no começo do buffer de pontos, refeitas com a rasteira. */
  let pontosPlantas = 0;
  let versaoDesenhada = -1;
  let refX = Infinity, refZ = Infinity;
  const ultimos = { formas: 0, asas: 0, rasteira: 0, pontos: 0, vagalumes: 0, fora: 0, chamadas: 0 };
  /** Quantas formas e asas o quadro já pôs (zeradas no começo do `desenhar`). */
  let nf = 0, na = 0;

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
  let relerJa = false;
  const preparo = { quadros: 0, plantas: 0, maiorPorQuadro: 0 };
  const prepararPlantas = (j: JogadorMicro, m: MundoCenaView, orcamentoMs: number): boolean => {
    if (versaoPreparo !== sim.versaoPlantas) {
      versaoPreparo = sim.versaoPlantas;
      iPreparo = 0;
    }
    const lista = sim.plantas;
    const prazo = relogio() + orcamentoMs;
    const alcance = D.flor_perto_m + VISTA_LARGA.aMais + VISTA_LARGA.forma + PREPARO_PLANTAS.folga_m;
    let feitas = 0;
    let pronta = true;
    for (; iPreparo < lista.length; iPreparo++) {
      const p = lista[iPreparo];
      if (chaoValido(p) || (!p.flor && Math.hypot(p.x - j.x, p.z - j.z) > alcance)) continue;
      if (feitas > 0 && relogio() >= prazo) { pronta = false; break; }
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
      const longe = Math.hypot(p.x - j.x, p.z - j.z) > D.flor_perto_m + VISTA_LARGA.aMais + VISTA_LARGA.forma;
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
      // roseta do chão ao topo (o crescer não diz se há capim: na serra nua ela ficaria no ar).
      if (p.flor) {
        o.position.set(p.x, chao + topo, p.z);
        o.scale.set(p.tam, p.tam * 0.5, p.tam);
      } else {
        const meia = Math.max(p.tam * 0.36, topo * 0.5);
        o.position.set(p.x, chao + meia, p.z);
        o.scale.set(p.tam, meia, p.tam * 0.8);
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
    subirAte(rasteira.instanceMatrix, nr);
    subirAte(aRasteira, nr);
    subirAte(aMiolo, nr);
    subirAte(rasteira.instanceColor, nr);
    pontosPlantas = np;
  };

  /** `cor2` a 2ª cor do desenho; `metade` a do atlas (0 borboleta, 1 libélula). */
  const asa = (x: number, y: number, z: number, rumo: number, bate: number, larg: number, comp: number, cor: THREE.Color, brilho: number, cor2: THREE.Color, metade: number): void => {
    for (let lado = 1; lado >= -1; lado -= 2) {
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
  /** R34: o corpo de cada esquilo à vista (some quando ele entra no buraco). */
  const esquilos = new Map<string, CorpoEsquilo & { x: number; y: number; z: number; h: number; v: number }>();
  /** R18e: o esquilo em forma (a qualquer distância) e o buraco na casca dele, quando está à vista. */
  const esquilo = (s: Ser, t: number, dt: number, m: MundoCenaView): void => {
    const or = orientacaoDoEsquilo(s, t);
    // A altura do chão no pé do tronco (não ao lado, onde o chão pode ser outro).
    const yChao = or.noTronco ? alturaSer(s, s.trX, s.trZ, m, 0.3) : alturaSer(s, s.x, s.z, m, 0.3);
    if (s.buraco > 0.01 && nf < MAX_FORMAS) {
      // O círculo escuro na casca, do lado em que ele sobe, logo abaixo do 1º galho; aparece e some crescendo/encolhendo.
      const b = pontoNaCasca(s, s.trG, 0.012);
      if (vista.mostra(b.x, yChao + s.trG, b.z)) {
        const k = smoothstep(0, 1, s.buraco);
        o.position.set(b.x, yChao + s.trG, b.z);
        o.rotation.set(0, -s.ang, 0);
        o.scale.setScalar(Math.min(BURACO.raio, BURACO.cabe * meiaLarguraNaCasca(s, s.trG)) * k);
        o.updateMatrix();
        formas.setMatrixAt(nf, o.matrix);
        formas.setColorAt(nf, c.setHex(COR.buraco));
        brilhoFormas.setX(nf, 0);
        poseCena.setXYZW(nf, DESENHO_CENA.buraco, 0, 0, 0);
        nf++;
      }
    }
    if (s.toca >= 0.999) {
      esquilos.delete(s.id);
      return;
    }
    if (nf >= MAX_FORMAS) return;
    const k = PISO_ESQUILO / COMPRIMENTO_BICHO.esquilo;
    let e = esquilos.get(s.id);
    if (!e) {
      e = { fase: s.fase * 6.28, corre: 0, estica: 0, senta: 0, rumo: or.rumo, incl: or.incl, x: s.x, y: yChao + s.sobe, z: s.z, h: s.sobe, v: 0 };
      esquilos.set(s.id, e);
    }
    e.rumo = virarPara(e.rumo, or.rumo, dt, 0.09);
    e.incl += (or.incl - e.incl) * (1 - Math.exp(-dt / 0.08));
    // No pé do tronco ele se endireita: a cabeça chega ao chão e segue rente a ele, sem entrar.
    let minimo = -Math.PI;
    if (or.desce && s.sobe < PE_DO_TRONCO_M) {
      const R = CABECA.raio * k, ao = s.trR + R, sob = m.altura(s.trX + Math.cos(s.ang) * ao, s.trZ + Math.sin(s.ang) * ao);
      minimo = -Math.asin(Math.max(-1, Math.min(1, (s.sobe + yChao - Math.max(sob, yChao)) / R))) - CABECA.angulo;
      e.incl = Math.max(e.incl, minimo);
    }
    // R25: entrando, segue a subida pela casca e o buraco engole a cabeça, o corpo e a cauda; saindo, o contrário.
    const h = s.toca > 0 ? s.sobe + s.toca * (s.trG - s.sobe + k * (or.desce ? PASSA_BOCA.sai : PASSA_BOCA.entra)) : s.sobe;
    const naBoca = or.noTronco && s.buraco > 0.01 ? (s.trG - h) / k - PASSA_BOCA.meio : NaN;
    const boca = Number.isNaN(naBoca) ? 0 : or.desce ? -naBoca - BOCA_LADO : naBoca + BOCA_LADO;
    const v = dt > 0 ? Math.min(4, Math.hypot(s.x - e.x, s.z - e.z, h - e.h) / dt) : 0;
    e.v += (v - e.v) * (1 - Math.exp(-dt / 0.05));
    e.x = s.x;
    e.z = s.z;
    e.h = h;
    // Quieto no lugar dele, de tempos em tempos se senta e olha em volta.
    const sentado = s.estado === 'livre' && !or.noTronco && !s.alvo && Math.sin(t * 0.55 + s.fase * 20) > -0.1;
    const p = moverEsquilo(e, dt, t, s.fase, e.v, sentado);
    // Os pés na casca (o corpo da sim fica a `CASCA_M` dela); no chão, onde a sim o pôs.
    const naArvore = Math.min(1, Math.abs(e.incl) / (Math.PI / 2));
    let { x, z } = s;
    if (or.noTronco) ({ x, z } = pontoNaCasca(s, Math.min(h, s.trG), CASCA_M + (0.012 - CASCA_M) * naArvore));
    // (fora do tronco, o chão que a cratera baixou de uma vez: ele cai até o de agora)
    e.y = or.noTronco ? yChao + h : Math.max(yChao + h, e.y - QUEDA_MS * dt);
    if (!vista.mostra(x, e.y, z)) return;
    o.position.set(x, e.y, z);
    o.rotation.set(0, -e.rumo, Math.max(minimo, e.incl + p.incl * (1 - 0.6 * naArvore)));
    o.scale.setScalar(k);
    // (no tronco o salto é curto: ele não larga a casca)
    o.translateY(p.pula * k * (1 - 0.7 * naArvore));
    o.updateMatrix();
    formas.setMatrixAt(nf, o.matrix);
    formas.setColorAt(nf, c.setHex(COR.esquilo));
    brilhoFormas.setX(nf, 0);
    poseCena.setXYZW(nf, DESENHO_CENA.esquilo, p.frente, p.tras, p.cauda);
    corpoCena.setXYZW(nf, p.arqueia, p.estica, p.curva, boca);
    nf++;
  };
  /** Monta os seres à vista, `dt` s depois da última vez. */
  function desenhar(dt: number, j: JogadorMicro, m: MundoCenaView): void {
    vista.comecar();
    ultimo = { j, m };
    // R10: borboleta e libélula no tamanho novo (fixo desde o R19).
    const kb = BN.x;
    nf = 0;
    na = 0;
    let np = pontosPlantas, nl = 0;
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
        const y = alturaSer(s, s.casaX, s.casaZ, m, 0.5) + al * s.alto + 0.3 * Math.sin(t * 0.5 + s.fase * 3) + 0.6 * (dv?.disp ?? 0);
        const brilho = Math.pow(Math.max(0, Math.sin(t * 1.7 + s.fase * 20)), 3);
        // Novo: a cor está na textura (miolo e halo); o vértice só dá o pisca.
        if (nl < MAX && vista.mostra(x, y, z)) {
          ponto(luzes, nl++, x, y, z, c.setRGB(1, 1, 1), (VN.brilho[0] + (VN.brilho[1] - VN.brilho[0]) * brilho) * al);
        }
        continue;
      }
      let x = s.x, z = s.z, y: number, rumo: number;
      if (s.esp === 'borboleta' || s.esp === 'libelula') {
        const lib = s.esp === 'libelula';
        // Laço em volta do lugar; a libélula mais larga e mais rápida; R25: a borboleta, em volta da flor dela.
        const r = lib ? 2 : 0.55, w = lib ? 0.9 : 0.5;
        // R18: empurrada pelo vento ou por um abalo (`der`), retoma o laço depois.
        x = lacoX(s, t, r, w);
        z = lacoZ(s, t, r, w);
        rumo = Math.atan2(lacoZ(s, t + 0.05, r, w) - z, lacoX(s, t + 0.05, r, w) - x);
        y = alturaSer(s, s.casaX, s.casaZ, m, 0.5) + s.alto * (0.3 + 0.7 * al) + (lib ? 0.08 * Math.sin(t * 2) : 0.22 * Math.abs(Math.sin(t * 2.6))) + 0.5 * (s.der?.disp ?? 0);
      } else {
        // R18e: o esquilo (e o buraco dele) em forma, a qualquer distância.
        esquilo(s, t, dt, m);
        continue;
      }
      if (!vista.mostra(x, y, z)) continue;
      // R17: a borboleta segue forma (com o desenho) mais longe; são poucas.
      const longe = Math.hypot(x - j.x, z - j.z) > (s.esp === 'borboleta' ? DT.borboleta_perto_m : D.perto_m) + VISTA_LARGA.aMais + VISTA_LARGA.forma;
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
    subirAte(formas.instanceMatrix, nf);
    subirAte(formas.instanceColor, nf);
    subirAte(brilhoFormas, nf);
    subirAte(poseCena, nf);
    subirAte(corpoCena, nf);
    asas.count = na;
    asas.visible = na > 0;
    subirAte(asas.instanceMatrix, na);
    subirAte(asas.instanceColor, na);
    subirAte(brilhoAsas, na);
    subirAte(asaInfo, na);
    rasteira.visible = rasteira.count > 0;
    pontos.geo.setDrawRange(0, np);
    pontos.obj.visible = np > 0;
    subirAte(pontos.geo.attributes.position as THREE.BufferAttribute, np);
    subirAte(pontos.geo.attributes.color as THREE.BufferAttribute, np);
    luzes.geo.setDrawRange(0, nl);
    luzes.obj.visible = nl > 0;
    subirAte(luzes.geo.attributes.position as THREE.BufferAttribute, nl);
    subirAte(luzes.geo.attributes.color as THREE.BufferAttribute, nl);
    ultimos.formas = nf;
    ultimos.asas = na;
    ultimos.rasteira = rasteira.count;
    ultimos.pontos = np;
    ultimos.vagalumes = nl;
    ultimos.fora = vista.fora;
    ultimos.chamadas = +(nf > 0) + +(na > 0) + +(rasteira.count > 0) + +(np > 0) + +(nl > 0);
  }
  /** O laço da borboleta e da libélula em volta do lugar delas, no instante `tt` (raio `r`, ritmo `w`). */
  const lacoX = (s: Ser, tt: number, r: number, w: number): number => s.casaX + (s.der?.ox ?? 0) + Math.cos(tt * w + s.fase * 6) * r + Math.sin(tt * 1.3) * 0.3;
  const lacoZ = (s: Ser, tt: number, r: number, w: number): number => s.casaZ + (s.der?.oz ?? 0) + Math.sin(tt * w * 1.4 + s.fase * 4) * r * 0.8;

  /** O último quadro, para remontar com a câmera de agora (sem tempo passado: a mesma pose). */
  let ultimo: { j: JogadorMicro; m: MundoCenaView } | null = null;
  const vista = new VistaDosBichos(scene, opcoes.camera, () => { if (ultimo) desenhar(0, ultimo.j, ultimo.m); });

  return {
    sim,
    quadro(dt, j, ctx, m, fugindo, extra, escala = 1) {
      tempo += dt;
      matLuzes.size = VN.px * escala;
      sim.passo(dt, j, ctx, m, fugindo, extra);
      const tPlantas = relogio();
      if (!extra?.adiar) refazerPlantas(j, m, relerJa ? Infinity : opcoes.orcamentoMs ?? PREPARO_PLANTAS.orcamentoMs);
      relerJa = false;
      msPlantas = relogio() - tPlantas;
      if (alturas.size > MAX * 4) alturas.clear();
      if (esquilos.size > 32) for (const id of esquilos.keys()) if (!sim.seres.has(id)) esquilos.delete(id);
      desenhar(dt, j, m);
    },
    chamar(x, z, m, noite) {
      return sim.chamar(x, z, m, noite);
    },
    chaoMudou(onde) {
      alturas.clear();
      sim.relevoMudou();
      // As poucas plantas dali são relidas no próximo quadro, sem repartir: antes ficavam no ar.
      edicoes.push(onde);
      // (com a lista inteira ainda por reler, segue repartido; o segundo selo do quadro não cancela o primeiro)
      relerJa ||= versaoDesenhada === sim.versaoPlantas;
      versaoDesenhada = -1;
      versaoPreparo = -1;
    },
    janelaMudou(troca, lugares = []) {
      const novas = [troca, ...lugares];
      for (const [id, a] of alturas) if (novas.some((e) => alcanca(e, a.x, a.z))) alturas.delete(id);
      if (edicoes.length + novas.length > MAX_EDICOES) {
        chaoPlantas = new WeakMap();
        edicoes.length = 0;
      }
      edicoes.push(...novas);
      // (a cratera à espera do quadro também segue repartida)
      relerJa = false;
      versaoDesenhada = -1;
      versaoPreparo = -1;
    },
    troncosMudaram: (troca) => sim.troncosMudaram(troca),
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
