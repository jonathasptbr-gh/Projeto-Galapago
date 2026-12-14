# Estudo T3 — folhagem mais cheia e natural

Pedido do operador (2026-12-14): as copas estão pouco volumosas; folhas mais
numerosas e visualmente menores (ou cada cartão com várias folhas
desenhadas), mais naturais, **sem perder desempenho no celular**. Este é o
estudo; **nenhum código de jogo mudou**. O operador escolhe a opção
(seção [decisão](#o-que-o-operador-decide)).

Protótipo usado nas medidas (fora do repositório, na área de trabalho da
sessão): uma página three.js 0.187 que carrega as malhas reais do jogo
(`flora_estilo.json`, troncos do `flora.json`/`flora_f1.json`), com a câmera
ortográfica do jogo (altura 18,75 = zoom padrão, 97,6 px físicos por unidade
num celular de 412×915 a dpr 2; altura 8 = o mais perto, 229 px/u), Lambert,
sol com sombra e o mesmo truque da normal esférica (`aplicarCopaEsferica`).
Render por software (Chromium + SwiftShader): **mede imagem e contagem de
fragmentos, não o FPS do aparelho**.

## Diagnóstico — como é hoje

Cada folha da copa é **um triângulo opaco, sem textura**, cor por vértice,
`DoubleSide`, normal esférica (E3, `Oficina.folha` com `emCartoes` em
[`geometry.mjs`](../tools/flora/geometry.mjs)); um `InstancedMesh` por malha
de copa e chunk; a queda do outono some com a copa inteira da árvore
(`hashFolha(instância) < uQueda`, [`folhagem_view`](../web/src/folhagem_view.ts)).

![Hoje no jogo](estudos/t3/antes_jogo.jpg)

Medidas por espécie (árvore adulta, porte 1,1; "folha" = mediana do maior
lado do cartão no mundo; preenchimento = pixels cobertos ÷ envelope da copa
por linha, vista de cima / de lado / da câmera do jogo; 1 = sem buracos):

| Espécie | cartões | folha (m) | px no zoom padrão | preench. hoje (cima / lado / jogo) | preench. com E | triângulos hoje → E | fragmentos E ÷ hoje |
|---|---|---|---|---|---|---|---|
| Carvalho | 720 | 0,41 | 40 | 0,87 / 0,61 / 0,85 | 0,85 / 0,71 / 0,84 | 720 → 476 | 2,5 |
| Castanheiro | 720 | 0,41 | 40 | 0,91 / 0,62 / 0,89 | 0,88 / 0,75 / 0,88 | 720 → 476 | 2,5 |
| Macieira | 576 | 0,41 | 40 | 0,91 / 0,72 / 0,90 | 0,90 / 0,78 / 0,88 | 576 → 381 | 2,6 |
| Cerejeira | 648 | 0,35 | 34 | 0,92 / 0,71 / 0,88 | 0,92 / 0,77 / 0,86 | 648 → 428 | 2,4 |
| Pereira | 648 | 0,52 | 50 | 0,94 / 0,67 / 0,92 | 0,89 / 0,74 / 0,86 | 648 → 428 | 2,9 |
| Conífera | 672 | 0,45 | 44 | 0,72 / 0,72 / 0,74 | 0,66 / 0,76 / 0,73 | 672 → 444 | 2,3 |
| Mata | 816 | 0,25 | 25 | 0,89 / 0,46 / 0,70 | 0,81 / 0,66 / 0,74 | 816 → 539 | 1,8 |
| Tília | 744 | 0,35 | 34 | 0,59 / 0,38 / 0,55 | 0,65 / 0,58 / 0,60 | 744 → 491 | 1,9 |
| Bétula | 396 | 0,34 | 33 | 0,69 / 0,27 / 0,59 | 0,64 / 0,45 / 0,63 | 396 → 262 | 1,9 |
| Arvoreta | 196 | 0,20 | 19 | 0,69 / 0,27 / 0,49 | 0,72 / 0,52 / 0,59 | 196 → 130 | 2,0 |
| Salgueiro | 1 672 | 0,21 | 21 | 0,33 / 0,38 / 0,30 | 0,71 / 0,59 / 0,52 | 1 672 → 1 104 | 2,8 |

O que isso diz:

- **A folha é enorme**: 20–52 cm no mundo, 19–50 px físicos no zoom padrão
  (até ~120 px no zoom mais perto). Lê-se como triângulo, não como folha.
- **Dois grupos de copa.** As latifólias da F1 (carvalho, castanheiro,
  macieira, cerejeira, pereira) já são fechadas vistas de cima (0,87–0,94),
  mas abertas de lado (0,61–0,72). As F0 (tília, bétula, arvoreta, salgueiro,
  mata) são **ralas**: 0,3–0,6 na câmera do jogo e 0,27–0,46 de lado — é aí
  que "pouco volumosa" mais aparece.
- **Overdraw**: as F1 empilham 5,6–7,8 camadas de cartão por pixel coberto
  (as F0, 1,5–2,7). Hoje isso é quase grátis no celular porque o cartão é
  **opaco**: as GPUs móveis (Mali, Adreno, PowerVR) descartam o escondido
  antes de pintar (HSR / LRZ), e cada pixel da copa é pintado ~1 vez.
- Textura: nenhuma. Grupos: 1 por malha de copa por chunk (sem mudança em
  nenhuma opção recomendada, abaixo).

## O que pesa no celular (a regra que decide tudo)

Qualquer folha desenhada **dentro** de um cartão precisa recortar o fundo
(alpha test, `discard`). Fragmento com `discard` **desliga o descarte
antecipado** do GPU móvel para aquela malha: toda camada que passa no teste
de profundidade é pintada. Então o custo não está em triângulos nem em draw
calls — está em **quantas camadas de folha recortada cada pixel pinta**. A
medida usada abaixo ("fragmentos ÷ hoje") conta os fragmentos que passam no
teste de profundidade na ordem de envio (o que um GPU móvel pinta com
`discard`), dividido pelos pixels da copa de hoje (opaca, ~1 por pixel).
Alpha blend (transparência de verdade) seria pior: ordenação e todas as
camadas pintadas — descartado de saída.

## As opções, medidas na mesma árvore e janela

![Opções de perto (tília e carvalho, zoom mais perto)](estudos/t3/perto_opcoes.jpg)

![Opções no zoom padrão do jogo](estudos/t3/jogo_opcoes.jpg)

![Floresta de carvalhos, metade de cima da tela do celular](estudos/t3/floresta_carvalho.jpg)

- **A — textura de ramo nos cartões atuais.** Mesmo triângulo, 1,45×
  maior, com um ramo de 7–10 folhas pequenas desenhado dentro (atlas de 4
  variações; nas agulhas, 12–18). Folha visual de ~10–15 cm, ~8× mais folhas.
- **B — 3D na casca + billboards de volume no miolo.** Os cartões de fora
  (distância normalizada > 0,62) ficam como hoje; os de dentro dão lugar a
  um quad voltado à câmera por tufo (agrupamento das bases, ~1 por 18
  cartões) com textura de tufo de folhas pequenas e normal de esfera por
  pixel (impostor esférico).
- **C — só billboards cruzados.** Três quads ortogonais por tufo, textura de
  tufo; nenhum cartão 3D.
- **D — A + B**: casca com textura de ramo, miolo com billboards.
- **A2 — ramo enxuto**: só os 55% de cartões mais de fora, 1,75× maiores,
  com o ramo.
- **E — A2 + billboards de volume no miolo** (recuados 45% para o centro).
- **F — hoje + miolo opaco** (octógono escuro voltado à câmera por tufo, sem
  recorte) e **E2 — A2 + miolo opaco**: a tentativa de encher o volume sem
  `discard`.

| Opção | triângulos de copa (11 espécies) | preench. jogo / lado (média) | silhueta ÷ hoje | fragmentos ÷ hoje (celular, estimado) | quadro por software, 49 carvalhos / 49 tílias (ms) |
|---|---|---|---|---|---|
| hoje | 7 808 | 0,71 / 0,53 | 1,00 | 1,0 | 326 / 238 |
| A ramo | 7 808 | 0,65 / 0,43 | 1,03 | 2,1 | 890 / 649 |
| B 3D + billboard | 5 921 | 0,83 / 0,78 | 1,30 | 2,7 | 569 / 643 |
| C cruzados | 2 598 | 0,82 / 0,79 | 1,57 | 2,9 | 996 / 1 357 |
| D ramo + billboard | 5 921 | 0,78 / 0,75 | 1,36 | 2,6 | 899 / 1 132 |
| A2 ramo enxuto | 4 295 | 0,58 / 0,35 | 1,00 | 1,4 | 615 / 530 |
| **E ramo enxuto + billboard** | **5 159** | **0,74 / 0,66** | **1,37** | **2,3** | **771 / 999** |
| F hoje + miolo opaco | 11 264 | 0,78 / 0,68 | 1,15 | 1,1 | 324 / 323 |
| E2 ramo enxuto + miolo opaco | 7 751 | 0,71 / 0,60 | 1,40 | 2,3 | 642 / 534 |

Leitura das colunas: "silhueta ÷ hoje" > 1 é a copa **mais cheia** (é o que
foi pedido, e parte do custo vem daí); por pixel de copa, as opções
recortadas pintam 1,4–2,1× o de hoje. O tempo por software inclui a sombra
e é dominado pela amostragem de textura na CPU; serve para ordenar, não para
prever o FPS. Memória de textura: um atlas 256×256 RGBA com mipmaps ≈ 340 KB
(4 ramos de folha larga); com agulha e tufo no mesmo atlas, 512×256 ≈ 0,7 MB
para todas as espécies — irrelevante.

Por opção, o que se vê nas capturas:

- **A**: a folha fica pequena e natural de perto, mas a copa **fica mais
  rala** (preenchimento cai em todas, a conífera cai para 0,49 e o salgueiro
  para 0,21: o recorte tira área). Resolve o tamanho da folha, não o volume.
- **B**: mistura de estilos — triângulos grandes na borda, folhinhas no
  meio; lê-se como erro. Só faz sentido com a casca também texturizada (= D).
- **C**: o mais volumoso e o mais barato em triângulos, mas **apaga a forma
  de cada espécie** (o salgueiro vira arbusto, a conífera vira bola), os
  planos aparecem quando a câmera gira e o maior custo de fragmento (5,9×
  no salgueiro). Descartada.
- **D / E**: as mais naturais; E tem quase o mesmo visual de D com 13% menos
  triângulos e menos fragmentos. Nas F0 (tília, bétula, salgueiro,
  arvoreta) é onde mais muda: o miolo deixa de ser vazio.
- **F / E2**: o miolo opaco enche barato (F custa ~1,1×), mas **de perto os
  octógonos escuros aparecem** entre as folhas (testado em dois tamanhos e
  tons); só serviria como camada distante. E2 não é mais barata que E.
- **LOD / impostor da árvore inteira**: a câmera é **ortográfica** — a árvore
  tem o mesmo tamanho na tela em qualquer distância, então LOD por distância
  não economiza nada; LOD pelo zoom só valeria no zoom mais afastado. Um
  impostor por árvore precisaria de vistas para o giro da câmera e o pitch
  que muda com o zoom (−35° a −60°): atlas grande por espécie e sombra
  errada. Não compensa. Dithering/alpha-to-coverage pede MSAA, que o jogo
  não usa (FXAA). Descartados.

## Como cada opção se comporta nos sistemas que já existem

- **Vento (V2c, V3b)**: desde o V3b a copa **translada inteira** pela lei da
  altura (`sim/vento_copa`), e o pêndulo do salgueiro anda por vértice
  (`aPendulo`). Cartões texturizados: idêntico a hoje. Billboards: o centro
  passa pela mesma conta (curva → vento) e o quad abre **depois** — então
  balançam juntos; o miolo do salgueiro fica sem pêndulo (só a cortina
  balança, como deve). C perderia o pêndulo das cortinas.
- **T2b (copa de pé na árvore da beira)**: a copa só translada pelo
  `aCurva`; o billboard aplica `curvarPonto` ao centro, sem mudança na regra.
- **Luz e sombra**: o billboard tem normal de esfera por pixel (lê volume
  com o sol de lado). A sombra precisa do mesmo recorte no material de
  profundidade (`sombraArvore` ganha textura + alpha test e a abertura do
  billboard) — fica **mais bonita** (sombra rendada, ver capturas), mas o
  passe de sombra também paga o `discard` (mapa de 2048–4096²).
- **Estação e neve**: a paleta de [`folhagem_view`](../web/src/folhagem_view.ts)
  troca a cor para o alvo da estação a 100% na copa (`uMistura`), o que
  **apagaria o desenho da textura** no outono. É preciso misturar para
  `alvo × brilho da textura`. A neve (normal para cima + altura) funciona
  igual; nos billboards cai no alto do tufo.
- **Queda do inverno**: hoje a copa inteira some de uma vez por árvore. Com
  textura dá para fazer melhor de graça: o limiar do recorte sobe com a
  queda e o hash do cartão, e a copa **desfolha aos poucos**; os billboards
  do miolo encolhem primeiro e o inverno mostra os galhos.
- **Frutos (item 2)**: as âncoras ficam na ponta do raminho; os galhos não
  mudam, e em E os cartões que ficam são os de fora (onde estão as âncoras)
  e os billboards recuam para dentro — o fruto continua visível. Em C o
  fruto boiaria entre planos.
- **Oclusão diante da criatura**: por fragmento, funciona igual.
- **Triângulos e grupos**: E tira ~34% dos triângulos de copa (estimativa:
  a copa é ~metade da árvore, então ~15% da flora da janela, hoje perto do
  teto de 800 mil). Cartões e billboards usam o mesmo material (o billboard
  é marcado por um atributo de tamanho > 0), então cabem **na mesma
  geometria: nenhum grupo nem draw call a mais** (o protótipo usou dois).

## Recomendação

**Opção E** — cartões de ramo na casca (menos e maiores, cada um com 7–10
folhas pequenas desenhadas) mais billboards de volume no miolo, com a
**qualidade baixa mantendo as copas de hoje** (o asset novo vira um terceiro
conjunto de malhas; o `flora_estilo.json` de hoje fica de reserva). Dá folhas
~3× menores (8–15 cm) e ~4–5× mais numerosas, enche o miolo das F0 (o salgueiro vai de
0,30 para 0,52; a tília, de 0,38 para 0,58 de lado) e **reduz** triângulos.
O preço é fragmento: ~2,3× a pintura da copa no celular, parte disso porque a
copa ficou maior na tela.

### Etapas

1. **Atlas e cartão de ramo** (oficina): `geometry.mjs` grava UV por cartão,
   o atlas (gerado pela oficina, PNG versionado) e a seleção dos 55% de fora;
   material da copa com `map` + `alphaTest`, paleta da estação que preserva o
   brilho da textura, sombra recortada. Medir no aparelho com
   `?debug=1&gpu=1` (ESPERAR GPU) na janela de floresta.
2. **Billboards do miolo** na mesma geometria (centro, canto e tamanho por
   vértice), abertos depois da curva e do vento; normal esférica; neve.
3. **Queda gradual** por cartão e encolhimento do miolo no outono/inverno.
4. **Ajuste por espécie**: densidade do ramo (a conífera precisa de agulha
   mais cheia — com A ela ficou rala), tom do tufo casado com o dos cartões
   (no protótipo o tufo ficou um pouco mais claro e acinzentado), tamanho dos
   billboards no salgueiro.

### Riscos

- **Fragmento no celular** (o principal): estimado ~2× na copa. Se o
  aparelho do operador perder quadros, o recuo é por qualidade (média/baixa
  com as copas opacas de hoje) ou baixar a fração de cartões e billboards.
  Não medido em GPU real.
- **Mipmap do recorte**: longe, o alfa médio cai e a folha "afina"; pode
  pedir alfa reforçado nos mips menores.
- **Visual**: o protótipo usa Lambert simples; a cena do jogo (névoa,
  tilt-shift, feixes, paleta) muda a leitura — o tom precisa ser acertado no
  jogo.
- **Mexe em arquivos de outras frentes**: `geometry.mjs`,
  `flora_estilo.json`, materiais da copa e `folhagem_view` — precisa de
  sessão sem o item 3 ou o V3b abertos nesses arquivos.

## O que o operador decide

1. **Opção**: E (recomendada), A (só folhas menores, sem volume, mais
   barata), D (um pouco mais cheia que E, mais cara) ou manter hoje.
2. **Teto de custo**: aceitar ~2× de pintura na copa nas qualidades alta e
   média, com a baixa mantendo as copas de hoje?
3. **Queda gradual** no outono (copa desfolhando aos poucos) entra junto?

## T3b: painéis grandes de copa inteira (comparação, 2026-12-14)

Pedido do operador ao avaliar o T3b: em vez de muitos painéis de ramo, 10–20
painéis grandes por árvore, tirados da arquitetura dos galhos da espécie,
verticais ou horizontais. Protótipo fora do jogo: a copa T3b com tronco e
galhos renderizada em fatias para textura (512² por painel) e remontada na
mesma árvore — **2a** 12 verticais cruzados (3 direções × 4 fatias), **2b**
10 horizontais empilhados, **2c** misto (6 horizontais no miolo + 8
verticais na casca). Capturas (colunas T3b, 2a, 2b, 2c; linhas salgueiro,
tília, carvalho, bétula): [zoom do jogo](estudos/t3/t3b_opcoes_jogo.jpg) e
[de perto](estudos/t3/t3b_opcoes_perto.jpg).

| copa ÷ T3b (câmera do jogo) | 2a | 2b | 2c |
|---|---|---|---|
| silhueta | 0,98–1,19 | 0,63–0,95 | 0,89–1,04 |
| pintura (fragmentos que passam o alfa) | 0,35–0,68 | 0,25–0,57 | 0,40–0,56 |
| sombreados (com os recortados) | 0,61–2,28 | 1,22–2,55 | 0,68–1,82 |
| triângulos por copa | 24 (T3b: 976–4 958) | 20 | 28 |
| textura por copa | 3,1 M texels | 2,6 M | 3,7 M |

Leitura: o painel grande **corta os galhos** na fatia (riscos escuros, a
estrela de galhos da tília vista de cima, tocos no salgueiro), achata a copa
e transforma as cortinas do salgueiro em faixas (2b); o T3b é o único sem
artefato de perto. O recorte de um quad grande cobre muito vazio, então o
custo real com `discard` não cai (sobe na bétula e no 2b). A textura é por
copa e não se repete: as 19 copas pediriam ~50–70 M texels (200–280 MB sem
compressão a 512²; ~4× menos a 256², borrando de perto), contra 1 M texels
do atlas T3b compartilhado. Luz e estação ficariam assadas na textura; o
vento e o pêndulo mexeriam folhas inteiras como lençóis (sem a cortina do
salgueiro balançando sozinha); a curva da copa de pé (T2b) dobraria só nos
4 vértices do painel; a desfolha gradual pediria texturas por etapa ou um
limiar de alfa; os frutos não mudam (âncoras próprias). **Conclusão: o T3b
fica** — melhor de perto e no zoom do jogo, com textura pequena e todos os
efeitos por cartão; o painel grande só ganharia em triângulos.
