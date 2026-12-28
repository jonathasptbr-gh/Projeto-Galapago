import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gerarJanela } from '../src/sim/mapa/janela';
import { MONTANHA, primeiraMontanha, somaDaMontanha } from '../src/sim/mapa/montanha';
import { caminhoEm, caminhosDaMontanha, chaoDoMiolo, encostaDePedra } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO, aguaFixaEm } from '../src/sim/mapa/relevo';
import { acessosAoCume, pesDasTrilhas, pontasSoltas } from '../src/sim/mapa/trilhas_montanha';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { pelaRede, redeDasTrilhas } from './apoio/rede_trilhas';

/**
 * R49: as trilhas da montanha são uma trama, não três espirais. Que cada uma
 * se anda inteira e que de todo lugar se volta, em `ma4_volta`; que onde se
 * cruzam a altura é a mesma, em `ma4_cruzamentos`.
 */
beforeAll(() => { MONTANHA.ligada = true; });
afterAll(() => { MONTANHA.ligada = false; });

const SEMENTES = [7, 107, 42, 2, 262301052, 5, 6, 29, 103, 12];
const acessos = new Map<number, number>(), becos = new Map<number, number>();

describe.each(SEMENTES)('semente %i', (s) => {
  it('é uma rede só: de cada saída do pé se chega ao cume, com escolha no caminho e por mais de um lado', () => {
    const rede = redeDasTrilhas(s), { pontos, vizinhos, cume, pes } = rede, { dist, veio } = pelaRede(rede, cume);
    expect(pes.length).toBeGreaterThanOrEqual(4);
    expect(dist.every(Number.isFinite), 'tudo ligado').toBe(true);
    // Uma bifurcação: o ponto de onde saem três ou mais; as que se amontoam (< 8 u) contam uma.
    const bocas = (l: number[]): number => l.filter((i) => vizinhos[i].length > 2).reduce<number[]>((o, i) => (o.some((j) => Math.hypot(pontos[i].x - pontos[j].x, pontos[i].z - pontos[j].z) < 8) ? o : [...o, i]), []).length;
    for (const pe of pes) {
      // A trote (3,4 u/s), do atalho mais curto à volta mais longa: de 1,5 a 5 min.
      expect(dist[pe]).toBeGreaterThan(310);
      expect(dist[pe]).toBeLessThan(1030);
      const rota: number[] = [];
      for (let i = pe; i >= 0; i = veio[i]) rota.push(i);
      expect(bocas(rota), `escolhas da saída ${pe}`).toBeGreaterThanOrEqual(3);
    }
    // Fechado o meio da subida mais curta, chega-se por outra até a última perna, a do cume.
    const curta = [...pes].sort((a, b) => dist[a] - dist[b])[0], meio: number[] = [];
    for (let i = curta; i >= 0; i = veio[i]) if (dist[i] > 0.4 * dist[curta] && dist[i] < 0.8 * dist[curta]) meio.push(i);
    const aberto = pelaRede(rede, cume, (i) => !meio.some((j) => Math.hypot(pontos[i].x - pontos[j].x, pontos[i].z - pontos[j].z) < 2)).dist;
    expect(pes.some((p) => Number.isFinite(aberto[p])), 'outra subida').toBe(true);
  });

  it('ao cume se chega por uma a três trilhas, e há no máximo uma sem saída', () => {
    const m = primeiraMontanha(s), trilhas = caminhosDaMontanha(s, LONGE_DO_RELEVO);
    let cruza = 0;
    for (const { x, z } of trilhas) for (let i = 1; i < x.length; i++) if ((Math.hypot(x[i] - m.x, z[i] - m.z) < 7) !== (Math.hypot(x[i - 1] - m.x, z[i - 1] - m.z) < 7)) cruza++;
    expect(cruza).toBeGreaterThanOrEqual(1);
    expect(cruza).toBeLessThanOrEqual(3);
    acessos.set(s, cruza);
    const soltas = pontasSoltas(trilhas, s).length;
    expect(soltas).toBeLessThanOrEqual(1);
    becos.set(s, soltas);
  });

  it('atravessa rios, e a trilha entra na água na altura dela', () => {
    let travessias = 0, vao = 0;
    for (const c of caminhosDaMontanha(s, LONGE_DO_RELEVO)) for (let i = 0, molhado = false; i < c.x.length; i++) {
      const a = aguaFixaEm(c.x[i], c.z[i], s);
      if (a) { if (!molhado) travessias++; vao = Math.max(vao, c.h[i] - Math.max(a.nivel, LONGE_DO_RELEVO.chao(c.x[i], c.z[i], s))); }
      molhado = !!a;
    }
    expect(travessias).toBeGreaterThanOrEqual(1);
    expect(vao).toBeLessThan(0.6);
  });

  it('as saídas ficam em volta da montanha, e não de um lado', () => {
    const m = primeiraMontanha(s), rumos = pesDasTrilhas(caminhosDaMontanha(s, LONGE_DO_RELEVO), s).map((p) => Math.atan2(p.z - m.z, p.x - m.x)).sort((a, b) => a - b);
    expect(Math.max(...rumos.map((a, i) => (i ? a - rumos[i - 1] : a - rumos[rumos.length - 1] + 2 * Math.PI)))).toBeLessThan(Math.PI);
  });
});

