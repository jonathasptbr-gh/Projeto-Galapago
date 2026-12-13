import { describe, expect, it } from 'vitest';
import {
  ALCANCE_TERRA,
  ALTURA_TERRA,
  NENUFAR_DA_BEIRA,
  NENUFAR_MAX,
  NENUFAR_MIN,
  NENUFAR_MIN_REMANSO,
  NENUFAR_DA_BEIRA_REMANSO,
  RASO_JUNCO,
  REMANSO_DECLIVE,
  aguaParada,
  beiraMansa,
  remanso,
  type PlantaBeira,
} from '../src/sim/mapa/beira_plantas';
import { aguaComBordaEm, baseJogo, margemVivaDoRelevo, plantasDaBeiraDoRelevo } from '../src/sim/mapa/relevo';
import { aguaEm } from '../src/sim/mapa/hidrografia';
import { ESPECIES_BEIRA, VARIANTES_BEIRA, malhaBeira, malhasDaBeira } from '../src/sim/beira_malha';
import { comRaizes } from '../src/flora_detalhada';

/**
 * N3 — vegetação da beira (núcleo da F3): ciperácea e junco na terra baixa,
 * junco e taboa no raso parado, nenúfar no lago e no remanso, nada na
 * correnteza. Semente 42, os trechos das capturas (`--lobo 131,190`,
 * `141,203` e a várzea de `182,218`).
 */
const S = 42;
const AREAS: [number, number][] = [[131, 190], [141, 203], [182, 218]];
const RAIO = 40;

const N3 = new Set(['junco', 'ciperacea', 'taboa', 'nenufar']);
const cache = new Map<string, PlantaBeira[]>();
function plantas(cx: number, cz: number): PlantaBeira[] {
  const k = `${cx},${cz}`;
  // Só as plantas da N3 (agrião, folhas e arbusto são da R6: `margem_r6`).
  if (!cache.has(k)) cache.set(k, plantasDaBeiraDoRelevo(cx - RAIO, cz - RAIO, cx + RAIO, cz + RAIO, S).filter((p) => N3.has(p.tipo)));
  return cache.get(k)!;
}

