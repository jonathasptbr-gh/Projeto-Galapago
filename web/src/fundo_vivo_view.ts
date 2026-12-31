import * as THREE from 'three';
import { luzAgua } from './agua_relevo_view';
import { BOIA_VIES } from './grama_view';
import { limitarGeometria } from './limites_geometria';
import { aplicarNeveNoObjeto } from './neve_objetos';
import { comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import { encadearRemendo, remendar } from './remendo';
import { ALFA_LEITO } from './terreno_relevo_view';
import { LADO_DO_DESENHO, pixelsDoFundo } from './sim/fundo_malha';
import { TAMANHO_CHUNK } from './sim/mapa/campo';
import { BOIA, type FundoVivo } from './sim/mapa/fundo_vivo';
import type { FormaCaida } from './sim/caidas';
import { colisorDaForma, type ColisorMundo } from './sim/contato';
import { PROF_DA_COR_FUNDA } from './sim/mapa/margem_chunk';

/**
 * O FUNDO VIVO NA TELA: uma malha por chunk, já pronta do Worker (`sim/mapa/fundo_vivo`), desenhada com os opacos,
 * antes da água. Só no NATURAL: no ARTÍSTICO a água é cor sólida e a malha nem existe.
 *
 * A água pinta o que está atrás dela pela profundidade do LEITO. O que está mais alto que ele sairia escuro demais,
 * então a parte de baixo d'água se pinta já compensada: `cor × razão − corpo × (razão − 1)`, com a razão da absorção
 * no trecho entre a peça e o leito. Ela depende só dessa altura, e por isso segue certa quando a cheia sobe.
 */

/** A lentilha se abre em volta do animal até esta distância (u) do centro dele. */
const ABRE = 0.75;

const UNIFORMES = `uniform float uBeiraCheia;
uniform float uBeiraSecura;
uniform vec4 uAguaCriatura;
uniform float uAguaTempo;
uniform float uAguaOlho;
uniform vec3 uAguaCamPos;
uniform vec3 uAguaCamDir;
uniform vec3 uAguaAbsorcao;
uniform vec3 uAguaAbsorcaoTurva;
uniform vec3 uAguaRasa;
uniform vec3 uAguaFunda;
uniform vec3 uAguaTurva;
uniform vec3 uAguaLuz;
varying vec3 vFundo;
varying vec3 vFundoMundo;
`;

/** O corpo da água sobre a peça, na mesma conta da lâmina: a cor do vértice dela e a luz que ela espalha. */
const LUZ_DO_CORPO = 0.8;

function materialDoFundo(chao: Record<string, THREE.IUniform>, nuvens: NuvensUniforms, { uBeiraCheia, uBeiraSecura }: Record<string, THREE.IUniform>): THREE.MeshLambertMaterial {
  const desenho = new THREE.DataTexture(pixelsDoFundo(), LADO_DO_DESENHO, LADO_DO_DESENHO, THREE.RGBAFormat);
  desenho.magFilter = THREE.LinearFilter;
  desenho.minFilter = THREE.LinearMipmapLinearFilter;
  desenho.generateMipmaps = true;
  desenho.needsUpdate = true;
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: desenho, alphaTest: 0.5 });
  mat.name = 'fundo-vivo';
  // De baixo para cima no texto do shader: guarda a cor, põe a neve, devolve a cor ao que está na água, põe a nuvem.
  comSombraDeNuvens(mat, nuvens);
  encadearRemendo(mat, 'fundo-seco', (shader) => remendar(shader, {
    fragmento: [['#include <color_fragment>', '#include <color_fragment>\n      if (fundoNaAgua) diffuseColor.rgb = fundoSemNeve;']],
  }));
  aplicarNeveNoObjeto(mat, chao);
  const { uAguaCriatura, uAguaTempo, uAguaOlho, uAguaCamPos, uAguaCamDir, uAguaAbsorcao, uAguaAbsorcaoTurva, uAguaRasa, uAguaFunda, uAguaTurva, uAguaLuz } = luzAgua;
  encadearRemendo(mat, 'fundo-vivo', (shader) => remendar(shader, {
    uniforms: { uBeiraCheia, uBeiraSecura, uAguaCriatura, uAguaTempo, uAguaOlho, uAguaCamPos, uAguaCamDir, uAguaAbsorcao, uAguaAbsorcaoTurva, uAguaRasa, uAguaFunda, uAguaTurva, uAguaLuz },
    verticeDecl: `attribute vec3 fundo;\n${UNIFORMES}`,
    vertice: [
      ['#include <begin_vertex>', `#include <begin_vertex>
      vFundo = fundo;
      if (fundo.z > ${(BOIA - 0.5).toFixed(1)}) {
        transformed.y += uBeiraCheia + 0.004 * sin(uAguaTempo * 0.8 + position.x * 0.9 + position.z * 0.6);
        // O tapete se afasta de quem passa, aos poucos conforme o corpo entra na água.
        vec2 dela = (modelMatrix * vec4(position, 1.0)).xz - uAguaCriatura.xy;
        float longe = max(length(dela), 0.001);
        transformed.xz += dela / longe * max(0.0, ${ABRE.toFixed(2)} - longe) * clamp(uAguaCriatura.z, 0.0, 1.0);
      }
      vFundoMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;`],
      // O que boia fica na frente da lâmina, que interpola o nível (o mesmo passo do nenúfar).
      ['#include <project_vertex>', `#include <project_vertex>
      if (fundo.z > ${(BOIA - 0.5).toFixed(1)}) {
        mvPosition.xyz *= max(0.0, 1.0 - ${BOIA_VIES.toFixed(3)} / max(length(mvPosition.xyz), 0.001));
        gl_Position = projectionMatrix * mvPosition;
      }`],
    ],
    fragmentoDecl: UNIFORMES,
    fragmento: [
      ['#include <color_fragment>', `#include <color_fragment>
      bool fundoBoia = vFundo.z > ${(BOIA - 0.5).toFixed(1)};
      bool fundoNaAgua = fundoBoia || vFundo.y + uBeiraCheia > 0.0;
      // A lentilha seca no inverno, com a mesma palha do nenúfar.
      if (fundoBoia) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.72, 0.32) * (dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)) * 2.1 + 0.04), 0.6 * uBeiraSecura);
      vec3 fundoSemNeve = diffuseColor.rgb;`],
      ['#include <opaque_fragment>', `#include <opaque_fragment>
      if (fundoNaAgua && !fundoBoia) {
        vec3 vistaFundo = uAguaOlho > 0.0 ? normalize(uAguaCamPos - vFundoMundo) : -uAguaCamDir;
        float turvoFundo = clamp(vFundo.z, 0.0, 1.0);
        vec3 razao = exp(mix(uAguaAbsorcao, uAguaAbsorcaoTurva, turvoFundo) * max(vFundo.x, 0.0) / max(0.35, vistaFundo.y));
        vec3 corpoFundo = mix(mix(uAguaRasa, uAguaFunda, clamp((vFundo.x + vFundo.y) / ${PROF_DA_COR_FUNDA.toFixed(1)}, 0.0, 1.0)), uAguaTurva, turvoFundo) * uAguaLuz * ${LUZ_DO_CORPO.toFixed(2)};
        gl_FragColor.rgb = max(gl_FragColor.rgb * razao - corpoFundo * (razao - 1.0), 0.0);
      }
      // A marca do leito: a onda entorta a peça junto com ele.
      if (fundoNaAgua) gl_FragColor.a = ${ALFA_LEITO.toFixed(2)};`],
    ],
  }));
  return mat;
}

