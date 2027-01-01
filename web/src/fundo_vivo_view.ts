import * as THREE from 'three';
import { ALFA_DA_PECA, ALFA_LEITO, GLSL_CORES_DA_AGUA } from './agua_fundura';
import { luzAgua } from './agua_relevo_view';
import { BOIA_VIES } from './grama_view';
import { limitarGeometria } from './limites_geometria';
import { aplicarNeveNoObjeto } from './neve_objetos';
import { comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import { encadearRemendo, remendar } from './remendo';
import { DESENHO_DO_FUNDO, pixelsDoFundo } from './sim/fundo_malha';
import { TAMANHO_CHUNK } from './sim/mapa/campo';
import { BOIA, MOLE, type FundoVivo, type MalhaDoFundo } from './sim/mapa/fundo_vivo';
import type { FormaCaida } from './sim/caidas';
import { colisorDaForma, type ColisorMundo } from './sim/contato';

/**
 * O FUNDO VIVO NA TELA: uma malha por chunk, já pronta do Worker (`sim/mapa/fundo_vivo`), desenhada com os opacos,
 * antes da água. No ARTÍSTICO a água é cor sólida: só se monta o que sai dela (`FundoVivo.fora`), e o que barra e
 * sustenta é o mesmo nos dois modos.
 *
 * A água pinta o que está atrás dela pela profundidade do LEITO. O que está mais alto que ele sairia escuro demais,
 * então a parte de baixo d'água se pinta já compensada: `cor × razão − corpo × (razão − 1)`, com a razão da absorção
 * no trecho entre a peça e o leito. Ela depende só dessa altura, e por isso segue certa quando a cheia sobe. Aqui entra só
 * a fundura de verdade: a que a água soma à vista (`aguaAMais`) não cabe nos 8 bits da cena, e quem compõe a desconta pelo
 * alfa, que diz a que altura da água a peça está.
 */

/** A lentilha se abre em volta do animal até esta distância (u) do centro dele. */
const ABRE = 0.75;
/** Quanto (u) a planta do fundo balança por unidade de altura. */
const BALANCO = 0.22;

const UNIFORMES = `uniform float uBeiraCheia;
uniform float uBeiraSecura;
uniform vec4 uAguaCriatura;
uniform float uAguaTempo;
uniform float uAguaOlho;
uniform vec3 uAguaCamPos;
uniform vec3 uAguaCamDir;
${GLSL_CORES_DA_AGUA}uniform vec3 uAguaAbsorcaoTurva;
uniform vec3 uAguaTurva;
uniform vec3 uAguaLuz;
varying vec3 vFundo;
varying vec3 vFundoMundo;
varying vec2 vFundoTinta;
`;

function materialDoFundo(chao: Record<string, THREE.IUniform>, nuvens: NuvensUniforms, { uBeiraCheia, uBeiraSecura }: Record<string, THREE.IUniform>): THREE.MeshLambertMaterial {
  const desenho = new THREE.DataTexture(pixelsDoFundo(), DESENHO_DO_FUNDO.largo, DESENHO_DO_FUNDO.alto, THREE.RGBAFormat);
  desenho.magFilter = THREE.LinearFilter;
  desenho.minFilter = THREE.LinearMipmapLinearFilter;
  desenho.generateMipmaps = true;
  desenho.needsUpdate = true;
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: desenho, alphaTest: 0.5, side: THREE.DoubleSide });
  mat.name = 'fundo-vivo';
  // De baixo para cima no texto do shader: guarda a cor, põe a neve, devolve a cor ao que está na água, põe a nuvem.
  comSombraDeNuvens(mat, nuvens);
  encadearRemendo(mat, 'fundo-seco', (shader) => remendar(shader, {
    fragmento: [['#include <color_fragment>', '#include <color_fragment>\n      if (fundoNaAgua) diffuseColor.rgb = fundoSemNeve;']],
  }));
  aplicarNeveNoObjeto(mat, chao);
  const { uAguaCriatura, uAguaTempo, uAguaOlho, uAguaCamPos, uAguaCamDir, uAguaAbsorcao, uAguaAbsorcaoTurva, uAguaRasa, uAguaFunda, uAguaLodo, uAguaFolhas, uAguaTurva, uAguaLuz } = luzAgua;
  encadearRemendo(mat, 'fundo-vivo', (shader) => remendar(shader, {
    uniforms: { uBeiraCheia, uBeiraSecura, uAguaCriatura, uAguaTempo, uAguaOlho, uAguaCamPos, uAguaCamDir, uAguaAbsorcao, uAguaAbsorcaoTurva, uAguaRasa, uAguaFunda, uAguaLodo, uAguaFolhas, uAguaTurva, uAguaLuz },
    verticeDecl: `attribute vec3 fundo;\nattribute vec2 tinta;\n${UNIFORMES}`,
    vertice: [
      ['#include <begin_vertex>', `#include <begin_vertex>
      vFundo = fundo;
      vFundoTinta = tinta;
      if (fundo.z > ${(MOLE - 0.5).toFixed(1)}) {
        // A planta do fundo balança devagar, mais na ponta.
        vFundo.z -= ${MOLE.toFixed(1)};
        transformed.xz += ${BALANCO.toFixed(2)} * fundo.x * vec2(sin(uAguaTempo * 0.9 + position.x * 0.8 + position.z * 0.5), sin(uAguaTempo * 0.7 + position.z * 0.9 - position.x * 0.4));
      } else if (fundo.z > ${(BOIA - 0.5).toFixed(1)}) {
        transformed.y += uBeiraCheia + 0.004 * sin(uAguaTempo * 0.8 + position.x * 0.9 + position.z * 0.6);
        // O tapete se afasta de quem passa, aos poucos conforme o corpo entra na água.
        vec2 dela = (modelMatrix * vec4(position, 1.0)).xz - uAguaCriatura.xy;
        float longe = max(length(dela), 0.001);
        transformed.xz += dela / longe * max(0.0, ${ABRE.toFixed(2)} - longe) * clamp(uAguaCriatura.z, 0.0, 1.0);
      }
      vFundoMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;`],
      // O que boia fica na frente da lâmina, que interpola o nível (o mesmo passo do nenúfar).
      ['#include <project_vertex>', `#include <project_vertex>
      if (vFundo.z > ${(BOIA - 0.5).toFixed(1)}) {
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
      float fundoAltura = 0.0;
      if (fundoNaAgua && !fundoBoia) {
        vec3 vistaFundo = uAguaOlho > 0.0 ? normalize(uAguaCamPos - vFundoMundo) : -uAguaCamDir;
        float turvoFundo = clamp(vFundo.z, 0.0, 1.0);
        mat3 cores = aguaCores(vFundoTinta);
        float altura = max(vFundo.x, 0.0), fundura = max(vFundo.x + vFundo.y + uBeiraCheia, 0.001);
        vec3 razao = exp(mix(cores[2], uAguaAbsorcaoTurva, turvoFundo) * altura / max(0.35, vistaFundo.y));
        vec3 corpoFundo = aguaCorpoAceso(cores, fundura + (1.0 - turvoFundo) * aguaAMais(fundura, vFundoMundo.xz), uAguaTurva, turvoFundo, uAguaLuz);
        gl_FragColor.rgb = max(gl_FragColor.rgb * razao - corpoFundo * (razao - 1.0), 0.0);
        fundoAltura = clamp(altura / fundura, 0.0, 1.0);
      }
      // A marca do leito: a onda entorta a peça junto com ele.
      if (fundoNaAgua) gl_FragColor.a = ${ALFA_LEITO} + ${ALFA_DA_PECA} * fundoAltura;`],
    ],
  }));
  return mat;
}

