import * as THREE from 'three';
import { comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import { PEGADAS_GLSL, UNIFORMS_PEGADAS } from './pegadas_view';
import { ALFA_CHAO } from './agua_fundura';
import { BEIRA_VIVA_GLSL } from './beira_viva_view';
import { GLSL_QUEIMA_CHAO, UNIFORMES_QUEIMA_CHAO } from './queima_chao';
import type { ChaoUniforms } from './chao_view';
import { GLSL_COR_DO_PISO, UNIFORMES_COR_MEDIA } from './cor_grama';
import { GLSL_ESTILO_CHAO, NOMES_ESTILO_CHAO, uniformsEstiloChao } from './estilo_chao';
import { MARCA_NA_SERRA, TERRA_DA_MARGEM, TERRA_DO_PANTANO } from './sim/mapa/campo';
import { TOM_MAXIMO } from './sim/mapa/estilo_no_lugar';
import { GLSL_TERRA_LUGAR } from './terra_view';
import { SEM_FIO } from './sim/mapa/mata_zonas';
import { SOMA_NA_MONTANHA } from './sim/mapa/relevo_chunk';
import { encadearRemendo, remendar } from './remendo';
import { secao } from './sim/cfg';
import { ALTURA, LARGURA, X0, Z0 } from './sim/natureza';
import { lerVolume, type Volume } from './sim/relevo';
import { smoothstep } from './sim/rng';

/**
 * RELEVO VOLUMÉTRICO DO CHÃO — a metade de desenho (fatia C6 do plano de clima).
 *
 * O operador pediu neve e lama "3D, com textura volumétrica". A C4 deu cor de
 * neve, trilha e umidade a UM `InstancedMesh` liso; a C5 deu volume às cerdas
 * de grama. Aqui nasce a **casca de relevo**: uma CÓPIA da malha do chão, com a
 * MESMA `geometry` e as mesmas matrizes de instância, deslocada no vértice pela
 * conta de `sim/relevo.ts`. O chão original continua lá embaixo, com a cor que
 * já tinha; a casca é quem levanta e recebe a luz.
 *
 * Por que duplicar a malha em vez de deslocar o chão:
 *
 * - o chão tem patch de biomas, de nuvem e de splat; deslocá-lo
 *   mudaria a superfície inteira (inclusive as paredes) e o relevo precisa de
 *   um material próprio para descartar o que não é neve/lama;
 * - uma cópia com a mesma `geometry` custa uma referência, não 22 mil
 *   triângulos na memória; o custo é UM draw call.
 *
 * O que o patch faz:
 *
 * - **vértice**: calcula posição e normal de MUNDO (com `#ifdef USE_INSTANCING`,
 *   como o `chao_view.ts`), amostra o splat `R`/`G`/`A` ali e levanta
 *   `R·neve + (1 − smoothstep(N))·G·lama`, MENOS a vala da trilha
 *   (`smoothstep(vala_borda, A)·vala·smoothstep(N)`, só na neve). Paredes
 *   (`normalY ≤ 0.55`) não levantam: ficam onde estão e o fragmento as
 *   descarta.
 * - **fragmento**: amostra o splat DE NOVO em `vRelevoXZ` (é o que tira a
 *   borda serrilhada: R/G por vértice faziam a cobertura seguir os triângulos)
 *   e decide cobertura, descarte, cor e trilha ali, com o limiar do
 *   `smoothstep` perturbado pelo ruído do detalhe (±0,20). A neve é `cor_neve`
 *   puxada para branco pelo grão, com uma faísca rara no pico; a lama é
 *   `cor_lama` escurecida/clareada pelo grão; a TRILHA é `cor_trilha`
 *   (azul-acinzentada, mais escura que o branco) — sem ela as marcas da
 *   passagem sumiam no branco da neve.
 * - **textura volumétrica**: depois do `normal_fragment_begin`, a normal é
 *   perturbada pelas derivadas de tela do grão (`dFdx`/`dFdy`) e pelo gradiente
 *   de A (o degrau da trilha lê como buraco). É o que dá o relevo granulado sem
 *   normal map, sem UV e sem textura nova: a mesma textura de detalhe do chão
 *   (128×128, gerada em código).
 *
 * O DESLOCAMENTO continua por vértice (não há como deslocar por fragmento no
 * Lambert): a pegada fina (raio 0,4) aparece pela cor e pelo bump, e a vala
 * geométrica só abre com A alto — várias passadas no mesmo texel. A malha tem
 * 2 segmentos por célula, então cavar um disco desse tamanho por geometria
 * seria pedir uma resolução que ela não tem.
 *
 * A casca usa `polygonOffset` para não brigar com o chão exatamente embaixo
 * dela (onde o deslocamento é ~0, na borda do descarte): o `factor -2` a puxa
 * para a câmera no teste de profundidade.
 *
 * Números de desenho: `dados/superficie.json` → `visual.volume`; a reserva mora em `sim/relevo.ts` (`PADRAO`).
 */

/**
 * A terra molhada da beira (sRGB): a lama do chão do relevo
 * (`terreno_relevo_view`, `uTerraMolhada`) e a da casca na beira usam a
 * mesma — chão da beira (2026-12-13): a lama é de uma cor só.
 */
export const COR_TERRA_MOLHADA = '#5b4733';

/** A casca de um chunk. O splat sobe pelo chão (uniformes compartilhados): nada aqui a atualizar. */
export interface Relevo {
  /** A cópia deslocável da malha do chão (`Mesh` ou `InstancedMesh`). */
  mesh: THREE.Mesh | THREE.InstancedMesh;
}

/**
 * O cfg de `criarRelevo` é o `dados/superficie.json` INTEIRO (como no chão e na
 * grama); a seção do relevo mora em `visual.volume`.
 */
function volumeDe(cfg: unknown): Volume {
  return lerVolume(secao(cfg, 'visual').volume);
}

/**
 * Bordas do `smoothstep` para o shader. `a == b` é indefinido em GLSL (divisão
 * por zero), então o par é afastado por um tico — só quando o JSON pedir algo
 * degenerado.
 */
function bordaUniforme([a, b]: [number, number]): [number, number] {
  if (b > a + 1e-4) return [a, b];
  const inicio = Math.min(a, 0.999);
  return [inicio, Math.min(1, inicio + 1e-3)];
}

/**
 * O maior G que a lama da beira (`relevoLamaBeira`) alcança num triângulo, com
 * os ruídos no extremo a favor dela; recebe o maior e o menor valor dos três vértices.
 */
export function tetoDaLamaDaBeira(beiraMax: number, beiraMin: number, causaMax: number, alturaMin: number, microMax: number): number {
  // Seco, ou sob a água além do micro-relevo (que só mexe abaixo de 1,6).
  if (beiraMax < 0.001 || beiraMin >= 1.6) return 0;
  if (alturaMin - microMax >= 0.12 + 0.06 + 0.08) return 0;
  return smoothstep(0.32, 0.55, causaMax + 0.15 + 0.2) * 0.85;
}

/**
 * Põe na frente do índice os triângulos em que a lama da beira pode aparecer e
 * devolve quantos índices são. Sem neve nem chuva no chunk, a casca só desenha
 * esses: nos outros ela descartaria todo pixel.
 */
export function lamaDaBeiraNaFrente(geo: THREE.BufferGeometry, bordaL: readonly [number, number]): number {
  const idx = geo.index, beira = geo.getAttribute('beiraAgua'), margem = geo.getAttribute('margemAgua'), viva = geo.getAttribute('beiraViva');
  if (!idx) return Infinity;
  if (!beira || !margem || !viva) return 0;
  // Folga: a comparação é com a conta em 32 bits da GPU.
  const minimo = bordaL[0] - BORDA_RUIDO - 1e-3;
  // DS23: os triângulos do resto ficam num rascunho da casa e os da frente vão direto ao começo do índice, que já foi lido até ali.
  const ix = idx.array as Uint16Array;
  if (restoDaLama.length < ix.length) restoDaLama = new Uint32Array(ix.length);
  let nFrente = 0, nResto = 0;
  for (let o = 0; o < idx.count; o += 3) {
    let beiraMax = 0, beiraMin = Infinity, causaMax = -Infinity, alturaMin = Infinity, microMax = 0;
    for (let k = 0; k < 3; k++) {
      const v = ix[o + k], b = beira.getX(v);
      beiraMax = Math.max(beiraMax, b);
      beiraMin = Math.min(beiraMin, b);
      causaMax = Math.max(causaMax, margem.getY(v));
      alturaMin = Math.min(alturaMin, margem.getX(v));
      microMax = Math.max(microMax, viva.getZ(v));
    }
    if (tetoDaLamaDaBeira(beiraMax, beiraMin, causaMax, alturaMin, microMax) > minimo) {
      for (let k = 0; k < 3; k++) ix[nFrente++] = ix[o + k];
    } else for (let k = 0; k < 3; k++) restoDaLama[nResto++] = ix[o + k];
  }
  if (nFrente && nResto) {
    for (let k = 0; k < nResto; k++) ix[nFrente + k] = restoDaLama[k];
    idx.needsUpdate = true;
  }
  return nFrente;
}
let restoDaLama = new Uint32Array(0);

/** Lado do bloco do resumo do splat, em texels. Um bloco de folga em volta, com chunk e janela em passos de 16 u, cobre o filtro até o nível 2 do mipmap: o seguinte pede um pixel de mais de 2 unidades de chão. */
const BLOCO_DO_SPLAT = 4;

/**
 * Por conjunto de uniforms do chão (o mesmo splat): onde a casca pode aparecer
 * fora da beira. `pode` é a janela inteira; `resumo`, o maior R e G de cada bloco.
 */
interface ForaDaBeira { pode: boolean; subidas: number; resumo: Uint8Array | null; nx: number; nz: number; larg: number; alt: number; cabe: (r: number, g: number) => boolean }
const FORA_DA_BEIRA = new WeakMap<ChaoUniforms, ForaDaBeira>();
function foraDaBeira(chao: ChaoUniforms): ForaDaBeira {
  let e = FORA_DA_BEIRA.get(chao);
  if (!e) FORA_DA_BEIRA.set(chao, (e = { pode: true, subidas: 0, resumo: null, nx: 0, nz: 0, larg: 0, alt: 0, cabe: () => true }));
  return e;
}

/** Refaz o resumo com a textura que acabou de subir. */
function resumirSplat(e: ForaDaBeira, textura: Uint8Array, larg: number, alt: number): void {
  const nx = Math.ceil(larg / BLOCO_DO_SPLAT), nz = Math.ceil(alt / BLOCO_DO_SPLAT);
  if (!e.resumo || e.nx !== nx || e.nz !== nz) e.resumo = new Uint8Array(nx * nz * 2);
  const r = e.resumo.fill(0);
  for (let z = 0, p = 0; z < alt; z++) {
    const linha = Math.floor(z / BLOCO_DO_SPLAT) * nx;
    for (let x = 0; x < larg; x++, p += 4) {
      const b = (linha + Math.floor(x / BLOCO_DO_SPLAT)) * 2;
      if (textura[p] > r[b]) r[b] = textura[p];
      if (textura[p + 1] > r[b + 1]) r[b + 1] = textura[p + 1];
    }
  }
  e.nx = nx; e.nz = nz; e.larg = larg; e.alt = alt;
}

/** A casca pode aparecer, pelo splat, no retângulo de mundo? Fora da janela vale a borda, como na textura. */
function podeNoRetangulo(e: ForaDaBeira, chao: ChaoUniforms, x0: number, z0: number, x1: number, z1: number): boolean {
  const o = chao.uChaoOrigem?.value as THREE.Vector2 | undefined, t = chao.uChaoTam?.value as THREE.Vector2 | undefined;
  if (!e.pode || !e.resumo || !o || !t) return e.pode;
  const bloco = (v: number, tam: number, texels: number, n: number, folga: number): number =>
    Math.min(n - 1, Math.max(0, Math.floor((v / tam) * texels / BLOCO_DO_SPLAT) + folga));
  const i0 = bloco(x0 - o.x, t.x, e.larg, e.nx, -1), i1 = bloco(x1 - o.x, t.x, e.larg, e.nx, 1);
  const k0 = bloco(z0 - o.y, t.y, e.alt, e.nz, -1), k1 = bloco(z1 - o.y, t.y, e.alt, e.nz, 1);
  let r = 0, g = 0;
  for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
    const b = (k * e.nx + i) * 2;
    r = Math.max(r, e.resumo[b]);
    g = Math.max(g, e.resumo[b + 1]);
  }
  return e.cabe(r, g);
}

