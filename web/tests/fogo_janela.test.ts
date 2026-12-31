/** Fogo da janela (P27): fichas a partir do mapa real, selos e raio da tempestade seca. */
import { describe, expect, it } from 'vitest';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { SELO_RELEVO } from '../src/sim/mapa/edicao_relevo';
import { aplicarSeloAoFogo, fogoDaJanela, raioDaTempestade, verdorDaJanela } from '../src/sim/fogo_janela';
import { Rng } from '../src/sim/rng';
import { coberturaDaSerra, umidoEm, urzeNaSerra } from '../src/sim/mapa/serra';
import { AMBIENTE_NEUTRO, biomaFogoDoRotulo, fichaDaCelula } from '../src/sim/fogo';
import fogoJson from '../../dados/fogo.json';

const S = 42;
const [OX, OZ] = origemDoSelo(S);
const MAPA = gerarJanela(OX, OZ, S);
const VEG = gerarVegetacaoDaJanela(MAPA);

describe('fichas da janela', () => {
  it('água fixa sem combustível; árvore da vegetação na célula dela; origem e tamanho do mapa', () => {
    const f = fogoDaJanela(MAPA, VEG);
    expect(f.largura).toBe(MAPA.largura);
    expect(f.origem).toEqual(MAPA.origem);
    let agua = 0;
    for (let z = 0; z < MAPA.altura; z++) {
      for (let x = 0; x < MAPA.largura; x++) {
        if (MAPA.celulas[z][x] !== '~') continue;
        agua++;
        expect(f.combustivel(f.indice({ x, y: z }))).toBe(0);
      }
    }
    expect(agua).toBeGreaterThan(0);
    let comArvore = 0;
    for (const a of VEG.arvores) {
      const x = Math.floor(a.x) - OX, z = Math.floor(a.z) - OZ;
      if (x < 0 || z < 0 || x >= MAPA.largura || z >= MAPA.altura) continue;
      expect(f.carga.arvore[f.indice({ x, y: z })]).toBeGreaterThan(0);
      comArvore++;
    }
    expect(comArvore).toBeGreaterThan(50);
  });

  it('fichas guardadas por combinação = ficha célula a célula (config real)', () => {
    const f = fogoDaJanela(MAPA, VEG, [], fogoJson);
    const arvores = new Map<number, string>();
    for (const a of VEG.arvores) {
      const x = Math.floor(a.x) - OX, z = Math.floor(a.z) - OZ;
      if (x >= 0 && z >= 0 && x < MAPA.largura && z < MAPA.altura) arvores.set(z * MAPA.largura + x, a.especie);
    }
    const coberta = (x: number, z: number): boolean => { const c = coberturaDaSerra(x, z, MAPA.semente, 0); return c.peso > 0.5 && c.grama > 0.5; };
    const sub = new Set(['floresta', 'planicie', 'margem', 'pantano']);
    for (let z = 0; z < MAPA.altura; z++) {
      for (let x = 0; x < MAPA.largura; x++) {
        const rotulo = MAPA.biomas[z]?.[x] ?? 'planicie';
        const agua = rotulo === 'oceano' || MAPA.celulas[z]?.[x] === '~';
        const ficha = fichaDaCelula(
          agua ? 'agua' : rotulo !== 'montanha' || !coberta(OX + x + 0.5, OZ + z + 0.5) ? biomaFogoDoRotulo(rotulo) : urzeNaSerra(OX + x + 0.5, OZ + z + 0.5, MAPA.semente) > 0.5 ? 'urzal' : 'charneca',
          agua ? null : arvores.get(z * MAPA.largura + x) ?? null,
          !agua && sub.has(rotulo),
          fogoJson,
        );
        const i = f.indice({ x, y: z });
        expect([f.carga.capim[i], f.carga.arbusto[i], f.carga.arvore[i], f.umidadeBase[i]]).toEqual(
          [ficha.capim, ficha.arbusto, ficha.arvore, ficha.umidade].map(Math.fround),
        );
      }
    }
  });

  it('cratera e aterro tiram o combustível de vez (aceiro)', () => {
    const f = fogoDaJanela(MAPA, VEG);
    const x = OX + 40.2, z = OZ + 40.7;
    const n = aplicarSeloAoFogo(f, { x, z, ...SELO_RELEVO.cratera });
    expect(n).toBeGreaterThan(5);
    const c = { x: 40, y: 40 };
    expect(f.combustivel(f.indice(c))).toBe(0);
    expect(f.carga.capim[f.indice(c)]).toBe(0);
    const g = fogoDaJanela(MAPA, VEG, [{ x, z, ...SELO_RELEVO.aterro }]);
    expect(g.combustivel(g.indice(c))).toBe(0);
  });
});