function malhaDoFundo(f: MalhaDoFundo, mat: THREE.Material, cx: number, cz: number): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(f.posicoes, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(f.normais, 4, true));
  g.setAttribute('color', new THREE.BufferAttribute(f.cores, 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(f.uvs, 2));
  g.setAttribute('fundo', new THREE.BufferAttribute(f.fundo, 3));
  g.setAttribute('tinta', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(f.tinta, 4), 2, 0, true));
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

/** O fundo vivo da cena: quem monta o chunk põe o dele no grupo, e o MODO diz o que se desenha. */
export interface FundoVivoNaCena {
  /** Põe o fundo do chunk `(cx, cz)` no `grupo`; devolve o que o solta. */
  por(grupo: THREE.Object3D, f: FundoVivo, cx: number, cz: number): () => void;
  /** O que se desenha: o fundo inteiro (`true`) ou só o que sai da água (`false`). Até a primeira chamada, nada. */
  ligar(inteiro: boolean): void;
  /** Uma malha mínima do material, para o desenho de aquecimento: o programa não compila no meio do jogo. */
  aquecer(): { malha: THREE.Mesh; soltar: () => void };
  /** O que barra quem nada nos chunks montados (`FundoVivo.barreiras`), igual em qualquer MODO. */
  barreiras(): Iterable<Float32Array>;
  /** O que sustenta quem sobe nos troncos (`FundoVivo.apoios`), igual em qualquer MODO: a forma e o colisor, em listas que só mudam com os chunks. */
  apoios(): { readonly formas: readonly FormaCaida[]; readonly colisores: readonly ColisorMundo[] };
}

