import { describe, expect, it } from 'vitest';
import { MARGEM_MAX } from '../src/sim/agua_margem';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { comOsDoCorte, laminaDoCampo, margemETetoDoCampo, type LaminaAgua } from '../src/sim/mapa/margem_chunk';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { bordaDaQueda } from '../src/sim/mapa/traco_queda';
import { geometriaDaLamina } from '../src/terreno_relevo_view';
import { naQueda, quedasDaMontanha } from './apoio/quedas';

/** Na borda da cachoeira a lâmina, a soleira e a folha têm a mesma largura: senão a lâmina sobra em aba reta no ar. */
describe.each([99, 2, 2024])('a lâmina na borda da cachoeira (semente %i)', (s) => {
  const feitos = new Map<string, { l: LaminaAgua; margem: Float32Array; desenho: ArrayLike<number> } | null>();
  const chunk = (cx: number, cz: number) => {
    const chave = `${cx},${cz}`;
    if (!feitos.has(chave)) {
      const c = gerarChunkRelevo(cx, cz, s), l = laminaDoCampo(c), m = l && margemETetoDoCampo(c)?.margem;
      feitos.set(chave, l && m ? { l, margem: l.corte ? comOsDoCorte(m, 1, l.corte) : m, desenho: geometriaDaLamina(l, m).getAttribute('margemAgua').array } : null);
    }
    return feitos.get(chave)!;
  };
  const todas = quedasDaMontanha(s);
  const chunkDe = (x: number, z: number): [number, number] => [Math.floor(x / TAMANHO_CHUNK), Math.floor(z / TAMANHO_CHUNK)];

  // Das altas às pequenas, até ter visto o bastante: cada uma pede um chunk inteiro, e por isso vão aos pares.
  const fila = [0, 1, 2, 3].flatMap((k) => todas.filter((_, i) => i % 24 === k * 6)), PARES = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  let sobrava = 0, cheios = 0, maiorFora = -Infinity, noPoco = 0, menorNoPoco = Infinity;
  it.each(PARES)('não passa da largura da folha, e enche o meio (par %i)', (par) => {
    for (const q of fila.slice(par * 2, par === PARES.length - 1 ? undefined : par * 2 + 2)) {
      if (sobrava > 1 && cheios > 5) break;
      const b = bordaDaQueda(q, s), c = chunk(...chunkDe(...q.linha[0]));
      if (!b || !c) continue;
      for (let i = 0; i < c.margem.length; i++) {
        const [x, y, z] = c.l.pos.subarray(i * 3, i * 3 + 3), { ao, lado } = naQueda(q, x, z), fora = Math.abs(lado - b.meio) - b.w;
        // A água do poço, logo abaixo da borda, não se estreita, salvo onde ele já é a boca da queda seguinte.
        const deOutra = todas.some((o) => { const n = naQueda(o, x, z); return o !== q && n.ao > -1.6 && n.ao < 0.021 && Math.abs(n.lado) < o.meia[0] + 1.6; });
        if (!deOutra && c.l.comNivel[i] && ao > 0.021 && ao < 1.5 && fora < 1.5 && Math.abs(y - b.baixo) < 0.1) { noPoco++; menorNoPoco = Math.min(menorNoPoco, c.l.tetoNaBorda![i]); }
        if (Math.abs(ao) > 0.021 || fora > 1.5 || Math.abs(y - b.topo) > 0.1) continue;
        const teto = c.l.tetoNaBorda![i];
        if (fora > 0) {
          if (c.margem[i] > 0.05) sobrava++;
          maiorFora = Math.max(maiorFora, c.desenho[i]);
          expect(teto, `a ${fora.toFixed(2)} u da folha, queda em ${q.linha[0]}`).toBeLessThanOrEqual(0);
        } else if (fora < -0.25) {
          cheios++;
          expect(teto, `no meio, queda em ${q.linha[0]}`).toBeGreaterThan(0.05);
        }
      }
    }
    expect(maiorFora).toBeLessThanOrEqual(0);
  });

  it('e viu o bastante para dizer isso', () => {
    expect(sobrava, 'a margem sozinha deixaria aba').toBeGreaterThan(0);
    expect(cheios).toBeGreaterThan(5);
    expect(noPoco).toBeGreaterThan(5);
    expect(menorNoPoco, 'o poço').toBe(MARGEM_MAX);
  });

  it('concorda na divisa, também no chunk que não tem a queda', () => {
    let apertados = 0, divisas = 0;
    const noLugar = (cx: number, cz: number): Map<string, number> => {
      const c = chunk(cx, cz), r = new Map<string, number>(), n = c ? c.margem.length - (c.l.corte?.fracao.length ?? 0) : 0;
      for (let i = 0; i < n; i++) if (c!.l.comNivel[i]) r.set(`${c!.l.pos[i * 3]},${c!.l.pos[i * 3 + 2]}`, c!.l.tetoNaBorda?.[i] ?? 2);
      return r;
    };
    for (const q of todas) {
      const [x, z] = q.linha[0], [cx, cz] = chunkDe(x, z), aX = x - cx * TAMANHO_CHUNK, aZ = z - cz * TAMANHO_CHUNK;
      for (const [vx, vz, longe] of [[1, 0, TAMANHO_CHUNK - aX], [-1, 0, aX], [0, 1, TAMANHO_CHUNK - aZ], [0, -1, aZ]]) {
        if (longe > 0.8 || divisas >= 4) continue;
        divisas++;
        const daVizinha = noLugar(cx + vx, cz + vz);
        for (const [onde, teto] of noLugar(cx, cz)) {
          const outro = daVizinha.get(onde);
          if (outro === undefined) continue;
          if (teto < 2) apertados++;
          expect(outro, `em ${onde}`).toBeCloseTo(teto, 5);
        }
      }
    }
    expect(apertados).toBeGreaterThan(5);
  });
});
