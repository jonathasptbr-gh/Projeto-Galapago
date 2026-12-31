# Ensaio VF1d, terceira imagem: o fogo em grumos, com volume

Só imagem, para o operador escolher; nada daqui vai ao `main`. Parte do [ensaio anterior](../ensaio-vf1-chama/LEIA.md), no mesmo lugar, com a mesma câmera e a mesma hora. É do modo Natural. O pedido do operador: grânulos macios e mesclados, no nosso estilo, e uma chama com volume, não uma faixa. Uma versão anterior, de pixel nítido, está no commit `8548a624`.

## As imagens

| imagem | o que mostra |
|---|---|
| [1 incêndio de dia](1-incendio-dia.jpg) | antes e agora, de longe e de perto |
| [2 à noite](2-incendio-noite.jpg) | antes e agora, de longe e de perto |
| [3 as formas](3-formas.jpg) | um foco sozinho, um cordão e o fogo morrendo |
| [4 fumaça](4-fumaca.jpg) | densa, escura, com corpo, subindo |
| [5 queimada fresca](5-queimada.jpg) e [até o verde](5-queimada-ao-verde.jpg) | fuligem e cinza em pó mesclado; quatro idades |
| [6 poeira](6-poeira.jpg) | fios rentes, só na terra nua |
| [7 o volume](7-volume.jpg) | o mesmo cordão de cima, de lado e com a câmera virada |
| [9 o peso](9-peso.jpg) | a chama cheia, uma mais leve e uma de grumo graúdo |
| [vídeo de perto](8-perto.mp4) e [de longe](8-longe.mp4) | 1,5 s parada, 2 s andando e 2 s girando |

É ensaio: a cor de mato seco, o fogo que anda sem o limite do verde, o foco, o cordão e as idades da queimada foram postos à mão. O mapa de calor é o do ensaio anterior.

## Como é feita

- **Chama:** uma nuvem de grumos macios, cada um com lugar no mundo. Há um leito baixo e largo que ferve, línguas que são colunas redondas, afinam e se partem no alto, e pedaços soltos que sobem e somem.
- **Volume:** os grumos são desenhados de trás para a frente. Na coluna, o frio fica na volta **vista daqui**, então o miolo aparece claro de qualquer lado. Por isso não há tira nem cartão.
- **Cor:** vem do calor em cada ponto, macio, e não da célula: branco e amarelo no miolo, laranja na borda, vermelho no que se solta ou morre.
- **Fumaça:** bolas de beira desfiada, claras do lado do sol e acesas por baixo perto do fogo. Entram na mesma nuvem, na ordem da chama, então uma passa na frente ou atrás da outra. Onde ela taparia o fogo visto da câmera, abre: é escolha de desenho, não física.
- **Onde são pintadas:** num quadro com metade da resolução, com a cor e a distância de cada ponto. O jogo recebe esse quadro numa camada só, e o que está na frente do fogo o tapa. O halo é o mesmo quadro lido borrado, em outra camada.
- **Queimada:** fuligem, cinza e terra se misturam por um limite macio, que um sorteio miúdo (1,5 pixel) entorta: de perto lê como pó, de longe como mancha. A borda é penteada pelo vento, e a mancha velha se abre aos poucos.
- **Capim:** a lâmina queimada fica ou some por sorteio, em vez de afundar no chão.
- **Poeira:** pontos opacos de terra em fios, só onde não há capim nem água.

**A causa da grade antiga:** o ruído do chão queimado era uma textura que se repetia a cada 1,2 m, alinhada aos eixos do mapa, e a fuligem variava por célula de 1 m. Os dois saíram: o ruído novo é girado, e a célula entra torcida. A fila de brotos vinha do capim afundado, que reaparecia nas dobras do chão; também saiu.

## Quanto custa

Contagem do quadro fotografado, só das peças do efeito. **Pintura dos grumos:** a soma de chama e fumaça, umas sobre as outras, em telas cheias do jogo. **No jogo:** as duas camadas que entram na cena, em telas cheias.

| cena | grumos (dos quais fumaça) | chamadas | triângulos | pintura dos grumos | no jogo: chama com fumaça + halo |
|---|---|---|---|---|---|
| dia, de longe | 11,1 mil (0,4) | 5 | 30,7 mil | 1,38 | 0,68 + 0,71 |
| dia, de perto | 4,8 mil (0,4) | 5 | 20,6 mil | 2,67 | 1,00 + 0,83 |
| **dia, de perto, leve** | 2,7 mil (0,4) | 5 | 16,6 mil | **1,13** | 1,00 + 0,83 |
| noite, de longe | 11,7 mil (0,4) | 5 | 32,7 mil | 1,48 | 0,73 + 0,71 |
| noite, de perto | 4,3 mil (0,4) | 5 | 19,9 mil | 2,07 | 0,99 + 0,80 |
| um foco, de perto | 0,6 mil | 5 | 5,2 mil | 0,33 | 0,21 + 0,65 |
| um cordão, de perto | 3,0 mil (0,4) | 5 | 18,5 mil | 1,15 | 0,65 + 0,81 |
| cordão, câmera virada ao longo dele | 9,3 mil (0,3) | 5 | 33,4 mil | **2,97** | 0,94 + 1,00 |
| queimada fresca | 0,1 mil | 4 | 6,5 mil | 0,03 | 0,06 + 0 |
| poeira | 0 | 1 | 3,6 mil | 0 | pontos opacos |