export function criarFundoVivo(chao: Record<string, THREE.IUniform>, nuvens: NuvensUniforms, beira: Record<string, THREE.IUniform>): FundoVivoNaCena {
  let mat: THREE.Material | null = null, inteiro: boolean | null = null;
  const chunks = new Set<{ montar: () => void; tirar: () => void; f: FundoVivo }>();
  let barreiras: Float32Array[] = [], apoios: ReturnType<FundoVivoNaCena['apoios']> = { formas: [], colisores: [] };
  const reler = (): void => {
    const fs = Array.from(chunks, (c) => c.f).filter((f) => f.barreiras.length > 0);
    barreiras = fs.map((f) => f.barreiras);
    const formas = fs.flatMap((f) => f.apoios);
    if (formas.length || apoios.formas.length) apoios = { formas, colisores: formas.map(colisorDaForma) };
  };
  return {
    por(grupo, f, cx, cz) {
      let malha: THREE.Mesh | null = null;
      const c = {
        f,
        montar: (): void => {
          const dados = inteiro === null ? null : inteiro ? f : f.fora;
          if (dados) grupo.add(malha = malhaDoFundo(dados, mat ??= materialDoFundo(chao, nuvens, beira), cx, cz));
        },
        tirar: (): void => {
          malha?.removeFromParent();
          malha?.geometry.dispose();
          malha = null;
        },
      };
      chunks.add(c);
      c.montar();
      reler();
      return () => {
        c.tirar();
        chunks.delete(c);
        reler();
      };
    },
    ligar(sim) {
      if (sim === inteiro) return;
      inteiro = sim;
      for (const c of chunks) {
        c.tirar();
        c.montar();
      }
    },
    aquecer() {
      const f: MalhaDoFundo = {
        posicoes: new Float32Array(9), normais: new Int8Array(12), cores: new Uint8Array(12), uvs: new Float32Array(6), fundo: new Float32Array(9), tinta: new Uint8Array(12),
        indices: Uint32Array.of(0, 1, 2), solidos: 3,
      };
      const malha = malhaDoFundo(f, mat ??= materialDoFundo(chao, nuvens, beira), 0, 0);
      // Desenha onde quer que a câmera esteja.
      malha.frustumCulled = false;
      return { malha, soltar: () => malha.geometry.dispose() };
    },
    barreiras: () => barreiras,
    apoios: () => apoios,
  };
}
