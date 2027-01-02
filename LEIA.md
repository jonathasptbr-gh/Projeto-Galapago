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

Para rodar: `roteiros/roda.sh <raiz de um clone com node_modules> <rótulo> c f d n k1 k2` grava em `roteiros/out/<rótulo>/`; `python3 resumo.py rótulo1,rótulo2` compara; `python3 dif.py <antes> <novo> <parede|obst|rota|ularga|copaL> <larga|tc|torto|falta>` lista os casos piores. O "no assertions" de cada teste é esperado: eles só gravam.

- `zz_lib.ts` é refeito pelos usos, não é o do revisor: as contagens são próximas das dele, não iguais.
- O teto de tempo de cada roteiro saiu (rodavam só os casos que coubessem), `zz_d` e `zz_n` vão até 1500 quadros (eram 900), e `zz_n` não usa mais `varaNoCaminho`.
- `zz_v` mostra um caso do caminho tocado quadro a quadro.
