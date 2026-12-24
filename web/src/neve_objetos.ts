import * as THREE from 'three';
import { encadearRemendo, remendar } from './remendo';
import { SERRA_VIVA } from './sim/mapa/serra_viva';
import { fracao, positivo, registro, secao, triploAparado } from './sim/cfg';
import { ALTURA, LARGURA, X0, Z0 } from './sim/natureza';
import { PAREDOES_NOVOS } from './sim/mapa/relevo_opcao';

/**
 * NEVE NOS OBJETOS — a neve do chão pousando em pedras, troncos e troncos
 * caídos (ajuste de 2026-11-30, ponto 4 do pedido do operador).
 *
 * Até aqui a neve só existia no chão (`chao_view.ts`) e na casca de relevo
 * (`relevo_view.ts`): pedra e tronco ficavam pretos no meio de um mundo branco.
 * Este patch amostra o MESMO splat da `sim/superficie.ts` na posição de MUNDO
 * do objeto e mistura um branco-azulado onde a face aponta para cima e o chão
 * em volta já tem neve. Nada de material novo, textura nova ou malha nova: é um
 * remendo num Lambert que já existe.
 *
 * Detalhes que importam:
 *
 * - **Encadeia o patch anterior** (`remendo.ts`): a casca do
 *   `makeBarkMaterial` (`world.ts`) já tem o patch de vento (`casca-vento`).
 * - **A âncora é o primeiro `#include <begin_vertex>`**: como o patch de vento
 *   substitui esse include por um bloco que começa com ele, o nosso código cai
 *   ANTES do deslocamento do vento. É o que se quer: a neve fica presa ao
 *   repouso do tronco e não escorrega a cada rajada.
 * - **Cobertura no fragmento**: amostrar o splat no vértice daria a borda reta
 *   dos triângulos (é o defeito que a casca de relevo acabou de perder). O
 *   `varying` leva só a posição e a normal; quem decide é o fragmento, com o
 *   limiar empurrado pelo ruído da textura de detalhe do chão.
 * - **Normal de MUNDO**: com `#ifdef USE_INSTANCING`, como no `chao_view.ts` —
 *   pedras, troncos e troncos caídos são os três `InstancedMesh`/`Mesh` da
 *   cena, e a normal de objeto não serve quando a matriz roda a instância.
 *
 * Números: `NEVE_PADRAO` abaixo. O `cfg` é um JSON inteiro, com a seção
 * `neve_objetos` na raiz ou em `visual.neve_objetos` — então quem chama passa o
 * `superficie.json` sem saber de nada (hoje ele não tem a seção). Ausente ou
 * inválido cai na reserva.
 */

/** Configuração lida do JSON; TUDO opcional, com reserva no `NEVE_PADRAO`. */
export interface NeveObjetosConfig {
  /** `normal.y` de mundo a partir do qual a face recebe neve (~0,35). */
  limiar_normal?: number;
  /** R do splat a partir do qual o chão em volta já tem neve (~0,12). */
  limiar_neve?: number;
  /** Cor do branco-azulado (linear). */
  cor?: [number, number, number];
  /** Quanto da cor da neve entra onde a cobertura é cheia (0–1). */
  forca?: number;
  /** Escala do detalhe na amostra do grão (amostras por unidade). */
  grao?: number;
  /** Amplitude (±) do ruído no limiar, em unidade de R do splat. */
  borda?: number;
}

/** A reserva (não há seção no JSON hoje: os números moram aqui). */
export const NEVE_PADRAO: Readonly<NeveObjetosConfig> = {
  limiar_normal: 0.35,
  limiar_neve: 0.12,
  cor: [0.9, 0.94, 1.0],
  forca: 1,
  grao: 2.6,
  borda: 0.12,
};

/** A configuração já validada (todos os campos presentes). */
interface Resolvido {
  limiar_normal: number;
  limiar_neve: number;
  cor: [number, number, number];
  forca: number;
  grao: number;
  borda: number;
}

/** A neve compactada, a mesma da casca (`superficie.json`, `volume.cor_trilha`). */
const COR_TRILHA = [0.47, 0.54, 0.65] as const;

