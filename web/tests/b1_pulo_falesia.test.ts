/**
 * RV-B B1: o pouso do pulo MANUAL (toque duplo) passa pela mesma regra do
 * automático (`Mundo.pousoValido`): até `puloSobe` acima da decolagem, nunca
 * na falésia. Antes, o lobo barrado na base de um paredão de 6 u terminava
 * em cima dele.
 */
import { describe, expect, it } from 'vitest';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Mundo, REGRA_RELEVO, type Terrenos } from '../src/sim/mundo';
import { criarCampoNiveis } from '../src/sim/niveis';
import { Rng } from '../src/sim/rng';
import { v2 } from '../src/sim/vec';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';

const terrenos = terrenosJson as unknown as Terrenos;
const acoes = acoesJson as unknown as Defs;
const DT = 1 / 30;
const LARG = 14;
const ALT = 4;
const GRAMA = Array.from({ length: ALT }, () => ','.repeat(LARG));

function mundoCom(y: (x: number) => number): Mundo {
  const relevo = criarCampoNiveis([0, 0], LARG, ALT, 4, y);
  return Mundo.criar({ celula_px: 32, celulas: GRAMA, relevo }, terrenos);
}

/** Paredão: chão em 0,4 até x = 5 células, topo em 6,4 a partir de 5,5. */
const paredao = (x: number): number => (x <= 5 ? 0.4 : x >= 5.5 ? 6.4 : 0.4 + (x - 5) * 12);
/** Ressalto baixo (dentro do pulo), mais em pé que a encosta que se sobe a pé. */
const ressalto = (x: number): number => 0.4 + Math.min(1, Math.max(0, (x - 5) * 4)) * 0.78;

function pularContra(m: Mundo): { c: Corpo; decolagem: number } {
  const c = new Corpo(acoes);
  c.rng = new Rng(5);
  c.pos = v2(100, 48);
  c.comandar({ acao: 'mover', pontos: [v2(400, 48)] }, m, []);
  // anda até ser barrado na base
  for (let t = 0; t < 3; t += DT) c.passo(DT, m, []);
  expect(c.pos.x).toBeLessThan(5.5 * 32);
  const decolagem = m.alturaEm(c.pos);
  expect(c.comandar({ acao: 'pular' }, m, []).startsWith('ok')).toBe(true);
  for (let t = 0; t < 2; t += DT) c.passo(DT, m, []);
  expect(c.noAr()).toBe(false);
  return { c, decolagem };
}

describe('B1: pouso do pulo manual', () => {
  it('não sobe falésia mais alta que puloSobe', () => {
    const m = mundoCom(paredao);
    const { c, decolagem } = pularContra(m);
    expect(m.alturaEm(c.pos) - decolagem).toBeLessThanOrEqual(REGRA_RELEVO.puloSobe + 1e-6);
    expect(m.falesiaEm(c.pos)).toBe(false);
  });

  it('o ressalto dentro do pulo continua vencível pelo pulo manual', () => {
    const m = mundoCom(ressalto);
    const { c } = pularContra(m);
    expect(c.pos.x).toBeGreaterThan(5.5 * 32);
  });
});
