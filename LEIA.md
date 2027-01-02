# A força sem elemento (etapa B): o lobo arrasta, e a pedra solta sai do lugar

Filmado do jogo, no Natural, semente 42, a 15 quadros por segundo de vídeo. Cada cena tem duas versões: `-perto` e `-comum` (a câmera de sempre).

| vídeo em `B/` | o que olhar |
|---|---|
| `lobo_leva` | tronco do tamanho dele: morde, anda para a frente, e a ponta vem atrás |
| `lobo_arrasta` | tronco de até duas vezes o peso dele: vira-se e vai de costas, devagar |
| `lobo_puxa` | tronco pesado demais: estica, não leva, larga |
| `lobo_pedra_pequena` | tira do chão e leva na boca; solta, ela cai e pousa |
| `lobo_pedra_media` | morde a beira e arrasta de costas |
| `lobo_pedra_grande` | morde a beira e puxa; ela não sai |
| `bisao_empurra_pequena`, `_media`, `_grande` | anda com a pedra à frente da testa; quanto mais pesada, mais devagar |
| `bisao_cabeca_pequena`, `_media`, `_grande` | a cabeçada joga: longe a pequena, um pouco a grande |

| cena | peso da peça |
|---|---|
| `lobo_leva`, `lobo_arrasta`, `lobo_puxa` | 111, 184 e 474 kg |
| `lobo_pedra_pequena`, `_media`, `_grande` | 32, 78 e 601 kg |
| `bisao_*_pequena`, `_media`, `_grande` | 45, 279 e 601 kg |

O capim esconde a batida nas pedras menores. Por isso quatro cenas têm também `-perto-sem-capim`, **só para o vídeo**: `lobo_pedra_pequena`, `lobo_pedra_media`, `bisao_empurra_pequena` e `bisao_cabeca_pequena`.

Na câmera comum, árvores cobrem parte do arrasto (`lobo_arrasta`, `lobo_pedra_media`). No começo de alguns vídeos a câmera ainda está chegando ao animal: ele foi posto ali para a filmagem.

Em `tiras/`, quadros seguidos (15 por segundo) da cabeçada: a testa encosta e, no quadro seguinte, a pedra já saiu. `bisao_empurra_media` e `lobo_pedra_media-sem-capim` são a mesma cena com intervalos maiores.
