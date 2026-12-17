# Estudo AC14 — flora e sombras: onde economizar

> Pedido do operador (2026-12-17), depois do TESTE DE GPU da 0.1.125 no S24
> Ultra: "Precisamos otimizar a flora e as sombras. Revise como as duas são
> feitas e onde podemos economizar." Este estudo não muda o jogo. Ele traz o
> diagnóstico, as propostas em ordem e **cinco etapas novas no TESTE DE GPU**.
> O próximo teste do operador decide o que vale.

## Os números de partida

Quadro parado de referência: **65,2 ms**, com 19,7 ms de CPU, 469 mil
triângulos e 177 chamadas (Adreno 750, ANGLE sobre GLES 3.2, dpr 1,753).

| Item | Custo | | Alavanca já medida | Poupa |
|---|---|---|---|---|
| flora inteira | 27,1 ms (41 %) | | mapa de sombra na densidade do 2048 | 5,2 ms |
| sombra do sol | 18,8 ms (29 %) | | sombra guardada parado (P1) | 14,3 ms |
| copas | 17,4 ms (27 %) | | sombra sem P1/P2 | 7,0 ms |
| água | 10,2 ms | | AC2 (sombra presa ao mundo) | 6,7 ms |
| luz da água | 4,8 ms | | resolução 1,5× / 1× | 4,8 / 12,3 ms |
| grama | 3,9 ms | | pré-passe das copas (AC1) | 4,1 ms |
| chão | 3,3 ms | | pré-passe / cartão ajustado da grama | 3,55 / 1,2 ms |
| lobo | 2,9 ms | | cartão ajustado nas copas (AC7b) | −0,2 ms, sem ganho |

Três leituras desses números guiam o resto do estudo:

- **A referência redesenha a sombra em todo quadro.** O teste invalida o mapa
  a cada quadro, menos nas etapas "guardada". No jogo, parado, o P1 guarda o
  mapa: o quadro real fica em ~51 ms (65,2 − 14,3), e a sombra custa ~4,5 ms,
  só para o remendo do lobo. Andando, o AC2 desenha só a faixa que entra. A
  sombra cheia (18,8 ms) volta inteira em três casos: o **sol baixo**
  (abaixo de ~17°, sempre redesenha), o sol andar mais que 1 px e uma
  mudança na região (fogo, cratera, queda T3, troca de zoom).
- **A sombra é quase toda vértice.** Com o mapa a ¼ dos texels (2048), o
  passe cai 5,2 ms. Se o custo de rasterizar fosse proporcional aos texels,
  a parte de pixel seria ~7 ms, e ~12 ms seriam vértice, montagem e
  chamadas. Quem projeta sombra são as mesmas malhas da tela: o vértice da
  copa e do tronco roda de novo para o sol.
- **O passe de cor também é mais vértice que pixel.** Ir de 1,753× a 1× tira
  67 % dos pixels da tela e poupa 12,3 ms. A parte proporcional aos pixels
  fica em ~18 ms. Somando os ~19 ms da sombra, restam ~28 ms de vértice e de
  custo fixo na cor. É o diagnóstico do [estudo GEO](../../ESTUDO-GEOMETRIA.md),
  ainda de pé: a mata custa pelo vértice.

## Diagnóstico — como a flora e a sombra são montadas hoje

### Malhas e chamadas por tipo

Cada malha de flora vira um `InstancedMesh` **por espécie e por chunk**
([`flora_detalhada.ts`](../../../web/src/flora_detalhada.ts), `montarTipada`).
A cena principal recorta os chunks (L3.2) e as instâncias da borda (lote 9b).
O mapa de sombra junta cada espécie num bloco de 2×2 chunks (L3.3,
[`sombra_blocos.ts`](../../../web/src/sombra_blocos.ts)).

| tipo | material na tela | chamadas por chunk | sombra |
|---|---|---|---|
| tronco e galhos | casca + curva da beira + neve + dither da oclusão (`discard`); vento rígido por árvore | 1 por espécie | `sombraArvore` (curva, fragmento vazio), indexada (~¼ dos vértices) |
| copa T3 | Lambert + folhagem (estação, queda) + curva + oclusão + vento rígido + pêndulo (salgueiro) + billboard + recorte do atlas (`dFdx`) + `mediump` | **2** por espécie (a gêmea do pré-passe AC1 e a cor em `EqualDepth`) | `sombra-copa-t3`: curva, queda, billboard voltado ao sol e o mesmo recorte do atlas |
| samambaia, sub-bosque, arbusto F2, taboa | `makePlantaMaterial`: vento por porte por vértice (rajadas, brisas, forte, passagem, frondes) | 1 por espécie | só a planta com `sombra`; `sombraArbusto` 1,3× mais larga (R14) |
| rochas, troncos caídos, raízes | casca + neve + oclusão | 1 por espécie | a variante de profundidade do L1.3a (fragmento vazio) |
| frutos e cogumelos | próprio, com o vento da copa | 1–2 por chunk | não projetam |

