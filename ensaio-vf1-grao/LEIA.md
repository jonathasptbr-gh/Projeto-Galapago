# Ensaio VF1d, terceira imagem: o fogo em grumos, com volume

Só imagem, para o operador escolher; nada daqui vai ao `main`. Parte do [ensaio anterior](../ensaio-vf1-chama/LEIA.md), no mesmo lugar, com a mesma câmera e a mesma hora. É do modo Natural. O pedido do operador: grânulos macios e mesclados, no nosso estilo, e uma chama com volume, não uma faixa. Uma versão anterior, de pixel nítido, está no commit `8548a624`.

## As imagens

| imagem | o que mostra |
|---|---|
| [1 incêndio de dia](1-incendio-dia.jpg) | antes e agora, de longe e de perto |
| [2 à noite](2-incendio-noite.jpg) | antes e agora, de longe e de perto |
| [3 as formas](3-formas.jpg) | um foco sozinho, um cordão e o fogo morrendo |
| [4 fumaça](4-fumaca.jpg) | densa, escura e desfiada |
| [5 queimada fresca](5-queimada.jpg) e [até o verde](5-queimada-ao-verde.jpg) | fuligem e cinza em pó; quatro idades |
| [6 poeira](6-poeira.jpg) | fios rentes, só na terra nua |
| [7 o volume](7-volume.jpg) | o mesmo cordão de cima, de lado e com a câmera virada |
| [9 o peso](9-peso.jpg) | a chama cheia, uma mais leve e uma de grumo graúdo |
| [vídeo de perto](8-perto.mp4) e [de longe](8-longe.mp4) | 1,5 s parada, 2 s andando e 2 s girando |

É ensaio: a cor de mato seco, o fogo que anda sem o limite do verde, o foco, o cordão e as idades da queimada foram postos à mão. O mapa de calor é o do ensaio anterior.

## Como é feita

- **Chama:** uma nuvem de grumos macios, cada um com lugar no mundo. Há um leito baixo e largo que ferve, línguas que são colunas redondas, afinam e se partem no alto, e pedaços soltos que sobem e somem.
- **Volume:** os grumos são desenhados de trás para a frente. Na coluna, o frio fica na volta **vista daqui**, então o miolo aparece claro de qualquer lado. Por isso não há tira nem cartão.
- **Cor:** vem do calor em cada ponto, macio, e não da célula: branco e amarelo no miolo, laranja na borda, vermelho no que se solta ou morre.
- **Onde é pintada:** num quadro com metade da resolução, com a cor e a distância de cada ponto. O jogo recebe esse quadro numa camada só, e o que está na frente do fogo o tapa.
- **Fumaça e halo:** num quadro pequeno, em 1/3 da resolução, e pintados juntos, numa camada só por cima da cena. O halo é o quadro da chama lido borrado.
- **Queimada:** cada grão do chão sorteia se é fuligem, cinza ou terra, com a chance dada pela marca do fogo. A borda é penteada pelo vento, e a mancha velha rareia por sorteio em vez de clarear.
- **Capim:** a lâmina queimada fica ou some por sorteio, em vez de afundar no chão.
- **Poeira:** pontos opacos de terra em fios, só onde não há capim nem água.

**A causa da grade antiga:** o ruído do chão queimado era uma textura que se repetia a cada 1,2 m, alinhada aos eixos do mapa, e a fuligem variava por célula de 1 m. Os dois saíram: o ruído novo é girado, e a célula entra torcida. A fila de brotos vinha do capim afundado, que reaparecia nas dobras do chão; também saiu.

## Quanto custa

Contagem do quadro fotografado, só das peças do efeito. **Pintura no quadro da chama:** a soma dos grumos, uns sobre os outros, em telas cheias do jogo. **No jogo:** o que chama e fumaça com halo pintam por cima da cena.

