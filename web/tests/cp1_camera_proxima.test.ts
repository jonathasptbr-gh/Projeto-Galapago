import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN, CameraRig, aproximacao, limitesDaVista, margemDaVista, pitchDaAltura } from '../src/controls';
import { ABERTURA_GRAUS, ALCANCE, CAMERA_PROXIMA, DESCE_MAX, faixaDoSumico, formaAMais, olhoDaVista, pitchComChao } from '../src/sim/camera_proxima';
import { pxPorUnidade } from '../src/sombra_cache';
import { SEM_OCLUSAO_PADRAO, pitchSemOclusao } from '../src/sim/camera3d';
import { MARGEM_JANELA } from '../src/sim/mapa/gerenciador';
import { pontoVisto } from '../src/sim/marca';
import { Rng } from '../src/sim/rng';

const TELAS = [[390, 844], [844, 390]] as const;
const ligar = (on: boolean): void => { CAMERA_PROXIMA.ligada = on; };
afterEach(() => { ligar(false); CAMERA_PROXIMA.cabe = true; });

function vista(tela: readonly [number, number], altura: number, yaw = 0): CameraRig {
  const rig = new CameraRig();
  // em pé antes: o deitado sabe a altura da tela em pé
  rig.setViewport(390, 844);
  rig.setViewport(tela[0], tela[1]);
  rig.setHeight(altura);
  rig.yaw = yaw;
  rig.ela.set(3, 1, -7);
  rig.focusOn(3, 1, -7);
  rig.camera.updateMatrixWorld();
  return rig;
}
const naTela = (rig: CameraRig, x: number, y: number, z: number): THREE.Vector3 => {
  rig.camera.updateMatrixWorld();
  return new THREE.Vector3(x, y, z).project(rig.camera);
};

describe('CP1: desligada, a câmera é a de sempre', () => {
  it('a matriz é a da ortográfica do three a 60 u, em toda a pinça, com ela em qualquer lugar', () => {
    const r = new Rng(5);
    for (let i = 0; i < 200; i++) {
      const rig = vista(TELAS[i % 2], r.range(ALTURA_CAMERA_MIN, ALTURA_CAMERA_MAX), r.range(-3, 3));
      rig.ela.set(r.range(-9, 9), r.range(-3, 3), r.range(-9, 9));
      rig.fecharNoVeu({ x: 0, y: 0 }, 80);
      const h = rig.alturaNaTela / 2;
      const ref = new THREE.OrthographicCamera(-h * rig.aspect, h * rig.aspect, h, -h, 1, 200);
      const atras = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(rig.pitch, rig.yaw, 0, 'YXZ'));
      ref.position.copy(rig.focus).addScaledVector(atras, 60);
      ref.lookAt(rig.focus);
      ref.updateMatrixWorld();
      rig.camera.updateMatrixWorld();
      expect(rig.camera.projectionMatrix.equals(ref.projectionMatrix)).toBe(true);
      expect(rig.camera.matrixWorld.equals(ref.matrixWorld)).toBe(true);
      expect(rig.camera.isOrthographicCamera).toBe(true);
      expect(rig.distance).toBe(60);
      expect(rig.fimDoVeu).toBe(Infinity);
      expect(rig.vistaProxima()).toBe(null);
    }
    expect(margemDaVista(390 / 844)).toBe(MARGEM_JANELA);
    expect(formaAMais(1)).toBe(0);
    expect(faixaDoSumico(1, null)[0]).toBeGreaterThan(1e5);
  });
  it('ligar e desligar vale na hora, e no Artístico nada muda', () => {
    const rig = vista(TELAS[0], 6);
    const antes = rig.camera.projectionMatrix.clone();
    ligar(true);
    rig.updatePosition();
    expect(rig.camera.isPerspectiveCamera).toBe(true);
    CAMERA_PROXIMA.cabe = false;
    rig.updatePosition();
    expect(rig.camera.projectionMatrix.equals(antes)).toBe(true);
    CAMERA_PROXIMA.cabe = true;
    ligar(false);
    rig.updatePosition();
    expect(rig.camera.projectionMatrix.equals(antes)).toBe(true);
  });
});

