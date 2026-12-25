import { describe, expect, it } from 'vitest';
import { materialAguaRasa } from '../src/agua_relevo_view';
import { CORREDEIRA_INICIO, corredeira, fluxoDaCorredeira } from '../src/sim/agua_fluidez';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { baciasDescritasNaArea } from '../src/sim/mapa/hidrografia';
import { laminaDoCampo, type LaminaAgua } from '../src/sim/mapa/margem_chunk';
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

describe('R48: a corredeira na lâmina', () => {
  it.each(SEMENTES)('semente %i: há força onde o rio desce depressa, e nenhuma na água mansa', (s) => {
    let com = 0;
    for (const { l } of laminas(s, 6)) {
      if (!l.corredeira) continue;
      for (let i = 0; i < l.anel.length; i++) {
        const f = l.corredeira[i * 3 + 2];
        expect(f >= 0 && f <= 1).toBe(true);
        if (f <= 0) continue;
        const a = aguaFixaEm(l.pos[i * 3], l.pos[i * 3 + 2], s);
        // Os vértices do corte da cachoeira levam a água do vizinho.
        if (i < (l.corte ? l.anel.length - l.corte.fracao.length : l.anel.length)) {
          expect(a?.tipo).toBe('rio');
          expect(a!.declive).toBeGreaterThan(CORREDEIRA_INICIO);
        }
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

  it('nos rios bravos da montanha há pedra no meio, com a água dos dois lados', () => {
    let pedras = 0;
    for (const s of SEMENTES) {
      const vistas = new Set<string>();
      for (const p of corredeirasDe(s)) {
        for (const q of pedrasDaMontanha(Math.floor(p.x) - 2, Math.floor(p.z) - 2, Math.floor(p.x) + 2, Math.floor(p.z) + 2, s, (x, z) => alturaJogoEm(x, z, s))) {
          const a = q.zona === 'agua' && q.forma !== 'passo' ? aguaFixaEm(q.x, q.z, s) : null;
          if (a && corredeira(a.declive, a.tipo) > 0.15) vistas.add(`${q.x},${q.z}`);
        }
      }
      pedras += vistas.size;
    }
    expect(pedras).toBeGreaterThanOrEqual(8);
  });
});

describe('R48: a conta da corredeira no shader', () => {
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

  it('a água sobe na cara da pedra, afunda atrás dela e some longe', () => {
    const pedra = g.funcao<number[]>('bravaPedra'), h = (x: number): number => pedra([x, 0], [0, 0, 0.6], [1, 0])[0];
    expect(h(0)).toBeGreaterThan(0.2);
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
