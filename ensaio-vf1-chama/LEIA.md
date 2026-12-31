# Ensaio VF1d: a chama fluida, a fumaça e a queimada

Só imagem, para o operador escolher; nada daqui vai ao `main`. Parte do [primeiro ensaio](../ensaio-vf1/LEIA.md), no mesmo lugar, com a mesma câmera e a mesma hora. É do modo Natural; no Artístico fica a chama facetada de lá.

## As imagens

| imagem | o que mostra |
|---|---|
| [1 incêndio de dia](1-incendio-dia.jpg) | a macia do primeiro ensaio, a nova de longe e a nova de perto |
| [2 três quadros](2-chama-tira.jpg) e [vídeo de 4 s](2-chama-perto.mp4) | a chama de perto, em movimento |
| [3 à noite](3-incendio-noite.jpg) | a mesma chama, com a luz do fogo do primeiro ensaio |
| [4 fumaça](4-fumaca.jpg) e [poeira](4-poeira.jpg) | fios levados pelo vento; poeira em terra seca e em lugar úmido |
| [5 queimada fresca](5-queimada.jpg) e [até o verde](5-queimada-ao-verde.jpg) | carvão, cinza, galho e haste queimados; quatro idades, da fresca à quase verde |

É ensaio: a cor de mato seco, o fogo que anda sem o limite do verde, as idades da queimada e o "seco" e "úmido" da poeira foram postos à mão. A água não recebe a luz do fogo.

## Como é feita

- **Chama:** até 20 tiras contínuas atravessadas na vista, numa chamada de desenho. A altura sai de um mapa de calor do fogo, amaciado: onde há fogo a tira sobe, onde não há ela some, e um foco se liga ao outro.
- **Fumaça e poeira:** uma folha só, que o vento leva, com malha apenas onde há fumaça. Cada ponto da tela é pintado quase sempre uma vez, então a folha não empilha como as nuvens.
- **Queimada:** conta no material do chão (carvão, cinza em manchas, terra tostada, relevo pela luz) e três peças opacas por cima: haste, galho e carvão. O capim todo queimado some de vez, e os tufos claros saíram.

**Só um caminho para a chama.** O segundo, um volume em que cada ponto da tela anda 9 passos dentro do fogo, foi testado e descartado: visto de cima virava nuvem granulada, sem línguas, e cada ponto fazia até 63 leituras de textura, contra 3 das tiras. O código ficou em `chama.js` (`volume`).

## Quanto custa

Contagem do quadro fotografado, só das peças do efeito, com a mesma conta do primeiro ensaio. **Telas cheias:** quanto as peças transparentes pintam, somadas.

| cena | chamadas | triângulos | telas cheias | primeiro ensaio (chama B) |
|---|---|---|---|---|
| incêndio de dia, de longe | 6 | 13,2 mil | 0,56 | 4 chamadas, 1,1 mil, 1,13 |
| incêndio de dia, de perto | 6 | 13,2 a 14,5 mil | 0,88 a 0,93 | 1,8 a 3,2 telas |
| noite, de longe | 6 | 15,1 mil | 0,67 | 4 chamadas, 1,1 mil, 1,10 |
| noite, de perto | 6 | 15,4 mil | 0,97 | não medido |
| poeira em terra seca, longe e perto | 1 | 0,4 mil | 0,18 e 0,43 | não separado |
| poeira em lugar úmido, longe e perto | 1 | 0,1 mil | 0,10 e 0,22 | não separado |
| queimada fresca | 4 | 21,6 mil | 0,12 | 5 chamadas, 3,5 mil, 0,03 |

- Coube no teto de ~1 tela na resolução normal. Desenhar em resolução menor não foi usado nem é preciso para isso.
- Os triângulos a mais são quase todos galho, carvão e haste, opacos; dá para cortar pela metade sem mudar muito a imagem.
- Leituras de textura por ponto: 3 na chama, até 7 na fumaça, 6 a mais no chão queimado.
- O mapa da fumaça custa 0,4 ms de CPU por quadro neste container; no celular é mais, e ele pode andar menos vezes por segundo.
- **FPS não foi medido em aparelho.** Daqui só saem contagens.

## O que fica difícil no jogo

1. **Câmera baixa:** a folha de fumaça vista de lado fica fina. Para ela esconder quem está dentro, falta outra peça para esse ângulo.
2. **Câmera que gira:** as tiras giram com a vista, e o desenho da chama escorrega durante o giro. Não foi testado aqui.
3. **Fumaça na copa:** onde a folha cruza uma árvore, a borda corta seco.
4. **De noite** o capim iluminado chega perto da cor da chama, e ela se destaca menos que de dia.
5. **Flor e planta miúda não queimam** no jogo de hoje, e sobram verdes na mancha.
6. **O primeiro broto nasce em fila** (imagem 2 da rebrota), no mesmo lugar em que sobravam os tufos claros: a dobra do chão. Na queimada fresca eles sumiram; na rebrota falta espalhar.

## Repetir

`cd web && pnpm build`; `node ensaio-vf1-chama/sessao.mjs 7001 "semente=20261130&lugar=-142,186"`; com ela aberta, `curl --data-binary @ensaio-vf1-chama/cenas/1-dia.js http://127.0.0.1:7001/`. Abrir sessão nova antes de `4-queimada` e de `3-poeira`: o vento e a árvore queimada de uma cena passam para a outra. O vídeo é a cena `5-video` (quadros em `GALAPAGO_QUADROS`) e o `ffmpeg`. No fim, `python3 ensaio-vf1-chama/prancha.py`.
