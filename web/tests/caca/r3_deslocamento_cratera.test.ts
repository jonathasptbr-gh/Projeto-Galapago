// Crateras sobrepostas (as que o jogo aceita) sob ela: sai a pé? a bote?
import { expect, it } from 'vitest';
import acoes from '../../../dados/acoes.json';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { Rng } from '../../src/sim/rng';
import { aplicarEdicoes, recusaEdicao, SELO_RELEVO, type EdicaoRelevo } from '../../src/sim/mapa/edicao_relevo';
import { janelaDeTeste } from '../apoio/cena_node';
const PX = 32;
it('cratera', () => {
  const tab: Record<string, unknown>[] = [];
  for (const s of [42, 7, 6]) for (let v = 0; v < 6; v++) {
    const { mundo, mapa } = janelaDeTeste(0, 0, s); const r = new Rng(s * 10 + v);
    const cx = 20 + r.range(0, 40), cz = 20 + r.range(0, 40), n = [2, 4, 8, 12, 20, 30][v];
    const eds: EdicaoRelevo[] = []; let rec = 0;
    for (let i = 0; i < n * 3 && eds.length < n; i++) {
      const e = { x: mapa.origem[0] + cx + r.range(-3.5, 3.5), z: mapa.origem[1] + cz + r.range(-3.5, 3.5), ...SELO_RELEVO.cratera };
      if (recusaEdicao(eds, e, () => false)) rec++; else eds.push(e);
    }
    aplicarEdicoes(mapa.relevo!, eds);
    let mx = 0, fal = 0, t = 0, low = Infinity, lp = { x: 0, y: 0 };
    for (let y = cz - 7; y < cz + 7; y += .2) for (let x = cx - 7; x < cx + 7; x += .2) { const p = { x: x * PX, y: y * PX }; const g = mundo.inclinacaoNo(p); mx = Math.max(mx, g); t++; if (g > 45) fal++; const h = mundo.alturaEm(p); if (h < low && Math.hypot(x - cx, y - cz) < 5) { low = h; lp = p; } }
    let saiu = 0, bote = 0, barr = 0, pulos = 0, tele = 0; const fundo = mundo.alturaEm(lp);
    for (let d = 0; d < 16; d++) for (const b of [0, 1]) {
      const c = new Corpo(acoes as unknown as Defs); c.rng = new Rng(d); c.pos = { ...lp }; const a = d * .3927;
      c.tracar(Array.from({ length: 21 }, (_, i) => ({ x: lp.x + Math.cos(a) * i * 16, y: lp.y + Math.sin(a) * i * 16 })), mundo, true, []);
      let ant = { ...c.pos };
      for (let q = 0; q < 900 && c.emRota(); q++) { if (b && c.barrado() && !c.noAr()) c.comandar({ acao: 'pular' }, mundo, []); c.passo(1 / 60, mundo, []); if (!b) pulos += c.drenarEventos().filter((e) => e === 'pulo:auto').length; const dd = Math.hypot(c.pos.x - ant.x, c.pos.y - ant.y) / PX; if (dd > .3) tele = Math.max(tele, dd); ant = { ...c.pos }; }
      if (!c.emRota()) { if (b) bote++; else saiu++; } else if (!b) barr++;
    }
    tab.push({ s, crateras: eds.length, rec, fundo: +fundo.toFixed(2), maxGraus: +mx.toFixed(1), 'fal%': +(100 * fal / t).toFixed(1), 'a pé/16': saiu, presa: barr, 'com bote/16': bote, pulos, teleBote: +tele.toFixed(2) });
  }
  console.table(tab); expect(tab.filter((t) => (t.crateras as number) <= 8 && t.presa).length).toBe(0);
}, 170000);