describe('o verdor da janela', () => {
  /** Células que secam no meio do verão, das que `f` escolhe (parte de 1). */
  const secam = (mapa: ReturnType<typeof gerarJanela>, veg: ReturnType<typeof gerarVegetacaoDaJanela>, qual: (i: number, v: Float32Array) => boolean): number => {
    const fogo = fogoDaJanela(mapa, veg, [], fogoJson), daqui = [...fogo.verdor.keys()].filter((i) => fogo.umidadeBase[i] < 0.5 && qual(i, fogo.verdor));
    return daqui.filter((i) => fogo.seca(i, { ...AMBIENTE_NEUTRO, secura: 0.9 })).length / daqui.length;
  };
  const JANELAS = ([[42, 320, -240], [7, -160, 96], [1234, 0, -400], [99, 240, 240], [2024, -480, 0]] as const).map(([s, x, z]) => { const mapa = gerarJanela(x, z, s); return [mapa, gerarVegetacaoDaJanela(mapa)] as const; });

  it('vai de 0 a 1, e a mesma janela dá o mesmo', () => {
    for (const [mapa, veg] of JANELAS) {
      const v = verdorDaJanela(mapa, veg);
      expect(v.every((k) => k >= 0 && k <= 1)).toBe(true);
      expect(verdorDaJanela(mapa, veg)).toEqual(v);
    }
  });

  it('a sombra da copa, a mata e a beira da água seguram mais que o campo aberto', () => {
    for (const [mapa, veg] of JANELAS) {
      const L = mapa.largura, [ox, oz] = mapa.origem, media = (v: number[]): number => v.reduce((s, k) => s + k, 0) / v.length;
      const v = verdorDaJanela(mapa, veg), nua = verdorDaJanela(mapa, null), em = veg.arvores.map((a) => (Math.floor(a.z) - oz) * L + Math.floor(a.x) - ox).filter((i) => i >= 0 && i < v.length && v[i] < 1);
      expect(media(em.map((i) => v[i]))).toBeGreaterThan(media([...v]) + 0.08);
      // Sem as árvores, o mesmo lugar segura menos, em toda célula.
      expect(v.every((k, i) => k >= nua[i] - 1e-6)).toBe(true);
      const perto: number[] = [], longe: number[] = [];
      for (let i = 0; i < v.length; i++) if (nua[i] < 1) {
        const x = i % L, z = Math.floor(i / L);
        let d = 99;
        for (let b = -12; b <= 12; b++) for (let a = -12; a <= 12; a++) if (mapa.celulas[z + b]?.[x + a] === '~') d = Math.min(d, Math.hypot(a, b));
        (d <= 3 ? perto : longe).push(nua[i]);
      }
      expect(media(perto)).toBeGreaterThan(media(longe) + 0.1);
    }
  });

  it('cada coisa segura por si, e a altura lida é a do chão, não a da água', () => {
    const N = 40, de = (o: { alturas?: (x: number, z: number) => number; agua?: (x: number, z: number) => boolean; bioma?: string; arvores?: { x: number; z: number; raio: number }[] } = {}): Float32Array => {
      const linhas = [...Array(N).keys()];
      return verdorDaJanela({
        origem: [160, 320], largura: N, altura: N, semente: 42, biomas: linhas.map(() => linhas.map(() => o.bioma ?? 'planicie')),
        celulas: linhas.map((z) => linhas.map((x) => (o.agua?.(x, z) ? '~' : '.')).join('')), alturas: linhas.map((z) => linhas.map((x) => o.alturas?.(x, z) ?? 3)),
      } as never, { arvores: (o.arvores ?? []).map((a) => ({ ...a, x: a.x + 160, z: a.z + 320 })) } as never);
    };
    const raso = de(), livres = [...raso.keys()].filter((i) => raso[i] < 1), sobe = (v: Float32Array, i: number): number => 1 - (1 - v[i]) / (1 - raso[i]), em = (x: number, z: number): number => z * N + x;
    expect(raso.some((v) => v === 1)).toBe(true);
    const pico = (sinal: number) => (x: number, z: number): number => 3 + sinal * Math.max(0, 1 - Math.hypot(x - 20, z - 20) / 5) * 3, meio = livres.filter((i) => Math.hypot((i % N) - 20, Math.floor(i / N) - 20) < 2);
    // O buraco segura quase tudo o que a baixada pode; o morrinho, nada.
    for (const i of meio) { expect(sobe(de({ alturas: pico(-1) }), i)).toBeCloseTo(fogoJson.seco.baixada, 1); expect(sobe(de({ alturas: pico(1) }), i)).toBeCloseTo(0, 5); }
    // A ladeira reta não é baixada, nem junto da borda da janela.
    const ladeira = de({ alturas: (x, z) => x * 0.5 + z * 0.3 });
    for (const i of livres) expect(ladeira[i]).toBeCloseTo(raso[i], 4);
    // Copas em volta, sem nenhuma em cima: é a mata fechada que segura.
    const anel = de({ arvores: [[-3, 0], [3, 0], [0, -3], [0, 3], [-2.5, -2.5], [2.5, 2.5], [-2.5, 2.5], [2.5, -2.5]].map(([a, b]) => ({ x: 20.5 + a, z: 20.5 + b, raio: 1 })) }), miolo = em(20, 20);
    expect(raso[miolo]).toBeLessThan(1);
    expect(sobe(anel, miolo)).toBeGreaterThan(0.4 * fogoJson.seco.mata);
    // A água no nível 0 ao lado do chão no nível 3 não faz dele um alto nem um baixo: só segura por estar perto.
    const beira = de({ agua: (x) => x >= 25 });
    for (const i of livres.filter((k) => k % N < 25)) expect(sobe(beira, i)).toBeLessThanOrEqual(fogoJson.seco.agua + 1e-5);
    expect(beira[em(10, 20)]).toBeCloseTo(raso[em(10, 20)], 5);
    // Na serra, a dobra úmida segura e não há clareira de terra pintada.
    const serra = de({ bioma: 'montanha' });
    expect(serra.some((v) => v === 1)).toBe(false);
    for (const i of livres) expect(sobe(serra, i)).toBeCloseTo(fogoJson.seco.baixada * umidoEm(160.5 + (i % N), 320.5 + Math.floor(i / N), 42), 4);
  });

  it('no verão o campo seca quase todo, com manchas de pé, e a mata fechada quase não', () => {
    const doBioma = (b: string, mapa: ReturnType<typeof gerarJanela>) => (i: number): boolean => mapa.biomas[Math.floor(i / mapa.largura)][i % mapa.largura] === b;
    for (const k of [0, 3]) { const s = secam(...JANELAS[k], doBioma('planicie', JANELAS[k][0])); expect(s).toBeGreaterThan(0.5); expect(s).toBeLessThan(0.95); }
    for (const k of [1, 2]) expect(secam(...JANELAS[k], doBioma('floresta', JANELAS[k][0]))).toBeLessThan(0.35);
  });
});

describe('raio da tempestade seca', () => {
  it('só em tempestade com pouca chuva, e raro', () => {
    const rng = new Rng(1);
    expect(raioDaTempestade(rng, 'chuva', 0, 10, 80, 80, 1)).toBeNull();
    expect(raioDaTempestade(rng, 'tempestade', 0.8, 10, 80, 80, 1)).toBeNull();
    let raios = 0;
    for (let i = 0; i < 60 * 60 * 4; i++) {
      const r = raioDaTempestade(rng, 'tempestade', 0.1, 1 / 4, 80, 80);
      if (r) {
        raios++;
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.x).toBeLessThan(80);
      }
    }
    // 1 h de tempestade seca a 1/240 por s: ~15, nunca dezenas por minuto.
    expect(raios).toBeGreaterThan(3);
    expect(raios).toBeLessThan(40);
  });
});