function malhaDoFundo(f: FundoVivo, mat: THREE.Material, cx: number, cz: number): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(f.posicoes, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(f.normais, 4, true));
  g.setAttribute('color', new THREE.BufferAttribute(f.cores, 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(f.uvs, 2));
  g.setAttribute('fundo', new THREE.BufferAttribute(f.fundo, 3));
  g.setIndex(new THREE.BufferAttribute(f.indices, 1));
  limitarGeometria(g);
  const m = new THREE.Mesh(g, mat);
  m.name = `fundo-vivo:${cx},${cz}`;
  m.position.set(cx * TAMANHO_CHUNK, 0, cz * TAMANHO_CHUNK);
  m.receiveShadow = true;
  m.castShadow = f.solidos > 0;
  if (m.castShadow) {
    m.onBeforeShadow = () => g.setDrawRange(0, f.solidos);
    m.onAfterShadow = () => g.setDrawRange(0, Infinity);
  }
  m.matrixAutoUpdate = false;
  m.updateMatrix();
  return m;
}

/** O fundo vivo da cena: quem monta o chunk põe o dele no grupo, e o MODO os liga e desliga. */
export interface FundoVivoNaCena {
  /** Põe o fundo do chunk `(cx, cz)` no `grupo`; devolve o que o solta. */
  por(grupo: THREE.Object3D, f: FundoVivo, cx: number, cz: number): () => void;
  /** Desligado, nenhuma malha existe; religado, as dos chunks montados voltam. */
  ligar(sim: boolean): void;
  /** Uma malha mínima do material, para o desenho de aquecimento: o programa não compila no meio do jogo. */
  aquecer(): { malha: THREE.Mesh; soltar: () => void };
  /** Os troncos dos chunks montados (`FundoVivo.troncos`), para quem nada; nenhum com ele desligado. */
  troncos(): Iterable<Float32Array>;
  /** O que sustenta quem sobe neles (`FundoVivo.apoios`): a forma e o colisor, em listas que só mudam com os chunks. */
  apoios(): { readonly formas: readonly FormaCaida[]; readonly colisores: readonly ColisorMundo[] };
}

