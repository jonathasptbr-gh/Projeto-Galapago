import { describe, expect, it } from 'vitest';
import {
  CARTAO_CIPERACEA,
  CARTAO_JUNCO,
  CARTAO_NENUFAR,
  CARTAO_NENUFAR_FLOR,
  JUNCO_CARTOES,
  NENUFAR_BOIA,
  beiraMansa,
  cartoesDaBeira,
  type PlantaBeira,
} from '../src/sim/mapa/beira_plantas';
import { aguaComBordaEm, plantasDaBeiraDoRelevo } from '../src/sim/mapa/relevo';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { BEIRA_COLUNAS, BEIRA_LADO, texturaBeira } from '../src/grama_textura';

/**
 * N3b — beira de junco: densidade e custo. O junco em molhos que fecham a
 * área (na água parada e na beira mansa do rio), poucas taboas, e junco,
 * ciperácea e nenúfar como cartões da grama (4 triângulos) no lugar das
 * malhas da N3. Semente 42, as janelas das capturas.
 */
const S = 42;
const RAIO = 40;
const cache = new Map<string, PlantaBeira[]>();
function plantas(cx: number, cz: number): PlantaBeira[] {
  const k = `${cx},${cz}`;
  if (!cache.has(k)) cache.set(k, plantasDaBeiraDoRelevo(cx - RAIO, cz - RAIO, cx + RAIO, cz + RAIO, S));
  return cache.get(k)!;
}

