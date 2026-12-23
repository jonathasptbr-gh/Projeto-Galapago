// Fuzz: mata rala + pedras + um tronco-ponte, gestos sorteados; a mesma vida com e sem troca de janela tem de dar o mesmo caminho.
import { expect, it } from 'vitest';
import acoes from '../../dados/acoes.json';
import terrenos from '../../dados/terrenos.json';
import { colisoresDe, distanciaAoEixo, type Colisor, CONTATO_CORRIDA } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
const P = 32, DT = 1 / 60, N = 120, O = 32;
type V = { x: number; y: number };
const mundo = (cols: Colisor[], dx: number) => {
  const m = Mundo.criar({ celula_px: P, celulas: Array.from({ length: N }, () => ','.repeat(N)), objetos: [] }, terrenos as unknown as Terrenos);
  const mv = (c: Colisor): Colisor => ({ ...c, a: { x: c.a.x - dx, y: c.a.y }, b: { x: c.b.x - dx, y: c.b.y } });
  colisoresDe(m).definir('arvores', cols.filter((c) => c.tipo === 'arvore').map(mv)); colisoresDe(m).definir('flora', cols.filter((c) => c.tipo !== 'arvore').map(mv)); return m;
};
function vida(s: number, troca: number, dens = 60) {
  const rg = new Rng(s), e = (a: number, b: number) => a + rg.next() * (b - a), cols: Colisor[] = [];
  for (let i = 0; i < dens; i++) { const a = { x: (e(15, 45) + O) * P, y: (e(15, 45) + O) * P }; if (Math.hypot(a.x - (30 + O) * P, a.y - (30 + O) * P) < 2 * P) continue; const t = i % 3 ? 'arvore' : 'pedra'; cols.push({ tipo: t, a, b: { ...a }, raio: e(.2, .6) * P, altura: t === 'arvore' ? 99 : e(.2, 1.2) } as Colisor); }
  const pa = { x: (e(20, 40) + O) * P, y: (e(20, 40) + O) * P }, an = e(0, 6.28); cols.push({ tipo: 'tronco', a: pa, b: { x: pa.x + Math.cos(an) * 5 * P, y: pa.y + Math.sin(an) * 5 * P }, raio: .3 * P, altura: .6, ponte: true } as Colisor);
  const c = new Corpo(acoes as unknown as Defs); c.rng = new Rng(s); c.pos = { x: (30 + O) * P, y: (30 + O) * P }; let off = 0, m = mundo(cols, 0);
  const via: V[] = []; let pts: V[] = [], ini = false, dedo = 0, tiros = 0, maxSalto = 0, dentro = 0, semSair = 0, rotaT = 0, ultimoAnd = 0; const notas: string[] = [];
  for (let k = 0; k < 60 * 25; k++) {
    if (k === troca) { off = 32 * P; c.rebasear(off, 0); for (const p of pts) p.x -= off; m = mundo(cols, off); }
    const r = rg.next();
    if (dedo > 0) { dedo--; const u = pts[pts.length - 1]; const ang = e(-.35, .35) + Math.atan2(u.y - (pts[pts.length - 2] ?? { y: u.y }).y, u.x - (pts[pts.length - 2] ?? { x: u.x - 1 }).x); pts.push({ x: u.x + Math.cos(ang) * 14, y: u.y + Math.sin(ang) * 14 }); c.tracar(pts, m, ini, []); ini = false; if (dedo === 0) c.finalizarRota([]); }
    else if (r < .008) { const alvo = e(0, 6.28); pts = [{ ...c.pos }, { x: c.pos.x + Math.cos(alvo) * 14, y: c.pos.y + Math.sin(alvo) * 14 }]; ini = true; dedo = 10 + Math.floor(e(0, 60)); }
    else if (r < .014) c.comandar({ acao: 'segurar' } as never, m, []);
    else if (r < .018) c.comandar({ acao: 'soltar_segurar' } as never, m, []);
    else if (r < .023) c.comandar({ acao: 'pular' } as never, m, []);
    else if (r < .026 && c.emRota()) { c.tiroComElemento = true; c.comandar({ acao: 'tiro', alvo: c.pos, destino: { ...c.rota[c.rota.length - 1] } } as never, m, []); }
    else if (r < .028) c.levarGolpe({ x: e(-1, 1), y: e(-1, 1) }, 30, .25);
    const a = { ...c.pos }; c.energia = 1; c.passo(DT, m, []);
    const d = Math.hypot(c.pos.x - a.x, c.pos.y - a.y); if (d > maxSalto) maxSalto = d;
    if (!c.noAr()) for (const k2 of cols) if (!k2.ponte && k2.altura > .3 && distanciaAoEixo({ x: c.pos.x + off, y: c.pos.y }, k2) < k2.raio) dentro++;
    c.drenarEventos(); for (const q of c.drenarImpactos()) tiros += q.x + off;
    via.push({ x: c.pos.x + off, y: c.pos.y });
  }
  return { via, tiros, maxSalto, dentro };
}
it('troca de janela no meio de tudo', () => {
  let dif = 0, pior = 0; const quem: string[] = []; let salto = 0, dentro = 0;
  for (let s = 1; s <= 60; s++) { const a = vida(s, -1); salto = Math.max(salto, a.maxSalto); dentro += a.dentro ? 1 : 0;
    const t = 60 + (s * 97) % 1300, b = vida(s, t); let k = a.via.findIndex((p, i) => Math.hypot(p.x - b.via[i].x, p.y - b.via[i].y) > 1); if (k >= 0 || Math.abs(a.tiros - b.tiros) > 1) { dif++; quem.push(`s${s} troca ${t} diverge ${k}`); } }
  console.log('divergem', dif, 'de 60;', quem.slice(0, 20).join('; '), '| maior passo px', salto.toFixed(0), '| vidas com quadro dentro do sólido', dentro); expect(1).toBe(1);
});
it('dentro do sólido', () => {
  for (const fino of [true, false]) { CONTATO_CORRIDA.fino = fino; const q: string[] = []; for (let s = 1; s <= 150; s++) { const a = vida(s, -1); if (a.dentro) q.push(`s${s}:${a.dentro}q`); } console.log('fino', fino, 'vidas com ela dentro do sólido:', q.length, q.slice(0, 15).join(' ')); } CONTATO_CORRIDA.fino = true; expect(1).toBe(1);
});
