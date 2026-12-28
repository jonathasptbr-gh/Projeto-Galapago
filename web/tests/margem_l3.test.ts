import { describe, expect, it } from 'vitest';
import {
  CARTAO_JUNCO,
  JUNCO_TERRA,
  JUNCO_TERRA_ALTURA,
  MOLHO_RAIO_JUNCO_TERRA,
  cartoesDaBeira,
  type PlantaBeira,
} from '../src/sim/mapa/beira_plantas';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { ARBUSTO_BORDA, ARBUSTO_BORDA_FICA, BEIRA_LADO, JUNCO_HASTE, arbustoFica, raioCopaArbusto, texturaBeira } from '../src/grama_textura';
import { ALFA_BOIA } from '../src/grama_view';
import { ALFA_LEITO } from '../src/terreno_relevo_view';
import { CILIAR_ATE, CILIAR_DE, chanceCiliar, gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { gerarJanela } from '../src/sim/mapa/janela';
import { plantasPerto } from './apoio/margem';

/**
 * Lote L3 (B5, B6) e R6b (arbustos, plantas finas mais grossas, mata
 * ciliar). Semente 42: a mata (131,190), o campo (184,122) e o rio (160,146).
 */
const S = 42;
const RAIO = 40;
const AREAS: [number, number][] = [[131, 190], [184, 122], [160, 146]];
const plantas = (area: [number, number]): PlantaBeira[] => plantasPerto(S, area, RAIO);

describe('L3 — plantas da beira', () => {
  it('B5: nenhum junco em terra firme — só na água ou na borda, e o molho não sai dela', () => {
    let naAgua = 0, naBorda = 0, cartoes = 0, pior = 0;
    for (const area of AREAS) {
      for (const p of plantas(area)) {
        if (p.tipo !== 'junco' && p.tipo !== 'taboa') continue;
        const { agua, borda } = aguaComBordaEm(p.x, p.z, S);
        if (p.naAgua) {
          naAgua++;
          continue;
        }
        naBorda++;
        // A posição da planta: rente à linha d'água e quase no nível dela.
        expect(agua === null && -borda <= JUNCO_TERRA + 1e-6).toBe(true);
        if (p.tipo !== 'junco') continue;
        // Os cartões do molho: no máximo a franja da borda (~0,7 u da água).
        for (const c of cartoesDaBeira([p])) {
          if (c.tipo !== CARTAO_JUNCO) continue;
          cartoes++;
          const b = aguaComBordaEm(c.x, c.z, S).borda;
          pior = Math.max(pior, -b);
          expect(-b).toBeLessThanOrEqual(JUNCO_TERRA + MOLHO_RAIO_JUNCO_TERRA * 1.25 + 0.05);
        }
      }
    }
    process.stdout.write(`L3 B5: junco/taboa na água ${naAgua}, na borda ${naBorda} (${cartoes} cartões, o mais longe a ${pior.toFixed(2)} u)\n`);
    expect(naAgua).toBeGreaterThan(150);
    expect(naBorda).toBeGreaterThan(20);
    expect(JUNCO_TERRA_ALTURA).toBeLessThan(0.2);
  });

  it('B6: o que boia grava a marca do leito no alfa — a refração o entorta com o chão do fundo', () => {
    // A refração (`agua_relevo_view`) só desvia o que tem alfa até 0,5.
    expect(ALFA_BOIA).toBeLessThan(0.5);
    expect(ALFA_BOIA).toBe(ALFA_LEITO);
  });
});

describe('R6b — arbustos, plantas finas e mata ciliar', () => {
  it('atlas: o tufo da moita é cheio no miolo e solto na margem, e as hastes do junco são mais grossas', () => {
    const t = texturaBeira();
    const L = BEIRA_LADO;
    const opaco = (col: number, x: number, y: number): boolean => t.dados[(y * t.largura + col * L + x) * 4 + 3] > 0;
    // Junco: a largura média de cada traço entre 15% e 60% da altura (era ~3 px).
    let trechos = 0, soma = 0;
    for (let y = Math.floor(L * 0.15); y < L * 0.6; y++) {
      let r = 0;
      for (let x = 0; x <= L; x++) {
        if (x < L && opaco(0, x, y)) r++;
        else if (r) {
          trechos++;
          soma += r;
          r = 0;
        }
      }
    }
    const largura = soma / trechos;
    process.stdout.write(`R6b atlas: traço médio do junco ${largura.toFixed(2)} px\n`);
    expect(largura).toBeGreaterThan(4.5);
    expect(JUNCO_HASTE[0]).toBeGreaterThan(5);
    // Moita: o tufo nem fecha num disco, nem some.
    for (const col of [6, 7]) {
      let dentro = 0, cheio = 0;
      for (let y = 0; y < L; y++) {
        for (let x = 0; x < L; x++) {
          if (raioCopaArbusto(x, y) >= 1) continue;
          dentro++;
          if (opaco(col, x, y)) cheio++;
        }
      }
      const f = cheio / dentro;
      process.stdout.write(`R6b atlas: tufo da moita (coluna ${col}) ${(100 * f).toFixed(0)}% cheia\n`);
      expect(f).toBeGreaterThan(0.6);
      expect(f).toBeLessThan(0.85);
      // RT2 (TG2): o miolo cheio e as margens de fora esparsas (era o
      // contrário: o anel 0,6–0,8 a ~87 % e o miolo a ~25–40 %).
      const anel = (r0: number, r1: number): number => {
        let n = 0, c = 0;
        for (let y = 0; y < L; y++) {
          for (let x = 0; x < L; x++) {
            const rho = raioCopaArbusto(x, y);
            if (rho < r0 || rho >= r1) continue;
            n++;
            if (opaco(col, x, y)) c++;
          }
        }
        return c / n;
      };
      const miolo = anel(0, 0.5), meio = anel(0.6, 0.8), borda = anel(0.8, 1);
      process.stdout.write(`RT2 atlas: arbusto (coluna ${col}) miolo ${(100 * miolo).toFixed(0)}%, 0,6–0,8 ${(100 * meio).toFixed(0)}%, borda ${(100 * borda).toFixed(0)}%\n`);
      // R62: o miolo e o meio tapam quem se esconde; só a margem é solta.
      expect(miolo).toBeGreaterThan(0.93);
      expect(meio).toBeGreaterThan(0.85);
      expect(borda).toBeLessThan(0.55);
      expect(borda).toBeGreaterThan(0.25);
    }
    expect(arbustoFica(0)).toBe(1);
    expect(arbustoFica(ARBUSTO_BORDA[0])).toBe(1);
    expect(arbustoFica(1)).toBeCloseTo(ARBUSTO_BORDA_FICA, 5);
  });

  it('mata ciliar: a chance só existe na faixa junto da água; nenhuma árvore na água', () => {
    const mapa = gerarJanela(96, 144, S);
    const com = gerarVegetacao(mapa, S);
    // Determinística (a mesma célula dá a mesma árvore em qualquer janela).
    expect(gerarVegetacao(mapa, S).arvores).toEqual(com.arvores);
    let faixa = 0;
    for (const a of com.arvores) {
      const { agua, borda } = aguaComBordaEm(a.x, a.z, S);
      expect(agua).toBeNull();
      if (-borda >= CILIAR_DE && -borda <= CILIAR_ATE) faixa++;
    }
    expect(chanceCiliar(CILIAR_DE - 0.01, 'margem')).toBe(0);
    expect(chanceCiliar(CILIAR_ATE + 0.01, 'margem')).toBe(0);
    expect(chanceCiliar((CILIAR_DE + CILIAR_ATE) / 2, 'margem')).toBeGreaterThan(0.3);
    const reduzida = gerarVegetacao(mapa, S, { densidade: 0 }).arvores;
    expect(reduzida.length).toBe(0);
    process.stdout.write(`R6b mata ciliar (janela 96,144): ${com.arvores.length} árvores, ${faixa} na faixa de ${CILIAR_DE}–${CILIAR_ATE} u\n`);
    expect(faixa).toBeGreaterThan(60);
  });
});
