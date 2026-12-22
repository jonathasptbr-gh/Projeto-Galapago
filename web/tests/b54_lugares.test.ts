import { describe, expect, it } from 'vitest';
import cfg from '../../dados/mapa_testes.json';
import { beiraComReflexo } from '../src/sim/beira_reflexo';
import { type Colisor, type ColisorMundo, colisoresDaFlora, corridaContraArvore, distanciaAoEixo } from '../src/sim/contato';
import { planejarFlora } from '../src/sim/flora_plano';
import { aFrente, aVista, pontoAoLado, VISTA } from '../src/sim/lugar_a_vista';
import { ARVORES_A_VISTA, lugarNaMata, type LugarMata } from '../src/sim/mapa/lugares_mata';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { aguaComBordaEm, aguaFixaEm } from '../src/sim/mapa/relevo';
import { v2 } from '../src/sim/vec';
import { floraDoJogo } from './apoio/flora';
import { type JanelaDeTeste, JANELAS_4_SEMENTES, janelaComVegetacao } from './apoio/janelas_flora';

const JANELAS: JanelaDeTeste[] = [...JANELAS_4_SEMENTES, [5, 0, 0], [2024, 64, -64], [cfg.semente, -16, -112]];
const GIROS = [0, 0.9, 2.6, 4.4];
const seco = (x: number, z: number, s: number): boolean => aguaComBordaEm(x, z, s).borda < -0.3;
const guardados = new Map<string, ColisorMundo[]>();
/** O mesmo que o `chaoLivre` do main: no seco e fora de árvore, pedra e tronco. */
function livreEm(s: number, ox: number, oz: number): (x: number, z: number) => boolean {
  const { mapa, veg } = janelaComVegetacao(s, ox, oz, DENSIDADE_ARVORES_JOGO);
  const k = `${s},${ox},${oz}`;
  if (!guardados.has(k)) guardados.set(k, colisoresDaFlora(planejarFlora(mapa, veg, floraDoJogo()).itens));
  const caidos = guardados.get(k)!;
  return (x, z) => seco(x, z, s)
    && !veg.arvores.some((a) => Math.hypot(a.x - x, a.z - z) < 0.6 + 0.2)
    && !caidos.some((c) => distanciaAoEixo(v2(x, z), { ...c, a: v2(c.ax, c.az), b: v2(c.bx, c.bz) }) < c.raio + 0.2);
}
const aguaPerto = (x: number, z: number, s: number, tipo: 'rio' | 'lago', raio: number): boolean =>
  Array.from({ length: 16 }, (_, j) => (j / 8) * Math.PI).some((a) => [0.5, 1].some((f) => aguaFixaEm(x + Math.cos(a) * raio * f, z + Math.sin(a) * raio * f, s)?.tipo === tipo));

