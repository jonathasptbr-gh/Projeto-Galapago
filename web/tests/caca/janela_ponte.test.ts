import { describe, expect, it } from 'vitest';
import acoesJson from '../../../dados/acoes.json';
import terrenosJson from '../../../dados/terrenos.json';
import { type Colisor, colisoresDe } from '../../src/sim/contato';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { type Terrenos, Mundo } from '../../src/sim/mundo';
import { Rng } from '../../src/sim/rng';
import { v2 } from '../../src/sim/vec';

// Ponte (B44b) + troca de janela no meio: `Corpo.rebasear` não desloca `_naPonte`/`_ponteSaida`
// (colisores em px LOCAIS da janela antiga). Esperado: a mesma travessia, com UMA subida.
const PX = 32;
const mapa = (): Mundo => Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 9 }, () => ','.repeat(44)) }, terrenosJson as unknown as Terrenos);
const tronco = (x0: number): Colisor => ({ tipo: 'tronco', a: v2(x0 * PX, 4.5 * PX), b: v2((x0 + 6) * PX, 4.5 * PX), raio: 0.15 * PX, altura: 0.3, ponte: true });

function travessia(trocaEm: number | null, desviaEm: number | null) {
  let m = mapa();
  colisoresDe(m).definir('flora', [tronco(24)]);
  const c = new Corpo(acoesJson as unknown as Defs);
  c.rng = new Rng(5);
  c.pos = v2(21 * PX, 4.5 * PX);
  const pts = [];
  for (let x = 21; x <= (desviaEm ?? 33); x += 0.25) pts.push(v2(x * PX, 4.5 * PX));
  if (desviaEm !== null) for (let y = 4.75; y <= 7.5; y += 0.25) pts.push(v2(desviaEm * PX, y * PX));
  c.comandar({ acao: 'mover', pontos: pts }, m, []);
  const ev: string[] = [];
  let des = 0, trocou = false, quadros = 0, noAr = 0;
  while (c.emRota() && quadros++ < 1200) {
    c.passo(1 / 60, m, []);
    const e = c.drenarEventos();
    for (const k of e) if (/ponte|pulo:auto/.test(k)) ev.push(`${(c.pos.x / PX + des).toFixed(2)} ${k}`);
    if (c.noAr()) noAr++;
    if (!trocou && trocaEm !== null && c.pos.x / PX >= trocaEm) {
      trocou = true;
      des = 16;
      c.rebasear(16 * PX, 0);
      m = mapa();
      colisoresDe(m).definir('flora', [tronco(8)]);
    }
  }
  return { ev, sobe: ev.filter((e) => e.endsWith('ponte:sobe')).length, noAr, fim: [c.pos.x / PX + des, c.pos.y / PX], quadros };
}

describe('janela × ponte', () => {
  it.each([[26, null], [27, null], [28, null], [28.05, 28]])('troca em x=%s, traço sai em %s', (t, d) => {
    const sem = travessia(null, d), com = travessia(t, d);
    console.log(JSON.stringify({ t, d, sem, com }));
    expect(com.sobe, 'subidas na ponte').toBe(sem.sobe);
    expect(com.noAr, 'quadros no ar').toBe(sem.noAr);
  });
});