/** A duplicação: mesma geometria, mesmas matrizes, material próprio. */
function duplicar(
  fonte: THREE.Mesh | THREE.InstancedMesh,
  mat: THREE.Material
): THREE.Mesh | THREE.InstancedMesh {
  let copia: THREE.Mesh | THREE.InstancedMesh;
  const instFonte = fonte as THREE.InstancedMesh;

  if (instFonte.isInstancedMesh) {
    const inst = new THREE.InstancedMesh(fonte.geometry, mat, Math.max(1, instFonte.count));
    inst.count = instFonte.count;
    const m = new THREE.Matrix4();
    for (let i = 0; i < instFonte.count; i++) {
      instFonte.getMatrixAt(i, m);
      inst.setMatrixAt(i, m);
    }
    inst.instanceMatrix.needsUpdate = true;
    // A esfera de culling é a do chão (o deslocamento é ≤ 0,22 unidade e a
    // casca cobre o mapa inteiro); sem cópia, o InstancedMesh teria de
    // recalcular a cada matriz — e a matriz não muda.
    inst.boundingSphere = instFonte.boundingSphere ? instFonte.boundingSphere.clone() : null;
    if (!inst.boundingSphere) inst.computeBoundingSphere();
    inst.frustumCulled = instFonte.frustumCulled;
    copia = inst;
  } else {
    const mesh = new THREE.Mesh(fonte.geometry, mat);
    mesh.position.copy(fonte.position);
    mesh.quaternion.copy(fonte.quaternion);
    mesh.scale.copy(fonte.scale);
    mesh.frustumCulled = fonte.frustumCulled;
    copia = mesh;
  }

  // `visible` preservado: cena escondida não deixa casca solta no ar.
  copia.visible = fonte.visible;
  copia.name = 'relevo';
  copia.castShadow = false;
  copia.receiveShadow = true;
  // `renderOrder` 0: antes do chão (`terreno_relevo_view.ORDEM_CHAO`), que não pinta o que a casca cobre.
  return copia;
}

