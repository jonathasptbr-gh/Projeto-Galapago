import { describe, expect, it } from 'vitest';
import acoesJson from '../../../dados/acoes.json';
import terrenosJson from '../../../dados/terrenos.json';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { type Terrenos, Mundo } from '../../src/sim/mundo';
import { Rng } from '../../src/sim/rng';
import { v2 } from '../../src/sim/vec';

// Dedo ainda desenhando por cima de um caçador: a batida é UMA por passagem (`_disparadas`).
// A chave guarda o ponto em px LOCAIS; depois do rebase ela não casa e a batida sai de novo.
const PX = 32;
const mapa = (): Mundo => Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 9 }, () => ','.repeat(60)) }, terrenosJson as unknown as Terrenos);
function passagem(trocaApos: number | null, vel = 0) {
  let m = mapa(), ox = 0, golpes = 0, anda = 0;
  const alvoX = 30 * PX, dados = { pos: v2(alvoX, 4.5 * PX), raio: 14, alvoVisivel: () => true, empurrar: () => { golpes++; } };
  const alvos = () => [{ id: 'reativo:1', tipo: 'reativo', pos: v2(alvoX + anda - ox, 4.5 * PX), raio: 14, travavel: true, dados }];
  const c = new Corpo(acoesJson as unknown as Defs);
  c.rng = new Rng(5); c.pos = v2(26 * PX, 4.5 * PX);
  const pts = () => { const p = []; for (let x = 26; x <= 38; x += 0.25) p.push(v2(x * PX - ox, 4.5 * PX)); return p; };
  c.tracar(pts(), m, true, alvos());
  let desde = -1; const ev: string[] = [];
  for (let q = 0; q < 300 && c.emRota(); q++) {
    c.passo(1 / 60, m, alvos());
    for (const e of c.drenarEventos()) if (e.startsWith('batida')) { ev.push(`${q} ${e}`); if (desde < 0) desde = 0; }
    if (desde >= 0) { desde++; anda += vel; }
    if (trocaApos !== null && desde === trocaApos) { ox = 16 * PX; c.rebasear(ox, 0); m = mapa(); }
    c.tracar(pts(), m, false, alvos()); // o `livePath` de cada quadro com o dedo na tela
  }
  return { golpes, ev };
}
describe('janela × batida', () => {
  it('fora da área: caçador que anda (2 px/quadro) leva quantas batidas SEM troca?', () => {
    const r = passagem(null, 2);
    console.log(JSON.stringify({ semTroca_andando: r }));
    expect(r.golpes).toBe(1);
  });
  it.each([1, 3, 6])('troca %s quadros depois da batida: segue uma só', (n) => {
    const sem = passagem(null), com = passagem(n);
    console.log(JSON.stringify({ n, sem, com }));
    expect(com.golpes).toBe(sem.golpes);
  });
});
