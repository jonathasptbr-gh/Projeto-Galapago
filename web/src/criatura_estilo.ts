import * as THREE from 'three';
import type { EstiloCriatura } from './estilo';
import { LUZ_DOS_ELEMENTOS } from './luz_dos_elementos';
import { encadearRemendo } from './remendo';
import { amaciarNormais } from './sim/normal_macia';

/** Até que dobra (graus) o corpo lê como uma superfície só: o dorso e o flanco somem de placa; orelha, focinho e pata seguem com quina. */
const DOBRA_MACIA = 50;

/** Tira as placas do corpo: só a normal muda; triângulos, forma, ossos e sombra projetada são os do modelo. */
export function amaciarCorpo(root: THREE.Object3D): void {
  const pecas: { posicao: ArrayLike<number>; normal: Float32Array; indice: ArrayLike<number> | null }[] = [];
  root.traverse((o) => {
    const geo = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry : null;
    const normal = geo?.getAttribute('normal');
    if (!geo || !(normal?.array instanceof Float32Array)) return;
    pecas.push({ posicao: geo.getAttribute('position').array, normal: normal.array, indice: geo.index?.array ?? null });
    normal.needsUpdate = true;
  });
  amaciarNormais(pecas, DOBRA_MACIA);
}

/**
 * E7: pinta o pelo do Lobo.glb, não o modelo. O GLB não tem textura/UV:
 * o dorso claro se separa do chão, e pernas, focinho e ponta da cauda escuros,
 * da neve (LC3), com manchas contínuas.
 * Posição BIND (antes do skinning) prende a tinta à pele durante a animação.
 * Entra ANTES da luz PBR, sem contorno, toon, textura ou passe extra. O realce é a
 * luz do céu do quadro recebida de novo: escurece com a chuva e some de noite, quando ela não pode brilhar.
 * Devolve quem leva o pelo ao estado do mundo: a neve em volta e a noite, de 0 a 1.
 */
export function criarEstiloCriatura(root: THREE.Object3D, e: EstiloCriatura): (neve: number, noite: number) => void {
  const materiais = new Set<THREE.MeshStandardMaterial>();
  const bounds = new THREE.Box3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      // Olhos e nariz ficam com o material original, inclusive seu brilho. Não recolore
      // materiais desconhecidos se o ator vier a ganhar acessórios.
      if (!(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial ||
          (mat.name !== 'Main' && mat.name !== 'Main_Light')) continue;
      materiais.add(mat as THREE.MeshStandardMaterial);
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      if (mesh.geometry.boundingBox) bounds.union(mesh.geometry.boundingBox);
    }
  });
  const tamanho = bounds.isEmpty() ? new THREE.Vector3(1, 1, 1) : bounds.getSize(new THREE.Vector3());
  const minimo = bounds.isEmpty() ? new THREE.Vector3() : bounds.min.clone();
  const uniforms = {
    uCriaturaEscuro: { value: new THREE.Color(e.escuro) },
    uCriaturaClaro: { value: new THREE.Color(e.claro) },
    uCriaturaMancha: { value: e.mancha },
    uCriaturaRealce: { value: e.realce },
    uElCeu: LUZ_DOS_ELEMENTOS.uElCeu,
    uCriaturaRugosidade: { value: e.rugosidade },
    uCriaturaMin: { value: minimo },
    uCriaturaInvTam: { value: new THREE.Vector3(
      1 / Math.max(tamanho.x, 1e-6), 1 / Math.max(tamanho.y, 1e-6), 1 / Math.max(tamanho.z, 1e-6)
    ) },
  };
  for (const mat of materiais) {
    encadearRemendo(mat, 'criatura-pintada-e7', (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uCriaturaMin;
        uniform vec3 uCriaturaInvTam;
        varying vec3 vCriaturaPonto;`
      ).replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vCriaturaPonto = (position - uCriaturaMin) * uCriaturaInvTam;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uCriaturaEscuro;
        uniform vec3 uCriaturaClaro;
        uniform float uCriaturaMancha;
        uniform float uCriaturaRealce;
        uniform vec3 uElCeu;
        uniform float uCriaturaRugosidade;
        varying vec3 vCriaturaPonto;`
      ).replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Main e Main_Light do GLB têm luminâncias lineares ~0.15 e ~0.30.
        float massa = smoothstep(0.10, 0.36, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
        vec3 p = vCriaturaPonto;
        float mancha = sin(p.y * 9.0 + sin(p.z * 5.0)) * cos(p.x * 5.0 + p.z * 4.0);
        // No bind do GLB a altura é Z (o mesh gira -90° em X), NÃO Y.
        massa = clamp(massa + uCriaturaMancha * (0.65 * mancha + 0.35 * (p.z - 0.5)), 0.0, 1.0);
        // Dorso claro, que a luz do céu acende; pernas, focinho e ponta da cauda escuros (Y vai do focinho à cauda).
        float manto = smoothstep(0.42, 0.60, p.z) * smoothstep(0.06, 0.16, p.y) * (1.0 - smoothstep(0.86, 0.95, p.y));
        massa = manto * (0.92 + 0.08 * massa);
        diffuseColor.rgb = mix(uCriaturaEscuro, uCriaturaClaro, massa);
        totalEmissiveRadiance += diffuseColor.rgb * uElCeu * uCriaturaRealce;`
      ).replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = uCriaturaRugosidade;`
      ).replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = 0.0;`
      );
    });
    // Uma compilação inicial; o patch é compartilhado por todas as janelas.
    mat.needsUpdate = true;
  }
  const semNeve = new THREE.Color(e.claro), comNeve = new THREE.Color(e.claroNeve);
  return (neve, noite) => {
    uniforms.uCriaturaClaro.value.copy(semNeve).lerp(comNeve, neve);
    uniforms.uCriaturaRealce.value = e.realce * (1 - noite) * (1 - neve);
  };
}