Triângulos por copa T3 no pacote, com o cartão inteiro, que é o padrão
decidido no AC7c:

| copa | triângulos | ramos (1 triângulo cada) | billboards do miolo (2 triângulos cada) |
|---|---|---|---|
| mata | 1 685 | 1 347 | 169 |
| carvalho, castanheiro | ~1 420 | 1 188 | 113–123 |
| tília | ~1 575 | 1 227 | ~174 |
| conífera | ~1 233 | 891 | ~171 |
| salgueiro | 4 958 | 4 090 | 434 |
| arvoreta | 388 | 324 | 32 |

O billboard tem 4 vértices na tela indexada e 6 no asset. O cartão ajustado
(AC7b) leva o ramo a 2 triângulos e o miolo a 4 (1,9× no total).

### O que entra no mapa de sombra

Entram no mapa de sombra o chão em relevo, as árvores (tronco e copa), as
rochas, os caídos e a flora baixa marcada com `sombra`. O que fica de fora:
as plantas baixas com a mancha de contato do R14, os frutos, o perigo e a
grama.

- **Sem vento.** O mapa é estático: o vento, a passagem e o pêndulo só entram
  na cor. Por isso o P1 e o AC2 conseguem guardar o mapa.
- **Densidade.** O texel do mapa mede 68/4096 u em x e 92/4096 u em y
  (~0,017 × 0,022 u), em duas faixas de zoom: `longe`, 4224 × 3648 (15,4 M
  texels), e `perto`, 6720 × 5312 (35,7 M). A tesoura (L5) desenha ~20 % do
  mapa. Na tela, a 720 × 1470, o mapa ainda tem vários texels por pixel.
- **Leitura.** PCF de 5 amostras (disco de Vogel) no chão, nos troncos, nas
  copas e nas plantas. A grama usa 1 amostra (D-L5). A profundidade fica em
  16 bits, e o fragmento é vazio em quem não recorta.
- **Distância.** A câmera da sombra sai da pegada da tela (lote 12). O corte
  varre cada malha no sentido do sol até o chão visto (L3.1). A malha fora da
  tesoura sai inteira (L5b). **Não há recorte por instância no passe de
  sombra:** o lote 9b devolve todas as instâncias na entrada dele.

### Detalhe por distância

Não existe. A câmera é ortográfica (pitch −60° a −35°), então todas as árvores
têm o mesmo tamanho na tela, e o tamanho só muda com o zoom. O único detalhe
que varia é o corte do alfa da copa (`t3Lod`), que engrossa a folha de longe
para ela não sumir. O "LOD pelo zoom" (item 5 do estudo GEO) nunca foi feito.

### Os cartões das copas

O ramo é um triângulo com 7–10 folhas pintadas no atlas, 79 % vazio. O miolo
é um quadrado voltado à câmera, 64 % vazio, com a normal de uma esfera. O
AC7b recortou os dois ao contorno, mas o vértice a mais custou o mesmo que a
área poupada: −0,2 ms, com +93 mil triângulos e a sombra das copas quase
dobrada. O AC7c volta o padrão para o cartão inteiro. O lote 9 mostrou que a
copa da sombra não tem o que cortar: 93–96 % dos cartões ganham texel no
mapa. A tentativa de uma forma opaca na sombra (D-L3) foi revertida pelo
operador, que pediu de volta a sombra rendada.

### O vento no vértice

- **Copa e tronco: o vento é rígido por árvore.** Em
  [`world.ts`](../../../web/src/world.ts) (`makeLeafMaterial`), o balanço
  `windSway` e o sopro do bote dependem só da base da instância
  (`instanceMatrix[3]`) e do tempo. São um deslocamento por árvore. Mesmo
  assim, são calculados **em cada vértice da copa**:
  - `copaOnda`, com as ondas do forte;
  - `copaBrisa`, com o laço das brisas;
  - `soproCopa`, com as vagas do sopro e a batida.

  A copa da mata tem ~4 700 vértices na tela indexada. A conta roda **duas vezes**
  (pré-passe e cor) e, na Adreno, mais uma no binning da posição. O tronco
  faz o mesmo, com o peso da altura (`copaPesoTronco`). Os frutos repetem a
  conta da copa.
