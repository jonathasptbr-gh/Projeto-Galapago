# E6h: a imagem do recanto

Ensaio, só neste ramo. Nada foi ao `main`, a `VERSAO_GERADOR` não mudou, e dormir, renascer e trocar de animal não existem aqui. É tudo feito no código do jogo, sem arte paga nem modelo de fora.

## As imagens

Fim da primavera, tempo limpo, celular em retrato.

| imagem | o que mostra |
|---|---|
| [vale, ao chegar](imagens/vale_chegada.jpg) | riacho no fundo do vale, morangos à esquerda e a toca no barranco; câmera comum |
| [vale, de perto](imagens/vale_perto.jpg) | a mesma toca, do riacho |
| [vale, ao entardecer](imagens/vale_tarde.jpg) | a toca às 18h24 |
| [clareira, ao chegar](imagens/clareira_chegada.jpg) | gramado com lago, a trilha que entra e a toca sob a árvore velha; câmera comum |
| [clareira, de perto](imagens/clareira_perto.jpg) | a mesma toca, entre as raízes |
| [as três tocas](imagens/tres_tocas.jpg) | raízes, laje e barranco, no mesmo lugar e na mesma luz |
| hoje e com o recanto: [vale](imagens/vale_hoje_e_ensaio.jpg), [clareira](imagens/clareira_hoje_e_ensaio.jpg) | o mesmo quadro sem e com o ensaio |

**Já é do jogo:** relevo, barranco, riacho, lagos, trilha, grama, flores, pedras soltas, bichos, luz e lobo, sem retoque na foto. As plantas são espécies que o jogo já tem.

**É do ensaio:**
- **Nas duas:** a toca (terra, pedras, palha e raízes), o morrinho em volta dela e o canteiro de morangos. O ensaio também tirou as plantas de cima e da frente da toca: no vale saíram um salgueiro e uma árvore redonda.
- **Vale:** algumas moitas e árvores pequenas em volta.
- **Clareira:** o miolo sem árvores, o anel de árvores e moitas com uma entrada, e o carvalho velho atrás da toca.

**O que a imagem não prova:**
- A regra achou os dois lugares, mas o ponto exato da toca, do canteiro e da entrada fui eu que marquei, um por lugar. O sorteio desses pontos falta construir.
- Na clareira o riacho também corta o anel, e a entrada única não se vê inteira em nenhum quadro.
- Só a primavera foi fotografada.

## A regra que acharia os lugares

- **Vale:** riacho estreito (até uns 4 u de largura), um chão seco e plano ao lado para a toca, e encosta de pelo menos 1,6 u em 60% ou mais das direções. Fora da montanha.
- **Clareira:** gramado seco e plano de 3 u de raio, lago a até 10 u, e mata em volta em 75% ou mais das direções.

**Quantos existem hoje**, em 30 sementes, num quadrado de 800 × 800 u em volta do início:

| | por mundo (mediana) | do menor ao maior | do início ao mais perto (mediana) | o pior caso |
|---|---|---|---|---|
| vale | 9 | 5 a 15 | 157 u | 303 u |
| clareira | 11,5 | 4 a 22 | 93 u | 316 u |

As 30 sementes têm os dois tipos. De um ponto qualquer, o lugar mais perto fica a 83 u na mediana e a até 159 u em 90% dos casos. A trote, 100 u levam uns 30 segundos. Sobra lugar: a regra pode escolher só os melhores.

**O que a geração já dá:** água, barranco, trilha, mata em volta e flores.
**O que falta:** a toca, comida garantida perto dela, o anel que fecha a clareira e a limpeza da frente. Hoje há árvore bem onde a toca ficaria, nos dois lugares.

## O custo

Mediana de 16 quadros em cada caso, sem e com o recanto, a 412 × 892:

| quadro | chamadas, hoje → com | triângulos, hoje → com |
|---|---|---|
| vale, ao chegar | 177 → 193 | 231 mil → 257 mil |
| vale, de perto | 226 → 227 | 394 mil → 392 mil |
| clareira, ao chegar | 228 → 265 | 364 mil → 377 mil |
| clareira, de perto | 255 → 256 | 654 mil → 677 mil |

A toca sozinha tem 2.203 triângulos entre raízes, 1.561 sob a laje e 1.731 no barranco. O resto do aumento vem das árvores e moitas do anel. Os quadros por segundo no aparelho não foram medidos.

## Perguntas para o operador

1. **Qual toca?**
   - a) **As três, conforme o lugar (recomendada):** barranco onde há parede, raízes na mata, laje no campo e na pedra. Cada recanto fica com cara própria.
   - b) Uma só, em todo lugar. Fica mais fácil de reconhecer de longe, e a laje é a que mais se destaca.
2. **O quanto a clareira se fecha?**
   - a) **Como na imagem (recomendada):** árvores altas só atrás da toca; do lado da câmera, árvores pequenas e moitas. Dá para ver o jardim.
   - b) Árvores altas em toda a volta. Fica mais escondida, mas as copas da frente cobrem parte da vista.
3. **De quanto em quanto há um recanto?**
   - a) **Um a cada 300 u, mais ou menos (recomendada):** cerca de um minuto e meio a trote entre um e outro, com o primeiro perto do início.
   - b) Um a cada 150 u: sempre há um por perto, e achar um vale menos.
   - c) Um a cada 600 u: achar um é um acontecimento, e renascer pode ser longe.
4. **Que comida ele tem?**
   - a) **Sempre alguma da estação (recomendada):** o canteiro mistura plantas que dão em épocas diferentes.
   - b) Só morango, como na imagem. É uma marca fácil de reconhecer, mas fica sem fruta depois do verão.

Sem resposta, o recanto não começa a ser construído. As quatro recomendadas ficam como proposta.

## Repetir

Na raiz do repositório, com o Chromium em `GALAPAGO_CHROMIUM`. As fotos pedem um build por forma de toca (`raizes`, `laje`, `barranco`; `sem` é o jogo de hoje):

```
cd web && VITE_TOCA=laje pnpm exec vite build --outDir /tmp/dist_laje --emptyOutDir && cd ..
DIST=/tmp/dist_laje node ensaio-recanto/fotos.mjs /tmp clareira_boca
DIST=/tmp/dist_laje node ensaio-recanto/custo.mjs clareira_chegada
node ensaio-recanto/empacota.mjs contar.ts /tmp/contar.mjs && node /tmp/contar.mjs 0 30 400
```

A regra de achar está em [`regra.ts`](regra.ts); o que o ensaio põe no mundo, em [`recanto.ts`](../web/src/sim/mapa/recanto.ts); as tocas, em [`toca_malha.ts`](../web/src/sim/toca_malha.ts); os quadros, em [`cenas.mjs`](cenas.mjs).