describe('N3 — vegetação da beira', () => {
  it('cada planta onde deve: na água só parada (lago, poça) ou remanso; nada na correnteza', () => {
    const cont: Record<string, number> = {};
    let naCorrenteza = 0;
    for (const [cx, cz] of AREAS) {
      for (const p of plantas(cx, cz)) {
        const chave = p.tipo + (p.naAgua ? '~' : '');
        cont[chave] = (cont[chave] ?? 0) + 1;
        const { agua, borda } = aguaComBordaEm(p.x, p.z, S);
        const mv = margemVivaDoRelevo(p.x, p.z, S);
        if (p.naAgua) {
          expect(agua).not.toBeNull();
          expect(borda).toBeGreaterThan(0);
          // O nenúfar boia no nível da água do ponto.
          expect(Math.abs(p.nivel - agua!.nivel)).toBeLessThan(1e-9);
          const parada = aguaParada(agua!);
          if (!parada) {
            // Fora da água parada: o nenúfar só no remanso; N3b: o junco só na
            // beira mansa do rio (pouco declive, rente à margem), nunca a taboa.
            if (p.tipo === 'nenufar') {
              expect(remanso(agua!, mv.curva)).toBe(true);
              expect(agua!.declive).toBeLessThanOrEqual(REMANSO_DECLIVE);
            } else {
              expect(p.tipo).toBe('junco');
              expect(beiraMansa(agua!)).toBe(true);
            }
          }
          // Nada no meio da correnteza: rio de fora da poça, com a correnteza
          // da seção acima da do remanso (o nenúfar) e da beira mansa (o junco).
          if (agua!.tipo === 'rio' && (agua!.poca ?? 0) < 0.5 && (agua!.corrente ?? 1) > 0.75) naCorrenteza++;
        } else {
          // Terra baixa da beira, fora do barranco e do cascalho.
          expect(borda).toBeGreaterThan(-ALCANCE_TERRA);
          expect(p.tipo === 'nenufar').toBe(false);
          expect(mv.barranco).toBeLessThanOrEqual(0.4);
          expect(mv.cascalho).toBeLessThanOrEqual(0.2);
        }
      }
    }
    expect(naCorrenteza).toBe(0);
    process.stdout.write(`N3 plantas (3 janelas de 80 u): ${JSON.stringify(cont)}\n`);
    // As quatro aparecem: a ciperácea na terra, o junco e a taboa na água, o
    // nenúfar. N3b: muito mais junco que taboa (N3: ~190 juncos e ~55 taboas
    // na água; agora o junco fecha a beira e a taboa fica no miolo das colônias).
    expect(cont.ciperacea ?? 0).toBeGreaterThan(50);
    expect(cont['junco~'] ?? 0).toBeGreaterThan(400);
    expect(cont['taboa~'] ?? 0).toBeGreaterThan(5);
    expect((cont['junco~'] ?? 0) + (cont.junco ?? 0)).toBeGreaterThan(8 * ((cont['taboa~'] ?? 0) + (cont.taboa ?? 0)));
    expect(cont['nenufar~'] ?? 0).toBeGreaterThan(100);
  }, 60000);

  it('zonação pela profundidade: junco e taboa no raso, nenúfar mais fundo e longe da beira', () => {
    for (const [cx, cz] of AREAS) {
      for (const p of plantas(cx, cz)) {
        if (!p.naAgua) continue;
        const { agua, borda } = aguaComBordaEm(p.x, p.z, S);
        // O fundo (u) sai da altura do chão escavado da água: nível − chão.
        const fundo = agua!.nivel - chaoNoPonto(p.x, p.z);
        if (p.tipo === 'nenufar') {
          const noRemanso = !aguaParada(agua!);
          expect(fundo).toBeGreaterThanOrEqual((noRemanso ? NENUFAR_MIN_REMANSO : NENUFAR_MIN) - 1e-6);
          expect(fundo).toBeLessThanOrEqual(NENUFAR_MAX + 1e-6);
          expect(borda).toBeGreaterThanOrEqual(noRemanso ? NENUFAR_DA_BEIRA_REMANSO : NENUFAR_DA_BEIRA);
        } else {
          expect(['junco', 'taboa']).toContain(p.tipo);
          expect(fundo).toBeLessThanOrEqual(RASO_JUNCO + 1e-6);
        }
      }
    }
  }, 60000);

  it('na terra, só na beira baixa (altura acima da água) e fora da lama à vista', () => {
    for (const [cx, cz] of AREAS) {
      for (const p of plantas(cx, cz)) {
        if (p.naAgua) continue;
        const mv = margemVivaDoRelevo(p.x, p.z, S);
        const altura = chaoNoPonto(p.x, p.z) - mv.nivel;
        expect(altura).toBeLessThanOrEqual(ALTURA_TERRA + 1e-6);
        expect(mv.lama >= 0.45 && altura < 0.14).toBe(false);
      }
    }
  }, 60000);

  it('é determinístico por posição de mundo: o recorte de um chunk sai igual ao da janela', () => {
    // Procedural: procura, pela regra, os chunks de 16 u (inteiros dentro das
    // janelas) que têm planta da beira, em vez de um chunk fixo (o rio da N6
    // mudou de lugar e o chunk 128,176 ficou sem beira).
    let conferidos = 0;
    for (const [cx, cz] of AREAS) {
      const janela = plantas(cx, cz);
      for (let x0 = Math.ceil((cx - RAIO) / 16) * 16; x0 + 16 <= cx + RAIO; x0 += 16) {
        for (let z0 = Math.ceil((cz - RAIO) / 16) * 16; z0 + 16 <= cz + RAIO; z0 += 16) {
          const x1 = x0 + 16, z1 = z0 + 16;
          const daJanela = janela.filter((p) => p.x >= x0 && p.x < x1 && p.z >= z0 && p.z < z1);
          if (!daJanela.length || conferidos >= 4) continue;
          const chunk = plantasDaBeiraDoRelevo(x0, z0, x1, z1, S).filter((p) => N3.has(p.tipo));
          expect(chunk).toEqual(daJanela);
          expect(plantasDaBeiraDoRelevo(x0, z0, x1, z1, S).filter((p) => N3.has(p.tipo))).toEqual(chunk);
          conferidos++;
        }
      }
    }
    expect(conferidos).toBeGreaterThan(0);
  }, 60000);

  it('longe da água não nasce nada', () => {
    for (const [cx, cz] of AREAS) {
      for (const p of plantas(cx, cz)) {
        expect(aguaComBordaEm(p.x, p.z, S).borda).toBeGreaterThan(-ALCANCE_TERRA);
      }
    }
  }, 60000);

  it('malhas: leves, no formato do asset e somadas ao asset da flora', () => {
    const todas = malhasDaBeira();
    expect(Object.keys(todas)).toHaveLength(ESPECIES_BEIRA.length * VARIANTES_BEIRA);
    const tri: Record<string, number> = {};
    for (const [nome, m] of Object.entries(todas)) {
      expect(m.v.length).toBe(m.c.length * 3);
      expect(m.tri).toBe(m.c.length / 3);
      expect(m.c.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
      tri[nome] = m.tri;
      // Custo: uma touceira é uma instância de no máximo ~250 triângulos.
      expect(m.tri).toBeLessThan(260);
      let yMax = -Infinity, yMin = Infinity;
      for (let i = 1; i < m.v.length; i += 3) { yMax = Math.max(yMax, m.v[i]); yMin = Math.min(yMin, m.v[i]); }
      if (nome.includes('Nenufar')) expect(yMax).toBeLessThan(0.1); // deita na água
      if (nome.includes('Taboa')) expect(yMax).toBeGreaterThan(1.3); // passa do capim alto
      // A ciperácea e o junco passam do capim alto da beira (~0,65 u, CB2).
      if (nome.includes('Ciperacea') || nome.includes('Junco')) expect(yMax).toBeGreaterThan(0.75);
      if (nome.includes('Ciperacea')) expect(yMax).toBeLessThan(1.2);
      expect(yMin).toBeGreaterThan(-0.05);
    }
    process.stdout.write(`N3 triângulos por malha: ${JSON.stringify(tri)}\n`);
    // Determinística.
    expect(malhaBeira('Taboa', 1)).toEqual(malhaBeira('Taboa', 1));
    const asset = comRaizes({ meshes: { X: { v: [0, 0, 0, 1, 0, 0, 0, 1, 0], c: ['#000000'] } } });
    // N3b: só a taboa é malha (o junco, a ciperácea e o nenúfar são cartões).
    expect(Object.keys(asset.meshes)).toContain('Beira_Taboa_0');
    expect(Object.keys(asset.meshes).some((n) => /Junco|Ciperacea|Nenufar/.test(n))).toBe(false);
  });
});

/** Chão escavado (o de `aguaEm`) no ponto. */
function chaoNoPonto(x: number, z: number): number {
  return aguaEm(x, z, S, baseJogo).chao;
}
