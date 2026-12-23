import * as THREE from 'three';
import type { EstiloCriatura } from './estilo';
import { antesDeDesenhar, encadearRemendo } from './remendo';

/** LC3: o pelo que se separa do fundo (TESTES DA VERSÃO, desligado); vale no quadro seguinte à troca. */
export const CONTRASTE_CRIATURA = { ligado: false };

/**
 * E7: pinta o pelo do Lobo.glb, não o modelo. O GLB não tem textura/UV:
 * as duas cores do corpo viram massas frias/quentes com manchas contínuas.
 * Posição BIND (antes do skinning) prende a tinta à pele durante a animação.
 * Entra ANTES da luz PBR, sem emissão, contorno, toon, textura ou passe extra.
 */
export function criarEstiloCriatura(root: THREE.Object3D, e: EstiloCriatura): void {
  const materiais = new Set<THREE.MeshStandardMaterial>();
  const bounds = new THREE.Box3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      // Olhos e nariz continuam originais, inclusive seu brilho. Não recolore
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
    uCriaturaRugosidade: { value: e.rugosidade },
    uCriaturaManto: { value: 0 },
    uCriaturaMin: { value: minimo },
    uCriaturaInvTam: { value: new THREE.Vector3(
      1 / Math.max(tamanho.x, 1e-6), 1 / Math.max(tamanho.y, 1e-6), 1 / Math.max(tamanho.z, 1e-6)
    ) },
  };
  // Os dois pelos trocam por uniform: com o manto em 0 a conta é a do pelo de sempre.
  let vestido: boolean | null = null;
  const vestir = (): void => {
    const novo = CONTRASTE_CRIATURA.ligado, c = e.contraste;
    if (novo === vestido) return;
    vestido = novo;
    uniforms.uCriaturaEscuro.value.set(novo ? c.escuro : e.escuro);
    uniforms.uCriaturaClaro.value.set(novo ? c.claro : e.claro);
    uniforms.uCriaturaManto.value = novo ? c.manto : 0;
  };
  vestir();
  for (const mat of materiais) {
    antesDeDesenhar(mat, vestir);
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
        uniform float uCriaturaRugosidade;
        uniform float uCriaturaManto;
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
        // LC3: dorso claro, que a luz do céu acende; pernas, focinho e ponta da cauda escuros (Y vai do focinho à cauda).
        float manto = smoothstep(0.42, 0.60, p.z) * smoothstep(0.06, 0.16, p.y) * (1.0 - smoothstep(0.86, 0.95, p.y));
        massa = mix(massa, manto * (0.92 + 0.08 * massa), uCriaturaManto);
        diffuseColor.rgb = mix(uCriaturaEscuro, uCriaturaClaro, massa);`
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
}
