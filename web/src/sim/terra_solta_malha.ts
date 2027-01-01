/**
 * A PEÇA SOLTA DA TERRA (LC5b): uma malha só que é pedra ou graveto. As duas formas têm os mesmos triângulos (três anéis
 * ao longo de x, as duas pontas e a saia escura do pé), e a instância escolhe uma: um chunk desenha todas as suas pedras e
 * os seus gravetos numa chamada. Puro e determinístico.
 */
import { sorteio } from './rng';
import { cruz, ponto, sub, unit, type V3 } from './v3';

/** O pé da pedra, na medida da peça (o centro dela é 0): daí para baixo ela está na terra. */
export const PE_DA_PECA = -0.4;
const LADOS = 5, ANEIS = 3, CANTOS_DA_SAIA = 4;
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

/** A peça parada no chão, ou a que rola: inteira por baixo, e sem a saia. */
export function malhaSolta(rola = false): MalhaSolta {
  const r = sorteio(0x3c5b), out: MalhaSolta = { pedra: [], pedraN: [], graveto: [], gravetoN: [], parte: [] };
  const X = [-0.86, 0.06, 0.88], RAIO = [0.55, 1, 0.5], FINO = [1, 0.88, 0.62], TORTO: readonly (readonly [number, number])[] = [[0, 0], [1.2, 3.4], [0, -1.5]];
  const pedra: V3[][] = [], graveto: V3[][] = [];
  for (let a = 0; a < ANEIS; a++) {
    pedra.push([]); graveto.push([]);
    for (let i = 0; i < LADOS; i++) {
      const t = ((i + (a % 2) / 2 + 0.3 * (r() - 0.5)) / LADOS) * 2 * Math.PI, raio = RAIO[a] * (0.86 + 0.28 * r());
      pedra[a].push([X[a] + 0.16 * (r() - 0.5), Math.sin(t) * raio, Math.cos(t) * raio]);
      const g = ((i + 0.5) / LADOS) * 2 * Math.PI;
      graveto[a].push([a - 1, TORTO[a][0] + Math.sin(g) * FINO[a], TORTO[a][1] + Math.cos(g) * FINO[a]]);
    }
  }
  const face = (p: readonly V3[], n: number[], alvo: number[], fora: V3): void => {
    const d = unit(cruz(sub(p[1], p[0]), sub(p[2], p[0]))), certo = ponto(d, fora) >= 0;
    for (const v of certo ? p : [p[0], p[2], p[1]]) { alvo.push(...v); n.push(...(certo ? d : [-d[0], -d[1], -d[2]])); }
  };
  /** O meio de um triângulo a partir do eixo (ou da ponta): o lado de fora dele. */
  const meio = (p: readonly V3[], c: V3): V3 => sub([(p[0][0] + p[1][0] + p[2][0]) / 3, (p[0][1] + p[1][1] + p[2][1]) / 3, (p[0][2] + p[1][2] + p[2][2]) / 3], c);
  const tri = (i: readonly [number, number][], parte: number, fora?: V3): void => {
    const a = i.map(([q, k]) => pedra[q][k % LADOS]), b = i.map(([q, k]) => graveto[q][k % LADOS]), q = (i[0][0] + i[1][0] + i[2][0]) / 3;
    const eixo: V3 = [q - 1, TORTO[1][0] * (1 - Math.abs(q - 1)), TORTO[q < 1 ? 0 : 2][1] * Math.abs(q - 1) + TORTO[1][1] * (1 - Math.abs(q - 1))];
    const antes = out.pedra.length;
    face(a, out.pedraN, out.pedra, fora ?? meio(a, [0, 0, 0]));
    face(b, out.gravetoN, out.graveto, fora ?? meio(b, eixo));
    if (!rola && out.pedraN[antes + 1] < PARA_BAIXO && out.gravetoN[antes + 1] < PARA_BAIXO) for (const n of [out.pedra, out.pedraN, out.graveto, out.gravetoN]) n.length = antes;
    else out.parte.push(parte, parte, parte);
  };
  for (let a = 0; a < ANEIS - 1; a++) for (let i = 0; i < LADOS; i++) {
    tri([[a, i], [a + 1, i], [a + 1, i + 1]], 0);
    tri([[a, i], [a + 1, i + 1], [a, i + 1]], 0);
  }
  for (const [a, lado] of [[0, -1], [ANEIS - 1, 1]] as const) for (let i = 1; i < LADOS - 1; i++) tri([[a, 0], [a, i], [a, i + 1]], 1, [lado, 0, 0]);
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
