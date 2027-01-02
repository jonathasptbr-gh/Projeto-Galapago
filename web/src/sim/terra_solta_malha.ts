/**
 * A PEÇA SOLTA DA TERRA (LC5b): uma malha só que é pedra ou graveto. As duas formas têm os mesmos triângulos (três anéis
 * ao longo de x, as duas pontas e a saia escura do pé), e a instância escolhe uma: um chunk desenha todas as suas pedras e
 * os seus gravetos numa chamada. Puro e determinístico.
 */
import { sorteio } from './rng';
import { cruz, ponto, sub, unit, type V3 } from './v3';

/** O pé da pedra, na medida da peça (o centro dela é 0): daí para baixo ela está na terra. */
export const PE_DA_PECA = -0.4;
const CANTOS_DA_SAIA = 4;
/** O desvio (y, z) do eixo do graveto na ponta grossa, no meio e na fina. */
const TORTO: readonly (readonly [number, number])[] = [[0, 0], [1.2, 3.4], [0, -1.5]];
/** O eixo do graveto em `x` (-1..1). */
const eixoDoGraveto = (x: number): V3 => {
  const k = Math.abs(x), p = TORTO[x < 0 ? 0 : 2];
  return [x, TORTO[1][0] * (1 - k) + p[0] * k, TORTO[1][1] * (1 - k) + p[1] * k];
};
interface Aneis { lados: number; x: readonly number[]; raio: readonly number[]; xGraveto: readonly number[]; fino: readonly number[] }
const DE_PERTO: Aneis = { lados: 5, x: [-0.86, 0.06, 0.88], raio: [0.55, 1, 0.5], xGraveto: [-1, 0, 1], fino: [1, 0.88, 0.62] };
/** As pontas são um ponto, e o corpo, um bloco de quatro lados com um deles na terra. */
const SIMPLES: Aneis = { lados: 4, x: [-0.98, -0.52, 0.5, 1], raio: [0, 1.05, 0.98, 0], xGraveto: [-1, -0.5, 0.5, 1], fino: [0, 1.2, 1, 0] };
/** A face que olha mais para baixo que isto (y da normal) fica na terra: a peça parada não a desenha. */
const PARA_BAIXO = -0.25;
/** Até onde (raios) a saia do pé passa da peça, e quanto fica acima da terra. */
const SAIA = 1.24, SAIA_ALTA = 0.05;

export interface MalhaSolta {
  /** Três números por vértice, três vértices por triângulo: a posição e a normal da pedra e as do graveto. */
  pedra: number[]; pedraN: number[]; graveto: number[]; gravetoN: number[];
  /** Por vértice: o que ele é (0 a casca, 1 a ponta, 2 a saia). */
  parte: number[];
}

/** A parada no chão; a que `rola`, inteira por baixo e sem a saia; e a de `longe`, parada, com pouco mais da metade dos triângulos. */
export type FeitioDaPeca = 'parada' | 'rola' | 'longe';
export function malhaSolta(feitio: FeitioDaPeca = 'parada'): MalhaSolta {
  const r = sorteio(0x3c5b), out: MalhaSolta = { pedra: [], pedraN: [], graveto: [], gravetoN: [], parte: [] };
  const rola = feitio === 'rola', longe = feitio === 'longe', { lados: LADOS, x: X, raio: RAIO, xGraveto, fino } = longe ? SIMPLES : DE_PERTO, ANEIS = X.length;
  const pedra: V3[][] = [], graveto: V3[][] = [];
  for (let a = 0; a < ANEIS; a++) {
    pedra.push([]); graveto.push([]);
    for (let i = 0; i < LADOS; i++) {
      const t = ((i + (longe ? 0.5 : (a % 2) / 2) + 0.3 * (r() - 0.5)) / LADOS) * 2 * Math.PI, raio = RAIO[a] * (0.86 + 0.28 * r());
      pedra[a].push([X[a] + (longe ? 0 : 0.16 * (r() - 0.5)), Math.sin(t) * raio, Math.cos(t) * raio]);
      const g = ((i + 0.5) / LADOS) * 2 * Math.PI, e = eixoDoGraveto(xGraveto[a]);
      graveto[a].push([e[0], e[1] + Math.sin(g) * fino[a], e[2] + Math.cos(g) * fino[a]]);
    }
  }
  const face = (p: readonly V3[], n: number[], alvo: number[], fora: V3): void => {
    const d = unit(cruz(sub(p[1], p[0]), sub(p[2], p[0]))), certo = ponto(d, fora) >= 0;
    for (const v of certo ? p : [p[0], p[2], p[1]]) { alvo.push(...v); n.push(...(certo ? d : [-d[0], -d[1], -d[2]])); }
  };
  /** O meio de um triângulo a partir do eixo (ou da ponta): o lado de fora dele. */
  const meio = (p: readonly V3[], c: V3): V3 => sub([(p[0][0] + p[1][0] + p[2][0]) / 3, (p[0][1] + p[1][1] + p[2][1]) / 3, (p[0][2] + p[1][2] + p[2][2]) / 3], c);
  const tri = (i: readonly [number, number][], parte: number, fora?: V3): void => {
    const a = i.map(([q, k]) => pedra[q][k % LADOS]), b = i.map(([q, k]) => graveto[q][k % LADOS]), eixo = eixoDoGraveto((b[0][0] + b[1][0] + b[2][0]) / 3);
    const antes = out.pedra.length;
    face(a, out.pedraN, out.pedra, fora ?? meio(a, [0, 0, 0]));
    face(b, out.gravetoN, out.graveto, fora ?? meio(b, eixo));
    if (!rola && out.pedraN[antes + 1] < PARA_BAIXO && out.gravetoN[antes + 1] < PARA_BAIXO) for (const n of [out.pedra, out.pedraN, out.graveto, out.gravetoN]) n.length = antes;
    else out.parte.push(parte, parte, parte);
  };
  for (let a = 0; a < ANEIS - 1; a++) for (let i = 0; i < LADOS; i++) {
    // No anel que é um ponto só um dos dois triângulos tem área.
    if (RAIO[a + 1] > 0) tri([[a, i], [a + 1, i], [a + 1, i + 1]], 0);
    if (RAIO[a] > 0) tri([[a, i], [a + 1, i + 1], [a, i + 1]], 0);
  }
  if (!longe) for (const [a, lado] of [[0, -1], [ANEIS - 1, 1]] as const) for (let i = 1; i < LADOS - 1; i++) tri([[a, 0], [a, i], [a, i + 1]], 1, [lado, 0, 0]);
  if (rola) return out;
  // A saia: a sombra de contato, rente à terra.
  const volta = (i: number): V3 => { const t = (i / CANTOS_DA_SAIA) * 2 * Math.PI; return [Math.cos(t) * SAIA, PE_DA_PECA + SAIA_ALTA, Math.sin(t) * SAIA]; };
  const faixa: V3[] = [[-1.03, 0, -2], [1.03, 0, -2.6], [0.5, 0, 4], [-1.03, 0, 2]].map(([x, , z]) => [x, PE_DA_PECA + SAIA_ALTA, z]);
  for (let i = 1; i < CANTOS_DA_SAIA - 1; i++) {
    face([volta(0), volta(i), volta(i + 1)], out.pedraN, out.pedra, [0, 1, 0]);
    face([faixa[0], faixa[i], faixa[i + 1]], out.gravetoN, out.graveto, [0, 1, 0]);
    out.parte.push(2, 2, 2);
  }
  return out;
}
