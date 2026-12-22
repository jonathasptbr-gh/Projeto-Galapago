# Comentários falsos conferidos na leitura (em 3263fc95)

Só os citados pelo nome no relatório do experimento. Ele contou 27 locais verdadeiros entre 92 alarmes; a lista completa dos 27 não foi gravada. Os alarmes por triar estão em `comentarios-alarmes.tsv`.

- `dados/acoes.json` e `dados/gestos.json` (`_leia`): `carga_tiro_s`, `dura_s`, `caminho_livre` e o botão CONFIG não existem.
- `sim/vento_visivel.ts` 45, 128, 136: `data/vento_visivel.json` mudou para `dados/`.
- `main.ts:2708` `uBatida`; `dobra_arvore.ts:79` `uRajadasArvore`; `resposta_altura.ts:12` `BRISA_TAU_MAX`; `inicio.ts:10` `ChunkManager`
- `chao_view.ts:41` `CODIGO_CHAO`; `oclusao_view.ts:18` `leafTree`; `render.ts:89` `uFeixesContraste`
- `teste_gpu_jogo.ts:224` "REFLEXO: SÓ DO CÉU"

Comentário solto, para religar à declaração certa: `contato.ts:468`, `sombra_tela.ts:675`, `mundo_chunks.ts:1828`, `flora_plano.ts:274`, `grama_view.ts:168` e `:190`. Os outros de `jsdoc-orfao.txt` são inofensivos ou por triar.
