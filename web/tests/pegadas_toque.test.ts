/**
 * L14/B27: a pegada nasce onde e quando a pata do MODELO pousa. A regra pura
 * (`ToquePatas`) e o `Lobo.glb` de verdade andando quadro a quadro como no
 * jogo (`andarModelo`): passo, galope, curva, parada e quadros/clipe em
 * outras velocidades. O GLB é lido uma vez por arquivo; cada caso clona o
 * modelo (o mixer guarda estado).
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as clonarEsqueleto } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { describe, expect, it } from 'vitest';
import { andarModelo, trajetoReto, type QuadroTrajeto } from '../src/patas_lobo';
import {
  CLIPE_LOBO_GALOPE,
  CLIPE_LOBO_PASSO,
  MARCHA_LOBO_GALOPE,
  MARCHA_LOBO_PASSO,
  PADRAO_TOQUE,
  ToquePatas,
  type AmostraPata,
  type MarchaPatas,
  type PataNoChao,
} from '../src/sim/pegadas';
import { montarLobo } from '../src/world_gen';

const DT = 1 / 60;
const PASSO = CLIPE_LOBO_PASSO.velocidade;
const GALOPE = CLIPE_LOBO_GALOPE.velocidade;

let gltf: Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> | null = null;
async function lobo(escala = 1) {
  gltf ??= (async () => {
    const b = readFileSync(new URL('../public/models/Lobo.glb', import.meta.url));
    return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  })();
  const g = await gltf;
  const w = montarLobo(new THREE.Scene(), { scene: clonarEsqueleto(g.scene) as THREE.Group, animations: g.animations }, 0, 0, 0).wolf;
  // O jogo casa o clipe com a velocidade do corpo (`setMarcha`): `escala` faz isso aqui.
  const setMarcha = w.setMarcha;
  w.setMarcha = () => setMarcha(escala);
  return w;
}

/** As marcas de cada pata e o ponto do corpo quando ela pousou. */
async function andar(clipe: string, vel: number, ate: number, dt = DT, escala = 1) {
  const w = await lobo(escala);
  let corpo = { x: 0, z: 0 };
  const marcas: (PataNoChao & { cx: number })[] = [];
  const traj = (function* () {
    for (const q of trajetoReto(0, 0, ate, 0, clipe, vel * escala, dt, 1)) {
      corpo = q;
      yield q;
    }
  })();
  andarModelo(w, traj, dt, 0, (p) => marcas.push({ ...p, cx: corpo.x }));
  return { w, marcas };
}

const media = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

/** Pata a pata: o intervalo entre marcas seguidas (só no trecho em marcha, sem a saída e a parada). */
function intervalos(marcas: { x: number; pata: number; cx: number }[], de: number, ate: number) {
  return [0, 1, 2, 3].map((i) => {
    const xs = marcas.filter((m) => m.pata === i && m.cx > de && m.cx < ate).map((m) => m.x);
    return xs.slice(1).map((x, k) => x - xs[k]);
  });
}