// --- shader ----------------------------------------------------------------

/**
 * Amplitude (±) do ruído no limiar do `smoothstep`, em unidade de splat. É o
 * que troca a borda reta dos triângulos por um contorno orgânico.
 */
const BORDA_RUIDO = 0.2;

/**
 * CB2: quanto a casca de lama da beira clareia na borda (a cor do chão em
 * volta dela: a terra úmida ×1,18 misturada à lama do chão, ~×1,1).
 */
const BORDA_CASCA_CLARA = 1.12;

/** Da linha d'água para dentro (u), onde o chão da margem começa a virar o fundo e onde já é só fundo. */
export const LEITO_ENTRA = [0.06, 0.8] as const;

/**
 * A8c: lama da beira dos rios com corpo. A casca lê também a beira do chão
 * do relevo (`beiraAgua`, 0 seco, 1 na linha d'água, acima de 1 sob a água)
 * e, desde a N1 (revisão de naturalidade), a altura do chão acima da água e
 * a lama com causa (`margemAgua`): a lama vale como G do splat (`LAMA_BEIRA_GLSL`)
 * só onde há causa (manchas, bordas das poças) e só na faixa
 * em que o nível oscila (até ~0,14 u acima da água) — no barranco, poucos
 * centímetros; no plano, larga. Começa um pouco acima da linha d'água (a
 * lâmina não a lê). Sem os atributos (o chão da cena detalhada) o WebGL lê
 * 0 e nada muda.
 */
export const LAMA_BEIRA_GLSL = `
// L6 (B11): a borda da mancha de lama da beira, a MESMA conta no chão
// (\`terreno_relevo_view\`) e na casca — antes cada um tinha a sua e as duas
// bordas não coincidiam. As entradas (altura, causa, distância) vêm por
// vértice, a 0,5 u: sem ruído fino a borda seguia a interpolação linear dos
// triângulos e lia reta. \`borda\` é um ruído de ~2 u e ~0,7 u
// (\`lamaBordaRuido\`) que desloca os três limiares juntos.
float lamaBordaRuido(sampler2D detalhe, vec2 xz) {
  return (texture2D(detalhe, xz * 0.47 + vec2(0.17, 0.83)).r - 0.5) * 0.7 +
    (texture2D(detalhe, xz * 1.37 + vec2(0.59, 0.31)).r - 0.5) * 0.3;
}
float lamaFaixa(float dist, float altura, float mancha, float borda) {
  // A faixa em que o nível oscila (até a cheia), recortada.
  float zona = 1.0 - smoothstep(0.04, 0.12, altura + (mancha - 0.5) * 0.12 + borda * 0.16);
  // No plano, some antes dos 2 u que o chão lê, recortada (sem linha paralela).
  return zona * (1.0 - smoothstep(0.6, 1.7, dist + (mancha - 0.5) * 0.8 + borda * 1.3));
}
float lamaBordaBeira(float dist, float altura, float causa, float mancha, float borda) {
  float c = smoothstep(0.32, 0.55, causa + (mancha - 0.5) * 0.3 + borda * 0.4);
  return c <= 0.0 ? 0.0 : c * lamaFaixa(dist, altura, mancha, borda);
}
// Quanto a lama está nua, sem o verde da grama que se desfaz por cima dela (\`sim/grama_borda\`): a faixa é mais larga que a da
// borda, e o grão fura o verde antes de ele acabar, como na clareira de terra do gramado. Acaba com a cor da beira (\`FIM_DA_BEIRA\`), igual no
// chão e na casca.
float lamaNua(sampler2D detalhe, vec2 xz, float dist, float altura, float causa, float mancha, float borda) {
  float n = smoothstep(0.26, 0.85, causa + (mancha - 0.5) * 0.3 + borda * 0.5) *
    (1.0 - smoothstep(0.03, 0.2, altura + (mancha - 0.5) * 0.12 + borda * 0.16)) * (1.0 - smoothstep(0.5, 1.8, dist + (mancha - 0.5) * 0.8 + borda * 1.3)) * (1.0 - smoothstep(1.15, 1.75, dist));
  float torrao = texture2D(detalhe, xz * 0.9 + vec2(0.23, 0.47)).r * 0.55 + texture2D(detalhe, xz * 2.9 + vec2(0.67, 0.11)).r * 0.45;
  return smoothstep(0.03, 0.55, n + (torrao - 0.5) * 5.0 * n * (1.0 - n));
}
// Quanto a areia cede à lama: só onde a casca dela aparece, e um pouco antes, para o chão ter a mesma cor onde ela acaba.
// A da chuva (umidade, o G do splat) cobre também a praia, e a areia cede a ela só rente à água, onde a casca para.
float areiaCede(float dist, float altura, float causa, float umidade, float mancha, float borda) {
  return max(smoothstep(0.25, 0.45, umidade) * (1.0 - smoothstep(0.0, 0.5, dist)),
    smoothstep(0.0, 0.1, causa) * smoothstep(0.3, 0.46, causa + (mancha - 0.5) * 0.3 + borda * 0.4) * lamaFaixa(dist, altura, mancha, borda));
}
// A casca acaba logo depois da linha d'água, onde o chão ainda tem a cor da margem (leitoNoFundo): o corte dela não se vê.
// 1 em terra, 0 dali para dentro.
float relevoLamaEntra(float beira, float mancha) {
  return 1.0 - smoothstep(0.02 + 0.06 * mancha, 0.2, (beira - 1.0) * 2.0);
}
// Quanto do chão sob a água já é o fundo: 0 na linha d'água, onde ele ainda é o chão da margem, e 1 no fundo. dentro é a
// distância (u) água adentro; os dois ruídos entortam a passagem, e nenhuma linha acompanha a margem.
float leitoNoFundo(float dentro, float largo, float fino) {
  return smoothstep(${LEITO_ENTRA[0].toFixed(2)}, ${LEITO_ENTRA[1].toFixed(2)}, dentro + (largo - 0.5) * 0.5 * smoothstep(0.1, 0.5, dentro) + (fino - 0.5) * 0.12);
}
float relevoLamaBeira(float beira, float altura, float causa, float mancha, float borda) {
  if (beira < 0.001 || beira > 1.2) return 0.0;
  // Distância à linha d'água: positiva em terra, negativa sob a água.
  float dist = (1.0 - beira) * 2.0;
  return lamaBordaBeira(dist, altura, causa, mancha, borda) * relevoLamaEntra(beira, mancha) * 0.85;
}
`;