describe('N3b — beira de junco', () => {
  it('o junco vem em molhos que fecham a área (várzea e beira do lago)', () => {
    // Molhos vizinhos (junco, ciperácea ou taboa) de cada molho de junco a
    // ≤ 1 u: na grade de 0,7 u (sorteio dentro da célula) a grade cheia dá
    // ~5–6. O molho tem ~1,1 u de diâmetro (raio 0,34 × escala + meia largura
    // do cartão), maior que o passo: 3+ vizinhos já fecham a touceira (medido,
    // semente 42: mediana 3 em ~770 molhos; a captura da várzea fecha).
    const viz: number[] = [];
    for (const [cx, cz] of [[182, 218], [131, 190]] as const) {
      const todas = plantas(cx, cz).filter((p) => p.tipo !== 'nenufar');
      for (const p of todas) {
        if (p.tipo !== 'junco') continue;
        viz.push(todas.filter((q) => q !== p && Math.hypot(q.x - p.x, q.z - p.z) <= 1).length);
      }
    }
    viz.sort((a, b) => a - b);
    const mediana = viz[viz.length >> 1];
    process.stdout.write(`N3b molhos de junco: ${viz.length}, vizinhos a 1 u (mediana) ${mediana}\n`);
    expect(mediana).toBeGreaterThanOrEqual(3);
  }, 60000);

  it('a beira mansa do rio ganha junco na água; o meio da correnteza continua vazio', () => {
    let noRio = 0;
    for (const [cx, cz] of [[131, 190], [141, 203]] as const) {
      for (const p of plantas(cx, cz)) {
        if (!p.naAgua || p.tipo !== 'junco') continue;
        const agua = aguaComBordaEm(p.x, p.z, S).agua!;
        if (agua.tipo !== 'rio' || (agua.poca ?? 0) >= 0.5) continue;
        noRio++;
        expect(beiraMansa(agua)).toBe(true);
        expect(agua.corrente ?? 1).toBeLessThanOrEqual(0.45);
      }
    }
    process.stdout.write(`N3b junco na beira do rio: ${noRio}\n`);
    expect(noRio).toBeGreaterThan(30);
  }, 60000);

  it('os cartões: molho de junco e ciperácea fincado, nenúfar plano no nível da água', () => {
    const lista = plantas(131, 190);
    const cartoes = cartoesDaBeira(lista);
    const conta: Record<number, number> = {};
    for (const c of cartoes) conta[c.tipo] = (conta[c.tipo] ?? 0) + 1;
    const juncos = lista.filter((p) => p.tipo === 'junco').length;
    expect(conta[CARTAO_JUNCO]).toBeGreaterThanOrEqual(juncos * JUNCO_CARTOES[0]);
    expect(conta[CARTAO_JUNCO]).toBeLessThanOrEqual(juncos * JUNCO_CARTOES[1]);
    expect(conta[CARTAO_CIPERACEA]).toBeGreaterThan(0);
    const nenufares = lista.filter((p) => p.tipo === 'nenufar');
    expect((conta[CARTAO_NENUFAR] ?? 0) + (conta[CARTAO_NENUFAR_FLOR] ?? 0)).toBe(nenufares.length);
    for (const c of cartoes) {
      // R6: agrião, folhas e a copa do arbusto também deitam (`margem_r6`).
      if (c.tipo > CARTAO_NENUFAR_FLOR || c.tampa) continue;
      if (c.tipo >= CARTAO_NENUFAR) {
        const p = nenufares.find((q) => q.x === c.x && q.z === c.z)!;
        // Boia acima do nível fixo; na cheia o shader soma `sobeCheia`.
        expect(c.nivel - p.nivel).toBeGreaterThanOrEqual(NENUFAR_BOIA);
        expect(c.nivel - p.nivel).toBeLessThan(NENUFAR_BOIA + 0.01);
        expect(c.altura).toBe(1);
      } else {
        expect(Number.isNaN(c.nivel)).toBe(true);
        // Passa do capim alto da beira (~0,65 u; ×2,2 rente à água, CB2) e
        // cabe na esfera do balde (`ALTURA_MAX_INSTANCIA` 1,8).
        // Limite mudado (N6): era > 0,6, mas a regra dá à ciperácea no mínimo
        // 0,85 (CIPERACEA_ALTURA) × 0,8 (escala) × 0,85 (borda do molho) =
        // 0,578; os rios da N6 puseram uma no mínimo (0,583).
        expect(c.altura).toBeGreaterThanOrEqual(0.578 - 1e-6);
        expect(c.altura).toBeLessThanOrEqual(1.8);
      }
    }
    // Determinístico.
    expect(cartoesDaBeira(lista)).toEqual(cartoes);
  }, 60000);

  it('custo: a camada da beira na grama do chunk, nenúfar no nível, cartão de 4 triângulos', () => {
    // Os 25 chunks da janela do `--lobo 131,190` (origem 96,144).
    const chunks: [number, number][] = [];
    for (let cx = 6; cx < 11; cx++) for (let cz = 9; cz < 14; cz++) chunks.push([cx, cz]);
    const lotes = gramaDosChunks(chunks, S);
    let cartoes = 0, comBeira = 0, planos = 0;
    for (const { lote, cx, cz } of lotes) {
      cartoes += lote.beira;
      if (lote.beira) comBeira++;
      expect(lote.tonsBeira.length).toBe(lote.beira * 3);
      expect(lote.baldes.cortesBeira[1]).toBe(lote.beira);
      for (let i = 0; i < lote.beira; i++) {
        const x = lote.matrizesBeira[i * 16 + 12], z = lote.matrizesBeira[i * 16 + 14];
        // Cada cartão no chunk onde cai (o molho do vizinho entra pela folga).
        expect(Math.floor(Math.floor(x) / 16)).toBe(cx);
        expect(Math.floor(Math.floor(z) / 16)).toBe(cz);
        if (lote.tonsBeira[i * 3] === CARTAO_NENUFAR || lote.tonsBeira[i * 3] === CARTAO_NENUFAR_FLOR) {
          planos++;
          const agua = aguaComBordaEm(x, z, S).agua!;
          expect(lote.matrizesBeira[i * 16 + 13] - agua.nivel).toBeGreaterThanOrEqual(NENUFAR_BOIA - 1e-4);
        }
      }
    }
    process.stdout.write(`N3b janela 131,190: ${cartoes} cartões da beira (${cartoes * 4} tri) em ${comBeira} chunks, ${planos} nenúfares\n`);
    // N3: ~400 touceiras de 54–221 triângulos = ~54 mil triângulos e +55
    // grupos de instância. Agora uma malha por chunk com beira e ~4 tri por
    // cartão: o dobro de plantas por menos da metade dos triângulos.
    expect(cartoes).toBeGreaterThan(1500);
    expect(cartoes * 4).toBeLessThan(27000);
    // B3 (lote L2): o que boia só nasce na vaga de 2 × 2 células, espaçado
    // (antes mais de 50 nenúfares sobrepostos; agora 39 que não se cobrem).
    expect(planos).toBeGreaterThan(25);
  }, 120000);

  it('o atlas: quatro colunas, fundo transparente e cada coluna pintada', () => {
    const t = texturaBeira();
    expect(t.largura).toBe(BEIRA_COLUNAS * BEIRA_LADO);
    expect(texturaBeira()).toEqual(t);
    for (let col = 0; col < BEIRA_COLUNAS; col++) {
      let opaco = 0;
      for (let y = 0; y < t.altura; y++) {
        for (let x = 0; x < BEIRA_LADO; x++) if (t.dados[(y * t.largura + col * BEIRA_LADO + x) * 4 + 3]) opaco++;
      }
      const frac = opaco / (BEIRA_LADO * t.altura);
      // B7 (lote L3): o que boia (colunas 2–5) tem folhas soltas com vão; a água aparece entre elas.
      expect(frac).toBeGreaterThan(col >= 2 && col <= 5 ? 0.06 : 0.08);
      expect(frac).toBeLessThan(0.8);
      // Os cantos de cima sem alfa (nada encosta na borda do cartão).
      expect(t.dados[((t.altura - 1) * t.largura + col * BEIRA_LADO) * 4 + 3]).toBe(0);
    }
  });
});
