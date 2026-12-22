# Montanha — bioma completo (plano MB)

Estado: decidido-não-implementado

O operador quer altitudes elevadas, picos e montanhas como **bioma à parte**, com zonas de transição para os rios não quebrarem: cachoeiras, lagos, neve e gelo, trilhas, várias rotas de subida, penhascos e desfiladeiros (decisão do operador).

As [10 decisões](#decisões-para-o-operador) estão fechadas. O resto do texto é o desenho que as cumpre, com números **não medidos no jogo**. A primeira montanha já existe, crua e atrás de uma opção ([guia do mundo](../guias/mundo.md#montanha)).

O operador a subiu e a achou baixa, um morro sem volume: a [próxima fatia](#próxima-fatia-montanha-alta-e-com-volume) responde a isso, e a ordem do resto está na [proposta de roadmap](#proposta-de-roadmap).

![Corte da planície ao pico na faixa amena: sopé, andares de altitude com a temperatura, rio que desce sem subir, cachoeiras nas escarpas, lago de circo](../estudos/mb/mb_corte.png)

O desenho é anterior à decisão 1: as alturas dele são de um pico de 50 u, e as que valem são as do texto.

## Resumo

- **Um campo novo, o maciço**, decide onde há montanha: cadeias longas e maciços isolados. Ele **soma altura em u** por cima do relevo de hoje (até ~100 u) e é zero perto do início: o mundo inicial fica bit a bit igual.
- **Pico de ~120 u** (hoje a serra para em 12 u): ~200 lobos de altura, ~4 telas, 3–4 min de trote do sopé ao topo pela rota fácil.
- **Sopé de ~200 u** entre a planície e a montanha: o chão sobe suave e o rio desce sem subir, de corredeira e cachoeira a leque de cascalho e meandro.
- **Andares por temperatura**, não por altura fixa: mata montana, árvore anã e torta (krummholz), prado alpino, rocha com líquen, neve perene. Na faixa amena a neve perene começa a ~90 u; nas faixas frias, bem mais baixo.
- **O frio do pico** vem de um termo extra pela altura em u acima de 12 u, com teto ([altitude e frio](#altitude-frio-e-o-nível)).
- **Rotas por regra:** todo pico tem pelo menos duas, uma fácil e outra difícil; os picos se ligam por colos, e **todo chão aonde se chega tem volta** ([regra anti-poço](#rotas-e-trilhas)).
- **Água de altitude:** nascentes e lagos de circo, corredeiras, cachoeiras onde a escarpa corta o rio, cânion com rio no fundo e saídas.
- **Custo:** a malha do chão não muda; o preparo do chunk cresce (meta ≤ +15%) e cada maciço faz um cálculo único em cache, como a bacia.

## O que existe hoje

- **Relevo:** bacias de 256 u ([`bacia.ts`](../../web/src/sim/mapa/bacia.ts)); `elevacao` de 0 a 1, do fundo ao divisor, com serras de crista numa faixa de ruído ([`campo.ts`](../../web/src/sim/mapa/campo.ts)). O perfil `jogo` de [`relevo.json`](../../dados/relevo.json) leva 0,5 a 5 u e 1,0 a 12 u.
- **Bioma:** o peso `montanha` do código é a **serra** de hoje, pela elevação (0,48–0,64). Aqui ela se chama **serra baixa**, e o bioma novo, **montanha**; no código, o campo novo seria *macico* e o peso, outro índice.
- **Andar e pular** (`regra` de `relevo.json`): acima de 45° não se entra; de 35° a 45° a marcha cai até a metade; o pulo sobe 0,8 u e desce qualquer altura. A queda não machuca: a barra da vida existe, o dano de queda não.
- **Água:** o rio segue o fundo do vale e **o nível nunca sobe**; a energia vem do declive; na serra há laje, quedinhas de 0,14–0,6 u e garganta com saídas ([água](../guias/agua.md)).
- **Temperatura:** `deltaAltitude` lê `nivelContinuo` = 1 + 7·h, saturado em 8; o topo da serra amena fica a −9 °C ([mundo](../guias/mundo.md)). Quem lê é só o frio da criatura; clima, neve e flora ainda não ([GL2 e GL3](biomas.md)).
- **Flora:** árvore rala na serra, nenhuma acima do nível 5,5 (~7 u) nem em encosta de mais de 30°. A grama só olha a inclinação perto da água. Os modelos frios estão prontos, fora do mapa ([flora](../guias/flora.md)).
- **Câmera** ([`controls.ts`](../../web/src/controls.ts)): ortográfica, 6 a 18,75 u na vertical da tela, inclinada −51° na partida (a mais longe) e −23° no zoom mais perto.
  - Na partida, o celular em pé vê ~8,7 u de largura e ~24 u de chão em profundidade. Se o chão tapa a criatura, a câmera fica mais íngreme sozinha, até −82°.

### Por que a serra não lê como montanha

Medido em 5 sementes, hoje e com um protótipo dos [elementos](#os-cinco-elementos-da-forma) A e B:

| medida | hoje | A | B | A + B |
|---|---|---|---|---|
| altura máxima da serra | 11–12 u | 24–26 u | 15–18 u | 26–31 u |
| desnível num quadro de 32 u (mediana) | 3–5 u | 9–13 u | 5,5–8 u | 11–15,5 u |
| serra acima de 35° | ≤ 0,5% | 4–43% | 5–14% | 12–42% |
| serra acima de 45° (falésia) | 0% | 1–23% | 3–9% | 7–29% |
| chão andável isolado (poço) | 0% | 0–0,5% | 0,01–0,23% | 0,1–1,8% |

1. **Planalto baixo:** a serra fica a ~7 u (mediana), com lombadas de 1–3 u e inclinação mediana de 5–12°. O divisor é largo e o topo, saturado.
2. **Sem penhasco:** o gerador só soma ruído suave. Parede só existe no leito do rio, na garganta e nas crateras.
3. **Crista em grade:** o ruído não gira, e as cristas seguem os eixos x e z. Quase não se vê porque é baixo; **ampliar a altura amplia o defeito**. Toda opção mais alta precisa girar o domínio do ruído.
4. **A câmera de cima não lê altura pequena:** sem perspectiva, altura só se vê por luz, sombra, oclusão e silhueta. Dentro de uma tela a serra sobe 2–3 u em 24 u, igual a chão plano com outra luz.

### Os cinco elementos da forma

O plano usa estas letras no resto do texto:

- **A — altura:** mais amplitude no perfil. Sozinho, só dá encosta íngreme por igual, e a parede sai em dente de serra. Aqui vira o soerguimento.
- **B — forma:** crista afiada (`ridged` com o cubo da oitava, girado em cada uma); **terraços** de passo 1,8 u, em manchas de ~90 u, com rampa a cada ~10 u; **escarpas** de até 3,5 u numa linha de ruído cortada em trechos: a escarpa sempre termina.
- **C — rocha pela inclinação:** estratos em faixas de ~1 u, terra seca entre 25° e 35°. Misturar a normal suavizada com a da face: só com a da face, a rocha sai em blocos.
- **D — pedras:** tálus no pé do paredão e matacões no alto. Pedra de 12–20 triângulos no tálus e ~80 só no matacão, sombra só no matacão, teto por chunk: com 80 em todas, o quadro ganhava +30% de triângulos.
- **E — leitura:** tom frio e claro com a altitude e **parede escura** com o topo marcado. A linha de contorno fina não entra na proposta (tem cara de mapa); só se o operador quiser.

C, D e E sobre o relevo de hoje quase não mudam nada: falta encosta. O primeiro conjunto que lê como serra na câmera do jogo é o dos cinco juntos.

## Onde a montanha nasce

Um campo puro novo em `sim/mapa/`, *macico(x, z, semente)*, de 0 a 1, com duas fontes (a maior vence):

1. **Cadeias:** `ridged` de baixíssima frequência (onda de ~3 000 u), com o domínio entortado (±400 u) e esticado numa direção sorteada por região: **cadeia de 1 500–4 000 u de comprimento e 250–500 u de núcleo**.
2. **Maciços isolados:** uma grade de 1 024 u (4 × 4 bacias); cada célula sorteia por hash, com chance de ~20%, um domo de raio 150–300 u com o centro deslocado. É o monte solitário no meio da planície.

Frequência (decisão 2): **núcleo** (acima de 0,5) em ~7% do chão e **influência** (acima de 0,15, sopé incluído) em ~20%. Uma janela de 80 u encosta em no máximo dois maciços.

- **Início intacto:** o campo é 0 na bacia do início e nas 8 vizinhas, e o lugar de partida ([`inicio.ts`](../../web/src/sim/mapa/inicio.ts)) não muda.
- **Primeira montanha garantida** (decisão 3): a célula da grade mais perto do início, fora desse anel, sempre sorteia maciço, a 2–4 bacias (~2,5–5 min de trote). O jogador a encontra cedo, sem ela estar no quintal.
- **Relação com as bacias:** a montanha **levanta** o que já existe, mais no divisor que no fundo: `S × (0,35 + 0,65 × smoothstep(0,2; 0,9; t))`, com `t` da bacia (0 no fundo, 1 no divisor).
  - Bacia **na borda**: o divisor vira montanha, e o rio nasce lá em cima e desce até o lago terminal na planície.
  - Bacia **dentro** do núcleo: o fundo também sobe e vira **vale suspenso**, com um **lago de altitude** (o terminal da bacia, lá no alto).
- **Faixas do globo:** o maciço não lê latitude. Montanha na boreal é branca do sopé para cima; na calota, só gelo e rocha.

## Forma

A altura final é a de hoje mais três camadas, funções puras de `(x, z, semente)` com o domínio **girado em cada oitava**:

```
altura = altura_hoje + soerguimento(macico, t) + forma_alpina + degraus (B)
```

- **Soerguimento:** 0 no pé do sopé, ~10 u no fim dele, até **~100 u** no núcleo, em perfil côncavo: a encosta fica mais íngreme no alto.
- **Picos:** uma grade de ~128 u sorteia 0–1 pico por célula do núcleo, cada um uma pirâmide de 3–4 faces (não cone: as arestas leem na câmera) somando +10 a +25 u. O mais alto de cada maciço fica entre **110 e 130 u**.
- **Cristas:** a crista afiada do B, mais alta, ligando picos vizinhos. Entre dois picos ela baixa num **colo** (passo): pelo menos 8 u abaixo do pico mais baixo e inclinação ≤ 35° dos dois lados.
- **Circos:** abaixo de cada pico, na face polar (a mais fria), uma tigela de raio 25–50 u com paredes de 40–60° em três lados e o fundo quase plano: lugar do **lago de circo** e da neve que sobra.
- **Vales em U:** onde o fundo do vale corre dentro do núcleo, chão plano de 8–20 u e paredes de 30–40°, em vez do V do rio de serra. É o caminho natural da rota fácil.
- **Platôs e terraços:** os do B nos trechos planos altos; mesas de topo plano no sopé.
- **Escarpas em três escalas:**

  | onde | altura | frequência |
  |---|---|---|
  | sopé e serra baixa | 2–4 u | a do B (3–9% da serra > 45°) |
  | montanha | 8–16 u | linhas de 30–150 u, em degraus sucessivos |
  | paredão gigante | ~30 u, uma tela inteira | 1–3 por maciço, na face do circo |

  Meta (decisão 7): **~20% do núcleo acima de 45°**, ~15% entre 35° e 45°, o resto andável.
- **Duas rochas por maciço** (sorteio por hash), que forma e material leem juntos: **granito** (paredões e domos, blocos arredondados, fendas verticais, pouco terraço) ou **estratificada** (camadas horizontais, muito terraço, tálus miúdo).
- **Desfiladeiro e cânion:** ver [água](#água-de-altitude).

Limite da malha: o chão é um plano de alturas a cada 0,5 u, sem negativo nem parede a 90°. Um paredão de 15 u a 75° ocupa ~4 u na horizontal (8 triângulos), o que basta.

A textura projetada de cima estica na parede: ali ela se projeta de lado (triplanar). Sobreposição de verdade (saliência, bloco solto, arco) só com malha própria encostada no paredão.

## Altitude, frio e o nível

**O pico não precisa de nível próprio; precisa de um termo extra pela altura em u, com teto.** O nível (1–8) é lido pela regra dos mapas sem relevo, pelos biomas e pela linha de árvore: estendê-lo recalibraria tudo isso.

A elevação continua dizendo "serra baixa", e o maciço soma u por cima. Proposta para [`temperatura.ts`](../../web/src/sim/mapa/temperatura.ts):

```
ΔT_montanha = −0,23 °C × fatorAltitude(ΔT_lat) × max(0, altura_u − 12), teto −30 °C
```

- Fora da montanha a altura não passa de 12 u (salvo os degraus do B, até 3,5 u, que dão no máximo −1 °C): **a faixa amena fica bit a bit igual** onde o maciço é zero.
- O `fatorAltitude` (1 na amena, 2 na tundra) vale também aqui: a montanha fria esfria mais rápido ao subir.

Faixa amena (verão médio 27 °C, inverno médio 1 °C, sem o desvio do clima e sem a oscilação do dia):

| altura | ΔT | verão médio | inverno médio | o que acontece |
|---:|---:|---:|---:|---|
| 12 u (topo da serra baixa) | −9,0 | 18 | −8 | como hoje |
| 46 u | −16,8 | 10 | −16 | **linha de árvore** (verão médio ~10 °C, regra do GL3) |
| 63 u | −20,7 | 6 | −20 | prado alpino; neve do outono à primavera |
| 91 u | −27,2 | 0 | −26 | **linha de neve perene** (verão médio ≤ 0) |
| 120 u (pico) | −33,8 | −7 | −33 | neve e gelo o ano todo |

No fim da temperada fria (fator 1,36) a neve perene desce para menos da metade da altura; na boreal a montanha inteira acima da serra baixa é branca. Os limiares (10 °C e 0 °C) são do GL2 e do GL3: este plano só pede que leiam a mesma temperatura.

**Na câmera:** uma tela mostra no máximo ~30 u de altura (dedução pela inclinação da câmera); a montanha é um lugar que se sobe, não um cenário que se vê inteiro.

O que dá a altura é a **mudança de andar** (mata, anã, prado, rocha, neve) a cada ~2–3 telas de subida, os paredões de frente e a sombra longa no fim da tarde.

**No lobo:** a rota fácil de ~600 u a ≤ 30° leva ~3 min de trote (3,4 u/s); a de crista, a 35–45°, quase o dobro, porque a marcha cai.

## Zonas de transição

### Sopé (contraforte)

- Faixa de **~150–250 u** onde o maciço vai de 0,15 a 0,5: o chão sobe de 0 a ~10 u, inclinação média ≤ 6°. É colina ondulada com mesas e degraus pequenos (2–4 u), não um muro.
- O bioma de hoje continua (floresta, campo, serra baixa); o peso da montanha cresce com o maciço e com a altura, recortado pelo ruído de borda: nenhuma fronteira reta. A flora segue a temperatura e a inclinação, já contínuas.

### Rio que nasce na montanha e desce à planície

O soerguimento entra **antes** da hidrografia: o rio é traçado sobre o chão já levantado, o nível continua sem subir e o vale contorna o espigão. Do alto para baixo:

1. **Nascente:** no circo (o lago transborda num riacho) ou numa encosta úmida; a montanha ganha mais afluentes por bacia (2–5, hoje 1–3).
2. **Torrente:** declive forte, laje e quedinhas que já existem; acima de 0,8 u de queda, **cachoeira**.
3. **Vale em U:** trecho calmo entre degraus, com lagos em rosário, um abaixo do outro.
4. **Quebra de declive no pé da montanha:** onde a energia cai de > 0,4 para < 0,15 em ~30 u, um **leque de cascalho**: rio largo e raso, seixos dos dois lados e, opcional, dois ou três braços rasos.
5. **Planície:** meandro, dique e lagoas até o lago terminal, como hoje.

O teste "o rio não sobe", em várias sementes, passa a incluir bacias com maciço.

### Escarpa que cruza um rio

Ela **vira cachoeira** se a altura cabe no limite da decisão 6; se não cabe, abre um **entalhe** (garganta curta com saída) e o rio desce em duas ou três quedas. Até haver o desenho da cachoeira, a escarpa é suprimida a poucos u do rio.

## Água de altitude

Como toda mudança na água, entra como opção desligada até o operador aprovar (regra do operador).

- **Nascentes:** fonte de cada afluente; vazão sazonal quando o GL2 existir (cheia de degelo na primavera, fio no fim do verão).
- **Lagos de circo:** raio 6–15 u, fundo de 1–2 u, nível = a soleira do circo; transbordam por ela numa queda. Água parada e escura, beira de pedra e cascalho, sem junco acima da linha de árvore.
- **Lago de altitude:** o terminal de uma bacia dentro do núcleo. É o lago de hoje com beira de montanha: menos pântano, mais cascalho e laje.
- **Cachoeiras:** onde o rio desce um degrau maior que 0,8 u (o pulo). Classes (decisão 6): **pequenas de 1–4 u** em toda escarpa que corta rio; **médias de 6–15 u**, 1–3 por maciço; **grande de 15–25 u**, rara, na borda de um vale suspenso ou de um paredão.
  - Cada uma tem cortina d'água, espuma e névoa no pé, **poço de mergulho** cavado abaixo, parede molhada e escura atrás e, sempre, uma **trilha lateral** que sobe ao lado, em ziguezague.
- **Corredeiras:** a água branca de hoje, mais longas e largas na montanha.
- **Desfiladeiro e cânion:** quando o vale não consegue contornar um espigão dentro da bacia, o rio **corta**: **10–25 u de fundo**, 4–10 u de chão, 60–300 u de comprimento, no máximo um por maciço.
  - Saídas laterais a cada 30–60 u, alternando os lados, e uma trilha de borda lá em cima. O fundo é laje com corredeira; o lobo anda pelo rio raso ou pela margem de pedra.

![Um maciço visto de cima (esquema): picos, cristas, colos, circo com lago, cachoeiras, cânion, escarpas com rampa e as três rotas](../estudos/mb/mb_mapa.png)

## Neve e gelo

- **Linha de neve pela temperatura** (tabela acima): neve no inverno em toda parte, do outono à primavera acima de ~43 u, **perene** acima de ~90 u na amena.
- **Neve perene** é a neve de equilíbrio do [GL2](biomas.md#o-que-falta): o pico já nasce branco quando entra na janela.
- **Face polar e circo** seguram neve mais baixo (−2 °C equivalentes); **crista exposta** segura menos (o vento varre). Isso faz manchas de neve, não uma régua horizontal.
- **Gelo:** lagos de circo e de altitude congelam pela regra do GL4; acima da neve perene, o ano todo. A cachoeira congela em colunas quando a média do dia fica abaixo de −5 °C (desenho próprio, depende do GL4).
- **Geleira pequena** no circo das faixas frias fica de fora por ora: gelo azul com fendas pede malha própria.
- A neve funda já freia a marcha (−35%, `superficie.json`).

## Rotas e trilhas

**Regra:** cada maciço guarda em cache uma **rede de rotas** por caminho de menor custo numa grade de 4 u (a técnica do fundo do vale), do anel do sopé a cada pico e de cada pico aos vizinhos pelos colos. O custo cresce com a inclinação e proíbe água funda e falésia.

Depois, cada rota **esculpe** o chão num corredor de 2–4 u: onde passa de 30° vira **serpentina** (volta a cada 6–12 u); onde cruza uma escarpa, abre **rampa**; onde cruza rio, só em vau raso ou laje.

Três tipos, e **todo pico tem pelo menos dois** (decisão 4), saindo de lados diferentes:

| rota | como é | inclinação | tempo (pico de 120 u) |
|---|---|---|---|
| **fácil** | vale em U, serpentina, colo | ≤ 30° (marcha cheia) | ~3 min de trote |
| **crista** | sobe pela aresta, exposta ao vento | 35–45° (marcha reduzida) | ~5 min |
| **degraus** | escada de ressaltos ≤ 0,8 u numa parede | pulo a pulo | curta e lenta |

- **Trilhas de animal:** a rota fácil e alguns ramos (a lagos, colos e bebedouros) viram **chão gasto**, terra batida sem grama de 0,6–1 u: um dado por célula que o shader pinta e que a fauna usa como caminho preferido.
- **Colos:** ligação garantida entre picos vizinhos e entre os vales dos dois lados da cadeia; atravessar a cadeia nunca exige o pico.
- **Regra anti-poço:** pular de cima é livre, então um chão cercado de paredões **prende** a criatura.
  - O teste, em 10 sementes, inunda o chão andável a partir do fundo de cada bacia (passos ≤ 45°, subidas de pulo ≤ 0,8 u) e exige que todo chão aonde se chega caindo tenha volta.
  - O gerador garante por construção: a escarpa termina em trechos, e todo circo, terraço e cânion tem saída. Onde o teste falhar, o gerador abre rampa.
- **Queda limitada** (decisão 5): o pulo desce até **~6 u**; a borda mais alta barra a descida como a falésia barra a subida, até existir dano de queda (ainda sem item no roadmap). Evita o jogador se perder num pulo de 20 u e reduz os poços.

## Penhascos e desfiladeiros na câmera

- **De frente:** o paredão aparece a 0,63 da altura na partida e a 0,92 no zoom mais perto; com rocha, estratos e sombra lê bem.
- **De costas:** some quando é mais íngreme que a câmera: ~51° na partida, ~23° no zoom mais perto. Só a **borda marcada** (parede escura e contorno claro no topo) mostra que ali há queda. É o ponto mais importante para o jogador não andar para um penhasco sem ver.
- **Desfiladeiro:** de cima é uma faixa escura com o fio d'água no fundo; a névoa da corredeira e a sombra dão a profundidade.
- **Lobo escondido:** na partida, o paredão entre a câmera e o lobo o esconde quando a altura passa de ~1,2 × a distância a ele. Hoje a câmera sobe, mas perto de um paredão alto isso vira vista de topo.
  - Proposta: a **silhueta do lobo** aparece por cima do relevo (traço de cor), sem cortar o terreno.

## Rocha, material e pedras

Pela inclinação e pela temperatura, contínuo, no shader do chão (C e E):

| inclinação | material |
|---|---|
| < 25° | o do andar: grama, prado alpino (curto e amarelado), neve |
| 25–35° | terra seca e cascalho, grama rala |
| 35–45° | rocha com estratos (ou granito com fendas) |
| > 45° | paredão escuro com o topo marcado |

- A grama ([`grama_chunk.ts`](../../web/src/sim/mapa/grama_chunk.ts)) não nasce acima de ~35°.
- **Pedras** (D; densidades na [próxima fatia](#próxima-fatia-montanha-alta-e-com-volume)): **tálus** no pé dos paredões (miúdo na rocha estratificada, grosso no granito), **matacões** no prado e no platô, **campo de blocos** no alto do granito.
  - O matacão grande bloqueia como tronco, o tálus não; nenhum cai numa rota ou rampa.
- **Lapa:** a cada ~100 u de paredão, uma reentrância no pé (malha de rocha em arco, instanciada; o plano de alturas não faz caverna): abrigo.

## Flora alpina

Os andares saem da **temperatura** (GL3), então sobem e descem com a faixa do globo sozinhos. Na amena:

| andar | altura (amena) | espécies |
|---|---|---|
| mata do sopé | < 12 u | a de hoje (mista, caducifólia) |
| mata montana | 12–46 u | conífera atual, abeto e pinheiro; bétula na borda e na clareira |
| krummholz | 46–57 u | **pinheiro torto** (novo), bétula-anã, salgueiro-anão |
| prado alpino | 57–80 u | grama curta, **flor alpina** (nova, tapete), mirtilo, musgo |
| rocha | 80–91 u | líquen na rocha, musgo nas fendas úmidas |
| neve | > 91 u | nada |

- Nenhuma árvore acima de 35° de inclinação (hoje o corte é 30°) nem na crista exposta; a borda da mata sobe mais na face ao sol e desce na face polar.
- Beira de cachoeira e de lago de circo: musgo e salgueiro-anão.
- Fora da montanha a serra baixa não muda de flora por este plano; quem decide a linha de árvore é o GL3. Com ~10 °C ela subiria a ~46 u na amena, acima do topo da serra baixa.
- **Arte nova** (decisão 10): pinheiro torto (variação do pinheiro que já existe, deitado pelo vento), flor alpina (tapete baixo com flor de verão), pedras, musgos e o que mais faltar para cada andar ter a **densidade de elementos dos outros biomas**.
  - Para economizar, o menos importante pode nascer mais simples que o dos outros biomas e ser refinado depois.

## Fauna e criatura

- **Fauna** (ganchos dos itens 7–8, nada proposto agora): cabra-montesa nas escarpas, marmota no prado, pika no tálus, águia planando (a sombra no chão é mais uma pista de altura). Seguem as trilhas de animal e o andar de temperatura.
- **Subir:** pelas rotas, com a regra de inclinação de sempre. A rota riscada não busca caminho: numa escarpa longa, o jogador risca a volta.
- **Pular:** de degrau em degrau (≤ 0,8 u) nas rotas de degraus.
- **Cair:** até ~6 u (decisão 5); acima de 3 u, um pouso pesado de ~0,5 s (só animação e pausa, sem dano).
- **Frio:** ela já sente a temperatura do lugar, com dano lento abaixo de 6 °C. Pela tabela, acima de ~63 u isso valeria até no verão: subir passa a ter preço, a calibrar junto com o M1.
- **Abrigo:** a lapa corta vento e neve. A regra do frio já aceita uma toca ([`frio_sono.ts`](../../web/src/sim/frio_sono.ts)), que hoje não existe no mapa.
- **Escalar parede:** não. Fica como possível habilidade do [núcleo](nucleo.md), decidida lá.

## Clima de montanha

Depois do GL2:

- **Vento** mais forte com a altura e na crista exposta, sentido pela grama e pela copa.
- **Nevasca no alto:** no mesmo céu chove no vale e neva no pico.
- **Nuvem presa ao pico:** neblina numa faixa de altura (~60–85 u) em certas horas e climas, como a neblina baixa do pântano, só que no alto.
- **Raio** cai mais em pico e crista (o raio já existe no [clima](../guias/clima.md)).

## Desempenho e determinismo

- **Malha do chão:** igual (33 × 33 vértices por chunk). Textura triplanar só na rocha; falta medir o custo.
- **Sombra:** a caixa da sombra cobre até 20 u acima do foco (`ALTURA_ACIMA`) e **não deve crescer com o pico**: a conta dela dá 35 milhões de texels no zoom perto com 20 u, 72 com 30 e 151 com 45.
  - Conta o que a tela mostra, não a altura da montanha; conferir se o topo do paredão gigante perde sombra e se a sombra dele sai serrilhada na sombra do paredão alto: conferir o viés, sem baixar o mapa de 4096.
- **Geração:** o maciço e a forma alpina somam poucos ruídos por amostra, menos que a conta da água. **Meta: preparo do chunk ≤ +15%**, no Worker.
- **Por maciço (cache):** rotas, circos e cânion numa grade de 4 u, em até ~1 000 × 1 000 u, uma vez por maciço no Worker. Chave pela célula da grade; puro, sem depender da ordem.
- **Pedras:** teto por chunk, medido na próxima fatia; a montanha tem pouca árvore e grama, e sobra orçamento (no protótipo, ~125 mil triângulos no quadro com as pedras). **Cachoeira:** fita de 40–200 triângulos e as partículas que já existem, ≤ 2 chamadas de desenho a mais por janela.
- **Emenda e determinismo:** tudo é função de `(x, z, semente)` mais os caches por bacia e por maciço; a emenda de chunk continua exata e a mesma semente dá o mesmo mundo.
- **Efeito colateral aceito:** o mundo muda **só onde há maciço** (rios e lagos de lá mudam de lugar) e, pela decisão 9, também na serra baixa. Mudar o gerador sobe `VERSAO_GERADOR`, e as **crateras salvas se perdem** ([save](../guias/mundo.md#edições-do-relevo-e-save)).

## Proposta de roadmap

Bloco "Montanha — bioma completo". A próxima fatia vem antes do teste do esqueleto (E6), por escolha do operador; o resto espera o E6.

### Próxima fatia: montanha alta e com volume

![À esquerda, a encosta mais íngreme da primeira montanha; no meio e à direita, o protótipo com 120 u, paredões e pedras cruas](../estudos/mb/mb_volume.jpg)

**Por que a primeira não lê** (medido): só ~0,5% do núcleo passa de 45°; o chão é liso, sem nada que faça sombra; e a rocha, projetada de cima, estica e parece capim na encosta. Na câmera ortográfica a altura total não aparece: o que se lê é o **desnível dentro da tela**.

**O protótipo** (fora do repositório, imagem por software, 4 sementes com 120 u): 17–23% do núcleo acima de 45°, cume alcançado a pé em todas (busca numa grade de 1 u), por rampas onde o degrau some, e nenhum rio que sobe.

Falta resolver: a reta do pé ao cume bate em paredão (o TELEPORTE usa essa reta hoje), e em 3 das 4 a água ficou até 1,7 u no ar em 1 ou 2 pontos.

**Volume por zona.** Chance por célula; para comparar, a mata tem samambaia em 5% das células, planta larga em 8% e pedra em 1,5%. São pontos de partida: laje e pináculo são proposta, o resto vem do protótipo.

| zona | elementos | densidade | malha |
|---|---|---|---|
| sopé | matacão solto, cascalho em manchas | 1% e 10% | pedra de hoje (`Rochas_*`, 56 triângulos) em escala maior |
| patamar | matacão (0,7–2,4 u), cascalho, laje rente ao chão | 1%, 35%, 2% | matacão novo; cascalho de 20 triângulos, sem sombra |
| pé do paredão (~3 u) | bloco caído (0,6–2 u) e tálus | 10% e 100% | bloco novo; tálus de 20 triângulos |
| parede | bloco e saliência encravados (0,7–2,1 u) | 20% | novo: é o que dá sobreposição |
| borda | pedra na beirada, topo claro | 10% | matacão |
| alto | campo de blocos, pináculo raro (5–10 u) | 4% e 1–3 por pico | pináculo novo |

- **Relevo fino:** ressaltos de rocha na própria malha do chão, ~2 u na parede e ~0,3 u no patamar.
- **Leitura:** textura de lado na parede, com estratos e fendas; parede mais escura que o topo; grama fora do chão acima de 30°; patamar com terra pedregosa no lugar do chão liso.
- **Bloqueio:** matacão, bloco e pináculo barram como tronco; cascalho e tálus não. Nenhum bloqueia a única passagem.
- **Gasto:** nenhuma compra. Pela duração da sessão da primeira montanha (~2 h), o pedaço 1 deve levar de uma a duas vezes isso, e o 2 e o 3, uma vez cada (dedução, não medida).

**Pedaços**, cada um visto no celular, atrás da opção MONTANHA:

1. **Alta, com paredões e pedras.** 120 u, degraus de 8–16 u, um gigante de ~30 u, rocha de lado, relevo fino e todas as pedras da tabela, menos laje e pináculo.
   - *Aceite:* do pé, a tela mostra paredão com sombra e pedras; chega-se ao cume a pé; nada prende a criatura; o pulo para na borda maior que ~6 u.
   - *Prova:* em 10 sementes, busca pelo chão andável do pé ao cume e a volta de todo lugar aonde se cai, 15–25% acima de 45°, rio que não sobe nem fica no ar, emenda; preparo do chunk ≤ +15%; capturas do pé, da parede, da borda e do cume.
2. **Formações.** Os outros gigantes, pináculos, lajes, saliência larga e arco, e as duas rochas (granito e estratificada).
   - *Aceite:* dois paredões da mesma montanha não parecem o mesmo. *Prova:* capturas em 3 sementes; triângulos e chamadas medidos.
3. **Vida e leitura no alto.** Musgo, líquen e plantas frias já modeladas, tom frio com a altitude, silhueta do lobo atrás da rocha.
   - *Aceite:* o lobo nunca some da tela, e o alto não parece vazio ao lado da mata. *Prova:* elementos por tela contados na montanha e na mata.

**Risco:** paredão entre a câmera e o lobo o esconde. Até o pedaço 3, vale a câmera de hoje, que sobe sozinha; perto de um gigante ela vira vista de cima.

### Etapas

| # | item | entrega | depende de |
|---|------|---------|------------|
| M1 | **Maciço e soerguimento** | campo do maciço (cadeias e isolados), soerguimento até ~100 u com sopé de ~290 u, picos, ruído girado; início intacto, também na crista de fora (hoje o vale de um rio vizinho pode cortá-la); frio pela altura em u; testes de emenda, sementes, área e rio que não sobe | próxima fatia, E6 |
| M2 | **Forma alpina e anti-poço** | cristas, colos, circos, vales em U, terraços e escarpas em três escalas (B), duas rochas; queda limitada a ~6 u; teste de alcance e volta em 10 sementes | M1 |
| M3 | **Rocha e leitura** | material pela inclinação, terra seca, grama cortada > 35°, parede escura com topo marcado, tom da altitude (C e E); silhueta do lobo atrás do relevo; sombra cobrindo o pico | M2 |
| M4 | **Água de montanha e transições** | nascentes e lagos de circo, lago de altitude, vale em U com lagos em rosário, leque de cascalho no pé, cânion com saídas, entalhe na escarpa alta; recalibrar a foz (no protótipo, só a altura já mudou a forma dela) | M2 |
| M5 | **Rotas e trilhas** | rede por maciço (≥ 2 por pico: serpentina, crista, degraus), colos garantidos, rampas nas escarpas, chão gasto das trilhas de animal | M4 (lê os rios) |
| M6 | **Cachoeiras** | cortina, espuma, névoa, poço de mergulho, parede molhada e trilha lateral, nas três classes de altura | M4 |
| M7 | **Pedras e lapas** | tálus, matacões, campo de blocos, lapa no pé do paredão (D), nunca numa rota | M5 |
| M8 | **Flora alpina** | andares pela temperatura, pinheiro torto e flor alpina novos | GL3, M3 |
| M9 | **Neve e gelo da montanha** | neve perene e sazonal pela temperatura local, manchas na face polar e no circo, lago de circo e cachoeira congelados | GL2, GL4, M6 |
| M10 | **Clima de montanha** | vento pela altura e exposição, nevasca no alto, nuvem presa ao pico, raio na crista | GL2 |
| M11 | **Criatura na montanha** | pouso pesado, abrigo na lapa contra vento e neve, ganchos de fauna para os itens 7–8 | M7 |

A espinha é M1 → M2 → M4 → M5, uma de cada vez: mexem no mesmo gerador. M3, M6 e M7 encaixam depois do que cada um pede; a trilha pintada espera o dado do M5. M8, M9 e M10 esperam o [mapa global](biomas.md).

## Decisões para o operador

Fechadas (decisão do operador); só mudam com ele:

1. **Altura do pico mais alto:** ~120 u (~200 lobos, 3–4 min de subida). Era ~50 u; mudou depois de o operador subir a primeira montanha.
2. **Quanta montanha:** média, com cadeias e maciços isolados: ~20% do mundo sob influência, ~7% de núcleo.
3. **Primeira montanha:** garantida a 2–4 bacias do início; a região do início não muda.
4. **Subir:** todo pico com pelo menos duas rotas, uma fácil (serpentina ≤ 30°) e uma difícil (crista ou degraus).
5. **Pulo do alto:** desce até ~6 u; borda maior barra. Revê-se quando existir dano de queda.
6. **Cachoeiras:** variadas: muitas de 1–4 u, 1–3 por maciço de 6–15 u, rara de 15–25 u.
7. **Penhascos:** ~20% do núcleo acima de 45°, em paredões de 8–16 u, e 1–3 gigantes de ~30 u por maciço. Era ~10–15%.
8. **Neve na faixa amena:** perene só no topo; do outono à primavera da metade para cima. Com o pico de 120 u, o alvo passa a ~90 u e ~43 u. Só aparece com o GL2.
9. **Serra baixa fora da montanha:** ganha os degraus pequenos do B, até ~3,5 u. Rios e lagos dessa serra podem mudar de lugar (no protótipo, um lago do alto sumiu).
10. **Arte nova (gasto):** árvore, flor, cachoeira, pedras, musgos e tudo o que for preciso para manter a densidade de elementos dos outros biomas. O menos importante pode sair mais simples e ser refinado depois. Sem compra: as malhas nascem de código. A estimativa está na [próxima fatia](#próxima-fatia-montanha-alta-e-com-volume).
