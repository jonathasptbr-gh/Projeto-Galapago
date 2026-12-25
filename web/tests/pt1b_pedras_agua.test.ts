/** PT1b: a rocha partida na água, as pedras de travessia desalinhadas e as miúdas em volta. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { comporGiroY, comporInclinado, floraTipada, planejarFlora, resumoDaFlora, type ItemFlora } from '../src/sim/flora_plano';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { aguaDaPedra, grupoDePedras } from '../src/sim/mapa/grupo_pedras';
import { MONTANHA } from '../src/sim/mapa/montanha';
import { pedrasDaMontanha, type PedraDaMontanha } from '../src/sim/mapa/pedras_montanha';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { aguaFixaEm, beiraDoAltoDoRelevo } from '../src/sim/mapa/relevo';
import { RAIO_PASSO, VAO_PASSO, travessiasDaMontanha } from '../src/sim/mapa/travessias_montanha';
import { TOPO_PASSO, malhaPedra } from '../src/sim/pedra_malha';
import { MIUDA_UNICA, sementeDoLugar } from '../src/sim/pedra_unica';
import { distAoSegmento } from '../src/sim/rng';
import { floraDoJogo } from './apoio/flora';
import { janelaComVegetacao } from './apoio/janelas_flora';

/** Quantas vezes a divisa das rochas, que pede o plano da montanha inteira, foi lida. */
const divisa = vi.hoisted(() => ({ lida: 0 }));
vi.mock('../src/sim/mapa/paredoes', async (original) => {
  const m = await original<typeof import('../src/sim/mapa/paredoes')>();
  return { ...m, divisaDaMontanha: (...a: Parameters<typeof m.divisaDaMontanha>) => { divisa.lida++; return m.divisaDaMontanha(...a); } };
});

const SEMENTES = [42, 7, 99, 3, 11, 1234];
afterEach(() => { MONTANHA.ligada = false; });
const chaoDe = (s: number) => (x: number, z: number): number => alturaJogoEm(x, z, s);
const mediana = (l: number[]): number => [...l].sort((a, b) => a - b)[l.length >> 1];

describe('PT1b: as malhas', () => {
  it.each(['passo', 'quebrada', 'lavada', 'calhau'] as const)('%s: quatro desenhos por rocha, de proporção diferente, e a normal para fora', (forma) => {
    for (const rocha of [0, 1]) {
      const razoes: number[] = [];
      for (let d = 0; d < 4; d++) {
        const m = malhaPedra(forma, 2 * d + rocha);
        expect(m.tri).toBeLessThan(forma === 'calhau' ? 150 : 460);
        let x = 0, z = 0, torto = 0, todo = 0;
        for (let t = 0; t < m.v.length; t += 9) {
          const [a, b, c] = [0, 3, 6].map((k) => m.v.slice(t + k, t + k + 3)), n = m.n!.slice(t, t + 3), u = b.map((q, i) => q - a[i]), w = c.map((q, i) => q - a[i]);
          const p = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], area = Math.hypot(...p);
          expect(Math.hypot(...n)).toBeCloseTo(1, 5);
          todo += area;
          if (p[0] * n[0] + p[1] * n[1] + p[2] * n[2] > 0) torto += area;
          x = Math.max(x, ...[a, b, c].map((q) => Math.abs(q[0])));
          z = Math.max(z, ...[a, b, c].map((q) => Math.abs(q[2])));
        }
        expect(torto / todo).toBeLessThan(0.01);
        razoes.push(x / z);
      }
      expect(Math.max(...razoes) / Math.min(...razoes)).toBeGreaterThan(1.1);
    }
  });

  it('o topo do passo é chato e segura as patas em volta do centro', () => {
    for (let v = 0; v < 8; v++) {
      const m = malhaPedra('passo', v).v, borda = Array.from({ length: 24 }, (_, i) => {
        const c = Math.cos((i * Math.PI) / 12), q = Math.sin((i * Math.PI) / 12);
        let l = 0;
        for (let k = 0; k < m.length; k += 3) if (m[k + 1] > TOPO_PASSO - 0.07) l = Math.max(l, m[k] * c + m[k + 2] * q);
        return l;
      });
      expect(Math.min(...borda)).toBeGreaterThan(0.45);
      expect(mediana(borda) * 0.66).toBeGreaterThan(RAIO_PASSO * 0.85);
    }
  });
});

