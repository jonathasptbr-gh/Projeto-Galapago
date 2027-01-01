/** B135: na bocada a boca do modelo está na fruta, de qualquer lado e altura em que o ícone acende. */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PoseDoCorpo } from '../src/pose_corpo';
import { colisoresDe } from '../src/sim/contato';
import { FAZER, INTERAGIR } from '../src/sim/interagir';
import { add, distance, type Vec2, v2 } from '../src/sim/vec';
import { LADEIRA_M } from '../src/sistemas/interacao';
import { montarLobo } from '../src/world_gen';
import { DT, Mesa } from './apoio/mesa';

const PX = 32, COMER = FAZER.lobo.comer, LONGE_M = 0.35;
let wolf: ReturnType<typeof montarLobo>['wolf'];
/** O vértice da ponta do focinho. */
let focinho: [THREE.SkinnedMesh, number];
const p = new THREE.Vector3();
const lugar = ([m, i]: [THREE.SkinnedMesh, number]): THREE.Vector3 => m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld);

beforeAll(async () => {
  const b = readFileSync(new URL('../public/models/Lobo.glb', import.meta.url));
  const g = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '');
  ({ wolf } = montarLobo(new THREE.Scene(), g as never, 0, 0, 0));
  wolf.root.updateMatrixWorld(true);
  let frente = Infinity;
  wolf.root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    m.skeleton.update();
    for (let i = 0; i < m.geometry.getAttribute('position').count; i += 1) if (lugar([m, i]).z < frente) { frente = p.z; focinho = [m, i]; }
  });
});

/** Ela come a fruta a `d` m, no rumo `rumo` do olhar dela e a `alto` m do chão: a que distância fica o focinho na bocada, e quanto andou (m). */
function bocada(d: number, rumo: number, alto: number, subida = 0) {
  const m = new Mesa(), pose = new PoseDoCorpo(), de = { ...m.corpo.pos }, { root } = wolf;
  wolf.mixer.setTime(0);
  const fruta = v2(de.x + Math.cos(rumo) * d * PX, de.y + Math.sin(rumo) * d * PX), chao = (x: number): number => (x - fruta.x / PX) * Math.tan(subida);
  expect(m.comandos.interagir('comer', { ...fruta, alto })).toBe('ok: comer');
  let quanto = 0;
  for (let k = 0; k < 240 && !m.eventos.includes('fez:comer'); k += 1) {
    pose.soltar(root, DT, m.corpo);
    const { pos, olhar } = m.corpo, x = pos.x / PX;
    root.position.set(x, chao(x) - wolf.foot, pos.y / PX);
    root.rotation.set(-subida * olhar.x, Math.PI + Math.atan2(-olhar.x, -olhar.y), 0, 'YXZ');
    wolf.mixer.update(DT);
    pose.aplicar(root);
    root.updateMatrixWorld(true);
    focinho[0].skeleton.update();
    quanto = lugar(focinho).distanceTo(new THREE.Vector3(fruta.x / PX, alto, fruta.y / PX));
    m.quadro();
  }
  expect(m.eventos).toContain('fez:comer');
  return { boca: quanto, andou: Math.hypot(m.corpo.pos.x - de.x, m.corpo.pos.y - de.y) / PX };
}