- **Plantas baixas: o vento é por vértice de verdade.** O `ventoPorte`
  varre as rajadas e as brisas, e a altura de cada vértice pesa. Ainda assim,
  boa parte (rajada, brisa e forte no ponto da base) também é constante por
  instância.

### Custo por vértice e por fragmento

| passe | vértice | fragmento |
|---|---|---|
| pré-passe da copa | curva, vento rígido, pêndulo, queda, billboard; `invariant` | atlas + `dFdx` + 2 `discard` (dither e recorte) |
| cor da copa | o mesmo vértice | atlas (brilho), Lambert, 5 amostras de sombra, névoa, folhagem; `mediump` |
| sombra da copa | curva, queda, billboard (sem vento) | atlas + `dFdx` + `discard` |
| tronco (cor) | curva, vento rígido com o peso da altura, neve | casca, dither da oclusão, 5 amostras de sombra |
| tronco (sombra) | curva (indexada, ~¼ dos vértices) | vazio |
| planta baixa (cor) | vento por porte, passagem, frondes | Lambert, folhagem, 5 amostras |

### O que se repete entre o passe de cor e o de sombra

- O vértice da copa roda **três vezes**: pré-passe, cor e sombra. Na sombra a
  conta é menor, sem vento. O deslocamento por árvore se repete em cada
  vértice das duas primeiras.
- O recorte do atlas roda três vezes. Na cor ele só dá o brilho, porque o
  `discard` já foi feito no pré-passe.
- Tronco, rocha e caído: cor e sombra, com a mesma geometria. Na sombra vai
  a gêmea indexada.
- O mapa é redesenhado inteiro (todas essas malhas) no sol baixo e quando o
  sol anda mais de 1 px. Fora disso, o P1 e o AC2 o guardam.

## Propostas, em ordem

A ordem pesa o ganho estimado, o risco e o efeito no que se vê. As
estimativas saem dos números acima e precisam do aparelho. Onde dá, uma
etapa nova do TESTE DE GPU mede o teto. Nenhuma está ligada no jogo.

| # | proposta | ganho estimado | risco | o que muda no que se vê | etapa |
|---|---|---|---|---|---|
| 1 | **Vento por árvore fora do vértice.** O deslocamento rígido da copa (e depois o do tronco e dos frutos) é calculado uma vez por instância visível, por quadro: na CPU, com as contas que o `sim/` já espelha (`vento_copa`, `sopro`), ou num passe pequeno. Ele vai como atributo de instância, na mesma cópia compacta do recorte por instância (lote 9b), e o vértice só o soma. A cor e o pré-passe leem o mesmo atributo, então o `invariant` fica de pé. | **2–5 ms parado** (o teto vem da etapa); ganha também andando. É o único item que ataca o vértice da copa sem tirar triângulo | médio: CPU por quadro (centenas de instâncias), a subida do buffer e a paridade CPU × GPU (erro ~1e-6 u) | **nada** (o mesmo balanço) | `copas-sem-vento` (teto) |
| 2 | **A copa recebe a sombra com 1 amostra**, como a grama (D-L5): o `texture` do `sampler2DShadow` já filtra 2×2 | 0,5–1,5 ms em todo quadro | baixo (o trecho já roda na grama) | a borda da sombra dentro da copa fica 1 texel mais dura, escondida pela renda do recorte | `copas-sombra-1-amostra` |
| 3 | **Mapa de sombra na densidade do 3072**, o meio-termo entre o de hoje e o 2048 já medido (−5,2 ms) | ~3 ms quando o mapa é redesenhado (sol baixo, sol andando, faixas do AC2); ~0 parado com o P1. Menos memória (−44 % no mapa) | baixo (troca do tamanho, nenhum programa novo) | a borda da sombra 1,33× mais macia (no 2048 seria 2×); a renda da copa no chão um pouco menos nítida | `sombra-mapa-3072` |
| 4 | **Sol baixo pelo cache.** Abaixo de ~17° de sol o mapa é redesenhado em todo quadro (`SOL_BAIXO`), mesmo com o atraso medido abaixo de 1 px. A regra passaria a ser só a do atraso, que já mede a sombra comprida do sol baixo | até a economia do P1 (~14 ms) nos quadros do amanhecer e do entardecer em que o sol anda pouco | baixo a médio (a regra do 1 px já existe; conferir com o `e2e/sombra_teto` ao nascer e ao pôr do sol); conversa com o AC13 | nada (a mesma tolerância de 1 px) | — (o teste é parado). Medir pelo registro: a parte de `solBaixo` em `sombra.cache.motivos` |
| 5 | **Recorte por instância no passe de sombra**: o lote 9b feito na região do redesenho (no espaço do sol), por bloco de 2×2 | −15 a −30 % dos vértices da sombra, ~2–4 ms por redesenho | médio (os blocos juntam as instâncias; a assinatura do cache conta as cortadas) | nada (o mesmo mapa, byte a byte) | — (precisa ser montado); a etapa `sombra-l5` dá a ordem de grandeza do corte por malha |
| 6 | **LOD do tronco pelo zoom** (item 5 do estudo GEO): tronco simplificado na oficina (meshoptimizer, erro < 1 px) no zoom afastado | parte do teto da etapa nova; o tronco é 40–55 % dos triângulos da árvore | médio (oficina, troca pelo zoom, curva da beira e neve na versão simples) | nada no zoom afastado (erro abaixo de 1 px); de perto fica o tronco de hoje | `troncos` (teto) |
| 7 | **Cartão inteiro nas copas (AC7c)**, já decidido: o padrão volta a desligado | ~0 ms medido; −93 mil triângulos e a sombra das copas pela metade, ou seja, mais folga para os redesenhos | nenhum (decisão tomada) | some o ganho de pontinhos na borda da sombra da copa | `copa-sem-cartao-ajustado` (existe) |
| 8 | **Instância em 2 `vec4`** (a sobra do AC9) no lugar do `instanceMatrix` | 0,5–1 ms (menos leitura por vértice na cor e na sombra) | médio a alto (todo trecho que lê a matriz) | nada | — |

