/**
 * VENTO POR PORTE E PASSAGEM NAS MALHAS DA FLORA (L13, B24, 2026-12-14).
 *
 * A taboa, a samambaia e as plantas do sub-bosque são malhas da flora
 * detalhada (`flora_detalhada.ts`), não cartões da grama. Antes dividiam um
 * material de folha com um vaivém fixo (`world.makeLeafMaterial`, ramo não
 * rígido). Agora cada uma tem o SEU material (um programa por forma; nenhuma
 * chamada de desenho a mais: cada malha já era um `InstancedMesh`), com as
 * mesmas contas do V1 da grama:
 *
 * - **vento por porte** (`sim/vento_porte`, `PORTES.taboa/samambaia/sub_bosque`):
 *   brisa, cristas da rajada que correm no rumo do vento e tremor, a ponta
 *   andando `flexivel` × a altura da planta no mundo, até o `teto`;
 * - **passagem** (`sim/passagem`): cada vértice consulta as amostras da
 *   passada do animal NO PRÓPRIO PONTO (dobra por contato), abre para fora e
 *   volta em ~1 s, sem trilho.
 *
 * Samambaia, folha larga, taboa e arbustos INCLINAM inteiros no vento e no sopro (`sim/tomba_planta`, R21). Na
 * passagem, a samambaia, a folha larga, a taboa e as moitas de vara giram em grupos rígidos
 * (`sim/fronde`); o que segue vale para a passagem das outras.
 *
 * O peso de cada vértice é a fração da altura OU do raio da malha (o maior);
 * o pé fica preso no chão.
 *
 * As árvores NÃO usam isto: a copa e o tronco têm os materiais próprios
 * (`copas`, `cascaArvore`) e os frutos delas seguem a conta
 * rígida da copa (`frutos_view`).
 */
import * as THREE from 'three';
import { GLSL_FRONDE } from './sim/fronde';
import { GLSL_PASSAGEM, PASSAGEM_AMOSTRAS, gruposDePassagemVazios } from './sim/passagem';
import { FasesDoForte } from './sim/vento_forte';
import { BRISAS_MAX, GLSL_VENTO_PORTE, GLSL_VENTO_TOPO, PORTES, RAJADAS_MAX, type Porte } from './sim/vento_porte';
import { SoprosBaixos } from './sim/sopro_baixo';
import { GLSL_TOMBA_PLANTA, glslVentoDaPlanta } from './sim/tomba_planta';
import { remendar } from './remendo';
import type { UniformesVentoPorte } from './pendulo_view';
import type { WindUniforms } from './world';

/**
 * Os uniformes da passada (`sim/passagem`) e do vento por porte: os MESMOS
 * objetos da grama, cheios a cada quadro (a passada, no `main`; o vento, no
 * sistema dele).
 */
export interface UniformesPassagem extends UniformesVentoPorte {
  uPassagem: { value: Float32Array };
  uPassagemCaixa: { value: Float32Array };
  /** L1.12c: os círculos dos grupos de amostras (`Passagem.grupos`). */
  uPassagemGrupos: { value: Float32Array };
}

/**
 * B50f: os sopros das plantas baixas (`sim/sopro_baixo`): o sistema do vento passa o
 * `uSopro` a cada quadro (`SOPROS_BAIXOS_JOGO.passo`) e o uniforme
 * `uSoproBaixo` (o MESMO objeto) vai à grama, à beira, à flora e à rasteira.
 */
export const SOPROS_BAIXOS_JOGO = new SoprosBaixos();
export const UNIFORME_SOPRO_BAIXO = { value: SOPROS_BAIXOS_JOGO.dados };

/** As ondas do vento forte em curso: o sistema do vento anda com elas a cada quadro, e todo material com vento as lê. */
export const ONDAS_FORTE_JOGO = new FasesDoForte();
export const UNIFORMES_FORTE = {
  uForteRef: { value: ONDAS_FORTE_JOGO.ref },
  uForteFases: { value: ONDAS_FORTE_JOGO.fases },
};

/** Liga tudo o que `GLSL_VENTO_TOPO` e `GLSL_VENTO_PORTE` declaram. */
export function ligarVentoPorte(uniforms: Record<string, THREE.IUniform>, wind: WindUniforms, vento: UniformesVentoPorte): void {
  uniforms.uVentoTime = wind.time;
  uniforms.uVentoDir = wind.dir;
  uniforms.uVentoForca = wind.force;
  uniforms.uRajadas = vento.uRajadas;
  uniforms.uBrisas = vento.uBrisas;
  uniforms.uVentoBase = vento.uVentoBase;
  uniforms.uSopro = vento.uSopro ?? { value: new Float32Array(8) };
  uniforms.uSoproBaixo = UNIFORME_SOPRO_BAIXO;
  Object.assign(uniforms, UNIFORMES_FORTE);
}