describe('L14 — ToquePatas: a marca nasce no pouso', () => {
  const apoio: [number, number, number, number] = [0.01, 0.01, 0.01, 0.01];
  /** Só a pata 0 anda e sobe; as outras ficam paradas no chão. */
  const quadro = (h: number, x: number, todas = false): AmostraPata[] =>
    [0, 1, 2, 3].map((i) => ({ x: i === 0 || todas ? x + i * 10 : i * 10, z: 0, h: i === 0 || todas ? h : 0.01 }));

  it('a pata que sobe e desce marca uma vez, no ponto do pouso; parada no chão, não remarca', () => {
    const t = new ToquePatas({ apoio });
    const saida: PataNoChao[] = [];
    // De pé (ainda não subiu): nada.
    for (let i = 0; i < 10; i++) saida.push(...t.amostrar(quadro(0.01, 0), DT, 0, 0.5));
    expect(saida).toEqual([]);
    // Sobe 3 cm e anda para a frente; pousa em x = 0,5 e fica.
    for (let i = 1; i <= 10; i++) saida.push(...t.amostrar(quadro(0.04, i * 0.05), DT, 0.875, 0.5));
    for (let i = 0; i < 30; i++) saida.push(...t.amostrar(quadro(0.012, 0.5), DT, 0.875, 0.5));
    expect(saida.length).toBe(1);
    expect(saida[0]).toMatchObject({ x: 0.5, z: 0, rumo: 0.5, pata: 0, tamanho: PADRAO_TOQUE.pata });
  });

  it('pouso ainda escorregando depressa não conta; a traseira marca menor', () => {
    const t = new ToquePatas({ apoio });
    const q = (h: number, x: number): AmostraPata[] => [0, 1, 2, 3].map((i) => ({ x: i === 2 ? x : i * 10, z: 0, h: i === 2 ? h : 0.01 }));
    t.amostrar(q(0.04, 0), DT, 1, 0);
    t.amostrar(q(0.04, 0.05), DT, 1, 0);
    // Baixa, mas a 3 u/s (bem mais que o corpo): ainda no balanço.
    expect(t.amostrar(q(0.01, 0.1), DT, 1, 0)).toEqual([]);
    const p = t.amostrar(q(0.01, 0.105), DT, 1, 0);
    expect(p.length).toBe(1);
    expect(p[0].pata).toBe(2);
    expect(p[0].tamanho).toBeLessThan(PADRAO_TOQUE.pata);
  });

  it('no ar não marca e pousa marcando; teleporte só ancora; a pata que se ajeita não remarca em cima', () => {
    const t = new ToquePatas({ apoio });
    t.amostrar(quadro(0.01, 0, true), DT, 0, 0);
    // Pulo: as patas ficam baixas em relação ao corpo, mas o corpo está no ar.
    expect(t.amostrar(quadro(0.01, 0.05, true), DT, 3, 0, false)).toEqual([]);
    expect(t.amostrar(quadro(0.01, 0.05, true), DT, 0, 0).map((p) => p.pata)).toEqual([0, 1, 2, 3]);
    // Ajeita 5 cm (menos que uma pata): sobe e desce sem marca nova.
    t.amostrar(quadro(0.03, 0.08), DT, 0, 0);
    t.amostrar(quadro(0.01, 0.1), DT, 0, 0);
    expect(t.amostrar(quadro(0.01, 0.1), DT, 0, 0)).toEqual([]);
    // Mais longe que uma pata, marca de novo.
    t.amostrar(quadro(0.03, 0.2), DT, 0, 0);
    t.amostrar(quadro(0.01, 0.22), DT, 0, 0);
    expect(t.amostrar(quadro(0.01, 0.22), DT, 0, 0).length).toBe(1);
    // Teleporte: não marca no salto.
    t.amostrar(quadro(0.03, 0.4), DT, 0, 0);
    expect(t.amostrar(quadro(0.01, 50), DT, 0, 0)).toEqual([]);
    expect(t.amostrar(quadro(0.01, 50), DT, 0, 0)).toEqual([]);
    expect(t.amostrar([], DT, 0, 0)).toEqual([]);
  });
});