/**
 * R7 (etapa 3): a casca de lama pelo micro-relevo da beira viva — a MESMA
 * conta do chão (`terreno_relevo_view`): a linha média anda `beiraAnda(−micro)`
 * e o chão sobe `micro` nas pontas. Só o micro-relevo (parado): a maré não
 * muda a lama. Sem o atributo `beiraViva` (o chão da cena detalhada) o WebGL
 * lê 0 e nada muda. Devolve (beira, altura) deslocadas.
 */
const CASCA_VIVA_GLSL = `
${BEIRA_VIVA_GLSL}
vec2 relevoBeiraViva(vec4 viva, vec2 xz, float beira, float altura) {
  if (beira < 0.001 || beira >= 1.6 || viva.z <= 0.0) return vec2(beira, altura);
  float micro = viva.z * beiraForma(xz, viva.w);
  return vec2(beira + beiraAnda(-micro, viva.x) * 0.5, altura + micro);
}
`;

/**
 * DO1: o quanto de `x` (≥ 0) há no pixel ou nos vizinhos do quadrado 2×2 dele.
 * Num `if`, garante que onde o bloco conta os vizinhos também entram: a textura
 * lida lá dentro tem as derivadas (o nível de detalhe) de sempre. Sobram, na
 * borda, alguns pixels por tela com poucos níveis de diferença (medido).
 */
export const NO_QUADRADO = '#define NO_QUADRADO(x) ((x) + abs(dFdx(x)) + abs(dFdy(x)))\n';

/** Quanto da trilha já tem cor de terra: a faixa em que o fio some (`SEM_FIO`), para o degradê ficar à vista e não sob a grama. */
export const COR_DA_TRILHA = (trilha: string): string => `smoothstep(${(SEM_FIO[0] - 0.04).toFixed(2)}, ${SEM_FIO[1].toFixed(2)}, ${trilha})`;
/** Quanto o vértice é de montanha: a soma dos pesos cai com ela (`SOMA_NA_MONTANHA`). */
export const NO_MONTE = (pesos: string): string => `clamp((1.0 - dot(${pesos}, vec4(1.0))) * ${(255 / (255 - SOMA_NA_MONTANHA)).toFixed(4)}, 0.0, 1.0)`;
/** A marca da serra no vértice: ali não há clareira de terra. */
export const NA_SERRA = (pesos: string): string => `smoothstep(${MARCA_NA_SERRA[0]}, ${MARCA_NA_SERRA[1]}, ${pesos}.y)`;
/** Quanto do chão é banhado, dos pesos somando 1 (`banhadoDosMateriais`). */
export const BANHADO = (pesos: string): string => `clamp((${pesos}.x - ${(TERRA_DA_MARGEM / (1 - TERRA_DA_MARGEM)).toFixed(6)} * ${pesos}.w) / ${TERRA_DO_PANTANO.toFixed(4)}, 0.0, 1.0) * (1.0 - ${NA_SERRA(pesos)})`;
/** Quanto a terra nua molhada é mais escura que a seca. */
const TERRA_MOLHADA = 0.5;
/** Quanto a lama sob a grama é mais escura que o piso seco. */
const PISO_MOLHADO = 0.82;

/** Até onde (0..1) a casca da terra pisada levanta da altura da lama: só o bastante para a marca da pata aparecer. */
const SOBE_NA_TERRA = 0.25;
/** Quanto da lama do splat o gramado e a terra nua escondem: a chuva só os escurece (`chao_view`), e a casca não tapa o verde entre os fios nem alisa a terra. */
const SOB_O_GRAMADO = `float relevoGramaEm(vec2 uv) { return smoothstep(0.15, 0.8, texture2D(tMascaraGrama, uv).r); }
`;

const VERTICE_DECL = `uniform sampler2D tSplat;
uniform sampler2D tDetalhe;
uniform sampler2D tMascaraGrama;
attribute float beiraAgua;
attribute vec2 margemAgua;
attribute vec4 beiraViva;
attribute float trilhaChao;
attribute vec2 tomChao;
attribute vec4 pesosBioma;
varying vec4 vRelevoPiso;
varying vec4 vRelevoNua;
varying float vRelevoSeca;
varying vec4 vRelevoViva;
${CASCA_VIVA_GLSL}${SOB_O_GRAMADO}${GLSL_TERRA_LUGAR}
varying float vRelevoBeira;
varying float vRelevoAltura;
varying float vRelevoCausa;
${LAMA_BEIRA_GLSL}
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
uniform float uRelevoNeve;
uniform float uRelevoLama;
uniform float uRelevoVala;
uniform vec2 uRelevoBordaN;
uniform vec2 uRelevoValaBorda;
varying vec2 vRelevoXZ;
varying float vRelevoUp;
`;

/**
 * Depois do `begin_vertex`: posição e normal de MUNDO da casca, o splat nesse
 * ponto e o deslocamento. `transformed` ainda é espaço local (o
 * `instanceMatrix` só entra no `project_vertex`), então o deslocamento em
 * unidade de mundo é dividido pela escala Y da instância — o chão tem matriz
 * identidade, mas a conta fica certa para qualquer cena.
 *
 * O deslocamento é a ÚNICA parte que continua por vértice (o Lambert não tem
 * como deslocar no fragmento): a cobertura/cor/trilha são decididas no
 * fragmento, com o splat amostrado de novo. A vala da trilha também é daqui, e
 * de propósito só abre com A alto.
 */