// Nestas, a trilha cruzava a ponta de um lago fundo, passava por vau colado numa queda, tinha o cume em dois níveis ou acabava rente à ponta de outra.
describe.each([33, 75, 92, 104, 112, 122, 42, 7])('semente %i', (s) => {
  it('o vau é raso e longe das quedas, ao lado delas a trilha não vira aterro, e o cume tem um nível só', () => {
    const m = primeiraMontanha(s), noCume: number[] = [];
    let fundo = 0, foge = 0, queda = Infinity;
    for (const { x, z, h } of caminhosDaMontanha(s, LONGE_DO_RELEVO)) for (let i = 0; i < x.length; i++) {
      if (Math.hypot(x[i] - m.x, z[i] - m.z) < 1) noCume.push(h[i]);
      const nivel = LONGE_DO_RELEVO.nivel(x[i], z[i], s);
      if (nivel !== null) fundo = Math.max(fundo, nivel - LONGE_DO_RELEVO.chao(x[i], z[i], s));
      for (const { linha: [[a, b]], topo } of LONGE_DO_RELEVO.quedas(x[i] - 9, z[i] - 9, x[i] + 9, z[i] + 9, s)) {
        const d = Math.hypot(a - x[i], b - z[i]);
        if (d < 9) foge = Math.max(foge, Math.abs(h[i] - topo));
        if (nivel !== null) queda = Math.min(queda, d);
      }
    }
    expect(fundo).toBeLessThan(0.9);
    expect(queda).toBeGreaterThan(5);
    expect(foge).toBeLessThan(3.5);
    expect(Math.max(...noCume) - Math.min(...noCume)).toBeLessThan(0.1);
  });

  it('a trilha que acaba no meio da encosta é no máximo uma', () => {
    const m = primeiraMontanha(s), trilhas = caminhosDaMontanha(s, LONGE_DO_RELEVO);
    let becos = 0;
    trilhas.forEach((c, k) => { for (const de of [0, c.x.length - 1]) {
      if (Math.hypot(c.x[de] - m.x, c.z[de] - m.z) < 1 || somaDaMontanha(c.x[de], c.z[de], s) < 7) continue;
      // Da ponta até outra trilha ao lado, por esta: a menos de 10 u é só o terreiro dela.
      let anda = 0;
      for (let i = de; c.x[i] !== undefined && !trilhas.some((o, q) => q !== k && o.x.some((x, j) => Math.hypot(x - c.x[i], o.z[j] - c.z[i]) < 3)); i += de ? -1 : 1) anda += 2;
      if (anda >= 10) becos++;
    } });
    expect(becos).toBeLessThanOrEqual(1);
  });
});

const NO = 0.5;
const LADOS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
/** A menos disto (u) da água a trilha não faz parede de rocha; mais longe, a parede ao lado dela é desenho. */
const SEM_PAREDE = 8;
/** Os nós da treliça a até `raio` (u) da trilha e a menos de `agua` (u) da água: a altura com a trilha e sem ela, e se ali cabe parede de rocha. */
function juntoDaAgua(s: number, raio = 11, agua = 16) {
  const nos = new Map<string, { i: number; j: number; com: number; sem: number; rocha: boolean; nivel: number | null }>(), vistos = new Set<number>(), n = raio / NO, em = (i: number, j: number) => nos.get(`${i},${j}`);
  for (const c of caminhosDaMontanha(s, LONGE_DO_RELEVO)) for (let k = 0; k < c.x.length; k++) if (LONGE_DO_RELEVO(c.x[k], c.z[k], 20, s) < 20) for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
    const i = Math.round(c.x[k] / NO) + a, j = Math.round(c.z[k] / NO) + b, x = i * NO, z = j * NO;
    if (a * a + b * b > n * n || vistos.has(i * 1e6 + j)) continue;
    vistos.add(i * 1e6 + j);
    if (LONGE_DO_RELEVO(x, z, agua, s) >= agua) continue;
    nos.set(`${i},${j}`, { i, j, com: chaoDoMiolo(x, z, s, LONGE_DO_RELEVO), sem: LONGE_DO_RELEVO.chao(x, z, s), rocha: LONGE_DO_RELEVO(x, z, SEM_PAREDE, s) >= SEM_PAREDE && encostaDePedra(x, z, s, LONGE_DO_RELEVO) > 0.05, nivel: LONGE_DO_RELEVO.nivel(x, z, s) });
  }
  return { nos: [...nos.values()], em };
}

/*
 * O chão junto da água, contra o mesmo terreno sem trilha. Os defeitos que já houve ali, cada um nas sementes dele: o desnível da trilha
 * ligado e desligado numa faixa de poucos u perto da água (33, 120), a altura que trocava no meio de duas trilhas (27, 112)
 * e a escada de pedra que nascia inteira (40, 172).
 */
