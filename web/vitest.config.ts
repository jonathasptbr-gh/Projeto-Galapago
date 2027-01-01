import { availableParallelism } from 'node:os';
import { configDefaults, defineConfig } from 'vitest/config';
import { AvisoDeArquivosPesados, AvisoDeCasosLentos } from './tests/apoio/casos_lentos.ts';
import { PESADOS, PartesPorTempo } from './tests/apoio/partes.ts';

// No CI o dobro: o mesmo caso varia ~1,6× de uma máquina de lá para outra.
const LIMITE_MS = process.env.CI ? 40_000 : 20_000;
/** O grupo rápido, que segura a publicação (`partes.ts`). */
const RAPIDOS = process.env.GALAPAGO_SUITE === 'rapidos';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Só o grupo rápido tira arquivos, e só por esta variável; o completo é a suíte sem ela.
    exclude: [...configDefaults.exclude, ...(RAPIDOS ? PESADOS : [])],
    // Cede o laço de eventos entre casos (arquivo longo e síncrono derruba o RPC do worker).
    setupFiles: ['tests/ceder_laco.ts'],
    // Um worker por núcleo (o padrão do Vitest deixa um núcleo parado). Os
    // testes são CPU pura e a thread principal só coordena: medido no B9
    // (2026-12-14, 4 núcleos como o runner do CI), 3 → 4 workers baixou o
    // suite de ~3 min 40 s para ~3 min, sem piorar o caso mais lento.
    maxWorkers: availableParallelism(),
    // Caso que termina sem conferir nada reprova: teste vazio passa sempre.
    expect: { requireAssertions: true },
    // O CI divide a suíte (`--shard`) pelo tempo de cada arquivo; os longos correm primeiro.
    sequence: { sequencer: PartesPorTempo },
    // Limite por caso. Caso que passa de ~10 s sozinho se divide ou
    // reaproveita a janela gerada (guia web, "Testes lentos"); subir o
    // limite não é a correção.
    testTimeout: LIMITE_MS,
    hookTimeout: LIMITE_MS,
    // Dizer os `reporters` tira os do padrão: o do GitHub, que marca no run o caso que caiu, volta aqui.
    reporters: ['default', ...(process.env.GITHUB_ACTIONS ? ['github-actions'] : []), new AvisoDeCasosLentos(LIMITE_MS),
      // O teto é do tempo do CI: a máquina de quem trabalha é outra.
      ...(RAPIDOS && process.env.CI ? [new AvisoDeArquivosPesados()] : [])],
  },
});