export function criarFundoVivo(chao: Record<string, THREE.IUniform>, nuvens: NuvensUniforms, beira: Record<string, THREE.IUniform>): FundoVivoNaCena {
  let mat: THREE.Material | null = null, ligado = false;
  const chunks = new Set<{ montar: () => void; tirar: () => void; f: FundoVivo }>();
  let troncos: Float32Array[] = [], apoios: ReturnType<FundoVivoNaCena['apoios']> = { formas: [], colisores: [] };
  const relerTroncos = (): void => {
    const fs = ligado ? Array.from(chunks, (c) => c.f).filter((f) => f.troncos.length > 0) : [];
    troncos = fs.map((f) => f.troncos);
    const formas = fs.flatMap((f) => f.apoios);
    if (formas.length || apoios.formas.length) apoios = { formas, colisores: formas.map(colisorDaForma) };
  };
  return {
    por(grupo, f, cx, cz) {
      let malha: THREE.Mesh | null = null;
      const c = {
        f,
        montar: (): void => void grupo.add(malha ??= malhaDoFundo(f, mat ??= materialDoFundo(chao, nuvens, beira), cx, cz)),
        tirar: (): void => {
          malha?.removeFromParent();
          malha?.geometry.dispose();
          malha = null;
        },
      };
      chunks.add(c);
      if (ligado) c.montar();
      relerTroncos();
      return () => {
        c.tirar();
        chunks.delete(c);
        relerTroncos();
      };
    },
    ligar(sim) {
      if (sim === ligado) return;
      ligado = sim;
      for (const c of chunks) if (sim) c.montar(); else c.tirar();
      relerTroncos();
    },
    aquecer() {
      const f: FundoVivo = {
        posicoes: new Float32Array(9), normais: new Int8Array(12), cores: new Uint8Array(12), uvs: new Float32Array(6), fundo: new Float32Array(9),
        indices: Uint32Array.of(0, 1, 2), solidos: 3, troncos: new Float32Array(0), apoios: [],
      };
      const malha = malhaDoFundo(f, mat ??= materialDoFundo(chao, nuvens, beira), 0, 0);
      // Desenha onde quer que a câmera esteja.
      malha.frustumCulled = false;
      return { malha, soltar: () => malha.geometry.dispose() };
    },
    troncos: () => troncos,
    apoios: () => apoios,
  };
}
