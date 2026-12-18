# Flora — distribuição, malhas e oficina

[`sim/mapa/vegetacao.ts`](../../web/src/sim/mapa/vegetacao.ts) escolhe árvores,
capim e POIs por bioma, célula global e semente; não sorteia por quadro nem
por janela. Árvores evitam água, POIs e encosta acima de 30°; grama e
sub-bosque respeitam seus próprios nichos. O jogo pode reduzir densidades na
[`sim/mapa/preparo.ts`](../../web/src/sim/mapa/preparo.ts). Chunks construídos
são retidos pela cena em [`mundo_chunks.ts`](../../web/src/mundo_chunks.ts),
com grama instanciada por baldes e descarte da câmera em
[`grama_view.ts`](../../web/src/grama_view.ts). O descarte testa a **caixa**
do balde, não a esfera, que num balde chato sobrava ~5 u para os lados e
~13 u na vertical (RV-D, 2026-12-14: na mata, 8 → 6 baldes e 374 → 280 mil
triângulos de grama). L2.1: o balde do chunk é desenhado em **trechos** (pedaços contíguos da
ordem de antes, até 8 por chunk; a ordem das instâncias e os pixels não
mudam), e a caixa é a **real** de cada camada — o Worker
mede a forma em repouso de cada instância
([`grama_caixas.ts`](../../web/src/sim/grama_caixas.ts), com o 2º plano do
junco) e a vista soma a escala do estilo e a folga do que o shader mexe
(vento, passagem, trilha, cheia). A folga fixa de 1,5 u não cobria o cartão
grande da beira com vento e passagem. A densidade e o desenho não mudam.
L2.3: o estilo estático do cartão e da cerda (mancha, clareira e o sorteio
de quem some nela) vem pronto do lote no atributo `aEstilo`
([`grama_estilo.ts`](../../web/src/sim/grama_estilo.ts)); quem a clareira
apaga nem chega à vista. L2.2 (reserva, desligada até medir no aparelho):
o carpete grava antes a profundidade (gêmea de pré-passe, mesmo vértice com
`invariant`) e pinta só o cartão da frente em `EqualDepth` ([web](web.md)). A grama lê a sombra do sol com **uma** amostra (D-L5: o
`sampler2DShadow` já filtra 2×2), não as 5 do PCF; chão, troncos e copas
seguem com 5.

A flora detalhada em [`flora_detalhada.ts`](../../web/src/flora_detalhada.ts)
(o plano puro de onde cada planta fica mora em
[`flora_plano.ts`](../../web/src/sim/flora_plano.ts), que o Worker da
pré-construção também roda) carrega [`flora.json`](../../web/public/data/flora.json) (troncos e copas
pareados, samambaias, sub-bosque, rochas e troncos caídos) e
[`flora_f1.json`](../../web/public/data/flora_f1.json) (seis espécies F1 com
duas variantes). Falha de carregamento usa árvores simples, sem apagar a
vegetação da simulação.

