import { describe, expect, it } from 'vitest';
import { ESPERA_MS, ProcuraLugar, TENTATIVAS } from '../src/procura_lugar';
import type { PontoXZ } from '../src/sim/saida_a_pe';

interface Lugar extends PontoXZ { ruim?: boolean; mudo?: boolean; quebra?: boolean; semFim?: boolean }

/** Um mundo de mentira: `lugares` na ordem em que a regra os dá; a janela chega `atraso` conferências depois de ela ser posta. */
function jogo(lugares: Lugar[], atraso = 3) {
  const fila: { f: () => void; em: number }[] = [], postos: PontoXZ[] = [], vezes: number[] = [];
  let ela: PontoXZ = { x: 0, z: 0 }, falta = 0, relogio = 0, coberta = false, ensaiosCedo = 0, trocas = 0;
  const p = new ProcuraLugar<string, Lugar>({
    onde: () => ela,
    por: (q) => { ela = q; falta = atraso; postos.push(q); },
    candidato: async (_, __, vistos, vez) => { 
      vezes.push(vez);
      const l = lugares.find((q) => vistos.every((v) => Math.abs(v.x - q.x) >= 60)) ?? null;
      return l?.mudo ? new Promise<never>(() => {}) : l;
    },
    semResposta: () => { trocas++; },
    pronta: () => falta-- <= 0,
    *ponto(l) {
      if (falta > 0) ensaiosCedo++;
      yield;
      if (l.quebra) throw new Error('de propósito');
      while (l.semFim) { relogio += 100; yield; }
      return l.ruim ? null : { x: l.x + 1, z: l.z };
    },
    chegou: (_, q) => `A ${q.x} M`,
    cobrir: (on) => { coberta = on; },
    depois: (f, ms) => void fila.push({ f, em: relogio + ms }),
    agora: () => relogio,
  });
  const b = { textContent: 'MATA' as string | null };
  const respirar = async (): Promise<void> => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
  return {
    p, b, postos, vezes, ela: () => ela, coberta: () => coberta, ensaiosCedo: () => ensaiosCedo, trocas: () => trocas, respirar,
    tocar: () => p.tocar(b, 'MATA', 'mata'),
    async rodar() {
      for (await respirar(); fila.length; await respirar()) {
        fila.sort((a, b) => a.em - b.em);
        const { f, em } = fila.shift()!;
        relogio = em;
        f();
      }
    },
  };
}

describe('TL1 — a ida do TELEPORTE', () => {
  it('espera a janela, só então procura o ponto, e a deixa nele com a tela já aberta', async () => {
    const j = jogo([{ x: 100, z: 0 }]);
    j.tocar();
    expect(j.b.textContent).toBe('MATA: PROCURANDO…');
    await j.respirar();
    expect(j.coberta()).toBe(true);
    expect(j.p.emCurso()).toBe(true);
    await j.rodar();
    expect(j.ela()).toEqual({ x: 101, z: 0 });
    expect(j.b.textContent).toBe('MATA: A 101 M');
    expect(j.ensaiosCedo()).toBe(0);
    expect(j.coberta()).toBe(false);
  });

  it('o lugar sem ponto bom é descartado, e ela nunca fica nele', async () => {
    const j = jogo([{ x: 100, z: 0, ruim: true }, { x: 200, z: 0, ruim: true }, { x: 300, z: 0 }]);
    j.tocar();
    await j.rodar();
    expect(j.ela().x).toBe(301);
    // Na montanha, a mesma parte se tenta duas vezes antes da seguinte.
    expect(j.vezes).toEqual([0, 0, 1]);
  });

  it('cada toque leva a outro lugar; visitados todos, a volta recomeça', async () => {
    const j = jogo([{ x: 100, z: 0 }, { x: 200, z: 0 }, { x: 300, z: 0 }]), foi: number[] = [];
    for (let i = 0; i < 4; i++) { j.tocar(); await j.rodar(); foi.push(j.ela().x); }
    expect(foi).toEqual([101, 201, 301, 101]);
  });

  it(`sem ponto bom em ${TENTATIVAS} lugares, ela volta para onde estava e o botão avisa`, async () => {
    const j = jogo(Array.from({ length: 20 }, (_, i) => ({ x: 100 * (i + 1), z: 0, ruim: true })));
    j.tocar();
    await j.rodar();
    expect(j.postos).toHaveLength(TENTATIVAS + 1);
    expect(j.ela()).toEqual({ x: 0, z: 0 });
    expect(j.b.textContent).toBe('MATA: NÃO ACHEI, TOQUE DE NOVO');
    expect(j.coberta()).toBe(false);
  });

  it(`a janela que não chega em ${ESPERA_MS / 1000} s encerra: ela volta`, async () => {
    const j = jogo([{ x: 100, z: 0 }], Infinity);
    j.tocar();
    await j.rodar();
    expect(j.ela()).toEqual({ x: 0, z: 0 });
    expect(j.coberta()).toBe(false);
  });

  it.each([['o Worker que não responde', { mudo: true }], ['o ensaio que quebra', { quebra: true }]])('%s encerra a ida: ela volta e a tela sai', async (_, defeito) => {
    const j = jogo([{ x: 100, z: 0, ruim: true }, { x: 200, z: 0, ...defeito }]);
    j.tocar();
    expect(j.p.emCurso()).toBe(true);
    await j.rodar();
    expect(j.p.emCurso()).toBe(false);
    expect(j.ela()).toEqual({ x: 0, z: 0 });
    expect(j.b.textContent).toBe('MATA: NÃO ACHEI, TOQUE DE NOVO');
    expect(j.coberta()).toBe(false);
    expect(j.trocas(), 'só o Worker calado se troca').toBe('mudo' in defeito ? 1 : 0);
  });

  it('o lugar em que o ensaio não acaba dá a vez a outro', async () => {
    const j = jogo([{ x: 100, z: 0, semFim: true }, { x: 200, z: 0 }]);
    j.tocar();
    await j.rodar();
    expect(j.ela().x).toBe(201);
    expect(j.trocas()).toBe(0);
  });

  it('interrompida, a ida acaba onde está; o toque durante a ida não faz nada', async () => {
    const j = jogo([{ x: 100, z: 0 }, { x: 200, z: 0 }]);
    j.tocar();
    j.tocar();
    await j.respirar();
    expect(j.vezes).toHaveLength(1);
    j.p.parar();
    await j.rodar();
    expect(j.b.textContent).toBe('MATA: BUSCA INTERROMPIDA');
    expect(j.postos).toHaveLength(1);
    expect(j.coberta()).toBe(false);
  });
});
