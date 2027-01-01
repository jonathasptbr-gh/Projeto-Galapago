import { describe, expect, it } from 'vitest';
import { ALFA_BEIRA, BEIRA_LADO, JUNCO_HASTE, JUNCO_VAO, texturaBeira } from '../src/grama_textura';

/**
 * Lote L12 (B23): o cartão do junco engrossado na R6b enchia a imagem (14
 * hastes de 6,5–8 px coladas, o "facho"). A espessura fica; as hastes passam
 * a 8, espaçadas com vão de ar. A densidade do juncal (hastes por u²) é
 * conferida em `margem_molho_junco` (perto da do L7, pelos 5 molhos da touceira).
 */
const L = BEIRA_LADO;
const t = texturaBeira();
// O que o jogo desenha: a beira macia abaixo do corte não aparece.
const opaco = (x: number, y: number): boolean => t.dados[(y * t.largura + x) * 4 + 3] > ALFA_BEIRA * 255;
/** As faixas opacas da linha `y` da coluna do junco, como [início, fim]. */
function trechos(y: number): [number, number][] {
  const out: [number, number][] = [];
  let ini = -1;
  for (let x = 0; x <= L; x++) {
    const o = x < L && opaco(x, y);
    if (o && ini < 0) ini = x;
    if (!o && ini >= 0) {
      out.push([ini, x - 1]);
      ini = -1;
    }
  }
  return out;
}

describe('hastes espaçadas no cartão do junco', () => {
  it('cada haste tem o seu pé e as vizinhas guardam o vão na metade de baixo', () => {
    expect(trechos(0).length).toBe(t.hastesJunco);
    let menor = Infinity;
    for (let y = 0; y < L / 2; y++) {
      const tr = trechos(y);
      for (let i = 1; i < tr.length; i++) menor = Math.min(menor, tr[i][0] - tr[i - 1][1] - 1);
    }
    process.stdout.write(`L12 B23: ${t.hastesJunco} hastes, vão mínimo ${menor} px na metade de baixo\n`);
    expect(menor).toBeGreaterThanOrEqual(JUNCO_VAO);
  });

  it('o cartão tem ar: menos de 30% opaco (já teve 41%), com hastes de 6,5–8 px (±1) no pé', () => {
    let cheio = 0;
    for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) if (opaco(x, y)) cheio++;
    const fracao = cheio / (L * L);
    process.stdout.write(`L12 B23: cartão do junco ${(100 * fracao).toFixed(1)}% opaco\n`);
    expect(fracao).toBeLessThan(0.3);
    // A espessura não muda: o pé de cada haste tem 6,5–8 px (a conta do traço é em discos, ±1 px).
    for (const [a, b] of trechos(1)) {
      expect(b - a + 1).toBeGreaterThanOrEqual(Math.floor(JUNCO_HASTE[0]) - 1);
      expect(b - a + 1).toBeLessThanOrEqual(Math.ceil(JUNCO_HASTE[1]) + 1);
    }
  });

  it('as alturas variam pela largura', () => {
    // A ponta de cada haste: a linha mais alta com opaco na faixa do pé.
    const pes = trechos(0).map(([a, b]) => (a + b) / 2);
    const topos = pes.map((cx) => {
      let topo = 0;
      for (let y = 0; y < L; y++) for (let x = Math.max(0, Math.round(cx - 12)); x < Math.min(L, Math.round(cx + 12)); x++) if (opaco(x, y)) topo = y;
      return topo;
    });
    expect(Math.max(...topos) - Math.min(...topos)).toBeGreaterThan(L * 0.15);
  });
});