**Copa sem reserva** (operador, 2026-12-14: "não precisamos de reserva, o
objetivo é fazer a T3 funcionar"): a alta e a média baixam e usam **só a
copa T3** (`flora_t3.json` e o atlas); a baixa, **só a copa do estilo**
([`flora_estilo_copas.json`](../../web/public/data/flora_estilo_copas.json)).
A copa clássica `Folhas_*` de `flora.json`/`flora_f1.json` vai **só como
resumo** (`tri`, `y0`, `y1`, sem vértices, por
[`copa_resumo.mjs`](../../tools/flora/copa_resumo.mjs)): é o que o plano lê
dela (triângulos, encaixe da curva da beira, pé engrossado do tronco), e as
âncoras de fruto e de flor já vão levadas à casca dela. O plano fica igual
bit a bit ([teste](../../web/tests/copa_sem_reserva.test.ts)). O boot
espera a copa da qualidade junto da flora (`carregarCopasDaQualidade`); na
troca de qualidade a copa atual fica até a nova chegar. Medido (arquivos de
flora, JSON.parse no node, objetos lidos; buffers de copa estimados):

| qualidade | baixado (cru / gzip) | parse | objetos lidos | buffers de copa |
|---|---|---|---|---|
| alta e média, antes | 15,65 / 2,76 MB | 59 ms | 19,4 MB | ≤ 12,0 MB |
| alta e média, depois | 8,99 / 1,55 MB | 31 ms | 11,7 MB | ≤ 5,0 MB |
| baixa, antes | 8,86 / 1,49 MB | 32 ms | 10,3 MB | ≤ 7,0 MB |
| baixa, depois | 4,19 / 0,83 MB | 16 ms | 4,9 MB | ≤ 1,4 MB | A copa recebe vento, estação, neve e oclusão diante
da criatura; parâmetros de cada F1 estão em
[`flora_especies.json`](../../dados/flora_especies.json). Nas âncoras de
cada F1 nascem os **frutos**, que seguem o calendário (seção abaixo).

## Reproduzir a arte

- A [oficina F0](../../tools/flora/README.md) (`geometry.mjs`, `cli.mjs`)
  gera as cinco árvores F0: mata, tília (copa em domo), bétula (casca
  branca), arvoreta, salgueiro (T2 e T2b, abaixo). `node tools/flora/cli.mjs --species tilia`
  gera candidatas/relatório; `node tools/flora/cli.mjs --pack` escreve as
  cinco no asset do jogo (a copa como resumo). Samambaias, sub-bosque,
  rochas e troncos caídos do `flora.json` são o material histórico: ficam
  enquanto o `flora_estilo.json` carrega (e se ele falhar); o sub-bosque
  fica sempre.
- [F1](../../tools/flora/f1.mjs) / `node tools/flora/cli-f1.mjs --pack`
  gera carvalho, macieira, cerejeira, castanheiro, pereira e conífera.
  Conferir os limites de triângulos e rodar `node --test tools/flora/flora.test.mjs`
  e `node --test tools/flora/f1.test.mjs` antes de trocar malhas.
- Copas (E3): `node tools/flora/cli-estilo.mjs` refaz as copas
  (`Folhas_*`, F0 e F1, mesmas sementes) em **cartões de folha** — um
  triângulo maior por folha, base no galho e ponta para fora — com **normais
  esféricas** (metade para fora do tufo, metade para fora da copa, leve viés
  para cima) e grava [`flora_estilo_copas.json`](../../web/public/data/flora_estilo_copas.json),
  a copa da qualidade baixa (`carregarCopasEstilo`). A cena veste a
  geometria compartilhada de cada copa com ela (ou com a T3), sem recriar
  instâncias; no verso do cartão a normal não é invertida (uniforme
  `uCopaEsferica`, sempre 1: a T3 também tem normal esférica).
- Samambaia, rocha e tronco caído (E4): o mesmo comando grava no [`flora_estilo.json`](../../web/public/data/flora_estilo.json)
  **samambaias, rochas e o tronco caído** refeitos (`samambaiaEstilo`,
  `rochaEstilo`, `troncoCaidoEstilo` com `OficinaSuave` em `geometry.mjs`):
  cor **e** normal por vértice. Samambaia: frondes em arco com folíolos de um
  triângulo, escuros no raque e claros na ponta, normais de cúpula (352
  triângulos), em 4 grupos de duas frondes vizinhas
  ([L15](#samambaia-em-frondes-na-passagem-l15-b28)). Rocha: quatro anéis com chanfro antes do topo,
  base escura, topo claro, musgo em parte delas (56). Tronco caído: 8 lados
  com chanfro nas pontas, topo de madeira com anel, tocos quebrados e musgo
  (191). Normais de quina por `suavizar` (`SUAVE`: vinco e peso da faceta).
  A cena troca os atributos da geometria compartilhada por nome quando o
  arquivo chega (`carregarFloraEstilo`). Troncos de árvore e sub-bosque não
  mudam. Teste: `node --test tools/flora/estilo.test.mjs`.
- `flora.json` e `flora_f1.json` são usados pela cena, não exemplos. Malhas
  têm vértices, cores hex e triângulos sem índice; não editar os JSONs à mão.

Na beira dos rios, `planejarFlora` também põe as pedras, seixos e plantas
da margem viva (itens com `margem`, pela linha do rio e não pela célula; ver
o [guia da água](agua.md#rios-orgânicos-hierarquia-e-bordas-a8)).

Os arbustos, as plantas de chão e os cogumelos da F2 (amora, framboesa,
mirtilo, rosa-mosqueta, azevinho, morango silvestre, cenoura-selvagem; boleto,
mata-moscas, ostra) estão na [seção própria](#arbustos-plantas-de-chão-e-cogumelos-item-3-f2).

Beira de mata (R6): a árvore a até 3 u da água se **curva** para ela (L5,
abaixo), com raízes do R2 na frente quando a
beira é parede, e um tronco caído deita da curva de fora para dentro
do rio; o agrião, as folhas boiando e os arbustos do campo são cartões da
grama ([guia da água](agua.md#beira-de-mata-e-resto-da-f3-r6)). Mata ciliar
(R6b): uma faixa de arvoretas de 1,1 a 3,8 u da água, num sorteio próprio
(`chanceCiliar` em `vegetacao.ts`; [guia da água](agua.md#mata-ciliar-arbustos-vazados-e-o-lote-l3-r6b)).

## Porte, troncos caídos e galhos (T1) e a árvore curvada (L5)

Pedido do operador (2026-12-13): o tronco caído lia maior que qualquer árvore
viva. Tudo por regra, provado em várias sementes e janelas
([`t1_porte.test.ts`](../../web/tests/t1_porte.test.ts)).

- **Faixas de porte** ([porte](../../web/src/sim/mapa/porte.ts),
  `porteDaArvore`): cada árvore sorteia muda 0,6 · jovem 0,85 · adulta 1,1 ·
  grande 1,45 · anciã 1,9 (× a altura; ±8% dentro da faixa), com pesos do
  bioma (a floresta tem mais grande e anciã; a serra, mais jovem). A **idade
  do bosque** (ruído de ~28 u) desloca o sorteio: bosques velhos e capoeiras
  novas. A largura cresce com porte^1,15. Arvoreta, salgueiro, macieira,
  cerejeira e pereira param na faixa grande. A árvore média ficou ~15% maior;
  a anciã chega a ~1,9 × a de antes. O porte vale também para a mata simples
  da F6 e para as copas da neve, chuva e partículas (`mundo_chunks`).
- **Tronco das árvores na medida** ([tronco_grosso](../../web/src/sim/tronco_grosso.ts)):
  carvalho e castanheiro (×2), macieira e cerejeira (×1,6) e a mata (×1,5)
  têm o pé do tronco engrossado ao carregar o asset, suave até 85% da base da
  copa; copa, galhos altos e âncoras de fruto não mudam (asset congelado).
- **Pé enterrado (L10, B20)** (`peDaMalha` no mesmo arquivo): a altura do
  pé aberto é medida na malha (onde o corte horizontal estreita a 55% do
  raio no chão: ~0,55 no carvalho, castanheiro, macieira e cerejeira, 0,45
  na mata, 0,6 na tília, 0,35 na bétula; sem pé aberto, 0,16) e a árvore desce metade
  dela (`ENTERRA_PE`) no chão; a base é o menor chão sob a raiz aberta
  (pegada de 0,25 a 0,45 u), então na encosta a raiz de cima entra no chão
  e a de baixo encosta nele. O resumo do Worker leva `peY`/`peR` por tronco.
- **Troncos caídos** ([caidos_malha](../../web/src/sim/caidos_malha.ts), gerados
  no jogo como as raízes): o de antes (`Troncos_caidos`) fica, a 0,62 da
  escala (0,22–0,39 u de diâmetro), e entram três versões: longo com tocos de
  galho e um galho inteiro (5,2 u), arrancado com o prato de raízes e terra
  (4,3 u) e partido em dois com o pedaço oco (4 u); raio de 7 a 18 cm, normal
  por vértice. A escala (0,65–1,15) segue a idade do bosque. Nenhum caído é
  mais grosso que o tronco anciã das espécies da janela.
  Desde o [R6](#árvores-caídas-em-dois-tipos-r6-das-caídas) o arrancado
  antigo perdeu a terra (raízes nuas) e o torrão ficou na recente; o prato
  abaixo é o desenho de antes (`malhasDeCaidos('antes')`, régua dos testes).
  O prato do arrancado é 3D (L10, B21, `pratoDeRaizes`): um bolo de terra e
  raiz em pé, grosso no meio (~0,45 u) e fino na borda (~0,1 u), frente
  abaulada e verso onde o tronco entra, raízes com espessura que saem da
  borda e da frente e se curvam para o chão, e torrões de terra presos
  (463 triângulos). Teste: [`l10_arvores`](../../web/tests/l10_arvores.test.ts).
- **Galhos caídos** (`Galhos_caidos_0..2`): haste seca de 0,8–1,5 u com 2–4
  ramos, 4% das células de floresta e margem; sem sombra.
- **Custo**: cada versão num chunk é um grupo de instância; o chunk usa no
  máximo 2 versões de caído e 1 de galho (`VARIANTES_POR_BLOCO`), e o mundo
  todas. Janela `prepararJanela(96, 144)`: 738 867 → 746 160 triângulos,
  385 → 409 grupos. Árvore maior não custa triângulo (mesma malha instanciada).
- **Árvore curvada (L5, B10)** ([curva_arvore](../../web/src/sim/curva_arvore.ts)):
  a árvore da beira não tomba rígida — a matriz é a da árvore de pé e o
  vertex shader dobra o tronco para a água (`aCurva` = direção local,
  ângulo e encaixe, por instância). Desde o T2b a árvore tem duas metades:
  o tronco curva e volta à vertical no encaixe e a copa fica de pé
  ([abaixo](#árvore-em-duas-metades-e-salgueiro-cheio-t2b)).
  O ângulo máximo é `CURVA_FATOR` 0,5 × a inclinação da R6: medido na árvore
  curvada, 4,0° a 12,0° (B19 do L10: com 1,6 a árvore lia caindo; o 0,35 do
  L10, ~3–8°, subiu no T2b a pedido do operador, já com a copa de pé). No
  pendor máximo a raiz do lado da terra sobe menos que o pé enterrado (L10),
  e o encaixe segue sem quebra (`t2b_tilia_betula`). Vale para casca
  (`cascaArvore`), copa e a sombra (`sombraArvore`; a da copa caduca sem T3 é
  a `sombraCopa`, que some com a mesma queda por árvore do desenho, `uQueda`
  — B9; a perene fica com a `sombraArvore`); o tronco e a copa de cada
  chunk têm geometria própria só para o `aCurva` (os vértices são os da
  compartilhada). `curvarPonto` é a mesma conta em TypeScript, para pôr
  âncoras (frutos) na árvore curvada.

## Árvores caídas em dois tipos (R6 das caídas)

Conceito fechado com o operador em 2026-12-17
([mundo](../conceito/mundo.md#árvores-caídas-contato-e-rio--conceito-fechado-2026-12-17)).
Regra e consultas em [caidas](../../web/src/sim/caidas.ts); malhas em
[caidos_malha](../../web/src/sim/caidos_malha.ts); teste em
[`r6_caidas`](../../web/tests/r6_caidas.test.ts).

- **Dois tipos, pela regra do mapa** (`caidaRecente`, hash da célula): 1
  recente para 3 antigas (`PROPORCAO_RECENTE` 0,25). Não envelhece: cada caída
  nasce de um tipo e fica. As do rio (`troncosNaCurva`) são sempre antigas.
- **Recente** (`Troncos_caidos_recente_0`, 733 tri): tronco de casca fresca
  sem musgo (5,4 u, raio 19→10 cm), três pernadas abertas na ponta e o
  **torrão redesenhado** de pé na ponta da raiz (`torraoRecente`): maior
  (0,68 u), borda rasgada, a cara de baixo de terra escura com veios de raiz
  e a de cima (o chão de antes) verde de musgo, com capim na borda de cima,
  torrões presos, 10 raízes inteiras penduradas e 4 restos grossos.
- **Copa deitada com a folhagem da mata (B49b)** (item `copa_caida` com o
  giro e a escala do tronco, centrada a `RECENTE.centroCopa` × escala;
  malha `Copas_caidas_<forma>@Folhas_<Espécie>_<n>`, `malhaDaCopaCaida`):
  pedido do teste guiado do B49 (2026-12-17, "as folhas não são a mesma
  folhagem da mata"). A copa é a **copa em pé da árvore que caiu** — a da
  árvore mais perto (até 8 u), na variante que ela usaria naquela célula;
  sem árvore perto, a mata, o salgueiro ou a conífera pela forma — na
  qualidade do jogo (T3 do atlas na alta e na média, a do estilo na baixa),
  **deitada** ([copa_deitada](../../web/src/sim/copa_deitada.ts)): a altura
  vira o comprimento ao longo do tronco, o lado vira a altura, espremida
  entre 0,28 e 1,3 u (`COPA_DEITADA`: o miolo acima do `TOPO_DO_CAPIM`
  0,4 u), a escala horizontal entre 0,45 e 0,9 para caber na medida da
  copa deitada; atlas, billboard (do tamanho do da mata), cor e sorteio da
  queda intactos; normal pela inversa transposta. **Salgueiro**: a cortina
  pende do galho deitado até o capim e escorre em leque; o pêndulo sai.
  **Conífera**: a perene (sem queda). Material `copa-deitada(-t3)`
  ([copa_caida_view](../../web/src/copa_caida_view.ts)): a mesma cadeia das
  copas em pé (folhagem da estação, normal esférica, atlas, tom, mediump),
  **sem a dobra do vento do B50** (a caída não balança), sem curva, sem
  pêndulo, sem pré-passe e sem sombra; a **passagem** da grama abre a beira
  e o pé quando o animal passa. O desenho do R6 (cartões de cor, `corFraca`,
  material `copa-caida`) fica só para o asset sem a copa da espécie.
  Custo (SwiftShader, semente 42, mesmo quadro): a copa vai de 244 → 776–3370
  tri na folhosa (com o cartão ajustado do AC7b) e 204 → 7534 no salgueiro;
  o quadro +2,6 mil tri (548 704 → 551 308) com 3 copas na tela e +7,3 mil
  (553 737 → 561 067) com o salgueiro; chamadas iguais (254 e 309). Teste
  em [`b49b_copa_deitada`](../../web/tests/b49b_copa_deitada.test.ts).
- **Antiga**: só o tronco, raízes **sem torrão**. O arrancado (`_2`) tem a
  raizeira nua (`raizeiraNua`: 8 inteiras secas, longas, e 5 restos); o
  longo (`_1`) ganha 6 restos grossos no pé. O partido (`_3`) e o congelado
  ficam como eram (nem toda raizeira leva torrão).
- **Raízes** (`MEDIDA_RAIZ`): os restos curtos ficaram grossos (6,5–9 cm de
  raio, 0,16–0,3 u, ponta quebrada clara; antes 4–7 cm); as inteiras, longas
  (0,8–1,35 u; antes até 0,55) e numerosas; caem com a gravidade e correm
  rente ao chão.
- **Para que serve** (`FormaCaida`, por chunk em `FloraChunk.caidas` e na
  janela em `cena.caidas()`):
  - **abrigo** (`abrigoDeCaidas`): 1 no meio da copa deitada (≥ 0,5 em ~70%
    dela), 0,6 encostada no tronco (até 35 cm além do raio). O `main` soma à
    copa das árvores em `abrigoEm`: vale para o abrigo do sono e do frio
    (E3b), a procura de abrigo do instinto e a "escondida" da microfauna (E3d);
  - **ponte** (`ponteDeCaidas`): em cima do eixo, com água embaixo ou o chão
    mais de 2 × raio + 15 cm abaixo do topo (vala), o corpo anda no topo do
    tronco e a água não conta (não nada nem vadeia); como ela sobe e desce
    é do contato ([B44b](criatura.md#contato-e-pulo-automático-r7));
  - **comida**: o cogumelo-ostra segue (também na recente); a casca do
    tronco antigo é o habitat `tronco` da microfauna (insetos);
  - **obstáculo**: só a forma (eixo, `raio`, `altura`) — o contato é do R7.
- **Densidade (B49)**: os números moram em [`dados/caidas.json`](../../dados/caidas.json)
  (`CAIDAS_DADOS`): caída do chão 0,002 por célula × a densidade do
  sub-bosque (era 0,006), tronco do rio `TRONCO_PROB` 0,3 (era 0,7) e a
  **ponte como raridade**: a caída do chão que deitaria sobre água ou vala
  (`caidaSeriaPonte`, a regra de `ponteDeCaidas` nos pontos que
  `marcarPontes` lê) só fica em 20% das células (`ponteFica`). Semente 42,
  3×3 janelas em volta do início (0,058 km²): caídas no chão 133 → 41 (2309 →
  712/km²), troncos no rio 24 → 9 (417 → 156/km²), pontes 42 → 11 (729 →
  191/km²; a água pela linha d'água fixa, `aguaComBordaEm`). Teste em
  [`b49_caidas_densidade`](../../web/tests/b49_caidas_densidade.test.ts).
- **Busca além da janela (B49)**: sem nenhuma do tipo na janela, LEVAR À
  CAÍDA RECENTE / ANTIGA / À PONTE leva ao candidato mais perto pela regra do
  mapa (`caidaProvavel`: a célula sorteada para caída, do tipo, no seco; a
  ponte, o tronco do rio; até 400 u) e diz FORA DA JANELA — APERTE DE NOVO; a
  janela segue o animal e o segundo toque acha a caída de fato.
- **Custo** (janela 96,144, flora.json, antes do B49): 816 830 → 821 058 tri, 415 → 420
  grupos. A recente é uma versão à parte (no máximo 1 por chunk, além das 2
  antigas) e a copa, 1 grupo, sem sombra.
- **Testar** (fixo desde o R19): ⚙ › TELEPORTE › LUGARES: **LEVAR À CAÍDA
  RECENTE / ANTIGA**.

## Vento e passagem na taboa, samambaia e sub-bosque (L13, B24)

Pedido do operador (2026-12-14): as malhas baixas da flora balançam e abrem
na passagem do animal como os cartões da beira do
[V1](agua.md#vento-e-passagem-na-vegetação-alta-v1-lote-l8-b16). Em
[flora_vento](../../web/src/flora_vento.ts), com as mesmas contas puras
([vento_porte](../../web/src/sim/vento_porte.ts),
[passagem](../../web/src/sim/passagem.ts)).

- **Um material por forma** (`makePlantaMaterial`): taboa (`beira`),
  samambaia e planta do sub-bosque deixam o material de folha comum
  (`makeLeafMaterial`, vaivém fixo) e ganham cada uma o seu. Não há chamada
  de desenho a mais, porque cada malha já era um `InstancedMesh`: são só três
  programas no lugar de um. Rocha e caído não mudam (casca); copa, tronco
  e frutos não abrem na passagem e leem a brisa rígidos desde o
  [V3b](agua.md#copas-na-lei-da-altura-v3b).
- **Vento por porte** (`PORTES.taboa` 0,17 / teto 0,34; `samambaia` 0,2 /
  0,16; `sub_bosque` 0,09 / 0,12): brisa, cristas da rajada e tremor, a ponta
  anda `flexivel` × a altura da planta no mundo (a altura da malha × a escala
  da instância).
- **Passagem**: cada vértice consulta as amostras da passada no próprio ponto
  (dobra por contato), abre para fora e volta em ~1 s, sem trilho. Abertura
  (`FORMAS_FLORA`): taboa 0,3 u; a samambaia do estilo
  gira em frondes desde o [L15](#samambaia-em-frondes-na-passagem-l15-b28)
  (0,26 u fica só para a histórica, sem grupos) e o sub-bosque em hastes
  desde o [V3b](#sub-bosque-em-hastes-na-passagem-v3b) (0,16 u fica para
  malha sem grupos). Os
  uniformes são os mesmos da grama (`mundo_chunks` passa os da grama; o
  `main` os enche a cada quadro).
- **Peso do vértice** (`pesoDoVertice`): (o maior entre a fração da altura
  e a fração do raio da malha)^1,5. Assim a taboa dobra pela altura, a fronde
  deitada da samambaia pela distância ao centro, e o pé fica preso. As
  medidas (taboa 1,65 × 0,68 u; samambaia 0,7 × 1,25; sub-bosque
  1,05 × 0,68) são conferidas contra as malhas no teste.
- A volta ao espaço local projeta nas colunas da matriz (a instância só gira
  em Y e escala), sem `inverse()` por vértice.

Custo (render por software, build local, semente 42, junto da lagoa em
153,206 com uma passada viva, mediana de 20 quadros, A/B alternado): antes
2 283 e 2 116 ms, depois 2 244 e 2 245 ms (dentro do ruído); 714 282
triângulos e 326 draw calls nos dois. Teste:
[`flora_vento_l13.test.ts`](../../web/tests/flora_vento_l13.test.ts). Não
verificado: o balanço em movimento e o FPS no aparelho.

## Plantas baixas no sopro do pulo, contínuas (B50f)

Pedido do operador (2026-12-18): "as plantas menores estão sendo afetadas
pelo vento do pulo de forma instantânea [...] mais orgânicas e fluidas como
as árvores [...] são mais leves, como folhas, então seu movimento é mais
rápido que as árvores, mas deve ser mais contínuo". Vale para todas as
plantas baixas: grama (cerda, lâmina, cartão), beira (capim, junco,
ciperácea, moita da beira e da mata), flora (samambaia, sub-bosque, moitas
F2, taboa), flores da grama e rasteira do cenário vivo.

- **A causa:** a ponta (`soproPonta`) lia a crista do
  [B38](../../web/src/sim/sopro.ts) (`soproEm`), uma gaussiana que corre a
  partir da linha do bote. Perto da linha ela já nascia em cima da planta (no
  1º quadro, meio caminho do máximo: o tranco); a idade apagava a onda
  inteira em 1,7 s por cima do balanço; e o `uSopro` tem uma vaga, então o
  pulo novo fazia a planta voltar de uma vez (o B50e só tratou as árvores).
- **Onda e mola** ([sopro_baixo](../../web/src/sim/sopro_baixo.ts),
  `curvaBaixa`): a onda anda a 3,2 m/s; quando chega ao ponto, a planta dobra
  em meia onda até o máximo em 0,22 s (sai e chega parada) e volta por uma
  mola (período 0,55 s, amortecimento 0,28) que começa no próprio pico:
  passa ~40 % do outro lado, ~16 %, ~6 % e assenta em ~1,5 s; um apagar
  suave (1,4–1,9 s) zera o resto. As quedas por distância e por chegada são
  as do B38, fixas por ponto. O tronco da árvore chega ao pico em ~1,2 s: a
  planta baixa é ~5× mais rápida.
- **Sopros somam** (`SoprosBaixos`, a regra do `herdar` do B50e): o sopro
  de agora e os que perderam a vaga do `uSopro` vão ao `uSoproBaixo` (5
  vagas, 2 `vec4` cada, os vivos primeiro); cada curva sai parada, então a
  soma é contínua em posição e velocidade. Com pulos a cada ~0,3 s (mais de
  4 vivos), o mais velho sai apagando em 0,3 s na vaga de reserva. O teto
  da ponta ficou macio (`tetoBaixo`: linear até 75 % do teto, depois encosta
  sem quina). A flor e a rasteira (`soproFlor`, [flor_vento](../../web/src/sim/flor_vento.ts))
  usam a mesma conta (antes, a mola do B41 com só o sopro mais novo).
- **Uniforme:** `UNIFORME_SOPRO_BAIXO` em [flora_vento](../../web/src/flora_vento.ts),
  o mesmo objeto na grama, na flora e na rasteira; o `main` chama
  `SOPROS_BAIXOS_JOGO.passo` depois do `dadosDoSopro`. Árvores, copas,
  cortinas e vento visível não mudam (seguem no `uSopro` e no campo do B50c).

Custo: a curva depende da chegada em cada ponto, então fica no vértice; a CPU
só envelhece e empacota os sopros (< 1 µs por quadro, medido em Node). Sem
sopro, o laço para no 1º teste de uniforme, como antes. Por sopro vivo, a
conta (distância à linha + `cos` ou `exp`·`sin`) medida em JS custa ~0,74×
a crista de antes; com 5 vivos (pulos a cada 0,4 s), ~3,7×, só enquanto
eles vivem (um pulo isolado: ≤ 3,6 s). +10 `vec4` de uniforme no vértice.
Teste: [`b50f_plantas_baixas.test.ts`](../../web/tests/b50f_plantas_baixas.test.ts)
(curva, GLSL traduzido = TS, atraso pela distância, 2, 4 e 6 pulos sem degrau
de posição nem de velocidade, assenta, uniformes ligados). Teste guiado
`b50f_plantas_baixas`. Não verificado: o movimento no aparelho (S24) e o
FPS com pulos seguidos.

## Samambaia em frondes na passagem (L15, B28)

Pedido do operador (2026-12-14): a samambaia grande abria como uma lupa
passando por cima (cada vértice empurrado no próprio ponto). Agora as 8
frondes da malha do estilo formam **4 grupos de duas vizinhas** e cada grupo
**gira inteiro pela base**, sem deformar. Regra pura em
[`sim/fronde`](../../web/src/sim/fronde.ts) (o shader é gerado dela); o
vento por porte (`ventoPorte`, regra do V2/V2b; resposta pela altura no
[V2c](agua.md#resposta-à-brisa-pela-altura-v2c)) soma depois do giro.

- **Malha**: `samambaiaEstilo` grava, além da geometria de antes (idêntica),
  `fr` (o grupo de cada triângulo), `frondes` (o centro M de cada grupo,
  relativo ao pivô) e `pivo` (0; 0,06; 0 — a base comum das frondes). O jogo
  vira isso no atributo `aFronde` (vec4: M e o y do pivô; `atributoFronde`
  em `flora_vento`), trocado junto com posição, cor e normal quando o estilo
  chega. A samambaia histórica do `flora.json` leva zeros e fica com a dobra
  por vértice do L13.
- **Giro**: a passada é consultada em dois pontos do eixo do grupo
  (`FRONDE_AMOSTRAS` 0,6 e 1,6 × M). A parte do empurrão **de lado** vira o
  grupo em torno da vertical, para longe do animal, e balança de volta com a
  mola; a parte **ao longo do eixo** deita o grupo para fora (sempre para
  baixo: o animal em cima da fronde a aperta contra o chão, e as amostras dos
  dois lados dele não se anulam). O ângulo vai até `FRONDE_GIRO` 0,6 rad
  (~34°) e some com a vida da passada (1,6 s), sem trilho.
- **Rígido no mundo**: o giro (Rodrigues) é feito no mundo e o deslocamento
  volta ao local projetado nas colunas da instância, então vale com qualquer
  giro em Y e escala, inclusive não uniforme.

Custo: os mesmos 352 triângulos, nenhuma instância nem draw call a mais;
grupos 0 → 4; um vec4 por vértice a mais (1 056 vértices × 16 B ≈ 17 KB por
malha, 3 malhas); `flora_estilo.json` 2 050 289 → 2 052 758 B. Por vértice da
samambaia, a dobra (1 consulta à passada) dá lugar a 2 consultas do grupo e
um Rodrigues — o laço das amostras só roda perto do animal. Teste:
[`fronde_l15.test.ts`](../../web/tests/fronde_l15.test.ts) (4 grupos de
2 frondes vizinhas com o centro certo; o atributo; rígido — distância ao pivô
e entre vértices — em 3 malhas × 4 janelas/giros/escalas × posições do
animal; abre para longe e só o grupo tocado; o animal em cima deita a
fronde; volta ao repouso; o shader). Conferido no navegador (SwiftShader):
as 62 malhas de samambaia da semente 42 levam os grupos e o programa
compila. Não verificado: a abertura em movimento e o FPS no aparelho.

## Sub-bosque em hastes na passagem (V3b)

Pedido do operador (2026-12-14): "a outra planta de mesmo porte pode ser
aplicada ao mesmo método da samambaia". É a planta do sub-bosque
(`Sub_bosque_*`, 1,0–1,08 × 0,68 u, ao lado da samambaia de 0,7 × 1,25 u —
conferido nas malhas). Antes ela dobrava por vértice (L13); agora abre como a
[samambaia do L15](#samambaia-em-frondes-na-passagem-l15-b28): grupos rígidos
que giram pela base, sem trilho, e voltam com a mola da passada.

- **Malha** (`hastesDoSubBosque` em `tools/flora/geometry.mjs`): a planta são
  7 hastes de pé (`SUB_BOSQUE_HASTES`), cada uma com duas folhas, todas do
  mesmo pé (`SUB_BOSQUE_PIVO` 0, 0, 0). Cada haste com as folhas é um grupo
  (17 triângulos). O gerador (`sub_bosque`) grava `fr`, `frondes` (o centro
  de cada haste) e `pivo`, como a `samambaiaEstilo`; o `cli.mjs --pack` aplica
  a mesma regra às malhas históricas do `flora.json`, que vêm do mesmo
  gerador e na mesma ordem — a geometria não muda. O jogo lê isso no
  `aFronde` (`comFrondes` inclui `Sub_bosque_`).
- **Giro, ajustado à forma** ([`sim/fronde`](../../web/src/sim/fronde.ts),
  `giroDaFronde(…, dePe)` e `frondeGiroDePe` no shader): a fronde deitada da
  samambaia gira em torno da vertical e deita sempre para fora; a haste de pé
  **tomba no rumo do empurrão** somado nas duas amostras do eixo, `w = up ×
  Σp × FRONDE_GIRO` (até 0,6 rad). Ao lado do animal a haste tocada tomba
  para longe dele (mesmo quando ele vem por fora: tomba por cima do pé); com
  o animal em cima, cada haste recebe o empurrão para fora do lado dela e a
  touceira se abre deitada em volta dele. O vento por porte soma depois.

Custo: os mesmos 119 triângulos por malha, nenhuma instância nem chamada de
desenho a mais; um vec4 por vértice (357 × 16 B ≈ 5,7 KB por malha, 3
malhas); `flora.json` 2 988 691 → 2 989 973 B. Por vértice, 2 consultas à
passada no lugar de 1 (o laço das amostras só roda perto do animal). Teste:
[`v3b_copa_subbosque.test.ts`](../../web/tests/v3b_copa_subbosque.test.ts)
(7 hastes de pé com o pivô no pé, o pack é a regra; rígido — distância ao
pivô e entre vértices — em 3 malhas × 3 janelas/giros/escalas × 4 posições
do animal; tomba para longe; o animal em cima abre a touceira; volta ao
repouso; o shader). Não verificado: a abertura em movimento e o FPS no
aparelho.

## Frutos nas árvores (item 2, F1)

As seis F1 dão fruto nas âncoras da malha (`meta.ancoras` do
`flora_f1.json`): maçã, cereja, bolota, castanha (ouriço), pera e pinha.
Tudo por regra, provado em várias sementes e janelas e nas quatro estações
([`frutos_f1.test.ts`](../../web/tests/frutos_f1.test.ts)).

- **Camada de fruto** ([frutos](../../web/src/sim/frutos.ts), pura): a
  *fenologia* (`estadoDoFruto`) diz, pela fração do ano e pelo sorteio de cada
  fruto, se ele é flor, verde, maduro, está no chão ou não existe, com tamanho
  e cor; o *lugar* (`pontosDoFruto`) faz de cada âncora um cacho de
  `por_ancora` frutos pendendo da ponta do galho, passado pela curva da
  árvore da beira (`curvarPonto`), pelo porte, pelo giro e pela posição — a
  conta da instância da copa — e sorteia onde ele cai (até 0,45 u em volta;
  na água ele some); `preencherFrutos` escreve só os visíveis. O F2 reusa as
  três partes com fenologia e âncoras próprias.
- **Calendário** ([frutos.json](../../dados/frutos.json)): datas em fração
  do ano dentro das estações de flor e fruto do `flora_especies.json`. Cada
  fruto tem atraso próprio (±3–4% do ano), então a árvore floresce e
  amadurece aos poucos; parte das flores não vinga (`pega`), e do maduro uma
  parte cai (`cai`) e o resto some na árvore. No chão escurece e encolhe até
  sumir (`chao_ate`). Nas caducas a árvore fica vazia no inverno; a pinha
  segura até o inverno e fica no chão até o começo da primavera. As datas
  dentro da estação e os tamanhos são valores plausíveis (raio 4,5–8,5 cm do
  mundo, exagerado para ler na tela), a calibrar no aparelho.
- **Desenho** ([frutos_view](../../web/src/frutos_view.ts)): uma
  `InstancedMesh` por chunk (icosaedro de 20 triângulos, cor por instância,
  sem sombra), montada com a flora do chunk (o Worker leva as âncoras no
  `ResumoFlora` e devolve os frutos no `FloraTipada`). A cada 1/8 de dia de
  jogo o laço reescreve só os visíveis; sem fruto visível a instância some
  (sem chamada de desenho). O fruto no galho balança com a copa da árvore
  (a mesma conta rígida da copa); o do chão fica parado.
- **Transparência da câmera (CAM1):** o fruto no galho de uma árvore
  (`naCopa`: toda espécie que não é moita F2 nem cogumelo — inclui conífera e
  tília) some junto com a copa quando o animal passa atrás: o material do
  fruto leva o cone de [`oclusao_view`](../../web/src/oclusao_view.ts) (tipo
  `fruto`), medido no centro da instância e multiplicado por `aOclusaoFruto`
  (1 no galho, 0 no chão, caindo, na moita e no cogumelo; `buf.oclusoes` de
  `preencherFrutos`). O dither é o das folhas em volta. Antes o fruto não
  tinha oclusão e ficava solto no ar na copa transparente
  ([teste](../../web/tests/cam1_frutos_oclusao.test.ts)).
- **Custo** (janela `(42, 96, 144)`, 25 chunks): até ~2 900 frutos
  visíveis no pico (fim da primavera) = +58 mil triângulos (706 → 764 mil,
  abaixo dos 800 mil da flora) e até +23 chamadas de desenho (437 → 460);
  no inverno, quase nada.
- **E3c** ([criatura](criatura.md#frutos-em-destaque-e-derrubar-e3c)):
  as árvores de fruto comível (`arvore` no `frutos.json`) ficam com cerca de
  metade dos frutos; o maduro comível tem destaque (`aDestaque`, saturação e
  contorno no material); o comível no chão fica bom 2–3 dias, 1 dia podre
  (fase `podre`) e some, em vez de esperar o `chao_ate` (que segue valendo
  para a pinha e a semente da tília).
- **Testar**: ⚙ → TEMPO E CLIMA → CLIMA pula de estação (LIMPO = primavera,
  ENSOLARADO = verão, NUBLADO = outono, NEBLINA = inverno); o ACELERADOR
  (até 1000×) passa o ano em ~2 min 41 s. `tools/captura.sh --estacao N`
  faz o mesmo na captura.

## Espécies do ecossistema temperado (T2)

Decisão do operador (2026-12-14): o ecossistema é temperado. Teste:
[`t2_especies.test.ts`](../../web/tests/t2_especies.test.ts) (várias
sementes e janelas).

- **Salgueiro no lugar da palmeira** (F0, `salgueiro` em `geometry.mjs`):
  fuste curto e grosso com raiz aberta, 3–4 pernadas, arcos de galho que
  sobem e descem em "fonte" e cortinas de raminhos pendentes até perto do
  chão, folha estreita verde-amarelada; caduco (copa comum, cai no
  inverno). 819 + 6 328 triângulos no `flora.json` (1 672 na copa de
  cartões do estilo; cortinas e pêndulo no [T2b](#árvore-em-duas-metades-e-salgueiro-cheio-t2b)). Nasce na **frente da faixa ciliar** (R6b): a árvore dela a até
  `SALGUEIRO_ATE` (2,3 u) da água é salgueiro, a de trás segue arvoreta —
  mesmo sorteio e densidade; como fica a menos de 3 u, curva para a água
  (L5) e enterra o pé (L10). No mapa antigo (`natureza.ts`) ele toma a
  margem do rio que era da palmeira. Escala 0,6 (~5 u), faixa máxima grande.
- **Pereira no lugar do butiá** (F1): mesmo nicho (margem 0,38, campo
  0,22), mesma estação de fruto (`verao_outono`), comida `pera`
  comestível. Escolhida entre pereira, ameixeira e nogueira porque a pereira
  brava vive em beira de mata ciliar e em campo aberto (o papel do butiá),
  tem copa alta e estreita que não se confunde com a macieira, e a pereira
  aguenta frio (serve à faixa temperada fria do GL3); a ameixeira repetiria
  a cerejeira (mesmo gênero e calendário) e a nogueira é árvore de mata
  grande. Latifólia de copa 1,9 e 6,5–8,5 u de malha, escala 0,7 (~4,9 u),
  tronco engrossado ×1,6. Fruto `pera` (`PROPORCAO.pera`, alongado): flor
  branca no começo da primavera, madura no fim do verão (0,43), cai até o
  começo do outono (`dados/frutos.json`).
- **Copa sem funil** (latifólias: carvalho, macieira, cerejeira,
  castanheiro, pereira): a árvore em "funil de galhos com folha só por fora"
  era a latifólia da F1 (as capturas do T2 mostram; o butiá era um
  guarda-chuva de palma). Cada galho ganha um tufo no meio, dentro da copa,
  e o topo ganha 2–3 tufos; os raminhos de fora passam de 24 para 16
  folhas, então o total de triângulos não muda. O miolo (40% do raio) passou
  de ~20–27% para ~40–46% das folhas. As âncoras de fruto seguem na ponta
  do raminho do meio.
- **Custo** (flora de 4 janelas, perfil F1, copas de cartões): 42/96,144
  343 → 360 mil triângulos e 437 → 445 grupos; 42/0,0 53 → 56 mil, 103 →
  109; 7/48,48 186 → 188 mil, 303 → 305; 1234/-64,32 278 → 284 mil, 310 →
  316. O número de árvores por janela é o mesmo.

## Árvore em duas metades e salgueiro cheio (T2b)

Pedido do operador (2026-12-14), ajuste do T2. Teste:
[`t2b_arvore.test.ts`](../../web/tests/t2b_arvore.test.ts) (várias sementes
e janelas) e o da oficina (`node --test tools/flora/flora.test.mjs`).

- **Duas metades** ([curva_arvore](../../web/src/sim/curva_arvore.ts)): a
  árvore da beira (L5) não inclina inteira. O **tronco** sai com 30% do
  ângulo, chega ao máximo em `CURVA_SOBE` (55%) do encaixe e volta à
  vertical no **encaixe** (dois arcos, tangente contínua: sem quebra); acima
  dele os galhos altos só se deslocam, de pé. A **copa** só translada pelo
  deslocamento do eixo no encaixe (`aCurva` com o encaixe negativo):
  fica sempre alinhada à gravidade, e as folhas não "caem" de lado. Vale
  para casca, copa, sombra e frutos (`curvarPonto`, a mesma conta).
- **Encaixe** (`encaixeDaMalha` em
  [tronco_grosso](../../web/src/sim/tronco_grosso.ts), `encY` no resumo do
  Worker): o maior entre o fim do fuste — a primeira altura acima do pé em
  que o corte do tronco abre 1,4 × o mais estreito abaixo — e a base da
  copa. Medido: mata ~3,9, tília 3,6–3,7, bétula 5,8, carvalho 3,8–3,9, macieira
  1,9–2,0, salgueiro 3,2 (as cortinas descem abaixo dele e só transladam),
  conífera 1,4.
- **Árvore simples** (`world_gen`, quando o asset falha): o tronco
  inclinado do mapa antigo segue inclinado; as massas da copa encaixam no
  topo dele, de pé.
- **Salgueiro cheio** (`salgueiro` em `geometry.mjs`): as cortinas
  nascem **no** arco do galho (`aoLongo`; antes na corda entre dois pontos
  dele, com desvio de lado, soltas no ar), 5 por arco com um raminho
  visível (fita de 2 triângulos) e 20 folhas presas nele; 12 pares de folha
  ao longo de cada arco e 8 na metade de cima de cada pernada, no lugar dos
  tufos soltos. Folha mais estreita. Copa do estilo 810 → 1 672 cartões;
  tronco + copa (2 491) segue abaixo da mata. A oficina prova que todo
  raminho nasce num galho e toda folha toca um galho ou raminho.
- **Pêndulo das cortinas** ([pendulo](../../web/src/sim/pendulo.ts),
  [pendulo_view](../../web/src/pendulo_view.ts)): a oficina grava por
  vértice da cortina a queda abaixo do galho, o comprimento e a fase (`p` da
  malha → atributo `aPendulo`). A copa do salgueiro tem material próprio
  (`copaSalgueiro`: a copa comum mais o pêndulo; o salgueiro já era um
  grupo próprio, então nenhuma chamada de desenho a mais). A ponta anda
  `PORTE_CORTINA.flexivel` × o comprimento × o vento por porte do V1/V2
  (o **sopro de brisa** e a **rajada no ponto** — os mesmos que deitam a
  grama, V2b —, vento forte e tremor; fora de um sopro a cortina fica quase
  parada, como a grama), até o teto, com ritmo de pêndulo (÷ √comprimento),
  e cada ponto anda em proporção à queda e sobe no arco. Num sopro a
  cortina anda várias vezes o tremor da copa. Desde o V2c a resposta ao
  sopro é o pêndulo amortecido pela altura
  ([guia do vento](agua.md#resposta-à-brisa-pela-altura-v2c)); a cortina
  usa o `ventoPorte` de 3 argumentos, com a altura tirada do ritmo
  (`(1,5 / ritmo)²`), então cortina longa balança mais e mais devagar.
  **AC12** (operador, 2026-12-17: as cortinas reagiam pouco): por cima da
  inclinação, a ponta **vai e volta sempre** (`vaivemDaCortina`) no ritmo
  do pêndulo, com amplitude `0,045 + 0,16 × vento` do comprimento, em que
  o vento é a rajada no ponto + a parte forte do fundo + 0,6 × o sopro do
  bote (teto 1,8); com vento entra um segundo harmônico mais rápido. Na
  brisa é curto e lento; na rajada e no sopro, largo. Cada mecha tem a
  fase dela (atraso entre as mechas). O **sopro do bote** empurra a mecha
  para fora da linha do bote (o rumo da onda, não o do vento), com a onda
  do B38 (crista e volta) atrasada 0,05–0,35 s por mecha
  (`soproNaCortina`, `pendSopro` no shader). O deslocamento todo fica no
  teto de 0,8 u (a folga do recorte). Testes em
  [`ac12_vento_visivel.test.ts`](../../web/tests/ac12_vento_visivel.test.ts).
- **Custo** (plano da flora da janela inteira, perfil F1, copas de cartões;
  outra medida que a do T2, que contava por chunk): 42/96,144 1 772 651 →
  1 836 439 triângulos (74 salgueiros); 42/0,0 195 016 → 208 808; 7/48,48
  776 937 → 799 349; 1234/-64,32 1 437 031 → 1 464 615. Grupos (malhas
  distintas) iguais: 52, 44, 51, 55. A curva não custa triângulo.

### Tília e bétula (resto do T2b)

Decisão do operador (2026-12-14): a figueira vira **tília** e a emergente
vira **bétula** — mesmo papel, nicho, sorteio e densidade (os pesos de
`ESPECIES_POR_BIOMA`, a base das F1 e o mapa antigo só trocaram o nome; o
número de árvores por janela é o mesmo). Teste:
[`t2b_tilia_betula.test.ts`](../../web/tests/t2b_tilia_betula.test.ts)
(várias sementes e janelas) e o da oficina.

- **Tília** (`tilia` em `geometry.mjs`, `Tilia_0/1`): fuste curto e
  grosso com raiz aberta, 4–5 pernadas íngremes que abrem em 4 galhos até a
  casca de uma **copa larga em domo** (raio ~4,5 u da malha, a borda desce
  abaixo do meio), tufos na casca, no meio dos galhos e em volta do líder
  (o miolo não fica vazio). Malha de ~9,8 u, escala 0,49 (~4,8 u, a altura
  da figueira). 843 triângulos de tronco e 744 cartões de copa (folha
  larga; menos e maiores que os 1 006 da figueira). Encaixe 3,6–3,7 (a
  base da copa), pé 0,6.
- **Flor de verão** (camada de fruto, sem comida nova): as pontas de galho
  da tília (11–13) são âncoras gravadas no `meta.ancoras` do `flora.json`
  (`ancorasF0` em `cli.mjs`); o jogo as leva à casca da copa
  (`carregarFloraDetalhada`) e as soma às da F1. O calendário
  ([frutos.json](../../dados/frutos.json), `tilia`): cachos creme-amarelos
  de 0,26 a 0,36 do ano (verão), semente com bráctea verde que fica parda no
  começo do outono e cai; nada no inverno. A semente não é comida (não há
  registro dela no `flora_especies.json`).
- **Bétula** (`betula`, `Betula_0`): tronco alto (~14,5 u da malha, escala
  0,604, ~8,8 u como a emergente) e fino (raio 0,17–0,2), **casca branca**
  com faixas escuras sorteadas e o pé escuro; 12 galhos finos do 40% da
  altura ao topo, que sobem e arqueiam, cada um com 3 raminhos pendentes
  (fitas de 2 triângulos) de folha pequena e clara; copa estreita e oval
  (mais de 2,5 × mais alta que larga). 684 triângulos de tronco e 396
  cartões. Encaixe 5,8 (o primeiro galho). Serve às faixas frias do GL3.
- **Árvore simples** (`world_gen`): a tília é um domo largo e baixo; a
  bétula, tronco claro e fino com a copa oval no alto.
- **Custo** (a mesma medida do T2b: plano da janela inteira, perfil F1,
  copas de cartões): 42/96,144 1 836 439 → 1 839 143 triângulos; 42/0,0
  208 808 → 207 288; 7/48,48 799 349 → 795 899; 1234/-64,32 1 464 615 →
  1 465 721. Grupos iguais: 52, 44, 51, 55. Com o `flora.json` antigo
  (orçamentos dos testes): janela 42 do jogo 781 861 → 758 725 (teto 800
  mil); R6 96,144 838 470 → 816 910 (teto 870 mil). Pontos de flor/fruto:
  +44–52 por tília (42/96,144: 24 101 → 26 301), visíveis só do verão ao
  começo do outono.

## Arbustos, plantas de chão e cogumelos (item 3, F2)

Decisões do operador (2026-12-14): a F2 **soma** ao que existe (o
sub-bosque, a samambaia e os arbustos de cartão da beira não mudam); os
cogumelos seguem só o calendário (outono); entram boleto, mata-moscas e
ostra; a cenoura-selvagem entra sem a cicuta. Teste:
[`f2_arbustos.test.ts`](../../web/tests/f2_arbustos.test.ts) (várias
sementes e janelas, estações, tóxicos, cogumelos, material).

- **Espécies** ([`flora_especies.json`](../../dados/flora_especies.json),
  chaves `f2` e `cogumelos`): nicho por bioma, colônia, faixa de escala,
  forma (material), sombra, comida e as faixas do GL3 (só dado por ora).
  Regra pura em [`sim/flora_f2`](../../web/src/sim/flora_f2.ts); o plano
  (`planejarFlora`) põe as moitas depois do sub-bosque (item `arbusto`).

  | espécie | nicho | porte | flor → fruto (fração do ano) | comida |
  |---|---|---|---|---|
  | amora | beira, campo, pouco na mata | varas em arco que voltam ao chão, ~1,1 × 1,3 u | branca .28–.36 → verde-vermelha → preta .44, até .60 | comestível |
  | framboesa | mata, serra baixa, campo | varas eretas ~1,3 u | branca .14–.24 → vermelha .30–.43 | comestível |
  | mirtilo | serra (tapete; vale acima da linha de árvore), mata | moita de ~0,4 u | rosada .07–.17 → azul-escura .31–.46 | comestível |
  | rosa-mosqueta | campo, beira | varas em arco ~1,5 u | rosa .14–.23 → laranja-vermelha .52, no galho até .95 | comestível |
  | azevinho | mata | cone perene ~1,8 u (sem a cor do outono) | branca .05–.14 → vermelha .55, segura até a primavera | **tóxico** |
  | morango silvestre | campo, beira, pouco na mata | roseta de ~0,16 u | branca .04–.14 → vermelho .20–.34, pende quase no chão | comestível |
  | cenoura-selvagem | campo, beira | 3–4 hastes de ~0,9 u | umbela branca .27–.45 → seca e marrom até .70 | a **raiz** (cavar) |
  | boleto | chão em volta de carvalho, castanheiro e conífera | chapéu marrom largo | botão .47 → aberto .52, murcha até .67 | comestível |
  | mata-moscas | em volta de conífera e bétula | chapéu vermelho alto | botão .49 → aberto .54, murcha até .69 | **tóxico** |
  | ostra | na casca do tronco caído | prateleira creme | .54 → .60, até .84 (começo do inverno) | comestível |

  Faixas do GL3: mirtilo até a tundra; framboesa, rosa-mosqueta, morango,
  boleto e mata-moscas até a boreal; o resto na temperada.
- **Teto por chunk** (`especiesDoBloco`): cada bloco de 16 u (o chunk)
  sorteia no máximo `MAX_F2_POR_BLOCO` = 2 espécies de moita, com peso pela
  soma do nicho nos biomas de cinco pontos do bloco. Espécie nova num chunk
  é um grupo de instância (e outro na sombra); o teto segura o custo e faz
  as moitas aparecerem em manchas.
- **Colônia e nicho** (`coloniaEm`, `chanceF2`): dentro do bloco, a espécie
  só nasce onde o ruído de `colonia.escala` u (6–12) passa do limiar; ali a
  chance por célula é `nicho[bioma]` × 2,5. Um item por célula, fora da
  célula de árvore, das clareiras, das crateras e a mais de 0,4 u da água.
- **Cogumelos** (`tufosDeCogumelo`, `cogumelosDoCaido`): cada árvore das
  espécies de `perto` tem 35% de chance de um tufo (boleto 2–4, mata-moscas
  1–3) a 0,9–1,8 u do tronco, no chão seco (a mais de 0,6 u da água); cada
  tronco caído do chão da mata, 60% de 3–6 ostras nas âncoras do flanco
  (`ancorasDoCaido`: vértices de normal de lado, um por faixa do
  comprimento, alternando os lados). Nascem e murcham no lugar, sem vento.
- **Malhas** (oficina, `GERADORES_F2` em
  [`geometry.mjs`](../../tools/flora/geometry.mjs): `moitaF2`,
  `azevinhoEstilo`, `morangoEstilo`, `cenouraEstilo`): hastes em fita
  (2 triângulos por trecho) e folhas em cartões com normais esféricas por
  tufo, como as copas do E3; uma malha por espécie (`F2_<Especie>_0`, 30 a
  231 triângulos) e as âncoras de fruto em `meta.ancoras` do
  [`flora_estilo.json`](../../web/public/data/flora_estilo.json). Não há
  versão delas no `flora.json`: o jogo carrega o estilo junto das F1
  (`carregarFloraF1`, em paralelo) e põe as `F2_*` e as âncoras dos caídos
  no asset do plano; sem o estilo, não há F2 (o resto da flora segue).
- **Fruto e cogumelo**: a camada do item 2
  ([frutos](../../web/src/sim/frutos.ts)), com a fenologia de cada espécie
  em [frutos.json](../../dados/frutos.json) (`raio_flor`: a flor miúda da
  baga; formas `umbela`, `prateleira`, `cogumelo_largo`, `cogumelo_alto`).
  Bagas, umbelas e ostras entram no `InstancedMesh` de frutos do chunk e
  balançam com a conta da copa, reduzida (`balanco`, `BALANCO_FRUTO_F2`:
  0,08–0,2; o ostra, 0); perto da água o que rola e cai nela some. Boleto e
  mata-moscas são uma segunda instância por chunk
  ([frutos_view](../../web/src/frutos_view.ts), `geometriaCogumelo`: chapéu
  e pé, 40 triângulos, o pé claro e o chapéu na cor da instância), que só
  existe no chunk com cogumelo e só desenha no outono.
- **Vento e passagem**: quatro materiais (`FORMAS_F2` em
  `flora_detalhada.ts`: arbusto, perene, baixo, erva) com o
  `makePlantaMaterial` do L13 — vento por porte com a altura
  (`ventoPorte(p, fase, ritmo, altura)`, V2c) e a abertura na passada do
  animal. O fogo queima a moita como o sub-bosque.
- **Custo** (plano da janela 80 × 80, perfil do jogo; antes → depois):
  7/48,48 519 620 → 548 205 triângulos de malha (271 moitas); 42/96,144
  962 302 → 980 921 (149); 1234/-64,32 759 907 → 803 213 (308, 184 de
  mirtilo na serra); 99/160,-96 1 090 067 → 1 110 800 (129). Grupos de
  instância: no máximo +2 por chunk (39–46 a mais na janela, ~+8%, mais a
  sombra dos altos), +1 de cogumelo no chunk que os tem, só no outono.
  Frutos visíveis no pico da F2 (fim da primavera ao começo do verão): +600
  a +2 200 na janela (× 20 triângulos), sem chamada de desenho a mais;
  cogumelos no outono: 10–100 por janela (× 40). `flora_estilo.json` 2,25 →
  2,40 MB (2,33 MB com a tília e a bétula). No jogo (render por software,
  semente 7, verão, a vista do início): 235 → 245 chamadas de desenho e
  481 885 → 488 659 triângulos.

## Sub-bosque: a mata com chão vivo (FL1)

Pedido do operador (2026-12-18, [conceito](../conceito/mundo.md#sub-bosque-fl1--conceito-fechado-2026-12-18)):
o chão da mata estava ralo, "muitas árvores em um campo". O chão de antes
**não muda**; por cima dele entra uma **camada a mais**, só com plantas que já
existem, e o **fator** diz quantas vezes ela entra. Regra e números em
[`sim/chao_mata`](../../web/src/sim/chao_mata.ts); teste
[`fl1_chao_mata.test.ts`](../../web/tests/fl1_chao_mata.test.ts).

- **Fator** 1× (o chão de antes, idêntico: a camada não existe), **2×
  (padrão)** e 3×: botão SUB-BOSQUE em ⚙ › TESTES DA VERSÃO (grava e
  recarrega), `?subBosque=1|2|3` ou a preferência `galapago-teste-sub-bosque`.
  O `main` fixa o valor antes de qualquer flora planejada e manda
  `{ fatorChaoMata }` ao Worker do preparo assim que ele nasce; a memória da
  beira (`relevo.plantasDoLadrilho`) leva o fator na chave.
- **Flora** (`planejarFlora`, depois da F2): em cada célula de mata (bioma
  floresta; margem e pântano só com `mataEm` ≥ 0,5), fora da célula da árvore,
  das clareiras, das crateras e a mais de 0,4 u da água, cada camada sorteia
  uma planta com a **mesma chance em toda parte** (`CHANCE_EXTRA_CELULA`
  0,075 na densidade do jogo; sem colônia: espalhado por igual, escolha do
  operador): samambaia 13 %, sub-bosque 15 % (FL1c: a metade dos 26 % e
  30 % do FL1), moita da F2 que o chunk já tem 14 %, mirtilo 16 %, morango
  14 % e 28 % livre (a parte da moita de esconder, abaixo). **Tamanhos:** samambaia 0,3–1,0 e
  sub-bosque 0,3–1,15 (os de antes: 0,55–1,13 e 0,55–1,3), puxados para o
  piso; a moita da F2 a 0,5–1,0 da faixa da espécie; a altura varia à parte
  da largura (0,8–1,25). O item leva `fl1: true`; o fruto da moita a mais
  nasce como o da de hoje. Medido nas janelas 42/96,144, 7/48,48,
  1234/-64,32 e 99/160,-96 (FL1, 0.1.180): o 2× tinha 1,95–2,07× as plantas
  de antes nas células de floresta, o 3× ~2,9×. Com o FL1c, contando a moita
  da mata: 1× 778 · 2× 1839 (2,36×) · 3× 2878 (3,70×).
- **Grupos:** a camada usa as malhas que o chunk já tem, mais mirtilo e
  morango (podem passar do teto de 2 espécies da F2 por chunk). Em
  `floraTipada` as plantas a mais ficam **no fim** do grupo da malha
  (`GrupoFloraTipado.fl1`, `userData.fl1` do `InstancedMesh`): a etapa
  `sub-bosque-fl1` do TESTE DE GPU desenha só as de antes (`count`) e mede o
  custo do fator em uso. Sem camada, a ordem e os buffers são os de antes.
- **Beira dos rios** (`beira_plantas.plantaNoPonto`): o ponto da grade que não
  ganhou planta tenta, por camada, uma **moita da beira a mais** (o cartão do
  RT2, miolo cheio e borda vazada), menor (escala 0,45–0,85; as de antes
  0,8–1,25), numa colônia mais larga, no campo **e na beira da mata** (antes,
  só no campo aberto; na mata 0,7 da chance). Abrigo e sombra do sol seguem
  a moita (`moitasDaBeira`); sem mancha de contato (R14c). Nas áreas do teste:
  75 moitas no 1×, 169 no 2×, 275 no 3×.
- **Moita de esconder no meio da mata (FL1c**, operador, 2026-12-18, sobre a
  0.1.180: "eu queria aqueles que se pode esconder, aqueles que já eram
  nativos da beira dos rios"**):** a moita da beira do RT2 é a **principal da
  camada a mais da mata** (`chao_mata.MOITA_MATA`,
  `beira_plantas.moitasDaMata`, memória por ladrilho em
  `relevo.moitasDaMataDoRelevo`). Vem em **touceiras de 3 a 6 com clareiras**:
  grade de mundo de 8 u por camada (a camada 2 deslocada de meia célula),
  touceira com chance 0,72 por célula, centro no meio da célula (folga 0,3 de
  cada lado), a do meio da touceira 0,85–1,25 e as outras num anel de
  0,75–1,55 u × o tamanho; **tamanho 0,45–1,25**. Só com `mataEm` ≥ 0,5, fora
  da serra e a ≥ 3,4 u da água (a faixa da beira é das moitas da beira); não
  desvia do tronco (a moita encosta na árvore). Desenho, sombra e abrigo são
  os da moita da beira: os cartões entram na camada `beira` da grama
  (`grama_chunk`, com o tom + 2 para a etapa do TESTE DE GPU achar; o
  shader tira), a casca da sombra e o abrigo vêm de `moitasDaBeiraDoChunk`
  (espécie `moita_beira`, `mata: true`, **no fim** da lista), então a
  consulta única de esconder-se (criatura, caçador e microfauna) a vê. Teste
  [`fl1c_moita_mata.test.ts`](../../web/tests/fl1c_moita_mata.test.ts):
  na floresta, no 2×, 482 moitas contra 101 samambaias, 121 folhas largas e
  357 moitas F2 com mirtilo e morango (45 % da camada); 123 de 129 grupos com
  3 a 6; blocos de 4 u da mata 58–71 % vazios; 64 % das moitas com escala
  ≥ 0,8. **Custo** (chunks inteiros de 42/96,144 e 99/160,-96): 2× 7,6
  moitas por chunk, 61 cartões (242 triângulos) e 265 triângulos de casca no
  passe de sombra; 3× 15,3 moitas, 491 e 537; nenhuma chamada nova (a casca
  ganha uma no chunk que não tinha moita). A flora a mais caiu para +6,7 % de
  triângulos no 2× e +13,0 % no 3× (+10,3 e +19,8 plantas por chunk). A etapa
  `sub-bosque-fl1` do TESTE DE GPU tira as plantas a mais **e** a moita da
  mata (cartões pelo uniforme `SEM_MOITA_MATA`, que colapsa os vértices; a
  casca pelo `drawRange`, cortando as do fim).
- **Flores e folhagem rasteira** (cenário vivo, `rasteiraExtra`): cada célula
  de mata (5 m) ganha, por camada, ~2,2 × `plantas_x` da estação plantas
  espalhadas na célula inteira (não em mancha), menores (flor 0,05–0,1,
  folhagem 0,08–0,22); a flor nas espécies da mancha do bioma. O teto da
  rasteira em volta dela é `max_plantas` × (1 + camadas) (`maxPlantasCena`,
  lido ao criar o desenho). Anel de 36 m na mata, verão: 281 → 640 → 997.
- **Custo** (preparo do Worker, perfil F1, 50 chunks das janelas 42/96,144 e
  99/160,-96; 1×: 17,2 plantas, 34,3 mil triângulos e 36,9 chamadas por
  chunk, contando a da sombra): **2×** +13,9 plantas, +4,1 mil triângulos
  (+11,9 % da flora) e +2,5 chamadas por chunk; **3×** +27,4 plantas, +8,0 mil
  triângulos (+23,2 %) e +3,1 chamadas. Os cartões da moita a mais e a
  rasteira entram nas instâncias que já existem (a casca da sombra da moita
  ganha uma chamada no chunk de mata que não tinha moita da beira). A
  otimização (planta pequena na sombra da árvore não desenha sombra) é o
  FL1b.
- **Lugares** em ⚙ › TELEPORTE (`sim/mapa/lugares_mata`): LEVAR AO MEIO DA
  MATA (floresta com clima de mata, a ≥ 8 u da água) e LEVAR À BEIRA DE RIO NA
  MATA (terra a 1,2–2,6 u de um rio); teste guiado `fl1_sub_bosque`.

## Folhagem de ramos e billboards (T3)

Decisão do operador (2026-12-14), opção E do
[estudo](../ESTUDO-T3-FOLHAGEM.md). Teste da oficina:
`node --test tools/flora/t3.test.mjs`; do jogo:
[`t3_folhagem.test.ts`](../../web/tests/t3_folhagem.test.ts).

- **Copa** ([`t3.mjs`](../../tools/flora/t3.mjs), `copaT3`): os geradores
  rodam em `emRamos` (o mesmo sorteio e os mesmos cartões do E3, com o
  registro de cada folha e o esqueleto). Os **55% de cartões mais de fora**
  (distância ao centro do elipsoide da copa) viram, cada um, **3 cartões de
  ramo** (`T3.porFolha`; 2 no salgueiro, que ganha as cortinas em camadas),
  1,3× a folha do E3 pela base: o primeiro no lugar dela, os outros em leque
  (girados no plano, inclinados até 0,7 rad para fora dele e deslocados de
  lado), cada um com uma das 3 variantes do ramo da espécie, com o lado
  sorteado. As folhas de dentro viram **billboards de volume** (k-médias, ~1
  por 8 folhas, recuados 30% para o centro) com uma das 2 variantes de tufo.
  Ajuste **T3b** (operador, 2026-12-14: o painel do T3 lia sólido, "uma
  folha grande"): 3× os cartões e 2,25× os billboards do T3, menores e com
  folhas soltas. Tudo na mesma malha: o billboard é marcado por `b` (canto,
  lado > 0, sorteio da queda), então **nenhuma chamada de desenho a mais**.
- **Salgueiro em camadas** (T3b): cada cortina pendente ganha 3 painéis de
  cortina (`T3.camadas`: 0,3 e 0,65 u para dentro, mais escuros, e 0,12 u
  para fora), girados até ±0,6 rad, de 0,34 u de largura e 75–100% da queda
  da cortina, em trechos de 0,68 u com o raminho pendente e as folhas em
  lança do atlas. Balançam com o pêndulo da cortina (`p`, fase vizinha) e
  desfolham como os cartões. O pêndulo do T2b/V2c continua o mesmo.
- **Galhos cobertos**: depois disso, cada trecho de galho ou raminho acima
  da base da copa (o percentil 5 da altura das folhas sem pêndulo) que fica
  fora do **volume de folhas** — a união das esferas de cada cartão
  (0,45 × o comprimento) e de cada billboard (0,42 × o lado) — ganha um
  billboard ali (a "capa"). O teste mede, em 3 sementes e nas 11 espécies, a
  fração do comprimento de galho fora do volume: hoje (E3, mesma medida)
  10–60% (bétula 27%, tília 48%, arvoreta 44–59%; o salgueiro já era
  coberto); com T3, no máximo 0,6% (limite do teste: 2%). O tronco abaixo
  da copa fica à vista; no inverno, os galhos nus das caducas.
- **Atlas** (`gerarAtlas`, PNG gerado pela oficina sem dependência:
  [`flora_t3_atlas.png`](../../web/public/data/flora_t3_atlas.png),
  1024 × 1024, células de 128 px, índices em `CELULA`): por espécie, **3
  variantes de ramo** e **2 de tufo**; 3 de cortina do salgueiro; uma sólida
  para as fitas. O ramo (T3b) tem raminho principal e 2–3 de lado, folhas
  **separadas** por pecíolo, só onde há vão (cobertura de 10–30% do
  triângulo, contra ~50% no T3), com borda recortada (dentes por espécie:
  coração na tília, triangular serrilhada na bétula, lança no salgueiro,
  lobada no carvalho, serrilhada no castanheiro, ponta na cerejeira, agulha
  na conífera), contorno escuro (a folha da frente se separa da de trás),
  nervura, meia folha na luz e meia na sombra, tamanho, ângulo e tom
  sorteados e ~20% viradas mostrando o verso mais claro. O tufo do miolo
  tem ~60 folhas soltas (as de trás mais escuras). Cinza (brilho × 1,6) e
  alfa: a cor continua a do vértice e da instância. O teste confere
  cobertura, brilho, vãos fechados no desenho e variantes distintas.
- **Jogo** ([`copa_t3_view.ts`](../../web/src/copa_t3_view.ts)): o patch
  entra por último na cadeia da copa (vento, folhagem, normal esférica,
  oclusão, curva, pêndulo). O billboard abre **depois** do `project_vertex`
  — a curva do T2b, a translação do V3b e o pêndulo já andaram o centro —,
  no lado × a escala da instância; no miolo do salgueiro não há pêndulo (só
  as cortinas balançam). O recorte (`discard`) reforça o alfa com o mip para
  a folha não afinar de longe. O brilho do atlas **multiplica depois** da
  paleta da estação e da neve, então o desenho da folha não some no outono;
  `uTomT3` (1,2) acerta o tom na cena com névoa, tilt-shift e paleta. No
  billboard a normal é a de uma esfera por pixel. A sombra tem material
  próprio (`criarSombraT3`): curva, abertura voltada ao sol, recorte e
  queda — sombra rendada, recortada pelo atlas das folhas. **Sombra
  simples tentada e rejeitada** (D-L3, 83c0e0a, revertido em 2026-12-14):
  uma forma opaca no lugar da copa, mapa 2048 e redesenho a cada 2 quadros
  cortavam o passe de sombra, mas o operador testou no aparelho e pediu a
  rendada de volta ("ficou muito ruim o novo modelo de sombra"). Economia
  na sombra da T3 não pode mudar a forma dela.
- **Desfolha gradual** (`desfolhaGradual` em
  [`sim/folhagem`](../../web/src/sim/folhagem.ts), pela fração do ano): a
  copa brota no começo da primavera (de toda caída a cheia entre 0 e 0,08
  do ano, ~9 dias), fica cheia no verão, perde os cartões aos poucos no
  outono (de 0,52 a 0,74; o billboard do miolo sorteia baixo e cai primeiro,
  então os galhos aparecem) e fica nua no inverno. O jogo novo começa
  **depois da brotação**, no dia 9 da primavera às 9 h (o primeiro dia com a
  copa cheia; `inicio` do [`calendario.json`](../../dados/calendario.json),
  operador, 2026-12-14) — antes começava no dia 0 e as árvores nasciam nuas
  (B31). O [teste do B31](../../web/tests/b31_copa_com_folhas.test.ts) exige
  copa cheia no jogo novo e do dia 9 ao fim do verão, quase cheia na
  primeira semana do outono, em toda qualidade, e a brotação no começo da
  primavera.
- **Falha da T3, sem reserva** (B31; operador, 2026-12-14): se
  `flora_t3.json` ou o atlas não carregam, ou o shader da copa T3 (ou da
  sombra dela) não compila no aparelho (`instalarQuedaSeguraT3`, pelo
  `renderer.debug.onShaderError`), a T3 fica desligada até recarregar, o
  erro vai ao console e ao painel `?debug=1` (linha `ERRO copa: …`,
  `falhasDaCopa`) e a árvore fica **sem copa**: nenhuma outra copa é
  baixada no lugar. O mesmo teste cobre as três falhas.
  Cada cartão some (triângulo degenerado, sem fragmento) quando o sorteio
  dele, misturado a 25% com o hash da árvore, fica abaixo de `uQuedaT3`.
  Perenes (a conífera) não desfolham. Com T3 a copa não some mais inteira
  por árvore (isso fica só na qualidade baixa).
- **Qualidade** ([`qualidade.ts`](../../web/src/qualidade.ts),
  `folhagemT3`): **alta e média** usam `flora_t3.json` (buscado só quando a
  qualidade pede); a **baixa** fica com as copas do estilo (E3). A troca é
  ao vivo (`definirFolhagemT3`): os atributos da geometria compartilhada e o
  material das instâncias de copa, como a troca do estilo.
- **Frutos, flores e neve**: as âncoras continuam na ponta do raminho
  (os cartões de fora ficam e os billboards recuam para dentro); a flor da
  tília idem. A neve pousa pela normal e pela altura, igual.
- **Custo** (`node tools/flora/medir-t3.mjs [--antes <pasta>]`: raster
  por software da copa sozinha, câmera do jogo e de lado, ÷ os pixels da
  copa E3; pintura = fragmentos que passam na profundidade na ordem de
  envio; **sombreados** = todo pixel coberto, recortado ou não — com o
  `discard` o GPU roda o shader em todos). T3b contra T3, vista do jogo:
  triângulos das copas do asset 10 682 → 28 040 (2,1× os 13 352 do E3);
  silhueta 1,1–1,5× a do E3 (T3: 1,4–2,0; a copa fica rendada); pintura
  1,6–2,3× (T3: 2,2–2,9) e 4,1× no salgueiro (igual); sombreados 1,1–1,5×
  os do T3 nas latifólias e na conífera, 2,0× no salgueiro (as camadas). No
  jogo (render por software, semente 42, alta, verão): chamadas de desenho
  iguais (324 e 324; 284 e 284 de perto; 271 e 271 na água), triângulos
  616 → 761 mil na janela 112,160, 588 → 724 mil de perto, 600 → 677 mil
  no lago. A baixa não muda. Asset: `flora_t3.json` 6,4 MB (845 KB com
  gzip, contra 415 KB) + atlas 415 KB, só nas qualidades que usam.
- Capturas (render por software, semente 42; antes à esquerda):
  [jogo, verão](../estudos/t3/t3b_jogo_verao.jpg),
  [jogo de perto](../estudos/t3/t3b_jogo_perto.jpg),
  [salgueiro no lago](../estudos/t3/t3b_jogo_salgueiro.jpg),
  [outono (média) e inverno](../estudos/t3/t3b_outono_inverno.jpg); e a
  copa sozinha com o tronco, de cima a baixo salgueiro, tília, carvalho e
  bétula ([árvore](../estudos/t3/t3b_perto_arvores.jpg) e
  [folhas de perto](../estudos/t3/t3b_perto_folhas.jpg); luz simplificada,
  fora do jogo). As do T3:
  [verão](../estudos/t3/t3_antes_depois_verao.jpg),
  [de perto](../estudos/t3/t3_antes_depois_perto.jpg) e
  [outono e inverno](../estudos/t3/t3_outono_inverno.jpg).
- **B53 (2026-12-18): árvores sem folha no S24 → copa T3 em Float32.** No
  S24 (Adreno 750, ALTA), árvores de várias espécies (arvoretas no verão;
  carvalhos, castanheiros, cerejeiras e macieiras jovens na primavera, à
  noite) apareciam só com os galhos. No SwiftShader as mesmas árvores, no
  mesmo enquadramento, têm a copa cheia. Descartados fora do aparelho:
  - a desfolha (`uQuedaT3` = 0);
  - o mip do recorte (simulado com viés de até +2 níveis);
  - o `mediump` (emulado a 10 e 8 bits);
  - a curva da beira, as instâncias e os atributos desenhados;
  - o cache do PWA.

  No aparelho, o pré-passe e o MEDIUMP desligados não trouxeram a folha. Com
  ATRIBUTOS COMPACTOS desligado, o operador não achou mais nenhuma árvore
  pelada. A causa provável é o caminho dos atributos compactos (AC9) da copa
  T3 no ANGLE/Vulkan do Adreno; não está provada. Correção: a copa T3 (em pé,
  deitada da caída e a forma simples da sombra do AC15) fica em Float32
  (`ATRIBUTOS_COMPACTOS.copaT3`, padrão desligado; `compactaNaCopaT3`). O
  resto segue compacto. Custo: ~84 mil vértices × 36 B ≈ +3 MB de buffer,
  mais as gêmeas indexadas. Botão **COPA T3 COMPACTA** em TESTES DA VERSÃO
  (ON = o caminho de antes; recarrega) e teste guiado `b53_copa_compacta`
  (≥ 5 min andando com OFF e com ON). Teste:
  [`b53_copa_float32.test.ts`](../../web/tests/b53_copa_float32.test.ts).
- Não verificado: o FPS no aparelho (o recorte desliga o descarte antecipado
  do GPU móvel; se perder quadros, os recuos são `T3.porFolha` 2 — ou um
  perfil com menos cartões na média — e, por último, a média voltar às
  copas do estilo), o mip de longe (com mais vãos, a folha pode afinar
  longe) e o balanço em movimento.

## Espécies frias na oficina (GL3a)

Item aprovado pelo operador (2026-12-14): **só os modelos** das espécies das
faixas frias ([biomas](../conceito/biomas.md)), na oficina; o jogo ainda
**não** as põe no mapa — a colocação por faixa e a linha de árvore pela
temperatura são o GL3. Gerador:
[`frias.mjs`](../../tools/flora/frias.mjs); teste:
`node --test tools/flora/frias.test.mjs` (3 sementes).

- **Abeto** (`abeto`, `Abeto_0/1`): flecha estreita e densa (copa 2,8–3,5 ×
  mais alta que larga), copa do chão ao topo; 13 verticilos de 7 galhos (5 no
  alto) que pendem e erguem a ponta, com pares de raminhos de agulha que
  pendem para os lados (mais pares no galho longo: a saia de baixo não fica
  rala); pinhas pendentes nos galhos altos. Malha de 11,5–13,5 u, escala
  sugerida 0,72 (~9 u).
- **Pinheiro** (`pinheiro`, `Pinheiro_0/1`, Pinus sylvestris): fuste alto e
  nu até ~60% da altura, casca cinza-parda embaixo e **alaranjada** em cima,
  tocos secos; copa alta, chata e irregular — 9 galhos grossos que sobem e
  abrem, 5 raminhos cada, cada um com um **pincel** de 14 agulhas longas.
  Malha de 13–15 u, escala sugerida 0,68 (~9,5 u).
- **A conífera atual** (F1, `Conifera_0/1`) é um cone largo de verticilos
  (copa ~1,6 × mais alta que larga): lê como um abeto largo de mata
  temperada, e não vira nenhum dos dois — o abeto é a versão estreita
  boreal, o pinheiro é outra silhueta. Fica como está; se ela sai ou fica ao
  lado do abeto é decisão do GL3 (o teste prova as três silhuetas distintas).
- **Bétula-anã** (`Frio_Betula_ana_0`): moita baixa e larga (~0,45 × 1 u)
  de raminhos pardo-avermelhados e folha miúda redonda (`moitaF2`), sem
  fruto. **Salgueiro-anão** (`Frio_Salgueiro_anao_0`): tapete rasteiro
  (~0,1 × 0,9 u) de caules no chão com folhas erguidas em pares; âncoras
  nos amentos (flor da primavera, não comida).
- **Musgo** (`Frio_Musgo_0`) e **líquen** (`Frio_Liquen_0`): tapetes de
  almofadas baixas (`OficinaSuave`, cor e normal por vértice; 5–10 cm), o
  musgo verde-oliva com pontas amareladas e ferrugem, o líquen
  cinza-esverdeado pálido e grumoso. **Líquen na rocha**
  (`Frio_Rocha_liquen_0..2`): a rocha do E4, mesma forma e sorteio
  (`rochaEstilo(seed, { liquen: true })`), com crosta pálida e alaranjada no
  lugar do musgo; sem a opção, a rocha é a de sempre.
- **Folhagem**: as copas de abeto e pinheiro passam pelos mesmos modos das
  outras — cartões do E3 (`emCartoes`) e ramos e billboards do T3/T3b
  (`emRamos` → `copaT3`), com **agulhas num atlas próprio**
  ([`flora_frias_atlas.png`](../../tools/flora/flora_frias_atlas.png),
  1024 × 256, o mesmo leiaute de células; abeto: agulha curta e densa, o
  tufo com mais agulhas; pinheiro: agulha longa) e galhos cobertos
  (< 2% do galho fora das folhas, como as demais). Perenes: no jogo devem
  usar o material perene da conífera (sem desfolha nem cor de outono) —
  hoje ele é escolhido pelo nome `Folhas_Conifera_`; o GL3 estende.
- **Asset** ([`flora_frias.json`](../../tools/flora/flora_frias.json),
  gerado por `node tools/flora/cli-estilo.mjs`, `empacotarFrias`): `meshes`
  (lenho e copa clássica das árvores, como o `flora_f1.json`; plantas
  `Frio_*`; rochas), `estilo` (copas em cartões) e `t3` (copas em ramos, uv no
  atlas frio); âncoras e custo em `meta`. Fica na oficina, fora de
  `web/public` (o service worker pré-carrega dali tudo o que não é sob demanda), e as copas frias
  **não** entram no `flora_estilo.json` nem no `flora_t3.json`: nada a mais
  no download de hoje, e o atlas e o `flora_t3.json` do jogo ficam byte a
  byte os de antes (o B31 investiga a folhagem). O GL3 leva o pacote e o
  atlas para `web/public/data` (ou junta as células ao atlas do jogo: 69
  das 72 de um 8 × 9).
- **Dados para o GL3** ([`flora_especies.json`](../../dados/flora_especies.json),
  chave `frias`): tipo, faixas (`temperada_fria`, `boreal`, `tundra`; a
  `temperada` das F2 é a faixa amena), nicho por faixa com o ambiente, porte,
  escala e altura no mundo, fenologia e comida (árvores: perenes, pinha não
  comestível; anãs: caducas, amentos sem comida — a bétula-anã sem fruto
  comestível; o mirtilo da F2 já sobe até a tundra), vento (`copa`: rígida
  pela lei da altura, V3b/V2c; `baixo`: a moita baixa das `FORMAS_F2`;
  `chao`: sem vento nem passagem, como a rocha) e passagem (V1/L13).

Custo por espécie (triângulos; o jogo usa lenho + copa T3 na alta e média,
lenho + copa do estilo na baixa):

| malha | lenho | copa clássica | copa estilo (E3) | copa T3 |
|---|---|---|---|---|
| abeto | 2 052 | 3 808–3 824 | 952–956 | 1 786–1 794 |
| pinheiro | 987 | 3 216 | 804 | 1 568–1 574 |
| conífera atual (comparação) | 1 533 | 1 680 | 672 | 1 243 |

Na alta, o abeto custa ~3 840 triângulos por árvore (+38% sobre a conífera,
~2 780) e o pinheiro ~2 560 (−8%); a mata boreal densa de abeto deve ser
medida no GL3. Plantas: bétula-anã 504, salgueiro-anão 198, musgo 280,
líquen 405, rocha com líquen 56 (igual à rocha). **Atlas**: 2 espécies × 5
células (3 ramos, 2 tufos) no atlas frio de 1024 × 256 (106 KB; 1 MB de
textura quando entrar no jogo). `flora_frias.json` 4,0 MB (0,63 MB com
gzip), fora do jogo por ora.

Pranchas (luz simplificada e neve aproximada pela normal, fora do jogo; a
câmera do jogo é a ortográfica de giro 45°, inclinação 45° e 97,6 px/u):
[árvores de perto](../estudos/gl3a/gl3a_arvores_perto.jpg) (as duas
variantes e a conífera atual, verão e inverno),
[folhas de perto](../estudos/gl3a/gl3a_arvores_folhas.jpg),
[árvores no zoom do jogo](../estudos/gl3a/gl3a_arvores_jogo.jpg),
[chão de perto](../estudos/gl3a/gl3a_chao_perto.jpg) e
[chão no zoom do jogo](../estudos/gl3a/gl3a_chao_jogo.jpg) (com um bloco do
tamanho do lobo). Não há modo de depuração que plante a amostra no jogo:
isso pediria carregar o `flora_frias.json` e os materiais (perene, moita
baixa, chão) na cena, que é a própria integração do GL3.
