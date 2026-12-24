import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { alturaDeReferencia, alturaDoPixel, INCLINACAO_COBERTA, rumoDoRaio, type CameraDoRaio } from '../src/agua_raio_blocos';

/** A câmera ortográfica do jogo, olhando para `alvo` com esta inclinação e giro. */
function camera(pitch: number, yaw: number, olho = 0): { c: CameraDoRaio; tres: THREE.OrthographicCamera } {
  const tres = new THREE.OrthographicCamera(-4.2, 4.2, 9.4, -9.4, 1, 200);
  const alvo = new THREE.Vector3(12, 3, -7);
  tres.position.copy(alvo).add(new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(60));
  tres.lookAt(alvo);
  tres.updateMatrixWorld();
  tres.updateProjectionMatrix();
  const direita = new THREE.Vector3(), cima = new THREE.Vector3(), tras = new THREE.Vector3();
  tres.matrixWorld.extractBasis(direita, cima, tras);
  return { tres, c: { pos: tres.position, dir: tras.negate(), direita, cima, meiaTela: new THREE.Vector2(4.2, 9.4), plano: new THREE.Vector2(1, 200), olho } };
}

describe('DO1: raio do reflexo por bloco', () => {
  it('a altura do pixel é a do ponto do mundo que ele mostra', () => {
    for (const [pitch, yaw] of [[0.9, 0], [0.7, 1.3], [1.2, -2.4]]) {
      const { c, tres } = camera(pitch, yaw);
      const a = alturaDoPixel(c, 720, 1600);
      for (const p of [[12, 3, -7], [13.5, 0.4, -9], [10.2, 7.7, -5.5]]) {
        const v = new THREE.Vector3(p[0], p[1], p[2]).project(tres);
        const px = (v.x * 0.5 + 0.5) * 720, py = (v.y * 0.5 + 0.5) * 1600, z = v.z * 0.5 + 0.5;
        expect(a.x * px + a.y * py + a.z * z + a.w).toBeCloseTo(p[1], 4);
      }
    }
  });

  it('o rumo é o do raio refletido, e a folga cobre a onda até a inclinação dita', () => {
    const { c } = camera(0.9, 0.6);
    const calma = 0.48, r = rumoDoRaio(c, calma)!;
    const naTela = (n: THREE.Vector3): [number, number, number] => {
      const d = c.dir.clone().reflect(n.normalize());
      return [d.dot(c.direita), d.dot(c.cima), d.y];
    };
    const liso = naTela(new THREE.Vector3(0, 1, 0));
    expect(liso[0]).toBeCloseTo(r.rumo[0], 6);
    expect(liso[1]).toBeCloseTo(r.rumo[1], 6);
    for (let k = 0; k < 24; k++) {
      const i = 0.9 * INCLINACAO_COBERTA * calma, a = (k * Math.PI) / 12;
      const [x, y, sobe] = naTela(new THREE.Vector3(i * Math.cos(a), 1, i * Math.sin(a)));
      expect(Math.abs(x - r.rumo[0])).toBeLessThanOrEqual(r.folga);
      expect(Math.abs(y - r.rumo[1])).toBeLessThanOrEqual(r.folga);
      expect(sobe).toBeGreaterThanOrEqual(r.sobe);
    }
  });

  it('a referência fica perto da cena, também no alto da montanha (o meio-float erra pouco)', () => {
    const { c } = camera(0.9, 0.6);
    expect(Math.abs(alturaDeReferencia(c) - 3)).toBeLessThan(1);
    c.pos.y += 120;
    expect(Math.abs(alturaDeReferencia(c) - 123)).toBeLessThan(1);
  });

  it('não vale na perspectiva nem com a câmera que não olha para baixo', () => {
    expect(rumoDoRaio(camera(0.9, 0, 40).c, 0.48)).toBeNull();
    expect(rumoDoRaio(camera(0.1, 0).c, 0.48)).toBeNull();
  });
});
