import * as THREE from 'three';
import {
  cfgDaBetula,
  desfolhaGradual,
  paletaDaEstacao,
  paletaDoAno,
  passoMolhado,
  passoNeveCopa,
  type FolhagemCfg,
  type PaletaFolhagem,
} from './sim/folhagem';
import { glslHash } from './glsl_comum';
import { encadearRemendo, remendar } from './remendo';

/**
 * FOLHAGEM — a metade de desenho da vegetação (fatia "folhagem" do plano de
 * clima, 2026-11-29).
 *
 * Sem asset novo: o patch entra nos materiais que JÁ desenham as copas
 * (`MeshLambertMaterial` com cor por instância, vento em `begin_vertex`). O
 * patch de vento não é tocado — este é encadeado DEPOIS dele (`remendo.ts`),
 * em âncoras distintas:
 *
 * - `begin_vertex` (vértice): normal de MUNDO (`vFolhaNormal`), posição de
 *   mundo (`vFolhaXZ`) e ALTURA da folha sobre a base da instância (`vFolhaY`
 *   menos `vFolhaBaseY`), calculadas ANTES do vento. A neve precisa do grão
 *   preso à folha; se a posição acompanhasse o balanço, o grão escorregaria a
 *   cada rajada.
 * - `project_vertex` (vértice, só copa rígida): `hash(instância) < uQueda`
 *   compacta `transformed` em `vec3(0.0)` DEPOIS do vento — o triângulo vira
 *   degenerado e o tufo de folha some (o inverno derruba a copa). Fica em
 *   `project_vertex` porque o patch de vento também ancora em `begin_vertex` e
 *   reescreve `transformed` ali; zerar antes dele não esconderia nada.
 * - `color_fragment` (fragmento): paleta da estação (A/B pelo hash da posição,
 *   como no chão da C4), escurecimento da chuva e NEVE por cima, com
 *   `smoothstep` na normal para a neve só pousar em superfície virada para cima
 *   e um segundo `smoothstep` na ALTURA: neve só cobre as folhas altas, porque
 *   a folha baixa/interna é abrigada pelo próprio galho (2026-11-30).
 * - `opaque_fragment` (fragmento): brilho especular de folha molhada, com a
 *   direção viva do sol/lua (`uSolDir`) e a cor da luz do relógio (`uLuz`).
 *
 * A regra (paleta, acúmulo, degelo, molhado) é `sim/folhagem.ts`, com teste; o
 * JSON é `dados/folhagem.json`.
 *
 * O `escurece` de `molhado` (0,12) é constante de shader, como pedido: menos
 * um uniform por material. O valor é o do JSON, anotado no comentário.
 */

/** O escurecimento da folha molhada (= `molhado.escurece` do JSON). */
const ESCURECE = 0.12;

export interface UniformesFolhagem {
  uCopaA: { value: THREE.Vector3 };
  uCopaB: { value: THREE.Vector3 };
  /** R21: as duas cores da bétula, que no outono amarela em vez de avermelhar (`cfgDaBetula`). */
  uBetulaA: { value: THREE.Vector3 };
  uBetulaB: { value: THREE.Vector3 };
  uMistura: { value: number };
  uQueda: { value: number };
  /** T3: fração de folhas caídas da copa caduca (`desfolhaGradual`); 0 nas perenes. */
  uQuedaT3: { value: number };
  uBrilho: { value: number };
  uNeveCopa: { value: number };
  uMolhado: { value: number };
  uSolDir: { value: THREE.Vector3 };
  uLuz: { value: THREE.Color };
}

/**
 * O cfg fica preso ao conjunto de uniforms: `atualizarFolhagem` recebe só o
 * `u` (contrato do `main`), e a paleta precisa do JSON. Um `WeakMap` não
 * segura o objeto vivo nem copia nada a cada quadro.
 */
const CFGS = new WeakMap<UniformesFolhagem, FolhagemCfg>();

/** O sorteio por folha e por árvore; a queda na sombra (`criarSombraT3`, `criarSombraCopa`) usa o mesmo. */
export const HASH_FOLHA = glslHash('hashFolha');