describe('CP1: ligada', () => {
  beforeEach(() => ligar(true));

  it('no zoom de partida é a de hoje; no fim da pinça abre os graus combinados, em pé', () => {
    const longe = vista(TELAS[0], ALTURA_CAMERA_MAX);
    const m = longe.camera.projectionMatrix.clone();
    ligar(false);
    expect(vista(TELAS[0], ALTURA_CAMERA_MAX).camera.projectionMatrix.equals(m)).toBe(true);
    ligar(true);
    const perto = vista(TELAS[0], ALTURA_CAMERA_MIN);
    const graus = (2 * Math.atan(1 / perto.camera.projectionMatrix.elements[5]) * 180) / Math.PI;
    expect(graus).toBeCloseTo(ABERTURA_GRAUS, 6);
    expect(perto.distance).toBeLessThan(14);
  });

  it('ela tem na tela o tamanho e o lugar da ortográfica onde quer que esteja, em toda a pinça, em pé e deitado', () => {
    const r = new Rng(9);
    for (let i = 0; i < 400; i++) {
      const tela = TELAS[i % 2], altura = r.range(ALTURA_CAMERA_MIN, ALTURA_CAMERA_MAX), yaw = r.range(-3, 3);
      const dx = r.range(-4, 4), dz = r.range(-4, 4);
      const medir = (): number[] => {
        const rig = vista(tela, altura, yaw);
        rig.ajustePitch = i % 3 ? 0 : -0.2;
        rig.ela.set(3 + dx, 1, -7 + dz);
        rig.updatePosition();
        rig.manterNaVista(3 + dx, 1, -7 + dz);
        const p = naTela(rig, 3 + dx, 1, -7 + dz);
        // um palmo de lado, no plano dela
        const q = naTela(rig, 3 + dx + 0.5 * Math.cos(yaw), 1, -7 + dz - 0.5 * Math.sin(yaw));
        const lim = limitesDaVista(rig.alturaNaTela, rig.aspect);
        expect(Math.abs(p.x)).toBeLessThan(lim.x + 1e-6);
        return [p.x, p.y, q.x - p.x];
      };
      const perto = medir();
      ligar(false);
      const hoje = medir();
      ligar(true);
      for (let k = 0; k < 3; k++) expect(perto[k]).toBeCloseTo(hoje[k], 6);
    }
  });

  it('a pinça não salta: entre dois passos vizinhos nada do chão à vista anda mais que uns px', () => {
    for (const tela of TELAS) {
      let antes: THREE.Vector3[] | null = null;
      let pior = 0;
      for (let a = ALTURA_CAMERA_MAX; a >= ALTURA_CAMERA_MIN; a -= 0.02) {
        const rig = vista(tela, a);
        const pts = [[-2, -4], [2, -4], [0, 3], [0, -9]].map(([x, z]) => naTela(rig, 3 + x, 1, -7 + z));
        if (antes) pts.forEach((p, i) => {
          if (Math.abs(p.x) < 1 && Math.abs(p.y) < 1) pior = Math.max(pior, Math.hypot((p.x - antes![i].x) * tela[0], (p.y - antes![i].y) * tela[1]) / 2);
        });
        antes = pts;
      }
      expect(pior).toBeLessThan(3);
    }
  });

  it('px por unidade: o do chão na beira de baixo da tela, medido na projeção', () => {
    for (const tela of TELAS) for (const altura of [6, 9, 14]) {
      const rig = vista(tela, altura, 0.4);
      const p = rig.screenToGround(tela[0] / 2, tela[1], { left: 0, top: 0, width: tela[0], height: tela[1] }, 1)!;
      const a = naTela(rig, p.x, p.y, p.z), b = naTela(rig, p.x + 0.01 * Math.cos(0.4), p.y, p.z - 0.01 * Math.sin(0.4));
      const medido = (Math.abs(b.x - a.x) / 0.01) * (tela[0] / 2);
      expect(pxPorUnidade(rig.camera, tela[0], tela[1])).toBeCloseTo(medido, 2);
    }
  });

  it('do toque ao chão e de volta, nos cantos também', () => {
    for (const tela of TELAS) for (const altura of [6, 9, 14]) {
      const rig = vista(tela, altura, 0.7);
      const rect = { left: 0, top: 0, width: tela[0], height: tela[1] };
      for (const [x, y] of [[0, 0], [tela[0], 0], [0, tela[1]], [tela[0], tela[1]], [tela[0] / 3, tela[1] / 5]]) {
        const p = rig.screenToGround(x, y, rect, 1)!;
        expect(p.y).toBeCloseTo(1, 6);
        const n = naTela(rig, p.x, p.y, p.z);
        expect(((n.x + 1) / 2) * tela[0]).toBeCloseTo(x, 3);
        expect(((1 - n.y) / 2) * tela[1]).toBeCloseTo(y, 3);
      }
    }
  });

  it('o dedo sobre um bicho, em qualquer canto e altura, cai onde a conta diz que ele é visto; longe, a folga cresce como ele encolhe', () => {
    const r = new Rng(33);
    for (const on of [true, false]) {
      ligar(on);
      for (let i = 0; i < 300; i++) {
        const tela = TELAS[i % 2], yaw = r.range(-3, 3);
        const rig = vista(tela, 6, yaw);
        const rect = { left: 0, top: 0, width: tela[0], height: tela[1] };
        // o pé no chão que a tela mostra, o chão dele até 1 u acima ou abaixo do dela
        const pe = rig.screenToGround(r.range(0, tela[0]), r.range(0, tela[1]), rect, 1)!;
        const y = 1 + r.range(-1, 1.5);
        const n = naTela(rig, pe.x, y, pe.z);
        const dedo = rig.screenToGround(((n.x + 1) / 2) * tela[0], ((1 - n.y) / 2) * tela[1], rect, 1)!;
        const visto = pontoVisto({ x: pe.x, y: pe.z }, y - 1, rig.rumoDoOlhar(pe.x, y, pe.z, new THREE.Vector3()), 1);
        expect(visto.x).toBeCloseTo(dedo.x, 4);
        expect(visto.y).toBeCloseTo(dedo.z, 4);
        const lado = (x: number, h: number, z: number): number =>
          naTela(rig, x + 0.1 * Math.cos(yaw), h, z - 0.1 * Math.sin(yaw)).x - naTela(rig, x, h, z).x;
        const encolhe = lado(3, 1, -7) / lado(pe.x, y, pe.z);
        expect(rig.folgaDoPonto(pe.x, y, pe.z)).toBeCloseTo(Math.min(3, Math.max(1, encolhe)), 4);
      }
    }
  });

  it('nada além da borda da janela do mapa é desenhado, em qualquer giro, relevo e lugar', () => {
    const r = new Rng(21);
    for (let i = 0; i < 1500; i++) {
      const rig = vista(TELAS[i % 2], r.range(ALTURA_CAMERA_MIN, 12), r.range(-3.14, 3.14));
      const o = { x: 112, y: -48 };
      // perto da troca de janela, com o adianto e a troca atrasada
      const m = margemDaVista(rig.aspect, rig.escala) - 2;
      rig.ela.set(o.x + r.range(m, 80 - m), 5, o.y + r.range(m, 80 - m));
      rig.focusOn(rig.ela.x + r.range(-3, 3), 5, rig.ela.z + r.range(-3, 3));
      rig.ajustePitch = i % 3 ? 0 : r.range(-0.3, 0);
      rig.fecharNoVeu(o, 80);
      rig.camera.updateMatrixWorld();
      expect(rig.fimDoVeu).toBeGreaterThan(rig.distance);
      // os cantos de cima no fim do véu: o ponto mais longe que a tela mostra, no chão ou no ar
      for (const x of [-1, 0, 1]) {
        const p = new THREE.Vector3(x, 1, 1).unproject(rig.camera);
        for (const [v, a] of [[p.x, o.x], [p.z, o.y]]) {
          expect(v).toBeGreaterThan(a);
          expect(v).toBeLessThan(a + 80);
        }
      }
    }
  });

  it('no plano, longe da borda, o véu não encosta no chão que a tela mostra', () => {
    for (const tela of TELAS) {
      const rig = vista(tela, ALTURA_CAMERA_MIN);
      rig.fecharNoVeu({ x: 3 - 40, y: -7 - 40 }, 80);
      // o chão do alto da tela, em profundidade
      const p = rig.screenToGround(tela[0], 0, { left: 0, top: 0, width: tela[0], height: tela[1] }, 0.45)!;
      const prof = -p.applyMatrix4(rig.camera.matrixWorldInverse).z;
      expect(prof).toBeLessThan(rig.fimDoVeu - 10);
      expect(rig.fimDoVeu).toBeCloseTo(rig.distance + ALCANCE, 6);
    }
  });

  it('na descida a vista baixa até achar chão, e só até o limite', () => {
    const rig = vista(TELAS[0], ALTURA_CAMERA_MIN);
    const v = rig.vistaProxima()!;
    const p = pitchDaAltura(ALTURA_CAMERA_MIN);
    const foco = { x: 0, y: 0.55, z: 0 };
    expect(pitchComChao(() => 0, foco, v)).toBe(p);
    const rampa = pitchComChao((_x, z) => Math.min(0, z * 0.2), foco, v);
    expect(rampa).toBeLessThan(p - 0.02);
    expect(rampa).toBeGreaterThan(p - DESCE_MAX);
    expect(pitchComChao((_x, z) => (z < -2 ? -60 : 0), foco, v)).toBeCloseTo(p - DESCE_MAX, 9);
  });

  it('copa e tronco somem antes de encostar na câmera em toda a segunda metade da pinça, e nada some junto dela', () => {
    for (let a = ALTURA_CAMERA_MIN; a <= ALTURA_CAMERA_MAX; a += 0.25) {
      const rig = vista(TELAS[0], a);
      const [de, ate] = faixaDoSumico(aproximacao(a), rig.vistaProxima());
      expect(de).toBeGreaterThan(4);
      expect(ate).toBeGreaterThan(de);
      if (aproximacao(a) >= 0.5 && a < 12) expect(ate).toBeLessThan(rig.distance);
    }
  });

  it('o morro atrás da câmera não a ergue; o que está entre as duas, sim, até ela passar por cima ou ficar do lado de cá', () => {
    const foco = { x: 0, y: 0, z: 0 };
    const p = pitchDaAltura(ALTURA_CAMERA_MIN);
    const muro = (de: number, alto: number) => (_x: number, z: number): number => (z >= de ? alto : -5);
    const com = (chao: (x: number, z: number) => number): number => pitchSemOclusao(chao, foco, 0, p, { ...SEM_OCLUSAO_PADRAO, distancia: 13.5 });
    expect(com(muro(13.6, 40))).toBe(p);
    expect(pitchSemOclusao(muro(13.6, 40), foco, 0, p)).toBeLessThan(p - 0.5);
    const tapado = com(muro(5, 40));
    expect(13.5 * Math.cos(tapado)).toBeLessThanOrEqual(5 + 1e-9);
    // baixo: passa por cima
    expect(com(muro(5, 4))).toBeCloseTo(-Math.atan((4 + SEM_OCLUSAO_PADRAO.margem) / 5), 9);
  });

  it('a abertura cresce sempre com a pinça', () => {
    let antes = Infinity;
    for (let a = 0; a <= 1.0001; a += 0.01) {
      const o = olhoDaVista(Math.min(1, a), ALTURA_CAMERA_MIN);
      expect(o).toBeLessThanOrEqual(antes);
      antes = o;
    }
  });
});
