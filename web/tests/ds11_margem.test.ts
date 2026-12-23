import { afterEach, describe, expect, it } from 'vitest';
import { baciasDescritasNaArea } from '../src/sim/mapa/hidrografia';
import { aguaFixaEm, alturaProcedural, baseJogo } from '../src/sim/mapa/relevo';
import { MARGEM_NO_CHAO, RELEVO_NOVO } from '../src/sim/mapa/relevo_opcao';
import { riosNoVale } from './apoio/rios_no_vale';

/**
 * DS11: com a MARGEM SEGUE O CHÃO ligada, a lâmina do rio recua no lado que
 * sobe e avança no que baixa. A igualdade com ela desligada é do `rt8_relevo`.
 */
const SEMENTES = [42, 20261130, 7, 1, 2, 3, 99, 1234];

afterEach(() => {
  MARGEM_NO_CHAO.ligada = false;
  RELEVO_NOVO.ligada = false;
});

/** Meia largura (u) da água de cada lado de cada rio perto do centro, a cada 8 u, e a altura do chão do lado acima dela. */
function margens(s: number): Array<{ largura: number; acima: number; rio: number }> {
  const out: Array<{ largura: number; acima: number; rio: number }> = [];
  let rio = 0;
  for (const b of baciasDescritasNaArea(-300, -300, 300, 300, s, baseJogo)) for (const r of b.rios) {
    rio++;
    const n = r.niveis.length;
    for (let i = 6; i < n * 0.86; i += 4) {
      const x = r.pontos[i * 2], z = r.pontos[i * 2 + 1], sx = r.pontos[i * 2 + 2] - r.pontos[i * 2 - 2], sz = r.pontos[i * 2 + 3] - r.pontos[i * 2 - 1], l = Math.hypot(sx, sz) || 1;
      for (const q of [1, -1]) {
        let largura = 0;
        while (largura < 5 && aguaFixaEm(x - (sz / l) * q * (largura + 0.05), z + (sx / l) * q * (largura + 0.05), s)) largura += 0.1;
        // Lagoa ou outro rio colado: não é a margem deste.
        if (largura < 0.2 || largura >= 4) continue;
        let acima = 0;
        for (const d of [2, 4]) acima += (baseJogo(x - (sz / l) * q * (r.raios[i] * 0.7 + d), z + (sx / l) * q * (r.raios[i] * 0.7 + d), s) - r.niveis[i]) / 2;
        out.push({ largura: largura / (r.raios[i] * 0.7), acima, rio });
      }
    }
  }
  return out;
}

/** Correlação entre a altura do lado e a largura dele, com a média de cada rio descontada. */
function correlacao(m: ReturnType<typeof margens>): number {
  let xy = 0, xx = 0, yy = 0;
  for (const k of new Set(m.map((p) => p.rio))) {
    const d = m.filter((p) => p.rio === k), a = d.reduce((t, p) => t + p.acima, 0) / d.length, b = d.reduce((t, p) => t + p.largura, 0) / d.length;
    for (const p of d) {
      const u = Math.max(-0.6, Math.min(0.6, p.acima - a)), v = p.largura - b;
      xy += u * v; xx += u * u; yy += v * v;
    }
  }
  return xy / Math.sqrt(xx * yy);
}

const media = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe('DS11: a margem acompanha o chão', () => {
  it.each(SEMENTES)('semente %i: recua onde a borda sobe, entra onde baixa, e o rio não muda de largura média', (s) => {
    const antes = margens(s);
    MARGEM_NO_CHAO.ligada = true;
    const depois = margens(s);
    expect(depois.length).toBeGreaterThan(200);
    expect(correlacao(depois)).toBeLessThan(correlacao(antes) - 0.25);
    expect(Math.abs(media(depois.map((p) => p.largura)) / media(antes.map((p) => p.largura)) - 1)).toBeLessThan(0.06);
  });

  it.each(SEMENTES.slice(0, 4))('semente %i: com o relevo novo, o rio só desce, não seca e corre no fundo', (s) => {
    const antes = riosNoVale(-200, -200, 200, 200, s);
    RELEVO_NOVO.ligada = true;
    MARGEM_NO_CHAO.ligada = true;
    const r = riosNoVale(-200, -200, 200, 200, s);
    expect(r.pontos).toBeGreaterThanOrEqual(antes.pontos - 1);
    expect(r.sobe).toBeLessThanOrEqual(antes.sobe);
    expect(r.crista).toBe(0);
    expect(r.umLado / r.pontos).toBeLessThan(0.01);
    expect(Number.isFinite(alturaProcedural(0, 0, s))).toBe(true);
  });
});
