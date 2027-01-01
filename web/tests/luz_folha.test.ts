import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { aplicarLuzDaFolha, glslFolgaNaSombra, type LuzDaFolha } from '../src/luz_folha';
import { Glsl, trecho } from './apoio/glsl';
import { compilar } from './apoio/shader';

type V3 = [number, number, number];

/** A normal (em espaço de câmera) que sai do material para a normal `n` de mundo, vista pela frente (1) ou pelo verso (-1). */
function luz(o: LuzDaFolha, vista: THREE.Matrix4): (n: V3, frente: number) => THREE.Vector3 {
  const mat = new THREE.MeshLambertMaterial();
  aplicarLuzDaFolha(mat, o);
  const conta = trecho(compilar(mat).fragmentShader, '#include <normal_fragment_maps>', '#include <emissivemap_fragment>').replace('#include <normal_fragment_maps>', '');
  const g = new Glsl(`uniform mat4 viewMatrix;\nvec3 sai(vec3 entra, float faceDirection) { vec3 normal = entra; ${conta}\n return normal; }`, ['DOUBLE_SIDED']);
  g.por({ viewMatrix: vista.elements });
  return (n, frente) => {
    // O three já virou a normal do verso quando o remendo entra.
    const v = new THREE.Vector3(...n).normalize().transformDirection(vista).multiplyScalar(frente);
    return new THREE.Vector3(...(g.funcao<number[]>('sai')(v.toArray(), frente) as V3));
  };
}

describe('a luz da folha', () => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(3, 7, 5);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const vista = camera.matrixWorldInverse, ceu = new THREE.Vector3(0, 1, 0).transformDirection(vista);
  const normais: V3[] = [[0, 1, 0], [1, 0.2, 0], [0.3, -0.8, 0.5], [-0.6, -0.1, -0.7]];

  it('a folha vista por cima e por baixo recebe a mesma luz, e nenhuma aponta para o chão', () => {
    const moita = luz({ desfazFace: true, reflete: true, cima: 0.12 }, vista);
    for (const n of normais) {
      const frente = moita(n, 1), verso = moita(n, -1);
      expect(frente.distanceTo(verso)).toBeLessThan(1e-5);
      expect(frente.length()).toBeCloseTo(1, 5);
      expect(frente.dot(ceu)).toBeGreaterThan(0);
    }
  });

  it('`cima` leva a normal para o céu, e em zero ela fica como veio', () => {
    for (const n of normais.slice(0, 2)) {
      const graus = [0, 0.2, 0.7, 1].map((cima) => luz({ cima }, vista)(n, 1).dot(ceu));
      expect(graus[0]).toBeCloseTo(new THREE.Vector3(...n).normalize().y, 5);
      expect(graus[3]).toBeCloseTo(1, 5);
      for (let i = 1; i < 4; i++) expect(graus[i]).toBeGreaterThanOrEqual(graus[i - 1] - 1e-6);
    }
  });

  it('a folga lê a sombra a tantas unidades do lugar, na direção do sol', () => {
    const sol = new THREE.OrthographicCamera(-20, 20, 20, -20, 0.5, 120);
    sol.position.set(30, 45, -12);
    sol.lookAt(0, 0, 0);
    sol.updateMatrixWorld();
    // A matriz que o three dá ao material: do mundo ao mapa, de 0 a 1.
    const matriz = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(sol.projectionMatrix).multiply(sol.matrixWorldInverse);
    for (const folga of [0.4, 0.8]) {
      const conta = trecho(glslFolgaNaSombra(folga.toFixed(2)), 'vDirectionalShadowCoord[0].z', '#endif').replace('vDirectionalShadowCoord[0]', 'lugar');
      const g = new Glsl(`uniform mat4 directionalShadowMatrix[1];\nvec4 puxa(vec4 entra) { vec4 lugar = entra; ${conta} return lugar; }`).por({ directionalShadowMatrix: matriz.elements });
      const p = new THREE.Vector4(1.3, 0.6, -2.1, 1), paraOSol = sol.position.clone().normalize().multiplyScalar(folga);
      const quer = new THREE.Vector4(p.x + paraOSol.x, p.y + paraOSol.y, p.z + paraOSol.z, 1).applyMatrix4(matriz);
      const veio = g.funcao<number[]>('puxa')(p.clone().applyMatrix4(matriz).toArray());
      expect(veio[2]).toBeCloseTo(quer.z, 5);
    }
  });

  it('sem folga o vértice não muda', () => {
    const mat = new THREE.MeshLambertMaterial();
    aplicarLuzDaFolha(mat, { cima: 0.5 });
    expect(compilar(mat).vertexShader).toBe(THREE.ShaderLib.lambert.vertexShader);
  });
});
