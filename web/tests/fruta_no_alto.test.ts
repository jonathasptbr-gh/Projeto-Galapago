/** A fruta pouco acima dela: o corpo se ergue nas patas de trás, a boca chega, e soltar no meio o desfaz sem salto. */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CorpoView } from '../src/corpo_view';
import { colisoresDe } from '../src/sim/contato';
import { FAZER, INTERAGIR, bocaNo } from '../src/sim/interagir';
import { v2 } from '../src/sim/vec';
import type { FaceDoChao } from '../src/sistemas/tipos';
import { montarLobo } from '../src/world_gen';
import { DT, Mesa } from './apoio/mesa';

const PX = 32, COMER = FAZER.lobo.comer, ALTO = COMER.no_alto!, NO_ALTO = [COMER.alto_m + 0.02, 1.1, 1.2, ALTO.ate_m];
const PES = ['FFL', 'FFR', 'FFBL', 'FFBR'];
let lobo: GLTF;
beforeAll(async () => {
  const b = readFileSync(new URL('../public/models/Lobo.glb', import.meta.url));
  lobo = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, '');
});

type Solo = (x: number, z: number) => number;
/** Ela no jogo: o corpo, o desenho dele por cima de `solo` (m, a partir de onde ela nasce) e o que se vê a cada quadro. */
function palco(solo: Solo = () => 0) {
  const { wolf } = montarLobo(new THREE.Scene(), { ...lobo, scene: clone(lobo.scene) as THREE.Group }, 0, 0, 0);
  const m = new Mesa(), vista = new CorpoView(), de = { x: m.corpo.pos.x / PX, z: m.corpo.pos.y / PX }, chao = (x: number, z: number): number => solo(x - de.x, z - de.z);
  const face = {
    local: (p: { x: number; y: number }) => v2(p.x / PX, p.y / PX), cena: (p: { x: number; y: number }) => ({ x: p.x / PX, z: p.y / PX }),
    doCorpo: chao, doCorpoSemApoio: chao, apoioAlto: () => null, lamina: () => -Infinity, funduraSentida: () => 0, lajes: { sob: () => null, topo: () => -Infinity },
  } as unknown as FaceDoChao;
  const osso = (n: string): THREE.Vector3 => wolf.root.getObjectByName(n)!.getWorldPosition(new THREE.Vector3());
  function quadro() {
    m.quadro();
    vista.quadro({ dt: DT, corpo: m.corpo, ator: wolf, chao: face, fracao: 1, naLamina: false });
    wolf.root.updateMatrixWorld(true);
    return { boca: osso('Head_end'), pes: PES.map(osso) };
  }
  /** A fruta a `d` m dela no rumo `rumo` do olhar, a `alto` m do chão em que os pés ficam. */
  function fruta(d: number, rumo: number, alto: number) {
    const x = de.x + Math.cos(rumo) * d, z = de.z + Math.sin(rumo) * d, pe = bocaNo(COMER, { noAlto: alto }) + 0.2;
    const y = alto + chao(x - Math.cos(rumo) * pe, z - Math.sin(rumo) * pe);
    return { onde: new THREE.Vector3(x, y, z), alvo: { ...v2(x * PX, z * PX), alto: y, noAlto: alto } };
  }
  return { m, quadro, fruta, chao, parada: () => { for (let k = 0; k < 30; k++) quadro(); return quadro(); } };
}
/** Ela come a fruta: a boca e os pés na hora da mordida. */
function come(p: ReturnType<typeof palco>, f: ReturnType<ReturnType<typeof palco>['fruta']>) {
  p.parada();
  expect(p.m.comandos.interagir('comer', f.alvo)).toBe('ok: comer');
  let na = p.quadro();
  for (let k = 0; k < 300 && !p.m.eventos.includes('fez:comer'); k++) na = p.quadro();
  expect(p.m.eventos).toContain('fez:comer');
  return na;
}

