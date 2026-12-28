import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MONTANHA, primeiraMontanha, somaDaMontanha } from '../src/sim/mapa/montanha';
import { caminhoEm, caminhosDaMontanha, chaoDoMiolo } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO, aguaFixaEm } from '../src/sim/mapa/relevo';
import { acessosAoCume, pesDasTrilhas, pontasSoltas } from '../src/sim/mapa/trilhas_montanha';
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

  // A que cava pouco escapa daqui; a água sem margem quem acusa é o `m0_montanha_agua`.
  it('junto da água a trilha não aterra a margem', () => {
    const vistos = new Set<string>();
    let margem = 0, mexida = 0;
    for (const c of caminhosDaMontanha(s, LONGE_DO_RELEVO)) for (let i = 0; i < c.x.length; i++) if (LONGE_DO_RELEVO(c.x[i], c.z[i], 10, s) < 10) for (let a = -8; a <= 8; a++) for (let b = -8; b <= 8; b++) {
      const x = Math.round(c.x[i]) + a, z = Math.round(c.z[i]) + b, d = vistos.has(`${x},${z}`) ? 0 : LONGE_DO_RELEVO(x, z, 3, s);
      vistos.add(`${x},${z}`);
      if (d <= 0.1 || d > 2.5) continue;
      margem++;
      if (Math.abs(chaoDoMiolo(x, z, s, LONGE_DO_RELEVO) - LONGE_DO_RELEVO.chao(x, z, s)) > 1) mexida++;
    }
    expect(margem).toBeGreaterThan(200);
    expect(mexida / margem).toBeLessThan(0.02);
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

/** Os nós da treliça a até `raio` (u) de um trecho de trilha a menos de `agua` (u) dela, uma vez cada. */
function* juntoDaAgua(s: number, raio: number, agua = 14): Generator<readonly [number, number]> {
  const vistos = new Set<string>();
  for (const c of caminhosDaMontanha(s, LONGE_DO_RELEVO)) for (let i = 0; i < c.x.length; i++) if (LONGE_DO_RELEVO(c.x[i], c.z[i], agua, s) < agua) for (let a = -2 * raio; a <= 2 * raio; a++) for (let b = -2 * raio; b <= 2 * raio; b++) {
    const x = Math.round(2 * c.x[i] + a) / 2, z = Math.round(2 * c.z[i] + b) / 2, k = `${x},${z}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    yield [x, z];
  }
}

// A distância à água erra até uns 4 u nos lagos: nestas o aterro da trilha entrava neles.
it.each([1234, 5, 7, 99, 42, 44])('semente %i: a trilha não seca o fundo do rio nem do lago', (s) => {
  let molhados = 0;
  const secos: string[] = [];
  for (const [x, z] of juntoDaAgua(s, 5)) {
    const nivel = LONGE_DO_RELEVO.nivel(x, z, s);
    if (nivel === null || LONGE_DO_RELEVO.chao(x, z, s) > nivel - 0.05) continue;
    molhados++;
    if (chaoDoMiolo(x, z, s, LONGE_DO_RELEVO) > nivel) secos.push(`${x},${z}`);
  }
  expect(molhados).toBeGreaterThan(300);
  expect(secos).toEqual([]);
});

// A distância à água erra e salta: por ela o aterro da trilha acabava a prumo na beira, de 1,4 a 5,3 u nestas.
it.each([44, 42, 6, 65])('semente %i: a trilha não ergue muro na beira da água', (s) => {
  let beiras = 0, pior = 0, onde = '';
  for (const [x, z] of juntoDaAgua(s, 5)) {
    if (LONGE_DO_RELEVO.nivel(x, z, s) !== null) continue;
    for (const [u, v] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
      const nivel = LONGE_DO_RELEVO.nivel(x + u, z + v, s);
      if (nivel === null) continue;
      beiras++;
      const muro = chaoDoMiolo(x, z, s, LONGE_DO_RELEVO) - Math.max(nivel, LONGE_DO_RELEVO.chao(x, z, s));
      if (muro > pior) { pior = muro; onde = `${x},${z}`; }
    }
  }
  expect(beiras).toBeGreaterThan(200);
  expect(pior, onde).toBeLessThan(0.8);
});

// A rampa do aterro acabava de uma vez onde a procura da lâmina acaba: na 22, 3 u no meio da trilha.
it.each([22, 5, 6, 42])('semente %i: perto da água o leito da trilha não tem degrau', (s) => {
  let pares = 0, pior = 0, onde = '';
  for (const [x, z] of juntoDaAgua(s, 8, 20)) {
    const c = caminhoEm(x, z, s, LONGE_DO_RELEVO);
    // Longe da água não há rampa, e entre duas trilhas de níveis diferentes há rocha.
    if (c.beira >= -0.3 || LONGE_DO_RELEVO(x, z, 16, s) >= 16) continue;
    for (const [u, v] of [[0.5, 0], [0, 0.5]]) {
      const d = caminhoEm(x + u, z + v, s, LONGE_DO_RELEVO);
      if (d.beira >= -0.3) continue;
      pares++;
      const sobe = (f: typeof chaoDoMiolo): number => Math.abs(f(x + u, z + v, s, LONGE_DO_RELEVO) - f(x, z, s, LONGE_DO_RELEVO));
      const degrau = sobe(chaoDoMiolo) - sobe(LONGE_DO_RELEVO.chao) - Math.abs(d.h - c.h);
      if (degrau > pior) { pior = degrau; onde = `${x},${z}`; }
    }
  }
  expect(pares).toBeGreaterThan(10_000);
  expect(pior, onde).toBeLessThan(1.3);
});

// Medida pelo contorno da lâmina, que acaba na caixa do rio, a trilha saltava com ele: de 4 a 8 saltos nestas.
it.each([42, 11, 12])('semente %i: junto da água o chão em volta da trilha não salta', (s) => {
  const chao = LONGE_DO_RELEVO.chao, saltos: string[] = [];
  let nos = 0;
  for (const [x, z] of juntoDaAgua(s, 8)) {
    const c = caminhoEm(x, z, s, LONGE_DO_RELEVO);
    if (c.beira > 7 || LONGE_DO_RELEVO(x, z, 10, s) >= 10 || LONGE_DO_RELEVO.nivel(x, z, s) !== null) continue;
    nos++;
    for (const [u, v] of [[0.5, 0], [0, 0.5]]) {
      // Entre duas trilhas de níveis diferentes há parede; no leito e na queda o próprio terreno desce.
      if (LONGE_DO_RELEVO.nivel(x + u, z + v, s) !== null || Math.abs(caminhoEm(x + u, z + v, s, LONGE_DO_RELEVO).h - c.h) > 0.5) continue;
      const sobe = (f: typeof chao): number[] => [-1, 0, 1].map((k) => Math.abs(f(x + (k + 1) * u, z + (k + 1) * v, s) - f(x + k * u, z + k * v, s)));
      const base = sobe(chao);
      if (Math.max(...base) > 0.5) continue;
      // O salto é um degrau só, com chão manso dos dois lados; a parede sobe por vários nós.
      const [antes, ali, depois] = sobe((a, b) => chaoDoMiolo(a, b, s, LONGE_DO_RELEVO));
      if (ali - antes - depois - base[1] > 1.3) saltos.push(`${x},${z}`);
    }
  }
  expect(nos).toBeGreaterThan(10_000);
  expect(saltos.length, saltos.join(' ')).toBeLessThanOrEqual(2);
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