describe('PT1b: uma malha só por chunk', () => {
  it('a malha fundida é cada pedra no lugar dela, com a normal e a tinta, e o resto do plano segue nos grupos', () => {
    const item = (malha: string, x: number, extra = {}): ItemFlora => ({ tipo: 'rocha', malha, x, y: 2, z: 5, giro: 0.7, escala: [0.5, 0.8, 0.6], cor: 1, sombra: true, tinta: [3, 2.5, 1.6], ...extra });
    const itens = [item('Calhaus_3', 1), item('Lajes_0', 4, { tinta: undefined }), item('Quebradas_0', 9, { inclina: [0.2, 0.6, 0.8], tinta: [2, 2.5, 1.3] })];
    const f = floraTipada({ itens, arvores: 0, subBosque: 0, contagens: {} as never, malhas: [], triangulos: 0, frutos: [] }), p = f.pedras!;
    expect(f.grupos.map((g) => g.malha)).toEqual(['Lajes_0']);
    expect(p.quantas).toBe(2);
    let w = 0;
    for (const it of [itens[0], itens[2]]) {
      const { v, n } = malhaPedra(it.malha.startsWith('Calhaus') ? 'calhau' : 'quebrada', Number(it.malha.split('_')[1]), sementeDoLugar(it.x, it.z), Math.max(it.escala[0], it.escala[2]) < MIUDA_UNICA), m = new Float32Array(16);
      if (it.inclina) comporInclinado(m, 0, it.x, it.y, it.z, it.giro, ...it.inclina as [number, number, number], ...it.escala as [number, number, number]);
      else comporGiroY(m, 0, it.x, it.y, it.z, it.giro, ...it.escala as [number, number, number]);
      const M = new THREE.Matrix4().fromArray(m), N = new THREE.Matrix3().getNormalMatrix(M);
      for (let t = 0; t < v.length; t += 9) for (const k of [0, 6, 3]) {
        const o = p.indices[w++];
        const pos = new THREE.Vector3().fromArray(v, t + k).applyMatrix4(M), nor = new THREE.Vector3().fromArray(n!, t + k).applyMatrix3(N).normalize();
        expect(pos.distanceTo(new THREE.Vector3().fromArray(p.posicoes, 3 * o))).toBeLessThan(1e-4);
        expect(nor.distanceTo(new THREE.Vector3().fromArray(p.normais, 4 * o).divideScalar(127))).toBeLessThan(0.01);
        const [nivel, resto] = p.tintas.subarray(2 * o, 2 * o + 2), tipo = Math.floor(resto / 4);
        expect(tipo).toBe(it.tinta![0]);
        expect(nivel).toBeCloseTo(it.tinta![1], 5);
        expect(resto - 4 * tipo).toBeCloseTo(it.tinta![2], 5);
      }
    }
    const [ex, ey, ez, raio] = p.esfera, longe = Math.max(...Array.from(p.indices, (o) => new THREE.Vector3(ex, ey, ez).distanceTo(new THREE.Vector3().fromArray(p.posicoes, 3 * o))));
    expect(longe).toBeCloseTo(raio, 3);
    expect(w).toBe(p.indices.length);
    // Cada vértice uma vez por pedra: bem menos que três por triângulo.
    expect(p.posicoes.length / 3).toBeLessThan(0.7 * w);
  });
});