describe('come de perto', () => {
  const ALTURAS = [0, 0.2, 0.4, 0.6, 0.8, COMER.alto_m], ATE = COMER.alcance_m + INTERAGIR.folga_m;
  it.each(ALTURAS)('a %f m do chão, de frente, de lado e de trás, perto ou no fim do alcance', (alto) => {
    const longe = [0, 1, 2, 3, 4, 5].flatMap((k) => [0.1, 0.5, 1, ATE].map((d) => bocada(d, (k * Math.PI) / 3, alto).boca));
    expect(Math.max(...longe)).toBeLessThan(LONGE_M);
  });

  it('na encosta, para cima e para baixo', () => {
    // `alto` é do chão da fruta, como na conta de `sistemas/interacao`.
    const longe = [0.4, 0.2, -0.2, -0.4].flatMap((s) => [0.05, 0.3, COMER.alto_m - Math.max(0, LADEIRA_M * Math.tan(s))].flatMap((alto) => [0.7, 1, 1.3].map((d) => bocada(d, 0, alto, s).boca)));
    expect(Math.max(...longe)).toBeLessThan(LONGE_M);
  });

  it('da fruta do chão para a do galho, o pescoço não salta', () => {
    const m = new Mesa(), pose = new PoseDoCorpo(), { root } = wolf, frente = v2(m.corpo.pos.x + COMER.boca_m * PX, m.corpo.pos.y);
    let antes: THREE.Vector3 | null = null, maior = 0;
    for (const alto of [0.05, 0.9]) {
      m.comandos.interagir('comer', { ...frente, alto });
      for (let k = 0; k < 20; k += 1) {
        pose.soltar(root, DT, m.corpo);
        root.position.set(0, -wolf.foot, 0);
        root.rotation.set(0, Math.PI, 0);
        wolf.mixer.update(DT);
        pose.aplicar(root);
        root.updateMatrixWorld(true);
        focinho[0].skeleton.update();
        const agora = lugar(focinho).clone();
        if (antes) maior = Math.max(maior, agora.distanceTo(antes));
        antes = agora;
        m.quadro();
      }
    }
    expect(antes!.y).toBeGreaterThan(0.6);
    expect(maior).toBeLessThan(0.2);
  });

  it('com a fruta já na boca ela não sai do lugar', () => {
    expect(bocada(COMER.boca_m, 0, 0.5).andou).toBe(0);
  });

  /** Os passos dela até a fruta a `d` m, no rumo `rumo`, com `arvore` em pé a tantos m no mesmo rumo e `ao` m para o lado. `oferece`: ela disse antes que chega lá. */
  function passos(d: number, rumo: number, arvore?: number, ao = 0) {
    const m = new Mesa(), de = { ...m.corpo.pos }, ir = (r: number): Vec2 => v2(de.x + Math.cos(rumo) * r * PX, de.y + Math.sin(rumo) * r * PX);
    const tronco = add(ir(arvore ?? 99), v2(-Math.sin(rumo) * ao * PX, Math.cos(rumo) * ao * PX));
    if (arvore !== undefined) colisoresDe(m.mundo).definir('flora', [{ tipo: 'arvore', a: tronco, b: tronco, raio: 0.25 * PX, altura: 5 }]);
    const oferece = m.comandos.alcanca('comer', ir(d));
    m.comandos.interagir('comer', { ...ir(d), alto: 0.3 });
    let deLado = 0, perto = Infinity;
    for (let k = 0; k < 240 && (!k || m.corpo.fazendo()); k += 1) {
      const { pos, olhar } = m.corpo, x = pos.x, y = pos.y;
      m.quadro();
      const dx = m.corpo.pos.x - x, dy = m.corpo.pos.y - y, l = Math.hypot(dx, dy);
      if (l > 1e-6) deLado = Math.max(deLado, Math.abs(dx * olhar.y - dy * olhar.x) / l);
      if (arvore !== undefined) perto = Math.min(perto, distance(m.corpo.pos, tronco) / PX);
    }
    expect(m.corpo.fazendo()).toBeNull();
    return { deLado, perto, oferece, comeu: m.eventos.includes('fez:comer'), boca: distance(m.corpo.pos, ir(d)) / PX - COMER.boca_m };
  }

  it('ela só anda de frente ou de costas para a fruta, de qualquer rumo', () => {
    for (let k = 0; k < 8; k++) for (const d of [0.15, 0.4, 1.2]) {
      const p = passos(d, (k * Math.PI) / 4);
      expect(p.deLado, `${k} ${d}`).toBeLessThan(0.3);
      expect(p).toMatchObject({ oferece: true, comeu: true });
    }
  });

  it('a árvore no meio, ou atrás quando ela recua, a segura: não a atravessa; de longe não oferece nem come, e a que está aos pés dela, sim', () => {
    for (const [p, come] of [[passos(1.6, 0.7, 0.9), false], [passos(0.1, 0, -0.55), true]] as const) {
      expect(p.perto).toBeGreaterThan(0.4);
      expect(p).toMatchObject({ oferece: come, comeu: come });
    }
  });

  it('encostada no tronco ou na pedra, o que está do outro lado não tem ícone, nem perto da boca; o que está do lado dela, sim', () => {
    for (const tipo of ['arvore', 'pedra', 'tronco'] as const) for (const raio of [0.08, 0.15, 0.25, 0.4]) for (const rumo of [0, 0.7, 2.5]) {
      const ve = (alem: number): boolean => {
        const m = new Mesa(), de = m.corpo.pos, ir = (r: number, ao = 0): Vec2 => v2(de.x + (Math.cos(rumo) * r - Math.sin(rumo) * ao) * PX, de.y + (Math.sin(rumo) * r + Math.cos(rumo) * ao) * PX);
        const meio = raio + 0.22, longo = tipo === 'tronco' ? 2 : 0;
        colisoresDe(m.mundo).definir('flora', [{ tipo, a: ir(meio, -longo), b: ir(meio, longo), raio: raio * PX, altura: 0.6 }]);
        return m.comandos.alcanca('comer', ir(meio + alem));
      };
      // Além do meio dele: por dentro da casca, encostada nela e um pouco depois.
      for (const alem of [raio * 0.6 + 0.05, raio + 0.02, raio + 0.15, raio + 0.5]) expect(ve(alem), `${tipo} ${raio} ${rumo} ${alem}`).toBe(false);
      expect(ve(-raio), `${tipo} ${raio} ${rumo}`).toBe(true);
    }
  });

  it('o tronco-ponte de que ela acabou de descer também esconde; aquele em que ela está, a pedra que ela pisa e o que só passa ao lado, não', () => {
    const ve = (meio: number, ao: number, alem: number, mais: { altura?: number; ponte?: boolean }, desceu = false, longo = 2): boolean => {
      const m = new Mesa(), { x, y } = m.corpo.pos;
      colisoresDe(m.mundo).definir('flora', [{ tipo: 'tronco', a: v2(x + meio * PX, y + ao * PX), b: v2(x + meio * PX, y + (ao + longo) * PX), raio: 0.25 * PX, altura: 0.5, ...mais }]);
      if (desceu) m.corpo._ponteSaida = colisoresDe(m.mundo).perto(m.corpo.pos, m.corpo.pos, 3 * PX)[0];
      return m.comandos.alcanca('comer', v2(x + alem * PX, y));
    };
    expect(ve(0.6, -1, 1.1, { ponte: true }, true)).toBe(false);
    expect(ve(0.1, -1, 0.5, { ponte: true })).toBe(true);
    expect(ve(0.6, -1, 1.1, { altura: 0.05 })).toBe(true);
    // A ponta dele a 30 cm da reta: a casca fica a 5 cm.
    expect(ve(0.3, 0.3, 0.7, {})).toBe(true);
  });

  it('com a árvore em qualquer lugar por perto, o que ela oferece ela come, e com a boca na fruta', () => {
    let come = 0, nega = 0;
    for (const d of [0.3, 0.9, 1.3, 1.7]) for (const arvore of [-0.6, 0.5, 0.8, 1.1, 1.4, 1.7]) for (const ao of [0, 0.2, 0.4, 0.6]) {
      const p = passos(d, 0.4, arvore, ao);
      if (p.comeu) expect(p.boca, `${d} ${arvore} ${ao}`).toBeLessThan(0.31);
      if (!p.oferece) { nega++; continue; }
      expect(p.comeu, `${d} ${arvore} ${ao}`).toBe(true);
      come++;
    }
    expect(Math.min(come, nega)).toBeGreaterThan(10);
  });
});
