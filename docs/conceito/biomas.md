# Biomas com lógica de globo — estudo, 2026-12-14

> **Estudo, não autorização de implementação.** Responde ao operador: (1) dá
> para o mundo procedural ter faixas de clima em padrão, como num globo? (2)
> quanto isso combina com o design e o estado atual? Números são **propostas**;
> o código citado é o de `main` em 2026-12-14. A proposta de roadmap no fim é
> para a gerência levar ao operador: o [roadmap](../ROADMAP.md) não foi editado.

## Veredito

- **Viável, e barato.** O mapa já é uma função pura de `(x, z, semente)`, sem
  estado global e sem borda. Uma "latitude" é mais um campo nessa função: um
  número por célula, calculado como o ruído que já existe. Não precisa de
  estado global, não quebra a emenda dos chunks e custa pouco por chunk
  (hipótese: bem menos que 10% da geração; não foi medido).
- **Combina bem, com uma condição:** o lado quente (tropical, deserto) fica de
  fora. O ecossistema decidido é **temperado** (T2: a palmeira sai, o salgueiro
  entra). Então o início é a faixa **mais amena**, e as duas direções do eixo
  esfriam até a neve permanente. Isso resolve um problema que o jogo já tem:
  uma estação dura **11,2 h reais**, e numa sessão o jogador quase nunca vê o
  inverno. Com as faixas, **o frio vira um lugar aonde se chega andando**.
- **Recomendação:** um Whittaker simplificado. A temperatura média vem da
  **latitude** (eixo principal, previsível) **menos a altitude** (a serra é
  mais fria, e isso alimenta a migração vale/serra da Fase 2). A **umidade**
  que já existe continua escolhendo mata, campo ou pântano dentro de cada
  faixa. Regra de ouro: **na faixa inicial a correção é zero**, e o mundo
  calibrado de hoje continua igual ali, bit a bit.