describe('a fruta no alto', () => {
  it.each(NO_ALTO)('a %f m, de qualquer rumo e distância: a boca chega nela, com os pés de trás no chão e as mãos no ar', (alto) => {
    for (let k = 0; k < 6; k++) for (const d of [0.1, 0.5, COMER.alcance_m + INTERAGIR.folga_m]) {
      const p = palco(), f = p.fruta(d, (k * Math.PI) / 3, alto), { boca, pes } = come(p, f), onde = `${alto} ${k} ${d}`;
      expect(boca.distanceTo(f.onde), onde).toBeLessThan(0.2);
      for (const pe of pes.slice(2)) expect(pe.y, onde).toBeLessThan(0.05);
      for (const mao of pes.slice(0, 2)) expect(mao.y, onde).toBeGreaterThan(0.12);
    }
  });

  it.each([['subindo', 0.4, 0], ['descendo', -0.4, 0], ['de lado', 0, 0.45], ['na diagonal', 0.3, -0.3]] as const)('na encosta, %s, também', (_n, ix, iz) => {
    const p0: Solo = (x, z) => x * Math.tan(ix) + z * Math.tan(iz);
    for (const alto of [0.8, 0.9, ...NO_ALTO]) for (const d of [0.4, 1.3]) {
      const p = palco(p0), f = p.fruta(d, 0, alto), { boca, pes } = come(p, f), onde = `${alto} ${d}`;
      expect(boca.distanceTo(f.onde), onde).toBeLessThan(0.25);
      const { x, y } = p.m.corpo.pos;
      for (const pe of pes.slice(2)) expect(Math.abs(pe.y - p0(pe.x - 200 / PX, pe.z - 640 / PX)), `${onde} ${x} ${y}`).toBeLessThan(0.08);
    }
  });

  /** O maior passo da boca e dos pés de trás de um quadro ao outro (m). */
  function saltos(p: ReturnType<typeof palco>, quadros: number, antes = p.quadro()) {
    let boca = 0, pe = 0;
    for (let k = 0; k < quadros; k++) {
      const a = p.quadro();
      boca = Math.max(boca, a.boca.distanceTo(antes.boca));
      pe = Math.max(pe, ...[2, 3].map((i) => a.pes[i].distanceTo(antes.pes[i])));
      antes = a;
    }
    return { boca, pe };
  }

  it('sobe e desce sem salto, e solta no meio volta à pose de antes', () => {
    for (const ate of [3, 8, 14, 20, 40]) {
      const p = palco(), f = p.fruta(bocaNo(COMER, { noAlto: 1.25 }), 0, 1.25);
      p.parada();
      p.m.comandos.interagir('comer', f.alvo);
      const sobe = saltos(p, ate);
      expect(p.m.corpo.erguida).toBeGreaterThan(0);
      p.m.comandos.desistir();
      const desce = saltos(p, 60);
      for (const s of [sobe, desce]) { expect(s.boca, `${ate}`).toBeLessThan(0.11); expect(s.pe, `${ate}`).toBeLessThan(0.02); }
      expect([p.m.corpo.erguida, p.m.corpo.fazendo(), p.m.eventos.includes('fez:comer')]).toEqual([0, null, ate === 40 && p.m.eventos.includes('fez:comer')]);
      const q = palco(), nova = q.parada(), fim = p.quadro();
      expect(fim.boca.y).toBeCloseTo(nova.boca.y, 1);
      for (let i = 0; i < 4; i++) expect(fim.pes[i].y).toBeLessThan(0.05);
    }
  });

  it('de uma fruta do alto a outra ao lado, e dela a uma do chão, a boca não salta', () => {
    const p = palco(), perto = bocaNo(COMER, { noAlto: 1.2 });
    come(p, p.fruta(perto, 0, 1.2));
    p.m.quadro(3);
    p.m.comandos.interagir('comer', p.fruta(perto + 0.05, 0.1, 1.1).alvo);
    expect(p.m.corpo.erguida).toBe(1);
    expect(saltos(p, 30).boca).toBeLessThan(0.11);
    p.m.comandos.interagir('comer', { ...v2(p.m.corpo.pos.x + COMER.boca_m * PX, p.m.corpo.pos.y), alto: 0.3 });
    expect(saltos(p, 40).boca).toBeLessThan(0.13);
    expect(p.m.corpo.erguida).toBe(0);
  });

  it('o anel só enche com ela erguida, e ela só anda com as quatro patas no chão', () => {
    const p = palco(), { corpo } = p.m;
    p.m.comandos.interagir('comer', p.fruta(1.2, 0, 1.2).alvo);
    let andou = 0;
    for (let k = 0; k < 200 && !p.m.eventos.includes('fez:comer'); k++) {
      const { x } = corpo.pos, erguida = corpo.erguida;
      p.m.quadro();
      if (corpo.pos.x !== x) { andou++; expect(erguida).toBe(0); }
      if (corpo.fazendo()?.quanto) expect(corpo.erguida).toBe(1);
    }
    expect(andou).toBeGreaterThan(5);
    expect(p.m.eventos).toContain('fez:comer');
  });

  it('andar, pular ou levar golpe a põe no chão logo', () => {
    for (const corta of [(m: Mesa) => void m.comandos.dirigir(v2(-1, 0), 'livre'), (m: Mesa) => void m.comandos.pular(), (m: Mesa) => void m.corpo.levarGolpe(v2(-1, 0), 20, 0.3)]) {
      const { m, fruta } = palco();
      m.comandos.interagir('comer', fruta(bocaNo(COMER, { noAlto: 1.2 }), 0, 1.2).alvo);
      m.rodar(ALTO.sobe_s + 0.1);
      expect(m.corpo.erguida).toBe(1);
      corta(m);
      m.rodar(ALTO.desce_s + 0.05);
      expect([m.corpo.erguida, m.eventos.includes('fez:comer')]).toEqual([0, false]);
    }
  });

  it('sem lugar para recuar até ficar embaixo dela, não oferece; da pedra da travessia, só a que já está à distância', () => {
    const alvo = (m: Mesa, d: number) => ({ ...v2(m.corpo.pos.x + d * PX, m.corpo.pos.y), noAlto: COMER.alto_m + 0.05 });
    const m = new Mesa(), { x, y } = m.corpo.pos, p = v2(x - 0.5 * PX, y);
    expect(m.comandos.alcanca('comer', alvo(m, 0))).toBe(true);
    colisoresDe(m.mundo).definir('flora', [{ tipo: 'arvore', a: p, b: p, raio: 0.25 * PX, altura: 5 }]);
    expect(m.comandos.alcanca('comer', alvo(m, 0))).toBe(false);
    expect(m.comandos.alcanca('comer', alvo(m, 0.4))).toBe(true);
    const n = new Mesa(), ao = (d: number) => v2(x + d * PX, y);
    colisoresDe(n.mundo).definir('flora', [{ tipo: 'travessia', a: ao(-1.5), b: ao(3), passos: [ao(0), ao(1.4)], raio: 0.5 * PX, altura: 0.3, ponte: true }]);
    n.quadro(2);
    expect(n.corpo._naPonte).not.toBeNull();
    expect([0, 0.4, 1].map((d) => n.comandos.alcanca('comer', alvo(n, d)))).toEqual([false, true, false]);
  });
});
