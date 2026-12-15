import * as THREE from 'three';
import { comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import { PEGADAS_GLSL, UNIFORMS_PEGADAS } from './pegadas_view';
import { BEIRA_VIVA_GLSL } from './beira_viva_view';
import { ALTURA, LARGURA, X0, Z0 } from './sim/natureza';
import { lerVolume, type Volume } from './sim/relevo';
import { OTIM } from './otim';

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
 * - o chão tem cor por vértice, patch de nuvem e patch de splat; deslocá-lo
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
 *   (`smoothstep(vala_borda, A)·vala`). Paredes (`normalY ≤ 0.55`) não
 *   levantam: ficam onde estão e o fragmento as descarta.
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
 * Lambert): a pegada fina (raio 0,26) aparece pela cor e pelo bump, e a vala
 * geométrica só abre com A alto — várias passadas no mesmo texel. A malha tem
 * ~1 vértice por célula, então cavar um disco de 0,26 unidade por geometria
 * seria pedir uma resolução que ela não tem.
 *
 * A casca usa `polygonOffset` para não brigar com o chão exatamente embaixo
 * dela (onde o deslocamento é ~0, na borda do descarte): o `factor -2` a puxa
 * para a câmera no teste de profundidade.
 *
 * Números de desenho: `dados/superficie.json` → `visual.volume` (cópia em
 * `web/src/data/`); a reserva mora em `sim/relevo.ts` (`PADRAO`).
 */

/**
 * A terra molhada da beira (sRGB): a lama do chão do relevo
 * (`terreno_relevo_view`, `uTerraMolhada`) e a da casca na beira usam a
 * mesma — chão da beira (2026-12-13): a lama é de uma cor só.
 */
export const COR_TERRA_MOLHADA = '#5b4733';

/** Os uniforms que o chão publica (o mesmo objeto, não uma cópia). */
export type ChaoUniforms = Record<string, THREE.IUniform>;

export interface Relevo {
  /** A cópia deslocável da malha do chão (`Mesh` ou `InstancedMesh`). */
  mesh: THREE.Mesh | THREE.InstancedMesh;
  /** O splat sobe pelo `chao` (uniformes compartilhados); aqui não há upload. */
  atualizar(s?: unknown): void;
}

