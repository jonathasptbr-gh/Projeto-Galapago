import { expect, it } from 'vitest';
import { vida, instante } from './r2_necessidades_longo_apoio';
const base = { fome: 1, sede: 1, sono: 0.4, vida: 1, venenoS: 0, queimaduraS: 0, apagada: false };
const ciclo: any = { idadeDias: 3, luas: 0 };
function dorme(nome: string, seg: number, nec: any, lugarC = 0, dormindo = true) {
  const v = vida({ segundos: seg, mundo: { lugarC } });
  v.s.restaurarVida({ necessidades: { ...base, ...nec }, ciclo, afinidade: .5, recusas: {}, dormindo, molhado: 0 });
  let t = 0, cheio = -1, acordou = -1, claro = -1, frio = 0; let morreu = -1;
  for (; t < 3600; t += .05) { v.passo(); const e = v.est();
    if (e.icones.includes('frio')) frio += .05;
    if (claro < 0 && v.tempo.estado().luzSolar >= .3) claro = t;
    if (cheio < 0 && e.sono >= e.vida - .0015 && claro >= 0) cheio = t;
    if (e.morta) { morreu = t; break; }
    if (acordou < 0 && !e.dormindo) { acordou = t; break; } }
  const e = v.est();
  console.log(nome, 'claro aos', claro.toFixed(0), 's | sono cheio com luz aos', cheio.toFixed(0), 's | acordou aos', acordou.toFixed(0), 's | morreu aos', morreu.toFixed(0), 's | frio', frio.toFixed(0), 's | fim', { fome: e.fome, sede: e.sede, sono: e.sono, vida: e.vida, dormindo: e.dormindo, sentida: e.sentidaC, h: v.tempo.estado().hora.toFixed(1) });
  return { cheio, acordou, morreu };
}
it('acorda de dia com o sono cheio', () => {
  const a = dorme('inteira, primavera, noite', instante(20, 22), {});
  const b = dorme('ferida 40%, primavera, 9 h', instante(20, 9), { vida: .4, fome: .4, sede: .4, sono: .1 });
  const c = dorme('ferida 40%, APAGADA, 9 h', instante(20, 9), { vida: .4, fome: .4, sede: .4, sono: 0, apagada: true });
  const d = dorme('inteira, INVERNO, noite', instante(98, 22), {});
  const e = dorme('inteira, INVERNO, fome 0.6', instante(98, 22), { fome: .6, sede: .6 });
  const f = dorme('inteira, inverno 9h', instante(98, 9), {});
  for (const r of [a, b, c, d, e, f]) expect.soft(r.acordou >= 0 && r.acordou - r.cheio < 5, `sono cheio ${r.cheio.toFixed(0)} acordou ${r.acordou.toFixed(0)} morreu ${r.morreu.toFixed(0)}`).toBe(true);
}, 160000);