/** Declarações do vértice (antes do shader do Lambert). */
const VERTICE_DECL = `uniform float uQueda;
uniform float uQuedaT3;
varying vec3 vFolhaNormal;
varying vec2 vFolhaXZ;
varying float vFolhaY;
varying float vFolhaBaseY;
${HASH_FOLHA}
`;

/**
 * Depois do `begin_vertex`: normal e posição de MUNDO. O `#ifdef USE_INSTANCING`
 * é o do chão (`chao_view.ts`) e da sombra de nuvem (`nuvens.ts`): as copas da
 * cena detalhada e as do gerador são `InstancedMesh`.
 */
const VERTICE_CODIGO = `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vFolhaNormal = normalize(mat3(modelMatrix * instanceMatrix) * objectNormal);
        vec4 folhaMundo = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        // Base da instância: a altura da folha é relativa a ela, então a
        // montanha não muda o que é "folha alta".
        vFolhaBaseY = (modelMatrix * instanceMatrix[3]).y;
      #else
        vFolhaNormal = normalize(mat3(modelMatrix) * objectNormal);
        vec4 folhaMundo = modelMatrix * vec4(transformed, 1.0);
        vFolhaBaseY = modelMatrix[3].y;
      #endif
      vFolhaXZ = folhaMundo.xz;
      vFolhaY = folhaMundo.y;`;

/**
 * Antes do `project_vertex`, DEPOIS do vento: a copa rígida perde o tufo de
 * folha quando o hash da posição da instância cai abaixo de `uQueda`.
 * `transformed = vec3(0.0)` leva os três vértices ao mesmo ponto — triângulo
 * degenerado, sem fragmento (e sem custo de fragmento). A sombra da copa sem
 * T3 entra com este mesmo trecho (precisa de `uQueda` e `HASH_FOLHA`).
 */
export const QUEDA_CODIGO = `#ifdef USE_INSTANCING
        // Queda de folha: mesmo hash da cor, para o tufo que some ser sempre o
        // mesmo dentro da estação (nada de folha piscando a cada quadro).
        if (hashFolha(instanceMatrix[3].xz) < uQueda) transformed = vec3(0.0);
      #endif
      #include <project_vertex>`;

/**
 * T3 (copa de ramos e billboards): a copa desfolha AOS POUCOS. Cada cartão
 * tem o seu sorteio (`aT3.w`; o billboard do miolo sorteia baixo e cai
 * primeiro), misturado a 25% com o hash da árvore para as copas vizinhas não
 * desfolharem iguais. `t3Escala` zera também o quad do billboard, que abre
 * depois (`copa_t3_view`). A sombra T3 entra com este mesmo trecho (precisa de
 * `uQuedaT3`, `aT3` e `HASH_FOLHA`).
 */
export const QUEDA_T3_CODIGO = `float t3Escala = 1.0;
      #ifdef USE_INSTANCING
        float t3Sorteio = mix(aT3.w, hashFolha(instanceMatrix[3].xz), 0.25);
        if (t3Sorteio < uQuedaT3) { transformed = vec3(0.0); t3Escala = 0.0; }
      #endif
      #include <project_vertex>`;

/** Declarações do fragmento. */
const FRAGMENTO_DECL = `uniform vec3 uCopaA;
uniform vec3 uCopaB;
uniform float uMistura;
uniform float uQueda;
uniform float uBrilho;
uniform float uNeveCopa;
uniform float uMolhado;
uniform vec3 uSolDir;
uniform vec3 uLuz;
varying vec3 vFolhaNormal;
varying vec2 vFolhaXZ;
varying float vFolhaY;
varying float vFolhaBaseY;
${HASH_FOLHA}
`;

/**
 * Depois do `color_fragment` (a cor do vértice JÁ entrou: `color_fragment` roda
 * antes, ao contrário do `map_fragment` do chão). Ordem: paleta → chuva →
 * neve. O `mix` para a paleta é 100% na copa rígida e 65% no sub-bosque/capim,
 * para a mata mudar de estação sem o chão baixo virar tinta chapada.
 */
