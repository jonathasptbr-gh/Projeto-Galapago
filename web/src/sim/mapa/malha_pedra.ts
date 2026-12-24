/**
 * A malha da MONTANHA DE PEDRA: cada bloco (`montanha_pedra`) dá as faces que
 * passam do chão e dos outros blocos, com a quina gasta e clara; a que está toda
 * enterrada não se desenha. O escuro vem do lugar: cada canto escurece perto do
 * chão e do bloco em que entra. Uma malha por chunk, no Worker.
 */
import { type V3, cruz, ponto, sub } from '../v3';
import { dentroDoBloco, facesDoBloco } from './blocos_pedra';
import { TAMANHO_CHUNK } from './campo';
import { type MalhaKit, malhaVazia, porTufo, vertice } from './kit_rocha';
import { deltaEm, type EdicaoRelevo } from './edicao_relevo';
import { type Bloco, blocosPerto, chaoDoMiolo } from './montanha_pedra';
import type { LongeDaAgua } from './paredoes';
import { hash2, smoothstep } from './ruido';

/** A largura (u) da quina gasta: por u de porte, a menor e a maior. */
const GASTA = 0.028;
const GASTA_ENTRE: readonly [number, number] = [0.025, 0.075];
/** O tom da quina, da face deitada e da que está a prumo; e o do canto enterrado. */
const QUINA = 1.3;
const DEITADA = 1.08;
const A_PRUMO: readonly [number, number] = [0.8, 1.12];
const NO_FUNDO = 0.34;
/** Até que altura (u) do chão o pé da pedra ainda é mais escuro, e até onde (u) dentro doutro bloco. */
const PE = 2.2;
/** O quanto (u) um canto pode estar enterrado sem a face sumir. */
const ENTERRA = 0.04;
/** Do porte 1 para cima o bloco faz sombra. */
const FAZ_SOMBRA = 1;
/** A chance de uma quina do alto ter um tufo, e até que altura (u) do mundo. */
const MATO = 0.2;
const MATO_ATE = 78;
/** Até onde (u) fora do chunk há bloco que toca um dele; e o quanto (u) fora de outro bloco já não escurece. */
const TOCA_O_CHUNK = 16;
const LONGE = -0.35;
const S = 92003;

/** Os blocos com o meio no chunk, a partir do canto dele; `null` sem nenhum. Eles cedem com o chão das `crateras`, como a altura do jogo. */
export function pedraDoChunk(cx: number, cz: number, semente: number, longe: LongeDaAgua, crateras: readonly EdicaoRelevo[] = []): MalhaKit | null {
  const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK, out = malhaVazia(), todos = blocosPerto(x0 + TAMANHO_CHUNK / 2, z0 + TAMANHO_CHUNK / 2, 0.71 * TAMANHO_CHUNK + TOCA_O_CHUNK, semente, longe);
  for (const c of todos) {
    if (c.x < x0 || c.x >= x0 + TAMANHO_CHUNK || c.z < z0 || c.z >= z0 + TAMANHO_CHUNK) continue;
    por(out, c, todos, x0, z0, semente, longe);
  }
  if (crateras.length) for (let i = 0; i < out.pos.length; i += 3) out.pos[i + 1] += deltaEm(crateras, x0 + out.pos[i], z0 + out.pos[i + 2]);
  return out.pos.length ? out : null;
}

