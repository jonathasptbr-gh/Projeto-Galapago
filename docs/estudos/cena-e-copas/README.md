# Cena no processador e copas na placa: há motivo para pesarem?

Estado: aberto
Destino: o operador escolhe o que fazer; o escolhido vira linha do [roadmap](../../ROADMAP.md), e o aprendido vai ao [desenho](../../guias/render.md), às [árvores](../../guias/arvores.md) e à [medição](../../guias/medicao.md).

Os dois maiores gastos do jogo, vistos pelo código: o desenho da cena no processador (~5,8 dos ~8 ms, quase iguais em todo lugar) e as copas na placa de vídeo (24% no caso da sombra, 31% no "tudo junto").

**Como ler a prova:**

- *Lido:* está no código do jogo ou do three. *Contado:* contagem no contêiner, no jogo de verdade.
- *Contêiner:* tempo sem placa de vídeo e com a câmera parada. Vale a porcentagem, nunca o ms: no aparelho nada disto foi medido.
- *Aparelho:* medida do S24 ou do S20 FE, de estudos anteriores. *Suposição:* sem prova.

## Em cinco frases

1. **Processador:** há motivo, mas parte é repetição evitável. O three reenvia a cada material os mesmos valores de luz, névoa, vento e sombra.
2. **O gasto não é fixo:** há um piso que todo lugar paga e uma parte que cresce com a cena.
3. **Copas:** recortar folha em cartão é caro por natureza, e o método escolhido é o certo. A ordem em que os cartões eram desenhados não era.
4. **Desenhar cada copa do topo para a base** corta de 44 a 60% dos pixels trabalhados à toa, com a imagem igual. No S24 deu ~12% a mais de FPS na mata.
5. **Os 24% e 31% estavam inflados:** o teste refazia a sombra das copas em todo quadro, e o jogo a refaz em ~1 de cada 8. O TESTE DE LIMITES agora dá a copa em tela e sombra, já descontada: 29,5% na mata e 19,5% na sombra, antes da ordem nova.

## 1. O processador

### Por que pesa

| motivo | prova | evitável? |
|---|---|---|
| **Valores repetidos.** Cada troca de material reenvia luz, névoa, vento e sombra, iguais no quadro inteiro | 80 a 90% dos valores enviados são repetidos: ~410 de 458 no campo, ~680 de 818 no outono. *Contado* | sim |
| **Muitas malhas soltas.** O mundo é cortado em pedaços para não desenhar o que está fora da tela | 104 desenhos no campo, 184 no outono, 192 na mata; a grama sozinha é ~25% do desenho no processador. *Contêiner* | em parte |

### Por que parece igual em todo lugar

- **O piso:** até o campo vazio usa ~25 programas, contra ~42 no outono, e cada um recebe o pacote de valores repetidos.
- **O relógio achata:** segurando 60, o S24 baixa a CPU onde há menos trabalho. Pelo registro, isso explica no máximo ~13% entre lugares. No contêiner, de relógio parado, o desenho vai de 3,3 no campo a 5,9 na sombra: 1,8 vez.
- **Falta conferir** sem código novo: dividir `cpu_desenho` por `carga_cpu_jogo_ms`, lugar por lugar, no TESTE GERAL.

### O que dá para cortar, com a mesma imagem

Porcentagem do desenho inteiro no processador (*contêiner*). São tetos e não se somam ao pé da letra.

| nº | corte | teto | tamanho | risco |
|---|---|---|---|---|
| P3 | **Bloco comum de valores** (UBO): luz, névoa, sombra e vento sobem uma vez por quadro | 6 a 13% | grande: todos os materiais | médio: a leitura do bloco na placa não foi medida |
| P4 | **Juntar os trechos da grama** num desenho por camada | menos de 25%, que é a grama inteira | grande | alto: perde a ordem de perto para longe e pode pesar na placa |

