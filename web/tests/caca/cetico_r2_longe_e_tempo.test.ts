import { expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import necessidades from '../../../dados/necessidades.json';
import { CicloDeVida } from '../../src/sim/fases';
/** Jogador de rotina VARIADA (anda, corre, pula, nada, caça, come fruta, usa poder), opção do relatório sorteada. */
function viver(luas: number, semente: number, rotina: Record<string, number>) {
  let s = semente; const r = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
  const c = new CicloDeVida((necessidades as any).fases, 386, r);
  const out: any[] = [];
  for (let t = 0; c.luas < luas; t++) {
    const h = ((t / 386) % 1) * 24, dia = h > 6 && h < 18;
    if (dia) for (const [k, porDia] of Object.entries(rotina)) if (r() < porDia / 193) c.viver(k as any, 1);
    const q = c.passo(1, dia ? 1 : 0, h > 21);
    if (q.abriuRelatorio) c.escolher(Math.floor(r() * 3));
    if (q.lua && [4, 12, 24, 48, 160].includes(c.luas)) out.push({ luas: c.luas, horas: +(t / 3600).toFixed(1), vel: +c.fator('velocidade').toFixed(2), pulo: +c.fator('pulo').toFixed(2), dano: +c.fator('dano').toFixed(2), sedeCorrer: +(c.receita()['sprint.sede'] ?? 1).toFixed(3) });
  }
  return { out, c };
}
it('rotina variada', () => {
  const misto = { andar: 60, correr: 30, pular: 6, nadar: 8, cacar: 2, fruta: 4, vento: 1 };
  let pior = 0;
  for (const sem of [11, 12, 13, 14]) { const v = viver(160, sem, misto); console.log(JSON.stringify(v.out)); pior = Math.max(pior, v.out[2].vel); }
  const g = viver(24, 12, misto).c;
  for (const L of [4, 24]) writeFileSync(`/tmp/claude-0/s/989411346146/scratchpad/wt/caca/cetico_r2_longe_e_tempo/ciclo${L}.json`, JSON.stringify(viver(L, 12, misto).c.exportar()));
  void g; expect(pior).toBeLessThan(1.4);
});