const VERTICE_CODIGO = `#include <begin_vertex>
      mat4 relevoMatriz = modelMatrix;
      vec3 relevoNormal = objectNormal;
      #ifdef USE_INSTANCING
        relevoMatriz = modelMatrix * instanceMatrix;
        relevoNormal = mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal;
      #endif
      vec4 relevoMundo = relevoMatriz * vec4(transformed, 1.0);
      vec3 relevoN = normalize(relevoNormal);
      vRelevoXZ = relevoMundo.xz;
      vRelevoUp = relevoN.y;

      vec2 relevoUv = (relevoMundo.xz - uChaoOrigem) / max(uChaoTam, vec2(0.001));
      vec4 relevoSp = texture2D(tSplat, relevoUv);
      vRelevoBeira = beiraAgua;
      // Do gramado: o tom do lugar (tomDoChunk), quanto do bioma é verde, sem a trilha de bicho nem a
      // terra que o fio curto da montanha deixa ver (mais no alto, como no chão), e onde pode haver clareira.
      vRelevoPiso = vec4(tomChao, (pesosBioma.z + pesosBioma.w) / max(dot(pesosBioma, vec4(1.0)), 1e-4) * (1.0 - ${COR_DA_TRILHA('trilhaChao')})
        * (1.0 - ${NO_MONTE('pesosBioma')} * (0.3 + 0.3 * smoothstep(30.0, 90.0, relevoMundo.y))), 1.0 - ${NA_SERRA('pesosBioma')});
      // A terra da trilha: a cor do lugar e quanto do chão é ela.
      vRelevoNua = vec4(terraDoLugar(pesosBioma, tomChao).rgb, ${COR_DA_TRILHA('trilhaChao')});
      // Onde a chuva só escurece o chão: o gramado e a trilha, menos o banhado, que é lama também no seco.
      vec4 relevoPesos = pesosBioma / max(dot(pesosBioma, vec4(1.0)), 1e-4);
      vRelevoSeca = min(1.0, vRelevoPiso.z + vRelevoNua.w) * (1.0 - ${BANHADO('relevoPesos')});
      relevoSp.g *= 1.0 - ${(1 - SOBE_NA_TERRA).toFixed(2)} * vRelevoSeca * relevoGramaEm(relevoUv);
      // N1: altura acima da água e lama com causa (gramado e cascalho já
      // vêm com a causa rara ou nula).
      vRelevoAltura = margemAgua.x;
      vRelevoCausa = margemAgua.y;
      // A8c: lama da beira com corpo — vale como G e ganha torrões (±2,5 cm
      // por vértice, onda de ~1,5 u) que a malha de 0,5 u consegue desenhar.
      float relevoMancha = texture2D(tDetalhe, relevoMundo.xz * 0.033 + vec2(0.71, 0.13)).r;
      vRelevoViva = beiraViva;
      vec2 relevoBA = relevoBeiraViva(beiraViva, relevoMundo.xz, beiraAgua, vRelevoAltura);
      float relevoBeiraL = relevoLamaBeira(relevoBA.x, relevoBA.y, vRelevoCausa, relevoMancha,
        lamaBordaRuido(tDetalhe, relevoMundo.xz));
      // Rente à água a lama não levanta (furaria a lâmina): só cor e bump.
      float relevoSobe = relevoBeiraL * smoothstep(0.0, 0.45, (1.0 - relevoBA.x) * 2.0);
      relevoSp.g = max(relevoSp.g, relevoSobe);
      float relevoTorrao = (texture2D(tDetalhe, relevoMundo.xz * 0.11 + vec2(0.23, 0.57)).r - 0.4) * 0.05 * relevoSobe;

      // Só face para cima levanta. A parede vertical fica onde está e o
      // fragmento a descarta (senão ela sairia do lugar e abriria buraco).
      if (vRelevoUp > 0.55) {
        float relevoCobreN = smoothstep(uRelevoBordaN.x, uRelevoBordaN.y, relevoSp.r);
        float relevoAltura = relevoSp.r * uRelevoNeve + (1.0 - relevoCobreN) * relevoSp.g * uRelevoLama;
        // A vala só abre com A alto (várias passadas no mesmo texel): a pegada
        // isolada aparece pela cor e pelo bump do fragmento, não por geometria.
        // A7c: só na NEVE. Na lama, afundar o vértice (1 por célula) desenhava
        // a pisada como triângulos de bordas retas.
        float relevoVala = smoothstep(uRelevoValaBorda.x, uRelevoValaBorda.y, relevoSp.a) * uRelevoVala * relevoCobreN;
        float relevoEscalaY = 1.0;
        #ifdef USE_INSTANCING
          relevoEscalaY = max(length(instanceMatrix[1].xyz), 1e-4);
        #endif
        // A vala BAIXA o levantamento, mas nunca abaixo do terreno: se a neve
        // já está rasa, a casca encosta no chão em vez de afundar nele.
        transformed.y += max(relevoAltura - relevoVala + relevoTorrao, 0.0) / relevoEscalaY;
      }`;

const FRAGMENTO_DECL = `${NO_QUADRADO}uniform sampler2D tSplat;
uniform sampler2D tDetalhe;
uniform sampler2D tMascaraGrama;
varying vec4 vRelevoPiso;
varying vec4 vRelevoNua;
varying float vRelevoSeca;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
uniform vec2 uRelevoBordaN;
uniform vec2 uRelevoBordaL;
uniform vec2 uRelevoTrilhaBorda;
uniform float uRelevoBordaRuido;
uniform float uRelevoGrao;
uniform float uRelevoBump;
uniform float uRelevoTrilhaBump;
uniform float uRelevoBrilho;
uniform vec3 uRelevoCorNeve;
uniform vec3 uRelevoCorLama;
uniform vec3 uRelevoCorLamaBeira;
uniform vec3 uRelevoCorTrilha;
varying vec2 vRelevoXZ;
varying float vRelevoUp;
varying float vRelevoBeira;
varying float vRelevoAltura;
varying float vRelevoCausa;
varying vec4 vRelevoViva;
${LAMA_BEIRA_GLSL}
${CASCA_VIVA_GLSL}
${PEGADAS_GLSL}${SOB_O_GRAMADO}
${GLSL_QUEIMA_CHAO}${GLSL_ESTILO_CHAO}
${GLSL_COR_DO_PISO}`;

/**
 * No `clipping_planes_fragment` (cedo no `main`, antes de qualquer luz): o
 * splat é amostrado DE NOVO por `vRelevoXZ` e é daqui que saem a cobertura, o
 * descarte e a trilha — R/G por vértice faziam a borda seguir os triângulos.
 * O limiar do `smoothstep` é empurrado pelo ruído do detalhe, então o contorno
 * é orgânico. `cobreN + cobreL < 0.02` é a borda do descarte: sem isso a casca
 * pintaria o chão normal de branco.
 */