/** Uniformes parados (raio < 0: nada empurra; força 0: nenhuma banda nem sopro): os da grama nascem daqui. */
export function criarUniformesPassagem(): UniformesPassagem {
  return {
    uPassagem: { value: new Float32Array(PASSAGEM_AMOSTRAS * 4) },
    uPassagemCaixa: { value: new Float32Array([0, 0, -1]) },
    uPassagemGrupos: { value: gruposDePassagemVazios() },
    uRajadas: { value: new Float32Array(RAJADAS_MAX * 4) },
    uBrisas: { value: new Float32Array(BRISAS_MAX * 4) },
    uVentoBase: { value: 0.2 },
    uSopro: { value: new Float32Array(8) },
  };
}

/** Uma forma de planta: o porte, quanto a ponta abre na passagem e a medida da malha. */
export interface FormaPlanta {
  porte: Porte;
  /** Quanto a ponta abre (u de mundo) quando o animal passa. */
  abre: number;
  /** Altura e raio da malha (escala 1, u): o peso do vértice é a fração deles. */
  altura: number;
  raio: number;
  /** L15: a malha vem em grupos de frondes (`aFronde`) que giram inteiros na passagem. */
  frondes?: boolean;
  /** V3b: os grupos são hastes de pé (o sub-bosque, a taboa), que tombam no rumo do empurrão (`sim/fronde`). */
  dePe?: boolean;
  /** R60: a haste de pé troca de lado sem salto quando o animal cruza o pé dela (`frondeGiroMacia`). */
  macia?: boolean;
  /**
   * R53: no vento e no sopro cada haste também gira inteira, sem curva, e lê o sopro no lugar dela (`tombarHaste`): a
   * folha e o fruto da ponta não deformam. Só com `frondes` e `tomba`.
   */
  porHaste?: boolean;
  /** R21: no vento a planta inclina inteira em volta do pé (`sim/tomba_planta`), sem esticar. */
  tomba?: boolean;
}

/**
 * As três formas (medidas nas malhas: `Beira_Taboa_*` 1,37 × 0,54 u;
 * `Samambaias_*` do estilo 0,63–0,73 × 1,23–1,27 u; `Sub_bosque_*`
 * 1,0–1,08 × 0,68 u). As três abrem em grupos rígidos (`aFronde`); `abre` só
 * vale para a malha sem grupos.
 */
export const FORMAS_FLORA = {
  taboa: { porte: PORTES.taboa, abre: 0.3, altura: 1.37, raio: 0.54, frondes: true, dePe: true, macia: true, tomba: true },
  samambaia: { porte: PORTES.samambaia, abre: 0.26, altura: 0.7, raio: 1.25, frondes: true, tomba: true },
  // V3b: o sub-bosque abre em hastes rígidas (`hastesDoSubBosque`); 0,16 u fica
  // para a malha sem grupos.
  sub_bosque: { porte: PORTES.sub_bosque, abre: 0.16, altura: 1.05, raio: 0.68, frondes: true, dePe: true, tomba: true },
} as const satisfies Record<string, FormaPlanta>;

export type NomeForma = keyof typeof FORMAS_FLORA;

const f3 = (n: number): string => n.toFixed(3);