| cena | grumos | chamadas | triângulos | pintura da chama | pintura da fumaça | no jogo: chama + fumaça e halo |
|---|---|---|---|---|---|---|
| dia, de longe | 11,1 mil | 6 | 30,3 mil | 0,77 | 0,29 | 0,35 + 0,77 |
| dia, de perto | 3,8 mil | 6 | 17,3 mil | 0,97 | 0,82 | 0,43 + 0,99 |
| **dia, de perto, leve** | 2,1 mil | 6 | 13,9 mil | **0,37** | 0,83 | 0,42 + 0,99 |
| noite, de longe | 11,2 mil | 6 | 30,8 mil | 0,77 | 0,27 | 0,36 + 0,79 |
| noite, de perto | 3,8 mil | 6 | 17,5 mil | 0,97 | 0,52 | 0,43 + 0,98 |
| um foco, de perto | 0,6 mil | 6 | 5,0 mil | 0,32 | 0,02 | 0,16 + 0,65 |
| um cordão, de perto | 2,6 mil | 6 | 17,1 mil | 0,83 | 0,16 | 0,36 + 0,91 |
| cordão, câmera virada ao longo dele | 9,0 mil | 6 | 31,6 mil | **2,71** | 0,17 | 0,69 + 1,00 |
| queimada fresca | 0 | 4 | 6,4 mil | 0 | 0,01 | 0 + 0,06 |
| poeira | 0 | 1 | 1,6 mil | 0 | 0 | pontos opacos |

Para comparar, no jogo: o ensaio anterior somava 0,56 de longe e 0,88 a 0,93 de perto; o primeiro, 1,13 e 1,8 a 3,2.

- **Está acima do teto de ~1 tela** somando tudo, como o operador aceitou nesta etapa. O pior caso é a câmera olhando ao longo do fogo.
- **Leituras de textura por ponto:** 1 por grumo, 3 por nuvem de fumaça, 2 na chama e 8 na fumaça com halo dentro do jogo, 1 no chão queimado (o ruído dele é conta).
- **Processador:** calcular e ordenar os grumos levou 18 ms de perto e 47 ms de longe, neste container. Assim não entra no jogo.
- **FPS não foi medido em aparelho**, então a distância até a meta (90 de folga no jogo comum, 75 nos piores lugares, no S24 Ultra) não tem número ainda.

### O que dá para baixar sem perder o corpo

1. **A versão leve:** metade dos grumos, 30% maiores, num quadro de 1/3 da resolução. Pinta 0,37 em vez de 0,97, e a imagem quase não muda ([9](9-peso.jpg)).
2. **De longe, menos grumos por célula:** cada um tem poucos pixels ali, e 11 mil é desperdício.
3. **O cálculo na placa de vídeo:** o movimento de cada grumo é conta pura, sem memória do quadro anterior. No processador sobra ordenar as células.
4. **Refazer a chama 30 vezes por segundo**, e não 60; o quadro já fica preso ao mundo entre uma vez e outra.

## A câmera andando e girando

Cada grumo tem lugar no mundo, e não na tela, então ele não escorrega quando a câmera anda nem quando gira. No vídeo a chama é refeita a cada quadro, a 30 por segundo. No jogo a 60, com a chama a 30, um quadro em cada dois é reaproveitado, preso ao chão: isso não foi filmado.

## O que fica difícil no jogo

1. **O peso:** ver acima; sem a conta na placa de vídeo não há como.
2. **O passe final do jogo** (suaviza bordas e ajusta a cor) amarelava o miolo claro. Aqui a chama marca os próprios pontos e o passe os deixa crus; no jogo isso mexe num arquivo que é de todos.
3. **Tronco no meio do fogo:** cada ponto da chama tem uma distância só, a média do que está ali. Um tronco fino dentro da massa aparece ou some de uma vez.
4. **De noite o queimado fica azul-marinho**, não preto: é a cor que o jogo dá a toda sombra da noite.
5. **Flor e planta miúda não queimam** no jogo de hoje, e sobram verdes na mancha.
6. **Câmera baixa:** a chama se sustenta de lado ([7](7-volume.jpg)); a fumaça vista assim é uma camada só e não foi avaliada. O pó do chão, rente, estica em riscos.
7. **O capim, o chão e o passe final** mudam quatro arquivos do jogo neste ramo (`queima_chao`, `queima_grama`, `grama_view`, `render`). É código de ensaio, a reescrever.

## Repetir

`cd web && pnpm build`; `node ensaio-vf1-grao/sessao.mjs 7001 "semente=20261130&lugar=-142,186"`; com ela aberta, `curl --data-binary @ensaio-vf1-grao/cenas/1-dia.js http://127.0.0.1:7001/`. Abrir sessão nova antes de `5-poeira`: a queimada das outras cenas fica no chão. O vídeo é a cena `6-video` (quadros em `GALAPAGO_QUADROS`; trocar `PERTO` para o de longe) e o `ffmpeg`. No fim, `python3 ensaio-vf1-grao/prancha.py`.
