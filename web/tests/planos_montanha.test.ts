import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * R47: os planos das montanhas chegam antes dela. O Worker é falso (um plano de verdade leva segundos); a malha é a
 * do jogo, e a regra vale em várias sementes.
 */
const feitos = vi.hoisted(() => ({ caminhos: new Set<string>(), travessias: new Set<string>() }));
const no = (m: { i: number; j: number }): string => `${m.i},${m.j}`;
vi.mock('../src/sim/mapa/montanha_pedra', async (original) => ({ ...(await original<object>()), temCaminhos: (_s: number, m: { i: number; j: number }) => feitos.caminhos.has(no(m)) }));
vi.mock('../src/sim/mapa/travessias_montanha', async (original) => ({ ...(await original<object>()), temTravessias: (_s: number, m: { i: number; j: number }) => feitos.travessias.has(no(m)) }));
vi.mock('../src/sim/mapa/formacoes_montanha', async (original) => ({
  ...(await original<object>()),
  receberFormas: (_s: number, f: FormasDaMontanha) => { feitos.caminhos.add(f.no.join()); if (f.travessias) feitos.travessias.add(f.no.join()); },
}));

import { ALCANCE, PRAZO_MS, PlanosDasMontanhas, parteDaGuarda } from '../src/planos_montanha';
import type { GuardaDoBoot, WorkerPreparo } from '../src/preparo_boot';
import type { FormasDaMontanha } from '../src/sim/mapa/formacoes_montanha';
import { MONTANHA, montanhasPorPerto, primeiraMontanha, type Macico } from '../src/sim/mapa/montanha';

const SEMENTES = [42, 7, 1234, 99, 2024];
const formas = (n: readonly number[], travessias = false): FormasDaMontanha => ({ no: [n[0], n[1]], plano: {}, formacoes: [], ...(travessias ? { travessias: [] } : {}) }) as unknown as FormasDaMontanha;

class WorkerFalso implements WorkerPreparo {
  recebidas: Array<Record<string, unknown>> = [];
  vivo = true;
  onmessage: WorkerPreparo['onmessage'] = null;
  onerror: WorkerPreparo['onerror'] = null;
  postMessage(m: unknown): void { this.recebidas.push(m as Record<string, unknown>); }
  terminate(): void { this.vivo = false; }
  get pedidos(): string[] { return this.recebidas.flatMap((m) => ('formasDe' in m ? [`plano ${m.no}`] : 'travessiasDe' in m ? [`travessias ${m.no}`] : [])); }
  /** Responde o último pedido. */
  responder(): void {
    const m = this.recebidas.at(-1)!;
    this.onmessage?.({ data: { semente: m.formasDe ?? m.travessiasDe, formas: formas(m.no as number[], 'travessiasDe' in m) } } as MessageEvent);
  }
}

function montar(guarda: GuardaDoBoot | null = null) {
  const relogio = { t: 0 }, workers: WorkerFalso[] = [];
  const planos = new PlanosDasMontanhas({ criarWorker: () => { const w = new WorkerFalso(); workers.push(w); return w; }, agora: () => relogio.t, log: () => {} });
  /** Responde a tudo o que se pede, até o Worker sair. */
  const tudo = (): void => { for (let i = 0; i < 20 && workers.at(-1)?.vivo; i++) workers.at(-1)!.responder(); };
  return { planos, relogio, workers, tudo, guarda };
}

/** A outra montanha mais perto da primeira, e um ponto fora do alcance de qualquer uma. */
const segunda = (s: number): Macico => { const p = primeiraMontanha(s); return montanhasPorPerto(p.x, p.z, 2000, s).find((m) => m.i || m.j)!; };

beforeEach(() => { MONTANHA.ligada = true; feitos.caminhos.clear(); feitos.travessias.clear(); });
afterEach(() => { MONTANHA.ligada = false; });

