import { describe, expect, it } from 'vitest';
import { FORMA_PEDRA, secaoTronco, type EstacaoTronco } from '../src/sim/agua_corte';
import { pedraNoRio, rotaDeNado, secaoPedra, troncoNaAgua, type AguaNado, type Capsula } from '../src/sim/agua_esteira';
import { obstaculosNaAgua } from '../src/sim/agua_fluidez';

/**
 * B45/B45b (o que ficou): os botões do tronco, do nado e da pedra no rio, e a
 * seção do objeto na linha d'água (lida pelo contorno do AG1b e pelos botões).
 */
describe('B45 — LOBO NO TRONCO NA ÁGUA e o nado', () => {
  it('LOBO NO TRONCO NA ÁGUA e o trecho de nado (rio acima no rio; água parada no lago)', () => {
    const cap = { ax: 0, az: 0, bx: 3, bz: 0, r: 0.15 };
    const lista = [
      { cap, corr: { fx: 0, fz: 1, v: 0.4 }, pedra: false },
      { cap, corr: { fx: 0, fz: 1, v: 1.2 }, pedra: true },
      { cap, corr: { fx: 0, fz: 1, v: 0.9 }, pedra: false },
    ];
    expect(troncoNaAgua(lista)).toBe(lista[2]);
    expect(troncoNaAgua([lista[1]])).toBeNull();
    // Mais tronco dentro d'água vence o rio mais rápido; menos de um terço na água não conta.
    const longe = { cap: { ax: 10, az: 0, bx: 13, bz: 0, r: 0.15 }, corr: { fx: 0, fz: 1, v: 0.5 }, pedra: false };
    const molhado = (x: number): boolean => x >= 10 || x < 0.7;
    expect(troncoNaAgua([...lista, longe], molhado)).toBe(longe);
    expect(troncoNaAgua(lista, molhado)).toBe(lista[2]);
    expect(troncoNaAgua(lista, () => false)).toBeNull();
    // Rio de 6 u de largura em x ∈ [0, 6], correndo para +z a 0,8 u/s; lago em x ∈ [20, 30].
    const agua = (x: number, z: number): AguaNado | null => {
      if (x >= 0 && x <= 6 && Math.abs(z) < 30) return { prof: 0.6, v: 0.8, fx: 0, fz: 1 };
      if (x >= 20 && x <= 30 && Math.abs(z) < 5) return { prof: 0.6, v: 0, fx: 0, fz: 0 };
      return null;
    };
    const r = rotaDeNado(agua, 3, 0, true)!;
    expect(r.v).toBeCloseTo(0.8, 6);
    // Rio acima: −z.
    expect(r.para[1] - r.de[1]).toBeLessThan(-2.5);
    const l = rotaDeNado(agua, 12, 0, false)!;
    expect(l.de[0]).toBeGreaterThanOrEqual(20);
    expect(Math.hypot(l.para[0] - l.de[0], l.para[1] - l.de[1])).toBeGreaterThanOrEqual(3);
    expect(rotaDeNado(() => null, 0, 0, true, 5)).toBeNull();
  });
});

