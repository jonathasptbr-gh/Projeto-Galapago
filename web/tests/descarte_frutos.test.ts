import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { criarCamadasFruto, type CamadaFruto } from '../src/frutos_view';
import { descartarObjetos } from '../src/fila_descarte';
import { PASSO_FRUTO } from '../src/sim/frutos';

/**
 * B-L2 (2026-12-14): descarte de malhas sem apagar o que é compartilhado (B19)
 * e sem deixar os buffers das instâncias para o GC (B20).
 */
describe('descarte dos frutos e das malhas de instâncias', () => {
  it('descartar os frutos não apaga os atributos da geometria compartilhada', () => {
    let camada: CamadaFruto | null = null;
    // O índice da fenologia (posição 10 do ponto) varia com o catálogo: usa o
    // primeiro que forma uma camada de fruto.
    for (let fen = 0; fen < 64 && !camada; fen++) {
      const pontos = new Float32Array(PASSO_FRUTO * 2);
      pontos[10] = fen;
      pontos[PASSO_FRUTO + 10] = fen;
      camada = criarCamadasFruto(pontos, new THREE.MeshBasicMaterial(), null)[0] ?? null;
    }
    expect(camada).not.toBeNull();
    const geo = camada!.malha.geometry;
    // E3c: o destaque (`aDestaque`) também é próprio da camada.
    const compartilhados = Object.keys(geo.attributes).filter((n) => n !== 'aBase' && n !== 'aHaste' && n !== 'aDestaque');
    expect(compartilhados.length).toBeGreaterThan(0);
    // O renderer apaga os buffers dos atributos presos à geometria no evento
    // `dispose`: nessa hora só o atributo próprio pode estar lá.
    let presos: string[] = [];
    geo.addEventListener('dispose', () => {
      presos = Object.keys(geo.attributes);
    });
    camada!.descartar();
    expect(presos.sort()).toEqual(['aBase', 'aDestaque', 'aHaste', 'aOclusaoFruto']);
  });

  it('descartarObjetos chama o dispose da InstancedMesh (instanceMatrix e instanceColor)', () => {
    const raiz = new THREE.Group();
    const malha = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 3);
    malha.setColorAt(0, new THREE.Color(1, 0, 0));
    raiz.add(malha);
    let soltou = 0;
    malha.addEventListener('dispose', () => soltou++);
    descartarObjetos(raiz);
    expect(soltou).toBe(1);
  });
});