- **Casca do relevo vazia:** ela decide dentro do próprio desenho que não tem o que pintar, e o three já trocou de programa (5 por quadro no campo). Entra com o P3, que mexe nesses valores.
- **P3 se prova pequeno antes:** só luz, névoa e sombra, medindo processador e placa no S24. O caminho pronto do three confere o bloco em todo desenho e devolve parte do ganho: melhor um bloco próprio.
- **Não vale:** `multi_draw` e `BatchedMesh` (falta a instância com base no Chrome do Android), reordenar por programa, comparar as listas antes de enviar (0 a 5% da cena, sem padrão), um material só para todas as copas (0 a 6% da cena, e o P3 já colhe).

## 2. As copas

### Por que pesam

- **O inerente:** a folha é um desenho num cartão, e só 15 a 43% do cartão tem folha. A placa precisa ler a textura para saber se ali há folha ou vão. Uma árvore pinta de 7 a 20 vezes a própria silhueta. *Contado.*
- **O remédio certo já está lá:** um primeiro passe acha só a folha da frente, e a cor roda uma vez por pixel visível. No S24 ele poupou 4,1 a 4,4 ms de desenho de teste. *Aparelho.*
- **O peso sobra no primeiro passe:** na mata, 6,6 a 11,8 pixels trabalhados para cada pixel de tela, conforme o que a placa rejeita, e só 0,45 aparece. *Contado.*
- **O vértice também conta:** as copas são 30 a 33% dos vértices do quadro nos dois casos, porque passam pelo primeiro passe, pela cor, pela sombra e, havendo água, pelo espelho. Qual dos dois manda no S24, ninguém mediu; o estudo do S20 FE aponta o pixel, e o guia da flora, o vértice.
- **A conta de cada pixel não é o gargalo:** tirar 82% dela (o furo em volta do animal) rendeu só ~2 ms. *Aparelho.*

### O desperdício achado: a ordem dos cartões

Os cartões de cada copa eram desenhados na ordem em que a [oficina](../../../tools/flora/README.md) os gravou. A câmera olha de cima, então a folha de baixo costumava ser trabalhada antes da que a cobre. Do topo para a base, pixels de copa trabalhados por pixel de tela:

| cena | na ordem do arquivo | do topo para a base | corte |
|---|---|---|---|
| mata | 8,1 | 4,0 | 51% |
| tudo junto | 8,2 | 4,0 | 51% |
| outono | 3,2 | 1,7 | 47% |
| sombra (outono, sol baixo) | 3,2 | 1,7 | 47% |

- **Imagem:** de 0 a 6 pixels diferentes em ~1 milhão. Três contagens separadas deram de 40 a 60%.
- **No mapa de sombra,** a mesma ordem corta de 25 a 60%, e o mapa sai igual, texel a texel.
- **No espelho da água,** que olha de baixo, ela quase dobraria o trabalho; do avesso, corta um terço.
- **Custo:** nenhum por quadro. Ordena-se uma vez, ao montar o modelo, por cartão inteiro: por triângulo, separa os painéis da cortina do salgueiro.
- **A dúvida que decide:** só rende se a placa rejeitar o pixel escondido *antes* de trabalhá-lo, num desenho que recorta e grava profundidade. O driver aberto da Adreno faz isso; o guia da Qualcomm diz que o recorte desliga essa rejeição. **Se desligar, o ganho é zero.**
- **Dois avisos:** a grama de frente para trás prometia 20 a 27% e deu 0,55 ms, dentro do ruído; o furo prometia até 14 ms e deu 2. Na câmera próxima e baixa, o corte cai a 21 a 32%.

### O que mais existe

