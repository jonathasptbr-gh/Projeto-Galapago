import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CONTRASTE_CRIATURA, criarEstiloCriatura } from '../src/criatura_estilo';
import { ESTILO_PADRAO, lerEstilo } from '../src/estilo';
import fonte from '../../dados/estilo.json';
import { compilar } from './apoio/shader';

/** Asset real, sem GPU: preservação de modelo/skin/materiais; imagem é conferida à parte. */
describe('E7 — material pintado da criatura', () => {
  it('dados iguais ao padrão, fallback e limites da paleta', () => {
    expect(lerEstilo(fonte).criatura).toEqual(ESTILO_PADRAO.criatura);
    expect(Object.keys(fonte.criatura)).toHaveLength(Object.keys(ESTILO_PADRAO.criatura).length);
    const e = lerEstilo({ criatura: { escuro: 'x', claro: '#ABCDEF', mancha: 9, rugosidade: -1 } }).criatura;
    expect(e).toEqual({ ...ESTILO_PADRAO.criatura, claro: '#abcdef', mancha: 0.5, rugosidade: 0.6 });
    const c = lerEstilo({ criatura: { contraste: { escuro: 'x', claro: '#ABCDEF', manto: 2 } } }).criatura.contraste;
    expect(c).toEqual({ escuro: ESTILO_PADRAO.criatura.contraste.escuro, claro: '#abcdef', manto: 1 });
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
    criarEstiloCriatura(gltf.scene, ESTILO_PADRAO.criatura);
    const corpo = fotos.filter(f => ['Main', 'Main_Light'].includes(f.mat.name));
    const shaders = corpo.map(f => compilar(f.mat, THREE.ShaderLib.standard));
    const versoes = corpo.map(f => f.mat.version);
    const chaves = corpo.map(f => f.mat.customProgramCacheKey());
    // O pelo pintado é o visual do jogo: um só conjunto de uniforms, sempre ativo.
    expect(shaders[0].uniforms.uCriaturaEscuro).toBe(shaders[1].uniforms.uCriaturaEscuro);
    // Limites comuns no bind Z-up do asset, não o bbox Y-up da pose animada.
    const bounds = new THREE.Box3();
    for (const f of corpo) bounds.union(f.geo.boundingBox!);
    expect(shaders[0].uniforms.uCriaturaMin.value).toEqual(bounds.min);
    expect(shaders[0].uniforms.uCriaturaInvTam.value.z).toBeCloseTo(1 / (bounds.max.z - bounds.min.z));
    expect(shaders[0].uniforms.uCriaturaEscuro.value.getHexString()).toBe(fonte.criatura.escuro.slice(1));
    expect(shaders[0].uniforms.uCriaturaClaro.value.getHexString()).toBe(fonte.criatura.claro.slice(1));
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
      expect(s.fragmentShader).toContain('diffuseColor.rgb = mix(uCriaturaEscuro, uCriaturaClaro, massa)');
      expect(s.fragmentShader).toContain('roughnessFactor = uCriaturaRugosidade');
      expect(s.fragmentShader).not.toContain('uCriaturaEstilo');
      expect(s.fragmentShader).toContain('#include <lights_fragment_begin>');
      expect(s.fragmentShader).toContain('#include <fog_fragment>');
      expect(s.fragmentShader).not.toContain('floor('); // cor contínua, não toon em faixas
    }
  });

  it('LC3: o contraste troca ao vivo no desenho, sem recompilar; desligado é o pelo de sempre', () => {
    const [mat, outro] = ['Main', 'Main_Light'].map((name) => Object.assign(new THREE.MeshStandardMaterial(), { name }));
    const geo = new THREE.BoxGeometry(), root = new THREE.Mesh(geo, [mat, outro]), e = ESTILO_PADRAO.criatura;
    criarEstiloCriatura(root, e);
    const s = compilar(mat, THREE.ShaderLib.standard), u = s.uniforms, versao = mat.version, chave = mat.customProgramCacheKey();
    const vestido = (m = mat): unknown[] => {
      (m.onBeforeRender as unknown as () => void)();
      return [`#${u.uCriaturaEscuro.value.getHexString()}`, `#${u.uCriaturaClaro.value.getHexString()}`, u.uCriaturaManto.value];
    };
    const deSempre = [e.escuro, e.claro, 0];
    expect(vestido()).toEqual(deSempre);
    CONTRASTE_CRIATURA.ligado = true;
    expect(vestido()).toEqual([e.contraste.escuro, e.contraste.claro, 1]);
    CONTRASTE_CRIATURA.ligado = false;
    // Qualquer um dos dois materiais que desenhe primeiro troca os dois.
    expect(vestido(outro)).toEqual(deSempre);
    expect([mat.version, mat.customProgramCacheKey()]).toEqual([versao, chave]);
    // O manto só entra pelo peso, antes da luz: nada emite nem multiplica a luz que chega.
    expect(s.fragmentShader).toContain('mix(massa, manto * (0.92 + 0.08 * massa), uCriaturaManto)');
    expect(s.fragmentShader).not.toMatch(/totalEmissiveRadiance \+?= .*[Cc]riatura/);
    geo.dispose(); mat.dispose(); outro.dispose();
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
    criarEstiloCriatura(root, ESTILO_PADRAO.criatura);
    const s = compilar(mat, THREE.ShaderLib.standard);
    expect(antes).toHaveBeenCalledTimes(1);
    expect(s.uniforms.uAntes.value).toBe(7);
    expect(s.uniforms.uCriaturaEscuro.value.getHexString()).toBe(ESTILO_PADRAO.criatura.escuro.slice(1));
    expect(mat.customProgramCacheKey()).toBe('patch-anterior|criatura-pintada-e7');
    geo.dispose(); mat.dispose();
  });
});
