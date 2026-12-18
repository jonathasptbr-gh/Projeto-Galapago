import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { chunksDaJanela, prepararJanela, type FloraChunk } from '../src/sim/mapa/preparo';
import { resumoDaFlora } from '../src/sim/flora_plano';
import { comRaizes, type FloraAsset } from '../src/flora_detalhada';
import {
  COPA_CAIDA, FORMAS_COPA_CAIDA, MEDIDA_RAIZ, PREFIXO_COPA_CAIDA, PREFIXO_RECENTE, RAIZES_ANTIGA, RAIZES_RECENTE, RECENTE,
  TOPO_DO_CAPIM, ergueRecente, malhasDeCaidos,
} from '../src/sim/caidos_malha';
import {
  ENCOSTA, PROPORCAO_RECENTE, abrigoDeCaidas, caidaMaisPerto, caidaRecente, formasDeCaidas, ponteDeCaidas, pontoDeVista,
  troncoAntigoEm, type FormaCaida,
} from '../src/sim/caidas';
import { habitatEm, type MundoMicro } from '../src/sim/microfauna';

/**
 * R6 (conceito fechado em 2026-12-17) — árvores caídas em dois tipos: a
 * recente (rara, com o torrão e a copa deitada) e a antiga (só o tronco, com
 * raízes sem torrão); as raízes novas; e para que servem (abrigo, ponte,
 * habitat das larvas; a forma para o obstáculo do R7).
 */
const base = JSON.parse(readFileSync('public/data/flora.json', 'utf8')) as FloraAsset;
const f1 = JSON.parse(readFileSync('public/data/flora_f1.json', 'utf8')) as FloraAsset;
const ASSET = comRaizes({ meshes: { ...base.meshes, ...f1.meshes } });
const RESUMO = resumoDaFlora(ASSET as never);
const RECENTE_0 = `${PREFIXO_RECENTE}_0`;

const JANELAS: ReadonlyArray<[number, number, number]> = [[42, 96, 144], [7, 48, 48], [1234, -64, 32]];
const memo = new Map<string, FloraChunk[]>();
function floras(s: number, x: number, z: number): FloraChunk[] {
  const k = `${s}:${x}:${z}`;
  if (!memo.has(k)) memo.set(k, prepararJanela(x, z, s, chunksDaJanela(x, z), [], undefined, RESUMO).floras!);
  return memo.get(k)!;
}

const cores = (nome: string, malhas = malhasDeCaidos()): Set<string> => new Set(malhas[nome].c);
const TERRA = ['#4a3626', '#6e5238', '#3b2a1d'];

describe('R6 — a regra: 1 recente para 3 antigas, e não envelhece', () => {
  it('pelo hash da célula, ~25% recentes (1:3)', () => {
    let n = 0, recentes = 0;
    for (let x = -200; x < 200; x += 3) for (let z = -200; z < 200; z += 3) { n++; if (caidaRecente(x, z)) recentes++; }
    expect(PROPORCAO_RECENTE).toBe(0.25);
    expect(recentes / n).toBeGreaterThan(0.23);
    expect(recentes / n).toBeLessThan(0.27);
  });

  it('nas janelas: recentes ≈ 1/4 das caídas do chão da mata, cada uma com a copa deitada; as do rio, antigas', () => {
    let recentes = 0, antigas = 0, copas = 0;
    for (const [s, x, z] of JANELAS) {
      for (const f of floras(s, x, z)) {
        for (const c of f.caidas) {
          if (c.tipo === 'recente') { recentes++; expect(c.copa).toBeDefined(); } else antigas++;
        }
        for (const g of f.flora.grupos) if (g.tipo === 'copa_caida') copas += g.quantidade;
      }
    }
    // B49: a densidade baixou (0,006 → `dados/caidas.json`); ainda há caídas nas três janelas.
    expect(recentes + antigas).toBeGreaterThan(8);
    expect(copas).toBe(recentes);
    const p = recentes / (recentes + antigas);
    // O rio só tem antigas, então a fração total fica um pouco abaixo de 1/4.
    expect(p, `${recentes} recentes, ${antigas} antigas`).toBeGreaterThan(0.12);
    expect(p).toBeLessThan(0.36);
  });

  it('não envelhece: a mesma janela dá as mesmas caídas, do mesmo tipo (nada depende do tempo)', () => {
    const [s, x, z] = JANELAS[1];
    const a = prepararJanela(x, z, s, chunksDaJanela(x, z).slice(0, 6), [], undefined, RESUMO).floras!;
    const b = prepararJanela(x, z, s, chunksDaJanela(x, z).slice(0, 6), [], undefined, RESUMO).floras!;
    expect(a.map((f) => f.caidas)).toEqual(b.map((f) => f.caidas));
  });

  it('sem as malhas da recente (CAÍDAS: ANTIGAS), todas antigas e nenhuma copa deitada', () => {
    const antes = comRaizes({ meshes: { ...base.meshes } });
    // `comRaizes` lê ESTILO_CAIDAS; aqui tira as da recente à mão.
    const semRecente = { meshes: Object.fromEntries(Object.entries(antes.meshes).filter(([k]) => !k.startsWith(PREFIXO_RECENTE) && !k.startsWith(PREFIXO_COPA_CAIDA))) };
    const [s, x, z] = JANELAS[0];
    const fl = prepararJanela(x, z, s, chunksDaJanela(x, z), [], undefined, resumoDaFlora(semRecente as never)).floras!;
    expect(fl.flatMap((f) => f.caidas).length).toBeGreaterThan(0);
    expect(fl.flatMap((f) => f.caidas).every((c) => c.tipo === 'antiga')).toBe(true);
    expect(fl.flatMap((f) => f.flora.grupos).some((g) => g.tipo === 'copa_caida')).toBe(false);
    expect(Object.keys(malhasDeCaidos('antes')).some((k) => k.startsWith(PREFIXO_RECENTE))).toBe(false);
  });
});

