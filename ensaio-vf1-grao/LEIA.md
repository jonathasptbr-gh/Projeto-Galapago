# Ensaio VF1d, terceira imagem: o fogo em grão

Só imagem, para o operador escolher; nada daqui vai ao `main`. Parte do [ensaio anterior](../ensaio-vf1-chama/LEIA.md), no mesmo lugar, com a mesma câmera e a mesma hora. É do modo Natural.

## As imagens

| imagem | o que mostra |
|---|---|
| [1 incêndio de dia](1-incendio-dia.jpg) | antes e agora, de longe e de perto |
| [2 à noite](2-incendio-noite.jpg) | antes e agora, de longe e de perto |
| [3 as formas](3-formas.jpg) | um foco sozinho, um cordão e o fogo morrendo |
| [4 fumaça](4-fumaca.jpg) | densa, escura e desfiada |
| [5 queimada fresca](5-queimada.jpg) e [até o verde](5-queimada-ao-verde.jpg) | fuligem e cinza em pó; quatro idades |
| [6 poeira](6-poeira.jpg) | fios rentes, só na terra nua |
| [7 tamanho do grão](7-tamanho-do-grao.jpg) | 3 pixels, o escolhido, e 5 pixels |
| [vídeo de perto](8-perto.mp4) e [de longe](8-longe.mp4) | 1,5 s parada, 2 s andando e 2 s girando |

É ensaio: a cor de mato seco, o fogo que anda sem o limite do verde, o foco, o cordão e as idades da queimada foram postos à mão. O mapa de calor é o do ensaio anterior.

## Como é feita

- **Chama:** gotas macias se somam num quadro pequeno, em que cada ponto é um grão de 3 pixels. Onde elas se juntam viram uma massa só; onde se afastam, a ponta se parte. O quadro do jogo só lê esse calor e escolhe entre três cores secas, com borda recortada.
- **Passo:** o quadro pequeno se refaz 12 vezes por segundo. Entre um passo e outro, o desenho fica preso ao mundo, e a grade dos grãos anda com o chão do fogo, não com a tela.
- **Fumaça e halo:** no mesmo quadro pequeno, e pintados juntos, numa camada só por cima da cena. O halo é o próprio quadro lido borrado.
- **Queimada:** cada grão do chão sorteia se é fuligem, cinza ou terra, com a chance dada pela marca do fogo. A borda é penteada pelo vento, e a mancha velha rareia por sorteio em vez de clarear.
- **Capim:** a lâmina queimada fica ou some por sorteio, em vez de afundar no chão.
- **Poeira:** pontos opacos de terra em fios, só onde não há capim nem água.

**A causa da grade antiga:** o ruído do chão queimado era uma textura que se repetia a cada 1,2 m, alinhada aos eixos do mapa, e a fuligem variava por célula de 1 m. Os dois saíram: o ruído novo é girado, e a célula entra torcida. A fila de brotos vinha do capim afundado, que reaparecia nas dobras do chão; também saiu.

## Quanto custa

Contagem do quadro fotografado, só das peças do efeito. **Somada:** o que halo e fumaça pintam por cima da cena. **Recortada:** os ladrilhos da chama, que é opaca.

| cena | chamadas | triângulos | somada | recortada | quadro pequeno, por passo | ensaio anterior (somada) | primeiro ensaio (somada) |
|---|---|---|---|---|---|---|---|
| dia, de longe | 6 | 14,8 mil | 0,75 | 0,48 | 0,49 | 0,56 | 1,13 |
| dia, de perto | 6 | 16,2 mil | 0,96 | 0,52 | 0,98 | 0,88 a 0,93 | 1,8 a 3,2 |
| noite, de longe | 6 | 14,2 mil | 0,76 | 0,47 | 0,48 | 0,67 | 1,10 |
| noite, de perto | 6 | 15,8 mil | 0,98 | 0,53 | 0,74 | 0,97 | não medido |
| um foco, de perto | 6 | 4,9 mil | 0,54 | 0,43 | 0,11 | não medido | não medido |
| um cordão, de perto | 6 | 18,7 mil | 0,71 | 0,44 | 0,36 | não medido | não medido |
| queimada fresca | 4 | 6,3 mil | 0,05 | 0 | 0,01 | 0,12 (21,6 mil triângulos) | 0,03 (3,5 mil triângulos) |
| poeira | 1 | 1,6 mil | 0 | não separado | 0 | 0,18 e 0,43 | não separado |

Os outros dois faziam o dia de longe com 6 chamadas e 13,2 mil triângulos (o anterior) e 4 chamadas e 1,1 mil (o primeiro).

- A parte somada coube no teto de ~1 tela, e é sempre **uma** camada: não empilha, por mais fogo que haja.
- **O quadro pequeno é custo a mais**, e não havia nos outros ensaios: gotas e nuvens empilham dentro dele. A coluna diz quanto isso pinta, em telas do jogo, a cada passo; são 12 passos por segundo.
- Leituras de textura por ponto: 5 na chama, 7 no halo com fumaça, 1 no chão queimado (o ruído dele é conta). No quadro pequeno, 1 por gota e 3 por nuvem. Antes: 3 na chama, até 7 na fumaça e 6 no chão.
- **FPS não foi medido em aparelho.** Daqui só saem contagens.

## A câmera andando e girando

Medido no vídeo, casando pedaços da chama e do chão de um quadro com o seguinte (entre dois passos):

- **Parada:** a diferença é zero; o grão só muda no passo.
- **Andando:** chama e chão se deslocam igual: 15 pixels por quadro de perto e 8 a 9 de longe. O grão não escorrega.
- **Girando:** a chama gira junto com o chão, e o grão inclina um pouco até o passo seguinte, que o endireita. Quadro a quadro não vi cintilar; em tela de celular, ao vivo, falta olhar.

## O que fica difícil no jogo

1. **O passo pesa num quadro só.** A 60 por segundo, um quadro em cada cinco refaz o quadro pequeno. Se aparecer engasgo, as gotas e a fumaça podem se alternar.
2. **O passe final do jogo** (suaviza bordas e ajusta a cor) borrava o grão. Aqui a chama marca os próprios pontos e o passe os deixa crus; no jogo isso mexe num arquivo que é de todos.
3. **Profundidade de cada ponto da chama:** é por ela que o tronco tapa o fogo, mas ela impede a placa de descartar cedo o que está atrás. Precisa de medida no aparelho.
4. **De noite o queimado fica azul-marinho**, não preto: é a cor que o jogo dá a toda sombra da noite.
5. **Flor e planta miúda não queimam** no jogo de hoje, e sobram verdes na mancha.
6. **Câmera baixa** não foi testada: vista rente, a fumaça é uma camada só e pode parecer chapada.
7. **O capim, o chão e o passe final** mudam quatro arquivos do jogo neste ramo (`queima_chao`, `queima_grama`, `grama_view`, `render`). É código de ensaio, a reescrever.

## Repetir

`cd web && pnpm build`; `node ensaio-vf1-grao/sessao.mjs 7001 "semente=20261130&lugar=-142,186"`; com ela aberta, `curl --data-binary @ensaio-vf1-grao/cenas/1-dia.js http://127.0.0.1:7001/`. Abrir sessão nova antes de `5-poeira`: a queimada das outras cenas fica no chão. O vídeo é a cena `6-video` (quadros em `GALAPAGO_QUADROS`; trocar `PERTO` para o de longe) e o `ffmpeg`. No fim, `python3 ensaio-vf1-grao/prancha.py`.