Para comparar, no jogo: o ensaio anterior somava 0,56 de longe e 0,88 a 0,93 de perto; o primeiro, 1,13 e 1,8 a 3,2.

- **Está bem acima do teto de ~1 tela**, como o operador aceitou nesta etapa: de perto, 2,67 de grumos mais 1,83 no jogo. O pior caso é a câmera olhando ao longo do fogo.
- **Leituras de textura por ponto:** 1 por grumo de chama e 3 por bola de fumaça; no jogo, 2 na chama e 5 no halo; 1 no chão queimado (o ruído dele é conta).
- **Processador:** calcular e ordenar os grumos levou 22 ms de perto e 51 ms de longe, neste container. Assim não entra no jogo.
- **FPS não foi medido em aparelho**, então a distância até a meta (90 de folga no jogo comum, 75 nos piores lugares, no S24 Ultra) não tem número ainda.

### O que dá para baixar sem perder o corpo

1. **A versão leve:** metade dos grumos, 30% maiores, num quadro de 1/3 da resolução. Pinta 1,13 em vez de 2,67, e a imagem quase não muda ([9](9-peso.jpg)).
2. **De longe, menos grumos por célula:** cada um tem poucos pixels ali, e 11 mil é desperdício.
3. **O cálculo na placa de vídeo:** o movimento de cada grumo é conta pura, sem memória do quadro anterior. No processador sobra ordenar as células.
4. **Refazer a chama 30 vezes por segundo**, e não 60; o quadro já fica preso ao mundo entre uma vez e outra.

## A câmera andando e girando

Cada grumo tem lugar no mundo, e não na tela, então ele não escorrega quando a câmera anda nem quando gira. No vídeo a chama é refeita a cada quadro, a 30 por segundo. No jogo a 60, com a chama a 30, um quadro em cada dois é reaproveitado, preso ao chão: isso não foi filmado.

## O que ainda não convence

- **A frente do fogo, de cima, ainda lê como uma faixa larga.** Tem corpo e borda rasgada, mas poucas línguas bem mais altas que o resto. No foco sozinho e na câmera virada o volume aparece melhor.
- **A fumaça solta bolas redondas** nas pontas da coluna, vista de longe.
- **A poeira continua discreta:** de longe quase não se nota.
- **A brasa miúda no preto** são pontos de tamanho igual, e de perto parecem confete.

## O que fica difícil no jogo

1. **O peso:** ver acima; sem a conta na placa de vídeo não há como.
2. **O passe final do jogo** (suaviza bordas e ajusta a cor) amarelava o miolo claro. Aqui a chama marca os próprios pontos e o passe os deixa crus; no jogo isso mexe num arquivo que é de todos.
3. **Tronco no meio do fogo:** cada ponto da chama tem uma distância só, a média do que está ali. Um tronco fino dentro da massa aparece ou some de uma vez.
4. **De noite o queimado fica azul-marinho**, não preto: é a cor que o jogo dá a toda sombra da noite.
5. **Flor e planta miúda não queimam** no jogo de hoje. Nas fotos foram escondidas; no jogo alguém precisa fazê-las queimar.
6. **Câmera baixa:** a chama se sustenta de lado ([7](7-volume.jpg)); a fumaça vista assim aparece pouco nas fotos e falta avaliar.
7. **O capim, o chão e o passe final** mudam quatro arquivos do jogo neste ramo (`queima_chao`, `queima_grama`, `grama_view`, `render`). É código de ensaio, a reescrever.

## Repetir

`cd web && pnpm build`; `node ensaio-vf1-grao/sessao.mjs 7001 "semente=20261130&lugar=-142,186"`; com ela aberta, `curl --data-binary @ensaio-vf1-grao/cenas/1-dia.js http://127.0.0.1:7001/`. Abrir sessão nova antes de `5-poeira`: a queimada das outras cenas fica no chão. O vídeo é a cena `6-video` (quadros em `GALAPAGO_QUADROS`; trocar `PERTO` para o de longe) e o `ffmpeg`. No fim, `python3 ensaio-vf1-grao/prancha.py`.