| nº | corte | o que se sabe | imagem |
|---|---|---|---|
| C1 | **Ordem do topo para a base**, na tela e na sombra: feita ([guia](../../guias/arvores.md#copa-de-ramos-e-billboards)); [rendeu no S24](#o-resultado-no-s24) | acima | igual |
| C2 | **Tirar da cor o recorte repetido**, que o primeiro passe já resolveu | pequeno: a cor roda só 0,45 por pixel | dezenas a ~350 pixels em 1 milhão |
| C3 | **Podar os cartões que quase não aparecem**, em carvalho, castanheiro, frutíferas e salgueiro | 13 a 22% menos triângulos; em pixels, 8 a 16%, ou só 2 a 4% se o C1 funcionar | muda ~2% da copa: pede foto e o seu sim |
| C4 | **Cartão no contorno, só na tela** | a recusa antiga mediu tela e sombra juntas; esperança baixa | a comparar por foto |

- **Não reabrir:** copa opaca na sombra (recusada pelo operador), impostor, menos conta por pixel, vento no vértice (teto de 1,3 ms, já colhido), sombra da copa com uma amostra.

### Como ler o peso das copas

- O TESTE DE LIMITES separa a copa na tela da copa na sombra e desconta a sombra pelos quadros em que o jogo a refaz ([medição](../../guias/medicao.md)).
- Os 24% e os 31% são de antes disso, sem arquivo de origem: a referência é a [rodada de antes](#a-rodada-de-antes-da-ordem-nova).
- Escondida a copa, aparecem grama e chão, que passam a custar: o peso medido é um piso.

### O resultado no S24

As duas rodadas de 27/12, só com a ordem de diferença, no mesmo degrau do relógio da GPU. *Aparelho.*

| cena | antes | depois | ganho |
|---|---|---|---|
| mata, relógio mais alto | 85,4 | 96,7 | 13% |
| mata, relógio mais baixo | 74,6 | 83,8 | 12% |
| tudo junto | 87,5 | 93,9 | 7% |
| sombra (alto e baixo) | 75,6 e 64,3 | 77,1 e 66,4 | 2 a 3%, dentro do ruído |
| noite, de controle | 95,5 | 95,6 | nenhum |

- **A placa rejeita o pixel escondido antes de trabalhá-lo:** a dúvida acima está respondida, e a ordem fica.
- **A sombra é o único caso abaixo de 75.** As copas são 19% dela, e a maior parte do quadro segue sem dono: plantas, troncos e passe final não couberam no tempo, e o chão não está na lista.
- **P1 e P2 não mudaram o FPS** (sombra 63 e mata 74 antes deles, 64 e 75 depois).

### A rodada de antes da ordem nova

TESTE DE LIMITES na ordem do arquivo, S24 Ultra quente, com a economia de energia ligada. *Aparelho.*

| cena | FPS, 1ª e 2ª volta | peso das copas | na tela | por redesenho da sombra |
|---|---|---|---|---|
| sombra | 75,6 e 64,3 | 19,5% | 7,2 ms | 4,0 ms |
| mata | 85,4 e 74,6 | 29,5% | 5,9 ms | 4,9 ms |
| tudo junto | 86,8 e 88,2 | — | — | — |

- O relógio da GPU mudou durante as etapas: os ms são aproximados.
- A 2ª volta da sombra e da mata correu num degrau mais baixo do relógio (~0,52 contra ~0,59): comparar degrau com degrau.

## 3. Ordem sugerida

1. **Dar dono ao quadro da sombra,** o pior caso: medir ali chão, plantas, troncos e passe final.
2. **C2,** pequeno. A poda (C3) perde o sentido: com a ordem nova, só 2 a 4%.
3. **Prova pequena do P3.** Só vira lote se o S24 mostrar o ganho.
4. **P4** só como ensaio, se o processador ainda limitar.

**O que esperar:** o P3 dá de 6 a 13% do desenho no processador, pelo teto do contêiner: alívio, não solução.

## O que não se sabe

- Qualquer ganho em ms no S24. Cortar processador só vira quadro onde ele limita; travado em 60, vira folga e menos calor.
- O efeito dos cortes do processador com ela **andando**: os tempos são de câmera parada, e andando os envios sobem ~25%.
- Quanto do tempo da cena é espera pela fila da placa, que nenhum corte no processador tira.