/** O vento limpa pedaços do topo da laje: ali a rocha aparece no meio da neve. Duas leituras em ângulos diferentes: uma só mostraria a grade do ruído em quinas retas. */
const VARRIDA = `float neveVento = 0.62 * texture2D(tDetalhe, vec2(0.0869 * vNeveXZ.x - 0.0675 * vNeveXZ.y, 0.0675 * vNeveXZ.x + 0.0869 * vNeveXZ.y) + vec2(0.27, 0.61)).r
        + 0.38 * texture2D(tDetalhe, vec2(0.079 * vNeveXZ.x + 0.196 * vNeveXZ.y, -0.196 * vNeveXZ.x + 0.079 * vNeveXZ.y) + vec2(0.71, 0.18)).r;
      neveSp.r *= 0.12 + 0.88 * smoothstep(0.39, 0.5, neveVento);`;

/** O molhado na rocha: a umidade do splat escurece, como no cascalho em volta. */
const MOLHADA = `diffuseColor.rgb *= 1.0 - 0.35 * smoothstep(0.02, 0.35, neveSp.g);
      `;

/** O chão da parede é íngreme demais para a neve, mas o topo do bloco não: ele lê a do chão em volta. Só nos blocos (`kit_rocha.ALFA_DO_KIT`). */
const NEVE_NA_PAREDE = `if (vColor.a < 0.95 && vNeveUp > 0.3) {
        vec2 nevePasso = 2.4 / max(uChaoTam, vec2(0.001));
        neveSp.r = max(neveSp.r, 0.9 * max(max(texture2D(tSplat, neveUv + nevePasso * vec2(1.0, 0.0)).r, texture2D(tSplat, neveUv - nevePasso * vec2(1.0, 0.0)).r), max(texture2D(tSplat, neveUv + nevePasso * vec2(0.0, 1.0)).r, texture2D(tSplat, neveUv - nevePasso * vec2(0.0, 1.0)).r)));
      }
      `;

/** Na serra nova a chuva empoça nos baixos do topo plano: espelho escuro, com o claro do céu. */
const POCA = `float pocaLaje = smoothstep(0.1, 0.4, neveSp.g) * smoothstep(0.93, 0.98, vNeveUp) * smoothstep(0.545, 0.565, neveVento);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.3 + vec3(0.06, 0.1, 0.14), pocaLaje);
      `;

/** Largura do `smoothstep` da neve em R (constante de shader, como o resto). */
const RAMPA = 0.22;

/** Resolve o cfg parcial contra o `NEVE_PADRAO` (nada quebra com lixo). */
export function lerNeveObjetos(cfg: unknown): Resolvido {
  const c = registro(registro(cfg)?.neve_objetos) ?? secao(secao(cfg, 'visual'), 'neve_objetos');
  const p = NEVE_PADRAO;
  return {
    limiar_normal: fracao(c.limiar_normal, p.limiar_normal!),
    limiar_neve: fracao(c.limiar_neve, p.limiar_neve!),
    cor: triploAparado(c.cor, p.cor!),
    forca: fracao(c.forca, p.forca!),
    grao: positivo(c.grao, p.grao!),
    // O ruído nunca pode virar a rampa: com borda > RAMPA o par do smoothstep
    // sairia em ordem trocada (metade da neve sumiria).
    borda: Math.min(fracao(c.borda, p.borda!), RAMPA * 0.9),
  };
}

// --- shader ----------------------------------------------------------------

const VERTICE_DECL = `varying vec2 vNeveXZ;
varying float vNeveUp;
`;

/**
 * Depois do `begin_vertex`: posição e normal de MUNDO do objeto. O
 * `#ifdef USE_INSTANCING` é o do chão: pedras e troncos são instanciados, o
 * tronco caído não.
 */
const VERTICE_CODIGO = `#include <begin_vertex>
      mat4 neveMatriz = modelMatrix;
      vec3 neveNormal = objectNormal;
      #ifdef USE_INSTANCING
        neveMatriz = modelMatrix * instanceMatrix;
        neveNormal = mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal;
      #endif
      vNeveXZ = (neveMatriz * vec4(transformed, 1.0)).xz;
      vNeveUp = normalize(neveNormal).y;`;

const FRAGMENTO_DECL = `uniform sampler2D tSplat;
uniform sampler2D tDetalhe;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
uniform float uNeveLimiar;
uniform float uNeveNormal;
uniform float uNeveForca;
uniform float uNeveGrao;
uniform float uNeveBorda;
uniform vec3 uNeveCor;
uniform vec3 uNeveTrilha;
varying vec2 vNeveXZ;
varying float vNeveUp;
`;