describe('L14 — o Lobo.glb andando: as marcas debaixo das patas, no ritmo do clipe', () => {
  for (const [nome, clipe, vel, ciclo, reserva] of [
    ['passo', 'Walk', PASSO, CLIPE_LOBO_PASSO.ciclo, MARCHA_LOBO_PASSO],
    ['galope', 'Gallop', GALOPE, CLIPE_LOBO_GALOPE.ciclo, MARCHA_LOBO_GALOPE],
  ] as const) {
    it(`${nome}: cada pata marca uma vez por ciclo, uma passada (velocidade × ciclo) adiante, do seu lado`, async () => {
      const { marcas } = await andar(clipe, vel, 12);
      const passada = vel * ciclo;
      for (const iv of intervalos(marcas, 1.5, 11)) {
        expect(iv.length).toBeGreaterThanOrEqual(Math.floor(9.5 / passada) - 1);
        for (const d of iv) expect(Math.abs(d - passada)).toBeLessThan(0.04 * passada);
      }
      for (const m of marcas) {
        // Esquerda (par) de um lado, direita do outro, a poucos cm da linha.
        expect(Math.sign(m.z)).toBe(m.pata % 2 === 0 ? -1 : 1);
        expect(Math.abs(m.z)).toBeLessThan(0.1);
      }
      // A reserva (marcha sintética) bate com o modelo: o mesmo ponto à frente do corpo.
      const r = reserva as MarchaPatas;
      for (let i = 0; i < 4; i++) {
        const de = marcas.filter((m) => m.pata === i && m.cx > 1.5 && m.cx < 11);
        const ao = (r.adiante ?? 0) + (i < 2 ? r.eixo / 2 : -r.eixo / 2);
        expect(Math.abs(media(de.map((m) => m.x - m.cx)) - ao)).toBeLessThan(0.03);
        expect(Math.abs(media(de.map((m) => Math.abs(m.z))) - r.bitola)).toBeLessThan(0.025);
      }
    });
  }

  it('o mesmo passo e galope a 60, 30 e 20 quadros/s e com o clipe a 0,6× e 1,8×', async () => {
    for (const [clipe, vel, ate] of [['Walk', PASSO, 8], ['Gallop', GALOPE, 16]] as const) {
      const base = (await andar(clipe, vel, ate)).marcas.length;
      for (const fps of [30, 20]) expect(Math.abs((await andar(clipe, vel, ate, 1 / fps)).marcas.length - base)).toBeLessThanOrEqual(2);
      for (const esc of [0.6, 1.8]) {
        const { marcas } = await andar(clipe, vel, ate, DT, esc);
        // A passada não muda com o ritmo: o clipe anda junto com o corpo.
        expect(Math.abs(marcas.length - base)).toBeLessThanOrEqual(3);
      }
    }
  });

  it('curva: as patas de fora e as de dentro seguem cada uma o seu arco', async () => {
    const w = await lobo();
    const R = 2, volta = 1.5 * Math.PI;
    const n = Math.ceil((R * volta) / (PASSO * DT));
    const curva = (function* (): Generator<QuadroTrajeto> {
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * volta;
        yield { x: R * Math.sin(a), z: R - R * Math.cos(a), rumo: a, clipe: 'Walk', vel: PASSO };
      }
    })();
    const marcas = andarModelo(w, curva, DT, 0)!;
    expect(marcas.length).toBeGreaterThanOrEqual(36);
    for (let i = 0; i < 4; i++) {
      const raios = marcas.filter((m) => m.pata === i).slice(1).map((m) => Math.hypot(m.x, m.z - R));
      // Curva à esquerda (centro em +z): a esquerda é a de DENTRO.
      const r = media(raios);
      for (const x of raios) expect(Math.abs(x - r)).toBeLessThan(0.03);
      if (i % 2 === 0) expect(r).toBeLessThan(R + 0.15);
      expect(Math.abs(r - R)).toBeLessThan(0.2);
    }
    const esq = media(marcas.filter((m) => m.pata === 0).map((m) => Math.hypot(m.x, m.z - R)));
    const dir = media(marcas.filter((m) => m.pata === 1).map((m) => Math.hypot(m.x, m.z - R)));
    expect(Math.sign(esq - dir)).not.toBe(0);
  });

  it('parada: as patas assentam sem marca em cima de marca, e parado não marca mais', async () => {
    for (const [clipe, vel] of [['Walk', PASSO], ['Gallop', GALOPE]] as const) {
      const w = await lobo();
      let parado = 0;
      const depois: PataNoChao[] = [];
      const todas: PataNoChao[] = [];
      const traj = (function* () {
        for (const q of trajetoReto(0, 0, 5, 0, clipe, vel, DT, 3)) {
          if (q.vel === 0) parado += DT;
          yield q;
        }
      })();
      andarModelo(w, traj, DT, 0, (p) => {
        todas.push(p);
        if (parado > 0.8) depois.push(p);
      });
      expect(depois).toEqual([]);
      for (let i = 0; i < 4; i++) {
        const xs = todas.filter((m) => m.pata === i);
        for (let k = 1; k < xs.length; k++) expect(Math.hypot(xs[k].x - xs[k - 1].x, xs[k].z - xs[k - 1].z)).toBeGreaterThan(0.09);
      }
    }
  });
});