function fragmentoCor(rigido: boolean): string {
  const forcaPaleta = rigido ? '1.0' : '0.65';
  return `#include <color_fragment>
      float folhaHash = hashFolha(vFolhaXZ);
      vec3 folhaAlvo = mix(uCopaA, uCopaB, folhaHash);
      diffuseColor.rgb = mix(diffuseColor.rgb, folhaAlvo, uMistura * ${forcaPaleta});
      // Chuva: a água absorve, a folha escurece (o brilho vem no fim).
      diffuseColor.rgb *= 1.0 - uMolhado * ${ESCURECE.toFixed(2)};

      // Neve: só onde a normal aponta para cima, com grão por folha. O teto de
      // 0,92 é o mesmo do chão: nem a nevada mais forte apaga a folha.
      float folhaUp = max(0.0, normalize(vFolhaNormal).y);
      // ALTURA: 1,2 unidade acima da base da instância já branqueia; a folha
      // baixa e a interna ficam abrigadas pelo próprio galho (2026-11-30).
      float folhaAlta = smoothstep(-0.25, 0.85, (vFolhaY - vFolhaBaseY) / 1.2);
      float folhaNeve = uNeveCopa * smoothstep(0.10, 0.65, folhaUp) * folhaAlta
        * (0.55 + 0.45 * hashFolha(vFolhaXZ * 2.3));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 1.0), clamp(folhaNeve, 0.0, 0.92));`;
}

/**
 * Depois do `opaque_fragment`: especular de folha molhada (Blinn-Phong, 28 de
 * expoente). `normal` e `vViewPosition` existem neste ponto do Lambert;
 * `viewMatrix` está no prelúdio do three. O sol/lua vem em coordenada de MUNDO
 * (`world.sunDir`), então é levado para o espaço de visão antes do `dot`.
 */
const FRAGMENTO_BRILHO = `#include <opaque_fragment>
      vec3 folhaV = normalize(vViewPosition);
      vec3 folhaL = normalize((viewMatrix * vec4(uSolDir, 0.0)).xyz);
      vec3 folhaH = normalize(folhaL + folhaV);
      float folhaEsp = pow(max(dot(normal, folhaH), 0.0), 28.0) * uBrilho * uMolhado;
      gl_FragColor.rgb += uLuz * folhaEsp * 0.8;`;

/** Cria o conjunto de uniforms; começa na primavera, sem neve e sem chuva. */
export function criarFolhagem(cfg: unknown): UniformesFolhagem {
  const fonte = (typeof cfg === 'object' && cfg !== null ? cfg : {}) as FolhagemCfg;
  const p = paletaDaEstacao(fonte, 0);
  const u: UniformesFolhagem = {
    uCopaA: { value: new THREE.Vector3(p.cor_a[0], p.cor_a[1], p.cor_a[2]) },
    uCopaB: { value: new THREE.Vector3(p.cor_b[0], p.cor_b[1], p.cor_b[2]) },
    uBetulaA: { value: new THREE.Vector3(p.cor_a[0], p.cor_a[1], p.cor_a[2]) },
    uBetulaB: { value: new THREE.Vector3(p.cor_b[0], p.cor_b[1], p.cor_b[2]) },
    uMistura: { value: p.mistura },
    uQueda: { value: p.queda },
    uQuedaT3: { value: desfolhaGradual(0.3) },
    uBrilho: { value: p.brilho },
    uNeveCopa: { value: 0 },
    uMolhado: { value: 0 },
    // O sol começa em cima e a luz, branca: antes do primeiro `atualizar` a
    // folhagem já desenha cor de primavera em vez de preto.
    uSolDir: { value: new THREE.Vector3(0, 1, 0) },
    uLuz: { value: new THREE.Color(1, 1, 1) },
  };
  CFGS.set(u, fonte);
  return u;
}

