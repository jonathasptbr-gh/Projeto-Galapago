/**
 * V2 (operador, 2026-12-14): a brisa comum se vê nas plantas e as rajadas do
 * clima passam pela grama como ondas no rumo do vento, as MESMAS que empurram
 * as árvores. Lógica pura: `sim/vento_porte` e `sim/vento`.
 */
import { describe, expect, it } from 'vitest';
import { Vento } from '../src/sim/vento';
import {
  PORTES,
  RAJADAS_MAX,
  RAJADA_ONDA,
  RAJADA_VELOCIDADE,
  balancoDaPonta,
  rajadaEm,
  totalDoVento,
} from '../src/sim/vento_porte';
import ventoJson from '../src/data/vento.json';

/** Vaivém (máximo − mínimo da ponta, u) de uma planta parada em `ao` por 20 s. */
function vaivem(porte: (typeof PORTES)[keyof typeof PORTES], altura: number, forca: number, ao: number, rajada = 0): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (let t = 0; t < 20; t += 0.02) {
    const d = balancoDaPonta(porte, altura, forca, t, ao, ao * 0.7, rajada);
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  return hi - lo;
}

/** A força da brisa comum do clima limpo (sem rajada), como o `main` a lê. */
function brisaComum(): number {
  const v = new Vento(ventoJson);
  let soma = 0;
  let n = 0;
  // Fora do vento forte (os primeiros segundos do ciclo dele são o pico).
  for (let k = 0; k < 400; k++) {
    v.avancar(0.1);
    if (v.tempo > 8 && v.tempo < 40) {
      soma += v.uniformizar().forca;
      n++;
    }
  }
  return soma / n;
}

/** Um píxel na câmera padrão: 25 u de altura de vista em ~800 px de tela. */
const PIXEL = 25 / 800;

describe('V2 — a brisa comum se vê', () => {
  const forca = brisaComum();

  it('a brisa do dia limpo é fraca (~0,2) e ainda assim balança a ponta alguns píxeis', () => {
    expect(forca).toBeGreaterThan(0.1);
    expect(forca).toBeLessThan(0.3);
    // Capim de campo (0,4 u) e junco (1,2 u): o vaivém passa de 1,5 e de 3 px.
    expect(vaivem(PORTES.capim, 0.4, forca, 3)).toBeGreaterThan(1.5 * PIXEL);
    expect(vaivem(PORTES.junco, 1.2, forca, 3)).toBeGreaterThan(3 * PIXEL);
    expect(vaivem(PORTES.taboa, 1.65, forca, 3)).toBeGreaterThan(3 * PIXEL);
  });

  it('sem virar tempestade: a brisa fica bem abaixo do teto de cada porte', () => {
    for (const [nome, porte] of Object.entries(PORTES)) {
      let m = 0;
      for (let t = 0; t < 20; t += 0.05) m = Math.max(m, Math.abs(balancoDaPonta(porte, 0.6, forca, t, 2, 1)));
      expect(m, nome).toBeLessThan(0.75 * porte.teto);
    }
  });

  it('a força certa para cada porte: o arbusto quase parado, o capim solto', () => {
    const capim = vaivem(PORTES.capim, 0.8, forca, 1);
    const junco = vaivem(PORTES.junco, 0.8, forca, 1);
    const arbusto = vaivem(PORTES.arbusto, 0.8, forca, 1);
    expect(capim).toBeGreaterThan(junco);
    expect(junco).toBeGreaterThan(2 * arbusto);
  });

  it('a calmaria quase não mexe (vento ~0)', () => {
    expect(vaivem(PORTES.capim, 0.4, 0, 3)).toBeLessThan(0.02);
  });
});

