// O passeio sozinho (autonomia) contra a marcha pedida: giro por passo e freio do chão / da fase.
import { expect, it } from 'vitest';
import acoes from '../../../dados/acoes.json';
import terrenos from '../../../dados/terrenos.json';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { Mundo, type Terrenos } from '../../src/sim/mundo';
import { Rng } from '../../src/sim/rng';
const mundo = () => Mundo.criar({ celula_px: 32, celulas: Array.from({ length: 60 }, () => ','.repeat(60)) }, terrenos as unknown as Terrenos);
const novo = (s: number) => { const c = new Corpo(acoes as unknown as Defs); c.rng = new Rng(s); c.pos = { x: 960, y: 960 }; return c; };
const LIM = 720 / 60 + 0.5; // giro_max_graus_s num passo
it('passeando, ela vira no ritmo do traço (até 12 graus por passo)', () => {
  let n = 0, maior = 0; const S = 600; const m = mundo(); const c = novo(3);
  for (let k = 0, a = Math.atan2(c.olhar.y, c.olhar.x); k < S * 60; k++) { c.passo(1 / 60, m, []); const b = Math.atan2(c.olhar.y, c.olhar.x); const d = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) * 57.2958; a = b; if (d > LIM) n++; maior = Math.max(maior, d); }
  console.log(`ESPERADO 0 viradas acima de ${LIM} graus num passo; OBTIDO ${n} em ${S / 60} min, a maior de ${maior.toFixed(0)} graus`);
  expect(n).toBe(0);
});
it('passeando, a neve funda e a fase freiam como na marcha', () => {
  const vel = (fase: number, chao: number, rota: boolean) => { const m = mundo(), c = novo(5); c.fatorVelocidade = fase; c.terreno = { fatorVelocidade: () => chao, ganhoEnergia: () => 0 }; if (rota) c.tracar([0, 10, 20, 30, 40].map((d) => ({ x: 960 + d, y: 960 })), m, true, []); let v = 0; for (let k = 0; k < (rota ? 60 : 1200); k++) { const p = c.pos; c.passo(1 / 60, m, []); v = Math.max(v, Math.hypot(c.pos.x - p.x, c.pos.y - p.y) * 60 / 32); } return v; };
  const base = vel(1, 1, false), ruins: string[] = [];
  for (const [nome, f, t] of [['bola de pelo', 0.7, 1], ['bola de pelo com sede zerada', 0.42, 1], ['chão a 0,5', 1, 0.5]] as const) { const v = vel(f, t, false); console.log(`${nome}: passeio ${v.toFixed(2)} m/s (ESPERADO ${(base * f * t).toFixed(2)}); caminhada pedida ${vel(f, t, true).toFixed(2)} (adulta, chão seco ${vel(1, 1, true).toFixed(2)})`); if (v > base * f * t * 1.05) ruins.push(nome); }
  expect(ruins).toEqual([]);
});