describe.each([33, 120, 27, 112, 40, 172])('semente %i', (s) => {
  it('a trilha não seca, não cava nem aterra a margem, e não faz muro nem degrau', () => {
    const { nos, em } = juntoDaAgua(s), ruins: string[] = [];
    let molhados = 0, margem = 0, pares = 0;
    const erro = (o: string, i: number, j: number, quanto: number): void => { ruins.push(`${o} ${i * NO},${j * NO}: ${quanto.toFixed(2)}`); };
    for (const { i, j, com, sem, rocha, nivel } of nos) {
      if (nivel !== null) {
        molhados++;
        if (Math.abs(com - sem) > 1e-4) erro('leito', i, j, com - sem);
        for (const [a, b] of LADOS) {
          const o = em(i + a, j + b);
          if (!o || o.nivel !== null || o.rocha) continue;
          margem++;
          if (o.com - o.sem > 0.25 || o.com < Math.min(o.sem, nivel) - 0.05) erro('margem', o.i, o.j, o.com - o.sem);
        }
      }
      if (rocha) continue;
      for (const [a, b] of LADOS.slice(0, 2)) {
        // Em 2 u, onde o terreno desce menos de 45°, talude de mais de 68° já é muro (a falésia do jogo começa em 70°).
        const l = em(i + 4 * a, j + 4 * b);
        if (l && !l.rocha && Math.abs(l.com - com) > 5 && Math.abs(l.sem - sem) < 2) erro('talude', i, j, l.com - com);
        const o = em(i + a, j + b);
        if (!o || o.rocha) continue;
        pares++;
        const passo = Math.abs(o.com - com);
        if (passo < 1) continue;
        // O maior degrau do terreno a até 1 u dali.
        let dele = 0;
        for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) for (const [c, d] of LADOS) dele = Math.max(dele, Math.abs((em(i + u, j + v)?.sem ?? NaN) - (em(i + u + c, j + v + d)?.sem ?? NaN)) || 0);
        if (passo - dele > 1.25) erro('degrau', i, j, passo - dele);
      }
    }
    expect(molhados).toBeGreaterThan(1000);
    expect(margem).toBeGreaterThan(300);
    expect(pares).toBeGreaterThan(20_000);
    expect(ruins).toEqual([]);
  });

  it('perto da água o leito da trilha segue na altura dela e se sobe a pé', () => {
    let perto = 0, fora = 0, ingreme = 0;
    for (const { x, z, h } of caminhosDaMontanha(s, LONGE_DO_RELEVO)) for (let i = 0; i < x.length; i++) {
      if (LONGE_DO_RELEVO(x[i], z[i], 16, s) >= 16) continue;
      const y = (a: number, b: number): number => chaoDoMiolo(x[i] + a, z[i] + b, s, LONGE_DO_RELEVO);
      perto++;
      if (Math.abs(y(0, 0) - h[i]) > 0.5) fora++;
      ingreme = Math.max(ingreme, Math.hypot(y(NO, 0) - y(-NO, 0), y(0, NO) - y(0, -NO)));
    }
    // Só não chega à altura dela onde passaria em vala ou aterro fundo ao lado da água.
    expect(perto).toBeGreaterThan(200);
    expect(fora / perto).toBeLessThan(0.05);
    expect(ingreme).toBeLessThan(1.5);
  });
});

it.each([42, 7, 20261130, 4001])('semente %i: a mata do pé vai até a trilha, e nenhuma árvore nasce nela', (s) => {
  const { x: cx, z: cz } = primeiraMontanha(s);
  let nela = 0, aoLado = 0;
  // As trilhas perto das saídas, onde há mata; com a densidade cheia, cinco vezes a do jogo.
  for (const pe of pesDasTrilhas(caminhosDaMontanha(s, LONGE_DO_RELEVO), s).slice(0, 2)) {
    const x0 = 16 * Math.round((pe.x + 0.12 * (cx - pe.x) - 40) / 16), z0 = 16 * Math.round((pe.z + 0.12 * (cz - pe.z) - 40) / 16);
    for (const a of gerarVegetacao(gerarJanela(x0, z0, s), s).arvores) {
      const { beira } = caminhoEm(a.x, a.z, s, LONGE_DO_RELEVO);
      if (beira < 0) nela++; else if (beira < 4) aoLado++;
    }
  }
  expect(nela).toBe(0);
  expect(aoLado).toBeGreaterThan(20);
});

it('ao cume: uma trilha sempre, duas quase sempre, três de vez em quando', () => {
  const vezes = [0, 0, 0, 0];
  for (let s = 0; s < 2000; s++) vezes[acessosAoCume(s)]++;
  expect(vezes[0]).toBe(0);
  expect(vezes[2]).toBeGreaterThan(1.5 * vezes[1]);
  expect(vezes[1]).toBeGreaterThan(vezes[3]);
  expect(vezes[3]).toBeGreaterThan(200);
});

it('de montanha para montanha mudam os acessos ao cume, e a trilha sem saída é rara', () => {
  expect(new Set(acessos.values()).size).toBeGreaterThan(1);
  expect([...becos.values()].filter((n) => !n).length).toBeGreaterThanOrEqual(3);
});
