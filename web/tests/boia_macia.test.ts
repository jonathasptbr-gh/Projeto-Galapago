import { describe, expect, it } from 'vitest';
import { ALFA_BEIRA, BEIRA_LADO, SEMENTE_BEIRA, alfaNoNivel, mipsDaBeira, texturaBeira } from '../src/grama_textura';
import { BEIRA_COLUNAS, CARTAO_AGRIAO, CARTAO_FOLHAS, CARTAO_NENUFAR, CARTAO_NENUFAR_FLOR } from '../src/sim/mapa/beira_plantas';

/** FM2 — o que boia, macio: nenúfar, agrião e folhas em pincelada, do tamanho e da cor de cada um, sem sumir de longe. */
const L = BEIRA_LADO, SEMENTES = [SEMENTE_BEIRA, 7, 42, 2026];
const PLANTAS = [['nenúfar', CARTAO_NENUFAR], ['nenúfar em flor', CARTAO_NENUFAR_FLOR], ['agrião', CARTAO_AGRIAO], ['folhas', CARTAO_FOLHAS]] as const;
const atlas = new Map(SEMENTES.map((s) => [s, texturaBeira(s)]));
const texel = (s: number, col: number, x: number, y: number): Uint8Array => {
  const t = atlas.get(s)!, k = (y * t.largura + col * L + x) * 4;
  return t.dados.subarray(k, k + 4);
};
const alfa = (s: number, col: number, x: number, y: number): number => texel(s, col, x, y)[3] / 255;
/** Cada texel que o jogo desenha na coluna. */
const desenhados = (s: number, col: number): { x: number; y: number; cor: Uint8Array }[] => {
  const out = [];
  for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) if (alfa(s, col, x, y) > ALFA_BEIRA) out.push({ x, y, cor: texel(s, col, x, y) });
  return out;
};

describe.each(PLANTAS)('o que boia, macio: %s', (nome, col) => {
  it.each(SEMENTES)('semente %i: o alfa desce em volta da silhueta, e nada acaba em bico nem em fio de um texel', (s) => {
    let beiras = 0, pior = 0, fio = 0;
    const cheio = (x: number, y: number): boolean => alfa(s, col, x, y) > ALFA_BEIRA;
    for (const { x, y } of desenhados(s, col)) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (cheio(x + dx, y + dy)) continue;
        beiras++;
        pior = Math.max(pior, alfa(s, col, x, y) - alfa(s, col, x + dx, y + dy));
      }
      if (![[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([i, j]) => cheio(x + i, y + j) && cheio(x + i + 1, y + j) && cheio(x + i, y + j + 1) && cheio(x + i + 1, y + j + 1))) fio++;
    }
    expect(beiras).toBeGreaterThan(200);
    expect(pior).toBeLessThan(0.45);
    // A folha caída de ponta aguda tinha de 16 em diante.
    expect(fio).toBeLessThan(12);
  });

  it.each(SEMENTES)('semente %i: cada folha enche o círculo dela, e de longe a planta tem a área de perto', (s) => {
    const t = atlas.get(s)!, px = desenhados(s, col), G = 128;
    const circulos = t.folhas.filter((f) => f.col === col).reduce((a, f) => a + Math.PI * f.r * f.r, 0);
    // O corte tira um décimo do nenúfar; a folha caída é estreita; no agrião entram o cabinho e a flor.
    const [de, ate] = nome === 'folhas' ? [0.3, 0.48] : nome === 'agrião' ? [1, 1.3] : [0.84, 0.94];
    expect(px.length / circulos).toBeGreaterThan(de);
    expect(px.length / circulos).toBeLessThan(ate);
    const niveis = mipsDaBeira(t);
    for (const lod of [0.8, 1, 1.6, 2, 2.7]) {
      const a = Math.floor(lod), f = lod - a;
      let n = 0;
      for (let i = 0; i < G * G; i++) {
        const u = (col + ((i % G) + 0.5) / G) / BEIRA_COLUNAS, v = (Math.floor(i / G) + 0.5) / G;
        if (alfaNoNivel(niveis[a], u, v) * (1 - f) + alfaNoNivel(niveis[a + 1], u, v) * f > ALFA_BEIRA) n++;
      }
      expect(Math.abs(n / px.length - 1), `lod ${lod}`).toBeLessThan(0.15);
    }
  });
});