describe('PT1b: as travessias', () => {
  it.each(SEMENTES)('semente %i: as pedras saem do eixo, mudam de altura e de forma, e o vão segue dentro do pulo', (s) => {
    MONTANHA.ligada = true;
    const desvios: number[] = [];
    for (const t of travessiasDaMontanha(s)) {
      const [a, b] = t.margens, fila = t.pedras.map((p) => distAoSegmento(p.x, p.z, ...a, ...b));
      desvios.push(...fila);
      expect(new Set(t.pedras.map((p) => p.topo.toFixed(3))).size).toBe(t.pedras.length);
      const x = Math.floor(t.pedras[0].x), z = Math.floor(t.pedras[0].z), perto = pedrasDaMontanha(x - 12, z - 12, x + 12, z + 12, s, chaoDe(s));
      const dela = t.pedras.map((p) => perto.find((q) => q.forma === 'passo' && Math.hypot(q.x - p.x, q.z - p.z) < 0.01)!);
      for (const [i, p] of dela.entries()) if (i) {
        expect(p.desenho).not.toBe(dela[i - 1].desenho);
        expect(Math.hypot(p.x - dela[i - 1].x, p.z - dela[i - 1].z) - 2 * RAIO_PASSO).toBeLessThanOrEqual(VAO_PASSO + 1e-9);
      }
      // As miúdas: em volta, nunca no caminho dela, e abaixo do topo dos passos.
      // Um grupo na margem de onde se parte, outro numa das pedras.
      const em = (x0: number, z0: number): number => perto.filter((p) => p.zona === 'miuda' && Math.hypot(p.x - x0, p.z - z0) < 3.2).length;
      expect(em(...a)).toBeGreaterThanOrEqual(3);
      expect(Math.max(...t.pedras.map((p) => em(p.x, p.z)))).toBeGreaterThanOrEqual(3);
      const miudas = perto.filter((p) => p.zona === 'miuda' && distAoSegmento(p.x, p.z, ...a, ...b) < 2.4);
      expect(miudas.length).toBeGreaterThanOrEqual(5);
      for (const m of miudas) {
        expect(m.barra).toBe(false);
        expect(distAoSegmento(m.x, m.z, ...a, ...b)).toBeGreaterThan(0.8 + m.escala - 1e-9);
      }
    }
    expect(mediana(desvios)).toBeGreaterThan(0.08);
  });
});

/** As pedras em volta de cada travessia da montanha: rio, margem e, em algumas, o lago. */
function lugares(s: number): PedraDaMontanha[][] {
  return travessiasDaMontanha(s).slice(0, 8).map(({ pedras: [p] }) => {
    const x = Math.floor(p.x), z = Math.floor(p.z);
    return pedrasDaMontanha(x - 24, z - 24, x + 24, z + 24, s, chaoDe(s));
  });
}

