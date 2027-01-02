# A árvore cortada se leva, se arrasta e se empurra

`_jogo`: câmera comum, aproximada. `_perto`: câmera baixa. `folha.jpg`: seis quadros de `levape_jogo`, `leva_perto`, `arrasta_jogo`, `antigo_jogo` e `empurra_perto`, nessa ordem.

- `levape`: o lobo corta uma pequena, pega pelo pé, leva para a frente e faz a curva. De perto, a copa o tapa em parte do caminho.
- `leva`: a mesma, pega pela copa; vem de costas.
- `arrasta`: a média, de costas, por três rumos.
- `antigo`: tronco antigo de 51 kg, arrastado de costas.
- `empurra`: o bisão empurra uma grande, pelo meio e pela ponta.

`leva`, `arrasta` e `antigo` são de antes da última correção do recuo (`d4d3529e`), que muda como ele se vira quando o tronco está entre ele e o rumo.

## Roteiros

`roteiros/`: os cenários da última revisão do arrasto de costas, para copiar em `web/tests/` e rodar com vitest. `zz_c` parede atrás, `zz_f` dois obstáculos, `zz_d` e `zz_n` caminho tocado, `zz_k1` e `zz_k2` copa larga, `zz_h` quadro a quadro.
