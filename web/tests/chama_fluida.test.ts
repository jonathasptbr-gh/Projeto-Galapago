import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { criarChamaFluida } from '../src/chama_fluida';

/** O fluido num renderizador que só anota os passes. */
function fluido() {
  const passes: string[] = [], estado = { alvo: 'a tela' as unknown };
  const r = { getRenderTarget: () => estado.alvo, setRenderTarget: (a: unknown) => { estado.alvo = a; }, render: (cena: THREE.Scene) => { passes.push(((cena.children[0] as THREE.Mesh).material as THREE.Material).name); } };
  const f = criarChamaFluida(r as never);
  /** Quantos passos o quadro de `t` s deu. */
  return { f, estado, passes, quadro: (t: number): number => { passes.length = 0; f.andar(t); return passes.filter((p) => p === 'chama-fluida-calor').length; } };
}
/** Corre quadros até ele se formar; devolve quantos passos deu cada um. */
const formar = ({ f, quadro }: ReturnType<typeof fluido>, t = 0): number[] => { const por: number[] = []; while (!f.formado() && por.length < 500) por.push(quadro(t)); return por; };

describe('o fluido da chama', () => {
  it('se forma aos poucos, em menos de meio segundo, e não num quadro só', () => {
    const por = formar(fluido());
    expect(Math.max(...por)).toBeLessThanOrEqual(6);
    expect(por.length).toBeLessThan(30);
    expect(por.reduce((a, b) => a + b, 0), 'dois segundos de fogo').toBeGreaterThanOrEqual(60);
  });
  it('depois anda 30 vezes por segundo, a 60 ou a 120 quadros, e custa o mesmo por passo', () => {
    for (const fps of [60, 120]) {
      const a = fluido();
      formar(a);
      let passos = 0;
      for (let i = 1; i <= 2 * fps; i++) passos += a.quadro(i / fps);
      expect(passos, `${fps}`).toBeGreaterThanOrEqual(59);
      expect(passos, `${fps}`).toBeLessThanOrEqual(61);
    }
    const a = fluido();
    formar(a);
    a.quadro(1 / 30);
    expect(a.passes.length, 'trocas de alvo por passo').toBeLessThanOrEqual(12);
  });
  it('no quadro lento, ou depois de muito tempo sem fogo, dá dois passos no máximo', () => {
    const a = fluido();
    formar(a);
    expect(a.quadro(0.5)).toBe(2);
    expect(a.quadro(600)).toBe(2);
    expect(a.quadro(600)).toBe(0);
  });
  it('a fração entre os dois estados nunca passa de um, e com o tempo que volta nada corre', () => {
    const a = fluido();
    formar(a, 10);
    for (let t = 10; t < 11; t += 0.011) { a.quadro(t); expect(a.f.fracao.value).toBeGreaterThanOrEqual(0); expect(a.f.fracao.value).toBeLessThanOrEqual(1); }
    expect(a.quadro(3)).toBe(0);
  });
  it('se a GPU volta vazia, ele se forma de novo', () => {
    const a = fluido();
    formar(a);
    a.f.esquecer();
    expect(a.f.formado()).toBe(false);
    expect(formar(a, 5).length).toBeGreaterThan(5);
  });
  it('o desenho lê sempre os dois últimos estados, e o alvo de quem chamou volta', () => {
    const a = fluido();
    formar(a);
    for (let i = 1; i < 6; i++) { const antes = a.f.textura.value; a.quadro(i / 30); expect(a.f.anterior.value).toBe(antes); expect(a.f.textura.value).not.toBe(antes); }
    expect(a.estado.alvo).toBe('a tela');
  });
});

it('nenhum smoothstep da chama tem as bordas invertidas: o GLSL não define o resultado, e em certas placas ela não nasceria', () => {
  for (const arquivo of ['chama_fluida', 'chama_view', 'queima_chao']) {
    const trocadas = [...readFileSync(new URL(`../src/${arquivo}.ts`, import.meta.url), 'utf8').matchAll(/smoothstep\((-?[\d.]+), (-?[\d.]+),/g)].filter(([, a, b]) => Number(a) >= Number(b));
    expect(trocadas.map((m) => m[0]), arquivo).toEqual([]);
  }
});