describe.each(SEMENTES)('os planos das montanhas, semente %i', (s) => {
  it('no começo faz os da primeira e os das que estão no alcance, um por vez, o plano antes das travessias, e o Worker sai', () => {
    const m = montar();
    m.planos.iniciar(s, 0, 0, undefined, null);
    expect(m.workers[0].pedidos).toHaveLength(1);
    m.tudo();
    const perto = new Set([...montanhasPorPerto(0, 0, ALCANCE, s), ...(montanhasPorPerto(0, 0, ALCANCE, s).length ? [] : [primeiraMontanha(s)])].map(no));
    const pedidos = m.workers[0].pedidos;
    expect(new Set(pedidos)).toEqual(new Set([...perto].flatMap((n) => [`plano ${n}`, `travessias ${n}`])));
    expect(pedidos.findIndex((p) => p.startsWith('travessias'))).toBe(perto.size);
    expect(m.workers[0].vivo).toBe(false);
  });

  it('andando da primeira à segunda, o plano se pede a ALCANCE do disco e vai a todos os Workers, os de antes e os de depois', () => {
    const m = montar(), a = primeiraMontanha(s), b = segunda(s), antes = new WorkerFalso(), depois = new WorkerFalso();
    m.planos.ligar(antes);
    m.planos.iniciar(s, a.x, a.z, undefined, null);
    m.tudo();
    const total = Math.hypot(b.x - a.x, b.z - a.z);
    let pedido = Infinity;
    for (let d = 0; d < total - b.raio; d += 4) {
      m.planos.passo(a.x + ((b.x - a.x) * d) / total, a.z + ((b.z - a.z) * d) / total);
      if (pedido === Infinity && m.workers.some((w) => w.pedidos.includes(`plano ${no(b)}`))) pedido = total - b.raio - d;
      m.tudo();
    }
    expect(pedido).toBeLessThanOrEqual(ALCANCE);
    expect(pedido).toBeGreaterThan(Math.min(ALCANCE, total - b.raio) - 21);
    m.planos.ligar(depois);
    const chegou = (w: WorkerFalso): boolean => w.recebidas.some((r) => (r.formas as FormasDaMontanha | undefined)?.no.join() === no(b) && !!(r.formas as FormasDaMontanha).travessias);
    expect(chegou(antes) && chegou(depois)).toBe(true);
  });

  it('levada para longe no meio de um plano, larga o de cá e faz o de lá primeiro; de volta, faz o de cá', () => {
    const m = montar(), a = primeiraMontanha(s);
    // A mais longe entre as vizinhas: fora do alcance da primeira.
    const longe = montanhasPorPerto(a.x, a.z, 4000, s).at(-1)!;
    m.planos.iniciar(s, a.x, a.z, undefined, null);
    expect(m.workers[0].pedidos).toEqual(['plano 0,0']);
    m.planos.passo(longe.x, longe.z);
    expect(m.workers[0].vivo).toBe(false);
    expect(m.workers[1].pedidos).toEqual([`plano ${no(longe)}`]);
    m.tudo();
    m.planos.passo(a.x, a.z);
    expect(m.workers.at(-1)!.pedidos[0]).toBe('plano 0,0');
  });
});

describe('os planos das montanhas: guarda e falhas', () => {
  const s = 42;
  it('guarda cada montanha à parte e, na volta, lê em vez de fazer', async () => {
    const loja = new Map<string, unknown>();
    const guarda: GuardaDoBoot = { ler: async (p) => loja.get(p) ?? null, guardar: (p, v) => { loja.set(p, v); } };
    const b = segunda(s), passar = async (m: ReturnType<typeof montar>): Promise<void> => { for (let i = 0; i < 12; i++) { await Promise.resolve(); await Promise.resolve(); await new Promise((r) => { setTimeout(r, 0); }); if (m.workers.at(-1)?.vivo) m.workers.at(-1)!.responder(); } };
    const um = montar();
    um.planos.iniciar(s, b.x, b.z, undefined, guarda);
    await passar(um);
    expect(loja.has(parteDaGuarda(b))).toBe(true);
    expect(parteDaGuarda(primeiraMontanha(s))).toBe('formas');
    feitos.caminhos.clear();
    feitos.travessias.clear();
    const dois = montar();
    dois.planos.iniciar(s, b.x, b.z, undefined, guarda);
    await passar(dois);
    expect(feitos.travessias.has(no(b))).toBe(true);
    expect(dois.workers.flatMap((w) => w.pedidos)).toEqual([]);
  });

  it('quem espera o plano em curso é solto quando ele chega', async () => {
    const m = montar();
    m.planos.iniciar(s, primeiraMontanha(s).x, primeiraMontanha(s).z, undefined, null);
    const espera = m.planos.planoEmCurso();
    expect(espera).not.toBeNull();
    m.workers[0].responder();
    await espera;
  });

  it('o Worker que falha ou emudece é trocado uma vez; na segunda seguida, ninguém mais espera', () => {
    const m = montar(), a = primeiraMontanha(s);
    m.planos.iniciar(s, a.x, a.z, undefined, null);
    m.workers[0].onerror?.({} as ErrorEvent);
    expect(m.workers).toHaveLength(2);
    expect(m.planos.vem).toBe(true);
    // A aba escondida: um quadro só, horas depois, não gasta o prazo.
    m.relogio.t += 3_600_000;
    m.planos.passo(a.x, a.z);
    expect(m.planos.vem).toBe(true);
    for (let t = 0; t <= PRAZO_MS; t += 500) { m.relogio.t += 500; m.planos.passo(a.x, a.z); }
    expect(m.planos.vem).toBe(false);
  });

  it('sem Worker no aparelho, não há o que esperar', () => {
    const planos = new PlanosDasMontanhas({ criarWorker: () => { throw new Error('sem Worker'); }, agora: () => 0, log: () => {} });
    planos.iniciar(s, 0, 0, undefined, null);
    expect(planos.vem).toBe(false);
    expect(planos.planoEmCurso()).toBeNull();
  });
});
