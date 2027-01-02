# Os cascos do bisão no chão: ensaio

Tirado do jogo, no Natural, com o código do ramo `claude/cascos-chao`. Nada disto está no ar.

## O que olhar

Em cada folha: à esquerda a força **recomendada**, à direita uma **2,2 vezes mais funda**. Em cima, a câmera comum; embaixo, de perto (câmera só do ensaio).

| imagem | o que mostra |
|---|---|
| `corre_lama`, `corre_terra`, `corre_grama`, `corre_cascalho` | correndo: um buraco por pata, aos pares |
| `empurra_lama`, `empurra_terra`, `empurra_grama`, `empurra_cascalho` | empurrando: mais fundo e arrastado para trás |
| `pedra_sem_marca` | na pedra e no chão de rocha, nenhuma (decisão do operador); só no capim em volta |
| `andando_sem_marca` | andando sem empurrar: nenhum buraco |

| vídeo | o que mostra |
|---|---|
| `video_corre_comum`, `video_corre_perto` | a corrida no capim |
| `video_empurra_comum`, `video_empurra_perto` | empurrando um tronco caído de verdade |

## Como funciona

- O buraco nasce onde a pata da marcha pousa. O tamanho é o do casco, e a fundura sai do peso do animal sobre a área da pata e da dureza do chão.

| chão | correndo | empurrando |
|---|---|---|
| lama | 8,5 cm | 12 cm |
| capim | 5,5 cm | 7,7 cm |
| terra | 5 cm | 7 cm |
| cascalho | 2,2 cm | 3,1 cm |
| pedra e rocha | nenhum | nenhum |

- No capim, a grama cede em volta do buraco e cresce de volta conforme ele some. Sem isso, a marca ficava escondida.
- **Somem com o tempo:** caem à metade em 8 a 14 horas do jogo, e até 10 vezes mais depressa na chuva cheia.
- **Cabem 128.** Passou, sai a mais velha.

## Custo

| | antes | com as marcas |
|---|---|---|
| chamadas por quadro | 0 | 1 |
| triângulos | 0 | 2 por marca, no máximo 256 (a cena tem de 200 a 400 mil) |
| memória | 0 | cerca de 0,3 MB |
| processador, por pisada | 0 | 0,14 ms na máquina do ensaio, quase tudo para achar o capim |

A malha do chão não é refeita. **FPS no aparelho não foi medido.**

## Limites do ensaio

- Nas fotos de empurrar, o bisão faz a postura de empurrar sem nada na frente, para caber nos quatro chãos. Nos vídeos, o tronco é de verdade.
- O elemento dele foi desligado: o rastro de água da corrida cobre as marcas enquanto dura.
- O cascalho do mapa é uma faixa estreita na beira do rio; nas fotos dele, parte das marcas pega a lama e a terra vizinhas.
- Na câmera comum, correndo no capim, a marca é pequena (o casco tem 20 cm); empurrando, a trilha aparece bem.
- Desenhar o relevo dos cascos leva cerca de 0,14 s ao abrir o jogo. Antes de publicar, isso sai do caminho da abertura.
