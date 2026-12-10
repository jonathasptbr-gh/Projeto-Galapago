import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { criarEstiloCriatura } from '../src/criatura_estilo';
import { ESTILO_PADRAO, lerEstilo } from '../src/estilo';
import fonte from '../../dados/estilo.json';
import copia from '../src/data/estilo.json';

function compilar(mat: THREE.Material) {
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  };
  mat.onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  return shader;
}

/** Asset real, sem GPU: preservação de modelo/skin/materiais; imagem é conferida à parte. */
describe('E7 — material pintado da criatura', () => {
  it('dados iguais nas duas cópias, fallback e limites da paleta', () => {
    expect(copia).toEqual(fonte);
    expect(lerEstilo(fonte).criatura).toEqual(ESTILO_PADRAO.criatura);
    expect(Object.keys(fonte.criatura)).toHaveLength(Object.keys(ESTILO_PADRAO.criatura).length);
    const e = lerEstilo({ criatura: { escuro: 'x', claro: '#ABCDEF', mancha: 9, rugosidade: -1 } }).criatura;
    expect(e).toEqual({ escuro: ESTILO_PADRAO.criatura.escuro, claro: '#abcdef', mancha: 0.5, rugosidade: 0.6 });
    expect(lerEstilo({ criatura: { mancha: NaN } }).criatura).toEqual(ESTILO_PADRAO.criatura);
  });

  it('GLB real: só o pelo muda; antigo, olhos, nariz, malhas, ossos e clipes preservados', async () => {
    const bytes = readFileSync(new URL('../public/models/Lobo.glb', import.meta.url));
    const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    const meshes: THREE.SkinnedMesh[] = [];
    gltf.scene.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
    expect(meshes).toHaveLength(4);
    expect(gltf.animations).toHaveLength(24);
    const fotos = meshes.map(mesh => {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      return { mesh, geo: mesh.geometry, atributos: { ...mesh.geometry.attributes }, skeleton: mesh.skeleton,
        mat, json: mat.toJSON(), hook: mat.onBeforeCompile, version: mat.version };
    });
    const e = criarEstiloCriatura(gltf.scene, ESTILO_PADRAO.criatura);
    const corpo = fotos.filter(f => ['Main', 'Main_Light'].includes(f.mat.name));
    const shaders = corpo.map(f => compilar(f.mat));
    const versoes = corpo.map(f => f.mat.version);
    const chaves = corpo.map(f => f.mat.customProgramCacheKey());
    expect(shaders[0].uniforms.uCriaturaEstilo).toBe(shaders[1].uniforms.uCriaturaEstilo);
    expect(shaders[0].uniforms.uCriaturaEstilo.value).toBe(0);
    // Limites comuns no bind Z-up do asset, não o bbox Y-up da pose animada.
    const bounds = new THREE.Box3();
    for (const f of corpo) bounds.union(f.geo.boundingBox!);
    expect(shaders[0].uniforms.uCriaturaMin.value).toEqual(bounds.min);
    expect(shaders[0].uniforms.uCriaturaInvTam.value.z).toBeCloseTo(1 / (bounds.max.z - bounds.min.z));
    for (let i = 0; i < 4; i++) {
      e.setEstilo(true);
      expect(shaders[0].uniforms.uCriaturaEstilo.value).toBe(1);
      expect(shaders[0].uniforms.uCriaturaEscuro.value.getHexString()).toBe(fonte.criatura.escuro.slice(1));
      e.setEstilo(false);
      expect(shaders[1].uniforms.uCriaturaEstilo.value).toBe(0);
    }
    expect(corpo.map(f => f.mat.version)).toEqual(versoes);
    expect(corpo.map(f => f.mat.customProgramCacheKey())).toEqual(chaves);
    for (const f of fotos) {
      expect(f.mesh.geometry).toBe(f.geo);
      expect(f.mesh.material).toBe(f.mat);
      expect(f.mesh.skeleton).toBe(f.skeleton);
      for (const nome of Object.keys(f.atributos)) expect(f.geo.attributes[nome]).toBe(f.atributos[nome]);
      expect(f.mat.toJSON()).toEqual(f.json); // propriedades originais nunca são sobrescritas
      if (!corpo.includes(f)) {
        expect(f.mat.onBeforeCompile).toBe(f.hook);
        expect(f.mat.version).toBe(f.version);
      }
    }
    const mixer = new THREE.AnimationMixer(gltf.scene);
    mixer.clipAction(gltf.animations[0]).play();
    mixer.update(0.25);
    expect(mixer.time).toBe(0.25);
    for (const s of shaders) {
      expect(s.vertexShader).toContain('(position - uCriaturaMin) * uCriaturaInvTam');
      expect(s.vertexShader).toContain('#include <skinning_vertex>');
      expect(s.fragmentShader).toContain('if (uCriaturaEstilo > 0.5)');
      expect(s.fragmentShader).toContain('metalnessFactor *= 1.0 - uCriaturaEstilo');
      expect(s.fragmentShader).toContain('#include <lights_fragment_begin>');
      expect(s.fragmentShader).toContain('#include <fog_fragment>');
      expect(s.fragmentShader).not.toContain('floor('); // cor contínua, não toon em faixas
    }
  });

  it('encadeia hook anterior e não repete patch em material compartilhado', () => {
    const mat = new THREE.MeshStandardMaterial();
    mat.name = 'Main';
    const antes = vi.fn((shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uAntes = { value: 7 };
    });
    mat.onBeforeCompile = antes;
    mat.customProgramCacheKey = () => 'patch-anterior';
    const root = new THREE.Group();
    const geo = new THREE.BoxGeometry();
    root.add(new THREE.Mesh(geo, [mat, mat]), new THREE.Mesh(geo, mat));
    const e = criarEstiloCriatura(root, ESTILO_PADRAO.criatura);
    const s = compilar(mat);
    expect(antes).toHaveBeenCalledTimes(1);
    expect(s.uniforms.uAntes.value).toBe(7);
    expect(s.fragmentShader.match(/uniform float uCriaturaEstilo;/g)).toHaveLength(1);
    expect(mat.customProgramCacheKey()).toBe('patch-anterior|criatura-pintada-e7');
    e.setEstilo(true);
    expect(s.uniforms.uCriaturaEstilo.value).toBe(1);
    geo.dispose(); mat.dispose();
  });
});