describe('a cor e a luz do que boia', () => {
  it.each(SEMENTES)('semente %i: nenúfar verde-escuro, agrião verde-claro, flor branca de miolo amarelo e folhas de outono', (s) => {
    const parte = (col: number, e: (c: Uint8Array) => boolean): number => { const d = desenhados(s, col); return d.filter(({ cor }) => e(cor)).length / d.length; };
    const verde = ([r, g, b]: Uint8Array): boolean => g > 1.2 * r && g > 1.5 * b, branca = ([r, , b]: Uint8Array): boolean => r > 175 && b > 150;
    expect(parte(CARTAO_NENUFAR, (c) => verde(c) && c[1] < 165)).toBeGreaterThan(0.99);
    expect(parte(CARTAO_AGRIAO, (c) => c[1] > 100 && c[1] > c[0])).toBeGreaterThan(0.8);
    expect(parte(CARTAO_AGRIAO, (c) => c[1] > 145)).toBeGreaterThan(0.45);
    // O cachinho de flor no meio de alguns raminhos.
    expect(desenhados(s, CARTAO_AGRIAO).filter(({ cor }) => cor[0] > 200 && cor[2] > 190).length).toBeGreaterThan(15);
    expect(parte(CARTAO_NENUFAR_FLOR, branca)).toBeGreaterThan(0.1);
    expect(parte(CARTAO_NENUFAR_FLOR, branca)).toBeLessThan(0.25);
    expect(parte(CARTAO_NENUFAR_FLOR, ([r, g, b]) => r > 190 && g > 150 && b < 110)).toBeGreaterThan(0.005);
    expect(parte(CARTAO_FOLHAS, ([r, g, b]) => b < 0.75 * Math.max(r, g))).toBeGreaterThan(0.95);
  });

  it.each(SEMENTES)('semente %i: o corte do nenúfar abre de quinas redondas na beira da folha', (s) => {
    const folhas = atlas.get(s)!.folhas.filter((f) => f.col === CARTAO_NENUFAR);
    // O vão do corte (px) numa volta a `q` do raio: reto, ele cresce ~1 px de 0,8 a 0,9.
    const vao = (f: { cx: number; cy: number; r: number }, q: number): number => {
      let n = 0;
      for (let i = 0; i < 720; i++) {
        const a = (i * Math.PI) / 360;
        if (alfa(s, CARTAO_NENUFAR, Math.floor(f.cx + Math.cos(a) * f.r * q), Math.floor(f.cy + Math.sin(a) * f.r * q)) <= ALFA_BEIRA) n++;
      }
      return (n / 720) * 2 * Math.PI * f.r * q;
    };
    expect(folhas.reduce((t, f) => t + vao(f, 0.9) - vao(f, 0.8), 0) / folhas.length).toBeGreaterThan(1.9);
  });

  it.each(SEMENTES)('semente %i: toda folha de nenúfar e toda folha caída têm a nervura mais clara', (s) => {
    for (const f of atlas.get(s)!.folhas) {
      if (f.col === CARTAO_AGRIAO) continue;
      const claro: number[] = [];
      for (const { x, y, cor } of desenhados(s, f.col)) {
        const d = Math.hypot(x + 0.5 - f.cx, y + 0.5 - f.cy) / f.r;
        if (f.col === CARTAO_FOLHAS ? d < 0.5 : d > 0.4 && d < 0.7) claro.push(cor[0] + cor[1] + cor[2]);
      }
      claro.sort((a, b) => a - b);
      expect(claro[Math.floor(claro.length * 0.95)] / claro[claro.length >> 1], `coluna ${f.col}`).toBeGreaterThan(1.07);
    }
  });

  it('vistos de cima: a folha de baixo do cartão não é mais escura que a do alto', () => {
    // Na planta em pé, o pé é escuro (0,55 do alto). Muitas sementes: a cor de cada folha é sorteada.
    const muitas = Array.from({ length: 24 }, (_, i) => texturaBeira(i + 1));
    for (const [nome, col] of PLANTAS) {
      const luz = [0, 0], n = [0, 0];
      for (const t of muitas) {
        for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
          const k = (y * t.largura + col * L + x) * 4, lado = y < 50 ? 0 : y > 78 ? 1 : -1;
          if (lado < 0 || t.dados[k + 3] <= ALFA_BEIRA * 255) continue;
          luz[lado] += t.dados[k + 1]; n[lado]++;
        }
      }
      expect(luz[0] / n[0] / (luz[1] / n[1]), nome).toBeGreaterThan(0.9);
    }
  }, 30000);
});