describe('R6 — o desenho: recente com torrão e copa deitada; antiga sem torrão', () => {
  const malhas = malhasDeCaidos();

  it('a recente tem o torrão (terra e a cara verde do chão de antes); as antigas novas não têm terra', () => {
    const c = cores(RECENTE_0, malhas);
    expect(TERRA.some((t) => c.has(t))).toBe(true);
    expect(c.has('#5f6a35')).toBe(true);
    for (const nome of ['Troncos_caidos_1', 'Troncos_caidos_2']) {
      const ca = cores(nome, malhas);
      for (const t of TERRA) expect(ca.has(t), `${nome} ${t}`).toBe(false);
    }
    // O de antes (botão ANTIGAS) ainda tem o prato de terra.
    expect(TERRA.some((t) => cores('Troncos_caidos_2', malhasDeCaidos('antes')).has(t))).toBe(true);
  });

  it('o torrão da recente é maior que o prato de antes e fica de pé na ponta da raiz', () => {
    const alto = (v: number[]): number => { let y = 0; for (let i = 0; i < v.length; i += 3) if (v[i] < 0.4) y = Math.max(y, v[i + 1]); return y; };
    expect(alto(malhas[RECENTE_0].v)).toBeGreaterThan(alto(malhasDeCaidos('antes').Troncos_caidos_2.v) + 0.1);
  });

  it('a copa deitada é simplificada: poucos cartões (≤ 260 tri, contra 196–784 da copa de pé), baixa e larga', () => {
    for (const f of FORMAS_COPA_CAIDA) {
      const m = malhas[`${PREFIXO_COPA_CAIDA}_${f}`];
      // B49: mais cartões, menores, para a copa ler como folhas acima do capim.
      expect(m.tri, f).toBeLessThanOrEqual(260);
      let y1 = 0, x0 = 0, x1 = 0, z1 = 0, rentes = 0;
      for (let i = 0; i < m.v.length; i += 3) {
        y1 = Math.max(y1, m.v[i + 1]); x0 = Math.min(x0, m.v[i]); x1 = Math.max(x1, m.v[i]); z1 = Math.max(z1, Math.abs(m.v[i + 2]));
        if (m.v[i + 1] < 0.12) rentes++;
      }
      expect(y1, f).toBeLessThanOrEqual(COPA_CAIDA.altura + 0.1);
      expect(x1 - x0, f).toBeGreaterThan(2.5);
      expect(z1, f).toBeGreaterThan(1.1);
      // Há folhas rentes ao chão (as que a passagem empurra).
      expect(rentes, f).toBeGreaterThan(12);
    }
  });

  it('a cor da copa deitada é mais fraca (menos saturada) que o verde vivo', () => {
    const sat = (h: string): number => {
      const n = parseInt(h.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
      return (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(1, Math.max(r, g, b));
    };
    for (const f of FORMAS_COPA_CAIDA) {
      const c = malhas[`${PREFIXO_COPA_CAIDA}_${f}`].c;
      const media = c.reduce((s, h) => s + sat(h), 0) / c.length;
      expect(media, f).toBeLessThan(0.45);
    }
  });

  it('o salgueiro muda o desenho todo: as cortinas escorrem pelo chão em leque (mais largo que a folhosa)', () => {
    const largura = (n: string): number => { const v = malhas[n].v; let z = 0; for (let i = 2; i < v.length; i += 3) z = Math.max(z, Math.abs(v[i])); return z; };
    expect(largura(`${PREFIXO_COPA_CAIDA}_salgueiro`)).toBeGreaterThan(largura(`${PREFIXO_COPA_CAIDA}_folhosa`));
  });

  it('no plano, a copa deitada assenta sobre as pernadas: na mesma rotação, a RECENTE.centroCopa × escala do pé', () => {
    for (const [s, x, z] of JANELAS) {
      for (const f of floras(s, x, z)) {
        for (const c of f.caidas.filter((k) => k.tipo === 'recente')) {
          const L = Math.hypot(c.x1 - c.x0, c.z1 - c.z0);
          const d = Math.hypot(c.copa!.x - c.x0, c.copa!.z - c.z0);
          expect(d / L).toBeCloseTo(RECENTE.centroCopa / RECENTE.comprimento, 2);
        }
      }
    }
  });
});

describe('R6 — as raízes: restos mais grossos, inteiras mais longas e numerosas', () => {
  it('as medidas: o resto é mais grosso que a raiz curta de antes (4–7 cm) e a inteira mais longa que a de antes (até 0,55 u)', () => {
    expect(MEDIDA_RAIZ.resto.raio[0]).toBeGreaterThan(0.06);
    expect(MEDIDA_RAIZ.resto.comprimento[1]).toBeLessThan(MEDIDA_RAIZ.inteira.comprimento[0]);
    expect(MEDIDA_RAIZ.inteira.comprimento[0]).toBeGreaterThan(0.55);
    // Antes: 6 raízes da borda e 4 da frente, todas curtas.
    expect(RAIZES_RECENTE.inteiras).toBeGreaterThan(6);
    expect(RAIZES_ANTIGA.inteiras).toBeGreaterThan(6);
  });

  it('a raizeira da antiga espalha mais longe que o prato de antes', () => {
    const alcance = (v: number[]): number => { let r = 0; for (let i = 0; i < v.length; i += 3) if (v[i] < 0.3) r = Math.max(r, Math.hypot(v[i], v[i + 2])); return r; };
    expect(alcance(malhasDeCaidos().Troncos_caidos_2.v)).toBeGreaterThan(alcance(malhasDeCaidos('antes').Troncos_caidos_2.v));
    expect(alcance(malhasDeCaidos()[RECENTE_0].v)).toBeGreaterThan(1.2);
  });

  it('o longo (1) ganha os restos grossos no pé, sem torrão', () => {
    expect(malhasDeCaidos().Troncos_caidos_1.tri).toBeGreaterThan(malhasDeCaidos('antes').Troncos_caidos_1.tri);
  });
});

/** Uma caída de teste: tronco em +X de (0, 0) a (4, 0), raio 0,15, o chão em y = 0. */
function forma(tipo: 'recente' | 'antiga'): FormaCaida {
  return formasDeCaidas([{
    tipo: 'tronco_caido', malha: tipo === 'recente' ? RECENTE_0 : 'Troncos_caidos_2', x: 0, y: 0, z: 0, giro: 0,
    escala: [1, 1, 1], caida: tipo,
  }])[0];
}

describe('R6 — para que serve', () => {
  it('a forma (o que o R7 lê para o obstáculo): eixo no rumo do giro, raio e altura', () => {
    const f = forma('antiga');
    expect(f.x0).toBe(0);
    expect(f.x1).toBeCloseTo(4.3, 5);
    expect(f.z1).toBeCloseTo(0, 5);
    expect(f.raio).toBeCloseTo(0.14, 5);
    expect(f.altura).toBeCloseTo(0.28, 5);
    // giro π/2: o +X da malha vai para −Z.
    const g = formasDeCaidas([{ tipo: 'tronco_caido', malha: 'Troncos_caidos_2', x: 0, y: 0, z: 0, giro: Math.PI / 2, escala: [1, 1, 1] }])[0];
    expect(g.z1).toBeCloseTo(-4.3, 5);
  });

  it('abrigo: debaixo da copa da recente (1 no meio, ≥ 0,5 em boa parte); encostada no tronco; longe, nada', () => {
    const r = forma('recente'), a = forma('antiga');
    expect(abrigoDeCaidas([r], r.copa!.x, r.copa!.z)).toBe(1);
    expect(abrigoDeCaidas([r], r.copa!.x + 0.8, r.copa!.z + 0.6)).toBeGreaterThanOrEqual(0.5);
    expect(abrigoDeCaidas([a], 2, a.raio + 0.2)).toBeCloseTo(ENCOSTA.valor, 5);
    expect(abrigoDeCaidas([a], 2, a.raio + 0.2)).toBeGreaterThanOrEqual(0.5);
    expect(abrigoDeCaidas([a, r], 2, 5)).toBe(0);
  });

  it('ponte: sobre a água ou a vala ela anda no topo do tronco; no chão plano, não', () => {
    const f = forma('antiga');
    const seco = (): number => 0, molhado = (): number => 0.4;
    expect(ponteDeCaidas([f], 2, 0, () => -0.02, seco)).toBeNull();
    const sobreAgua = ponteDeCaidas([f], 2, 0, () => -0.6, molhado);
    expect(sobreAgua).toBeCloseTo(f.y0 + f.raio, 5);
    // Vala: o chão some embaixo (sem água).
    expect(ponteDeCaidas([f], 2, 0, () => -0.8, seco)).toBeCloseTo(f.y0 + f.raio, 5);
    // Fora do eixo ou além das pontas, não.
    expect(ponteDeCaidas([f], 2, 0.5, () => -0.8, molhado)).toBeNull();
    expect(ponteDeCaidas([f], -0.5, 0, () => -0.8, molhado)).toBeNull();
    // O tronco inclinado (do rio) desce até a ponta: o topo acompanha.
    const inclinada = formasDeCaidas([{ tipo: 'tronco_caido', malha: 'Troncos_caidos_2', x: 0, y: 0, z: 0, giro: 0, escala: [1, 1, 1], inclina: [0.2, 1, 0] }])[0];
    expect(ponteDeCaidas([inclinada], 3, 0, () => -1, molhado)!).toBeLessThan(ponteDeCaidas([inclinada], 1, 0, () => -1, molhado)!);
  });

  it('comida: larvas e insetos na casca do tronco antigo (habitat da microfauna E3d); o recente não', () => {
    const a = forma('antiga'), r = forma('recente');
    expect(troncoAntigoEm([a], 2, 0.3)).toBe(true);
    expect(troncoAntigoEm([r], 2, 0.3)).toBe(false);
    const m: MundoMicro = { prof: () => 0, bioma: () => 'floresta', junco: () => null, troncoAntigo: (x, z) => troncoAntigoEm([a], x, z) };
    expect(habitatEm(m, 2, 0.3)).toBe('tronco');
    expect(habitatEm(m, 2, 3)).toBe('mata');
  });

  it('LEVAR À CAÍDA: a mais perto do tipo pedido, e um ponto ao lado dela, fora do tronco', () => {
    const a = forma('antiga'), r = { ...forma('recente'), x0: 20, x1: 25.4 };
    expect(caidaMaisPerto([a, r], 0, 0, 'recente')).toBe(r);
    expect(caidaMaisPerto([a, r], 30, 0, 'antiga')).toBe(a);
    expect(caidaMaisPerto([a], 0, 0, 'recente')).toBeNull();
    const p = pontoDeVista(a);
    expect(abrigoDeCaidas([a], p.x, p.z)).toBe(0);
    expect(Math.hypot(p.x - 2.15, p.z)).toBeLessThan(2);
  });
});

describe('RT2 — o tronco da recente fica acima do capim', () => {
  it('o tronco, da raiz até a copa deitada, passa do topo do capim (antes ficava todo abaixo)', () => {
    const m = malhasDeCaidos('r6')[`${PREFIXO_RECENTE}_0`];
    // A copa deitada começa em centroCopa − meioComprimento (~2,8 u): o trecho à vista vai até ali.
    const fim = RECENTE.centroCopa - COPA_CAIDA.meioComprimento;
    // Os anéis do tubo ficam a cada 0,65 u: a fatia de 0,7 u pega um.
    for (let x = 0.3; x < fim; x += 0.65) {
      let topo = -Infinity;
      for (let i = 0; i < m.v.length; i += 3) {
        if (m.v[i] >= x && m.v[i] < x + 0.7 && Math.abs(m.v[i + 2]) < 0.5) topo = Math.max(topo, m.v[i + 1]);
      }
      // Escala 1: o topo da casca bem acima do capim; na menor (0,65) o pé ainda passa.
      expect(topo, `x = ${x.toFixed(1)}`).toBeGreaterThan(TOPO_DO_CAPIM + 0.1);
      if (x < 1.6) expect(topo * 0.65, `x = ${x.toFixed(1)} na escala 0,65`).toBeGreaterThan(TOPO_DO_CAPIM);
    }
    // A grossura fica a do T1 (o colisor do B44(a) não muda).
    expect(RECENTE.raio).toBeLessThanOrEqual(0.19);
    expect(ergueRecente(0)).toBeGreaterThan(ergueRecente(1));
  });
});