describe('B45b — o objeto meio afundado: a seção na linha d\'água', () => {
  const R = 0.5;
  const bola: Capsula = { ax: 0, az: 0, bx: 0, bz: 0, r: R };

  it('pedra: o raio na linha d\'água é o da esfera cortada, √(R² − (nível − centro)²), e a força cai ao afundar', () => {
    // Meia esfera de raio R (altura R, base em y = 0): a conta é a da esfera exata.
    for (const h of [0.05, 0.2, 0.3, 0.375, 0.45]) {
      const s = secaoPedra(bola, 0, R, h)!;
      expect(s.cap.r).toBeCloseTo(Math.sqrt(R * R - h * h), 10);
      expect(s.fervura).toBe(0);
    }
    // 3/4 dentro d'água: o círculo do topo NÃO tem o raio todo.
    const tres = secaoPedra(bola, 0, R, 0.75 * R)!;
    expect(tres.cap.r).toBeLessThan(0.7 * R);
    expect(tres.forca).toBeCloseTo(0.5, 10);
    // A força cai conforme afunda.
    let antes = 2;
    for (let h = 0.01; h < R; h += 0.05) {
      const s = secaoPedra(bola, 0, R, h)!;
      expect(s.forca).toBeLessThan(antes);
      antes = s.forca;
    }
    // Base acima da água (pedra na beira, chão seco embaixo): a pegada inteira, força cheia.
    expect(secaoPedra(bola, 0.1, R, 0)).toEqual({ cap: bola, forca: 1, fervura: 0 });
    // Pedra alongada (cápsula): o segmento encolhe junto, em volta do centro.
    const ovo: Capsula = { ax: -0.2, az: 0, bx: 0.2, bz: 0, r: 0.4 };
    const o = secaoPedra(ovo, 0, 0.6, 0.3)!;
    const q = Math.sqrt(1 - 0.25);
    expect(o.cap.bx - o.cap.ax).toBeCloseTo(0.4 * q, 10);
    expect(o.cap.r).toBeCloseTo(0.4 * q, 10);
  });

  it('pedra inteira abaixo da água: só a fervura (sem força de anel ou V), sumindo com a lâmina por cima', () => {
    const raso = secaoPedra(bola, 0, R, R + 0.02)!;
    expect(raso.forca).toBe(0);
    expect(raso.fervura).toBeGreaterThan(0.9);
    const fundo = secaoPedra(bola, 0, R, R + 0.3)!;
    expect(fundo.fervura).toBeLessThan(raso.fervura);
    expect(secaoPedra(bola, 0, R, R + 2)).toBeNull();
  });

  it('tronco inclinado: a cápsula só no trecho que cruza a água, a largura cheia onde o eixo cruza o nível', () => {
    // Raiz em (0, 0), 4 u para +x; o eixo a `y` do nível na raiz, descendo 0,15 rad; raio 0,2.
    const tg = Math.tan(0.15);
    const reta = (y: number, desce: number): EstacaoTronco[] =>
      Array.from({ length: 25 }, (_, i) => ({ x: i / 6, y: y - (i / 6) * desce, z: 0, r: 0.2, nivel: 0 }));
    const s = secaoTronco(reta(0.5, tg))!;
    // O fundo toca a água em 0,3/tg; o topo só afundaria em 0,7/tg (> 4: a ponta fica com o topo de fora).
    expect(s.cap.ax - s.cap.r).toBeCloseTo(0.3 / tg, 6);
    expect(s.cap.bx + s.cap.rb!).toBeCloseTo(4, 6);
    // A raiz em terra, acima da água, não entra; a ponta que sai da água marca tanto quanto a outra.
    expect(s.cap.ax).toBeGreaterThan(2);
    expect(s.forca).toBe(1);
    // Deitado reto com o eixo 0,1 acima do nível: a largura do corte é √(r² − 0,1²), de ponta a ponta.
    const reto = secaoTronco(reta(0.1, 0))!, w = Math.sqrt(0.04 - 0.01);
    expect(reto.cap).toMatchObject({ ma: 1, mb: 1 });
    for (const [n, v] of [[reto.cap.r, w], [reto.cap.rb!, w], [reto.cap.ax, w], [reto.cap.bx, 4 - w]]) expect(n).toBeCloseTo(v, 10);
    // Todo acima da água (ponte): nada; todo abaixo: a fervura.
    expect(secaoTronco(reta(1.2, 0.05))).toBeNull();
    const fundo = secaoTronco(reta(-0.3, 0.05))!;
    expect(fundo.forca).toBe(0);
    expect(fundo.fervura).toBeGreaterThan(0);
  });

  it('obstaculosNaAgua corta no chunk pela base e pelo nível; sem y, a pegada de antes', () => {
    const agua = (x: number, z: number) => (Math.hypot(x, z) < 5 ? { nivel: 1, direcao: { x: 1, y: 0 }, declive: 0.03, tipo: 'rio' as const } : null);
    const base = { tipo: 'rocha', x: 0, z: 0, escala: [0.5, 0.5, 0.5], giro: 0 };
    const [inteira] = obstaculosNaAgua([base], agua);
    expect(inteira.forca).toBeUndefined();
    const H = FORMA_PEDRA.Rochas.alto * 0.5;
    const [meia] = obstaculosNaAgua([{ ...base, y: 1 - 0.75 * H }], agua);
    expect(meia.cap!.r).toBeCloseTo(inteira.cap!.r * Math.sqrt(1 - 0.75 ** 2), 6);
    expect(meia.forca).toBeCloseTo(0.5, 6);
    expect(meia.corr!.v).toBeGreaterThan(0.3);
    const [afundada] = obstaculosNaAgua([{ ...base, y: 1 - H - 0.05 }], agua);
    expect(afundada.forca).toBe(0);
    expect(afundada.fervura).toBeGreaterThan(0.5);
    // Funda demais: nem a fervura.
    expect(obstaculosNaAgua([{ ...base, y: -3 }], agua)[0]).not.toHaveProperty('cap');
  });
});

describe('B45b — LOBO NO RIO COM PEDRA', () => {
  it('LOBO NO RIO COM PEDRA prefere a pedra sem copa por cima', () => {
    const corr = { fx: 1, fz: 0, v: 0.6 };
    const sob = { cap: { ax: 0, az: 0, bx: 0, bz: 0, r: 0.3 }, corr: { ...corr, v: 1.2 }, pedra: true };
    const aberta = { cap: { ax: 20, az: 0, bx: 20, bz: 0, r: 0.3 }, corr, pedra: true };
    expect(pedraNoRio([sob, aberta])).toBe(sob);
    expect(pedraNoRio([sob, aberta], undefined, (x) => x > 10)).toBe(aberta);
    // Sem nenhuma a céu aberto, a regra de antes.
    expect(pedraNoRio([sob, aberta], undefined, () => false)).toBe(sob);
    // A pedra inteira abaixo da água (só ferve, sem V) fica por último, mesmo a céu aberto.
    const afundada = { ...aberta, fervura: 0.8 };
    expect(pedraNoRio([sob, afundada], undefined, (x) => x > 10)).toBe(sob);
    expect(pedraNoRio([afundada])).toBe(afundada);
  });
});