const FRAGMENTO_DESCARTE = `#include <clipping_planes_fragment>
      vec2 relevoUv = (vRelevoXZ - uChaoOrigem) / max(uChaoTam, vec2(0.001));
      vec4 relevoSp = texture2D(tSplat, relevoUv);
      // A8c: a lama da beira, a mesma conta do vértice, no fragmento.
      vec2 relevoBA = relevoBeiraViva(vRelevoViva, vRelevoXZ, vRelevoBeira, vRelevoAltura);
      // Longe da beira (e sob a água funda) a lama dela é zero: nada a ler.
      float relevoBeiraL = 0.0, relevoBaixo = 0.0, relevoNua = 0.0, relevoEntra = step(relevoBA.x, 1.2);
      if (NO_QUADRADO(vRelevoBeira) >= 0.001 && relevoBA.x - abs(dFdx(relevoBA.x)) - abs(dFdy(relevoBA.x)) <= 1.2) {
        float relevoMancha = texture2D(tDetalhe, vRelevoXZ * 0.033 + vec2(0.71, 0.13)).r;
        float relevoBorda = lamaBordaRuido(tDetalhe, vRelevoXZ);
        relevoBeiraL = relevoLamaBeira(relevoBA.x, relevoBA.y, vRelevoCausa, relevoMancha, relevoBorda);
        relevoNua = lamaNua(tDetalhe, vRelevoXZ, (1.0 - relevoBA.x) * 2.0, relevoBA.y, vRelevoCausa, relevoMancha, relevoBorda);
        relevoEntra = relevoLamaEntra(relevoBA.x, relevoMancha);
      }
      if (NO_QUADRADO(relevoBeiraL) > 0.0) relevoBaixo = texture2D(tDetalhe, vRelevoXZ * 0.45 + vec2(0.61, 0.07)).r;
      // A lama do banhado e a da chuva também param na beira: o fundo da água é o leito.
      // B99: no gramado e na terra nua a da chuva não cobre o chão; na terra molhada fica só a marca da pata.
      float relevoCoberto = vRelevoSeca * relevoGramaEm(relevoUv), relevoTerra = 0.0;
      vec2 relevoMarca = vec2(0.0);
      if (relevoCoberto > 0.0 && relevoSp.g > uRelevoBordaL.x) {
        relevoTerra = max(vRelevoNua.w, estiloTerraFaixas(vRelevoXZ).y * vRelevoPiso.w) * relevoCoberto;
        if (relevoTerra > 0.0) relevoMarca = pegadaEm(vRelevoXZ);
      }
      float relevoMarcada = smoothstep(0.4, 0.9, relevoTerra) * smoothstep(0.02, 0.1, relevoMarca.x + relevoMarca.y);
      relevoSp.g *= 1.0 - relevoCoberto * (1.0 - relevoMarcada);
      relevoTerra *= 1.0 - smoothstep(0.0, 0.2, relevoBeiraL);
      relevoSp.g = max(relevoSp.g * relevoEntra, relevoBeiraL);
      float relevoGrao = texture2D(tDetalhe, vRelevoXZ * uRelevoGrao).r;
      float relevoRuido = (relevoGrao - 0.5) * 2.0 * uRelevoBordaRuido;
      float relevoCobreN = smoothstep(uRelevoBordaN.x + relevoRuido, uRelevoBordaN.y + relevoRuido, relevoSp.r);
      float relevoCobreL = smoothstep(uRelevoBordaL.x + relevoRuido, uRelevoBordaL.y + relevoRuido, relevoSp.g) * (1.0 - relevoCobreN);
      // Trilha compactada (A): só dentro da neve, com a borda dela.
      // A trilha usa um ruído menor: a pegada inicial (A≈0,4) tem de aparecer
      // inteira, sem o ruído do detalhe comer metade dela.
      float relevoRuidoT = (relevoGrao - 0.5) * 2.0 * 0.05;
      float relevoCobreT = smoothstep(uRelevoTrilhaBorda.x + relevoRuidoT, uRelevoTrilhaBorda.y + relevoRuidoT, relevoSp.a) * relevoCobreN;
      if (vRelevoUp < 0.55 || (relevoCobreN + relevoCobreL < 0.02)) discard;
      // P1: a marca da pata só existe onde a casca é lama (não na neve).
      vec2 relevoPegadaRG = relevoCobreL > 0.0 ? pegadaEm(vRelevoXZ) * relevoCobreL : vec2(0.0);
      float relevoPegada = relevoPegadaRG.x;
      float relevoRebordo = relevoPegadaRG.y;`;

/**
 * Textura volumétrica: a normal (de vista, como o Lambert espera) é perturbada
 * pelas derivadas de tela do grão e pelo gradiente de A. Não é normal map, não
 * gasta UV e usa a MESMA textura de detalhe do chão: é o grão que vira relevo,
 * e o degrau da trilha que lê como buraco.
 */
const FRAGMENTO_NORMAL = `#include <normal_fragment_begin>
      normal = normalize(normal + vec3(dFdx(relevoGrao), dFdy(relevoGrao), 0.0) * uRelevoBump);
      // A8c: torrões e poças rasas na lama da beira (onda de ~0,5 u).
      float relevoTorraoF = relevoBaixo * relevoBeiraL * relevoCobreL *
        smoothstep(0.3, 0.8, relevoBeiraL);
      normal = normalize(normal + vec3(dFdx(relevoTorraoF), dFdy(relevoTorraoF), 0.0) * 2.2);
      float relevoTrilha = relevoCobreT * relevoSp.a;
      normal = normalize(normal + vec3(dFdx(relevoTrilha), dFdy(relevoTrilha), 0.0) * uRelevoTrilhaBump);
      // P1: a pegada é um BAIXO na lama: a normal desce para dentro da marca
      // (a borda de lá da luz clareia, a de cá escurece).
      float relevoPegadaH = relevoPegada - 0.4 * relevoRebordo;
      normal = normalize(normal - vec3(dFdx(relevoPegadaH), dFdy(relevoPegadaH), 0.0) * 2.4);`;

/**
 * No `color_fragment`: a neve é `cor_neve` puxada para branco pelo grão, com
 * faísca rara no pico; a lama é `cor_lama` escurecida/clareada pelo grão; a
 * TRILHA é `cor_trilha`, azul-acinzentada e mais escura que o branco — é ela
 * que faz a passagem aparecer no meio da neve (antes a casca cobria a marca do
 * chão e a trilha sumia). O material nasce branco e sem cor por vértice, então
 * multiplicar é pintar. O peso entre as duas é a cobertura.
 */
