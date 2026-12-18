import { describe, expect, it } from 'vitest';
import {
  ARBUSTO_ANEL,
  ARBUSTO_CARTOES,
  CARTAO_JUNCO,
  JUNCO_TERRA,
  JUNCO_TERRA_ALTURA,
  MOLHO_RAIO_JUNCO_TERRA,
  cartoesDaBeira,
  type PlantaBeira,
} from '../src/sim/mapa/beira_plantas';
import { aguaComBordaEm, plantasDaBeiraDoRelevo } from '../src/sim/mapa/relevo';
import { ARBUSTO_BORDA, ARBUSTO_BORDA_FICA, BEIRA_LADO, JUNCO_HASTE, arbustoFica, raioCopaArbusto, texturaBeira } from '../src/grama_textura';
import { ALFA_BOIA } from '../src/grama_view';
import { ALFA_LEITO } from '../src/terreno_relevo_view';
import { CILIAR_ATE, CILIAR_DE, chanceCiliar, gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { gerarJanela } from '../src/sim/mapa/janela';

/**
 * Lote L3 (B5, B6) e R6b (arbustos, plantas finas mais grossas, mata
 * ciliar). Semente 42: a mata (131,190), o campo (184,122) e o rio (160,146).
 */
const S = 42;
const RAIO = 40;
const AREAS: [number, number][] = [[131, 190], [184, 122], [160, 146]];
const cache = new Map<string, PlantaBeira[]>();
function plantas([cx, cz]: [number, number]): PlantaBeira[] {
  const k = `${cx},${cz}`;
  if (!cache.has(k)) cache.set(k, plantasDaBeiraDoRelevo(cx - RAIO, cz - RAIO, cx + RAIO, cz + RAIO, S));
  return cache.get(k)!;
}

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

  it('B6: o que boia grava a marca do leito no alfa — o reflexo por tela não o aceita', () => {
    // O reflexo (A3, `agua_relevo_view.aguaReflexoTela`) só aceita acerto com alfa > 0,5.
    expect(ALFA_BOIA).toBeLessThan(0.5);
    expect(ALFA_BOIA).toBe(ALFA_LEITO);
  });
});

describe('R6b — arbustos, plantas finas e mata ciliar', () => {
  it('arbusto: muitos painéis com o centro deslocado e duas copas deitadas', () => {
    // Procedural (N6): a janela de campo 184,122 caiu a 68 arbustos com o
    // rio novo; soma as janelas em volta dela até juntar a amostra.
    const arbustos: PlantaBeira[] = [];
    const janelas = [[0, 0]];
    for (let r = 80; r <= 240; r += 80) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) janelas.push([a * r, b * r]);
    for (const [dx, dz] of janelas) {
      if (arbustos.length > 80) break;
      arbustos.push(...plantas([184 + dx, 122 + dz]).filter((p) => p.tipo === 'arbusto'));
    }
    expect(arbustos.length).toBeGreaterThan(80);
    for (const p of arbustos) {
      const cs = cartoesDaBeira([p]);
      const emPe = cs.filter((c) => c.tampa === undefined);
      const copas = cs.filter((c) => c.tampa !== undefined);
      expect(emPe.length).toBeGreaterThanOrEqual(ARBUSTO_CARTOES[0]);
      expect(emPe.length).toBeLessThanOrEqual(ARBUSTO_CARTOES[1]);
      expect(copas.length).toBe(2);
      // Fora o miolo, cada painel tem o seu centro no anel.
      const fora = emPe.slice(1).map((c) => Math.hypot(c.x - p.x, c.z - p.z) / p.escala);
      for (const d of fora) {
        expect(d).toBeGreaterThanOrEqual(ARBUSTO_ANEL[0] - 1e-9);
        expect(d).toBeLessThanOrEqual(ARBUSTO_ANEL[1] + 1e-9);
      }
      // Os giros variam (não um X repetido).
      const giros = new Set(emPe.map((c) => (((c.giro % Math.PI) + Math.PI) % Math.PI).toFixed(2)));
      expect(giros.size).toBeGreaterThanOrEqual(emPe.length - 1);
    }
  });

  it('atlas: a copa do arbusto é vazada e as hastes do junco são mais grossas', () => {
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
    // Arbusto: dentro da copa, a luz passa (era 95–99% cheia).
    for (const col of [6, 7]) {
      let dentro = 0, cheio = 0;
      for (let y = 20; y < L; y++) {
        for (let x = 0; x < L; x++) {
          const dx = (x - 64) / 52, dy = (y - 62) / 48;
          if (dx * dx + dy * dy >= 1) continue;
          dentro++;
          if (opaco(col, x, y)) cheio++;
        }
      }
      const f = cheio / dentro;
      process.stdout.write(`R6b atlas: copa do arbusto (coluna ${col}) ${(100 * f).toFixed(0)}% cheia\n`);
      expect(f).toBeGreaterThan(0.35);
      expect(f).toBeLessThan(0.75);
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
      expect(miolo).toBeGreaterThan(0.85);
      expect(meio).toBeLessThan(0.8);
      expect(borda).toBeLessThan(0.3);
      expect(borda).toBeLessThan(0.35 * miolo);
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