describe('PT1b: as pedras soltas da água', () => {
  it.each([42, 7, 1])('semente %i: nenhuma lisa, cada uma diferente da vizinha, a do lago perto da margem e com miúdas', (s) => {
    MONTANHA.ligada = true;
    let pares = 0, iguais = 0, lago = 0, longe = 0, naAgua = 0;
    const declive: Record<string, number[]> = { quebrada: [], lavada: [] };
    /** Quantas têm a vizinha mais próxima, a até `ate` u, igual a ela. */
    const conta = (l: PedraDaMontanha[], ate: number): void => {
      for (const p of l) {
        const [v] = l.filter((q) => q !== p).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
        if (v && Math.hypot(v.x - p.x, v.z - p.z) < ate) { pares++; if (v.forma === p.forma && v.desenho === p.desenho && v.rocha === p.rocha) iguais++; }
      }
    };
    for (const l of lugares(s)) {
      const dela = l.filter((p) => p.zona === 'agua' || p.zona === 'margem');
      for (const p of dela) expect(['quebrada', 'lavada', 'calhau', 'passo']).toContain(p.forma);
      const grandes = dela.filter((p) => p.barra && p.forma !== 'passo');
      conta(grandes, 3);
      conta(dela.filter((p) => p.forma === 'calhau'), 1);
      const miudas = l.filter((p) => p.zona === 'miuda');
      for (const p of grandes) {
        if (p.zona !== 'agua') continue;
        naAgua++;
        declive[p.forma].push(aguaFixaEm(p.x, p.z, s)!.declive);
        expect(miudas.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 2.6).length).toBeGreaterThanOrEqual(3);
        if (beiraDoAltoDoRelevo(p.x, p.z, 1, s).parada > 0.5) { lago++; if (beiraDoAltoDoRelevo(p.x, p.z, 1, s).dist < -3.6) longe++; }
      }
    }
    expect(naAgua).toBeGreaterThan(3);
    expect(pares).toBeGreaterThan(20);
    expect(iguais / pares).toBeLessThan(0.05);
    // A quina comida é da corrente forte; no patamar entre as quedas (R48) a água não corre.
    const media = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
    if (declive.lavada.length && media(declive.lavada) + media(declive.quebrada) > 0) expect(media(declive.lavada)).toBeGreaterThan(media(declive.quebrada));
    expect(longe).toBeLessThanOrEqual(Math.max(1, 0.2 * lago));
  });

  it('o grupo tem de 3 a 8, quase todas rio acima, umas afloram e outras não', () => {
    MONTANHA.ligada = true;
    let acima = 0, total = 0, fora = 0;
    for (const s of SEMENTES) for (const t of travessiasDaMontanha(s)) {
      const p = t.pedras[0], agua = aguaFixaEm(p.x, p.z, s)!, chao = chaoDe(s);
      let q = 0;
      const g = grupoDePedras(p.x, p.z, 0.8, s, chao, (k) => ((Math.sin((k + 1) * 91.7 + p.x) * 43758.5) % 1 + 1) % 1);
      expect(g.length).toBeGreaterThanOrEqual(3);
      expect(g.length).toBeLessThanOrEqual(8);
      for (const m of g) {
        total++;
        if ((m.x - p.x) * agua.direcao.x + (m.z - p.z) * agua.direcao.y < 0) acima++;
        if (chao(m.x, m.z) - m.afunda + m.alto * m.escala > agua.nivel) q++;
      }
      fora += q;
    }
    expect(acima / total).toBeGreaterThan(0.65);
    expect(fora / total).toBeGreaterThan(0.25);
    expect(fora / total).toBeLessThan(0.95);
  });

  it.each([42, 7, 99])('semente %i: fora da montanha, a pedra média e a grande da beira são a rocha partida, molhada no nível da água', (s) => {
    let pares = 0, iguais = 0;
    const itens: ItemFlora[] = [], asset = resumoDaFlora(floraDoJogo());
    MONTANHA.ligada = true;
    divisa.lida = 0;
    for (const [x, z] of [[0, 0], [160, -80], [-160, 80]]) {
      const { mapa, veg } = janelaComVegetacao(s, x, z, DENSIDADE_ARVORES_JOGO);
      itens.push(...planejarFlora(mapa, veg, asset, { alturaChao: chaoDe(s) }).itens.filter((i) => i.tipo === 'rocha' && i.margem));
    }
    // Longe da montanha, o plano dela, que custa segundos, não é pedido.
    expect(divisa.lida).toBe(0);
    const partidas = itens.filter((i) => /^(Quebradas|Lavadas|Calhaus)_/.test(i.malha));
    expect(partidas.length).toBeGreaterThan(3);
    for (const i of itens) if (i.escala[0] >= 0.17) expect(partidas).toContain(i);
    const molhadas = partidas.filter((i) => i.tinta![2] > 1);
    // A cor é a da rocha da malha.
    for (const i of partidas) expect(i.tinta![0] - 2).toBe(Number(i.malha.split('_')[1]) % 2);
    expect(molhadas.length).toBeGreaterThan(0);
    // O limo vai na tinta, e a quina comida só na corrente forte.
    expect(mediana(molhadas.map((i) => i.tinta![2]))).toBeGreaterThan(1.4);
    for (const i of partidas) if (/^Lavadas/.test(i.malha)) expect(aguaDaPedra(i.x, i.z, i.escala[0], s)!.declive).toBeGreaterThan(0.01);
    const grandes = partidas.filter((i) => !i.malha.startsWith('Calhaus'));
    for (const i of grandes) {
      const [v] = grandes.filter((o) => o !== i).sort((a, b) => Math.hypot(a.x - i.x, a.z - i.z) - Math.hypot(b.x - i.x, b.z - i.z));
      if (v && Math.hypot(v.x - i.x, v.z - i.z) < 3) { pares++; if (v.malha === i.malha) iguais++; }
    }
    expect(iguais).toBeLessThanOrEqual(0.1 * pares);
    for (const i of molhadas) {
      expect(i.tinta![2]).toBeGreaterThan(1.2);
      expect(Math.abs(i.tinta![1] - i.y)).toBeLessThan(3);
    }
  });
});