/** Registro não-array, para as seções do cfg. */
function registro(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/**
 * O cfg de `criarRelevo` é o `dados/superficie.json` INTEIRO (como no chão e na
 * grama); a seção do relevo mora em `visual.volume`.
 */
function volumeDe(cfg: unknown): Volume {
  const raiz = registro(cfg) ?? {};
  const visual = registro(raiz.visual) ?? {};
  return lerVolume(visual.volume);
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

/** Canto e tamanho do mundo, com reserva no mesmo lugar do `chao_view.ts`. */
function origemDoChao(chao: ChaoUniforms): { x0: number; z0: number } {
  const v = chao?.uChaoOrigem?.value as THREE.Vector2 | undefined;
  if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) return { x0: v.x, z0: v.y };
  return { x0: X0, z0: Z0 };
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
  copia.renderOrder = fonte.renderOrder;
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

/**
 * A8c: lama da beira dos rios com corpo. A casca lê também a beira do chão
 * do relevo (`beiraAgua`, 0 seco, 1 na linha d'água, acima de 1 sob a água)
 * e, desde a N1 (revisão de naturalidade), a altura do chão acima da água e
 * a lama com causa (`margemAgua`): a lama vale como G do splat (até
 * `LAMA_BEIRA`) só onde há causa (manchas, bordas das poças) e só na faixa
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
float lamaBordaBeira(float dist, float altura, float causa, float mancha, float borda) {
  float c = smoothstep(0.32, 0.55, causa + (mancha - 0.5) * 0.3 + borda * 0.4);
  if (c <= 0.0) return 0.0;
  // A faixa em que o nível oscila (até a cheia), recortada.
  float zona = 1.0 - smoothstep(0.04, 0.12, altura + (mancha - 0.5) * 0.12 + borda * 0.16);
  // No plano, some antes dos 2 u que o chão lê, recortada (sem linha paralela).
  return c * zona * (1.0 - smoothstep(0.6, 1.7, dist + (mancha - 0.5) * 0.8 + borda * 1.3));
}
float relevoLamaBeira(float beira, float altura, float causa, float mancha, float borda) {
  if (beira < 0.001 || beira > 1.2) return 0.0;
  // Distância à linha d'água: positiva em terra, negativa sob a água.
  float dist = (1.0 - beira) * 2.0;
  // A lama entra na água (até ~0,35 u, recortada), sem faixa limpa na beira.
  float sob = 1.0 - smoothstep(0.08 + 0.2 * mancha, 0.38, -dist);
  return lamaBordaBeira(dist, altura, causa, mancha, borda) * sob * 0.85;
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

const VERTICE_DECL = `uniform sampler2D tSplat;
uniform sampler2D tDetalhe;
attribute float beiraAgua;
attribute vec2 margemAgua;
attribute vec4 beiraViva;
varying vec4 vRelevoViva;
${CASCA_VIVA_GLSL}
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

const FRAGMENTO_DECL = `uniform sampler2D tSplat;
uniform sampler2D tDetalhe;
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
${PEGADAS_GLSL}
`;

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
      float relevoBeiraL = relevoLamaBeira(relevoBA.x, relevoBA.y, vRelevoCausa,
        texture2D(tDetalhe, vRelevoXZ * 0.033 + vec2(0.71, 0.13)).r, lamaBordaRuido(tDetalhe, vRelevoXZ));
      relevoSp.g = max(relevoSp.g, relevoBeiraL);
      float relevoGrao = texture2D(tDetalhe, vRelevoXZ * uRelevoGrao).r;
      float relevoRuido = (relevoGrao - 0.5) * 2.0 * uRelevoBordaRuido;
      float relevoCobreN = smoothstep(uRelevoBordaN.x + relevoRuido, uRelevoBordaN.y + relevoRuido, relevoSp.r);
      float relevoCobreL = smoothstep(uRelevoBordaL.x + relevoRuido, uRelevoBordaL.y + relevoRuido, relevoSp.g) * (1.0 - relevoCobreN);
      // Trilha compactada (A): só dentro da neve, com a borda dela.
      // A trilha usa um ruído menor: a pegada inicial (A≈0,4) tem de aparecer
      // inteira, sem o ruído do detalhe comer metade dela.\n      float relevoRuidoT = (relevoGrao - 0.5) * 2.0 * 0.05;\n      float relevoCobreT = smoothstep(uRelevoTrilhaBorda.x + relevoRuidoT, uRelevoTrilhaBorda.y + relevoRuidoT, relevoSp.a) * relevoCobreN;
      if (vRelevoUp < 0.55 || (relevoCobreN + relevoCobreL < 0.02)) discard;
      // P1: a marca da pata só existe onde a casca é lama (não na neve).
      vec2 relevoPegadaRG = pegadaEm(vRelevoXZ) * relevoCobreL;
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
      float relevoTorraoF = texture2D(tDetalhe, vRelevoXZ * 0.45 + vec2(0.61, 0.07)).r * relevoBeiraL * relevoCobreL *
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
      relevoCorNeve = mix(relevoCorNeve, relevoCorTrilha, relevoCobreT);\n      // Reforço de leitura: a trilha também escurece um pouco.
      // Chão da beira: na beira, a lama é a terra molhada do chão (a mesma
      // cor, mais escura rente à água); o grão e os torrões dão a variação.
      float relevoDistBeira = (1.0 - relevoBA.x) * 2.0;
      vec3 relevoCorBeira = uRelevoCorLamaBeira * mix(0.78, 1.0, smoothstep(0.0, 0.35, relevoDistBeira));
      // CB2 (operador: fronteiras sem suavização): na borda da casca o chão
      // em volta é a terra úmida (×1,18) misturada à lama; a casca começa
      // nessa cor e escurece para o miolo, em vez de um degrau de ~20%.
      float relevoMiolo = smoothstep(0.3, 0.8, relevoBeiraL);
      relevoCorBeira *= mix(${BORDA_CASCA_CLARA.toFixed(2)}, 1.0, relevoMiolo);
      vec3 relevoCorLama = mix(uRelevoCorLama, relevoCorBeira, smoothstep(0.0, 0.25, relevoBeiraL)) * (0.8 + 0.4 * relevoGrao);
      // A8c: na beira, os baixos dos torrões ficam mais escuros (água junta),
      // só no miolo (CB2: na borda o escurecido lia como contorno).
      float relevoBaixo = texture2D(tDetalhe, vRelevoXZ * 0.45 + vec2(0.61, 0.07)).r;
      relevoCorLama *= mix(1.0, 0.72 + 0.4 * smoothstep(0.25, 0.65, relevoBaixo), relevoBeiraL * relevoMiolo);
      float relevoMistura = relevoCobreN / max(relevoCobreN + relevoCobreL, 1e-3);
      diffuseColor.rgb *= mix(relevoCorLama, relevoCorNeve, relevoMistura);
      // P1: o fundo da pegada é lama mais molhada e mais escura.
      diffuseColor.rgb *= (1.0 - 0.5 * relevoPegada) * (1.0 + 0.18 * relevoRebordo);\n      diffuseColor.rgb *= 1.0 - 0.16 * relevoCobreT;`;

/**
 * Cria a casca de relevo em cima de `fonte` (o `InstancedMesh` do chão, na cena
 * detalhada, ou o `Mesh` do terreno gerado). `chao` são os uniforms VIVOS do
 * `chao_view.ts`: splat, detalhe, canto e tamanho entram por REFERÊNCIA — o
 * upload do splat continua sendo um só.
 */
export function criarMaterialRelevo(
  chao: ChaoUniforms,
  cfg: unknown,
  nuvens?: NuvensUniforms
): THREE.Material {
  const v = volumeDe(cfg);
  const origem = origemDoChao(chao);
  const bordaN = bordaUniforme(v.neve_borda);
  const bordaL = bordaUniforme(v.lama_borda);
  const bordaT = bordaUniforme(v.trilha_borda);
  const bordaV = bordaUniforme(v.vala_borda);

  const uniforms: Record<string, THREE.IUniform> = {
    // Do chão, por referência: nada é copiado nem recriado aqui.
    tSplat: chao.tSplat ?? { value: null },
    tDetalhe: chao.tDetalhe ?? { value: null },
    uChaoOrigem: chao.uChaoOrigem ?? { value: new THREE.Vector2(origem.x0, origem.z0) },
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
  };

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
  const anterior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    anterior?.call(mat, shader, renderer);
    for (const nome of Object.keys(uniforms)) shader.uniforms[nome] = uniforms[nome];
    shader.vertexShader = VERTICE_DECL + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', VERTICE_CODIGO);
    shader.fragmentShader = FRAGMENTO_DECL + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>',
      FRAGMENTO_DESCARTE
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      FRAGMENTO_NORMAL
    );
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', FRAGMENTO_COR);
  };
  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|relevo`;

  // Sem neve nem lama em lugar nenhum da janela, a casca descarta TODO pixel
  // (sobre o terreno inteiro, uma camada a mais com discard). O `chao_view`
  // chama isto a cada subida do splat; o material só sai da lista depois de
  // compilado uma vez, para a primeira neve não esperar um programa novo.
  let compilado = false;
  const compilar = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    compilado = true;
    compilar.call(mat, shader, renderer);
  };
  const atualizarCasca = (textura: Uint8Array): void => {
    mat.visible = !compilado || cascaPodeAparecer(textura, bordaN, bordaL, BORDA_RUIDO);
  };
  mat.userData.atualizarCasca = atualizarCasca;
  return mat;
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
  const passo = (a: number, b: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const soma = (r: number, g: number): number =>
    passo(bordaN[0] - ruido, bordaN[1] - ruido, (r + 1) / 255) + passo(bordaL[0] - ruido, bordaL[1] - ruido, (g + 1) / 255);
  const LIMIAR = 0.02 - 1e-3;
  let rMax = 0;
  let gMax = 0;
  for (let p = 0; p < textura.length; p += 4) {
    const r = textura[p], g = textura[p + 1];
    if (r <= rMax && g <= gMax) continue;
    if (r > rMax) rMax = r;
    if (g > gMax) gMax = g;
    // L1.13a: a soma só cresce com os máximos; passou do limiar com folga
    // (acima do erro de arredondamento da conta), a resposta já é "sim".
    if (OTIM.cascaSaiCedo && soma(rMax, gMax) >= LIMIAR + 1e-9) return true;
  }
  return soma(rMax, gMax) >= LIMIAR;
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
  const mat = material ?? criarMaterialRelevo(chao, cfg, nuvens);
  const mesh = duplicar(fonte, mat);

  const atualizar = (_s?: unknown): void => {
    // Nada a subir: o splat é o MESMO objeto do chão e sobe em
    // `chao.atualizar`. O método existe para o `World` tratar a casca como as
    // outras camadas sem abrir exceção no laço.
  };

  return { mesh, atualizar };
}
