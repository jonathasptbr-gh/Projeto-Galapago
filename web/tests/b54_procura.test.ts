import { describe, expect, it } from 'vitest';
import { ProcuraLugar, TENTATIVAS, type Proximo } from '../src/procura_lugar';
import { pontoAlem, type PontoXZ } from '../src/sim/lugar_a_vista';
import { aguaFixaEm } from '../src/sim/mapa/relevo';

/** Um mundo de mentira: a janela chega `atraso` conferências depois; o lugar fica em x ≥ `em`. */
function jogo(em: number, atraso = 3, chegando = 0) {
  const fila: (() => void)[] = [];
  let ela: PontoXZ = { x: 0, z: 0 }, falta = chegando, anda = false;
  const p = new ProcuraLugar({
    onde: () => ela, por: (q) => { if (q !== ela) falta = atraso; ela = q; anda = false; },
    pronta: () => falta-- <= 0, mandou: () => anda, depois: (f) => void fila.push(f),
  });
  const passo: Proximo = (v) => ({ x: v[v.length - 1].x + 40, z: 0 });
  const cedo: number[] = [];
  const b = {
    textContent: '' as string | null,
    click: () => {
      if (p.apertou(b)) return;
      if (falta > 0) cedo.push(ela.x);
      if (ela.x >= em && falta <= 0) b.textContent = 'RIO: 2 M';
      else p.alem(b, 'RIO', passo);
    },
  };
  return { p, b, cedo, andar: () => { anda = true; }, ela: () => ela, rodar: () => { while (fila.length) fila.shift()!(); }, umPasso: () => fila.shift()?.() };
}

describe('B54 — o botão procura além da janela', () => {
  it('acha três janelas adiante, sem outro toque e só depois de cada janela chegar', () => {
    const j = jogo(120);
    j.b.click();
    expect(j.b.textContent).toContain('PROCURANDO… 1/');
    j.rodar();
    expect(j.ela().x).toBe(120);
    expect(j.b.textContent).toBe('RIO: 2 M · FICA A 120 M DE ONDE ESTAVA');
    expect(j.cedo).toEqual([]);
  });
  it('sem o lugar em nenhuma, volta para onde estava e avisa', () => {
    const j = jogo(Infinity);
    j.b.click();
    j.rodar();
    expect(j.ela()).toEqual({ x: 0, z: 0 });
    expect(j.b.textContent).toBe(`RIO: NÃO ACHEI POR PERTO (${TENTATIVAS + 1} JANELAS)`);
  });
  it('outro lugar apertado no meio, ou o jogador levando-a, encerra a busca e o botão diz', () => {
    for (const para of [(j: ReturnType<typeof jogo>) => void j.p.apertou({}), (j: ReturnType<typeof jogo>) => j.andar()]) {
      const j = jogo(120);
      j.b.click();
      j.umPasso();
      para(j);
      j.rodar();
      expect(j.ela().x).toBe(40);
      expect(j.b.textContent).toBe('RIO: BUSCA INTERROMPIDA');
    }
  });
  it('apertar de novo o mesmo não perde a partida; correndo ao apertar, a busca começa', () => {
    const j = jogo(120);
    j.andar();
    j.b.click();
    j.umPasso();
    j.b.click();
    j.rodar();
    expect(j.b.textContent).toBe('RIO: 2 M · FICA A 120 M DE ONDE ESTAVA');
  });
  it('apertado com a janela ainda chegando, espera e acha ali mesmo', () => {
    const j = jogo(0, 3, 5);
    j.b.click();
    j.rodar();
    expect(j.b.textContent).toBe('RIO: 2 M · FICA A 0 M DE ONDE ESTAVA');
  });
  it('a janela que não chega encerra: volta e avisa, sem gastar as outras tentativas', () => {
    const j = jogo(120, Infinity);
    j.b.click();
    j.rodar();
    expect(j.ela()).toEqual({ x: 0, z: 0 });
    expect(j.b.textContent).toBe('RIO: NÃO ACHEI POR PERTO (2 JANELAS)');
  });
  it('o próximo ponto serve, é novo, e a busca anda para fora', () => {
    for (const s of [1, 5, 42, 99, 1234]) {
      const vistos: PontoXZ[] = [{ x: 0, z: 0 }];
      for (let k = 0; k < 4; k++) {
        const p = pontoAlem(vistos, (x, z) => aguaFixaEm(x, z, s)?.tipo === 'rio')!;
        expect(aguaFixaEm(p.x, p.z, s)?.tipo).toBe('rio');
        expect(vistos.every((v) => Math.max(Math.abs(v.x - p.x), Math.abs(v.z - p.z)) >= 48)).toBe(true);
        vistos.push(p);
      }
    }
    expect(pontoAlem([{ x: 0, z: 0 }], () => false)).toBeNull();
  }, 60_000);
});
