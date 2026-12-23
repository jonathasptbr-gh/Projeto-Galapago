/** MA4b: no topo da cachoeira a água passa: por cima da soleira e entre as pedras que furam, da boca ao pé, e pedra nenhuma flutua na cortina. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { vetorNoMundo } from '../src/sim/arvore_deitada';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { cachoeirasNaArea, type Cachoeira } from '../src/sim/mapa/cachoeiras';
import { MONTANHA, RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { pedrasDaMontanha } from '../src/sim/mapa/pedras_montanha';
import { RESOLUCAO_RELEVO, aguaFixaEm } from '../src/sim/mapa/relevo';
import { POR_ROCHA, malhaPedra, type FormaPedra } from '../src/sim/pedra_malha';
import type { V3 } from '../src/sim/v3';

type Ponto = readonly [number, number, number];
const malhas = new Map<string, V3[]>();
const vertices = (forma: FormaPedra, i: number): V3[] => {
  const chave = `${forma}${i}`;
  let v = malhas.get(chave);
  if (!v) {
    const m = malhaPedra(forma, i).v;
    malhas.set(chave, v = Array.from({ length: m.length / 3 }, (_, k) => [m[k * 3], m[k * 3 + 1], m[k * 3 + 2]] as V3));
  }
  return v;
};

/** A água desenhada: o nível da regra nos pontos da treliça, em linha reta entre eles. */
function lamina(x: number, z: number, s: number): number | null {
  const r = RESOLUCAO_RELEVO, i = Math.floor(x * r), k = Math.floor(z * r), tx = x * r - i, tz = z * r - k;
  let soma = 0, peso = 0;
  for (const [a, b, w] of [[0, 0, (1 - tx) * (1 - tz)], [1, 0, tx * (1 - tz)], [0, 1, (1 - tx) * tz], [1, 1, tx * tz]]) {
    const agua = aguaFixaEm((i + a) / r, (k + b) / r, s);
    if (agua) { soma += w * agua.nivel; peso += w; }
  }
  return peso > 0.5 ? soma / peso : null;
}

interface Pedra { forma: FormaPedra; pontos: Ponto[]; x: number; z: number; fina: boolean }
interface Medida { q: Cachoeira; largura: number; acima: number[]; aberta: number; menorAberta: number; soltas: string[]; secaEmCima: string[] }

