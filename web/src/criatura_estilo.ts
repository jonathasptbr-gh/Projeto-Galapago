import * as THREE from 'three';
import type { EstiloCriatura } from './estilo';

/**
 * E7: pinta o pelo do Lobo.glb, não o modelo. O GLB não tem textura/UV:
 * as duas cores do corpo viram massas frias/quentes com manchas contínuas.
 * Posição BIND (antes do skinning) prende a tinta à pele durante a animação.
 * Entra ANTES da luz PBR, sem emissão, contorno, toon, textura ou passe extra.
 */
export function criarEstiloCriatura(root: THREE.Object3D, e: EstiloCriatura): {
  setEstilo(novo: boolean): void;
} {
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
    uCriaturaEstilo: { value: 0 },
    uCriaturaEscuro: { value: new THREE.Color(e.escuro) },
    uCriaturaClaro: { value: new THREE.Color(e.claro) },
    uCriaturaMancha: { value: e.mancha },
    uCriaturaRugosidade: { value: e.rugosidade },
    uCriaturaMin: { value: minimo },
    uCriaturaInvTam: { value: new THREE.Vector3(
      1 / Math.max(tamanho.x, 1e-6), 1 / Math.max(tamanho.y, 1e-6), 1 / Math.max(tamanho.z, 1e-6)
    ) },
  };
  for (const mat of materiais) {
    const antes = mat.onBeforeCompile;
    // Captura ANTES de trocar onBeforeCompile: o padrão do three lê a função.
    const chaveAnterior = mat.customProgramCacheKey();
    mat.onBeforeCompile = (shader, renderer) => {
      antes.call(mat, shader, renderer);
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
        uniform float uCriaturaEstilo;
        uniform vec3 uCriaturaEscuro;
        uniform vec3 uCriaturaClaro;
        uniform float uCriaturaMancha;
        uniform float uCriaturaRugosidade;
        varying vec3 vCriaturaPonto;`
      ).replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (uCriaturaEstilo > 0.5) {
          // Main e Main_Light do GLB têm luminâncias lineares ~0.15 e ~0.30.
          float massa = smoothstep(0.10, 0.36, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
          vec3 p = vCriaturaPonto;
          float mancha = sin(p.y * 9.0 + sin(p.z * 5.0)) * cos(p.x * 5.0 + p.z * 4.0);
          // No bind do GLB a altura é Z (o mesh gira -90° em X), NÃO Y.
          massa = clamp(massa + uCriaturaMancha * (0.65 * mancha + 0.35 * (p.z - 0.5)), 0.0, 1.0);
          diffuseColor.rgb = mix(uCriaturaEscuro, uCriaturaClaro, massa);
        }`
      ).replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, uCriaturaRugosidade, uCriaturaEstilo);`
      ).replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor *= 1.0 - uCriaturaEstilo;`
      );
    };
    mat.customProgramCacheKey = () => `${chaveAnterior}|criatura-pintada-e7`;
    // Uma compilação inicial, nunca na chave novo/antigo.
    mat.needsUpdate = true;
  }
  return { setEstilo(novo): void { uniforms.uCriaturaEstilo.value = novo ? 1 : 0; } };
}
