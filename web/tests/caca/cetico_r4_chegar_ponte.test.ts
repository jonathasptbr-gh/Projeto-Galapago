// Cético: a MESMA rota da ponte com e sem o puxão para o eixo; conta barrada, sem fim e onde fica presa. Inclui o jogador que chega à ponte ANDANDO (traço 1) e só depois volta (traço 2).
import { expect, it } from 'vitest';
import acoes from '../../../dados/acoes.json';
import terrenos from '../../../dados/terrenos.json';
import { colisoresDe } from '../../src/sim/contato';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { Mundo, type Terrenos } from '../../src/sim/mundo';
import { Rng } from '../../src/sim/rng';
const P = 32; type Pt = { x: number; y: number };
const linha = (via: Pt[]) => { const o: Pt[] = [{ x: via[0].x * P, y: via[0].y * P }]; for (let i = 1; i < via.length; i++) for (let k = 1; k <= 12; k++) o.push({ x: (via[i - 1].x + (via[i].x - via[i - 1].x) * k / 12) * P, y: (via[i - 1].y + (via[i].y - via[i - 1].y) * k / 12) * P }); return o; };
function um(s: number, sem: boolean, ponte = true) {
  const g = new Rng(300 + s), e = (a: number, b: number) => a + g.next() * (b - a);
  const m = Mundo.criar({ celula_px: P, celulas: Array.from({ length: 40 }, () => ','.repeat(40)), objetos: [] }, terrenos as unknown as Terrenos);
  colisoresDe(m).definir('arvores', []); colisoresDe(m).definir('flora', ponte ? [{ tipo: 'tronco', a: { x: 17 * P, y: 20 * P }, b: { x: 23 * P, y: 20 * P }, raio: .17 * P, altura: .34, ponte: true }] : []);
  const c = new Corpo(acoes as unknown as Defs); c.rng = new Rng(s); c._autoEspera = 1e9; if (sem) c._centrarNaPonte = (p) => p;
  c.pos = { x: 15.5 * P, y: 20 * P }; c.tracar(linha([{ x: 15.5, y: 20 }, { x: e(19, 21), y: 20 + e(-.1, .1) }]), m, true, []); for (let t = 0; t < 10 && (c.emRota() || c.emInercia()); t += 1 / 60) c.passo(1 / 60, m, []);
  const naP = !!c._naPonte, p = { x: c.pos.x / P, y: c.pos.y / P }, d = e(0, 1) < .5 ? 1 : -1;
  for (let q = 0; q < 60; q++) c.passo(1 / 60, m, []);
  c.tracar(linha([{ x: c.pos.x / P, y: c.pos.y / P }, { x: p.x + e(-.6, 1) * d, y: 20 + e(-.45, .45) }, { x: 20 + 5 * d, y: 20 + e(-.3, .3) }]), m, true, []);
  let t = 0, bar = 0; for (; t < 15 && c.emRota(); t += 1 / 60) { c.passo(1 / 60, m, []); if (t > 10 && c.barrado()) bar++; } return { fim: !c.emRota(), bar, naP };
}
it('volta da ponte', () => { const r = { com: 0, comBarrada: 0, sem: 0, livre: 0, subiu: 0 }; for (let s = 1; s <= 200; s++) { const a = um(s, false); r.subiu += +a.naP; if (!a.fim) { r.com++; if (a.bar) r.comBarrada++; } r.sem += +!um(s, true).fim; r.livre += +!um(s, false, false).fim; }
  console.log('ESPERADO 0 sem fim; OBTIDO em 200', JSON.stringify(r)); expect(r.com).toBe(0); }, 100000);
