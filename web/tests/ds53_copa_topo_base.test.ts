import { describe, expect, it } from 'vitest';
import { simplificarCopaDaSombra } from '../src/copa_sombra_simples';
import { lerContornosT3, type MalhaT3 } from '../src/copa_t3_view';
import { doAvesso, doTopoParaABase } from '../src/malha_t3';
import { deitarCopa } from '../src/sim/copa_deitada';
import { lerT3 } from './apoio/flora';

/*
 * DS53: os cartões da copa saem do mais alto para o mais baixo, inteiros e com tudo o que é deles. Que o
 * jogo monta as três formas assim, `b53_copa_compacta` prova.
 */
const T3 = lerT3();
const GRADE = lerContornosT3(T3)!;
type Copa = Omit<MalhaT3, 'tri'>;
const FORMAS: [string, Copa][] = Object.entries(T3.meshes).flatMap(([nome, m]) => [
  [nome, m], [`${nome} na sombra`, simplificarCopaDaSombra(m, GRADE)!], [`${nome} deitada`, deitarCopa(m)],
] as [string, Copa][]);

/** O vértice `i` com tudo o que leva. */
const vertice = (m: Copa, i: number): string =>
  [m.c[i], ...m.v.slice(i * 3, i * 3 + 3), ...m.n.slice(i * 3, i * 3 + 3), ...m.uv.slice(i * 2, i * 2 + 2), ...m.b.slice(i * 4, i * 4 + 4), ...(m.p?.slice(i * 3, i * 3 + 3) ?? [])].join();
const ponto = (m: Copa, i: number): string => m.v.slice(i * 3, i * 3 + 3).join();

/** Os cartões na ordem da malha: o painel e o billboard têm 6 vértices, e os dois triângulos deles dividem a diagonal. */
function cartoes(m: Copa): { n: number; y: number; texto: string }[] {
  const out: { n: number; y: number; texto: string }[] = [];
  for (let t = 0; t < m.c.length; ) {
    const n = t + 6 <= m.c.length && ponto(m, t) === ponto(m, t + 3) && ponto(m, t + 2) === ponto(m, t + 4) ? 6 : 3;
    const is = Array.from({ length: n }, (_, k) => t + k);
    out.push({ n, y: is.reduce((s, i) => s + m.v[i * 3 + 1], 0) / n, texto: is.map((i) => vertice(m, i)).join(';') });
    t += n;
  }
  return out;
}

describe('DS53 — a copa do topo para a base', () => {
  it('toda copa, em pé, na sombra e deitada: do mais alto para o mais baixo, com os mesmos cartões', () => {
    expect(FORMAS.length).toBe(3 * Object.keys(T3.meshes).length);
    for (const [nome, m] of FORMAS) {
      const de = cartoes(m), para = cartoes(doTopoParaABase(m));
      for (let k = 1; k < para.length; k++) if (para[k].y > para[k - 1].y + 1e-9) expect.fail(`${nome}: o cartão ${k} está acima do anterior`);
      expect(para.map((c) => c.texto).sort(), nome).toEqual(de.map((c) => c.texto).sort());
      // Senão o arquivo já viria pronto, e a prova não provaria nada.
      expect(de.some((c, k) => k > 0 && c.y > de[k - 1].y), nome).toBe(true);
    }
  });

  it('o painel da cortina do salgueiro e o billboard vão inteiros', () => {
    const m = T3.meshes.Folhas_Salgueiro_0, inteiros = cartoes(doTopoParaABase(m)).filter((c) => c.n === 6);
    const billboards = m.b.filter((z, i) => i % 4 === 2 && z > 0).length / 6;
    expect(billboards).toBeGreaterThan(100);
    expect(inteiros.length - billboards).toBeGreaterThan(1000);
  });

  it('na mesma altura, vale a ordem do arquivo', () => {
    const cartao = (y: number, cor: string): Copa => ({ v: [0, y, 0, 1, y, 0, 0, y, 1], n: Array<number>(9).fill(0), c: [cor, cor, cor], uv: Array<number>(6).fill(0), b: Array<number>(12).fill(0) });
    const junta = [cartao(1, 'a'), cartao(2, 'b'), cartao(1, 'c'), cartao(2, 'd')].reduce((a, b) => ({ v: [...a.v, ...b.v], n: [...a.n, ...b.n], c: [...a.c, ...b.c], uv: [...a.uv, ...b.uv], b: [...a.b, ...b.b] }));
    expect(doTopoParaABase(junta).c.join('')).toBe('bbbdddaaaccc');
  });

  it('o avesso: os triângulos do último ao primeiro, no mesmo sentido, com e sem índice', () => {
    expect(doAvesso(null, 9), 'o índice pequeno segue em 16 bits').toBeInstanceOf(Uint16Array);
    expect([...doAvesso(null, 9)]).toEqual([6, 7, 8, 3, 4, 5, 0, 1, 2]);
    expect([...doAvesso(new Uint16Array([0, 1, 2, 0, 2, 3]), 4)]).toEqual([0, 2, 3, 0, 1, 2]);
    // A copa com mais vértices do que cabem em 16 bits não dá a volta.
    expect(doAvesso(null, 65_538)[0]).toBe(65_535);
    expect(doAvesso(null, 65_538).at(-1)).toBe(2);
    expect(doAvesso(null, 65_541)[0]).toBe(65_538);
  });
});