/** O trecho do vertex shader (depois do `begin_vertex`) de uma forma. */
export function glslPlanta(forma: FormaPlanta): string {
  const { porte } = forma;
  const alcance = Math.max(forma.altura, forma.raio);
  return `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 plantaBase = instanceMatrix[3].xyz;
        mat3 plantaRot = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
        vec3 plantaBaseMundo = (modelMatrix * vec4(plantaBase, 1.0)).xyz;
        // Altura da planta no mundo (u) e o peso do vértice: o pé preso, a
        // ponta (no alto ou na beira da fronde) livre.
        float plantaAltura = max(${f3(forma.altura)} * length(plantaRot[1]), 0.05);
        float plantaFrac = clamp(max(position.y / ${f3(forma.altura)}, length(position.xz) / ${f3(forma.raio)}), 0.0, 1.0);
        float plantaPeso = pow(plantaFrac, 1.5);
        ${glslVentoDaPlanta(f3(porte.flexivel), f3(porte.teto), f3(porte.ritmo))}
        // B38: o sopro do bote (sim/sopro), radial a partir da linha do bote.
        ${forma.porHaste ? `vec3 plantaHaste = plantaRot * aFronde.xyz;
        vec2 plantaEmpurra = uVentoDir * plantaVento + soproPonta(plantaBaseMundo.xz + plantaHaste.xz, plantaAltura);` : 'vec2 plantaEmpurra = uVentoDir * plantaVento + soproPonta(plantaBaseMundo.xz, plantaAltura);'}
        ${forma.tomba ? `// R21: o vento inclina a planta em volta do pé; a passagem segue à parte.
        vec2 plantaTomba = plantaEmpurra;
        plantaEmpurra = vec2(0.0);` : ''}
        // A passagem: cada vértice no próprio ponto (dobra por contato).
        vec3 plantaRepouso = (modelMatrix * vec4(plantaBase + plantaRot * transformed, 1.0)).xyz;
        ${forma.frondes ? `// L15 (B28): a fronde gira INTEIRA pela base (sim/fronde); V3b: a
        // haste do sub-bosque e a da taboa tombam inteiras. Sem o grupo, a dobra por vértice do L13.
        if (dot(aFronde.xyz, aFronde.xyz) > 1e-8) {
          transformed = girarFronde(transformed, aFronde, ${forma.macia ? 'frondeGiroMacia' : forma.dePe ? 'frondeGiroDePe' : 'frondeGiro'}(aFronde, plantaBaseMundo, plantaRot), plantaRot);
        } else {
          plantaEmpurra += passagemEm(plantaRepouso.xz) * ${f3(forma.abre)};
        }` : `plantaEmpurra += passagemEm(plantaRepouso.xz) * ${f3(forma.abre)};`}
        // De volta ao local: a instância só gira em Y e escala (colunas
        // ortogonais), então basta projetar nas colunas — sem inverse().
        vec3 plantaM = vec3(plantaEmpurra.x, 0.0, plantaEmpurra.y) * plantaPeso;
        ${forma.tomba ? `plantaM += ${forma.porHaste ? 'tombarHaste(plantaRot * transformed, plantaHaste.y,' : 'tombarPlanta(plantaRot * transformed,'} plantaTomba, plantaAltura, ${f3(alcance)} / ${f3(forma.altura)} * plantaAltura);
        transformed.y += dot(plantaRot[1], plantaM) / max(dot(plantaRot[1], plantaRot[1]), 1e-6);` : ''}
        transformed.x += dot(plantaRot[0], plantaM) / max(dot(plantaRot[0], plantaRot[0]), 1e-6);
        transformed.z += dot(plantaRot[2], plantaM) / max(dot(plantaRot[2], plantaRot[2]), 1e-6);
      #endif`;
}

/** Grupos de frondes de uma malha do estilo (`samambaiaEstilo`). */
export interface MalhaComFrondes {
  c: unknown[];
  fr?: number[];
  frondes?: number[][];
  pivo?: number[];
}

/**
 * L15: o atributo `aFronde` (vec4 por vértice: o centro M do grupo e o y do
 * pivô) de uma malha com frondes; sem grupos, zeros (a dobra por vértice do
 * L13). Todo vértice de um triângulo leva o mesmo grupo.
 */
export function atributoFronde(malha: MalhaComFrondes): THREE.Float32BufferAttribute {
  const n = malha.c.length;
  const dados = new Float32Array(n * 4);
  const { fr, frondes, pivo } = malha;
  if (fr && frondes && pivo && fr.length * 3 === n) {
    for (let i = 0; i < n; i++) {
      const m = frondes[fr[Math.floor(i / 3)]];
      dados.set([m[0], m[1], m[2], pivo[1]], i * 4);
    }
  }
  return new THREE.Float32BufferAttribute(dados, 4);
}

/**
 * Material de uma forma: Lambert de dupla face com cor por vértice (como o
 * de antes), vento por porte e passagem. A folhagem da estação entra depois
 * (`aplicarFolhagem(…, false)`), como no sub-bosque antigo.
 */
export function makePlantaMaterial(
  wind: WindUniforms,
  passagem: UniformesPassagem,
  nome: NomeForma | string,
  /** F2 (item 3): uma forma que não está em `FORMAS_FLORA` (a moita da F2), com o seu nome. */
  forma: FormaPlanta = FORMAS_FLORA[nome as NomeForma],
): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.name = `planta-${nome}`;
  mat.shadowSide = THREE.DoubleSide;
  mat.onBeforeCompile = (shader) => {
    ligarVentoPorte(shader.uniforms, wind, passagem);
    const { uPassagem, uPassagemCaixa, uPassagemGrupos } = passagem;
    const fronde = forma.frondes ? `attribute vec4 aFronde;\n${GLSL_FRONDE}` : '';
    remendar(shader, {
      uniforms: { uPassagem, uPassagemCaixa, uPassagemGrupos },
      verticeDecl: `${GLSL_VENTO_TOPO}${GLSL_VENTO_PORTE}${GLSL_PASSAGEM}${fronde}${forma.tomba ? GLSL_TOMBA_PLANTA : ''}`,
      vertice: [['#include <begin_vertex>', glslPlanta(forma)]],
    });
  };
  mat.customProgramCacheKey = () => `planta-${nome}`;
  return mat;
}