const FRAGMENTO_COR = `#include <color_fragment>
      vec3 relevoCorNeve = mix(uRelevoCorNeve, vec3(1.0), relevoGrao * 0.5);
      float relevoFaisca = pow(max(0.0, relevoGrao - 0.9) * 10.0, 3.0) * uRelevoBrilho;
      relevoCorNeve += vec3(relevoFaisca);
      vec3 relevoCorTrilha = uRelevoCorTrilha * (0.88 + 0.24 * relevoGrao);
      relevoCorNeve = mix(relevoCorNeve, relevoCorTrilha, relevoCobreT);
      // Chão da beira: na beira, a lama é a terra molhada do chão (a mesma
      // cor, mais escura rente à água); o grão e os torrões dão a variação.
      float relevoDistBeira = (1.0 - relevoBA.x) * 2.0;
      vec3 relevoCorBeira = uRelevoCorLamaBeira * mix(0.78, 1.0, smoothstep(0.0, 0.35, relevoDistBeira));
      // CB2 (operador: fronteiras sem suavização): na borda da casca o chão
      // em volta é a terra úmida (×1,18) misturada à lama; a casca começa
      // nessa cor e escurece para o miolo, em vez de um degrau de ~20%.
      float relevoMiolo = smoothstep(0.3, 0.8, relevoBeiraL);
      relevoCorBeira *= mix(${BORDA_CASCA_CLARA.toFixed(2)}, 1.0, relevoMiolo);
      // Rente à água toda lama, a do banhado e a da chuva também, é a terra da beira, que segue no fundo.
      float relevoRente = 1.0 - smoothstep(0.0, 0.5, relevoDistBeira);
      vec3 relevoCorLama = mix(uRelevoCorLama, relevoCorBeira, max(relevoRente, smoothstep(0.0, 0.25, relevoBeiraL))) * (0.8 + 0.4 * relevoGrao);
      // A8c: na beira, os baixos dos torrões ficam mais escuros (água junta),
      // só no miolo (CB2: na borda o escurecido lia como contorno).
      relevoCorLama *= mix(1.0, 0.72 + 0.4 * smoothstep(0.25, 0.65, relevoBaixo), relevoBeiraL * relevoMiolo);
      // Sob o gramado a lama tem a cor do piso, molhada: entre as lâminas ela não lê como terra exposta. Fica marrom na
      // beira, na clareira, na trilha e onde a pata bateu, e chega ao verde em degradê.
      float relevoGramado = vRelevoPiso.z * smoothstep(0.15, 0.8, texture2D(tMascaraGrama, relevoUv).r + (relevoGrao - 0.5) * 0.3)
        * (1.0 - relevoRente) * (1.0 - relevoNua) * (1.0 - 0.7 * smoothstep(0.1, 0.55, relevoSp.a));
      if (relevoGramado > 0.0 && relevoCobreL > 0.0) {
        relevoGramado *= 1.0 - estiloTerraFaixas(vRelevoXZ).y * vRelevoPiso.w;
        float relevoQuente = estiloQuente(vRelevoXZ) * (1.0 + vRelevoPiso.x) + vRelevoPiso.y * ${TOM_MAXIMO.toFixed(1)};
        relevoCorLama = mix(relevoCorLama, corDoPiso(relevoQuente, vRelevoXZ) * ${PISO_MOLHADO.toFixed(2)}, 0.9 * relevoGramado);
      }
      // A terra pisada na chuva é a do lugar, molhada.
      relevoCorLama = mix(relevoCorLama, vRelevoNua.rgb * ${TERRA_MOLHADA.toFixed(2)} * (0.85 + 0.3 * relevoGrao), relevoTerra);
      // A lama da queimada é cinza molhada: a mancha do chão (chao_view)
      // segue por cima dela, mais escura.
      vec2 relevoQueimaDx = dFdx(vRelevoXZ), relevoQueimaDy = dFdy(vRelevoXZ);
      if (uQueimaChaoCaixa.z > 0.0) {
        float relevoManchaQ = uQueimaChaoPo > 0.5 ? 0.0 : texture2D(tDetalhe, vRelevoXZ * 0.11).r;
        vec3 relevoBrasa;
        relevoCorLama = chaoQueimado(relevoCorLama, vRelevoXZ, relevoQueimaDx, relevoQueimaDy, relevoManchaQ, relevoGrao, 0.6, relevoBrasa);
      }
      float relevoMistura = relevoCobreN / max(relevoCobreN + relevoCobreL, 1e-3);
      diffuseColor.rgb *= mix(relevoCorLama, relevoCorNeve, relevoMistura);
      // P1: o fundo da pegada é lama mais molhada e mais escura.
      diffuseColor.rgb *= (1.0 - 0.5 * relevoPegada) * (1.0 + 0.18 * relevoRebordo);
      // Reforço de leitura: a trilha também escurece um pouco.
      diffuseColor.rgb *= 1.0 - 0.16 * relevoCobreT;`;

/**
 * O material da casca, um só para todos os chunks. `chao` são os uniforms VIVOS
 * do `chao_view.ts`: splat, detalhe, canto e tamanho entram por REFERÊNCIA — o
 * upload do splat continua sendo um só.
 */
export function criarMaterialRelevo(
  chao: ChaoUniforms,
  cfg: unknown,
  nuvens?: NuvensUniforms
): THREE.Material {
  const v = volumeDe(cfg);
  const bordaN = bordaUniforme(v.neve_borda);
  const bordaL = bordaUniforme(v.lama_borda);
  const bordaT = bordaUniforme(v.trilha_borda);
  const bordaV = bordaUniforme(v.vala_borda);

  const uniforms: Record<string, THREE.IUniform> = {
    // Do chão, por referência: nada é copiado nem recriado aqui.
    tSplat: chao.tSplat ?? { value: null },
    tDetalhe: chao.tDetalhe ?? { value: null },
    uChaoOrigem: chao.uChaoOrigem ?? { value: new THREE.Vector2(X0, Z0) },
    uChaoTam: chao.uChaoTam ?? { value: new THREE.Vector2(LARGURA, ALTURA) },
    uRelevoNeve: { value: v.neve_altura },
    uRelevoLama: { value: v.lama_altura },
    uRelevoBordaN: { value: new THREE.Vector2(bordaN[0], bordaN[1]) },
    uRelevoBordaL: { value: new THREE.Vector2(bordaL[0], bordaL[1]) },
    uRelevoGrao: { value: v.grao },
    uRelevoBump: { value: v.relevo },
    uRelevoBrilho: { value: v.brilho_neve },
    uRelevoCorNeve: { value: new THREE.Vector3(v.cor_neve[0], v.cor_neve[1], v.cor_neve[2]) },
    uRelevoCorLama: { value: new THREE.Vector3(v.cor_lama[0], v.cor_lama[1], v.cor_lama[2]) },
    uRelevoCorLamaBeira: { value: new THREE.Color(COR_TERRA_MOLHADA) },
    uRelevoCorTrilha: { value: new THREE.Vector3(v.cor_trilha[0], v.cor_trilha[1], v.cor_trilha[2]) },
    uRelevoVala: { value: v.vala },
    uRelevoTrilhaBorda: {
      value: new THREE.Vector2(bordaT[0], bordaT[1]),
    },
    uRelevoValaBorda: { value: new THREE.Vector2(bordaV[0], bordaV[1]) },
    uRelevoBordaRuido: { value: BORDA_RUIDO },
    // O bump da trilha usa o mesmo número do granulado: A sobe depressa na
    // borda do disco, então o gradiente já é forte sem exagerar na escala.
    uRelevoTrilhaBump: { value: v.trilha_bump },
    // P1: as pegadas na lama (`pegadas_view`), por referência.
    tPegadas: UNIFORMS_PEGADAS.tPegadas,
    uPegadasOrigem: UNIFORMS_PEGADAS.uPegadasOrigem,
    uPegadasTam: UNIFORMS_PEGADAS.uPegadasTam,
    ...UNIFORMES_QUEIMA_CHAO,
    // Do gramado, por referência: a máscara, as manchas e a cor da lâmina (`grama_view` as põe no chão).
    tMascaraGrama: chao.tMascaraGrama ?? { value: null },
  };
  const estiloReserva = uniformsEstiloChao(), doChao = chao as Record<string, THREE.IUniform | undefined>;
  for (const nome of NOMES_ESTILO_CHAO) uniforms[nome] = doChao[nome] ?? estiloReserva[nome];
  for (const nome of UNIFORMES_COR_MEDIA) if (doChao[nome]) uniforms[nome] = doChao[nome];

  // Material PRÓPRIO: branco (a cor vem do patch), sem cor por vértice e sem
  // cor de instância (a casca pinta neve/lama, não herda a grama por baixo).
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.name = 'relevo';
  // No chão exatamente embaixo da casca (borda do descarte, deslocamento ~0)
  // o teste de profundidade empataria; o offset puxa a casca para a câmera.
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  mat.polygonOffsetUnits = -2;

  // A casca também recebe a sombra de nuvem do chão: sem isso, sob nuvem a
  // neve ficaria mais clara que o terreno ao redor. O patch de nuvens entra
  // ANTES (na `color_fragment`) e o da casca encadeia por cima.
  if (nuvens) comSombraDeNuvens(mat, nuvens);
  let compilado = false;
  encadearRemendo(mat, 'relevo', (shader) => {
    compilado = true;
    remendar(shader, {
      uniforms,
      verticeDecl: VERTICE_DECL,
      vertice: [['#include <begin_vertex>', VERTICE_CODIGO]],
      fragmentoDecl: FRAGMENTO_DECL,
      fragmento: [
        ['#include <clipping_planes_fragment>', FRAGMENTO_DESCARTE],
        ['#include <normal_fragment_begin>', FRAGMENTO_NORMAL],
        ['#include <color_fragment>', FRAGMENTO_COR],
        // Sob a cheia ela é chão, como a terra ao lado.
        ['#include <opaque_fragment>', `#include <opaque_fragment>\n  gl_FragColor.a = ${ALFA_CHAO};`],
      ],
    });
  });

  // Sem neve nem lama em lugar nenhum da janela, a casca descarta TODO pixel
  // (sobre o terreno inteiro, uma camada a mais com discard). O `chao_view`
  // chama isto a cada subida do splat; o material só sai da lista depois de
  // compilado uma vez, para a primeira neve não esperar um programa novo.
  const atualizarCasca = (textura: Uint8Array): void => {
    const pode = cascaPodeAparecer(textura, bordaN, bordaL, BORDA_RUIDO);
    const e = foraDaBeira(chao), img = (uniforms.tSplat.value as THREE.DataTexture | null)?.image;
    e.pode = pode;
    e.subidas++;
    e.cabe = (r, g) => cascaCabe(r, g, bordaN, bordaL, BORDA_RUIDO);
    if (pode && img?.data === textura) resumirSplat(e, textura, img.width, img.height);
    else e.resumo = null;
    mat.visible = !compilado || pode;
  };
  mat.userData.atualizarCasca = atualizarCasca;
  return mat;
}