/**
 * No `color_fragment` (a cor do material e a do vértice já entraram): o splat
 * é amostrado na posição de mundo do objeto; a neve entra só na face virada
 * para cima e onde o chão em volta já tem neve. A borda é o ruído do detalhe
 * empurrando o limiar — o mesmo truque do chão e da casca.
 */
const FRAGMENTO_CODIGO = `#include <color_fragment>
      vec2 neveUv = (vNeveXZ - uChaoOrigem) / max(uChaoTam, vec2(0.001));
      vec4 neveSp = texture2D(tSplat, neveUv);
      float neveGrao = texture2D(tDetalhe, vNeveXZ * uNeveGrao).r;
      float neveRuido = (neveGrao - 0.5) * 2.0 * uNeveBorda;
      float neveAcima = smoothstep(uNeveNormal - 0.15, uNeveNormal + 0.25, vNeveUp);
      float neveCobre = smoothstep(uNeveLimiar + neveRuido, uNeveLimiar + ${RAMPA.toFixed(2)} + neveRuido, neveSp.r) * neveAcima;
      vec3 neveCor = uNeveCor * (0.92 + 0.16 * neveGrao);
      // A trilha pisada, na cor da neve compacta.
      neveCor = mix(neveCor, uNeveTrilha * (0.85 + 0.3 * neveGrao), smoothstep(0.03, 0.26, neveSp.a));
      diffuseColor.rgb = mix(diffuseColor.rgb, neveCor, clamp(neveCobre * uNeveForca, 0.0, 1.0));`;

/**
 * Aplica a neve num `MeshLambertMaterial` que já pode ter outro patch (o vento
 * da casca, `world.makeBarkMaterial`).
 *
 * `chao` são os uniforms VIVOS do `chao_view.ts` — splat, detalhe, canto e
 * tamanho entram por REFERÊNCIA, então o upload do splat continua sendo um só.
 * Devolve os uniforms criados (útil para prova e para ajuste em tempo real).
 */
export function aplicarNeveNoObjeto(
  mat: THREE.Material,
  chao: Record<string, THREE.IUniform>,
  cfg?: unknown,
  /** As lajes da montanha: escurecem com a umidade do chão e têm trechos que o vento varre. */
  laje = false,
): Record<string, THREE.IUniform> {
  const c = lerNeveObjetos(cfg);

  const uniforms: Record<string, THREE.IUniform> = {
    tSplat: chao.tSplat ?? { value: null },
    tDetalhe: chao.tDetalhe ?? { value: null },
    uChaoOrigem: chao.uChaoOrigem ?? { value: new THREE.Vector2(X0, Z0) },
    uChaoTam: chao.uChaoTam ?? { value: new THREE.Vector2(LARGURA, ALTURA) },
    uNeveLimiar: { value: c.limiar_neve },
    uNeveNormal: { value: c.limiar_normal },
    uNeveForca: { value: c.forca },
    uNeveGrao: { value: c.grao },
    uNeveBorda: { value: c.borda },
    uNeveCor: { value: new THREE.Vector3(c.cor[0], c.cor[1], c.cor[2]) },
    uNeveTrilha: { value: new THREE.Vector3(...COR_TRILHA) },
  };

  const daParede = laje && PAREDOES_NOVOS.ligada ? NEVE_NA_PAREDE : '';
  encadearRemendo(mat, laje ? `neve-obj-laje${daParede && '-kit'}` : 'neve-obj', (shader) => remendar(shader, {
    uniforms,
    verticeDecl: VERTICE_DECL,
    vertice: [['#include <begin_vertex>', VERTICE_CODIGO]],
    fragmentoDecl: FRAGMENTO_DECL,
    fragmento: [['#include <color_fragment>', laje ? FRAGMENTO_CODIGO.replace('vec3 neveCor =', `${MOLHADA}${SERRA_VIVA.nova ? POCA : ''}vec3 neveCor =`).replace('float neveGrao =', `${daParede}${VARRIDA}\n      float neveGrao =`) : FRAGMENTO_CODIGO]],
  }));

  return uniforms;
}
