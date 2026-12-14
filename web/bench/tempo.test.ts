// Tempo de geração, medido FORA do suite paralelo (L16/B29). O gate prova a
// correção; aqui o cronômetro roda sozinho, um arquivo e um worker, para o
// número não depender da carga dos outros casos. Rodar: `tools/bench.sh`.
import { describe, expect, it } from 'vitest';
import { ALTURA_JANELA, LARGURA_JANELA, TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { gerarChunk } from '../src/sim/mapa/chunk';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { margemDoChunk } from '../src/terreno_relevo_view';

function medir<T>(f: () => T): [T, number] {
  const t0 = performance.now();
  const r = f();
  return [r, performance.now() - t0];
}

describe('tempo de geração (sozinho)', () => {
  it('margemDoChunk do chunk do lago do início: < 400 ms (melhor de 5)', () => {
    // Chunk (9,-5) da semente 42: o lago e o rio que chega nele (água A1).
    // Cada rodada usa um chunk novo (a margem é memorizada por chunk); o
    // melhor de 5 mede o código, não um vizinho que roubou CPU na rodada.
    const tempos: number[] = [];
    for (let i = 0; i < 5; i++) {
      const a = gerarChunkRelevo(9, -5, 42, 'jogo');
      const [m, ms] = medir(() => margemDoChunk(a));
      expect(m).not.toBeNull();
      tempos.push(ms);
    }
    const melhor = Math.min(...tempos);
    console.log(`[bench] margemDoChunk (9,-5) s42: melhor ${melhor.toFixed(1)} ms de [${tempos.map((t) => t.toFixed(0)).join(', ')}] (limite 400)`);
    expect(melhor).toBeLessThan(400);
  });

  it('gerarChunk e gerarJanela (informativo)', () => {
    const [, tChunk] = medir(() => gerarChunk(7, -3));
    const [, tJanela] = medir(() => gerarJanela(0, 0));
    console.log(`[bench] gerarChunk: ${tChunk.toFixed(2)} ms · gerarJanela 5×5 (80×80): ${tJanela.toFixed(2)} ms`);
  });

  it('vegetação da janela do selo (informativo)', () => {
    const [seloX, seloZ] = inicioDoMundo();
    const mapa = gerarJanela(
      Math.floor((seloX - LARGURA_JANELA / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK,
      Math.floor((seloZ - ALTURA_JANELA / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK,
    );
    const [v, ms] = medir(() => gerarVegetacao(mapa));
    console.log(`[bench] F3 vegetação do selo: ${v.arvores.length} árvores · ${ms.toFixed(1)} ms`);
  });
});