/**
 * Atualiza a folhagem no laço: paleta da estação + neve + molhado + sol/luz.
 * NÃO recria material, textura nem programa — só escreve valores de uniform.
 *
 * `dtJogo` em segundos de jogo (neve acompanha o acelerador, como o chão);
 * `dtReal` em segundos de relógio (a folha molhada responde na hora, não seca
 * instantaneamente em 1000×).
 */
export function atualizarFolhagem(
  u: UniformesFolhagem,
  estacao: number,
  clima: { neve: number; chuva: number; temperatura: number } | null,
  dtJogo: number,
  dtReal: number,
  solDir: THREE.Vector3,
  luz: THREE.Color,
  /** T3: a fração do ano (contínua) para a desfolha gradual; sem ela, o meio da estação. */
  fracaoAno?: number
): void {
  const cfg = CFGS.get(u) ?? {};

  // B8: com a fração do ano, a paleta vira suave na primeira semana da
  // estação (`paletaDoAno`); sem ela, a paleta cheia da estação inteira.
  const paletaDe = (c: FolhagemCfg): PaletaFolhagem => (fracaoAno !== undefined && Number.isFinite(fracaoAno)
    ? paletaDoAno(c, fracaoAno)
    : paletaDaEstacao(c, estacao));
  const p = paletaDe(cfg);
  const betula = paletaDe(cfgDaBetula(cfg));
  u.uBetulaA.value.fromArray(betula.cor_a);
  u.uBetulaB.value.fromArray(betula.cor_b);
  u.uCopaA.value.set(p.cor_a[0], p.cor_a[1], p.cor_a[2]);
  u.uCopaB.value.set(p.cor_b[0], p.cor_b[1], p.cor_b[2]);
  u.uMistura.value = p.mistura;
  u.uQueda.value = p.queda;
  u.uQuedaT3.value = desfolhaGradual(fracaoAno ?? (Math.floor(Number.isFinite(estacao) ? estacao : 0) + 0.5) / 4);
  u.uBrilho.value = p.brilho;

  // Sem clima (antes do primeiro `plano`), nada acumula e nada molha; o que já
  // estava na folha continua lá, como se o quadro não tivesse passado.
  const c = clima ?? { neve: 0, chuva: 0, temperatura: 0 };
  u.uNeveCopa.value = passoNeveCopa(u.uNeveCopa.value, dtJogo, c, cfg);
  u.uMolhado.value = passoMolhado(u.uMolhado.value, dtReal, c.chuva, cfg);

  if (Number.isFinite(solDir?.x) && Number.isFinite(solDir?.y) && Number.isFinite(solDir?.z)) {
    u.uSolDir.value.copy(solDir);
  }
  if (luz) u.uLuz.value.copy(luz);
}

/**
 * Aplica o patch de folhagem num `MeshLambertMaterial` que já pode ter o patch
 * de VENTO (é o caso das copas): este só acrescenta âncoras próprias.
 *
 * `rigido` distingue a copa de árvore (perde folha inteira e recebe a paleta
 * cheia) do sub-bosque/capim (só ondula, 65% de paleta e nunca some).
 */
export function aplicarFolhagem(
  mat: THREE.MeshLambertMaterial,
  u: UniformesFolhagem,
  rigido: boolean,
  /** T3: a copa de ramos — queda por cartão (`aT3.w`) em vez da árvore inteira. */
  cartoes = false
): void {
  encadearRemendo(mat, `folhagem-${rigido ? 'r' : 'f'}${cartoes ? '-t3' : ''}`, (shader) => remendar(shader, {
    uniforms: { ...u },
    verticeDecl: VERTICE_DECL,
    vertice: [
      ['#include <begin_vertex>', VERTICE_CODIGO],
      ...(rigido ? [['#include <project_vertex>', cartoes ? QUEDA_T3_CODIGO : QUEDA_CODIGO] as const] : []),
    ],
    fragmentoDecl: FRAGMENTO_DECL,
    fragmento: [
      ['#include <color_fragment>', fragmentoCor(rigido)],
      ['#include <opaque_fragment>', FRAGMENTO_BRILHO],
    ],
  }));
}
