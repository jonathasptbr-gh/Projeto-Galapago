/** Fogo da janela (P27): fichas a partir do mapa real, selos e raio da tempestade seca. */
import { describe, expect, it } from 'vitest';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { SELO_RELEVO } from '../src/sim/mapa/edicao_relevo';
import { aplicarSeloAoFogo, fogoDaJanela, raioDaTempestade } from '../src/sim/fogo_janela';
import { Rng } from '../src/sim/rng';
import { coberturaDaSerra, urzeNaSerra } from '../src/sim/mapa/serra';
import { biomaFogoDoRotulo, fichaDaCelula } from '../src/sim/fogo';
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
