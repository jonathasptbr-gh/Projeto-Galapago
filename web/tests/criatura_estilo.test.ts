import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { criarEstiloCriatura } from '../src/criatura_estilo';
import { ESTILO_PADRAO, lerEstilo } from '../src/estilo';
import { LUZ_DOS_ELEMENTOS } from '../src/luz_dos_elementos';
import fonte from '../../dados/estilo.json';
import { compilar } from './apoio/shader';

/** Asset real, sem GPU: preservação de modelo/skin/materiais; imagem é conferida à parte. */
describe('material pintado da criatura', () => {
  it('dados iguais ao padrão, fallback e limites da paleta', () => {
    expect(lerEstilo(fonte).criatura).toEqual(ESTILO_PADRAO.criatura);
    expect(Object.keys(fonte.criatura)).toHaveLength(Object.keys(ESTILO_PADRAO.criatura).length);
    const e = lerEstilo({ criatura: { escuro: 'x', claro: '#ABCDEF', mancha: 9, rugosidade: -1 } }).criatura;
    expect(e).toEqual({ ...ESTILO_PADRAO.criatura, claro: '#abcdef', mancha: 0.5, rugosidade: 0.6 });
    expect(lerEstilo({ criatura: { mancha: NaN } }).criatura).toEqual(ESTILO_PADRAO.criatura);
  });

  it('GLB real: só o pelo muda; antigo, olhos, nariz, malhas, ossos e clipes preservados', async () => {
    const bytes = readFileSync(new URL('../public/models/Lobo.glb', import.meta.url));
    const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    const meshes: THREE.SkinnedMesh[] = [];
    gltf.scene.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
    expect(meshes).toHaveLength(4);
    expect(gltf.animations).toHaveLength(5);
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
      // Albino: fora do focinho, o corpo todo fica a menos de um quinto do caminho até a cor marcada.
      expect(s.fragmentShader).toContain('massa = smoothstep(0.03, 0.13, p.y) * (0.86 + 0.14 * manto) * (0.96 + 0.04 * massa)');
      // O realce é a luz do céu do quadro, a mesma de todos: sem ela, não há brilho nenhum (o `emissive` do modelo é preto).
      for (const f of corpo) expect(f.mat.emissive.getHex()).toBe(0);
      expect(s.fragmentShader.match(/totalEmissiveRadiance [+*]?= .*/g)).toEqual(['totalEmissiveRadiance = emissive;', 'totalEmissiveRadiance += diffuseColor.rgb * uElCeu * uCriaturaRealce;']);
      expect(s.uniforms.uElCeu).toBe(LUZ_DOS_ELEMENTOS.uElCeu);
      expect(s.fragmentShader).toContain('roughnessFactor = uCriaturaRugosidade');
      expect(s.fragmentShader).not.toContain('uCriaturaEstilo');
      expect(s.fragmentShader).toContain('#include <lights_fragment_begin>');
      expect(s.fragmentShader).toContain('#include <fog_fragment>');
      expect(s.fragmentShader).not.toContain('floor('); // cor contínua, não toon em faixas
    }
  });

  it('o pelo segue o mundo: na neve segue branco e perde o realce; de noite o realce some', () => {
    const mat = new THREE.MeshStandardMaterial();
    mat.name = 'Main';
    const e = ESTILO_PADRAO.criatura, geo = new THREE.BoxGeometry(), root = new THREE.Group();
    root.add(new THREE.Mesh(geo, mat));
    const pelo = criarEstiloCriatura(root, e);
    const u = compilar(mat, THREE.ShaderLib.standard).uniforms;
    const em = (neve: number, noite: number): [string, number] => { pelo(neve, noite); return [u.uCriaturaClaro.value.getHexString(), u.uCriaturaRealce.value]; };
    expect(em(0, 0)).toEqual([e.claro.slice(1), e.realce]);
    expect(em(0, 1)).toEqual([e.claro.slice(1), 0]); // de noite, só a luz que a cena dá
    for (const noite of [0, 0.5, 1]) expect(em(1, noite)).toEqual([e.claroNeve.slice(1), 0]);
    expect(e.realce).toBeGreaterThan(0);
    const lum = (hex: string): number => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
    // Branco de verdade, com ou sem neve, e o focinho marcado, quase sem rosa.
    for (const c of [e.claro, e.claroNeve]) expect(lum(c)).toBeGreaterThan(0.95);
    expect(lum(e.escuro)).toBeLessThan(0.3);
    expect(new THREE.Color(e.escuro).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).s).toBeLessThan(0.25);
    // Sem salto: em passos de 1/20, cada degrau é uma fração pequena do caminho.
    for (let i = 1; i <= 20; i++) {
      expect(Math.abs(em(i / 20, 0)[1] - em((i - 1) / 20, 0)[1])).toBeLessThan(0.06 * e.realce);
      expect(Math.abs(em(0, i / 20)[1] - em(0, (i - 1) / 20)[1])).toBeLessThan(0.06 * e.realce);
    }
    // E volta: sair da neve e da noite devolve o pelo do dia.
    expect(em(0, 0)).toEqual([e.claro.slice(1), e.realce]);
    geo.dispose(); mat.dispose();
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