### O que não entra, e por quê

- Resolução abaixo de 720p e o modo de qualidade: decisões do operador (o
  teto de 720p, NATURAL como padrão).
- A sombra temporal (redesenhar a cada 2 quadros, AC6): retirada.
- A copa opaca ou com poucos cartões na sombra (D-L3), e o miolo cortado
  (D-L6): o operador pediu de volta a sombra rendada, e sem o miolo a copa
  fica rala.
- Tirar a sombra do arbusto: o R14 acabou de decidir o contrário.
- Impostores: perdem vento, estações, queda, frutos e fogo.
- A meta de 250 mil triângulos e menos de 150 chamadas vale só para o
  Artístico (AC11b). Nada aqui a persegue no Natural.

## As etapas novas do TESTE DE GPU

Todas nascem no valor de hoje: o jogo não muda. Leitura de sempre: o número
negativo é o que a etapa tira do quadro de referência.

| etapa | o que faz no bloco | para que serve |
|---|---|---|
| `sombra-mapa-3072` | o mapa do sol a 0,75 do lado (0,56 dos texels) | proposta 3; com o `sombra-mapa-2048`, dá a curva texel × ms |
| `copas-fora-da-sombra` | as copas saem só do mapa de sombra (a cor fica; sem os blocos, como a etapa `copas`) | separa o custo da copa na sombra do custo dela na cor (`copas` − esta) |
| `copas-sem-vento` | a copa T3 (cor e pré-passe) sem o balanço por árvore; chave `OTIM.copaVentoNoVertice` | o teto da proposta 1 |
| `copas-sombra-1-amostra` | a copa T3 lê a sombra com 1 amostra; chave `OTIM.copaSombraCincoAmostras` | proposta 2 |
| `troncos` | esconde troncos e galhos das árvores (cor e sombra; sem os blocos) | o teto da proposta 6; com `copas` e `flora`, separa a flora em copa, tronco e o resto |

As duas chaves de medição moram em
[`flora_sombra_medicao.ts`](../../../web/src/flora_sombra_medicao.ts). Ligadas,
o programa e a chave de programa são os de hoje. O teste
`ac14_flora_sombra` confere o vértice igual entre a cor e o pré-passe, só o
fragmento mudando na amostra única e a recompilação dos dois materiais.

## O que precisa do teste do operador

Um TESTE DE GPU no S24, ALTA, na mata parada (o mesmo lugar da 0.1.125), e o
COPIAR REGISTRO. O que cada resultado decide:

- **`copas-sem-vento`** decide se a proposta 1 vale um lote. Abaixo de ~1,5 ms,
  não compensa a CPU por quadro.
- **`copas-sombra-1-amostra`** e **`sombra-mapa-3072`** são candidatas a lote
  pequeno. Se poupam, o operador olha a borda da sombra no jogo antes.
- **`copas-fora-da-sombra`** e **`troncos`** dizem onde está o resto da flora:
  na sombra ou na cor, na copa ou no tronco. Isso decide entre a proposta 5
  (sombra) e a 6 (tronco).
- **Fora do teste:** jogar um amanhecer ou um entardecer e mandar o registro.
  A parte de `solBaixo` em `sombra.cache.motivos` decide a proposta 4.
