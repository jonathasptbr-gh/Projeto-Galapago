import { expect, it } from 'vitest';
import acoesJson from '../../../dados/acoes.json';
import terrenosJson from '../../../dados/terrenos.json';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { type Terrenos, Mundo } from '../../src/sim/mundo';
import { v2 } from '../../src/sim/vec';
// JAN-5 / BAT-1, versão do cético: alvo que É empurrado (como o caçador, forca/PX m), outro eixo (y), troca em y; dedo solto = controle.
const PX = 32;
function corre(o: { troca?: number; vel?: number; solta?: boolean }) {
  const mk = () => Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 60 }, () => ','.repeat(12)) }, terrenosJson as unknown as Terrenos);
  let m = mk(), oy = 0, golpes = 0, y = 30 * PX, x = 6.5 * PX;
  const dados = { pos: v2(0, 0), raio: 14, alvoVisivel: () => true, empurrar: (d: { x: number; y: number }, f: number) => { golpes++; x += d.x * f; y += d.y * f; } };
  const al = () => [{ id: 'reativo:1', tipo: 'reativo', pos: v2(x, y - oy), raio: 14, travavel: true, dados }];
  const c = new Corpo(acoesJson as unknown as Defs); c.pos = v2(6.3 * PX, 25 * PX);
  const pts = () => Array.from({ length: 60 }, (_, i) => v2(6.3 * PX, (25 + i * 0.25) * PX - oy));
  c.tracar(pts(), m, true, al());
  const q: number[] = []; let d = -1;
  for (let k = 0; k < 400 && c.emRota(); k++) {
    c.passo(1 / 60, m, al());
    for (const e of c.drenarEventos()) if (e.startsWith('batida')) { q.push(k); if (d < 0) d = 0; }
    if (d >= 0) { d++; y += o.vel ?? 0; }
    if (o.troca && d === o.troca) { oy = 16 * PX; c.rebasear(0, oy); m = mk(); }
    if (!o.solta) c.tracar(pts(), m, false, al());
  }
  return { golpes, q };
}
it('números', () => {
  const r = { paradoDedo: corre({}), paradoSolto: corre({ solta: true }), trocaDedo2: corre({ troca: 2 }), trocaDedo5: corre({ troca: 5 }), trocaSolto: corre({ troca: 2, solta: true }), anda1: corre({ vel: 1 }), anda2: corre({ vel: 2 }), anda2solto: corre({ vel: 2, solta: true }) };
  for (const [k, v] of Object.entries(r)) console.log(k, v.golpes, v.q.slice(0, 12).join());
  expect(Object.values(r).map((v) => v.golpes)).toEqual(Object.values(r).map(() => 1));
});