describe('V2 — a rajada atravessa a grama em ondas', () => {
  it('as bandas do shader dão a mesma rajada que a árvore sente no animal', () => {
    const v = new Vento(ventoJson);
    const aqui = { x: 37, y: -12 };
    v.centro = aqui;
    const bandas = new Float32Array(RAJADAS_MAX * 4);
    let maior = 0;
    // A primeira banda nasce no construtor, antes do `centro`: espera ela sair
    // (percurso ÷ velocidade ≈ 28 s) e compara as que nasceram atrás do animal.
    for (let k = 0; k < 600; k++) {
      v.avancar(0.1);
      if (v.tempo < 30) continue;
      v.bandasDeRajada(bandas, RAJADAS_MAX, aqui, 1);
      const arvore = v.uniformizar(aqui).frente_total;
      expect(rajadaEm(bandas, aqui.x, aqui.y)).toBeCloseTo(Math.min(arvore, 1.2), 3);
      maior = Math.max(maior, arvore);
    }
    expect(maior).toBeGreaterThan(0.2);
  });

  it('a rajada chega ao animal longe da origem do mundo (antes nascia só em volta dela)', () => {
    const v = new Vento(ventoJson);
    const longe = { x: 480, y: -730 };
    const bandas = new Float32Array(RAJADAS_MAX * 4);
    let maior = 0;
    for (let k = 0; k < 400; k++) {
      v.centro = longe;
      v.avancar(0.1);
      v.bandasDeRajada(bandas, RAJADAS_MAX, longe, 1);
      maior = Math.max(maior, rajadaEm(bandas, longe.x, longe.y), v.uniformizar(longe).frente_total);
    }
    expect(maior).toBeGreaterThan(0.2);
  });

  it('a banda anda no rumo do vento, na velocidade da rajada do clima', () => {
    const v = new Vento(ventoJson);
    const aqui = { x: -15, y: 22 };
    v.centro = aqui;
    const bandas = new Float32Array(RAJADAS_MAX * 4);
    v.avancar(2);
    // Só a banda mais perto: o pico dela ao longo do rumo, antes e depois de 1 s.
    const picoNoRumo = (): number => {
      v.bandasDeRajada(bandas, 1, aqui, 1);
      const dx = bandas[2];
      const dz = bandas[3];
      const n = Math.hypot(dx, dz);
      let melhor = -1;
      let s = 0;
      for (let a = -40; a <= 40; a += 0.05) {
        const r = rajadaEm(bandas, aqui.x + (dx / n) * a, aqui.y + (dz / n) * a);
        if (r > melhor) { melhor = r; s = a; }
      }
      return s;
    };
    const a = picoNoRumo();
    v.avancar(1);
    const b = picoNoRumo();
    expect(b - a).toBeCloseTo(ventoJson.rajada.velocidade, 1);
  });

  it('ondinhas correm dentro da banda no rumo do vento', () => {
    const r = 0.6;
    const crista = (t: number): number => {
      let melhor = -Infinity;
      let ao = 0;
      for (let x = 0; x < RAJADA_ONDA; x += 0.01) {
        // Sem brisa nem vaivém: só a parte da rajada.
        const v = totalDoVento(0, t, x, 0, 0, r) - totalDoVento(0, t, x, 0, 0, 0);
        if (v > melhor) { melhor = v; ao = x; }
      }
      return ao;
    };
    const andou = (((crista(1.3) - crista(1)) % RAJADA_ONDA) + RAJADA_ONDA) % RAJADA_ONDA;
    expect(andou).toBeCloseTo(RAJADA_VELOCIDADE * 0.3, 1);
  });

  it('ligeira: deita mais a grama alta que a baixa, sem chegar ao teto', () => {
    const forca = 0.2;
    const r = 0.6;
    const extra = (h: number): number => {
      let m = 0;
      for (let t = 0; t < 10; t += 0.02) {
        m = Math.max(m, balancoDaPonta(PORTES.capim, h, forca, t, 2, 1, r) - balancoDaPonta(PORTES.capim, h, forca, t, 2, 1, 0));
      }
      return m;
    };
    const baixa = extra(0.2);
    const alta = extra(0.6);
    expect(baixa).toBeGreaterThan(PIXEL);
    expect(alta).toBeGreaterThan(2 * baixa);
    expect(alta).toBeLessThan(0.6 * PORTES.capim.teto);
  });

  it('bandas vazias e entrada inválida não empurram', () => {
    const vazio = new Float32Array(RAJADAS_MAX * 4);
    expect(rajadaEm(vazio, 10, 10)).toBe(0);
    expect(totalDoVento(0, 1, 0, 0, 0, Number.NaN)).toBeCloseTo(totalDoVento(0, 1, 0, 0, 0, 0), 9);
    const v = new Vento(ventoJson);
    const saida = new Float32Array(RAJADAS_MAX * 4).fill(9);
    v.bandasDeRajada(saida, RAJADAS_MAX, { x: 0, y: 0 }, 1);
    for (let i = v.frentesVivas(); i < RAJADAS_MAX; i++) expect(saida[i * 4 + 1]).toBe(0);
  });
});