function por(out: MalhaKit, c: Bloco, todos: readonly Bloco[], x0: number, z0: number, semente: number, longe: LongeDaAgua): void {
  const p = c.pose, faces = facesDoBloco(c.planos, [p.x, p.y - p.desce / 2, p.z], 24), h = (q: number): number => hash2(c.i, c.j, S + 1000 * c.porte + q + semente);
  const outros = todos.filter((v) => v !== c && (v.x - c.x) ** 2 + (v.z - c.z) ** 2 < (v.alcance + c.alcance) ** 2);
  const w0 = Math.max(GASTA_ENTRE[0], Math.min(GASTA_ENTRE[1], GASTA * (0.6 + c.raio)));
  // Quanto (u) o ponto passa do chão, e o quanto entra no bloco vizinho em que mais entra.
  const passa = (q: V3): number => q[1] - chaoDoMiolo(q[0], q[2], semente, longe), entra = (q: V3): number => outros.reduce((m, v) => ((v.x - q[0]) ** 2 + (v.z - q[2]) ** 2 > (v.alcance + 0.4) ** 2 ? m : Math.max(m, dentroDoBloco(v.planos, q, m))), LONGE);
  const vistas = faces.map((f, i) => {
    if (!f.length || c.planos[i].n[1] < -0.6) return false;
    const pts = f.map((q) => q.p), meio: V3 = [0, 1, 2].map((k) => pts.reduce((s, q) => s + q[k], 0) / pts.length) as V3;
    if ([...pts, meio].every((q) => passa(q) < ENTERRA)) return false;
    // Convexo: com todos os cantos dentro de um só, a face inteira está dentro dele.
    return !outros.some((v) => (v.x - meio[0]) ** 2 + (v.z - meio[2]) ** 2 < v.alcance ** 2 && pts.every((q) => dentroDoBloco(v.planos, q, ENTERRA) > ENTERRA));
  });
  // As arestas que levam quina: na pedra miúda nenhuma, na pequena só as do alto, e a que olha para baixo ninguém vê.
  const quina = (i: number, v: number): boolean => v >= 0 && c.porte > 0 && faces[v].length > 0 && c.planos[i].n[1] + c.planos[v].n[1] >= (c.porte > 1 ? -0.15 : 0.5);
  // Cada face encolhida pela quina gasta, no plano dela.
  const dentro = faces.map((f, i): V3[] => {
    if (!f.length) return [];
    const n = c.planos[i].n, m = f.length;
    return f.map((q, k) => {
      const a = f[(k + m - 1) % m].p, b = f[(k + 1) % m].p, la = Math.hypot(a[0] - q.p[0], a[1] - q.p[1], a[2] - q.p[2]), lb = Math.hypot(b[0] - q.p[0], b[1] - q.p[1], b[2] - q.p[2]);
      const ua = a.map((v, e) => (v - q.p[e]) / la) as V3, ub = b.map((v, e) => (v - q.p[e]) / lb) as V3, cr: V3 = [ub[1] * ua[2] - ub[2] * ua[1], ub[2] * ua[0] - ub[0] * ua[2], ub[0] * ua[1] - ub[1] * ua[0]], sen = Math.max(0.35, Math.abs(ponto(cr, n)));
      // Andar pela aresta de trás afasta desta, e vice-versa.
      const sa = quina(i, q.viz) ? Math.min(w0 / sen, 0.3 * la) : 0, sb = quina(i, f[(k + m - 1) % m].viz) ? Math.min(w0 / sen, 0.3 * lb) : 0;
      if (!sa && !sb) return q.p;
      return [q.p[0] + ua[0] * sa + ub[0] * sb, q.p[1] + ua[1] * sa + ub[1] * sb, q.p[2] + ua[2] * sa + ub[2] * sb];
    });
  });
  const lidas = new Map<V3, number>(), luz = (q: V3): number => { let v = lidas.get(q); if (v === undefined) lidas.set(q, v = ler(q)); return v; };
  const ler = (q: V3): number => {
    const chao = smoothstep(-0.2, PE * Math.min(1, 0.4 + 0.3 * c.raio), passa(q)), junto = 1 - smoothstep(-0.35, 0.1, entra(q));
    return NO_FUNDO + (1 - NO_FUNDO) * Math.min(chao, 0.25 + 0.75 * junto);
  };
  // A aresta que corre toda por dentro de um vizinho ninguém vê.
  const escondida = (a: V3, b: V3): boolean => outros.some((v) => (v.x - a[0]) ** 2 + (v.z - a[2]) ** 2 < v.alcance ** 2 && dentroDoBloco(v.planos, a, ENTERRA) > ENTERRA && dentroDoBloco(v.planos, b, ENTERRA) > ENTERRA);
  const ponha = (q: V3, n: V3, tom: number, verde: number): number => vertice(out, [q[0] - x0, q[1], q[2] - z0], n, tom, verde), grande = c.porte >= FAZ_SOMBRA ? out.grandes : out.ind;
  faces.forEach((f, i) => {
    if (!vistas[i]) return;
    const n = c.planos[i].n, topo = n[1] > 0.72, tom = c.tom * (topo ? DEITADA : A_PRUMO[0] + (A_PRUMO[1] - A_PRUMO[0]) * h(20 + i)), verde = topo ? c.verde : 0;
    const id = dentro[i].map((q) => ponha(q, n, tom * (topo ? 0.6 + 0.4 * luz(q) : luz(q)), verde));
    for (let k = 1; k + 1 < id.length; k++) grande.push(id[0], id[k], id[k + 1]);
    // A tira da quina, uma vez por aresta, e o triângulo do canto.
    f.forEach((q, k) => {
      const v = q.viz, l = (k + 1) % f.length;
      if (!quina(i, v) || (vistas[v] && v < i) || escondida(q.p, f[l].p)) return;
      const g = faces[v], o = g.findIndex((e) => e.viz === i);
      if (o < 0) return;
      const m = c.planos[v].n, s: V3 = [n[0] + m[0], n[1] + m[1], n[2] + m[2]], claro = QUINA;
      if (passa(dentro[i][k]) < 0 && passa(dentro[i][l]) < 0) return;
      const a = dentro[i][k], b = dentro[i][l], d = dentro[v][o], e = dentro[v][(o + 1) % g.length], t = (x: V3): number => c.tom * claro * (0.35 + 0.65 * luz(x)), vq = 0.9 * Math.max(verde, m[1] > 0.72 ? c.verde : 0);
      // `a → b` é a aresta nesta face; na outra ela corre ao contrário, de `d` a `e`.
      const ia = ponha(a, s, t(a), vq), ib = ponha(b, s, t(b), vq), ie = ponha(d, s, t(d), vq), iz = ponha(e, s, t(e), vq);
      out.ind.push(ib, ia, iz, ib, iz, ie);
    });
    f.forEach((q, k) => {
      const a = f[(k + f.length - 1) % f.length].viz, b = q.viz;
      if (a < 0 || b < 0 || a === b || (vistas[a] && a < i) || (vistas[b] && b < i) || !(quina(i, a) || quina(i, b) || quina(a, b))) return;
      const oa = faces[a].findIndex((e) => e.viz === i), ob = faces[b].findIndex((e) => e.viz === i);
      if (oa < 0 || ob < 0) return;
      const na = c.planos[a].n, nb = c.planos[b].n, s: V3 = [n[0] + na[0] + nb[0], n[1] + na[1] + nb[1], n[2] + na[2] + nb[2]];
      if (passa(dentro[i][k]) < 0 || escondida(q.p, q.p)) return;
      const ps = [dentro[i][k], dentro[b][(ob + 1) % faces[b].length], dentro[a][oa]];
      const [i0, i1, i2] = ps.map((x) => ponha(x, s, c.tom * QUINA * (0.35 + 0.65 * luz(x)), 0));
      if (ponto(cruz(sub(ps[1], ps[0]), sub(ps[2], ps[0])), s) > 0) out.ind.push(i0, i1, i2); else out.ind.push(i0, i2, i1);
    });
  });
  // O mato pendurado nas quinas do alto.
  if (c.porte && p.y < MATO_ATE) faces.forEach((f, i) => {
    if (vistas[i] && c.planos[i].n[1] > 0.72) f.forEach((q, k) => {
      if (h(100 + 9 * i + k) < MATO && passa(q.p) > 0.3 && entra(q.p) < 0.3) porTufo(out, q.p[0] - x0, q.p[1] - 0.05, q.p[2] - z0, 0.3 + 0.35 * h(140 + 9 * i + k), 5, (e) => h(400 + 50 * k + e));
    });
  });
  // O capim: nos altos verdes.
  if (c.verde > 0.4) for (let t = 0; t < 1 + c.porte; t++) {
    const g = h(60 + t) * Math.PI * 2, d = 0.7 * c.raio * h(64 + t), x = c.x + d * Math.cos(g), z = c.z + d * Math.sin(g), i = c.planos.findIndex((q) => q.n[1] > 0.72);
    if (i < 0) break;
    const { n, d: k } = c.planos[i], y = (k - n[0] * x - n[2] * z) / n[1];
    if (dentroDoBloco(c.planos, [x, y - 0.03, z]) > 0 && entra([x, y, z]) < 0) porTufo(out, x - x0, y, z - z0, 0.28 + 0.25 * h(68 + t), 5, (q) => h(200 + 40 * t + q));
  }
}