const LIMIAR_CASCA = 0.02 - 1e-3;
/** A maior cobertura (neve + lama) com estes bytes do splat e o ruído a favor. */
function somaDaCasca(r: number, g: number, bordaN: readonly [number, number], bordaL: readonly [number, number], ruido: number): number {
  return smoothstep(bordaN[0] - ruido, bordaN[1] - ruido, (r + 1) / 255) + smoothstep(bordaL[0] - ruido, bordaL[1] - ruido, (g + 1) / 255);
}
function cascaCabe(r: number, g: number, bordaN: readonly [number, number], bordaL: readonly [number, number], ruido: number): boolean {
  return somaDaCasca(r, g, bordaN, bordaL, ruido) >= LIMIAR_CASCA;
}

/**
 * A casca pode pintar algum pixel? O fragmento descarta quando
 * `cobreN + cobreL < 0,02`; cada termo cresce com R (neve) e G (umidade) e o
 * ruído do detalhe só empurra a borda em ±`ruido`. Com o MAIOR byte da
 * textura (+1 de folga; filtro linear e mipmap não passam do maior valor) e o
 * ruído mais favorável, se nem assim a soma chega ao limiar, nenhum pixel passa.
 */
export function cascaPodeAparecer(
  textura: Uint8Array,
  bordaN: readonly [number, number],
  bordaL: readonly [number, number],
  ruido: number
): boolean {
  let rMax = 0;
  let gMax = 0;
  for (let p = 0; p < textura.length; p += 4) {
    const r = textura[p], g = textura[p + 1];
    if (r <= rMax && g <= gMax) continue;
    if (r > rMax) rMax = r;
    if (g > gMax) gMax = g;
    // L1.13a: a soma só cresce com os máximos; passou do limiar com folga
    // (acima do erro de arredondamento da conta), a resposta já é "sim".
    if (somaDaCasca(rMax, gMax, bordaN, bordaL, ruido) >= LIMIAR_CASCA + 1e-9) return true;
  }
  return cascaCabe(rMax, gMax, bordaN, bordaL, ruido);
}

/**
 * Cria a casca de relevo em cima de `fonte` (o `InstancedMesh` do chão, na cena
 * detalhada, ou o `Mesh` do terreno gerado). `chao` são os uniforms VIVOS do
 * `chao_view.ts`: splat, detalhe, canto e tamanho entram por REFERÊNCIA — o
 * upload do splat continua sendo um só. `material` permite que os 25 chunks do
 * terreno compartilhem o MESMO material (o programa e os uniforms são um só).
 */
export function criarRelevo(
  fonte: THREE.Mesh | THREE.InstancedMesh,
  chao: ChaoUniforms,
  cfg: unknown,
  nuvens?: NuvensUniforms,
  material?: THREE.Material
): Relevo {
  const mesh = duplicar(fonte, material ?? criarMaterialRelevo(chao, cfg, nuvens));
  const geo = mesh.geometry, daBeira = lamaDaBeiraNaFrente(geo, bordaUniforme(volumeDe(cfg).lama_borda)), estado = foraDaBeira(chao);
  // A geometria é a do chão: o corte vale só durante o desenho da casca.
  if (daBeira < (geo.index?.count ?? 0)) {
    if (!geo.boundingBox) geo.computeBoundingBox();
    const origem = chao.uChaoOrigem?.value as THREE.Vector2 | undefined, caixa = new THREE.Box3();
    let pode = true, vistas = -1, ox: number | undefined, oz: number | undefined;
    mesh.onBeforeRender = () => {
      // Só refaz quando o splat subiu ou a janela andou. A malha não se move.
      if (vistas !== estado.subidas || ox !== origem?.x || oz !== origem?.y) {
        vistas = estado.subidas; ox = origem?.x; oz = origem?.y;
        caixa.copy(geo.boundingBox!).applyMatrix4(mesh.matrixWorld);
        pode = (mesh as THREE.InstancedMesh).isInstancedMesh ? estado.pode : podeNoRetangulo(estado, chao, caixa.min.x, caixa.min.z, caixa.max.x, caixa.max.z);
      }
      if (!pode) geo.drawRange.count = daBeira;
    };
    mesh.onAfterRender = () => { geo.drawRange.count = Infinity; };
  }
  return { mesh };
}