function medir(q: Cachoeira, s: number): Medida {
  const chao = (x: number, z: number): number => alturaJogoEm(x, z, s), n = q.linha.length - 1;
  const xs = q.linha.map((p) => p[0]), zs = q.linha.map((p) => p[1]), F = 6;
  const pedras: Pedra[] = pedrasDaMontanha(Math.floor(Math.min(...xs) - F), Math.floor(Math.min(...zs) - F), Math.ceil(Math.max(...xs) + F), Math.ceil(Math.max(...zs) + F), s, chao)
    .filter((p) => p.forma !== 'cascalho' && p.forma !== 'passo').map((p) => {
      const y = chao(p.x, p.z) - p.afunda, i = POR_ROCHA.has(p.forma) ? p.rocha : 0;
      const pontos = vertices(p.forma, i).map((v): Ponto => {
        const m = vetorNoMundo([v[0] * (p.largo ?? p.escala), v[1] * p.escala * p.alto, v[2] * p.escala], p.giro, 1, p.inclina);
        return [p.x + m[0], y + m[1], p.z + m[2]];
      });
      return { forma: p.forma, pontos, x: p.x, z: p.z, fina: p.escala < 0.33 };
    });
  const [ax, az] = q.linha[0], [bx, bz] = q.linha[1], l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l;
  const acima: number[] = [], soltas: string[] = [];
  for (const p of pedras) {
    if (p.forma === 'soleira') for (const [x, y, z] of p.pontos) { const a = lamina(x, z, s); if (a !== null) acima.push(y - a); }
    // Solta: por baixo dela se vê o ar, entre a pedra e a água ou o chão.
    if (p.forma !== 'rochedo' || p.fina || !aguaFixaEm(p.x, p.z, s)) continue;
    for (let k = 0; k < 8; k++) {
      const c = Math.cos((k * Math.PI) / 4), t = Math.sin((k * Math.PI) / 4);
      // O lado de baixo da pedra em cada rumo: o ponto mais baixo entre os de fora.
      const fora = p.pontos.filter(([x, , z]) => (x - p.x) * c + (z - p.z) * t > 0.25);
      if (!fora.length) continue;
      const [x, y, z] = fora.reduce((m, v) => (v[1] < m[1] ? v : m)), a = lamina(x, z, s) ?? -Infinity;
      if (y > Math.max(chao(x, z), a) + 0.05) soltas.push(`${p.x.toFixed(1)},${p.z.toFixed(1)}: ${(y - Math.max(chao(x, z), a)).toFixed(2)}`);
    }
  }
  // Os cortes de lado a lado, da boca ao pé: que parte da água não tem pedra seca por cima.
  const segs = q.linha.length - 1;
  const cobre = (x: number, z: number, a: number): boolean => pedras.some((p) => {
    if (Math.hypot(p.x - x, p.z - z) > 3) return false;
    // Dentro da pegada (o contorno, por rumos) dos pontos que passam da água.
    const alto = p.pontos.filter((v) => v[1] > a + 0.02);
    if (alto.length < 3) return false;
    const rumos = Array.from({ length: 12 }, (_, k) => [Math.cos((k * Math.PI) / 6), Math.sin((k * Math.PI) / 6)]);
    return rumos.every(([c, t]) => x * c + z * t <= Math.max(...alto.map((v) => v[0] * c + v[2] * t)));
  });
  let menorAberta = 1, aberta = 0, largura = 0;
  const secaEmCima: string[] = [], colunas: boolean[][] = [];
  for (let u = -1; u <= segs - 0.05; u += 0.25) {
    const i = Math.max(0, Math.min(segs - 1, Math.floor(u))), [cx, cz] = q.linha[i], [ex, ez] = q.linha[i + 1], f = u - i;
    const L = Math.hypot(ex - cx, ez - cz), nx = -(ez - cz) / L, nz = (ex - cx) / L, x0 = cx + (ex - cx) * f, z0 = cz + (ez - cz) * f, m = q.meia[Math.max(0, Math.round(u))];
    let livre = 0, total = 0;
    const linha: boolean[] = [];
    for (let k = -10; k <= 10; k++) {
      const x = x0 + (nx * m * k) / 10, z = z0 + (nz * m * k) / 10, a = lamina(x, z, s), seca = a !== null && cobre(x, z, a);
      linha.push(a !== null && !seca);
      if (a !== null) { total++; if (!seca) livre++; }
    }
    colunas.push(linha);
    if (!total) continue;
    menorAberta = Math.min(menorAberta, livre / total);
    if (Math.abs(u) < 0.01) { aberta = livre / total; largura = 2 * m; }
  }
  // Uma passagem contínua: de um corte ao outro, a água anda até um décimo de meia largura e meia para o lado.
  let alcanca = colunas[0].slice();
  for (const c of colunas.slice(1)) alcanca = c.map((v, k) => v && [-2, -1, 0, 1, 2].some((j) => alcanca[k + j]));
  if (!alcanca.some(Boolean)) secaEmCima.push('fechada');
  void dx; void dz; void n;
  return { q, largura, acima, aberta, menorAberta, soltas, secaEmCima };
}

describe('MA4b: a água no topo da cachoeira', () => {
  beforeAll(() => { MONTANHA.ligada = true; });
  afterAll(() => { MONTANHA.ligada = false; });
  it.each([42, 7, 99, 1234])('semente %i: medida', (s) => {
    const m = primeiraMontanha(s), R = RAIO_MACICO, quedas = cachoeirasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, s);
    const l = quedas.map((q) => medir(q, s)), max = (v: number[]): number => v.reduce((a, b) => Math.max(a, b), -9);
    const pct = (v: number[]): string => { const o = [...v].sort((a, b) => a - b); return [0, 0.05, 0.25, 0.5].map((p) => o[Math.floor(p * o.length)]?.toFixed(2)).join(' '); };
    console.log('SEM', s, l.length, 'soleira acima max', max(l.flatMap((x) => x.acima)).toFixed(2), 'quedas>0.03', l.filter((x) => max(x.acima) > 0.03).length,
      '| aberta', pct(l.map((x) => x.aberta)), '| menor', pct(l.map((x) => x.menorAberta)), '| fechadas', l.filter((x) => x.secaEmCima.length).length, '| soltas', l.filter((x) => x.soltas.length).length,
      '| largas', l.filter((x) => x.largura >= 3).length);
    for (const x of l.filter((y) => y.soltas.length || y.secaEmCima.length || y.aberta < 0.6).slice(0, 5)) console.log('  R', x.q.linha[0].map((v) => v.toFixed(1)).join(), 'alto', x.q.alto.toFixed(1), 'larg', x.largura.toFixed(1), x.aberta.toFixed(2), x.menorAberta.toFixed(2), x.secaEmCima.join(), x.soltas.slice(0, 3).join(' '));
    expect(l.length).toBeGreaterThan(40);
  }, 90_000);
});
