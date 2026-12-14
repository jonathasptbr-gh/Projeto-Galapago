# Montanha — bioma completo (plano MB, 2026-12-14)

> **Conceito, não autorização de implementação.** Responde à decisão do
> operador depois do [estudo M0](../ESTUDO-M0-MONTANHAS.md) (2026-12-14):
> "Eu realmente quero altitudes elevadas, quero picos e montanhas. As
> montanhas serão um bioma à parte, então as conexões com os rios e afins
> devem ganhar zonas de transição para não quebrar. [...] Eu quero
> cachoeiras, lagos, neve e gelo, trilhas e caminhos de subida e diversas
> rotas, penhascos e desfiladeiros. Deve ser um bioma completo."
> Os números são **propostas**; nenhum foi medido no jogo, salvo os
> citados do M0. Código citado: `main` em 2026-12-14. O que o operador
> decide está no [fim](#decisões-para-o-operador); a ordem de execução, na
> [proposta de roadmap](#proposta-de-roadmap).

![Corte da planície ao pico na faixa amena: sopé, andares de altitude com a temperatura, rio que desce sem subir, cachoeiras nas escarpas, lago de circo](../estudos/mb/mb_corte.png)

## Resumo

- **Um campo novo, o maciço**, decide onde há montanha: cadeias longas e
  maciços isolados, em escala de várias bacias. Ele **soma altura em u**
  por cima do relevo de hoje (até ~36 u) e é zero perto do início: o mundo
  inicial fica bit a bit igual, como no GL1.
- **Pico de ~50 u** (hoje a serra para em 12 u): ~80 lobos de altura,
  2–4 min de trote do sopé ao topo pela rota fácil.
- **Sopé de ~200 u** entre a planície e a montanha: o soerguimento sobe
  suave e o rio desce sem subir — de corredeira e cachoeira a leque de
  cascalho e meandro.
- **Andares por temperatura**, não por altura fixa: mata montana,
  árvore anã e torta (krummholz), prado alpino, rocha com líquen, neve
  perene. Na faixa amena a neve perene começa a ~40 u; nas faixas frias,
  bem mais baixo (GL1b).
- **O frio do pico** vem de um termo extra pela altura em u acima de 12 u,
  com teto — o `nivelContinuo` continua saturando em 8 (ver
  [altitude e frio](#altitude-frio-e-o-nível)).
- **Rotas por regra:** todo pico tem pelo menos duas — uma fácil, outra
  difícil —, os picos se ligam por colos, e **todo chão aonde se chega tem
  volta** (a regra anti-poço do M0).
- **Água de altitude:** nascentes nos circos, lagos de circo, corredeiras,
  cachoeiras onde a escarpa corta o rio, cânion com rio no fundo e saídas.
- **Custo:** a malha do chão não muda (33 × 33 vértices por chunk); o
  preparo do chunk cresce (meta ≤ +15%) e cada maciço faz um cálculo único
  em cache, como a bacia.

## O que existe hoje

- **Relevo:** bacias de Voronoi de 256 u ([`bacia.ts`](../../web/src/sim/mapa/bacia.ts));
  `elevacao` 0..1 do fundo ao divisor, com serras de crista (`ridged`) numa
  faixa de ruído ([`campo.ts`](../../web/src/sim/mapa/campo.ts)); o perfil
  `jogo` de [`relevo.json`](../../web/src/data/relevo.json) leva 0,5 a 5 u e
  1,0 a 12 u. A serra real é um planalto a ~7 u com lombadas de 1–3 u e
  **0% do chão acima de 45°** ([M0](../ESTUDO-M0-MONTANHAS.md#diagnóstico--por-que-a-serra-não-lê-como-montanha)).
- **Bioma:** o peso `montanha` de `pesosBioma` é a **serra**, pela
  elevação (0,48–0,64). Para não confundir, este documento chama a serra de
  hoje de **serra baixa** e o bioma novo de **montanha**; no código o campo
  novo seria `macico` e o peso novo outro índice.
- **Regra da criatura:** acima de 45° não se entra, 35–45° a marcha cai
  à metade, o pulo sobe 0,8 u e desce qualquer altura
  ([`relevo.json`](../../web/src/data/relevo.json), `regra`).
- **Água:** rio pela espinha do vale com o nível que nunca sobe (N6),
  energia pelo declive (N2), laje, quedinhas de 0,14–0,6 u e garganta com
  saídas na serra (R5) — ver o [guia da água](../guias/agua.md#laje-de-pedra-quedinhas-e-garganta-transitável-r5).
- **Temperatura:** `deltaAltitude` lê `nivelContinuo` = 1 + 7·h, saturado
  em 8; o topo da serra amena fica a −9 °C ([GL1b](../guias/mundo.md#temperatura-por-lugar-e-escala-gl1)).
- **Flora:** linha de árvore fixa no nível 5,5 (~7 u); modelos frios
  prontos na oficina, sem posição no mapa ([GL3a](../guias/flora.md#espécies-frias-na-oficina-gl3a)).
- **Câmera:** ortográfica, 8–25 u de altura de tela, inclinação −35° a
  −60°; na partida vê ~24 u de chão em profundidade. Altura só se lê por
  luz, sombra e silhueta, e parede de costas para a câmera some acima de
  ~39° ([M0, problema 4](../ESTUDO-M0-MONTANHAS.md#4-a-câmera-de-cima-não-lê-altura-pequena)).

## Onde a montanha nasce

Um campo puro novo em `sim/mapa/`, **`macico(x, z, semente)` ∈ 0..1**, com
duas fontes somadas (o maior vence):

1. **Cadeias:** `ridged` de baixíssima frequência (onda de ~3 000 u),
   com o domínio entortado (desvio de ±400 u) e esticado numa direção
   sorteada por região, para sair uma faixa comprida e sinuosa: **cadeia
   de 1 500–4 000 u de comprimento e 250–500 u de núcleo**.
2. **Maciços isolados:** uma grade de macrocélulas de 1 024 u (4 × 4
   bacias); cada uma sorteia por hash, com chance de ~20%, um domo de raio
   150–300 u com o centro deslocado. É o "monte solitário" no meio da
   planície.

Frequência proposta (decisão 2): **núcleo** (`macico` > 0,5) em ~7% do
chão e **influência** (> 0,15, sopé incluído) em ~20%. Uma janela de 80 u
encosta em no máximo dois maciços.

- **Início intacto:** `macico` = 0 na bacia do início e nas 8 vizinhas
  (o selo de [`inicio.ts`](../../web/src/sim/mapa/inicio.ts) não muda) e
  ninguém fora da montanha sente diferença — regra de ouro do GL1.
- **Primeira montanha garantida** (decisão 3): a macrocélula mais perto
  do início fora desse anel sempre sorteia maciço, a 2–4 bacias (~2–4 min
  de trote). O jogador a encontra cedo, sem ela estar no quintal.
- **Relação com as bacias:** a montanha não substitui as bacias; ela
  **levanta** o que já existe. O soerguimento pesa mais no divisor que no
  fundo: `S_efetivo = S × (0,35 + 0,65 × smoothstep(0,2; 0,9; t))`, com `t`
  da bacia (0 no fundo, 1 no divisor). Resultado:
  - bacia **na borda** do maciço: o divisor vira montanha e o rio nasce lá
    em cima e desce até o lago terminal na planície;
  - bacia **dentro** do núcleo: o fundo também sobe e vira **vale suspenso**
    com um **lago de altitude** grande (o terminal da bacia, lá no alto).
- **Faixas do globo:** o maciço não lê latitude. Montanha na boreal é
  branca do sopé para cima; na calota, só gelo e rocha.

## Forma

A altura final na montanha é a de hoje mais três camadas, todas funções
puras de `(x, z, semente)` com o domínio **girado em cada oitava** (acaba
a grade do ruído de valor, problema 3 do M0):

```
altura = altura_hoje + soerguimento(macico, t) + forma_alpina + degraus (M0-B)
```

- **Soerguimento:** 0 no pé do sopé, ~10 u no fim dele, até **~36 u** no
  núcleo, por `smoothstep` do `macico` (perfil côncavo: a encosta fica mais
  íngreme no alto, como montanha real).
- **Picos:** uma grade de ~128 u sorteia 0–1 pico por célula dentro do
  núcleo, cada um uma pirâmide de 3–4 faces (não cone: as faces dão
  arestas que leem na câmera) somando +4 a +12 u; o mais alto de cada
  maciço fica entre **40 e 56 u**.
- **Cristas (arestas):** `ridged` girado com o cubo da oitava (o "crista
  afiada" do M0-B, mais alto), ligando os picos vizinhos. Entre dois picos
  a crista baixa num **colo** (passo): o ponto de sela fica pelo menos 8 u
  abaixo do pico mais baixo e com inclinação ≤ 35° dos dois lados.
- **Circos:** abaixo de cada pico, na face polar (a mais fria; eixo `z` do
  GL1), uma tigela de raio 25–50 u com paredes de 40–60° em três lados e o
  fundo quase plano: lugar do **lago de circo** e da neve que sobra.
- **Vales em U:** onde a espinha do vale da N6 corre dentro do núcleo, o
  perfil é de vale glacial — fundo plano de 8–20 u e paredes de 30–40° —
  em vez do V do rio de serra. É o caminho natural da rota fácil.
- **Platôs e terraços:** os terraços do M0-B (passo 1,8 u, rampas a cada
  ~10 u) nos trechos planos altos; mesas de topo plano no sopé.
- **Escarpas em três escalas** (o degrau por curva de nível do M0-B, que
  termina em trechos):

  | onde | altura | frequência |
  |---|---|---|
  | sopé e serra baixa | 2–4 u | a do M0-B (3–9% da serra > 45°) |
  | montanha | 6–15 u | linhas de 30–150 u, ~1 a cada 60 u de encosta |
  | paredão de pico | 15–25 u | 1–2 por maciço, na face do circo |

  Meta (decisão 7): **10–15% do núcleo acima de 45°**, 15% entre 35° e
  45°, o resto andável.
- **Duas rochas por maciço** (sorteio por hash): **granito** (paredões e
  domos, blocos arredondados, fendas verticais, pouco terraço) ou
  **estratificada** (camadas horizontais, muito terraço e tálus miúdo). A
  forma e o material leem o mesmo sorteio.
- **Desfiladeiro e cânion:** ver [água](#água-de-altitude).

Limite da malha: o chão é um plano de alturas a cada 0,5 u, sem negativo
nem parede a 90°. Um paredão de 15 u a 75° ocupa ~4 u na horizontal (8
triângulos), o que basta; a textura estica e os estratos por altura
disfarçam (M0-C).

## Altitude, frio e o nível

**O pico não precisa de nível próprio; precisa de um termo extra pela
altura em u, com teto.** O nível (1–8) é lido pela regra dos mapas sem
relevo, pelos biomas e pela linha de árvore de hoje; estendê-lo acima de 8
recalibraria tudo isso. A elevação 0..1 continua dizendo "serra baixa", e
o maciço acrescenta u por cima. Proposta para
[`temperatura.ts`](../../web/src/sim/mapa/temperatura.ts):

```
ΔT_montanha = −0,65 °C × fatorAltitude(ΔT_lat) × max(0, altura_u − 12), teto −30 °C
```

- Fora da montanha a altura não passa de 12 u (salvo os degraus de até
  3,5 u do M0-B, que dariam no máximo −2 °C): **a faixa amena fica bit a
  bit igual** onde o maciço é zero.
- O `fatorAltitude` do GL1b (1 na amena, 2 na tundra) vale também aqui:
  a montanha fria esfria mais rápido ao subir.

Faixa amena (verão médio 27 °C, inverno médio 1 °C, sem o desvio do clima
e sem a oscilação do dia):

| altura | ΔT | verão médio | inverno médio | o que acontece |
|---:|---:|---:|---:|---|
| 12 u (topo da serra baixa) | −9,0 | 18 | −8 | como hoje |
| 24 u | −16,8 | 10 | −16 | **linha de árvore** (verão médio ~10 °C, regra do GL3) |
| 30 u | −20,7 | 6 | −20 | prado alpino; neve do outono à primavera |
| 40 u | −27,2 | 0 | −26 | **linha de neve perene** (verão médio ≤ 0) |
| 50 u (pico) | −33,7 | −7 | −33 | neve e gelo o ano todo |

Na borda fria da temperada fria (fator 1,36) a neve perene desce para ~19 u; na boreal
a montanha inteira acima da serra baixa é branca. Os limiares (10 °C, 0 °C)
são do GL2/GL3 — este plano só pede que leiam a mesma temperatura.

**Na câmera:** 50 u não cabem numa tela (8–25 u de altura); a montanha é
um lugar que se sobe, não um cenário que se vê inteiro. O que dá a altura
é a **mudança de andar** (mata → anã → prado → rocha → neve) a cada
~2–3 telas de subida, os paredões de frente para a câmera (altura × 0,63
na tela) e a sombra longa no fim da tarde. Paredão entre a câmera e o lobo
esconde o lobo quando passa de ~1,2 × a distância a ele: a montanha precisa
da **silhueta do lobo atrás do relevo** (M3 abaixo).

**No lobo:** 50 u são ~80 corpos de altura; a rota fácil de ~400 u a ≤ 30°
leva ~2 min de trote (3,4 u/s), a de crista a 35–45° quase o dobro, porque
a marcha cai à metade.

## Zonas de transição

### Sopé (contraforte)

- Faixa de **~150–250 u** onde o `macico` vai de 0,15 a 0,5: o
  soerguimento sobe de 0 a ~10 u, inclinação média vinda dele ≤ 6°. É
  colina ondulada com mesas e degraus pequenos (2–4 u), não um muro.
- O bioma de hoje continua (floresta, campo, serra baixa); o peso da
  montanha cresce com o `macico` e com a altura, recortado pelo ruído de
  borda de hoje: nenhuma fronteira reta.
- A flora não tem borda: ela segue a temperatura (andares) e a inclinação,
  que já são contínuas.

### Rio que nasce na montanha e desce à planície

O soerguimento entra **antes** da hidrografia, então o rio é traçado
sobre o chão já levantado e tudo o que a N6 garante continua: **o nível
nunca sobe**, a espinha do vale contorna o espigão (custo de subida 30) e
o afluente fica longe do principal até a junção. Do alto para baixo:

1. **Nascente:** no circo (o lago de circo transborda num riacho) ou numa
   encosta úmida; a montanha ganha mais afluentes por bacia (2–5, hoje 1–3).
2. **Torrente:** declive forte → energia alta (N2) → laje e quedinhas (R5)
   já existentes; acima de 0,8 u de queda, **cachoeira** (abaixo).
3. **Vale em U:** trecho calmo entre degraus, com lagos em rosário
   (pequenos lagos de passagem da N6, um abaixo do outro).
4. **Quebra de declive no pé da montanha:** onde a energia cai de > 0,4
   para < 0,15 em ~30 u, um **leque de cascalho**: rio largo e raso, banco
   de seixos dos dois lados (R2) e, opcional, dois ou três braços rasos.
5. **Planície:** meandro, dique e lagoas (N5/N6) até o lago terminal, como
   hoje.

O teste "rio não sobe" (10 sementes) passa a incluir bacias com maciço.

### Escarpa que cruza um rio

O M0 suprimia a escarpa perto do rio até haver desenho de cachoeira. Com o
bioma: a escarpa que cruza um rio **vira cachoeira** se a altura cabe no
limite da decisão 6; se não cabe, a escarpa abre um **entalhe** (garganta
curta com saída) e o rio desce em duas ou três quedas.

## Água de altitude

- **Nascentes:** fonte de cada afluente da montanha; vazão sazonal quando
  o GL2 existir (cheia de degelo na primavera, fio no fim do verão).
- **Lagos de circo:** no fundo de cada circo, raio 6–15 u, fundo de 1–2 u,
  nível = a soleira do circo; transbordam pela soleira numa queda. Água
  parada e escura (fundo), beira de pedra e cascalho, sem junco acima da
  linha de árvore.
- **Lago de altitude:** o terminal de uma bacia dentro do núcleo (vale
  suspenso). É o lago de hoje com beira de montanha: menos pântano, mais
  cascalho e laje.
- **Cachoeiras:** onde o rio desce um degrau maior que 0,8 u (o pulo).
  Classes (decisão 6): **pequenas de 1–4 u** em toda escarpa que corta rio;
  **médias de 6–15 u**, 1–3 por maciço; **grande de 15–25 u**, rara, na
  borda de um vale suspenso ou de um paredão. Cada uma tem cortina d'água
  (fita de malha com a água correndo), espuma e névoa no pé, **poço de
  mergulho** cavado abaixo, parede molhada e escura atrás e, sempre, uma
  **trilha lateral** que sobe ao lado (a saída da R5, em ziguezague).
- **Corredeiras:** a água branca da R5 nos trechos de energia alta,
  mais longas e largas na montanha.
- **Desfiladeiro e cânion:** quando a espinha do vale não consegue
  contornar um espigão dentro da bacia, o rio **corta**: é a garganta da N6
  em escala grande. Cânion de **10–25 u de fundo**, 4–10 u de chão no
  fundo, 60–300 u de comprimento, no máximo um por maciço. Saídas laterais
  a cada 30–60 u (a regra das saídas da R5, alternando os lados) e uma
  trilha de borda lá em cima. O fundo é laje com corredeira; o lobo anda
  pelo rio raso ou pela margem de pedra.

Ver o esquema de um maciço com rios, circo, cânion e rotas:

![Um maciço visto de cima (esquema): picos, cristas, colos, circo com lago, cachoeiras, cânion, escarpas com rampa e as três rotas](../estudos/mb/mb_mapa.png)

## Neve e gelo

- **Linha de neve pela temperatura do GL1b + termo da montanha** (tabela
  acima): neve no inverno em toda parte (como hoje), neve do outono à primavera de ~23 u, **perene** acima de ~40 u na amena.
- **Neve perene** é a **neve de equilíbrio** do GL2 (função pura de
  temperatura média e estação): o pico já nasce branco quando entra na
  janela, sem cobrir devagar.
- **Face polar e circo** seguram neve mais baixo (−2 °C equivalentes na
  encosta virada para o polo); **crista exposta** segura menos (o vento
  varre). Isso faz manchas de neve, não uma régua horizontal.
- **Gelo:** lago de circo e lago de altitude congelam pela regra do GL4
  (anda-se por cima, gelo fino quebra); acima da neve perene o lago fica
  congelado o ano todo. Cachoeira congela em colunas de gelo quando a
  média do dia passa de −5 °C (desenho próprio, depende do GL4).
- **Geleira pequena** no circo das faixas frias: fica de fora por ora
  (gelo azul com fendas pede malha própria); gancho para depois do GL5.
- A neve funda já freia a marcha (−35%, [criatura](../guias/criatura.md#gestos-e-ações)).

## Rotas e trilhas

**Regra:** cada maciço guarda (em cache, calculado uma vez, como a bacia)
uma **rede de rotas** por caminho de menor custo numa grade de 4 u (a
técnica da espinha do vale da N6), do anel do sopé a cada pico e de cada
pico aos vizinhos pelos colos. O custo cresce com a inclinação e proíbe
água funda e falésia. Depois, cada rota **esculpe** o chão num corredor
de 2–4 u: onde passa de 30°, o corredor vira **serpentina** (ziguezague
com voltas a cada 6–12 u); onde cruza uma escarpa, a escarpa abre uma
**rampa**; onde cruza rio, só em vau raso ou laje.

Três tipos, e **todo pico tem pelo menos dois** (decisão 4), saindo de
lados diferentes:

| rota | como é | inclinação | tempo (pico de 50 u) |
|---|---|---|---|
| **fácil** | vale em U, serpentina, colo | ≤ 30° (marcha cheia) | ~2 min de trote |
| **crista** | sobe pela aresta, exposta ao vento | 35–45° (meia marcha) | ~3–4 min |
| **degraus** | escada de ressaltos ≤ 0,8 u numa parede | pulo a pulo | curta e lenta |

- **Trilhas de animal:** a rota fácil e alguns ramos (a lagos, colos e
  bebedouros) viram **chão gasto** — terra batida sem grama, 0,6–1 u de
  largura —, um dado por célula que o shader pinta e que a fauna da
  Fase 2 (itens 7–8) usa como caminho preferido.
- **Passos/colos:** ligação garantida entre picos vizinhos e entre vales
  dos dois lados da cadeia: atravessar a cadeia nunca exige o pico.
- **Anti-poço** (a regra do M0): teste em 10 sementes que, a partir do
  fundo de cada bacia, inunda o chão andável (passos ≤ 45°, subidas de
  pulo ≤ 0,8 u) e exige que todo chão aonde se chega caindo tenha volta.
  O gerador garante por construção (escarpa termina em trechos, todo
  circo, terraço e cânion tem saída) e o teste confere.
- **Queda limitada** (decisão 5): o pulo desce até **~6 u**; a borda
  mais alta barra a descida como a falésia barra a subida, até existir
  vida e dano (item 11). Isso evita o jogador se perder num pulo de 20 u
  e reduz os poços que a regra precisa fechar.

## Penhascos e desfiladeiros na câmera

- **De frente para a câmera:** o paredão aparece a 0,63 da altura; com
  rocha, estratos e sombra (M0-C/E) lê bem.
- **De costas:** some acima de ~39° na partida; só a **borda marcada**
  (parede escura e um contorno claro no topo) mostra que ali há queda. É o
  ponto mais importante para o jogador não andar para um penhasco sem
  ver.
- **Desfiladeiro** visto de cima é uma faixa escura com o fio d'água no
  fundo; a névoa da corredeira e a sombra dão a profundidade.
- **Lobo escondido:** quando um paredão fica entre a câmera e o lobo, a
  silhueta dele aparece por cima do relevo (traço de cor, como em jogos de
  câmera alta), sem cortar o terreno.

## Rocha, material e pedras

Pela inclinação e pela temperatura, contínuo, no shader do chão (M0-C/E):

| inclinação | material |
|---|---|
| < 25° | o do andar: grama, prado alpino (curto e amarelado), neve |
| 25–35° | terra seca e cascalho, grama rala |
| 35–45° | rocha com estratos (ou granito com fendas) |
| > 45° | paredão escuro com o topo marcado |

- A grama (tufos de [`grama_chunk.ts`](../../web/src/sim/mapa/grama_chunk.ts))
  não nasce acima de ~35°.
- **Pedras** (M0-D, com o orçamento dele: ≤ +5% de triângulos): **tálus**
  no pé dos paredões (miúdo na rocha estratificada, grosso no granito),
  **matacões** isolados no prado e no platô, **campo de blocos** no alto
  do granito. O matacão grande bloqueia como tronco; nenhum cai numa rota.
- **Lapa:** a cada ~100 u de paredão, uma reentrância no pé (malha de rocha
  em arco, instanciada — o plano de alturas não faz caverna): abrigo.

## Flora alpina

Os andares saem da **temperatura** (GL3: linha de árvore pela temperatura,
não mais o nível 5,5 fixo), então sobem e descem com a faixa do globo
sozinhos. Na amena:

| andar | altura (amena) | espécies |
|---|---|---|
| mata do sopé | < 12 u | a de hoje (mista, caducifólia) |
| mata montana | 12–24 u | conífera atual, abeto e pinheiro (GL3a); bétula na borda e na clareira |
| krummholz | 24–28 u | **pinheiro torto** (novo), bétula-anã, salgueiro-anão |
| prado alpino | 28–36 u | grama curta, **flor alpina** (nova, tapete), mirtilo (F2), musgo |
| rocha | 36–40 u | líquen na rocha (GL3a), musgo nas fendas úmidas |
| neve | > 40 u | nada |

- Nenhuma árvore acima de 35° de inclinação nem na crista exposta; a
  borda da mata sobe mais na face ao sol e desce na face polar.
- Beira de cachoeira e de lago de circo: musgo e salgueiro-anão.
- A serra baixa de hoje não muda de flora fora da montanha (o GL3 decide
  a linha de árvore pela temperatura; nesta proposta ela cai a ~24 u na
  amena, acima do topo da serra baixa, que hoje tem árvore rala).
- **Arte nova** (gasto, decisão 10): pinheiro torto (variação do pinheiro
  do GL3a, deitado pelo vento) e flor alpina (tapete baixo com flor de
  verão). O resto já existe.

## Fauna e criatura

- **Fauna (ganchos da Fase 2, itens 7–8):** cabra-montesa nas escarpas
  (usa os degraus), marmota no prado (tocas no chão fofo), pika no tálus,
  águia planando (a sombra no chão é mais uma pista de altura). Todas
  seguem as trilhas de animal e o andar de temperatura. Nada disto é
  proposto agora.
- **A criatura hoje:**
  - **subir:** pelas rotas, com a regra de inclinação de sempre;
  - **pular:** de degrau em degrau (≤ 0,8 u) nas rotas de degraus;
  - **cair:** até ~6 u (decisão 5); pouso de mais de 3 u faz um pouso
    pesado de ~0,5 s (só animação e pausa, sem dano);
  - **abrigo:** a lapa corta vento e neve quando o clima por lugar (GL2)
    e o núcleo (frio e energia) existirem;
  - **escalar parede:** não. Fica como possível habilidade do
    [núcleo](nucleo.md), decidida lá.

## Clima de montanha

Depois do item 5 e do GL2 (o item 5 está ajustando vento, HUD e brilho
noturno; este plano não mexe nele):

- **Vento** mais forte com a altura e na crista exposta (fator pela altura
  acima do vale e pela exposição), sentido pela grama e pela copa (V2/V3).
- **Nevasca no alto:** a precipitação vira neve pela temperatura local; no
  mesmo céu chove no vale e neva no pico.
- **Nuvem presa ao pico:** neblina numa faixa de altura (~25–35 u) em
  certas horas e climas, como a neblina baixa do pântano (R4), só que no
  alto.
- **Raio** cai mais em pico e crista (o raio já existe no
  [clima](../guias/clima.md)).

## Desempenho e determinismo

- **Malha do chão:** igual (33 × 33 vértices, ~2 mil triângulos por
  chunk). Paredão alto estica triângulo; estratos por altura disfarçam, e
  textura triplanar só na rocha se o custo couber (medir no M3).
- **Sombra:** a câmera de sombra do sol tem que cobrir 56 u de altura; o
  serrilhado do paredão alto (visto no M0) pede conferir resolução e viés.
- **Geração por amostra:** `macico` (dois `fbm` de baixa frequência e um
  hash de macrocélula) e a forma alpina (grade de picos de 9 vizinhos,
  `ridged` girado de 4 oitavas) — estimativa +0,8–1,2 µs sobre os 1,3 µs da
  altura de hoje, contra os 8–13 µs da altura com água. **Meta: preparo do
  chunk ≤ +15%** (no Worker).
- **Por maciço (cache):** rotas, circos, cânion — caminho de menor custo
  em grade de 4 u num quadro de até ~1 000 × 1 000 u, ~100–200 ms uma vez
  por maciço no Worker (a bacia já gasta 50–100 ms na N6). Chave pela
  macrocélula; puro, sem ordem.
- **Pedras:** ≤ +5% de triângulos (meta do M0-D). **Cachoeira:** fita de
  40–200 triângulos e partículas do sistema que já existe, ≤ 2 draw calls
  a mais por janela.
- **Emenda e determinismo:** tudo é função de `(x, z, semente)` mais os
  caches por bacia e por maciço; a emenda de chunk continua exata e a
  mesma semente dá o mesmo mundo (testes de hoje). A origem flutuante já
  cobre a distância.
- **Efeito colateral aceito:** o mundo muda **só onde há maciço** (rios e
  lagos de lá mudam de lugar); perto do início, nada. As crateras salvas
  continuam valendo pela coordenada.

## Proposta de roadmap

Bloco "Montanha — bioma completo", **proposta, aguarda o operador**.
Substitui as etapas M1–M4 do estudo M0. Os itens M desta lista não são as
fatias M0–M3 da microfauna (item 6).

| # | item | entrega | depende de |
|---|------|---------|------------|
| M1 | **Maciço e soerguimento** | campo `macico` (cadeias e maciços isolados), soerguimento até ~36 u com sopé de ~200 u, picos sorteados, ruído girado; início intacto bit a bit; termo de frio pela altura em u com teto; testes de emenda, sementes, fração de área e rio que não sobe | GL1b |
| M2 | **Forma alpina e anti-poço** | cristas, colos, circos, vales em U, terraços e escarpas em três escalas (M0-B), duas rochas; queda limitada a ~6 u; teste de alcance e volta em 10 sementes | M1 |
| M3 | **Rocha e leitura** | material pela inclinação com estratos ou granito, terra seca, grama cortada > 35°, parede escura com topo marcado, tom da altitude (M0-C/E); silhueta do lobo atrás do relevo; sombra cobrindo o pico | M2 |
| M4 | **Água de montanha e transições** | hidrografia sobre o soerguimento: nascentes e lagos de circo, lago de altitude, vale em U com lagos em rosário, leque de cascalho no pé, cânion com saídas, entalhe na escarpa alta | M2 |
| M5 | **Rotas e trilhas** | rede de rotas por maciço (≥ 2 por pico, fácil em serpentina, crista, degraus), colos garantidos, rampas nas escarpas, chão gasto das trilhas de animal | M4 (lê os rios) |
| M6 | **Cachoeiras** | cortina, espuma, névoa, poço de mergulho, parede molhada e trilha lateral, nas três classes de altura | M4 |
| M7 | **Pedras e lapas** | tálus, matacões, campo de blocos, lapa no pé do paredão (M0-D, ≤ +5% de triângulos), nunca numa rota | M5 |
| M8 | **Flora alpina** | andares pela temperatura (mata montana, krummholz, prado alpino, rocha com líquen), pinheiro torto e flor alpina novos | GL3, M3 |
| M9 | **Neve e gelo da montanha** | neve perene e sazonal pela temperatura local, manchas na face polar e no circo, lago de circo e cachoeira congelados | GL2, GL4, M6 |
| M10 | **Clima de montanha** | vento pela altura e exposição, nevasca no alto, nuvem presa ao pico, raio na crista | GL2 (depois do item 5) |
| M11 | **Criatura na montanha** | pouso pesado, abrigo na lapa contra vento e neve, ganchos de fauna para os itens 7–8 | M7; o abrigo espera o núcleo |

**Em série:** M1 → M2 → M4 → M5 (todos em `sim/mapa/`, um de cada vez:
frente Mapa e relevo, e a M4 também ocupa a frente Água).

**Em paralelo:**

- **M3** (shader do chão e câmera) anda junto com M4 ou M5. A trilha
  pintada espera o dado da M5.
- **M6** anda junto com M5 depois da M4.
- **M7** anda junto com M6.
- **Item 5, GL2 e GL3** seguem nas frentes deles, sem esperar a
  montanha.

**Esperam o GL:** M8 (GL3), M9 (GL2 e GL4), M10 (GL2).

## Decisões para o operador

Múltipla escolha, com a recomendação em primeiro:

1. **Altura do pico mais alto:** **~50 u (recomendado:** ~80 lobos, 2–4
   min de subida, neve perene só no topo na amena) · ~30 u (subida curta,
   sem neve perene na amena) · ~80 u (expedição longa; a câmera mostra
   menos de um terço dele por tela).
2. **Quanta montanha:** **média (recomendado:** cadeias + maciços isolados,
   ~20% do mundo sob influência, ~7% de núcleo) · rara (~8%, a montanha
   vira evento) · muita (~35%, o mundo fica acidentado).
3. **Primeira montanha:** **garantida a 2–4 bacias do início (recomendado,
   ~2–4 min de trote)** · ao acaso · já visível da bacia do início.
4. **Subir:** **todo pico com ≥ 2 rotas, uma fácil (serpentina ≤ 30°) e uma
   difícil (crista ou degraus) (recomendado)** · só rotas fáceis · só
   difíceis (montanha como desafio).
5. **Pulo do alto:** **desce até ~6 u; borda maior barra até existir dano
   (recomendado)** · livre como hoje (qualquer altura) · com dano (espera o
   item 11).
6. **Cachoeiras:** **variadas: muitas de 1–4 u, 1–3 por maciço de 6–15 u,
   rara de 15–25 u (recomendado)** · só baixas (até 4 u) · monumentais
   (até 40 u, pede pico de 80 u).
7. **Penhascos:** **médio, ~10–15% do núcleo acima de 45° (recomendado)** ·
   poucos (~5%) · muitos (~25%, o M0 com A + B inteiros mostrou até 29%).
8. **Neve na faixa amena:** **perene só acima de ~40 u, do outono à
   primavera acima de ~23 u (recomendado)** · perene mais baixa (~30 u) ·
   só nas faixas frias (pico amena sem neve no verão).
9. **Serra baixa fora da montanha:** **ganha os degraus pequenos do M0-B,
   até ~3,5 u (recomendado)** · fica como hoje.
10. **Arte nova (gasto):** **pinheiro torto + flor alpina + cachoeira
    (malha e partículas) (recomendado)** · só a cachoeira · nada novo (só
    espécies que já existem).
