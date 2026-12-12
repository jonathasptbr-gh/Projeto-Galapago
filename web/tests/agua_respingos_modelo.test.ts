import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RespingosAgua } from '../src/sim/agua_respingos';
import { RespingosAguaView } from '../src/agua_respingos_view';
import { PERFIS } from '../src/qualidade';

async function modelo() {
  const bytes = readFileSync(new URL('../public/models/Lobo.glb', import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const root = gltf.scene;
  root.scale.setScalar(0.25);
  root.updateMatrixWorld(true);
  root.position.y = -new THREE.Box3().setFromObject(root).min.y;
  return { root, clips: gltf.animations };
}

describe('A5d — animação real e buffers (sem provar GPU)', () => {
  it.each([60, 120, 144])('detecta Walk lento submerso a %i amostras/s, sem torneira', async (fps) => {
    const { root, clips } = await modelo();
    const patas = ['FFL', 'FFR', 'FFBL', 'FFBR'].map((n) => root.getObjectByName(n)!);
    expect(patas.every(Boolean)).toBe(true); // GLTFLoader remove os pontos dos nomes.
    const mixer = new THREE.AnimationMixer(root);
    const acao = mixer.clipAction(clips.find((c) => c.name === 'Walk')!);
    acao.play().setEffectiveTimeScale(0.55);
    const p = new RespingosAgua(), v = new THREE.Vector3();
    for (let i = 0; i < fps * 6; i++) {
      // Passo fixo da sim: em 120 Hz há quadro em que só o mixer avança.
      const x = Math.floor(i * 60 / fps) / 60 * 0.55;
      root.position.x = x;
      mixer.update(1 / fps);
      root.updateMatrixWorld(true);
      const contatos = patas.map((o) => {
        o.getWorldPosition(v);
        return { x: v.x, y: v.y, z: v.z, nivel: 0.3, leito: 0 };
      });
      p.atualizar({ tempo: i / fps, x, z: 0, andando: true, noAr: false, contatos }, PERFIS.alta.respingosAgua);
    }
    // Quatro patas, ~3 ciclos de Walk. Poucas rajadas, não 4 por quadro.
    expect(p.emitidos).toBeGreaterThanOrEqual(48);
    expect(p.emitidos).toBeLessThanOrEqual(120);
  });

  it('view mantém objetos/atributos nos três perfis e apaga ao expirar', () => {
    const scene = new THREE.Scene(), v = new RespingosAguaView(scene);
    const geo = v.pontos.geometry, mat = v.pontos.material;
    const pos = geo.getAttribute('position'), forma = geo.getAttribute('forma');
    for (const perfil of Object.values(PERFIS)) {
      for (let i = 0; i < 12; i++) {
        const x = i * 0.08;
        v.simulacao.atualizar({ tempo: i * 0.1, x, z: 0, andando: true, noAr: false,
          contatos: [{ x, z: 0, y: i % 4 < 2 ? 0.23 : 0.04, nivel: 0.15, leito: 0 }] }, perfil.respingosAgua);
        v.atualizar(i * 0.1, 735, new THREE.Color(1, 1, 1));
      }
      expect(v.pontos.geometry).toBe(geo); expect(v.pontos.material).toBe(mat);
      expect(geo.getAttribute('position')).toBe(pos); expect(geo.getAttribute('forma')).toBe(forma);
    }
    v.atualizar(10, 735, new THREE.Color());
    expect(v.pontos.visible).toBe(false);
    expect(mat.depthWrite).toBe(false); expect(mat.depthTest).toBe(true);
    geo.dispose(); mat.dispose();
  });
});