- **Custo real:** não está na geração, e sim no conteúdo de cada faixa (espécies
  e assets de flora fria, gelo na água) e em dois ajustes de clima (temperatura
  por lugar e neve que já nasce pronta na faixa nova). São itens separados, em
  ordem. Ver a [proposta para o roadmap](#proposta-para-o-roadmap).

## Como o mapa escolhe o bioma hoje

- **Ruído:** [`ruido.ts`](../../web/src/sim/mapa/ruido.ts) tem hash inteiro,
  ruído de valor, `fbm` e `ridged`. São puros, aceitam coordenada negativa e não
  usam `Math.sin`.
- **Relevo:** [`bacia.ts`](../../web/src/sim/mapa/bacia.ts) divide o plano em
  bacias de Voronoi (grade de **256 células**, sítio com jitter de 0,3). A
  `elevacao` de [`campo.ts`](../../web/src/sim/mapa/campo.ts) vai do fundo da
  bacia ao divisor, com detalhe por `fbm` e **serras de crista** (`ridged`)
  numa faixa de ruído. O valor fica entre 0 e 1 e nunca chega ao piso: não há mar.
- **Bioma:** são cinco pesos contínuos, em `pesosBioma`, consultados pela porta
  única [`habitat.ts`](../../web/src/sim/mapa/habitat.ts). A ordem é: **serra**
  pela altitude, depois **pântano** pelo banhado do lago terminal, **margem**
  pela distância à água, e o resto se divide entre **floresta** e **campo**
  pela umidade (`fbm` de escala 300 mais o termo "baixo é úmido"). A borda
  ganha ruído fino (`ruidoBordaH`/`ruidoBordaU`), então nenhuma fronteira é reta.
  **Nenhum bioma é climático:** são todos de relevo ou de água.
- **Hidrografia:** [`hidrografia.ts`](../../web/src/sim/mapa/hidrografia.ts) é
  analítica e trabalha **por bacia**: um terminal (lago, ou lago com pântano,
  sorteado por hash), um rio principal de cerca de 10 chunks e 1 a 3 afluentes.
  Não lê clima.
- **Flora:** [`vegetacao.ts`](../../web/src/sim/mapa/vegetacao.ts) dá a densidade
  e as espécies por bioma, e a linha de árvore **fixa** é o nível 5,5. As espécies
  F1 ([`flora_f1.ts`](../../web/src/sim/mapa/flora_f1.ts),
  `dados/flora_especies.json`) têm nicho por bioma, e a conífera mora só na serra.
- **Mundo:** é infinito. `LIMITE_COORDENADA` (±2²⁰ células) só valida URL e
  save. A janela tem 5×5 chunks de 16 células (80×80).
- **Início:** [`inicio.ts`](../../web/src/sim/mapa/inicio.ts) é o "selo" da
  partida. Ele pega a bacia que contém `(0, 0)`, procura a margem seca e plana
  do lago, do lado oposto à chegada dos rios, e prefere a que tem mais mata em
  volta. O início fica sempre a cerca de uma bacia da origem. `?x=&z=` só desloca
  a janela.

## Clima e estação hoje

- A **temperatura é um número só para o mundo inteiro** num dado instante. Ela
  soma a base da estação ([`calendario.json`](../../dados/calendario.json):
  primavera 18, verão 27, outono 14, inverno 1 °C), a oscilação do dia (±4 °C,
  pico às 15 h) e o desvio do estado do clima (de −3 a +2,
  [`clima.json`](../../dados/clima.json)). **Não depende do lugar nem da
  altitude.**
- A **neve** não é um estado à parte: é a precipitação quando a temperatura
  passa abaixo de 1,5 °C, com transição de 3 °C. A
  [`superficie.ts`](../../web/src/sim/superficie.ts) acumula neve por texel com
  essa temperatura global e derrete acima de 3 °C. Na prática a neve é
  **sazonal**: aparece no inverno em toda a janela de uma vez.
- O **plano do dia** (segmentos de chuva, sol, ventania) também é global, por
  `(dia, estação)`.
- **Tempo:** no estudo o dia tinha 24 min reais e a estação 28 dias (11,2 h
  reais por estação); desde o item 5 o dia tem ~6,4 min e a estação **~3 h
  reais** ([clima](../guias/clima.md#calendário-e-clima); há acelerador de teste). O céu usa latitude fixa −30°.
- **Na troca de janela**, a faixa nova herda só a umidade (A7c). Neve,
  serapilheira e pegada **nascem zeradas** fora da área comum
  (`copiarSobreposicaoDe`). Isso importa para a neve permanente.

Ideias de [ecossistema](ecossistema.md) e do
[estudo narrativo](../ESTUDO-CONCEITO-NARRATIVO.md) que se ligam a isto: fauna
com "movimentos de vale e serra" acompanhando a estação (itens 8–9), zonas
sazonais e escassez local (G4/G5, item 10), frutos por calendário (item 2) e a
camada 2 da narrativa (explorar o infinito à procura de "circunstâncias de
espécies raras").

## A proposta: temperatura média por lugar

Um campo novo, puro, em `sim/mapa/`:

```
Tmédia(x, z) = ΔT_lat(z + desvio(x, z)) + ΔT_alt(h)
T(lugar, hora) = T_relógio(estação, hora) + T_clima + Tmédia(x, z)
```

- **Latitude:** a distância ao "equador ameno" em `z`. O eixo `z` é uma escolha;
  convém casar com o norte do céu (com latitude −30° o sol do meio-dia fica ao
  norte, e o frio iria para o sul). **Não conferido** qual eixo do three.js é o
  norte do `ceu_view`.
- **Desvio** (domain warp): um `fbm` de baixa frequência (comprimento de onda
  em torno de 1024 células, amplitude de ±150 a 200 células) entorta as faixas.
  A fronteira vira uma língua, não uma régua.
- **ΔT_lat é zero na faixa inicial** e só esfria a partir dela. Com isso o
  mundo de hoje (calibração das frações de bioma em `tests/mapa.test.ts`,
  orçamento de flora da janela inicial) não muda perto do início.
- **ΔT_alt:** cerca de −1,5 °C por nível de jogo acima do nível 2 (fundo de
  bacia). Isso dá a serra de 6 a 8 °C mais fria que o vale (proposta).

### Faixas e números (proposta "média")

Velocidades de [`acoes.json`](../../dados/acoes.json): o trote é 110 px/s, ou
**3,4 células/s** (32 px por célula); o sprint (1,7×) é cerca de 5,8 células/s.
Uma bacia (256 células) leva uns 75 s de trote.

| faixa | distância do equador ameno | em bacias | trote desde o início | ΔT médio | o que se vê |
|-------|-----------------------------|-----------|----------------------|----------|-------------|
| **Amena** (início) | 0–384 | ~1,5 | — | 0 | o mundo de hoje: mata mista caducifólia, campo, salgueiro na beira, neve só no inverno |
| **Temperada fria** | 384–896 | 2–3,5 | ~2–4 min | −3 a −9 | mais conífera, menos frutífera, inverno mais longo |
| **Boreal** | 896–1408 | 3,5–5,5 | ~4–7 min | −9 a −17 | conífera dominante, mais turfeira/pântano, lago congela no inverno |
| **Tundra** | 1408–1792 | 5,5–7 | ~7–9 min | −17 a −25 | sem árvore (linha de árvore pela temperatura), arbusto baixo e musgo, neve de outono a primavera |
| **Gelo** | ≥ 2048 | ≥ 8 | **~10 min** (sprint ~6) | ≤ −30 | neve o ano todo, lago congelado, quase sem rio |

A conta da neve permanente: o pico do verão hoje é 27 + 4 + 2 = 33 °C, e o
degelo começa em 3 °C. Então a faixa de gelo precisa de ΔT ≈ −30. Com −13, a
boreal tem verão de cerca de 14 °C e inverno de −12: neve em duas estações.

Variantes de escala para o operador: **curta**, neve permanente a 4 bacias
(~5 min de trote), uma vitrine; **média**, 8 bacias (~10 min), a recomendada;
**longa**, 16 bacias (~20 min), uma expedição de verdade. Uma faixa deve ter
**pelo menos 1,5 bacia** de largura. Assim cada bacia (lago, rio e serra) cabe
quase inteira numa faixa, e a faixa é lida pelo jogador como um lugar.

### Depois do polo

Há três formas para o mundo infinito:

1. **Calota infinita:** depois do gelo, gelo para sempre. É simples, mas vira
   conteúdo morto.
2. **Espelho:** as duas direções de `z` esfriam igual. É o "subir ou descer leva
   aos extremos" do pedido.
3. **Periódico** (recomendado): passada a calota (de umas 4 bacias), a
   temperatura volta a subir até um novo equador ameno, em outro "hemisfério",
   e repete. É o "dar a volta no globo" sem borda, e dá um ritmo de exploração
   amena → fria → gelo → fria → amena. Fica previsível e nunca acaba.

## Viabilidade técnica

- **Determinismo:** a regra é a mesma do resto do `campo`, uma função pura de
  `(x, z, semente)`, com sal próprio para o desvio. Não tem cache global, não
  depende da ordem dos chunks e não tem estado. O "equador" é uma regra
  (`z = 0` e seus períodos), não um lugar desenhado: obedece ao princípio **Tudo
  é procedural**. O teste prova a regra em várias sementes: a temperatura média
  cai com |latitude|, a faixa inicial é igual à de hoje e a emenda do chunk
  continua exata.
- **Início sem ciclo:** a latitude é absoluta, não relativa ao início.
  `inicio.ts` já procura a bacia de `(0, 0)`, que cai dentro da faixa amena
  (±384 células, maior que uma bacia). Nada muda no selo. Com `?z=` longe da
  origem, o jogador abre em outra faixa: serve de atalho de teste.
- **Ecótono sem borda reta:** são três escalas de ruído.
  - O **desvio** entorta a faixa (centenas de células).
  - Os **pesos contínuos** dão a transição: a espécie é sorteada por nicho
    vezes peso da faixa, como a F1 já faz com o bioma, então a mata mista
    vira taiga aos poucos numa largura de ½ a 1 bacia.
  - O **ruído de borda** que já existe recorta a célula.

  O relevo também mistura por conta própria: a serra leva uma língua fria para
  dentro da faixa amena e o vale leva uma língua morna para dentro da fria.
- **Custo por chunk:** um `fbm` de 2 oitavas para o desvio e aritmética por
  célula. A `elevacao` já faz uns 6 `fbm`, um `ridged` de 4 oitavas e uma varredura
  de 9 a 25 sítios de Voronoi por célula. Como o campo é de baixa frequência,
  dá para amostrar nos cantos do chunk e interpolar. **Hipótese, não medido:**
  acréscimo bem abaixo de 10% no preparo do chunk (worker de prefetch).
- **Rios e lagos:** a hidrografia é por bacia e não lê clima. Um rio que cruza
  faixas continua igual (uma bacia ocupa no máximo 2 faixas na escala
  proposta). A parte nova seria:
  - **gelo**: estado da água pela temperatura local. É sazonal na boreal e
    permanente no gelo. Tem um lado de desenho (placa de gelo) e um lado de
    travessia (andar sobre o lago?).
  - **terminal**: mais chance de lago com pântano no frio (turfeira).
  - **rios** menores ou ausentes na calota.

  O gelo mexe no sistema da água e não pode andar junto com a frente Água
  (A6/R5).
- **Clima e superfície:**
  - **Latitude:** a temperatura passa a ter um termo local. Numa janela de 80
    células a latitude quase não varia, então basta **um número** na posição da
    criatura (HUD, céu, precipitação).
  - **Altitude:** varia dentro da janela, e o ganho visual é grande (chuva no
    vale e neve na serra, com o mesmo céu). Pede o ΔT por texel na `superficie`,
    que já anda por texel.
  - **Neve que nasce pronta:** hoje a faixa nova da janela nasce sem neve. Na
    calota o jogador veria o chão nu se cobrindo devagar. É preciso uma **neve
    de equilíbrio** como função pura de (Tmédia, estação), do mesmo jeito que o
    banhado tem um piso de umidade (R4).
- **Céu (opcional):** a latitude do sol (hoje fixa em −30°) pode acompanhar a
    posição. Assim o dia fica longo no verão perto do gelo e o sol baixo no
    inverno, e o sol vira **bússola** natural. É barato, porque o `ceu_view` já
    lê `lat`.

## Encaixe no design

**O que fica mais fácil:**

- **"O ambiente define a criatura"** ([conceito](../CONCEITO.md)): faixas
  previsíveis dão pressões ambientais **escolhíveis**. Levar a criatura para o
  frio passa a ser uma decisão de exploração, não um acaso do sorteio.
- **Ver o inverno:** com 11,2 h por estação, a faixa fria é o único jeito
  barato de mostrar neve, gelo e fauna de frio numa sessão curta.
- **Camada 2 da narrativa** (procurar circunstâncias raras no infinito): a
  raridade ganha geografia, como uma espécie que só aparece no ecótono boreal
  e só no outono.
- **Migração vale/serra (Fase 2):** fica melhor com o ΔT de altitude, porque
  a serra passa a ser mais fria de fato e o motivo da migração existe na regra.
  A migração continua **local**, dentro da janela. Migração longa entre faixas
  exigiria populações fora da janela (G4/G5) e deve ficar fora por enquanto.
- **Espécies por faixa** (itens 7–8): o arquétipo lê a faixa como lê o bioma.
- **Zonas sazonais (G5)** ganham um eixo natural: a zona é faixa vezes estação.

**O que conflita ou custa:**

- **Lado quente:** a palmeira saiu (T2). Um extremo tropical ou desértico
  pediria flora e fauna que o projeto acabou de descartar. Daí o "só esfria".
- **Assets por faixa:** hoje há uma conífera e nenhuma flora de tundra. A boreal
  e a tundra pedem pelo menos uma conífera de outro porte e o arbusto baixo
  (o mirtilo da F2 serve), ou ficam pobres. Isso é **gasto de arte** e uma
  decisão do operador.
- **Frutos por clima:** o calendário dos frutos (item 2) é global. No frio, a
  fruta deveria vir mais tarde e durar menos (atraso fenológico pela
  temperatura local). Dá para fazer depois, como ajuste.
- **Neve hoje sazonal:** continua sazonal na faixa amena. A neve permanente
  depende da neve de equilíbrio acima. A calibração do clima (item 5) precisa
  saber dos ΔT para não calibrar duas vezes.
- **Material do chão:** o shader tem 4 materiais (terra, rocha, mata, campo). A
  tundra pode ser campo com outra tinta, e o gelo pode ser a casca de neve que
  já existe com piso. Não precisa de material novo no começo (hipótese).
- **Fogo:** com menos combustível no frio, fica coerente, mas o `fogo.ts`
  lê a estação, não a temperatura local. É um ajuste pequeno.

## Alternativas

| alternativa | como funciona | prós | contras |
|-------------|---------------|------|---------|
| **A. Latitude pura** (o pedido) | temperatura só por `z` | a mais previsível; o jogador aprende "para lá é frio" | serra e vale com o mesmo clima; faixa plana demais, com cara de régua mesmo com desvio |
| **B. Altitude como eixo** | frio só onde é alto (a linha de árvore já existe) | quase de graça; local; casa com vale/serra | sem direção previsível; neve permanente só em picos isolados; a altitude satura (níveis 1–8) e mexer nela mexe em relevo e hidrografia calibrados |
| **C. Anéis radiais do início** (como em Valheim) | temperatura pela distância a `(0, 0)` | todo caminho leva ao frio; início sempre no centro | sem eixo "horizontal do mesmo clima" (só andar em círculo); o mundo fica centrado no início; depois do último anel, só gelo |
| **D. Latitude + altitude + umidade** (Whittaker simplificado) — **recomendada** | temperatura = latitude + altitude; a umidade de hoje escolhe dentro da faixa | previsível na escala grande, variado na pequena; vale/serra de graça; mundo inicial intacto | dois termos para calibrar; altitude por texel na superfície |
| **E. Regiões climáticas por macrocélula** | cada grupo de bacias sorteia um clima, com vizinhos compatíveis | muita variedade | pouco previsível; parecido com o que já existe; não responde ao pedido |

Uma variante de D cabe no "andar na horizontal varia biomas do mesmo clima":
esticar o ruído de umidade em `z` (de `x/300, z/300` para algo como `x/300,
z/900`). Assim andar em `x` cruza mata, campo e banhado mais depressa do que
andar em `z`. **Fica para depois:** muda a faixa inicial e quebra a regra de
ouro. A umidade isotrópica de hoje já varia na horizontal (escala de ~300
células).

## Referências

Citadas como técnica, não como modelo a copiar:

- **Diagrama de Whittaker** (biomas por temperatura e precipitação médias) e
  **zonas de vida de Holdridge**: a base ecológica de "temperatura × umidade →
  bioma".
- **Red Blob Games** (Amit Patel), *Polygonal Map Generation* e *Making maps
  with noise*: elevação + umidade → bioma por tabela de Whittaker, com ruído
  separado para cada canal.
- **Gradiente térmico real**: cerca de 6,5 °C por km de altitude. O jogo não tem
  metros, então o −1,5 °C por nível é calibração, não física.
- **Dwarf Fortress** (geração de mundo): temperatura pela latitude e pela
  elevação, chuva com sombra orográfica, e o bioma sai da combinação.
- **Azgaar's Fantasy Map Generator**: temperatura do equador aos polos,
  descontada pela altitude.
- **Minecraft**: depois de 1.7, zonas de temperatura que impedem deserto ao
  lado de neve. Desde 1.18, "multi-noise" (temperatura, umidade,
  continentalidade, erosão). É o exemplo de transição gradual por canais
  contínuos.
- **Civilization**: faixas de tundra e gelo nos polos de um mapa que dá a volta.
  É a imagem de "globo" que o jogador já conhece.
- **Valheim**: biomas e dificuldade por anéis a partir do centro, a referência
  da alternativa C.

## Decisões do operador (GL0, 2026-12-14)

- **Modelo D:** latitude + altitude + umidade.
- **Depois do polo: calota infinita**, não periódico — deserto de neve,
  nevascas, sem alimento, para desestimular a exploração; com uma **ilusão**:
  avançar para o polo parece infinito, mas voltar tira o jogador dali
  rápido (p.ex. o relevo além da borda da calota repete uma faixa estreita,
  então a distância de volta nunca cresce).
- **Escala pela proporção real:** a caminhada do início ao polo leva a
  mesma fração do ano que um humano levaria do Equador ao Polo Norte
  (~10 000 km a ~40 km/dia ≈ 250 dias ≈ **68% do ano**). O ano do jogo
  passa a durar **12 h reais** (estação de 3 h, era 11,2 h; mantém 28 dias por estação, o dia cai de 24 para ~6,4 min) → o polo fica a
  **~8,2 h de trote** ≈ 100 000 células ≈ **~390 bacias**. A essa distância
  a precisão de ponto flutuante pede **origem flutuante** (recentrar o
  mundo); o GL1 confere e resolve.
- **Calendário** (revisto pelo operador em 2026-12-14): **ano de 12 h
  reais**, com **4 meses = as 4 estações**, cada um de **28 dias** e uma
  lunação (lua nova no dia 0, cheia no dia 14). A **semana tem 7 dias** e é
  um quarto de lua (nova, crescente, cheia, minguante), com 4 semanas por mês.
  O **dia tem ~6,4 min** (`segundos_reais_por_dia` ≈ 386, era 1440), a semana
  ~45 min e o mês ~3 h. A **noite** mantém a proporção de hoje, que varia com
  a estação (~2,7 a 3,7 min). Os **frutos** seguem a fração do ano e não
  precisam de dados novos: só encurtam junto. O **ciclo de vida** da criatura
  não segue o calendário ano a ano (10 anos seriam 120 h) e é decidido no
  [núcleo](nucleo.md). Numa sessão de 45 min passam ~7 dias e ~¼ de estação.
  O frio mais perto continua sendo a **serra** e o **inverno**: a primeira
  faixa fria pela latitude fica a ~1,5 h de trote (~19% do caminho até o polo).
- **Altitude esfria, proporcional ao clima:** na faixa amena só altitudes
  bem altas chegam ao frio de verdade (linha de neve sobe com a temperatura
  da faixa).
- **Gelo do lago:** anda-se por cima; **gelo fino quebra** (borda, degelo,
  frio fraco) e o lobo cai na água fria.
- **Flora fria completa:** várias espécies por faixa (bétula, abeto,
  líquen, salgueiro-anão…) e chão próprio de tundra.
- **No roadmap:** entre a Fase 1 e a Fase 2.

## Proposta para o roadmap

Em ordem, com dependências. A gerência e o operador decidem onde entram. O
lugar natural é **entre a Fase 1 e a Fase 2**, depois do item 5 ou junto dele.

| # | item | entrega | depende de |
|---|------|---------|------------|
| GL0 | **Decisão** | o operador escolhe: alternativa (D recomendada), depois do polo (periódico recomendado), escala (média recomendada), eixo/norte, altitude esfria sim ou não, gelo andável sim ou não | — |
| GL1 | **Campo de temperatura média** | função pura em `sim/mapa/` (latitude com desvio e altitude); faixa inicial igual à de hoje bit a bit; testes de regra em várias sementes e de emenda; prévia de faixa para teste (`?z=`) | GL0 |
| GL2 | **Temperatura local no clima e na superfície** | HUD e precipitação pela posição; ΔT de altitude por texel (chuva no vale, neve na serra); **neve de equilíbrio** na faixa nova da janela; neve permanente na calota | GL1, item 5 (calibrar uma vez só, já com os ΔT) |
| GL3 | **Flora por faixa** | densidade e nicho das espécies pela faixa; linha de árvore pela temperatura (sai o nível 5,5 fixo); tundra sem árvore; tinta da grama por faixa | GL1, T2, item 3 (arbusto baixo da F2); frente Beira e flora livre |
| GL4 | **Água fria** | gelo sazonal e permanente no lago (desenho e travessia), turfeira mais comum no frio, rio menor na calota | GL2; frente Água livre (depois da A6/R5) |
| GL5 | **Sol por latitude** (opcional) | latitude do céu pela posição: dia longo no verão do gelo, sol como bússola | GL1 |
| — | ganchos da Fase 2 | arquétipos e fauna leem a faixa (itens 7–8); migração vale/serra usa o ΔT de altitude (item 9); zonas sazonais = faixa × estação (item 10); atraso fenológico dos frutos (ajuste do item 2) | GL2, GL3 |

Concorrência: o GL1 mexe em `campo`/`habitat` (mapa); o GL3 na flora (mesma
frente da T2 e do item 3); o GL4 na água. Cada um respeita a frente
correspondente.

## O que é hipótese

Não foram medidos:

- o custo por chunk;
- se a faixa inicial fica bit a bit igual (é propriedade de projeto, ainda sem
  teste);
- o eixo do norte no céu;
- os números de ΔT e de distância, que são contas sobre os dados atuais e não
  foram testados no aparelho;
- se a tundra se lê bem sem material novo no chão.