describe('B54 — os lugares do TELEPORTE têm à vista o que o nome diz', () => {
  it('a vista gira com a câmera', () => {
    expect(aVista({ x: 0, z: -VISTA.fundo + 1 }, 0, 0, 0)).toBe(true);
    expect(aVista({ x: VISTA.fundo - 1, z: 0 }, 0, 0, 0)).toBe(false);
    // A câmera em +x olha para −x: o que está em ±x fica no comprido da tela.
    expect(aVista({ x: -VISTA.fundo + 1, z: 0 }, 0, 0, Math.PI / 2)).toBe(true);
    expect(aVista({ x: 0, z: -VISTA.fundo + 1 }, 0, 0, Math.PI / 2)).toBe(false);
  });

  it('mata, beira de rio na mata e beira de lago: no seco, com árvore na tela, em várias sementes e giros', () => {
    const sementes: Record<LugarMata, Set<number>> = { meio: new Set(), beira: new Set(), lago: new Set() };
    for (const [s, ox, oz] of JANELAS) {
      const { mapa, veg } = janelaComVegetacao(s, ox, oz, DENSIDADE_ARVORES_JOGO);
      const livre = livreEm(s, ox, oz);
      for (const yaw of GIROS) for (const qual of ['meio', 'beira', 'lago'] as const) {
        const p = lugarNaMata(mapa, qual, ox + 40, oz + 40, veg.arvores, yaw, livre);
        if (!p) continue;
        sementes[qual].add(s);
        const onde = `${qual} ${s}: ${p.x},${p.z} giro ${yaw}`;
        expect(veg.arvores.filter((a) => aVista(a, p.x, p.z, yaw)).length, onde).toBeGreaterThanOrEqual(ARVORES_A_VISTA[qual]);
        expect(veg.arvores.some((a) => aVista(a, p.x, p.z, yaw) && aFrente(a, p.x, p.z, yaw)), onde).toBe(true);
        expect(livre(p.x, p.z), onde).toBe(true);
        if (qual !== 'meio') expect(aguaPerto(p.x, p.z, s, qual === 'lago' ? 'lago' : 'rio', 3.4), onde).toBe(true);
      }
    }
    for (const q of ['meio', 'beira', 'lago'] as const) expect(sementes[q].size, q).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it('o reflexo é de árvore na tela, do outro lado de um lago, e nunca de um rio', () => {
    let achados = 0;
    for (const [s, ox, oz] of JANELAS) {
      const { veg } = janelaComVegetacao(s, ox, oz, DENSIDADE_ARVORES_JOGO);
      const livre = livreEm(s, ox, oz);
      for (let k = 0; k < 24; k++) {
        const yaw = (k * Math.PI) / 12;
        const r = beiraComReflexo(veg.arvores, ox + 40, oz + 40, { x: Math.sin(yaw), z: Math.cos(yaw) },
          (x, z) => (seco(x, z, s) ? 0 : 1), (x, z) => aguaFixaEm(x, z, s)?.tipo === 'lago', livre);
        if (!r) continue;
        achados++;
        expect(aVista(r.arvore, r.lobo.x, r.lobo.z, yaw), `${s} giro ${yaw}`).toBe(true);
        expect(livre(r.lobo.x, r.lobo.z)).toBe(true);
        expect(aguaPerto(r.lobo.x, r.lobo.z, s, 'lago', 6), `${s} giro ${yaw}`).toBe(true);
      }
    }
    expect(achados).toBeGreaterThan(0);
  }, 60_000);

  it('salgueiros do mundo: os da margem também deixam um lugar livre e no seco a 3 m', () => {
    let naAgua = 0, achados = 0;
    for (const [s, ox, oz] of JANELAS) {
      const livre = livreEm(s, ox, oz);
      for (const a of janelaComVegetacao(s, ox, oz, DENSIDADE_ARVORES_JOGO).veg.arvores) {
        if (a.especie !== 'salgueiro' || a.especieF1) continue;
        if (!seco(a.x, a.z + 3, s)) naAgua++;
        const p = pontoAoLado(a, 3, 0, livre);
        if (!p) continue;
        achados++;
        expect(livre(p.x, p.z)).toBe(true);
      }
    }
    // O ponto fixo de antes caía na água em parte deles.
    expect(naAgua).toBeGreaterThan(0);
    expect(achados).toBeGreaterThan(10);
  }, 60_000);

  it('ao lado do alvo: no rumo pedido se estiver livre, senão no mais perto dele, ou nada', () => {
    const alvo = { x: 5, z: 5 };
    expect(pontoAoLado(alvo, 3, 0, () => true)).toEqual({ x: 5, z: 8 });
    // A água toma o lado da câmera: ela vai para o seco.
    const p = pontoAoLado(alvo, 3, 0, (_x, z) => z < 6)!;
    expect(p.z).toBeLessThan(6);
    expect(p.z).toBeGreaterThan(5);
    expect(Math.hypot(p.x - 5, p.z - 5)).toBeCloseTo(3);
    expect(pontoAoLado(alvo, 3, 0, () => false)).toBeNull();
  });

  it('CORRER CONTRA ÁRVORE não aceita corredor cortado por um tronco comprido', () => {
    const arvore: Colisor = { tipo: 'arvore', a: v2(0, 0), b: v2(0, 0), raio: 10, altura: 99 };
    // Quatro troncos de 12 m em volta dela, a 3,5 m: cortam todo corredor pelo meio, com as pontas longe.
    const P = 3.5 * 32, L = 6 * 32;
    const tronco = (ax: number, ay: number, bx: number, by: number): Colisor => ({ tipo: 'tronco', a: v2(ax, ay), b: v2(bx, by), raio: 5, altura: 0.3 });
    const cerca = [tronco(P, -L, P, L), tronco(-P, -L, -P, L), tronco(-L, P, L, P), tronco(-L, -P, L, -P)];
    expect(corridaContraArvore([arvore], v2(300, 0), 32, () => true)).not.toBeNull();
    expect(corridaContraArvore([arvore, ...cerca], v2(300, 0), 32, () => true)).toBeNull();
    // Um só: ela vem pelo outro lado.
    const r = corridaContraArvore([arvore, cerca[0]], v2(300, 0), 32, () => true)!;
    expect(r.de.x).toBeLessThan(P);
  });
});

describe('B54 — cada estação do MAPA DE TESTES confere com o nome', () => {
  const s = cfg.semente;
  const em = (id: string) => {
    const e = cfg.estacoes.find((q) => q.id === id)!;
    const ox = Math.floor((e.x - 32) / 16) * 16, oz = Math.floor((e.z - 32) / 16) * 16;
    const j = janelaComVegetacao(s, ox, oz, DENSIDADE_ARVORES_JOGO);
    return { e, ...j, livre: livreEm(s, ox, oz), naTela: j.veg.arvores.filter((a) => aVista(a, e.x, e.z, e.yaw)) };
  };

  it('nenhuma fica sem prova', () => {
    expect(cfg.estacoes.map((e) => e.id)).toEqual(['mata', 'campo', 'lago', 'salgueiro', 'rio']);
  });

  it('mata: o próprio LEVAR AO MEIO DA MATA fica ali', () => {
    const { e, mapa, veg, livre } = em('mata');
    expect(lugarNaMata(mapa, 'meio', e.x, e.z, veg.arvores, e.yaw, livre)).toEqual({ x: e.x, z: e.z });
  });

  it('campo: no seco e sem árvore na tela', () => {
    const { e, naTela, livre } = em('campo');
    expect(livre(e.x, e.z)).toBe(true);
    expect(naTela).toHaveLength(0);
  });

  it('lago com árvores: no seco, com a água do lago entre ela e uma árvore da tela', () => {
    const { e, veg, livre } = em('lago');
    const r = beiraComReflexo(veg.arvores, e.x, e.z, { x: Math.sin(e.yaw), z: Math.cos(e.yaw) },
      (x, z) => (seco(x, z, s) ? 0 : 1), (x, z) => aguaFixaEm(x, z, s)?.tipo === 'lago', livre)!;
    expect(Math.hypot(r.lobo.x - e.x, r.lobo.z - e.z)).toBeLessThan(0.2);
  });

  it('salgueiro: no seco, com um salgueiro a até 4 m', () => {
    const { e, naTela, livre } = em('salgueiro');
    expect(livre(e.x, e.z)).toBe(true);
    expect(Math.min(...naTela.filter((a) => a.especie === 'salgueiro' && !a.especieF1).map((a) => Math.hypot(a.x - e.x, a.z - e.z)))).toBeLessThan(4);
  });

  it('rio com pedra: no raso do rio, com uma pedra na água ao lado', () => {
    const { e, mapa, veg } = em('rio');
    const agua = aguaComBordaEm(e.x, e.z, s);
    expect(agua.agua?.tipo).toBe('rio');
    const pedras = colisoresDaFlora(planejarFlora(mapa, veg, floraDoJogo()).itens).filter((c) => c.tipo === 'pedra' && aguaComBordaEm(c.ax, c.az, s).borda > 0);
    expect(Math.min(...pedras.map((c) => Math.hypot(c.ax - e.x, c.az - e.z)))).toBeLessThan(3);
  });
});
