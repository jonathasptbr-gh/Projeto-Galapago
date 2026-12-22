// Centenas de rotas no mapa real (relevo, água, árvores, pedras, troncos) com o corpo de antes (410397fe) e o de agora.
import { expect, it } from 'vitest';
import acoes from '../../../dados/acoes.json';
import { colisoresDaFlora, colisoresDe, colisoresLocais, marcarPontes, distanciaAoEixo, type Colisor } from '../../src/sim/contato';
import { colisoresDe as colisoresDeV } from '../../../caca/r5_codigo_novo/velho_contato';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { Corpo as CorpoV } from '../../../caca/r5_codigo_novo/velho_corpo';
import { planejarFlora } from '../../src/sim/flora_plano';
import { Rng } from '../../src/sim/rng';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { gerarVegetacaoDaJanela, mundoDaJanela } from '../../src/mundo_chunks';
import { floraDoJogo } from '../apoio/flora';
import { TERRENOS } from '../apoio/cena_node';
import { SELO_RELEVO, aplicarEdicoes } from '../../src/sim/mapa/edicao_relevo';
import { aguaFixaEm } from '../../src/sim/mapa/relevo';
const P = 32, H = 1 / Number(process.env.FPS ?? 60);
const N = Number(process.env.N ?? 150), porte = Number(process.env.PORTE ?? 1), SEM = (process.env.SEM ?? '42,7,1234').split(',').map(Number);
type V = { x: number; y: number };
export function cena(s: number, ox: number, oz: number) {
  const mapa = gerarJanela(ox, oz, s); if (process.env.CRAT) { const R = new Rng(s + 5); aplicarEdicoes(mapa.relevo!, Array.from({ length: +process.env.CRAT }, () => ({ ...SELO_RELEVO.cratera, x: mapa.origem[0] + 8 + R.next() * (mapa.largura - 16), z: mapa.origem[1] + 8 + R.next() * (mapa.altura - 16), ...(R.next() < .3 ? SELO_RELEVO.aterro : {}) }))); } const veg = gerarVegetacaoDaJanela(mapa), m = mundoDaJanela(mapa, TERRENOS, veg);
  const cw = colisoresDaFlora(planejarFlora(mapa, veg, floraDoJogo()).itens);
  const pontes = marcarPontes(cw, (x, z) => !!aguaFixaEm(x, z, s));
  const flora = colisoresLocais(pontes, { x: mapa.origem[0], y: mapa.origem[1] }, P);
  const C = colisoresDe(m), arv = (C as any).grupos.get('arvores') as Colisor[];
  C.definir('flora', flora); colisoresDeV(m).definir('arvores', arv); colisoresDeV(m).definir('flora', flora);
  return { m, cols: [...arv, ...flora], mapa };
}
function correr(K: any, m: any, pts: V[], s: number, corre: boolean, vivo: boolean, log = false) {
  const c = new K(acoes as unknown as Defs); c.rng = new Rng(s); c._autoEspera = 1e9; c.porte = porte; c.pos = { ...pts[0] };
  const fim = pts[pts.length - 1]; let t = 0, and = 0, longe = 0, parado = 0, seg = false, ini = false; const tr: V[] = [];
  const Td = vivo ? 0.5 : 0; if (!vivo) c.tracar(pts, m, true, []);
  for (; t < 40; t += H) {
    if (vivo && t <= Td) { const q = Math.max(3, Math.ceil(pts.length * Math.min(1, (t + H) / Td))); c.tracar(pts.slice(0, q), m, !ini, []); ini = true; }
    if (corre && !seg && t > Td + .1) { c.comandar({ acao: 'segurar', pontos: [] }, m, []); seg = true; }
    c.energia = 1; const q = c.pos; c.passo(H, m, []); const d = Math.hypot(c.pos.x - q.x, c.pos.y - q.y); and += d / P; if (d < 1e-3) parado++; else parado = 0;
    if (log && Math.round(t / H) % 12 === 0) console.log(t.toFixed(1), (c.pos.x / P).toFixed(2), (c.pos.y / P).toFixed(2), 'rotaT', (c.rotaT / P).toFixed(2), '/', (c.totalRota / P).toFixed(2), 'rod', c._rodeiaS?.toFixed(0), 'cont', (c._contornoPx / P)?.toFixed(1), c._deslizeC ? c._deslizeC.tipo : '-', 'desv', c._desvios, c.barrado() ? 'BARR' : '');
    tr.push({ ...c.pos }); let e = 1e9; for (const p of pts) e = Math.min(e, Math.hypot(p.x - c.pos.x, p.y - c.pos.y)); longe = Math.max(longe, e / P);
    if (!c.emRota() && t > Td + H) break; if (parado > 120) break;
  }
  const df = Math.hypot(c.pos.x - fim.x, c.pos.y - fim.y) / P;
  return { est: c.emRota() ? (parado > 120 ? 'parou' : 'semfim') : df > 1.5 ? 'longe' : 'chegou', t, and, longe, df, tr };
}
it('rotas', () => {
  const tab: Record<string, number> = {}, ruins: string[] = []; let nT = 0, dT = 0, dL = 0;
  const so = process.env.SO?.split(':');
  for (const s of SEM) for (const [ox, oz] of [[0, 0], [96, 144], [-160, 48]]) {
    if (so && so[0] !== `${s},${ox},${oz}`) continue;
    const { m, cols } = cena(s, ox, oz); const R = new Rng(s * 7 + ox + 3); const r = () => R.next();
    const larg = m.largura, alt = m.alturaGrade;
    for (let i = 0, g = 0; i < N && g < N * 50; g++) {
      const de = { x: (8 + r() * (larg - 16)) * P, y: (8 + r() * (alt - 16)) * P }; const a = r() * 6.2832, L = 3 + r() * 9, curva = (r() - .5) * .16, corre = r() < .3, vivo = r() < .5; let h = a, p = { ...de }; const pts = [p];
      const tp = process.env.TIPO; for (let q = 0; q < L / .2; q++) { h += tp === 'laco' ? 6.9 / (L / .2) : curva; if (tp === 'volta' && q === Math.floor(L / .2 * .6)) h += 3.14159 + (r() - .5) * .5; p = { x: p.x + Math.cos(h) * .2 * P, y: p.y + Math.sin(h) * .2 * P }; pts.push(p); }
      const solido = (q: V) => cols.some((k) => (k.altura > .12) && distanciaAoEixo(q, k) < k.raio + .5 * P);
      const dentro = pts.every((q) => q.x > 3 * P && q.y > 3 * P && q.x < (larg - 3) * P && q.y < (alt - 3) * P);
      if (!dentro || solido(de) || solido(p) || m.bloqueio(m.celulaDe(de), 0) || m.bloqueio(m.celulaDe(p), 0)) continue;
      if (!pts.some(solido) && r() < .8) continue; // quase só rotas com algo no caminho
      i++; if (so && +so[1] !== i) continue;
      const v = correr(CorpoV, m, pts, i, corre, vivo, !!so), n = correr(Corpo, m, pts, i, corre, vivo, !!so); if (so) console.log('sólidos', cols.filter((k) => k.altura > .12 && pts.some((q) => distanciaAoEixo(q, k) < k.raio + P)).map((k) => [k.tipo, (k.a.x / P).toFixed(2), (k.a.y / P).toFixed(2), (k.b.x / P).toFixed(2), (k.b.y / P).toFixed(2), 'r', (k.raio / P).toFixed(2), 'h', k.altura.toFixed(2)].join(' ')).join('\n'), '\ntraço', pts.filter((_, q) => q % 5 === 0).map((q) => (q.x / P).toFixed(1) + ',' + (q.y / P).toFixed(1)).join(' '));
      nT++; tab[`${v.est} -> ${n.est}`] = (tab[`${v.est} -> ${n.est}`] ?? 0) + 1;
      if ((v.est === 'chegou' && n.est !== 'chegou') || (n.est === 'semfim') || (n.est === 'longe' && v.est !== 'longe') || (n.est === 'chegou' && v.est === 'chegou' && (n.t > v.t * 1.4 + .5 || n.longe > v.longe + .8)) || (v.est === 'parou' && n.and > v.and + 4 && n.est !== 'chegou'))
        ruins.push(`${s},${ox},${oz}:${i} ${corre ? 'corre' : 'anda'} ${vivo ? 'vivo' : ''} L ${L.toFixed(1)} | antes ${v.est} ${v.t.toFixed(1)}s ${v.and.toFixed(1)}m longe ${v.longe.toFixed(1)} df ${v.df.toFixed(1)} | agora ${n.est} ${n.t.toFixed(1)}s ${n.and.toFixed(1)}m longe ${n.longe.toFixed(1)} df ${n.df.toFixed(1)}`);
    }
  }
  console.log(nT, tab, '\n' + ruins.join('\n')); expect(nT).toBeGreaterThan(0);
}, 160_000);
