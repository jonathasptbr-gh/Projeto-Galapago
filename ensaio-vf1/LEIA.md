# Ensaio VF1: vento e fogo em imagem

Só imagem, para o operador escolher. Nada daqui vai ao `main`: o ramo parte do `main` em `d3f77794` e as mudanças em `web/` são ganchos do ensaio.
Tudo sai do nosso jogo, no mesmo lugar: semente `20261130`, beira de córrego em (-142, 186), com capim, árvore, terra e rocha. Câmera do jogo, retrato de celular; no 2, a câmera olha quase de cima (80°).

## As imagens

| imagem | já existe no jogo | é ensaio |
|---|---|---|
| [1 vento forte](1-vento-forte.jpg), [tira](1-vento-forte-tira.jpg) | a rajada, o capim e as copas que vergam, a névoa | respingo, folha, lâmina de capim, poeira e pedrinha levados; a névoa cortada a 8 fios ou a nenhum |
| [2 pulo em anel](2-pulo-em-anel.jpg), [tira](2-pulo-em-anel-tira.jpg) | o pulo do lobo e o sopro que empurra o capim | o capim deitado e mais claro na linha do anel, as folhas e a poeira que ele solta, o fio de névoa em volta |
| [3 lâmina](3-lamina-tira.jpg), [de perto](3-lamina-perto.jpg) | o lugar | tudo: o corte, o toco claro, as lâminas soltas e o galho, posto ali para ser cortado; o capim está 1,9 vez mais alto |
| [4 incêndio de dia](4-incendio-dia.jpg), [de perto](4-incendio-dia-perto.jpg) | onde o fogo está, o que ele queima e a mancha no chão | a cor de mato seco, as duas chamas, a fumaça, as brasas e o fogo andando com força (a regra de hoje segura o fogo no verde) |
| [5 à noite](5-incendio-noite.jpg) | a noite | o mesmo do 4 e a luz do fogo no capim, no chão e nas plantas; **a água não recebe essa luz** |
| [6 queimada](6-queimada.jpg) | a mancha, a planta que some e volta | a cor de cinza, o esqueleto da árvore, as brasas, o fio de fumaça e os brotos; o estado foi posto à mão, fresco à esquerda e rebrotando à direita |

Não há risco nem linha desenhada no ar em imagem nenhuma. A névoa é a de hoje, em menos fios.

## Quanto custa

Contagem exata do quadro fotografado, só das peças do efeito. **Área transparente:** quanto da tela as peças transparentes cobrem e, entre parênteses, quantas telas cheias elas pintam somadas (sem descontar o que fica atrás de algo).

| efeito | chamadas | triângulos | área transparente |
|---|---|---|---|
| 1 vento, hoje (botão da rajada, com a névoa cheia) | 2 | 360 | 23% (0,29) |
| 1 vento, fio de névoa | 7 | 3.673 | 35% (0,52) |
| 1 vento, sem névoa | 6 | 2.763 | 12% (0,17) |
| 2 pulo, hoje | 3 | 660 | 48% (0,63) |
| 2 pulo, fio de névoa | 6 | 724 | 7% (0,08) |
| 2 pulo, sem névoa | 5 | 340 | 2% (0,02) |
| 3 lâmina (hoje não existe) | 6 | 1.506 | 1% (0,01) |
| 4 incêndio, hoje (48 chamas) | 2 | 192 | 3% (0,05) |
| 4 incêndio, chama A | 4 | 7.622 | 28% (0,49) |
| 4 incêndio, chama B | 4 | 1.096 | 44% (1,13) |
| 5 noite, chama A | 4 | 7.652 | 31% (0,41) |
| 5 noite, chama B | 4 | 1.134 | 47% (1,10) |
| 6 queimada | 5 | 3.506 | 2% (0,03) |

A névoa, a poeira e a fumaça nascem ao acaso: a área transparente muda de um quadro para outro. No vento de hoje já deu de 5% a 23% da tela; no pulo de hoje, de 16% a 48%.

O quadro inteiro varia de 121 a 171 chamadas e de 177 a 280 mil triângulos nesse lugar, conforme a sombra se refaz ou não naquele quadro; por isso a conta da tabela é por efeito.

**As duas chamas** (até 48 focos, o teto de hoje):

- **A, facetada:** opaca, 4 línguas por foco e 35 triângulos cada, 6.720 no teto. Não soma área transparente. É a mais perto do low poly.
- **B, macia:** transparente, 2 cartões por foco, 192 triângulos no teto. Soma de 0,6 a 0,7 tela cheia no plano comum e de 0,8 a 0,9 de perto.

**Luz da noite:** nenhuma chamada nem triângulo a mais. Uma textura de 80 × 80 refeita com o fogo e lida uma vez por vértice em todo material iluminado.
**Corte e anel no capim:** nenhuma chamada nem triângulo a mais; é conta no shader do capim enquanto o efeito dura.

## O risco no FPS

Nada foi medido em aparelho; daqui só saem contagens.

1. **A fumaça é o maior risco.** São umas 30 nuvens; de perto, medi de 0,9 a 2,4 telas cheias, e no pior quadro elas cobriram a tela inteira. O item do incêndio precisa de um teto de área, não só de número: nuvem que encolhe ou some perto da câmera.
2. **A chama B soma em cima da fumaça:** de perto, as duas juntas pintaram de 1,8 a 3,2 telas cheias.
3. A chama A pesa em triângulos, uns 3% do quadro, e quase nada em área.
4. A luz da noite pesa no vértice, e o capim é quase todo o quadro: medir no S20 FE antes de fechar.
5. O vento sem névoa cobre menos área que o de hoje; com o fio, cobre mais, por causa da poeira.

## Achado no jogo de hoje

O capim todo queimado deita e desce só 8 cm; onde o chão dobra, ele volta a aparecer inteiro na mancha. No ensaio ele desce 6 vezes mais, e ainda sobram tufos claros (se veem no 4 e no 5).

## Repetir

`cd web && pnpm build`; `node ensaio-vf1/sessao.mjs 7001 "semente=20261130&lugar=-142,186"`; com ela aberta, `curl --data-binary @ensaio-vf1/cenas/4.js http://127.0.0.1:7001/` grava as fotos em `ensaio-vf1/imagens/` (criar a pasta; ela não vai ao ramo) e devolve a contagem. No fim, `python3 ensaio-vf1/prancha.py`. O lugar saiu de `procurar.mjs`.
