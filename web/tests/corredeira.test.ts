import { describe, expect, it } from 'vitest';
import { PEDRA_NA_CORREDEIRA, VERTICE_CORREDEIRA } from '../src/agua_corredeira';
import { atualizarFluidezAgua, luzAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { FORMA_PEDRA } from '../src/sim/agua_corte';
import { CORREDEIRA_INICIO, corredeira, fluxoDaCorredeira, obstaculosNaAgua, obstaculosNoCorte } from '../src/sim/agua_fluidez';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { baciasDescritasNaArea } from '../src/sim/mapa/hidrografia';
import { corredeiraDoCampo, laminaDoCampo, type LaminaAgua } from '../src/sim/mapa/margem_chunk';
import { MONTANHA, RAIO_MACICO, pesoDaMontanha, primeiraMontanha } from '../src/sim/mapa/montanha';
import { pedrasDaMontanha } from '../src/sim/mapa/pedras_montanha';
import { aguaFixaEm, baseJogo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { geometriaDaLamina } from '../src/terreno_relevo_view';
import { Glsl, trecho } from './apoio/glsl';
import { FONTE_MINIMO_AGUA, compilar } from './apoio/shader';

const SEMENTES = [2, 42, 7];

/** Os pontos dos rios do maciço em que a água é branca (`corredeira` > 0,4). */
function corredeirasDoMacico(s: number): { x: number; z: number }[] {
  MONTANHA.ligada = true;
  const m = primeiraMontanha(s), R = RAIO_MACICO, res: { x: number; z: number }[] = [];
  for (const b of baciasDescritasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, s, baseJogo)) for (const { fino } of b.rios) {
    for (let i = 0; i < fino.length; i += 2) {
      const x = fino[i], z = fino[i + 1];
      if (pesoDaMontanha(x, z, s) <= 0.5) continue;
      const a = aguaFixaEm(x, z, s);
      if (a?.tipo === 'rio' && corredeira(a.declive) > 0.4) res.push({ x, z });
    }
  }
  return res;
}
const guardadas = new Map<number, { x: number; z: number }[]>();
const corredeirasDe = (s: number): { x: number; z: number }[] => {
  if (!guardadas.has(s)) guardadas.set(s, corredeirasDoMacico(s));
  return guardadas.get(s)!;
};

/** Até `max` chunks com corredeira, com a lâmina de cada um. */
function laminas(s: number, max: number): { cx: number; cz: number; l: LaminaAgua }[] {
  const vistos = new Set<string>(), res: { cx: number; cz: number; l: LaminaAgua }[] = [];
  for (const p of corredeirasDe(s)) {
    const cx = Math.floor(p.x / TAMANHO_CHUNK), cz = Math.floor(p.z / TAMANHO_CHUNK), k = `${cx},${cz}`;
    if (vistos.has(k) || res.length >= max) continue;
    vistos.add(k);
    const l = laminaDoCampo(gerarChunkRelevo(cx, cz, s));
    if (l) res.push({ cx, cz, l });
  }
  return res;
}

describe('a corredeira na lâmina', () => {
  it.each(SEMENTES)('semente %i: há força onde o rio desce depressa, e nenhuma na água mansa', (s) => {
    let com = 0;
    for (const { l } of laminas(s, 6)) {
      if (!l.corredeira) continue;
      for (let i = 0; i < l.anel.length; i++) {
        const f = l.corredeira[i * 3 + 2];
        expect(f >= 0 && f <= 1).toBe(true);
        if (f <= 0) continue;
        const a = aguaFixaEm(l.pos[i * 3], l.pos[i * 3 + 2], s);
        // Os do corte da cachoeira não têm onda: a água que cai sai do nível liso.
        if (l.corte) expect(i).toBeLessThan(l.anel.length - l.corte.fracao.length);
        expect(a?.tipo).toBe('rio');
        expect(a!.declive).toBeGreaterThan(CORREDEIRA_INICIO);
        com++;
      }
    }
    expect(com).toBeGreaterThan(30);
  });

  it.each(SEMENTES)('semente %i: entre vértices vizinhos com força o lugar no rio não salta', (s) => {
    let medidos = 0;
    for (const { l } of laminas(s, 6)) {
      const c = l.corredeira;
      if (!c) continue;
      for (let k = 0; k < l.indices.length; k += 3) for (let e = 0; e < 3; e++) {
        const i = l.indices[k + e], j = l.indices[k + ((e + 1) % 3)];
        if (!(c[i * 3 + 2] > 0) && !(c[j * 3 + 2] > 0)) continue;
        const du = Math.hypot(c[i * 3] - c[j * 3], c[i * 3 + 1] - c[j * 3 + 1]);
        if (c[i * 3 + 2] > 0 && c[j * 3 + 2] > 0) expect(du).toBeLessThan(1.7);
        medidos++;
      }
    }
    expect(medidos).toBeGreaterThan(100);
  });

  it.each(SEMENTES)('semente %i: na emenda de dois chunks a corredeira é a mesma', (s) => {
    let medidos = 0;
    for (const { cx, cz, l } of laminas(s, 6)) for (const [dx, dz] of [[1, 0], [0, 1]]) {
      const v = laminaDoCampo(gerarChunkRelevo(cx + dx, cz + dz, s));
      if (!v) continue;
      const n = l.lado;
      for (let i = 0; i < n; i++) {
        const a = dx ? i * n + n - 1 : (n - 1) * n + i, b = dx ? i * n : i;
        const x = l.corredeira ? [...l.corredeira.subarray(a * 3, a * 3 + 3)] : [0, 0, 0];
        const y = v.corredeira ? [...v.corredeira.subarray(b * 3, b * 3 + 3)] : [0, 0, 0];
        if (x[2] > 0 || y[2] > 0) { expect(y).toEqual(x); medidos++; }
      }
    }
    expect(medidos).toBeGreaterThan(0);
  });

  it('onde dois rios se tocam a força some dos dois lados, e o vértice sem lugar herda o do vizinho, com força 0', () => {
    // Treliça de 6 × 3 (com halo de 1): um rio até x = 2, outro, com o lugar longe, até x = 4, e o seco.
    const nx = 5, nz = 2, lado = nx + 3, c = new Float32Array(lado * (nz + 3) * 3), fluxo = new Float32Array(lado * (nz + 3) * 4);
    for (let z = 0; z < nz + 3; z++) for (let x = 0; x < lado; x++) {
      const k = z * lado + x, wx = x - 1;
      fluxo.set([1, 0, 1, 1], k * 4);
      if (wx <= 4) c.set([(wx > 2 ? 40 : 0) + wx * 0.5, z * 0.5, 1], k * 3);
    }
    const res = corredeiraDoCampo(c, fluxo, nx, nz, 2)!, forca = Array.from({ length: nx + 1 }, (_, x) => res[(nx + 1 + x) * 3 + 2]);
    expect(forca).toEqual([1, 1, 0, 0, 1, 0]);
    expect(res[(nx + 1 + 5) * 3]).toBeCloseTo(42.5, 5);
    expect(corredeiraDoCampo(new Float32Array(c.length), fluxo, nx, nz, 2)).toBeUndefined();
  });

  it('no poço, no lago e na água sem lugar no rio não há onda', () => {
    const agua = { nivel: 0, tipo: 'rio' as const, direcao: { x: 1, y: 0 }, declive: 0.5 };
    const brava = { ao: 3, lado: 0.4, manso: 0 };
    const f = (a: object, corr = 1): number => fluxoDaCorredeira({ ...agua, brava, ...a } as never, corr)[2];
    expect(f({})).toBe(1);
    expect(f({ brava: { ...brava, manso: 1 } })).toBe(0);
    expect(f({ brava: undefined })).toBe(0);
    expect(f({ declive: CORREDEIRA_INICIO })).toBe(0);
    expect(f({}, 0)).toBe(0);
  });

  it('a lâmina sem corredeira não leva o atributo', () => {
    const { l } = laminas(2, 6).find((q) => q.l.corredeira)!;
    const nu = { ...l, corredeira: undefined };
    expect(geometriaDaLamina(l, null)?.getAttribute('corredeiraAgua')?.itemSize).toBe(3);
    expect(geometriaDaLamina(nu, null)?.getAttribute('corredeiraAgua')).toBeUndefined();
  });

  describe('nos rios bravos da montanha', () => {
    const PARTES = [0, 1, 2], feitas = new Map<string, { pontos: number; pedras: Map<string, boolean> }>();
    /** As pedras dentro da água num terço das corredeiras da semente, e se a água passa dos dois lados de cada uma. */
    const pedrasNaAgua = (s: number, parte: number): { pontos: number; pedras: Map<string, boolean> } => {
      const guardada = feitas.get(`${s},${parte}`);
      if (guardada) return guardada;
      const todas = corredeirasDe(s), pontos = todas.slice(Math.floor((parte * todas.length) / PARTES.length), Math.floor(((parte + 1) * todas.length) / PARTES.length));
      const pedras = new Map<string, boolean>();
      for (const p of pontos) {
        for (const q of pedrasDaMontanha(Math.floor(p.x) - 2, Math.floor(p.z) - 2, Math.floor(p.x) + 2, Math.floor(p.z) + 2, s, (x, z) => alturaJogoEm(x, z, s))) {
          const a = q.zona === 'agua' && q.forma !== 'passo' ? aguaFixaEm(q.x, q.z, s) : null;
          if (!a || corredeira(a.declive, a.tipo) <= 0.15 || pedras.has(`${q.x},${q.z}`)) continue;
          const passa = (e: number): boolean => [0.7, 0.9, 1.1].some((d) => aguaFixaEm(q.x - a.direcao.y * e * d * q.escala, q.z + a.direcao.x * e * d * q.escala, s) !== null);
          pedras.set(`${q.x},${q.z}`, passa(1) && passa(-1));
        }
      }
      const feita = { pontos: pontos.length, pedras };
      feitas.set(`${s},${parte}`, feita);
      return feita;
    };

    // A busca é longa: um caso por terço das corredeiras, e a regra, que soma as sementes, no último.
    it.each(SEMENTES.flatMap((s) => PARTES.map((parte) => [s, parte] as const)))('semente %i, parte %i: há corredeira onde procurar pedra', (s, parte) => {
      expect(pedrasNaAgua(s, parte).pontos).toBeGreaterThan(20);
    });

    // O limite maior é só para quando ele roda sozinho e faz a busca inteira.
    it('há pedra dentro da água, quase sempre com ela passando dos dois lados', () => {
      const pedras = SEMENTES.flatMap((s) => [...new Map(PARTES.flatMap((parte) => [...pedrasNaAgua(s, parte).pedras])).values()]);
      expect(pedras.length).toBeGreaterThanOrEqual(8);
      expect(pedras.filter(Boolean).length / pedras.length).toBeGreaterThan(0.8);
    }, 120_000);
  });
});

describe('a conta da corredeira no shader', () => {
  const { vertexShader: VERT, fragmentShader: FRAG } = compilar(materialAguaRasa(undefined, { fixa: true }), FONTE_MINIMO_AGUA);
  const g = new Glsl(trecho(FRAG, '#include <common>', '#include <color_fragment>'), ['BEIRA_VIVA']);

  it('a inclinação que o pixel ilumina é a da altura que o vértice sobe', () => {
    const onda = g.funcao<number[]>('bravaOnda'), pedra = g.funcao<number[]>('bravaPedra');
    const e = 0.01;
    let vivas = 0;
    for (let i = 0; i < 400; i++) {
      const u = (i * 0.377) % 13, v = ((i * 0.713) % 4) - 2, t = (i % 7) * 1.9;
      const casos: [(x: number, z: number) => number[]][] = [[(x, z) => onda([x, z], t)], [(x, z) => pedra([x, z], [6, 0, i % 2 ? 0.5 : 1.4], [0.6, 0.8])]];
      for (const [h] of casos) {
        const c = h(u, v), dx = (h(u + e, v)[0] - h(u - e, v)[0]) / (2 * e), dz = (h(u, v + e)[0] - h(u, v - e)[0]) / (2 * e);
        // Na pedra maior a inclinação é a de fora da borda: o vértice a esconde dentro da rocha.
        if (h === casos[1][0] && !(i % 2)) continue;
        // Na dobra da crista a altura faz bico: ali não há uma inclinação só.
        const vai = (h(u + e, v)[0] - c[0]) / e, vem = (c[0] - h(u - e, v)[0]) / e;
        const vaiZ = (h(u, v + e)[0] - c[0]) / e, vemZ = (c[0] - h(u, v - e)[0]) / e;
        if (Math.abs(vai - vem) > 0.08 || Math.abs(vaiZ - vemZ) > 0.08) continue;
        expect(Math.abs(dx - c[1])).toBeLessThan(0.05);
        expect(Math.abs(dz - c[2])).toBeLessThan(0.05);
        if (Math.hypot(dx, dz) > 0.1) vivas++;
      }
    }
    expect(vivas).toBeGreaterThan(100);
  });

  it('a pedra de verdade, na lista do quadro, levanta o vértice e inclina o pixel; o tronco não', () => {
    const base = `${trecho(FRAG, '#include <common>', '#include <color_fragment>')}
      uniform vec3 corredeiraAgua; uniform float margemAgua; uniform vec4 fluxoAgua;
      float sobe(vec2 p) { vec3 transformed = vec3(0.0); vec4 vAguaMundo = vec4(p.x, 0.0, p.y, 1.0);
        ${VERTICE_CORREDEIRA} return transformed.y; }
      vec3 pixel(vec2 dirF) { float brava = 1.0; float bravaBranco = 0.0; bravaInclina = vec2(0.0); int k = 0;
        ${PEDRA_NA_CORREDEIRA} return vec3(bravaInclina, bravaBranco); }`;
    const u = new Glsl(base, ['BEIRA_VIVA']), agua = { nivel: 0, tipo: 'rio', direcao: { x: 1, y: 0 }, declive: 0.3 };
    const vetores = (v: readonly { toArray(): number[] }[]): number[] => v.flatMap((q) => q.toArray());
    const mede = (tipo: string, malha: string, y = -0.3): { sobe: number; branco: number } => {
      const lista = obstaculosNoCorte(obstaculosNaAgua([{ tipo, malha, giro: 0.7, x: 5, z: 3, y, escala: [1, 1, 1] }], () => agua));
      expect(lista.length, malha).toBeGreaterThan(0);
      atualizarFluidezAgua({ chuva: 0, criatura: null, epicentros: [], obstaculos: lista.slice(0, 1) });
      const { x, y: z } = luzAgua.uAguaObstCirculo.value[0], raio = luzAgua.uAguaObstCirculo.value[0].z;
      u.por({
        uAguaObstSeg: vetores(luzAgua.uAguaObstSeg.value), uAguaObstCirculo: vetores(luzAgua.uAguaObstCirculo.value),
        uAguaObstN: 1, uAguaTempo: 2, corredeiraAgua: [1, 0, 1], margemAgua: 2, fluxoAgua: [1, 0, 1.4, 1], vAguaXZ: [x + 1.6 * raio, z],
      });
      const com = u.funcao<number>('sobe')([x - 0.8 * raio, z]), branco = u.funcao<number[]>('pixel')([1, 0])[2];
      u.por({ uAguaObstN: 0 });
      return { sobe: com - u.funcao<number>('sobe')([x - 0.8 * raio, z]), branco };
    };
    for (const malha of Object.keys(FORMA_PEDRA)) {
      const m = mede('rocha', `${malha}_0`);
      expect(m.sobe, malha).toBeGreaterThan(0.1);
      expect(m.branco, malha).toBeGreaterThan(0.3);
    }
    expect(mede('tronco_caido', 'Troncos_caidos_1', -0.05)).toEqual({ sobe: 0, branco: 0 });
    atualizarFluidezAgua({ chuva: 0, criatura: null, epicentros: [], obstaculos: [] });
  });

  it('a água sobe na cara da pedra, afunda atrás dela e some longe', () => {
    const pedra = g.funcao<number[]>('bravaPedra'), h = (x: number): number => pedra([x, 0], [0, 0, 0.6], [1, 0])[0];
    expect(h(-0.5)).toBeGreaterThan(0.15);
    // Menos que o que a pedra do meio da água passa dela (`FORA_DAGUA`): a onda não a esconde.
    for (let x = -2; x < 5; x += 0.05) expect(pedra([x, 0], [0, 0, 0.9], [1, 0])[0]).toBeLessThan(0.32);
    expect(h(1)).toBeLessThan(-0.1);
    expect(Math.abs(h(6))).toBeLessThan(0.001);
  });

  it('a onda morre antes da linha d\'água, e o vértice só sobe com a força', () => {
    const forca = g.funcao<number>('bravaForca');
    expect(forca(1, 0)).toBe(0);
    expect(forca(1, 1)).toBe(1);
    expect(forca(0, 1)).toBe(0);
    expect(VERT).toContain('bravaForca(corredeiraAgua.z, margemAgua)');
  });
});
