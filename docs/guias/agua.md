# Água — bacias, campo e desenho

A [hidrografia](../../web/src/sim/mapa/hidrografia.ts) calcula nascentes,
riachos, rios, lagos, leitos e pântanos pela semente. Chunks vizinhos
amostram a mesma função global, sem um rio que mude ao trocar a janela.
[`mundo_chunks.ts`](../../web/src/mundo_chunks.ts) converte o mapa para
[`Agua`](../../web/src/sim/agua.ts): campo de grade com volume, fluxo e
umidade, com rios e lagos fixos fora das áreas editadas. O ciclo de
[chuva](../../web/src/sim/chuva_agua.ts) alimenta o campo; o tiro da criatura
deposita água **somente** com habilidades de teste habilitadas.

[`agua_relevo_view.ts`](../../web/src/agua_relevo_view.ts) desenha poças,
filmes finos e luz por cima do relevo; os leitos e margens usam
[`terreno_relevo_view.ts`](../../web/src/terreno_relevo_view.ts). Uma
[edição de relevo](../../web/src/sim/mapa/edicao_relevo.ts) junto da água pode
abrir água de grade local. Água e fluxo na área sobreposta atravessam a troca
de janela; fora dela não há persistência geral. A regra de travessia — rio,
profundidade e vau — fica em [`mundo.ts`](../../web/src/sim/mundo.ts) e
[`agua.ts`](../../web/src/sim/agua.ts), não no shader.

Na paleta do estilo (E6), a água rasa é turquesa e a funda azul, com reflexo
do céu discreto; os números vêm de [`estilo.json`](../../dados/estilo.json),
como uniforms, sem refazer malha nem mudar nível ou travessia. Veja o
[guia de arte](arte.md#o-visual-do-jogo).

## Contorno da água (A1)

Direção escolhida: cristalino ([conceito](../conceito/agua.md)).
[`sim/agua_margem.ts`](../../web/src/sim/agua_margem.ts) calcula, por
vértice da treliça, a distância horizontal com sinal até a linha d'água
(positiva na água, negativa em terra, grampeada em ±2 u): a travessia de cada
aresta sai da profundidade interpolada e um chanfro propaga. É determinística
e calculada com halo, então chunks vizinhos concordam na divisa (teste em
`terreno_relevo.test.ts`). `margemDoChunk` em
[`terreno_relevo_view.ts`](../../web/src/terreno_relevo_view.ts) a memoriza
por chunk (~27 ms num chunk com água no celular de teste; chunks sem água
saem antes) e a entrega a duas malhas:

- **Lâmina** (`margemAgua`, material em modo `contorno`): água inteira até a
  beira — a margem é a interseção do plano com o chão, com um leve recuo por
  ruído para quebrar trechos retos —, linha de espuma fina e uma marola que
  vai e volta, transparência pela profundidade (o leito aparece no raso).
- **Chão** (`beiraAgua`): a faixa da beira até 2 u da linha d'água. Desde a
  [N1](#beira-pela-altura-e-vegetação-como-padrão-n1) a terra molhada, a
  lama e a terra úmida seguem a altura do chão acima da água, não esta
  distância (antes: terra molhada até ~1,35 u e úmida até 2 u).

A cintilação usa dois ruídos em deriva. Ordem de desenho fixa: lagos/rios
`renderOrder` 2, poças da simulação 3, só a face de cima. Desde a
[A7](#água-dinâmica-no-estilo-a7) as poças usam o mesmo contorno.

## Traçado da foz (A5)

O traçado da foz, na
[hidrografia](../../web/src/sim/mapa/hidrografia.ts):

- **Meandro até a foz:** a fase de cada harmônico recua suavemente no último
  1,5 comprimento de onda até cruzar o zero exatamente no destino. O rio chega
  serpenteando, com tangente contínua; perto do destino ele só se aproxima
  (entra na água uma vez) e não vira mais que 20° por segmento. Se não couber,
  encolhe só a amplitude de chegada; a metade de cima do rio é a mesma.
- **Boca:** o raio do leito é guardado por ponto (`Rio.raios`) e cresce sempre;
  nas últimas 10 células antes da margem a lâmina abre ~1,1 célula de cada
  lado em trombeta (afluente: 0,8 em 5), sem canto reto na margem.
- **Confluência:** o afluente chega em ângulo (≥ 30°) ao principal, com o
  fundo dele na junção; seu nível acompanha o chão já cavado pelo vale do
  principal (desce pelo flanco em vez de cair de uma vez no último ponto), e
  perto do eixo do principal o corte do afluente não desce abaixo do leito
  dele. Nas confluências o fundo máximo é 0,35 u e a mediana 0,27.

Censo (4 sementes, 7×7 bacias): 84% das bocas viram antes da margem, com
virada máxima de 20° na entrada; cerca de 16% chegam quase retas (o limite de
curva reduz a chegada).

## Bordas dos rios (A5c)

Contorno das margens, por camada:

- **Recorte:** a lâmina do rio acaba a `AGUA_NO_RAIO` do raio com o chão
  ainda abaixo do nível. `aguaEm` devolve `borda`, o contorno analítico da
  água (distância com sinal à beira do lago e da lâmina de cada rio), e
  `distanciaMargem` põe a travessia no zero dele quando ele corta antes do
  plano × chão, em vez de seguir a treliça de 0,5 u.
- **Polilinha:** a distância ao rio usa `Rio.fino`, a mesma curva do meandro
  amostrada a 0,5 u. Níveis, raios, boca e testes da foz usam os pontos de
  2 u.
- **União:** os contornos se juntam por máximo suave (`UNIAO` = 1,2 u), que
  arredonda a ponta de terra na confluência e na foz. O nível do rio é o do
  contorno mais perto, rebaixado pelos outros em rampa (`RAMPA_NIVEL`, 0,5 por
  unidade além do contorno): a lâmina de cima desce até a de baixo sem degrau.
  A lâmina do rio nunca passa de `PROF_MAX_RIO` (0,35) de fundo.

Censo do contorno desenhado (3 sementes, 1.012 janelas de 16 u ao longo dos
rios): viradas acima de 60°, 0,02 por 100 u de margem; P99 12°. Resta, rara,
alguma quina onde a beira do lago é feita pelo relevo junto à boca. No shader,
a margem leva um ruído largo e fraco (0,12 u, passo de 2,5 u), também na
largura da espuma e na fase da marola. Amostragem de vértices: ~38 µs por
vértice.

O ruído de valor da água usa hash inteiro (`aguaHash`, canto em `ivec2` +
hash de multiplicação), também no ruído da fluidez: o mesmo canto da grade
vale o mesmo nas duas células vizinhas em qualquer GPU, então a linha d'água
e as cáusticas não ganham cortes retos.

## Transparência e profundidade (A2)

O chão sob a água (`beiraAgua` acima de 1 em
[`terreno_relevo_view.ts`](../../web/src/terreno_relevo_view.ts)) vira
**leito**: cascalho claro com seixos e manchas de limo, sombreado pelo sol e
pelas copas como o resto do chão. A lâmina de lago/rio leva `profAgua` (a
profundidade real da coluna) e, no shader, faz a absorção pela lei de Beer
por canal (`agua.absorcao` em [`estilo.json`](../../dados/estilo.json)): o
vermelho some primeiro, o raso mostra o leito em verde-água e o fundo puxa
para a cor funda, que entra como luz espalhada na água.

- **Refração (ALTA):** a primeira lâmina de lago do quadro copia o alvo da
  cena — até ali só o opaco — para `Pipeline.fundoAgua`
  (`copiarFundoAgua`, uma cópia por quadro) e a água desenha esse fundo
  desviado pela normal da onda, mais no fundo (`agua.refracao`). **Só o
  leito é desviado:** o chão grava na cena, no canal alfa, `ALFA_LEITO`
  (0,25) onde há leito sob a água e 1 em todo o resto, e a lâmina só usa o
  ponto desviado quando ele **e** o pixel dela são leito; assim o lobo, os
  troncos e as pedras não vazam para a água ao lado. O que está sobre o leito — pernas
  submersas, troncos — aparece por baixo da água sem desvio. A refração lê
  só a cor; para o [reflexo A3](#reflexo-por-tela-a3), a profundidade tem uma
  cópia separada — ler o anexo do alvo em uso formaria um laço de leitura e
  escrita.
- **Sem refração (MÉDIA/BAIXA):** a mesma absorção vira alfa médio sobre o
  leito; nenhum programa novo na troca de perfil, só uniforms.
- **Cáusticas:** rede clara de dois ruídos em deriva sobre o leito raso, só
  com luz e mais fraca no fundo (`agua.causticas`); ALTA e MÉDIA.

Lagos e rios daqui têm ≤ 0,35 u de fundo (lago 0,32; rio até
`PROF_MAX_RIO`), então a absorção é calibrada para essa faixa. As poças da
simulação têm A2, R2 e B2 desde a [A7](#água-dinâmica-no-estilo-a7).

## Reflexo por tela (A3)

Lagos e rios refletem a **parte visível da cena** — árvores, troncos e
criatura — com um raio refletido na normal da onda. A primeira lâmina do
quadro copia a cor como na A2 e também a profundidade, por blit para um alvo
auxiliar de mesmo tamanho em [`render.ts`](../../web/src/render.ts). A água
nunca amostra a profundidade anexada ao alvo em que está desenhando. Não há
segunda renderização da cena nem passe de reflexão planar.

[`agua_relevo_view.ts`](../../web/src/agua_relevo_view.ts) projeta o raio com a
base da câmera ortográfica do próprio quadro. A marcha procura uma mudança
de sinal na profundidade, refina por bisseção e valida a distância e a altura
do acerto: **leito e objetos submersos não viram reflexo**. Não há jitter por
pixel. Onde o raio não
acerta ou sai da tela, entra um céu pintado com as cores atuais do horizonte
e zênite; a transição também suaviza a borda da tela e o fim do alcance.

O Fresnel aumenta o reflexo no ângulo rasante, com um piso estilizado para
continuar legível na vista de cima. `agua.reflexo` controla a força;
`agua.reflexo_nitidez` (0–1) em [`estilo.json`](../../dados/estilo.json)
controla desfoque e ondulação: 1 é nítido, 0 é suave; o padrão é
**0,8 (nítido)**. O desfoque só mistura vizinhos de profundidade compatível,
sem puxar o leito para a silhueta. Espuma fica fosca; a transparência da A2
fica por baixo do reflexo.

| perfil | reflexo da cena | alcance | refino | desfoque |
|---|---|---|---|---|
| ALTA | até 32 passos | 14 u | 6 passos | pela nitidez |
| MÉDIA | só céu; sem cópias (D-L7, 2026-12-14) | — | — | não |
| BAIXA | só céu; sem cópias | — | — | não |

D-L7: a cópia da tela no meio do desenho quebra o passe de render numa GPU
de celular (de tiles); por isso só a ALTA copia. O modo `reduzido` (12
passos, 10 u) segue no código, sem perfil que o use.

A troca muda uniforms, sem programa novo. O alvo auxiliar é redimensionado
com a cena. Com alvo multiamostrado, o raio cai no céu (a profundidade ainda
não foi resolvida antes da lâmina); o jogo usa alvo sem MSAA.

**Limites do R2:** o que está fora da tela ou escondido atrás de outro objeto
não existe nessa cópia; pode faltar no reflexo mesmo dentro do lago. Detalhes
mais finos que os passos podem sumir, sobretudo no MÉDIA. Captura por software
confere imagem e erros WebGL, não fluidez/FPS do aparelho.

## Ondas e reflexo do sol e da lua (A4)

Lagos e rios usam três ondas pequenas, em direções e ritmos diferentes, **só
na normal do shader** (`normalAgua`): não movem vértices, linha d'água,
profundidade nem travessia. Essa normal alimenta refração, cáusticas e R2.
As poças da simulação usam o mesmo desde a [A7](#água-dinâmica-no-estilo-a7).

O B2 é o **reflexo físico do disco do astro** nessas águas, em
[`agua_relevo_view.ts`](../../web/src/agua_relevo_view.ts):

- **Ondulações capilares em coordenadas de mundo** (`aguaCapilar`), só para o
  brilho: cinco ondas direcionais de 0,7–2,3 u com dispersão de água funda
  desacelerada (ω = √(9,8k)·0,42, e o tempo todo a 0,4 — ritmo calmo) e duas
  oitavas da derivada analítica de um
  ruído de valor, com domínio girado e deriva lenta, que quebram a
  periodicidade. Desvio-padrão da inclinação ≈ 0,12 por eixo (0,127 com as
  ondas da normal), como água com vento fraco. A inclinação usada é a das ondas
  mais a capilar.
- **Meia-direção:** a câmera é ortográfica, então a vista `-uAguaCamDir` é a
  mesma em todo pixel. Uma faceta reflete o astro quando sua normal ≈ H =
  normalize(L + V), isto é, quando a inclinação vale g_H = −H.xz/H.y. Na câmera
  padrão (~51°) isso pede ~13° de frente para o sol do meio-dia, ~21° de lado e
  ~26° de costas; no pôr, ~22° de frente e mais de 50° de lado ou costas. A
  direção sai daí: de frente há cintilação, de lado ela é rara, de costas
  nenhuma — sem regra por ângulo da câmera.
- **Disco do astro:** o raio angular é o do disco **como desenhado** em
  [`Ceu`](../../web/src/ceu_view.ts) (`raioSol` ≈ 0,0133 rad, `raioLua`
  0,009–0,011 rad, acompanhando o tamanho e a fase da lua). Em espaço de
  inclinação ele vira uma elipse em torno de g_H, alongada sec²θ ao longo do
  astro e secθ no lado — a deformação da inclinação.
- **Antisserrilhado com energia conservada:** o tamanho do pixel nesse espaço
  (`fwidth`) alarga o disco e divide a intensidade pela área; um reflexo menor
  que o pixel fica mais fraco em vez de piscar serrilhado. Fresnel de Schlick
  (F0 0,02, normalizado por F0) faz o astro baixo refletir mais.
- **Intensidade:** cor do astro × Fresnel × 60 × máscara, com teto 2 por
  pixel, × `agua.brilho`. Espuma fica fosca.

Consequência assumida da ortográfica: não há "estrada" de sol, porque todo
pixel tem a mesma vista. O resultado é um **campo de cintilação** presa à água
(como numa teleobjetiva), que só existe olhando para o astro e muda com o
movimento das ondulações. Com a câmera mais próxima (vista mais rasante) o
pôr de frente brilha mais; de longe ele é esparso.

[`Ceu`](../../web/src/ceu_view.ts) entrega as direções verdadeiras, forças e
raios separados do sol e da lua, sem o piso/mistura de `world.sunDir`. O B2
solar some no horizonte; o lunar só aparece se a lua estiver acima dele e o
disco estiver visível (lua quase nova oculta não ganha brilho do piso
ambiente). Céu fechado e precipitação apagam o reflexo, pela mesma abertura dos feixes;
relâmpagos não a acendem. A hora dourada e as tintas dos feixes
matizam o nascer de dourado e o pôr de avermelhado; o luar é prateado frio e
mais fraco, conservando um pouco da cor lunar do calendário.

`agua.brilho` (0–3) em [`estilo.json`](../../dados/estilo.json) multiplica só
o B2; zero desliga. O padrão é **0,45 (discreto)**. **ALTA, MÉDIA e BAIXA**
têm o B2 por uniforms, sem textura, malha, cópia ou passe novo. O BAIXA fica
sem cópias; o corte do R2 e da refração por perfil é o da A2/A3. A força compensa a composição
por alfa dos perfis sem refração, sem clarear a espuma.

Os [testes de ligação](../../web/tests/agua_brilho.test.ts) cobrem astros,
raios do disco, horizonte, lua oculta, céu fechado, intensidade, perfis e a
forma do shader (capilar em mundo, disco anisotrópico, energia por `fwidth`).
Não provam movimento ou FPS; captura por software também não mede a fluidez
real do celular.

## Fluidez (A5)

Regras puras em [`sim/agua_fluidez.ts`](../../web/src/sim/agua_fluidez.ts);
o desenho é uma camada de espuma fosca na lâmina de lago/rio
([`agua_relevo_view.ts`](../../web/src/agua_relevo_view.ts)), como a da
beira: sem reflexo nem brilho por cima dela. Nada move vértices, nível,
travessia ou a hidráulica.

- **Correnteza.** A água fixa (`AguaFixa`) tem `declive`: a queda do
  nível por unidade de caminho, média de ±3 pontos da linha do rio (±6 u) e
  interpolada no segmento, então é contínua ao longo do rio; lago = 0. A
  velocidade vem dele por Manning, `0,3 + 3,2·√declive`, até 1,6 u/s (semente
  42: mediana 0,004 → ~0,5 u/s; p97 0,11 → ~1,4 u/s). A mesma velocidade e a
  `direcao` vão para `Agua.rio` (o mínimo 0,3 fica acima de `CORRENTE`,
  0,25) e para o atributo `fluxoAgua`
  (direção, velocidade, corredeira) da malha, calculado com halo no mesmo laço
  do nível: chunks vizinhos concordam. No shader, linhas finas de espuma
  correm com a água em **duas fases** de mapa de fluxo (ciclo 2,2 s), sem girar
  o domínio (um grau de diferença entre vértices deslocaria o ruído em metros).
  É uma fase só desta camada: as ondas da normal e a capilar do B2 ficam
  presas ao mundo.
- **Corredeiras.** `corredeira` = 0 até declive 0,05 e cheia em 0,12 (≈ p88–p97
  da semente 42; perto das confluências o afluente desce o flanco do vale).
  Ali uma segunda oitava, mais fina, vira água branca.
- **Pluma da foz (A5b).** O rio entra no lago em leque, sem fronteira:
  `bocasNaArea` (hidrografia) acha onde cada rio que desemboca no lago cruza
  a margem da lâmina, com a tangente de entrada, a meia largura e o declive
  ali; `fluxoVisual` mistura o fluxo do ponto com a pluma (direção radial a
  partir de uma fonte virtual atrás da boca, meio-ângulo 28°; velocidade da
  boca caindo até zero em 0,85 do raio da lâmina). O peso é 1 em toda a lâmina
  do lago e cai até 0 a 3 u para fora dela, então a margem real não deixa
  degrau; além do alcance a pluma solta o ponto (dois rios de frente num lago
  pequeno não se apagam). Só desenho: `aguaEm`, `Agua.rio`, a evaporação e a
  regra `velocidadeCorrenteza('lago') = 0` ficam iguais; a corredeira não
  entra no lago. No shader o rio entra por rampa (`smoothstep(0, 0,3, vel)`)
  e as marolas cedem onde há pluma.
- **Marolas no lago** (velocidade ≈ 0): cristas largas e lentas, em manchas
  que derivam, que só reforçam o reflexo do céu (só a cor do reflexo; não
  mexem na normal, no R2 nem no B2).
- **Anéis de chuva** com `densidadeAneisChuva(clima.chuva)`: zero sem chuva;
  um anel por célula sorteada (~1,1 u), que abre e some em ~0,9 s, pelo relógio
  da água.
- **Rastro da criatura (A5b): envelope tangente do histórico.**
  `avancarRastroAgua` guarda até 24 epicentros em coordenadas de mundo e no
  relógio da água. Mede **U = deslocamento real / dt − corrente visual local**
  (inclui a pluma), emitindo a cada 0,35 u de distância relativa integrada no
  tempo. Parado no rio deixa esteira a jusante; parado no lago não emite passos;
  acompanhando a água quase não marca e contra ela marca mais. Não altera
  `Agua.rio`. O vetor `{dx, dz}` guarda U em u/s, não só a direção.
  **B51b:** os bichos da água entram na mesma lista — o arranque e a fuga do
  peixe e o mergulho do sapo viram epicentros de ação
  isotrópicos (força 0,3–0,55; no máximo 4, no fim da lista, sobre o rastro
  mais velho dela; `MicrofaunaView.ondas`), a ondulação antiga em vez do anel
  desenhado por cima ([criatura](criatura.md#comida-mínima-e-microfauna-e3d)).
  A origem fica 0,45 u à frente do eixo pela **orientação do corpo**, separada
  do deslocamento. Parado contra fluxo usa a **frente hidrodinâmica**, oposta
  à corrente, mesmo se olhar para outro lado.
  Cada emissão abre uma onda **circular** de raio 0,22 + c·idade,
  c = min(0,65; 0,38·|U|). Uma gaussiana concentra energia perto da tangência
  **radial·Û = c/|U|**, mais larga ao nascer para ligar frente e ombros.
  O envelope da sequência faz a esteira e as curvas (fora abre, dentro comprime),
  sem braços retos nem setas recortadas. É uma aproximação estilizada de ondas
  tangentes, **não uma simulação física literal de Kelvin**; c adapta-se para
  também representar o rio mínimo de 0,3 u/s.
  A crista soma inclinação radial à normal de refração, R2 e cáusticas, limitada
  a 0,14 no total do rastro; a capilar B2 fica presa ao mundo e o rastro não a altera.
  A espuma é fraca, fosca, quebrada e advectada no referencial de cada emissão;
  crista e espuma recebem destaque discreto de 1,15× na amplitude, sem mudar
  forma, transporte ou duração. As cáusticas cedem suavemente perto da crista,
  sem apagar a camada do leito.
  Centros e espuma descem com o fluxo do fragmento (v·idade), e a vida cai de
  3,6 para 3,6 / (1 + 0,9 v) s. Ações (entrada, pulo, pouso, ataque) são
  isotrópicas, com vetor zero e raio 0,18 + 0,65·idade.
  Seco, voo e teleporte não ligam trechos; relógio reiniciado limpa o histórico.
  O contato sutil do corpo e dos quatro pés soma-se ao rastro, orientado pelo
  olhar e pelos ossos do modelo. Não há estados como gelo.
- **Pedra e tronco:** `obstaculosNaAgua` filtra, uma vez por chunk, as rochas
  e troncos caídos da flora que tocam a água fixa (a flora não nasce em célula
  d'água, então ficam na margem); por quadro, `obstaculosPerto` manda ao
  shader os mais perto da criatura. Linha de contato, anéis lentos e, no rio,
  a espuma escorrendo corrente abaixo. Este é o desenho do **RASTRO NA ÁGUA
  ANTIGO**, de novo o padrão desde o B45c ([o rio de antes](#b45c-o-rio-de-antes));
  o R8 e o B45 (abaixo) ficam no botão só para comparar.

**Perfis** (`fluidezAgua` em [`qualidade.ts`](../../web/src/qualidade.ts),
só uniforms, nenhum programa novo na troca): correnteza, pluma, corredeiras e
rastro em todos, com 24/12/6 epicentros recentes em ALTA/MÉDIA/BAIXA. O perfil
menor encurta o comprimento, preservando vizinhos e tangências em vez de
pontilhar o caminho inteiro; ALTA 2 camadas de chuva, 12 obstáculos e marolas; MÉDIA 1 camada, 6
obstáculos e marolas; BAIXA 1 camada, sem obstáculos nem marolas.
**Custo:** nenhum alvo, passe, textura ou malha novo; troca de perfil só por
uniforms. O laço rejeita fragmentos longe da crista/cápsula antes das
exponenciais e ruídos. Pior caso com emissões sobrepostas: dois ruídos por
emissão ativa (até 48 no ALTA), além da fluidez existente; chamadas iguais
não significam custo por pixel igual. Consulta CPU local de água fixa + fluxo
visual com duas bocas: ~0,043 ms; avanço do histórico: ~0,005 ms (médias de
10 mil consultas em Node, não FPS de GPU). Bocas têm cache espacial de 32 u.
**B39:** as bocas de cada célula de 32 u da janela saem do Worker, no
estático da janela ([`bocas_janela`](../../web/src/sim/mapa/bocas_janela.ts),
chave `OTIM.bocasDoWorker`), com as mesmas bocas na mesma ordem; a thread
principal só copia (fora da tabela, consulta como antes). Perto da divisa de
uma bacia (256 u), a caixa de 96 u da consulta pedia uma fileira de bacias
frias na thread principal: ~65–80 ms em Node e 90 ms de `luz_agua` no S24
([teste](../../web/tests/bocas_janela.test.ts)).
**B52:** o mesmo para as bacias inteiras: o estático da janela leva as
bacias que a janela (com 64 u de folga, `MARGEM_BACIAS`) pode pedir,
descritas no Worker e copiadas (não transferidas), e a thread principal as
põe na memória da hidrografia dela (`instalarBacias`, chave
`OTIM.baciasDoWorker`) antes de montar a água da janela. Sem isso, a primeira
consulta perto de uma bacia fria traçava os rios no quadro: a mancha dos
vivos (R14b) e a flor do cenário pedem a margem da grama de um quadrado de
32 u novo (`crescerDaGramaEm` → `aguaPodeTocarArea`), ~45–68 ms na fase
`agua` do headless, sempre no mesmo instante da sessão. Mesmas contas: a
água e a grama saem iguais ([teste](../../web/tests/bacias_worker.test.ts)).
FPS e custo por pixel na GPU do celular não foram medidos: conferir
`?debug=1` no aparelho.
Os [testes](../../web/tests/agua_fluidez.test.ts) cobrem as regras, o declive
na semente 42, o atributo nos chunks e na divisa, os perfis e a forma do
shader. Não provam movimento nem FPS.

## Esteira no rio (R8)

Conceito fechado em 2026-12-17 ([mundo](../conceito/mundo.md#árvores-caídas-contato-e-rio--conceito-fechado-2026-12-17)).
Regras e espelho da forma em [`sim/agua_esteira.ts`](../../web/src/sim/agua_esteira.ts);
desenho no shader da lâmina ([`agua_relevo_view.ts`](../../web/src/agua_relevo_view.ts),
`aguaEsteiraV`), só por uniforms.

- **Por que o rastro antigo ficava torto:** cada fragmento usava a **sua**
  correnteza (o atributo `fluxoAgua` interpolado). A pedra e a raiz do tronco
  ficam na beira, onde o N2 zera a velocidade; com velocidade zero
  `fluxoVisual` devolve direção (0, 0) e o shader caía no padrão (0, 1): o
  rastro apontava para +Z do mundo e girava de um fragmento para o outro. E o
  tronco era um círculo em volta da raiz (na margem), não o tronco que entra no
  rio. Pela mesma beira parada, a força (`corre`) quase zerava: daí o "quase
  não aparece".
- **Pedra e tronco:** `obstaculosNaAgua` (no chunk, também no Worker) guarda a
  **cápsula** do objeto (`capsulaDoItem`: a pedra pelo giro na
  escala 1, ~1,7 × 1,2 u de pegada; o tronco da raiz à ponta, `COMPRIMENTO_CAIDO` em +X girado) e a
  **correnteza no objeto** (`correntezaNoObstaculo`: a mais rápida entre o
  centro, o tronco e uma volta a 1,4 r — o lado do rio, não a beira parada; sem
  as bocas da pluma). O shader desenha, preso ao objeto e alinhado a essa
  correnteza: a **faixa de espuma branca na frente** (a casca olhando rio
  acima, largura 0,07 + 0,22 k), os **dois braços do V** saindo das pontas
  laterais (meio-ângulo tg 0,42 → 0,30 no rápido, comprimento até 8 u), um miolo
  turbulento logo atrás e cristas transversais paradas dentro do V (só na
  normal). A espuma desce pelo V com a água; o V fica parado. Força
  k = √suave(0,05; 1,2; v): zero no lago, ~0,5 a 0,4 u/s, cheia a 1,2 u/s.
  No lago e no remanso ficam a linha de contato e os anéis lentos de antes.
- **O animal:** `avancarEsteira` (velocidade real filtrada, 0,12 s) decide
  **andando ou nadando** (> 0,15 u/s, molhado) → um **V** preso ao peito
  (0,45 u à frente), na direção do passo em relação à água (contra a corrente,
  a água que passa por ele), forte já a passo (0,7 + 0,3 pela velocidade);
  **parado** → **anéis que se abrem** do corpo alongado pelo olhar, um a cada
  1,1 s (raio 0,35 + 0,55·idade, três vivos), levados pela correnteza. Vau
  raso marca menos (0,55 a 3 cm, 1 a 20 cm). O envelope do histórico (A5b), os
  respingos (A5d) e o contato das patas continuam por baixo.
- **Botões** (⚙ › TESTES DA VERSÃO): RASTRO NA ÁGUA (hoje ANTIGO → R8 → B45,
  [B45c](#b45c-o-rio-de-antes); no ANTIGO o shader roda o laço de antes, com o
  círculo) e LOBO NO RIO COM PEDRA (`pedraNoRio`: a pedra no rio mais rápido da
  janela, senão o tronco; o lobo vai para o lado dela, na água rasa se houver).
- **Perfis:** os mesmos 12/6/0 obstáculos de ALTA/MÉDIA/BAIXA (no BAIXA, sem
  V de pedra); o V e os anéis do animal em todos.
- **Custo:** nenhum passe, textura, malha ou programa novo; troca NOVO/ANTIGO
  e intensidade só por uniform. Uniforms do fragmento: o `vec3 uAguaObst[12]`
  saiu e entraram `uAguaObstSeg[12]`, `uAguaObstFlu[12]` (vec4), três vec4 do
  animal e um vec2 — +16 vetores; o programa da lâmina fica com ≤ 175 vetores
  ativos (vértice e fragmento somados, conta por cima, no headless), abaixo do
  mínimo de 224 do WebGL2 para o fragmento. Por fragmento de água: por obstáculo, a
  distância à cápsula (~12 operações) e a rejeição; só perto da casca ou
  dentro do V entram as exponenciais e dois ruídos de valor (o laço antigo
  tinha o mesmo tanto); o animal soma um V e até três gaussianas. CPU: a
  correnteza do objeto sai no chunk (Worker); por quadro, um passo de
  `avancarEsteira` (dezenas de operações). FPS no aparelho não medido.

[Testes](../../web/tests/r8_esteira.test.ts): V alinhado à correnteza do
objeto (gira junto), espuma do lado de onde vem a água, força crescendo com a
velocidade, pedra da beira pegando a correnteza do lado do rio, tronco como
cápsula, uniforms, V do animal andando e contra a corrente, anéis parado e
abrindo, seco/no ar/teleporte e os botões. Captura por software (semente 42):
NOVO mostra a espuma na frente da pedra e o braço do V rio abaixo, e o V/anéis
do lobo; ANTIGO quase nada. Não provam movimento nem FPS no celular.

## Rastro na água (B45)

O R8 ficou mal: no rio, a pedra e o tronco abriam **anéis que subiam contra a
corrente** (o `aguaAneisContato` de antes, que no rio a 0,3 u/s ainda saía a
65%), e o animal ganhou um V próprio no peito, empilhado sobre o envelope dos
epicentros (A5b), que já fazia o V e só estava fraco. O B45 refaz os dois a
partir do que existia, pelo comportamento de esteiras reais; foi o padrão do
RASTRO NA ÁGUA até o B45c, que voltou ao ANTIGO (o B45 e o R8 ficam no botão, no mesmo shader). Forma e
números em [`sim/agua_esteira.ts`](../../web/src/sim/agua_esteira.ts) (espelho
sem ruído: `obstaculoB45Em`, `ondaEpicentroB45`, `redemoinhosKarman`); desenho
em `aguaObstaculoB45` e no laço dos epicentros de
[`agua_relevo_view.ts`](../../web/src/agua_relevo_view.ts).

- **Obstáculo fixo (pedra, tronco):** no referencial do objeto o rio é uma
  fonte parada numa correnteza v, e o padrão é **estacionário nele** (a
  esteira de um barco vista do barco). Rio acima, a **almofada**: lombada no
  peito (a água sobe ~v²/2g), espuma cheia na casca e em flocos mais fora, e
  os "bigodes" escorrendo pelos ombros; no tronco, a face de montante
  inteira (a silhueta pela lateral: o ponto do segmento com a mesma lateral).
  Dos lados, as **ondas paradas em V**: braços das pontas laterais, abrindo
  rio abaixo na meia-abertura de Kelvin (tg 0,354, 19,5°) e fechando até
  ~12° (tg 0,21) de 0,6 a 1,6 u/s, como a esteira de barco rápido (Rabaud &
  Moisy 2013); cristas divergentes de λ ≈ 0,43 v² por dentro de cada braço,
  espuma na crista perto do vértice, e transversais de λ = 2πv²/g entre os
  braços (só na normal). Rio abaixo, a **esteira turbulenta**: o corpo (largura
  ~meia·(0,85 + 0,3√sd)) e as linhas de cisalhamento das bordas, com fios de
  espuma esticados na correnteza e levados a 0,9 v, e **redemoinhos de von
  Kármán** alternados (Strouhal 0,2: espaço a = 4,25 D, de 1,6 a 5 u,
  fileiras a 0,28 a; descem a 0,85 v, a superfície afunda no miolo, espuma
  em espiral quebrada pelo ruído), que se desfazem rio abaixo. Objeto largo
  (tronco atravessado): o miolo fica abrigado, a espuma mora nas bordas.
  **Nada anda para montante:** as ondas não dependem do tempo; só fios e
  redemoinhos andam, rio abaixo. Forças pela velocidade no objeto: almofada
  suave(0,08; 1), V suave(0,3; 1,3), esteira suave(0,05; 0,9) — no rio lento
  (~0,3 u/s) quase sem V, só leve esteira. Os anéis de contato que se abrem
  ficam só na água parada (v < 0,12, somem de 0,03 a 0,12).
- **O animal:** o mesmo envelope de epicentros (A5b), agora no referencial da
  **água**: cada epicentro guarda a correnteza onde nasceu (`cx, cz`, no zw de
  `uAguaEpicentrosDir`, que virou vec4 — mesmo registro) e o centro deriva com
  ela; c = |U|/3 (teto 1,2 u/s), então o envelope abre em asin(1/3) =
  **19,47°**, o ângulo de Kelvin (a energia anda na velocidade de grupo,
  metade da de fase), com uma segunda crista por dentro (as divergentes,
  λ ≈ 0,43 U²), amplitude ×1,7 e vida 3,6 / (1 + 0,5|c|) s. Por cima, a
  **proa** (`proaAnimal`): a ferradura da onda de proa no peito (0,18 u de
  lado a 0,45 u de frente pela água que passa), com espuma, abrindo para trás
  no ângulo de Kelvin, e as transversais de λ = 2πU²/g atrás — tudo pela
  velocidade **relativa à água** (`relX, relZ` filtrados em `avancarEsteira`),
  então parado no rio ele vira obstáculo (proa rio acima, V rio abaixo) e
  nadando a favor da correnteza quase não marca. No rio o V, as ondas e os
  anéis do animal parado (os do R8, agora a 1·v) **descem com a água**.
  Teto da inclinação do rastro: 0,22 (era 0,14).
- **Botões:** RASTRO NA ÁGUA (ANTIGO → R8 → B45 desde o B45c); LOBO NO RIO COM
  PEDRA; LOBO NO TRONCO NA ÁGUA; LOBO NADANDO NO RIO e NA ÁGUA PARADA
  (`rotaDeNado`: trecho reto ≥ 3 u, rio acima no rio).
- **Custo:** nenhuma uniform, passe ou programa novo (o vec2 dos epicentros
  virou vec4 no mesmo registro). Por obstáculo, a rejeição antes de ruído e
  exponencial; dentro da esteira, até três ruídos de valor e dois
  redemoinhos (um `atan` cada).

[Testes](../../web/tests/b45_rastro.test.ts): rio acima do obstáculo nada
além da almofada, em qualquer hora; V e transversais estacionários; V preso
ao objeto (anda e gira com ele); Kelvin no comum e mais fechado no rápido;
rio lento sem V; von Kármán alternado descendo a 0,85 v; almofada ao longo
do tronco; envelope do animal a ~19,5°; epicentros e anéis descendo com a
água; parado no rio, proa rio acima; uniforms e botões.
FPS no aparelho não medido.

**Capturas** ([`docs/estudos/agua/`](../estudos/agua/), semente 42, render por
software): `banco_b45.jpg`, `banco_r8.jpg` e `banco_antigo.jpg` são o GLSL
real da lâmina (`aguaObstaculoB45` e o laço dos epicentros, extraídos do
material) sobre água plana de 12 × 6,75 u, correnteza para a direita: pedra a
0,35 / 0,8 (e +0,6 s: a esteira anda, o V fica) / 1,4 u/s, tronco a 35°, o
animal nadando no lago, rio acima, atravessando, parado no rio e no lago. No
jogo (câmera parada, de cima): `lago_r8_b45.jpg` (R8: duas faixas claras
retas; B45: V de espuma quebrada em arcos, mais fechado), `rio_r8_b45.jpg`
(rio acima, 1,2 s depois de entrar: o anel da entrada descendo com a água, o V
ainda curto sob os riscos da correnteza), `tronco_r8_b45.jpg` (a espuma da
almofada por toda a face de montante), `pedra_r8_b45.jpg` (a pedra do botão
fica sob um salgueiro na semente 42: quase nada nas duas) e
`antes_pedra_r8_jogo.jpg` (a 0.1.107 na câmera do jogo). Pedras e troncos
nascem na margem: metade do padrão cai em terra ou sob o capim; por isso os
botões preferem o objeto com mais água em volta.

### B45b: o objeto meio afundado, o V no rio e a espuma

- **Seção na linha d'água** (`secaoPedra`, `secaoTronco` em
  [`sim/agua_esteira.ts`](../../web/src/sim/agua_esteira.ts); `secaoDoItem` em
  `obstaculosNaAgua`, no chunk e no Worker, junto com a correnteza): o padrão
  nasce do corte do objeto no nível, não da pegada no chão. Pedra: meio
  elipsoide de altura 0,78 × escala (`ALTURA_PEDRA`) sobre a base do item; com
  h = nível − base, o corte encolhe por √(1 − (h/H)²) (a esfera de raio R corta
  √(R² − (nível − centro)²)) e a força cai por √(1 − h/H). Base acima da água
  (pedra da beira em chão seco): a pegada inteira. Tronco: o cilindro inclinado
  (raio 0,28 × escala) só corta onde |nível − eixo| < raio — a cápsula fica
  nesse trecho, com a largura √(raio² − (nível − eixo)²); a raiz em terra sai, e
  todo acima da água (ponte) não marca. Na semente 42, das ~31 peças na água,
  a maioria das pedras fica com força 0,3–0,8 e 6 ficam submersas.
- **Inteiro abaixo da água:** só o "boil" (`aguaFervuraB45`, espelho
  `fervuraEm`): lombada larga e lisa 0,3–0,8 r rio abaixo, manchas claras que
  sobem levadas pela água, sem anel, contato nem V; some com ~0,25 + 0,5·H de
  lâmina por cima e na água parada.
- **Sem uniform nova:** no B45 o tamanho de `uAguaObstFlu.xy` leva a força
  (0..1) ou, acima de 1,5, 2 + a fervura; `.w` segue com o r do corte. R8 e
  ANTIGO recebem a direção unitária.
- **V do animal no rio:** a onda do epicentro ganha `ganhoRioEpicentro`
  (1 + 0,9·suave(0,1; 0,8; |c|), até 1,9×) e vive 3,6/(1 + 0,3|c|) s (era
  0,5|c|): no rio ela lê pelo menos como no lago (teste), por cima dos riscos
  da correnteza.
- **Pedra e tronco da margem pela metade:** diagnóstico na semente 42 (8
  objetos de rio): de 18% a 86% do padrão cai sobre água, e **nenhum** ponto
  sobre água fica sem triângulo da lâmina — não há corte pela beira da malha
  nem pelo anel seco; o que falta é terra, e fica.
- **LOBO NO RIO COM PEDRA:** `pedraNoRio` ganhou o predicado `aberta` (o
  `abrigoEm` do `main` < 0,2 no centro e a 1,5 e 3 u rio abaixo): a pedra a
  céu aberto vence a de baixo do salgueiro; a submersa (só ferve) fica por
  último.
- **Espuma:** a 720p (S24 por software) a espuma mais clara do V lia bege e
  translúcida, p98 a 1,32× a luminância da água. A cor sobe 1,3× a irradiância
  (`ESPUMA_BRILHO`: a espuma espalha mais luz que a água lisa) e a espuma do
  fluxo e do rastro cobre por 1 − (1 − e)^1,4 (`ESPUMA_CURVA`), com teto 0,99
  (`uAguaEspumaForca` × 2,2): p98 a 1,41× e 8% da área clara (era 2,8%), no
  mesmo quadro do nado. A cor `#eaf4dc` e a força 0,45 do estilo não mudaram.

[Testes](../../web/tests/b45_rastro.test.ts) (B45b): raio da esfera cortada,
força caindo, submersa só fervendo, tronco no trecho molhado, corte em
`obstaculosNaAgua`, a força no tamanho da direção, onda no rio ≥ no lago, céu
aberto no botão. Capturas: `banco_b45b.jpg` (GLSL real, B45 × B45b: pedra 3/4
afundada, submersa, tronco), `nado_rio_b45_b45b.jpg` (0.1.125 × B45b, LOBO
NADANDO NO RIO) e `pedra_botao_b45_b45b.jpg` (o botão: antes sob o salgueiro,
depois a céu aberto, com o capim da beira na frente). FPS e cor no aparelho
não medidos.

### B45c: o rio de antes

O operador reprovou o R8/B45/B45b no teste guiado (espuma amarelada que
"corre contra o rio" como uma camada à parte, V das pedras "bugado", V do
animal "tudo muito errado") e pediu o modelo suave antigo, "aquele que
ainda tinha espuma e rastro". O **ANTIGO** (o de antes do R8, 0.1.106) volta
a ser o padrão do RASTRO NA ÁGUA (`ESTILO_RASTRO_AGUA.modo`, botão ANTIGO →
R8 → B45 só para comparar, chave nova `galapago-teste-rastro-agua-b45c`: o
B45 guardado antes não vale). A refeita do rastro fica para depois da fila,
partindo deste sistema, não de uma camada separada.

- **Conferido contra a 0.1.106** (`git show a1655b9:…`): o laço dos
  epicentros fora do B45, o contato parado (corpo e patas) e o laço dos
  obstáculos (círculo, anéis, almofada e rastro A8c pela correnteza do
  fragmento) são os mesmos. Vazavam para o ANTIGO e voltaram: a curva
  1 − (1 − e)^1,4 e o teto × 2,2 da espuma do fluxo e o brilho 1,3× da
  espuma (B45b; agora só no B45), e a **lista de obstáculos** — o B45b corta
  pela seção na linha d'água e o R8 toca pela cápsula do tronco; o ANTIGO usa
  a de então (`obstaculosDoModo`: `foraDoAntigo` = tronco que só toca pela
  cápsula; `soAntigo` = sem seção, como a pedra funda demais ou o tronco-ponte).
  Os anéis do animal parado do R8/B45 não acendem no ANTIGO; fica o contato
  antigo (anéis curtos do corpo e das patas).
- **Espuma mais branca** (só no ANTIGO): a cor `#eaf4dc` e a luz que a acende
  vão ESPUMA_BRANCA = 0,7 para o neutro na mesma luminância (a margem também:
  é a mesma espuma). Na conta com a cor do sol do estilo (`#ffe0a8`, linear),
  a espuma ia a azul/vermelho 0,34 (amarelada) e fica em 0,75, com a mesma
  luminância (0,68).
- **Intensidade:** o botão saiu; `GANHO_RASTRO_AGUA` = 1 vale para o R8/B45
  da comparação. O ANTIGO não tem ganho: é o da 0.1.106, que pela conta do
  shader dá ~0,6 da espuma do B45 SUAVE no lago e ~0,35 no rio (o B45 tinha
  amplitude × 1,7, espuma 0,75 em vez de 0,48 e o ganho do rio até 1,9×) —
  equivale a um ganho de ~0,2–0,35 no B45, abaixo do SUAVE (0,6).
- **Custo:** no ANTIGO o shader pula o padrão do B45 (almofada, V, esteira e
  dois redemoinhos por obstáculo) e a proa; nenhuma uniform nova.

[Testes](../../web/tests/b45c_agua_antigo.test.ts): ANTIGO padrão, a espuma
do B45b fora do ANTIGO, os laços da 0.1.106 e as duas listas de obstáculos.
Capturas (render por software, semente 42, o mesmo ponto do rio, 11 h):
`rio_b45c_0106.jpg` (0.1.106, agora e o B45 para comparar; parado e depois de
nadar 2 u): na água em volta do lobo a diferença média para a 0.1.106 é
1,7/765 por pixel e 1,4% dos pixels mudam mais que 12 (flores e microfauna de
outros lotes); o B45 mostra os anéis amarelados que o operador viu. Nesse
trecho calmo a espuma é fraca demais para medir o branco no print. Cor no
aparelho e FPS não medidos.

### B45d: o ANTIGO fixo e a cor da espuma

Aprovado no TG1 como **a referência** (o rio de antes, o modelo antigo de
espuma e ondulação): o botão RASTRO NA ÁGUA, a chave e o `?rastroAgua=`
saíram; `ESTILO_RASTRO_AGUA.modo` fica no ANTIGO (o R8 e o B45 seguem no
shader só até o estudo AC16 da água). Só a **cor** mudou, no ANTIGO — forma,
cobertura e movimento são os mesmos:

- **Espuma um pouco mais visível** (parecia transparente/sutil demais): a cor
  de antes × `ESPUMA_ANTIGO_BRILHO` = 1,18 (a da beira, das pedras, do
  rastro, da corredeira e da chuva).
- **Riscos da correnteza mais suaves** (os contornos orgânicos que mudam o
  tempo todo): onde o risco é a espuma do pixel (`aguaRiscosLinha` ÷
  `aguaEspumaLinha`, à 4ª potência, para não pegar a espuma das pedras e da
  corredeira), a cor vai `RISCOS_SUAVE` = 0,35 para a da água ali — o
  meio-termo. Nenhuma uniform nova; uma variável e três contas no fragmento.

Teste guiado `b45d_rt1_retoques` (passo do rio com pedra). Cor no aparelho não
medida.

## Medição da luz da água (AC16)

O [estudo AC16](../estudos/agua/README.md) mede onde a água gasta. O jogo não
muda: [`agua_medicao.ts`](../../web/src/agua_medicao.ts) põe, no começo do
fragmento da lâmina, `#define`s que recolocam os trechos de hoje
(`AGUA_R8_B45`, `AGUA_CAUSTICA_RUIDO`, `AGUA_REF_DESFOQUE`); as chaves
`OTIM.aguaCodigoR8B45`, `aguaCausticasNoShader`, `aguaReflexoDesfoque` e
`aguaPocasComRaio` (ligadas) e `aguaReflexo16Passos` (desligada) só o TESTE
DE GPU troca, nas dez etapas `agua-*` depois de `agua-luz`. A chave das
poças vale só na lâmina das poças e da cheia (`AGUA_SEM_RAIO`).

**Cáustica nova** (escolha, desligada): `OTIM.aguaCausticaNova` troca os dois
ruídos de valor por uma rede de células numa textura de 128² que repete
(`pixelsCaustica`, F2 − F1 de Voronoi numa grade que dá a volta), lida duas
vezes em escalas e derivas diferentes, com o mínimo das duas; mesma força,
profundidade e turvo. Botão CÁUSTICA (ATUAL/NOVA) em ⚙ › TESTES DA VERSÃO e
teste guiado `ac16_caustica`.

## AC17: água mais leve, como opções

Pelo 2º TESTE DE GPU da 0.1.169 (S24, completo, céu limpo). Regra do
operador (2026-12-18, depois de reverter o AG1): **toda mudança na água entra
como opção** em ⚙ › TESTES DA VERSÃO, desligada; o padrão é a água de hoje e
o shader não muda.

- **ÁGUA SEM R8/B45** (desligada): troca `OTIM.aguaCodigoR8B45`, que tira do
  programa da lâmina os ramos do R8 e do B45 (`AGUA_R8_B45`); o ANTIGO é fixo
  e eles nunca rodam, então a imagem é a mesma (1,9 ms no teste). Recompila
  no próximo desenho.
- **ANÉIS DE CHUVA** (2 GRADES / 1 GRADE): `OTIM.aguaChuvaUmaGrade` põe o
  uniform `uAguaChuvaCamadas` em 1 no ALTA (refeito a cada lâmina, em
  `copiarFundoAgua`). Os 0,8 ms vieram de um teste sem chuva, onde o trecho
  dos anéis nem roda (`uAguaChuva > 0` é uniforme): ruído. Na chuva uma
  grade só teria 0,81 células por u² contra 2,37 das duas (0,81 + 1,56):
  ~1/3 dos anéis — por isso fica a de hoje por padrão e vai ao teste guiado.
- **REFLEXO** (DE HOJE / SÓ DO CÉU / 16 PASSOS; `definirEscolhaReflexo`): SÓ
  DO CÉU tira o raio e a cópia da profundidade (poupou 4,3 ms; as árvores
  somem do espelho); 16 PASSOS corta o raio do ALTA de 32 para 16 (~1,1 ms,
  ruidoso). Só uniforms e a cópia.
- Teste guiado `ac17_reflexo` (3 passos) no lugar LEVAR À BEIRA DO LAGO COM
  ÁRVORES (`sim/beira_reflexo.ts`: a árvore da margem com a água entre ela e
  a câmera; ela no seco do lado da câmera) e no LOBO NO RIO COM PEDRA.
- **Etapas da água no TESTE DE GPU:** saíram `agua-sem-refracao`,
  `agua-sem-causticas` e `agua-reflexo-sem-desfoque` (não mediram nada; as
  chaves e o shader ficam). As da chuva só entram com poças na tela
  (`agua-sem-pocas`, `agua-pocas-so-ceu`) ou chovendo
  (`agua-chuva-1-camada`); cada uma sai quando a escolha já é ela. O teste
  espera os programas prontos antes de medir ([web](web.md#teste-de-gpu)).

## AG1b: contorno na linha d'água, como opção

O AG1 (0.1.175, `b025d2f`) fazia a espuma e o anel do ANTIGO nascerem na seção
do objeto na linha d'água; foi revertido no `acf498b` depois que o S24 mostrou
a água quebrada (lâmina sobre a lama da margem, riacho em degraus por cima do
lago). Volta como **CONTORNO NA LINHA D'ÁGUA** em ⚙ › TESTES DA VERSÃO
(`OTIM.aguaContornoLinha`, `?contornoLinha=1`), **desligada por padrão**.

- Ligada, [`agua_contorno_linha.ts`](../../web/src/agua_contorno_linha.ts)
  troca no JS (no `onBeforeCompile`) o laço dos obstáculos do ANTIGO pelo do
  AG1: a cápsula da seção (`secaoPedra`: domo cortado no nível, raio
  √(R²−h²); `secaoTronco`: o trecho que cruza a água) e a força pela parte de
  fora no tamanho de `uAguaObstFlu.xy`; `obstaculosDoModo(…, linha)` deixa de
  fora o objeto sem seção e o inteiro submerso; a chave de programa ganha
  `|ag1b` e recompila no próximo desenho. Espelho sem ruído: `contornoAntigoEm`.
- Desligada, o fragmento é byte a byte o de hoje (não há `#ifdef`; o teste
  `ag1b_contorno_linha` confere o hash) e os uniforms também.
- Lugares LEVAR À PEDRA MEIO AFUNDADA e LEVAR À PEDRA SUBMERSA
  (`pedraPorFundura`); teste guiado `ag1b_contorno_linha` (as duas pedras e a
  margem com lama, com CÁUSTICA ATUAL/NOVA).
- **Causa da água quebrada (2026-12-18):** não reproduz no SwiftShader. O
  código antes do AG1 (`b025d2f^`; o `ff40b85` da 0.1.174 é um commit de
  roteiro posterior e já contém o AG1), o AG1 e o `main` desenham o mesmo no
  encontro de riacho com lago (≈ x 158, z −70 e x 50, z −79, semente do mundo 20261130, ALTA):
  ≤ 0,4 % dos pixels diferentes, no capim ao vento. O programa da água tem 5
  samplers (limite 16). O único trecho do AG1 que toca toda a lâmina é a
  cáustica NOVA fixa (textura com mipmap); ela segue escolha (CÁUSTICA, ATUAL
  por padrão), e o teste guiado a separa do contorno no aparelho.

## Respingos de caminhada (A5d)

[`sim/agua_respingos.ts`](../../web/src/sim/agua_respingos.ts) mantém gotas
balísticas, separadas das ondas/espuma do rastro A5b. Nasce uma rajada na
descida de cada pata que toca a lâmina local; em água mais funda, a elevação
da passada rearma o contato mesmo sem tirar o pé da água. O jogo lê os ossos
**FFL/FFR/FFBL/FFBR**, após o mixer (o GLTFLoader remove os pontos dos nomes
originais). Para o baixo peito, lê **Torso3 − 0,14 u**; só quando a água o
intercepta há um pulso a cada 0,45 u percorrida. Cada ponto consulta seu leito
e nível (`nivelContatoRespingo`): a lâmina fixa analítica vale até a borda
desenhada, mesmo com o centro da célula seco; nos selos a mesma máscara
contínua da malha (`pesoAguaEditavel`) passa para a grade viva, e trecho solto
seco não herda água fixa escondida. A passada é medida pela altura sobre o
leito local, então rearma também em encosta. O contato sutil das patas da A5b
recebe os mesmos quatro pés.

- Só em deslocamento real na superfície, sem ataque nem voo. Parado no rio
  mantém o rastro à jusante, mas não gera respingos de caminhada. Seco,
  contato ausente, teleporte e descontinuidade do relógio não emitem.
- A sim anda em passo fixo de 60 Hz e o desenho pode ter quadros sem passo:
  a velocidade é medida entre deslocamentos reais (filtro curto), e o
  acumulador do peito é conservado nesses quadros. Impulso, altura e número
  de pulsos são os mesmos a 60, 120 e 144 Hz.
- Origem, velocidade e nascimento ficam no mundo. As gotas sobem e caem
  com gravidade de 7 u/s², até voltar ao nível de origem (vida ≤ 0,65 s);
  não seguem o animal, o olhar, a câmera ou a origem da janela. Não há
  alteração de nível, hidráulica, travessia nem mecânica de natação.
- **ALTA/MÉDIA/BAIXA:** teto de 96/48/24 gotas vivas e 6/4/2 por contato.
  Trocar perfil corta o pool ativo também; todos conservam gotas.
- [`agua_respingos_view.ts`](../../web/src/agua_respingos_view.ts) usa um
  único `Points`, geometria/material fixos, sem textura nem alvo/passe novo.
  Buffers de posição/forma: 1.920 bytes, reaproveitados; upload só com gotas
  vivas. Desenho translúcido frio com pequeno brilho, na luz real da cena
  ([A6](#estados-e-fechamento-a6)), teste de profundidade
  ligado e escrita desligada. A caixa móvel
  das partículas de clima não é usada nos contatos.

[Testes de regras](../../web/tests/agua_respingos.test.ts) cobrem emissão,
seco, parado, voo, teleporte, entrada/saída, encosta, borda analítica com
centro seco, trecho solto, cadência 60/120/144 Hz, expiração, determinismo e
teto dos perfis; [teste com o modelo](../../web/tests/agua_respingos_modelo.test.ts)
carrega o GLB real e verifica Walk lento submerso, além da reutilização dos
buffers. Captura por software (lago, rio, Walk real, três perfis): as gotas
aparecem junto às patas/peito e somam 1 chamada de desenho, sem triângulo,
geometria, textura ou programa novos. Isso não mede FPS/GPU no aparelho.

## Estados e fechamento (A6)

Conferido em captura por software (semente 42, lobo dentro d'água, 390×844)
no lago do início e no pântano da bacia (−1, 0): dia, pôr do sol, noite de
lua cheia e de lua nova, chuva, neve de dia e de noite, outono, nos perfis
ALTA, MÉDIA e BAIXA. Contorno, leito, reflexo, brilho, anéis de chuva e
rastro seguem a luz e o clima em todos. Dois acertos saíram daí:

- **Pântano parado e turvo.** A hidrografia dá à água fixa um `turvo` (0..1,
  [`turbidezPantano`](../../web/src/sim/mapa/hidrografia.ts)): 1 no lago do
  terminal-pântano e caindo em S até 0 a `RAIO_PANTANO` (18 u) do centro,
  então o rio que chega turva aos poucos, sem fronteira. A lâmina leva o
  atributo `turvoAgua` (mesma fonte do fluxo, com halo: os chunks da divisa
  concordam; o Worker entrega o mesmo buffer). No shader, o corpo d'água vai
  para `agua.turva` e a absorção para `agua.absorcao_turva`
  ([`estilo.json`](../../dados/estilo.json)): o leito some logo abaixo da
  superfície e o que aparece na beira é pardo; sem cáusticas e com 70% menos
  marolas. Reflexo, brilho, rastro e chuva continuam. Nível, travessia e
  hidráulica não leem o `turvo`.
- **Gotas na luz real.** Os respingos (A5d) usavam `luzCena`, que tem piso de
  25% para as partículas e acendia as gotas à noite como bolinhas claras.
  Agora usam `Ceu.luzGotas`: a difusa da cena (hemisférica + luminar pela
  altura dele), escalada para o meio-dia ficar como antes. À noite a gota fica
  só um pouco mais clara que a água; no pôr do sol, menos alaranjada.

Não há gelo: no inverno a água continua líquida, com neve na margem.

**Custo** (`?debug=1` não mede GPU no software; aqui o quadro foi medido com
leitura de 1 pixel antes e depois do desenho, a água enchendo a tela):

| perfil | quadro | sem a água | parte da água |
|---|---|---|---|
| ALTA | ~970 ms | ~690 ms | ~29% |
| MÉDIA | ~510 ms | ~430 ms | ~16% |
| BAIXA | ~315 ms | ~280 ms | ~11% |

O peso cresce com a resolução do perfil (2×, 1,5×, 1×). Desligar uma peça
por vez — refração + cáusticas, reflexo da cena, brilho, fluidez, respingos —
não mudou o quadro além do ruído da medida (±5–10%), então nenhuma peça foi
cortada além dos cortes por perfil já descritos acima. Render por software
não é a GPU do celular: FPS real se confere no aparelho com `?debug=1`.

## Água dinâmica no estilo (A7)

A lâmina da grade viva — poças da chuva, água que escorre ou acumula depois
de cratera/aterro, o trecho solto do rio e o depósito do tiro de teste — usa
o **mesmo material com contorno** dos lagos e rios (`AGUA_CONTORNO`, mesmo
programa): linha d'água com espuma fina e marola de beira, transparência pela
profundidade com cáusticas (A2), reflexo R2, brilho B2, correnteza, marolas,
anéis de chuva, rastro e contato da criatura, anéis em pedra/tronco (A5) e a
turbidez do pântano na costura (A6). Os perfis seguem só por uniforms. A malha
([`geometriaPocas`](../../web/src/agua_relevo_view.ts)) ganhou os atributos
dos lagos, com as regras puras em
[`sim/agua_poca.ts`](../../web/src/sim/agua_poca.ts):

- **Linha d'água.** `margemAgua` é a distância com sinal à curva onde a
  profundidade do vértice cruza `LIMIAR_MARGEM_POCA` (6 mm desde a A7b), pela mesma
  `distanciaMargem` da A1. Na água **empoçada** (célula vizinha ≥ 2–8 cm) a
  profundidade é a do **plano do nível × chão fino** (`profundidadePlana`),
  como nos lagos, com um desfoque curto (~1 u) que arredonda a escada da grade
  de 1 u; a beira fica onde o relevo sai da água e ilhas aparecem. A
  **película** que escorre segue a interpolação entre células e acompanha a
  encosta. A altura dos vértices empoçados sobe até o nível (a lâmina é plana
  até a beira); a hidráulica não muda.
- **Correnteza.** `fluxoAgua` sai de `Agua.fluxo` (vazão) ÷ profundidade
  (`fluxoVisualGrade`, ×0,5 desde a A7b): piso de 2 cm na profundidade,
  parada abaixo de 0,1 u/s (poça parada = marolas, sem riscos), teto de
  1,6 u/s como o rio, e escorrimento rápido (1,2–1,6 u/s) vira até 60% de
  água branca. O rastro da
  criatura lê a mesma correnteza na grade (`correnteVisualEm`).
- **Costura com a lâmina fixa.** Cobertura cheia até a linha d'água; só a
  faixa solta esmaece, complementar à malha fixa, inclusive no vértice seco
  vizinho que a lâmina fixa desenha (herda o nível). Fluxo da faixa: soma dos
  vetores de velocidade da grade e do rio (`misturarFluxos`); turbidez e
  profundidade convergem para as da água fixa. A poça encostada num lago some
  por baixo dele, sem linha d'água por cima.
- **Fundo e reflexo.** A poça chama `copiarFundoAgua` como os lagos: sem lago
  no quadro, ela faz a cópia do fundo e da profundidade (uma por quadro). Sob a
  poça não há leito (`ALFA_LEITO`): a refração não desvia, só absorve.

Conferido em captura por software (semente 42): cratera junto ao lago
enchendo pela faixa solta, poça e escorrimento em encosta; dia, noite e chuva;
ALTA, MÉDIA e BAIXA. Os [testes](../../web/tests/agua_a7.test.ts) cobrem as
regras, a beira redonda de uma bacia em equilíbrio, a direção da correnteza,
os atributos e o programa compartilhado. **Limite:** a grama não lê a água da
grade, então a poça no gramado fica quase toda sob as lâminas
([conceito](../conceito/agua.md#fora-do-que-existe)).

O campo vivo é local, não uma simulação global e persistente de todas as
bacias.

## Correções e desempenho (A7b)

Pedido do operador depois de testar a A7 no celular (2026-12-12). Ele
autorizou mudar as velocidades da simulação e o método, se o resultado fosse
igual ou melhor.

- **A grade só onde o relevo mudou.** O trecho de rio/lago solto em volta de
  um selo é o disco do selo mais `MARGEM_SOLTURA` (1,5 célula), por selo
  (`raioSoltura`; 4,5 no selo de teste, que tinha 8 fixas). A faixa de costura
  passou a 1 célula. Fora disso o rio é fixo, sem custo. Consequência: o
  aterro no leito ainda segura a água sobre ele, mas o rio logo abaixo do
  trecho continua fixo e alimentado pelo lado.
- **Malha das poças barata.** `geometriaPocas` guarda por vértice o que não
  muda enquanto o relevo da janela é o mesmo (chão fino, peso da faixa, água
  fixa do ponto, vizinho fixo e fluxo do rio). A consulta `aguaFixaEm` em cada
  vértice e em 8 vizinhos, refeita várias vezes por segundo, era o grosso do
  custo perto de rios e lagos: numa cratera de beira, refazer a malha caiu de
  ~32 ms para ~3 ms (Node, não o aparelho).
- **Consulta da água barata (M-L1, 2026-12-14).** O ponto mais perto
  da linha do rio (`pontoNoRio`) visita os blocos do rio do mais perto ao mais
  longe e para quando a caixa seguinte passa do melhor; no empate vale o
  segmento de menor índice, como antes. Resultado bit a bit igual:
  `hash_agua.test` guarda os hashes gravados antes da troca.
- **Mesma água com memória fria ou quente.** Toda memória da água devolve
  o valor que guardou, também na primeira consulta (`contextoDoLado` guarda
  em Float32 e devolvia o Float64 da conta só da primeira vez).
  `agua_ordem.test` consulta uma grade de 10 000 pontos com as bacias frias
  (`esquecerBacias`), quente e em ordem embaralhada, em 3 sementes, e exige
  igualdade exata.
- **Uma conta de água por ponto (M-L5, 2026-12-14).** A janela consultava
  o mesmo ponto ~5 vezes (margem, lâmina, viva, campo de relevo,
  `aguaFixaEm`, o halo do vizinho), sempre na treliça de 0,5 u. `aguaEm`
  guarda esses pontos por semente, em duas gerações de até 65 536 (a velha
  cai inteira quando a nova enche): ~4,4 MB no Worker com as duas cheias.
  Janela da semente 42 no Node: a do selo de ~2,7 s para ~1,7 s, as
  vizinhas com água −40 a −50%, as secas iguais. `agua_memo.test` prepara
  a janela com e sem a memória e exige os mesmos dados, número a número.
- **Sem transbordar.** O desfoque que arredonda a beira empoçada agia sobre a
  profundidade inteira: o rio fundo (0,3–0,8 u) contra a margem seca empurrava
  a linha d'água ~1 u para a terra. Agora a profundidade entra no desfoque
  limitada a ±0,1 u e só o desvio volta (`suavizarProfundidade`): a travessia
  fica no lugar e a escada da grade continua redonda. Na cratera de teste, os
  vértices molhados foram de 198 para 107, os mesmos das células com água.
- **Sem anel fixo.** As pedras de escombro do fundo da cratera
  (`escombro: true` no plano da flora) não entram em `obstaculosNaAgua`: com a
  cratera cheia elas ficam submersas, e a linha de contato e os anéis de
  pedra/tronco (A5) desenhavam círculos parados na água.
- **Borda estável.** `criarPocas` desenha uma profundidade visual que segue a
  da simulação com constante de 0,8 s (`relaxarProfundidade`; a célula fixa
  copia direto) e refaz a malha a cada 0,15 s (AC19: em pedaços,
  `obraGeometriaPocas`, até 3 ms por quadro; a lâmina anterior fica até a
  nova acabar, e o que a água muda no meio — fluxo, chão, rios, cheia — é
  copiado no começo, então a malha é a mesma de uma vez; a troca de janela
  ainda a faz inteira; relevo editado no meio larga a obra e começa outra;
  região nova da câmera a recomeça uma vez por obra, e a que mudar depois
  entra na obra seguinte). O pulso da chuva (1/9 da área
  por passo) não chega à borda, e a água que seca some aos poucos. A linha
  d'água fica em 6 mm (era 3): a película da chuva é chão molhado (a umidade
  já escurece), não lâmina.
- **Mais devagar** (regra da simulação, [`agua.ts`](../../web/src/sim/agua.ts)
  e [`agua.json`](../../dados/agua.json)): chuva 0,015 → 0,004 u/s,
  evaporação 0,006 → 0,0015 u/s. O corte da película (`SECO`) foi de 0,002
  para 0,0001: o antigo apagava a película entre dois pulsos e a chuva comum
  (precipitação 0,55) nunca empoçava no plano; só a tempestade empoçava, de
  uma vez. Agora vale a taxa líquida. Na tempestade, 3 cm de água em 15 s (eram
  5 s); na chuva comum, perto de 1 min. A lâmina rasa escorre devagar: de
  `ESCOA_MIN` (3 cm) a `ESCOA_LIVRE` (15 cm), a gravidade da célula vai de 20%
  a 100% (`fatorEscoa`). A água funda nivela como antes e o nível de
  equilíbrio não muda. A suavização do vetor de fluxo caiu de 6 para 2 por
  segundo, e a correnteza desenhada é metade de vazão ÷ profundidade.
- **Trilha na grama** ([`grama_view.ts`](../../web/src/grama_view.ts)):
  a pegada `A` do splat marca a cerda por `smoothstep(0,02; 0,22)` (o
  desenho da trilha mudou na A7d: a grama inclina, sem abrir o chão). O disco da pisada foi de 0,3 para 0,4 u de raio
  ([`superficie.json`](../../dados/superficie.json)): maior que meio texel do
  splat (0,25), então o caminho entre duas linhas de texel também marca e o
  corredor não sai em manchas. A força da pegada e a regra da neve ficam
  iguais (a trilha na neve sai um pouco mais larga). A grama não lê a água.

Os [testes](../../web/tests/agua_a7b.test.ts) cobrem o trecho solto, a chuva
lenta que empoça, o escoamento raso, o escombro, o cache e a profundidade
visual. A forma do shader da trilha está em `vegetacao.test.ts`. Capturas por
software (semente 42): cratera na beira do rio nos três perfis, chuva forte e
trilha. A chuva no headless roda a ~1 fps: o piscar e o FPS reais só no
aparelho (`?debug=1`).

## Chuva, chão molhado, trilha e lama (A7c)

Pedido do operador depois de ver a A7b (2026-12-12).

- **Chuva na janela inteira** ([`chuva_agua.ts`](../../web/src/sim/chuva_agua.ts)).
  Antes chovia só em 24×24 células em volta do animal; agora cada passo molha
  1/`CICLO_CHUVA` (9) da janela de 80×80, um pulso por célula a cada 0,3 s,
  com a mesma vazão. A **gota escorre na hora** (`Agua.chuvaEmFaixa`): desce
  pelo maior declive do chão até `PASSOS_GOTA` (64) células e assenta na
  primeira depressão; a que chega ao rio/mar é sorvida e a que desce até a
  borda sai da janela. O destino por célula fica guardado até o chão ou os
  rios mudarem (cratera e aterro refazem). Sem isso a película (que não
  escorre abaixo de `ESCOA_MIN`) virava um lençol de 3 cm em todo plano e
  encosta da janela — e a malha das poças passava de 40 mil triângulos (~50 ms
  por refeita em Node). Com a gota, a água junta nas bacias e perto do rio;
  as encostas ficam com o chão escuro do splat. Em Node, na janela da semente
  42: o passo da água vai de 0,3 a 0,7 ms com 1–2 mil células ativas em chuva
  longa; a chuva em si, ~0,01 ms.
- **Lâmina só no recorte da câmera.** `regiaoDaCamera` projeta a tela
  (ortográfica, qualquer giro) no chão, com 3 células de margem e passo de 4;
  `geometriaPocas` só monta essas células e `criarPocas` refaz quando o
  recorte muda. Na chuva longa: 2–4 ms por refeita (Node).
- **Faixa nova da troca de janela** ([`continuidade.ts`](../../web/src/sim/continuidade.ts)).
  Fora da sobreposição a água recebe a película e a umidade **medianas** da
  janela anterior (`preencherFaixaNova`, água limitada a `ESCOA_MIN`) e o splat
  recebe a umidade mediana (`preencherUmidadeFora`). Mediana: com chuva, a
  janela toda está molhada e a faixa nova também; uma poça isolada ou o rastro
  da pisada no seco não molham nada.
- **Chão molhado antes da poça** ([`superficie.json`](../../dados/superficie.json)).
  A umidade do chão sobe `chuva_hora` 2,0 por hora de chuva cheia (era 0,5):
  na chuva comum o chão escurece em 10–20 s e a lama começa em seguida; a água
  junta nas depressões depois. No plano, a película só passa da linha d'água
  (6 mm) perto de 1 min, como na A7b.
- **Trilha que inclina e volta.** A pegada só dura na neve: com neve no texel
  (> `NEVE_TRILHA`, 0,05) vale `meia_vida_h` (18 h de jogo, trilha que compacta
  e regra de marcha); fora dela, `meia_vida_sem_neve_h` = 0,15 h de jogo
  (≈ 9 s reais): a trilha fica marcada uns 20 s e a cerda está de pé em menos
  de 1 min. Como a cerda se inclina está na [A7d](#solo-que-absorve-poças-rasas-e-teto-da-chuva-a7d).
- **Lama × poça.** A casca de lama ([`relevo_view.ts`](../../web/src/relevo_view.ts))
  sobe até 5 cm por vértice (1 por célula): a poça rasa sumia sob ela e a funda
  a cortava em polígonos retos. Agora a lâmina com contorno (poças, lagos e
  rios) lê o mesmo splat (`ligarSplatAgua`) e sobe `(1 − cobreNeve)·G·lama`
  mais 1,5 cm (`FOLGA_LAMA_AGUA`): a borda volta a ser a linha d'água
  orgânica. A vala da pisada (afundar o vértice com A alto) vale só na neve;
  na lama ela desenhava a pegada como triângulos.

Os [testes](../../web/tests/agua_a7c.test.ts) cobrem a chuva na janela, a
gota até a bacia, o rio e a borda, a cratera nova, a faixa nova (água e
splat), o chão que escurece antes da poça, o recorte da câmera e as formas do
shader; a pegada curta está em `superficie.test.ts` e a dobra da cerda em
`vegetacao.test.ts`. Capturas por software (semente 42) antes/depois: trilha
logo após passar, aos 20 s e a 1 min; chuva comum aos 10, 20 e 45 s e longe do
animal; lama com poça nos três perfis. Não verificado: piscar e FPS reais no
aparelho (`?debug=1`).

## Solo que absorve, poças rasas e teto da chuva (A7d)

Avaliação do operador sobre a A7c (2026-12-13): a tempestade alagava o mapa
todo, a chuva só juntava onde o animal ficava parado e a faixa nova chegava
seca. Regras em [`chuva_agua.ts`](../../web/src/sim/chuva_agua.ts) e
[`agua.ts`](../../web/src/sim/agua.ts); números em
[`agua.json`](../../dados/agua.json) (seção `chuva`).

- **Encharque regional** (`Agua.encharque`, 0..1): sobe com a intensidade
  (`encharca_s` = 60 s de chuva cheia) e desce sem chuva (`seca_s` = 240 s).
  É da região, não da célula: passa inteiro para a janela nova.
- **Três estágios.** Com o solo seco a chuva só molha (o splat escurece, A7c).
  De encharque 0,2 a 0,6 abrem as **poças rasas isoladas**; de 0,5 a 1 a
  chuva começa a **correr** até as depressões, no máximo `escoa_max` (35%) —
  o resto o solo absorve. Tempestade: poças em ~20 s, alagamento a partir de
  ~45 s; chuva comum: poças em ~45 s, alagamento depois de ~1 min.
- **Poças rasas isoladas** (`bolsao`, `capacidadeBolsao`): microdepressões
  pelo ruído do mundo (manchas de ~2,4 células, limiar `bolsao_limiar`),
  até `bolsao_max` (6 cm), só no chão quase plano e a mais de
  `RAIO_SEM_BOLSAO` (2) células do rio/mar. A gota que cai nela ou numa
  vizinha enche a poça; o que não cabe segue o caminho normal da gota. A
  poça segura a água até a própria borda: acima de `ESCOA_MIN` ela continua
  parada e só o que passa da borda escorre. São ~13% do chão da janela de
  teste (semente 42). Mais rasas que o tapete da grama, elas aparecem no
  chão aberto e entre as cerdas, não sob o gramado denso.
- **Teto da chuva** (`Agua.retido`, `tetoChuva`): a água de chuva guardada na
  janela soma o que a chuva entrega à terra e cai na proporção do que a terra
  perde (evaporação, rio). Acima de `teto` (0,012 por célula de terra ×
  intensidade) a chuva só molha. Na janela da semente 42, 150 s de
  tempestade: 21% da terra molhada e 11% com mais de 5 cm, fundura máxima
  ~0,2 u (antes: 38%, 29% e 0,96 u); chuva comum: 15%, 5% e 0,17 u.
- **Ar úmido.** Com o solo encharcado a água parada evapora a
  `EVAPORA_ENCHARCADO` (30%) da taxa: depois da tempestade o alagamento baixa
  em ~1 min e as poças rasas duram ~1,5 min.
- **Faixa nova já alagada** (`preencherFaixaNova`): além da película e da
  umidade medianas (A7c), as poças rasas da faixa chegam tão cheias quanto as
  da janela anterior e cada célula da faixa recebe a chuva guardada por
  célula de lá (menos a das poças e a película), escorrida na hora até as
  depressões daqui. Na troca de janela em tempestade: a faixa chega com 14%
  molhada e 4% funda, 20% e 8% em 5 s (a mesma faixa com 150 s de chuva
  própria: 26% e 12%); antes chegava sem nada fundo.
- **Trilha penteada, sem abrir o chão** ([`grama_view.ts`](../../web/src/grama_view.ts)).
  A cerda e o cartão (o tapete baixo) do caminho **inclinam de leve**
  (`DOBRA_TRILHA` 0,6 rad, ~34° na ponta) e mantêm tamanho e desenho: as da
  borda para fora do eixo do caminho, as do miolo para o lado que o plantio
  sorteou. A dobra respeita a escala da instância (só a altura escala; antes a
  ponta andava ~1 u de lado e a lâmina deitada parecia 2–5× mais longa). Sem
  empurrar a base (`FORCA_FORA` saiu) e sem amassar o cartão; o cartão lê
  duas amostras a mais do splat só onde há pegada. A normal acompanha a
  inclinação (`BRILHO_TRILHA` 0,8): a grama penteada pega outra luz e é isso
  que desenha a trilha. O chão pisado na grama escurece 6% (era 22%). A
  trilha na neve e a duração da pegada não mudam. Capturas antes/depois
  (semente 42, pegadas injetadas); a trilha que corre na direção da câmera é
  a mais fraca. Na grama alta a ponta tem teto em distância e a alta de vez
  abre e volta em vez de pentear: [V1/B16](#vento-e-passagem-na-vegetação-alta-v1-lote-l8-b16).
- **Captura:** `__GALAPAGO__.simularChuva(intensidade, segundos)` adianta a
  chuva da janela (o headless roda a ~1 fps).

A forma do shader da trilha está em `vegetacao.test.ts`. Os [testes](../../web/tests/agua_a7d.test.ts) cobrem o encharque, o chão que
absorve no começo, a poça rasa que enche sem transbordar, o teto, a chuva
guardada que cai com a evaporação, as microdepressões do mundo (fora do rio)
e, na janela real, o alagamento limitado e a faixa nova já alagada. Capturas
por software (semente 42): tempestade aos 32 e 150 s, perto do rio. Não
verificado: a leitura no aparelho e o FPS (`?debug=1`).

O rio coberto pelo alagamento virou a [A7e](#cheia-dos-rios-e-lagos-a7e).

## Cheia dos rios e lagos (A7e)

Pedido do operador (2026-12-13): na chuva grande a planície alagava e o rio
e a borda dele ficavam mais baixos, à vista. Agora, na chuva longa, rios e
lagos **sobem** e a lâmina do alagamento cobre o rio. Regras em
[`chuva_agua.ts`](../../web/src/sim/chuva_agua.ts) e
[`agua.ts`](../../web/src/sim/agua.ts); números em
[`agua.json`](../../dados/agua.json) (seção `chuva`, `cheia_*`). O ritmo, o
teto e as poças da A7d não mudam.

- **Cheia regional** (`Agua.cheia`, 0..1): só sobe com o solo quase
  encharcado (encharque 0,7 → 1) e chuva forte (`alvoCheia`: chuva comum
  ~0,3, tempestade 1); sobe em `cheia_sobe_s` (90 s) e baixa em
  `cheia_desce_s` (150 s). Passa inteira para a janela nova.
- **Nível:** as células fixas de rio/lago (`rioDeCheia`; o mar não) ficam
  `cheia × cheia_max` (15 cm) acima do normal, em degraus de 2 mm.
  Tempestade: o rio começa a subir aos ~45 s e chega a 15 cm aos ~150 s;
  chuva comum: ~4 cm.
- **Transbordar:** acima do normal, o rio/lago empurra água para a margem
  mais baixa que ele (o mesmo empurrão da fronteira do trecho solto). Na
  janela da semente 42, 150 s de tempestade: a margem até 1 célula do rio
  fica quase toda sob a água e ~25% da segunda; a terra funda total fica em
  ~10% (A7d: 11%) e a fundura máxima em ~0,3 u. Ao baixar, a água acima do
  rio volta para ele; a película e as bacias secam pelo ar úmido da A7d —
  em ~4 min sem chuva a margem está seca.
- **Desenho** ([`agua_relevo_view.ts`](../../web/src/agua_relevo_view.ts)):
  a partir de ~1 cm de subida (`pesoCheia`) a lâmina da água de grade cobre
  também o rio/lago no nível da cheia, com a correnteza, a turbidez e a
  espuma do rio fixo; a lâmina fixa esmaece por baixo dela (opacidade do
  material) e some com a cheia inteira. A borda nova é onde o plano da cheia
  encontra o chão fino, como nas poças; a margem viva da A8b fica sob a
  água. O respingo no rio usa o nível subido.

[Testes](../../web/tests/agua_a7e.test.ts): o alvo e o ritmo da cheia, o rio
que sobe e transborda só na margem baixa, a água que volta ao rio, o mar que
não sobe, o trecho solto fora da cheia e, na janela real, a tempestade de
150 s, a janela nova no mesmo nível e a volta ao normal. Capturas por
software (semente 42): margem do rio aos 40 s (sem cheia), aos 150 s (cheia
inteira) e 90 s depois da chuva. Não verificado: a leitura no aparelho, o
FPS com a lâmina cobrindo o rio (`?debug=1`) e a criatura nadando no rio
cheio (o corpo usa o nível fixo; a água subida fica ~15 cm acima dele).

### Borda da cheia (A7f)

Pedido do operador (2026-12-13): na cheia a beira saía poligonal e afiada.
Duas causas medidas (semente 42, margem do lago, +0,10 u): a água que
transborda tem o nível do rio mas é rasa na célula (1–10 cm), e o
`profundidadePlana` das poças limitava o plano a 2× a profundidade
interpolada — a beira seguia o desenho das células de 1 u; e a lâmina ficava
1,2 cm acima do chão fino, por baixo da casca de lama da beira (A8c: lama e
torrões de até ~2,5 cm), então a beira visível era a interseção por
profundidade com a casca, em dentes. Regra em
[`agua_poca.ts`](../../web/src/sim/agua_poca.ts):

- **Zona da cheia** (`zonaDaCheia`): até 2 células de um rio/lago da cheia,
  com o nível dele. Célula molhada com nível até 1 cm acima disso é água da
  cheia (`celulaDaCheia`); a película mais alta do barranco fica de fora.
- **Margem:** com as células da cheia vale também o plano do nível contra o
  chão fino (`profundidadeCheia`, o maior dos dois — a faixa que a
  simulação alagou continua alagada, o alcance da A7e não muda), e a margem
  ganha o mesmo desfoque das poças em toda a zona.
- **Altura:** na zona a lâmina fica pelo menos `BEIRA_CHEIA` (5 cm) acima do
  chão fino, por cima da casca; onde ela encosta a cobertura já é zero e a
  beira é a da margem. Só com `pesoCheia` > 0: sem cheia nada muda.

[Testes](../../web/tests/agua_a7f.test.ts): a zona, a película acima do rio
fora dela, o plano sem baixar a faixa e a beira de uma rampa circular que
sai num círculo (±0,1 u). Capturas por software antes/depois na cheia
(+0,10 u) e na vazante (+0,04 u). Não verificado: a leitura no aparelho, um
trecho de rio estreito e o FPS (`?debug=1`).

### Poça que cresce sem bolha (B1)

Relato do operador (2026-12-13): na tempestade a água das poças às vezes
nascia de repente em grande volume, em bolhas que subiam como nascente no
meio do nada e se espalhavam. A causa estava na simulação; o desenho só
mostrava o monte, suavizado pela profundidade visual de 0,8 s (A7b). Medido na
janela da semente 42, 150 s de tempestade, longe do rio:

- **A gota da bacia inteira numa célula.** Toda gota que escorre (A7c)
  assentava na mesma célula de depressão: numa bacia de ~2 mil células, até
  13 cm numa só célula em 1/30 s, um monte que depois se espalhava.
- **A faixa nova da troca de janela** (A7d) despejava a chuva guardada de
  toda a faixa nesses mesmos pontos: até 7,7 u de água numa célula.
- **A poça rasa isolada acima do chão.** A microdepressão (`bolsao`, A7d)
  existia só na regra: a água dela ficava até 6 cm acima das vizinhas, um
  platô redondo que subia com a chuva e, ao passar da borda, empurrava a
  coluna inteira.

Regras em [`agua.ts`](../../web/src/sim/agua.ts) e na malha
([`agua_relevo_view.ts`](../../web/src/agua_relevo_view.ts)):

- **Enche pelo nível** (`encherBacia`). A água que chega a uma depressão no
  passo (a soma das gotas da bacia) ou na troca de janela sobe plana: toma as
  células mais baixas ligadas a ela, em ordem de altura, até `BACIA_MAX` (256)
  células. Desnível de até `DESNIVEL_LAGO` (5 mm) conta como o mesmo lago; numa
  queda maior (o vertedouro) o resto desce e enche a bacia de baixo, até
  `DESCIDAS_BACIA` (64) vezes, sem voltar a células já vistas. Quando o nível
  chega a um rio/mar, o que passa é sorvido, como a gota. Pouca água (até 5 mm
  acima da vizinha mais baixa) vai direto para a célula: a película da chuva
  no plano continua célula a célula.
- **Fundo da poça rasa** (`fundo`): para a superfície da água vale o chão
  menos a microdepressão. A poça rasa cheia fica no nível do chão e só o
  excesso escorre. No desenho, a água guardada nela não levanta a lâmina
  (fica no chão), mas contorno, cobertura e cor seguem a profundidade
  inteira: a poça rasa continua à vista, deitada no chão.

Depois: salto por passo de 8,8–13 cm → até 1,6 cm; monte de água de 6–11 cm
→ até ~3 cm, que é a marola da enxurrada em encosta íngreme (já era 2,5 cm
antes). Na troca de janela nenhuma célula passa da maior água da janela
anterior. A faixa nova chega com ~17% da terra molhada e pouca água funda
(<1%): os "8% fundos em 5 s" da A7d eram em boa parte o pico se espalhando, e o
que passa do nível do rio agora é sorvido. A janela inteira continua com
~12% da terra funda aos 150 s. Em Node, o passo da água com chuva fica em
0,2–1,3 ms.

[Testes](../../web/tests/agua_b1.test.ts): a bacia que enche plana e
conserva o volume, o vertedouro, o rio que sorve, o teto de células, a poça
rasa que fica no chão (simulação e malha, com o mesmo contorno) e, na janela
real, a tempestade de 150 s sem salto nem monte longe do rio e a troca de
janela sem ponto acima do resto. Não verificado: a leitura no aparelho (a
poça rasa deitada no chão sob a grama e a casca de lama) e o FPS
(`?debug=1`).

## Rios orgânicos: hierarquia e bordas (A8)

Direção B do estudo (operador, 2026-12-12), em duas fatias. **A8a, na
[hidrografia](../../web/src/sim/mapa/hidrografia.ts):**

- **Hierarquia:** a nascente é um fio d'água — lâmina de ~0,8 u (era 1,5) e
  0,07 de fundo (era 0,18). O raio cresce pelo caminho em `s^1,35`, então o
  trecho de cima fica riacho por mais tempo, até `RAIO_FOZ` (2,3) no rio
  sozinho. Cada afluente chega com no máximo 0,75 do raio do principal ali e
  boca menor (0,5). Depois da junção o principal engrossa (`engrossar`): em
  8 pontos (16 u), o raio ganha √(r² + ra²) − r, a seção das duas águas
  somadas. Com 1 a 3 afluentes, o rio chega ao lago mais largo que antes.
- **Margem irregular:** a largura da lâmina e do leito é multiplicada por um
  ruído de mundo de baixa frequência (ondas de ~10 e ~5 u), ±42% no rio e
  ±18% no raio do lago (enseadas). São dois campos, um para cada margem,
  misturados em 1 u em volta do eixo (`PontoRio.lado`): as margens ondulam
  cada uma a seu modo. O ruído não estreita a lâmina abaixo de 0,6 u de meia
  largura, porque a malha de 0,5 u faria dente num fio mais fino. As faixas
  de terra molhada e verde úmido seguem o contorno novo sozinhas.

Testes: `agua_a8.test.ts` (fio na nascente, afluente mais fino, o principal
engrossa depois da junção, largura e assimetria das margens). O censo da A5c
(viradas do contorno desenhado) continua valendo.

**A8b, a margem viva** (só desenho e flora; nível, travessia e hidráulica não
mudam):

- **Olho d'água:** a nascente abre num poço de ~1 u de raio de lâmina
  (`RAIO_OLHO`, fundo `PROF_OLHO` sob o nível dela), unido ao fio pelo máximo
  suave; a forma tem dois lóbulos longos e é mais comprida rio acima
  (`formaDoOlho`). Sumiu a ponta em corte reto.
- **Lado da curva:** `margemVivaEm` (hidrografia) dá, por ponto, `curva`
  (+1 dentro da curva, −1 fora, pela virada da linha fina em ±3 u) e
  `nascente` (1 no olho, 0 a 4,5 u). `vivaDoCampo` (margem_chunk, também no
  Worker) grava os dois no atributo `margemViva` do chão, só nos vértices a
  menos de 2 u da água.
- **Chão** (`terreno_relevo_view`): praia de cascalho e areia na curva de
  dentro (até ~1,9 u), barranco de terra escura na de fora, lama em manchas
  (a largura da terra molhada varia 0,3–1,55× com um ruído largo, borda
  nítida e recortada), musgo em volta da nascente e, onde a grama rareia,
  terra úmida com limo em manchas recortadas (chão verde não é gramado: o
  gramado são os fios). No flanco do leito, rente à água, a rocha por encosta vira
  barranco de terra.
- **Pedras e plantas** (`decorDaMargem`, entra pela flora em
  `planejarFlora`, itens com `margem`): pedras meio dentro d'água, mais na
  curva de fora e na correnteza; seixos miúdos na praia; plantas baixas de
  beira; no olho d'água, anel de 6–8 pedras (sem fechar a saída), plantas
  baixas dentro e samambaias em volta. As pedras na água ganham os anéis de
  obstáculo da A5. Desliga com o sub-bosque (`densidadeSubBosque` 0).
- **Grama sem degrau:** `pertoDaAguaNaArea` (grama_chunk) amostra o contorno
  analítico numa grade de 1 u; abaixo de 0,3 do tamanho o fio sai (senão
  vira halo borrado) e o cartão do carpete sai antes. Substitui o corte pela
  célula `~`. O recuo de 0,3 a 1,8 u da linha d'água vale, desde a
  [N1](#beira-pela-altura-e-vegetação-como-padrão-n1), só no banco de
  cascalho; a beira comum é vegetada até a água.
- **Espuma:** o friso claro da beira só onde a correnteza bate (velocidade
  0,55–1,15 u/s, em trechos) ou há corredeira; no remanso, no lago e na poça
  fica um brilho de 10%.

Testes: `agua_a8b.test.ts` (olho d'água redondo, praia dentro e barranco
fora, pedras na beira e anel da nascente, grama com faixa de transição).

## Margem com corpo (A8c)

Observações do operador sobre a A8b (2026-12-13), mais os barrancos que ele
pediu ao abrir a sessão.

- **Nível rente ao chão** ([hidrografia](../../web/src/sim/mapa/hidrografia.ts),
  `chaoCortado`). Causa medida: o nível do rio só desce da nascente à foz e,
  onde o chão sobe no caminho, o rio corre num canal (semente 42: 2,6 u de
  corte a 80 u da nascente); o flanco era um sino de `corte × VALE` a partir
  do miolo, então na beira da lâmina (`AGUA_NO_RAIO` do raio) o chão ainda
  estava 0,1–0,4 u abaixo do nível — a água parecia uma placa suspensa e o
  lobo na beira ficava abaixo dela. O perfil novo é amarrado ao nível: concha
  do leito até a beira da lâmina, onde o chão fica `LABIO` (6 cm) sob a água;
  faixa rasa de `PRAIA_BEIRA` (0,4 u, ainda 3 cm sob o nível: o contorno
  unido da junção e da foz avança até 0,3 u e precisa de água ali); depois a
  margem sobe do nível ao chão original em `1 − (1 − u)^p`, íngreme junto à
  água e arredondada em cima. Na beira, mediana de 0,13 → 0,03 u e P90 de
  0,19 → 0,06 u.
- **Nível nunca acima do chão** (ajuste do operador, `tracarRio`): o nível
  tinha piso no do destino; onde o rio corre mais baixo que o lago ou o rio
  principal (nascente em baixada, vale no meio do caminho) a água ficava no
  nível do destino, até 1,4 u acima do chão, e o `PROF_MAX_RIO` a cortava
  numa placa plana 0,35 acima de tudo (nascente da semente padrão em
  84,−163). Agora, fora dos últimos 4 u antes do destino, o nível fica no
  máximo 0,1 abaixo do chão local: desce na baixada e volta a subir com o
  chão (o invariante "nunca sobe" virou "nunca sobe, exceto acompanhando o
  chão"). Sem isso, ou a água flutua ou abre um degrau na foz; aterrar a
  baixada seria a saída física, com mudança no relevo.
- **Barrancos** (`barrancoEm`, 0..1): na curva de fora, onde a correnteza
  escava, e no canal encaixado (chão mais de ~1 u acima da água) dos dois
  lados — menos no lado de dentro do meandro, que segue a rampa mansa da
  praia. Um ruído de mundo de ~9 u liga e desliga trechos; tudo é contínuo,
  sem quina. O barranco estreita a margem (`VALE_BARRANCO` 0,28 u por u de
  altura, contra `VALE` 1,6) e empina o expoente (1,5 → 3,5): parede de terra
  quase vertical. O pé do barranco é mais largo (até 1 u) para a linha d'água
  não cair na treliça. `MargemViva.barranco` leva o valor ao desenho; o
  atributo `margemViva.x` do chão mistura-o à curva (pinta como a margem de
  fora: terra exposta). Semente 42: ~4,5% dos lados de rio têm parede acima
  do pulo (0,8 u); o lobo nunca fica entre duas paredes mais de ~10 u ao longo
  do rio (anda pela água até sair).
- **Pedras e troncos na água** ([`agua_relevo_view`](../../web/src/agua_relevo_view.ts)):
  com o chão rente ao nível, a pedra da beira atravessa a linha d'água em vez
  de afundar no degrau. Por obstáculo: linha de contato, almofada rio acima
  (mais larga com a correnteza) e, no rio, rastro levado pela corrente — corpo
  que se abre rio abaixo (1,5 a 5,5 raios, pela velocidade), duas linhas de
  cisalhamento nas bordas, espuma num ruído que corre com a água e some no
  fim, e cristas em V na normal (até 0,03). No lago e no remanso ficam os
  anéis. Os mesmos 12/6/0 obstáculos mais perto da criatura por perfil.
- **Lama da beira com corpo** ([`relevo_view`](../../web/src/relevo_view.ts);
  onde e quanto, desde a [N1](#beira-pela-altura-e-vegetação-como-padrão-n1):
  só com causa e na faixa da cheia):
  a casca de lama (a mesma da chuva, splat G) lê também `beiraAgua` e
  `margemViva` do chão do relevo: a faixa de terra molhada (largura recortada
  por ruído largo, estreita no barranco) vale como lama e entra até ~0,35 u
  sob a água, recortada (sem faixa limpa na beira); longe da linha d'água
  sobe até 5 cm com torrões de ±2,5 cm por vértice (rente a ela só cor e bump,
  para não furar a lâmina),
  e no fragmento ganha bump de torrões e baixos mais escuros onde a água
  junta. Chunks com beira usam um segundo material da casca, que a
  otimização do splat seco não esconde (um draw call a mais nesses chunks).

Testes: `agua_a8c.test.ts` (chão rente fora da lâmina, barrancos raros que
não prendem o lobo, barranco na curva de fora). O censo da A5c passa; o
controle "sem contorno analítico" caiu de >10% para 2,5% de quinas, porque o
chão agora cruza o nível perto da beira. Capturas por software (semente 42):
nascente, subida, barrancos, meio e trecho de baixo. Não verificado: o
rastro dos obstáculos em movimento e o FPS no aparelho (`?debug=1`).

## Receita de margem e gramado até a água (R1)

Primeira etapa do bloco [rios, margens e pântano](../ROADMAP.md#blocos-fechados)
(2026-12-13), da análise em
[tipos de margem](../conceito/agua.md#tipos-de-margem-análise-2026-12-13).

- **Receita de margem** ([hidrografia](../../web/src/sim/mapa/hidrografia.ts),
  `ReceitaMargem`, `receitaEm`): cada lado do rio tem pesos contínuos por
  tipo — hoje `barranco` (A8c) e `gramado` —, escolhidos pelo contexto e por
  ruídos largos, sem fronteira. É função do mundo (chunks vizinhos
  concordam); o perfil do chão (`chaoCortado`), o desenho e a grama leem a
  mesma receita. Os tipos seguintes entram como campos novos (a R2 trouxe `cascalho` e `parede`; a R3, `varzea`).
- **Gramado até a água** (`gramadoEm`, 0..1): trecho reto ou de remanso
  (curvatura abaixo de ~0,3 da cheia), chão do lado a menos de ~0,35–0,7 u
  acima da água (medido a 2 u além da beira, na normal do eixo), campo ou
  planície (nem serra, nem mata úmida), fora do barranco e do olho d'água;
  um ruído de ~14 u liga e desliga trechos. O contexto do lado (chão e
  bioma, as contas caras) é calculado uma vez por ponto da linha fina e
  interpolado (`contextoDoLado`): a montagem da janela custa ~4% a mais.
  Semente 42: ~14% dos lados de rio
  com gramado pleno, ~15% em transição. Lago e pântano ficam de fora (R3).
- **Perfil:** a subida da margem fica até 3,5× mais larga (no mínimo ~1,5 u)
  e com expoente mais baixo — encosta mansa. A beira segue rente à água
  (P90 da folga 0,06 u) e o lobo sai do rio andando. Nível e contorno da
  lâmina não mudam; os testes de travessia, vau e cheia passam iguais.
- **Chão e lama:** o atributo `margemViva` ganhou o 3º canal (gramado). No
  gramado a terra molhada e a casca de lama da beira
  ([`relevo_view`](../../web/src/relevo_view.ts)) só aparecem em manchas
  raras, e a terra úmida sob a grama quase some.
- **Grama** ([`grama_chunk`](../../web/src/sim/mapa/grama_chunk.ts),
  `margemDaGramaNaArea`): no gramado a grama fica inteira até 0,4 u da linha
  d'água e encolhe só até ~0,6 do tamanho na beira (o carpete vai até ~0,2 u);
  dentro d'água, uma fração dos fios (até 70%, menos quanto mais fundo)
  entra até ~0,45 u, mais curtos e **deitados** (`deitarNaAgua`, tombo de
  até ~52° para um lado sorteado; o vento e a pegada do shader seguem
  valendo). As células d'água rasas desse lado viram célula de grama só na
  cópia do semeio (`celulasComGramaNaAgua`); o mapa não muda.

Testes: `margem_r1.test.ts` (fração do gramado, fora da curva e do barranco;
encosta mansa — mediana da maior subida em 0,25 u de 0,05 contra 0,21 da
margem comum — e chão rente; fios deitados na água rasa e nenhum fundo). O
censo da A5c e os barrancos da A8c passam. Capturas por software (semente
42, `tools/captura.sh --lobo 141,203`): a faixa de lama da margem de baixo
vira gramado até a água; pedrinhas e plantas baixas de beira desse lado
ficam meio escondidas na grama. Não verificado: os fios na água no aparelho
(a captura por software mal os mostra), a lâmina da cheia (A7f) sobre o
gramado e o FPS e o tempo de montagem dos chunks (`?debug=1`).

## Praia de cascalho e barranco variado (R2)

Segunda etapa do bloco [rios, margens e pântano](../ROADMAP.md#blocos-fechados)
(2026-12-13). Dois campos novos da `ReceitaMargem`
([hidrografia](../../web/src/sim/mapa/hidrografia.ts)), contínuos como os da R1.

- **Banco de cascalho** (`cascalhoEm`, 0..1): na curva de dentro forte
  (curvatura acima de ~0,4 da cheia), crescendo com o tamanho do rio (o fio
  da nascente quase não tem); um ruído de ~11 u apaga trechos; longe do olho
  d'água e da foz. Semente 42: ~4% dos lados de rio com o banco pleno.
  - **Perfil** (`chaoCortado`): depois da faixa rasa, uma rampa larga e baixa
    (`LARGURA_BANCO` 1,5 u × peso, subindo até 0,16 u × peso) antes da
    subida da margem; a 1,4 u da água o chão fica ~0,09 acima dela, contra
    ~0,34 na curva de dentro sem banco. O banco acaba a ~1,9 u da linha
    d'água, dentro dos 2 u (`MARGEM_MAX`) que o desenho do chão lê. Nível,
    contorno e travessia não mudam.
  - **Desenho:** a praia da A8b vai até o fim do banco, com calhaus (manchas
    grossas claras e vãos escuros); sem lama nem terra úmida (só manchas
    raras, como no gramado), também na casca de lama
    ([`relevo_view`](../../web/src/relevo_view.ts)). A grama só começa onde o
    banco acaba (`margemDaGramaNaArea`), sem faixa de chão nu, e a entrada para
    o campo é baixa ([L11](#chão-mineral-da-beira-lote-l11-b22-b26)).
  - **Seixos** (`decorDaMargem`): 1 a 6 por candidato da beira, espalhados
    por toda a largura do banco, com um calhau maior (~15%); nenhum além do
    fim dele.
- **Barranco variado** (`paredeEm`, fração 0,3..1): o barranco da A8c sobe em
  parede só essa fração da altura; o resto vem em encosta mansa por cima. Um
  ruído de ~12 u alterna a parede inteira com um degrau baixo e a rampa atrás
  (semente 42: a mediana da parede caiu de ~0,87 para ~0,5 da altura; ~14%
  dos barrancos são só degrau). Paredes acima do pulo ficam mais raras.
  - **Camadas de terra** ([`terreno_relevo_view`](../../web/src/terreno_relevo_view.ts)):
    na parede (inclinação do triângulo pelas derivadas de tela — a normal
    suave do vértice achata perto do topo), faixas paralelas ao topo pela
    profundidade abaixo dele, como variações da própria cor do barranco
    (`uBarranco` e uma terra um pouco mais clara e quente, `uCamada`, da
    família da lama): duas faixas largas alternadas, onduladas, com transição
    macia, e o topo sob a grama um pouco mais escuro. Ajuste do operador: as
    três camadas coloridas da primeira versão (ocre, vermelha, areia) não se
    mesclavam com a lama e o chão em volta.
  - **Raízes** ([`raiz_malha`](../../web/src/sim/raiz_malha.ts)): objetos 3D
    pequenos, do tamanho da grama — tufos de 3 a 5 fios de 0,15–0,35 u (tubos
    de 3 lados, ~2,5 cm afinando), terra-raiz escura, às vezes com um
    galhinho. Ajuste do operador: as raízes pintadas na parede eram grandes,
    dominavam o barranco e serrilhavam. Gerados no jogo e somados ao asset da
    flora ao carregar (`comRaizes`; o `flora.json` é o asset congelado da
    oficina), tipo de flora `raiz` (material de casca, sem sombra, sem vento).
    `decorDaMargem` põe 1 a 3 tufos por candidato da beira onde o barranco
    (`barrancoEm` > 0,5) tem parede de ao menos 0,35 u (`bordaDoBarranco` anda
    pela normal até a borda de cima), virados para a água. A malha é quase
    vertical (sai 0,3–0,42 para fora a cada 1 que desce). No plano da flora
    (`ancoraDaRaiz`) cada tufo se ancora onde o chão DESENHADO já é parede
    (desce mais de 2 por u) e estica para fora só o que a parede pede, no
    máximo 2× (`esticaDaRaiz`, conferido no meio e nas laterais do tufo); sem
    parede assim, não nasce. 2º ajuste do operador: ancorada na quina
    arredondada da malha (quase plana) ela esticava até 4× e saía comprida,
    quase na horizontal. A ponta de algumas ainda entra na terra no pé.
  - **Sem grama na parede** ([`grama_lote`](../../web/src/sim/grama_lote.ts)):
    perto da água, fios, carpete e flores somem onde o chão desenhado passa de
    ~45° (de todo a ~58°) — a parede do barranco é terra exposta (ajuste do
    operador: havia fiapos de grama na encosta).
- **Atributos:** `vivaDoCampo` passa a 5 canais (`CANAIS_VIVA`): curva,
  nascente, gramado, cascalho (o `margemViva`, agora `vec4`) e, no barranco,
  a profundidade abaixo do topo da parede (`MargemViva.topoParede` − chão; o
  `margemCorte`), num só buffer intercalado.

Testes: `margem_r2.test.ts` (banco só na curva de dentro, fora do barranco e
do gramado; banco largo e baixo com a beira rente; paredes variadas; seixos
até o fim do banco; os canais novos nos vértices do chunk; raízes pequenas,
na borda de paredes com altura, descendo a parede desenhada; nenhum fio de
grama na parede). O
`agua_a8b.test.ts` aceita seixos até o fim do banco. Capturas por software
(semente 42): `tools/captura.sh --lobo 131,190` (banco de cascalho) e
`--lobo 162,137` / `--lobo 167,136 --zoom 0.4` (barranco com camadas e raízes). Não verificado: o FPS e o
tempo de montagem dos chunks no aparelho (`?debug=1`); a parede vista de
perto no celular (a câmera de cima mostra pouco dela).

## Várzea / brejo (R3)

Terceira etapa do bloco [rios, margens e pântano](../ROADMAP.md#blocos-fechados)
(2026-12-13). Campo novo da `ReceitaMargem`
([hidrografia](../../web/src/sim/mapa/hidrografia.ts)), contínuo como os outros.

- **Onde nasce** (`varzeaEm`, 0..1): nos lados de rio a menos de ~24 u da
  beira do lago terminal (34 u em volta do pântano), onde o chão do lado mal
  sobe acima da água (< ~0,3–0,6 u, o mesmo ponto do contexto do gramado,
  fora da serra; a mata úmida serve). Fora da curva forte, do barranco, do
  banco de cascalho e da boca da foz (os últimos ~5% do rio: ali a margem é a
  do lago); um ruído de ~16 u apaga trechos. Semente 42: 26% dos lados de rio
  a menos de 14 u do lago; nenhum a mais de 40 u. A margem do próprio lago
  ganhou banhado e poças na [R4](#pântano-completo-r4).
- **Perfil** (`chaoCortado`): depois da faixa rasa, uma faixa de 2–4 u × peso
  (ruído de ~9 u) que sobe ~6 cm × peso no primeiro quinto e fica plana —
  mediana 1,5 cm acima da água — antes da subida da margem (que segue a
  receita do lado: gramado, comum). Nível do rio e do lago não mudam.
- **Dedos d'água e poças** (`pocaEm`; desde a [N5](#planície-dique-e-lagoas-n5)
  são dique e lagoas — o que segue é a R3): cápsulas de raio 0,7–1 u em volta de
  um eixo de até 2,2 u, em pontos sorteados de uma grade de 1,8 u, com o eixo
  na normal do rio ±35°. Cada candidato é decidido uma vez pela receita no
  centro dele (`pesoDaPoca`): chance de 0,6 rente à água (as que tocam a
  lâmina viram dedos dela) a 0,25 no fim da faixa (poças soltas); além dela,
  nada. **Enseadas alternadas** (ajuste do operador, `alternaEnseada`): uma
  enseada de frente para a outra não é natural — uma onda ao longo do rio
  (~13 u por par, fase torcida por um ruído de ~20 u) liga um lado quando
  desliga o outro, como se o rio serpenteasse dentro da faixa enquanto o
  meio segue reto; a chance dobra onde o lado está ligado, então a
  quantidade fica a mesma. Semente 42, a 1,6 u da beira: de 90 pares de
  lados com várzea, 73 com água de um lado só e 5 dos dois. Entram no
  contorno analítico do rio por máximo suave (1,6 u: fecha as
  tiras de terra estreitas) e o chão afunda até `FUNDO_POCA` (5 cm) sob o
  nível final já no contorno, então a linha d'água é a do contorno, não a da
  treliça. Água parada (declive 0: sem correnteza), rasa (P90 do fundo < 6 cm;
  onde o chão original já era mais baixo, mais funda, nunca a nado). Semente
  42, por metro a partir da beira: 57/54/41/17% da faixa sob a água. São
  água fixa como o rio: células `~`, travessia a vau, cheia (A7e) e respingos
  valem nelas.
- **Por que cápsulas:** um limiar num ruído contínuo dava poças minúsculas
  (e tiras de terra finas) que a malha de 0,5 u desenhava como losangos; o
  censo da A5c as pegava (P99 da virada 45–60°). Com raio mínimo, união
  larga e sem várzea na boca da foz o censo passa sem mudança (P99 ~28°).
- **Desenho** ([`terreno_relevo_view`](../../web/src/terreno_relevo_view.ts)):
  a várzea é o 6º canal da margem viva (`CANAIS_VIVA` = 6, atributo `margemVarzea`): na
  faixa, terra encharcada e escura com musgo em manchas recortadas; sob os
  dedos e as poças, fundo de lama escura com limo. A lama da beira e a grama
  seguem as regras de sempre em volta de cada poça (a grama encolhe na beira
  delas e não entra na água).

Testes: `margem_r3.test.ts` (só perto do lago; dedos rente ao rio e poças no
fim da faixa, rasas e paradas; faixa quase no nível; enseadas alternadas; o
canal nos vértices do chunk). Censo da A5c, barrancos da A8c, R1, R2, rio interativo e travessia
passam iguais. Capturas por software (semente 42): `tools/captura.sh --lobo
182,218` e `--lobo 371,113`. Não verificado: o FPS e o tempo de montagem dos
chunks no aparelho (`?debug=1`), a leitura da cor do brejo sob a grama no
celular e a cheia sobre a várzea.

## Pântano completo (R4)

Quarta etapa do bloco [rios, margens e pântano](../ROADMAP.md#blocos-fechados)
(2026-12-13). Decisões do operador: banhado em parte da volta de **todo**
lago; a lama atrasa **25%**; a névoa é **só visual**.

- **Banhado** (`banhadoDoLago` em [hidrografia](../../web/src/sim/mapa/hidrografia.ts),
  0..1, lido por `hidroEm().banhado` e daí pelo bioma pântano da G2): no
  terminal-pântano (30% das bacias, lago de raio 5) é o anel inteiro até
  `BANHADO_PANTANO` = 22 u do centro (era 18); nos outros lagos, um ou dois
  trechos da volta (ruído no ângulo; semente 42 e 7: mediana ~45% do
  contorno, de ~10% a ~75%) e só no lado baixo e plano (chão até ~0,45 u
  acima da água), até `BANHADO_LAGO` = 10 u além da beira. A turbidez da A6
  continua só no pântano-terminal (`RAIO_PANTANO` = 18).
- **Poças fixas** (`pocaDoLago`; desde a [N5](#planície-dique-e-lagoas-n5)
  são lagoas deitadas ao longo da beira — o que segue é a R4): cápsulas como as da várzea, maiores (raio
  1,4–2 u, eixo até 3 u, grade de 2,6 u; menores viravam polígono de quinas
  na treliça e o censo da A5c pegava), deitadas rumo ao centro do lago. Cada
  candidato é decidido pelo banhado no centro (≥ 0,3) e pelo chão ali (1–13
  cm acima do nível: fora disso seria cova ou água suspensa); chance de 0,7 ×
  banhado rente ao lago (viram dedos dele) a 0,35 no fim. Longe da lâmina dos
  rios (água de lago colada à de rio, de nível diferente, fazia serrote; ali
  a várzea da R3 põe as dela). Entram na borda por máximo suave (1,6 u), o
  chão afunda até 5 cm sob o nível do lago e a água é a do lago: parada,
  rasa (até ~15 cm), a vau. O chão fora das poças não muda (achatá-lo rumo
  ao nível mexia no início do mundo e no censo da A5c).
- **Úmido o tempo todo** ([superfície](../../web/src/sim/superficie.ts)):
  `superficieDaJanela` mede o banhado a cada 2 células (interpolado; ~8 ms
  por troca de janela no desktop) e a superfície guarda a lama por texel
  (cheia de banhado 0,5 para cima). Ali a umidade nasce e nunca seca abaixo
  de `umidade.banhado` = 0,8 ([superficie.json](../../dados/superficie.json)):
  chão escuro e a casca de lama da A7c, com sol ou chuva (desde a
  [N1](#beira-pela-altura-e-vegetação-como-padrão-n1), a casca só nos
  baixos, ~1/3 do chão; entre eles, chão escuro sem ela).
- **Travessia lenta:** `fatorVelocidade` da superfície tira `velocidade.lama`
  = 25% × lama (a neve funda, quando há, manda); na água, o vau multiplica
  por cima.
- **Névoa** ([pantano.ts](../../web/src/sim/pantano.ts), regra pura): com a
  lama onde a criatura está, cheia da madrugada até ~1 h depois do nascer,
  some até ~4 h depois, 45% à noite, nada de dia. Se a noite/manhã tem névoa
  é sorteado por dia (troca ao meio-dia): 45% com tempo seco, até 100% com
  neblina, chuva ou céu fechado. O `main` engrossa a névoa baixa da E2 (o
  máximo com a da hora e a do clima), entrando e saindo em ~3 s.
- **Início do mundo:** a busca do início aceita o banhado (bioma pântano):
  o lado aberto do lago da origem virou banhado e o início ficou onde era.

Testes: `pantano_r4.test.ts` (banhado em parte de todo lago e no anel do
pântano; nada longe; poças paradas, rasas, no nível do lago; piso de umidade
com sol por dias; lama −25%; horas, chance e sorteio da névoa). Censo da
A5c, barrancos da A8c, R1–R3, rio interativo e travessia passam. Não
verificado: o FPS no aparelho, a leitura do chão encharcado sob a grama (a
grama cobre boa parte da casca de lama), a névoa na tela (a captura é sempre
às 09:02) e a cheia sobre as poças do banhado.

## Beira pela altura e vegetação como padrão (N1)

Primeira etapa do bloco [margens naturais](../ROADMAP.md#blocos-fechados)
(2026-12-13), da [revisão de naturalidade](../conceito/agua.md#revisão-de-naturalidade-análise-2026-12-13):
as faixas da beira eram paralelas à linha d'água, de largura quase fixa, e a
lama era o padrão de todo lado sem receita (e de toda a volta dos lagos).

- **Altura acima da água** (`MargemViva.nivel`, `vivaDoCampo`): cada vértice
  a menos de 2 u da beira leva a altura do chão sobre a água mais perto (do
  rio ou do lago cuja beira está mais perto; `ALTURA_SECA` = 2 longe dela) no
  7º canal da margem viva (`CANAIS_VIVA` = 8, atributo `margemAgua` `vec2`).
  A terra molhada, a lama e a grama da beira seguem essa altura, não a
  distância horizontal: na margem comum o chão passa dos 0,15 u em ~0,65 u
  (mediana, semente 42), no gramado em ~1,75 u; no plano a faixa some
  recortada antes dos 2 u que o chão lê, para não virar outra linha.
- **Lama com causa** (`lamaDaBeira`, 8º canal): manchas num ruído de ~6 u
  (bebedouro, depósito em água lenta), as bordas das poças da várzea e do
  banhado (0,4 × o peso, no começo da borda do desenho); o gramado quase não
  tem, o banco de cascalho não tem. O chão (`terreno_relevo_view`) e a casca
  de lama (`relevo_view`) só a pintam na faixa em que o nível oscila (até
  ~0,12 u acima da água, a cheia da A7e), com a borda bem recortada. Semente
  42, a 0,3 u da beira: lama à vista em ~21% dos lados de rio e ~26% da volta
  dos lagos (antes: o padrão). Rente à água, sem causa, só o chão mais
  escuro do encharcado; sob a grama, terra úmida até ~0,35 u acima da água.
- **Grama** (`margemDaGramaNaArea`): a beira comum é vegetada até a água —
  inteira acima de `GRAMA_ALTA` (0,14 u) sobre a água, mais curta rente a
  ela (`GRAMA_RENTE`, 0,55 do tamanho); na água, nada (os fios deitados são
  do gramado da R1). Só sai onde a lama com causa é pintada; o banco de
  cascalho segue sem grama até o fim dele (o recuo antigo pela distância,
  0,3–1,8 u, vale só ali). A célula d'água rente à beira comum (centro a
  menos de 0,6 u dela) entra no semeio como a do gramado
  (`celulasComGramaNaAgua`), senão a máscara rareava a grama na última
  célula de terra. A parede do barranco segue sem grama (R2).
- **Banhado** ([superfície](../../web/src/sim/superficie.ts)): úmido em toda
  parte, mas o piso cheio (`umidade.banhado` = 0,8, com a casca de lama) só
  nos baixos — manchas de ~4 u pelo mundo, ~1/3 do chão; entre eles o piso é
  `umidade.banhado_entre` (0,35) × esse, chão escuro sem a casca
  ([superficie.json](../../dados/superficie.json)). O atraso de 25% da marcha
  não muda.

Testes: `margem_n1.test.ts` (lama como exceção nos rios e lagos; faixa da
cheia estreita na margem comum e larga no gramado; os dois canais nos
vértices; grama de pé na beira comum e recuando só na lama) e o piso do
banhado em `pantano_r4.test.ts`. Nível, contorno, travessia e as receitas
R1–R4 não mudam. Capturas por software (semente 42) antes/depois: início,
`--lobo 141,203` e `--lobo 182,218`. Não verificado: o FPS no aparelho
(`?debug=1`); a mancha laranja perto do lago do início é outra coisa (some
também longe da água: serapilheira sob copa, ao que parece), e a faixa
cinza rente a esse lago parece o raso mostrando o fundo — a forma do lago e
a beira dele são da N4.

## Energia do rio e seção assimétrica (N2)

Segunda etapa do bloco [margens naturais](../ROADMAP.md#blocos-fechados)
(2026-12-13), da [revisão de naturalidade](../conceito/agua.md#revisão-de-naturalidade-análise-2026-12-13)
e da [análise da linha da margem](../conceito/agua.md#linha-da-margem-e-correnteza-análise-2026-12-13):
as receitas trocavam por ruídos soltos de 9–16 u, a seção era uma concha
simétrica e a correnteza desenhada tinha a mesma velocidade de beira a beira.

- **Energia do rio** (`energiaDoRio`, na [hidrografia](../../web/src/sim/mapa/hidrografia.ts)),
  0..1 por ponto da linha de 2 u, guardada no rio: o declive médio do trecho
  (±10 u) em rampa de `DECLIVE_FRACO` 0,004 a `DECLIVE_FORTE` 0,06, vezes o
  tamanho (0,35 no fio a 1 no rio de raio ≥ 1,6). Medido (sementes 42 e 7):
  ~43% dos pontos são planos; declive mediano 0,004, P75 0,03, P90 0,07; a
  energia tem mediana ~0,045 e P90 ~0,5–0,6. A **calma** (`calmaDoRio`) é o
  contrário, maior no rio largo.
- **Receitas pela energia** (no lugar dos ruídos): barranco na curva de fora
  do rio médio sempre (o meandro é isso), no fio só com força; o canal
  encaixado tem barranco parcial no rio calmo e cheio no forte; a parede do
  barranco (`paredeEm`) vai do degrau baixo (rio calmo) à parede inteira
  (energia ≥ 0,25); gramado só no rio calmo (energia < 0,12–0,3) e fora do
  banco; banco de cascalho em quase toda curva de dentro do rio médio
  (curva 0,3–0,7, raio 0,5–1 u), mais carregado com a energia. A várzea fica
  com o ruído de ~16 u até a N5 (que a refaz como dique e lagoas) e o rio com
  força não tem várzea. Semente 42, lados com a receita > 0,5 (antes da N2):
  barranco ~15% (~9%), gramado ~16% (~19%), cascalho ~9% (~4%), várzea
  ~1,4% (~2,9%); banco pleno em todas as 38 curvas de rio médio (51 na
  semente 7).
- **Rio abaixo do ápice** (`curvaAssinada`, `ATRASO_CURVA` = 2 u): a margem
  lê a curva 2 u rio acima — banco, barranco e poço ficam depois do ápice (o
  meio do banco a ~2 u dele). A margem viva (`curva`) lê a mesma.
- **Seção assimétrica** (`perfilDaMargem`, campo `talvegue` da receita): na
  curva cheia o talvegue anda `TALVEGUE_FORA` (0,45 da meia lâmina) para a
  margem de fora; cada lado estica a concha até a sua beira — a de fora desce
  íngreme ao poço, a de dentro sobe rasa e comprida (núcleo menor, expoente
  ~0,9). O fundo do trecho reto sobe a `RASO_ENTRE` (0,75 da profundidade) e
  o da curva cheia desce a `POCO_CURVA` (1,35), sem passar de `PROF_MAX_RIO`
  − 0,02 (a lâmina desceria com o chão). Medido: o ponto mais fundo 0,2–0,55
  da meia lâmina para fora; a meia distância da beira, ~0,31 de fundo fora
  contra ~0,16 dentro; poço ~0,31 contra ~0,19 no reto. O contorno não muda
  (a beira continua `LABIO` sob o nível). O traçado do afluente (`tracarRio`)
  usa o perfil sem receita, sem essa mudança.
- **Margem que ondula** (`fatorDoRio`): a amplitude do ruído da largura vai
  de `IRREGULAR_FIRME` (±15%, riacho rápido) a `IRREGULAR_RIO` (±50%, trecho
  calmo e largo) pela calma, e uma onda curta de ~4 u (`ONDA_CURTA`, até
  0,2 u absolutos no mais calmo) faz as reentrâncias; `MEIA_LAMINA_MIN` segue
  valendo. Medido: desvio da meia largura ~0,10 da meia lâmina no rio forte
  e ~0,53 no calmo. A margem que segue o chão (item 3 da análise) não entrou.
- **Correnteza na seção** (só desenho): `AguaFixa.corrente` (0..1) = `1 − q²`
  da distância ao talvegue (`q` = 1 na beira de cada lado), 0 nas poças;
  `fluxoVisual` multiplica a velocidade por ela. A 85% da meia lâmina, ~0,3
  da velocidade do eixo. A regra (`velocidadeCorrenteza`, travessia,
  respingos) não lê isto.
- **Grama na água** (`margemDaGramaNaArea`): os fios do gramado que caem na
  água leem a distância exata à beira — no fio de ~2 u a amostra de 1 u
  achatava o meio e, com mais gramado no rio calmo, eles cobriam o canal.

Testes: `margem_n2.test.ts` (energia, banco nas curvas e atraso, talvegue
para fora e fundo fora × dentro, poço × raso, perfil de velocidade, ondas
da margem; sementes 42 e 7). Ajustados com números novos: `agua_a8b` (a
virada é medida 2 u rio acima), `margem_r2` (distribuição da parede: P25
~0,26, P75 ~0,49, P90 ~0,86; trechos com raízes em outros chunks) e
`rio_interativo` (o nível da costura só se compara onde há água fixa: o
vértice seco da beira da várzea só estende a borda). Capturas por software
(semente 42) antes/depois: `--lobo 131,190` e `--lobo 141,203`. Não
verificado: o FPS no aparelho; na curva de `--lobo 131,190` um tufo verde
aparece dentro d'água na margem de cima, a conferir; das ~1050 raízes do
barranco geradas na área de 800 u, boa parte não se ancora no chão
desenhado (parede baixa do rio calmo) e não aparece.

## Chão da beira: grama, lama e tufos

Etapa própria antes da N3 (2026-12-13), da [análise do chão da beira](../conceito/agua.md#chão-da-beira-cor-lama-e-tufos-análise-2026-12-13):
nos prints do aparelho havia tufos verdes na água, tufinhos soltos sobre a
lama e cores demais no chão. O operador prefere grama (tapete cheio) onde o
chão seria verde, e a lama variando pela textura e pela saliência, não pela
cor.

- **Sem grama na água** ([grama_chunk](../../web/src/sim/mapa/grama_chunk.ts),
  `margemDaGramaNaArea`): rente à água (distância interpolada < `PERTO_EXATO`
  0,8 u) vale a distância exata, lida numa grade fina e preguiçosa de 0,5 u
  (`PASSO_FINO`, uma conta por ponto, não por instância); abaixo de
  `BEIRA_SECA` (0,03 u) o fator é 0 — nada nasce na água, nem no gramado. Os
  fios deitados dentro d'água da R1 (`GRAMADO_DENTRO`) saíram; os rentes à
  linha, em terra, continuam deitando para a água. O semeio da célula d'água
  rente à beira (`celulasComGramaNaAgua`) fica: é a parte seca dela que leva
  o tapete até a beira. Fios no raso parado ficam para a N3 (junco, taboa).
- **Olho d'água** (`decorDaMargem`, na [hidrografia](../../web/src/sim/mapa/hidrografia.ts)):
  as plantas baixas saíram de dentro dele para a borda, logo além do anel de
  pedras (1,35–1,6 do raio do olho) e fora da saída do fio.
- **Moitas do sub-bosque** ([flora_plano](../../web/src/sim/flora_plano.ts)):
  sorteadas por célula seca, a posição podia cair dentro do contorno real da
  água (a moita no meio do rio em `--lobo 131,190`); agora ficam a pelo
  menos 0,4 u da linha d'água (`SUB_LONGE_AGUA`).
- **Fios e tapete com o mesmo limiar** ([grama_lote](../../web/src/sim/grama_lote.ts)):
  `GRAMA_SOME` 0,45 para os dois (antes o cartão sumia em 0,8 e o fio em
  0,3: na faixa entre eles, solo nu com fios soltos). A borda é recortada por
  um ruído de posição de ~0,6 u (`RECORTE` ±0,125), o mesmo para o fio e o
  cartão vizinhos; no limiar o cartão encolhe a `CARPETE_BASE` 0,7 (menos
  vira borrão). Na beira comum o fator na linha d'água é 0,55, então o
  tapete vai até a água.
- **Sem verde pintado no chão** ([terreno_relevo_view](../../web/src/terreno_relevo_view.ts)):
  sob a grama da beira (até ~0,35 u acima da água) a base é terra úmida
  neutra (`uTerraMolhada` × 1,18), também no gramado, coberta pelo tapete;
  saíram o limo em manchas do chão (`limoChao`) e o musgo do brejo. O musgo
  (`uMusgo`) fica só rente às pedras da nascente (até ~0,5 u do olho) e o
  limo só no leito sob a água.
- **Lama de uma cor**: `corMolhada` = `uTerraMolhada` (mais escura até 0,78
  rente à água), sem o tom em manchas do bioma (`tomBioma`). A casca de relevo
  ([relevo_view](../../web/src/relevo_view.ts)) pinta a lama da beira com a
  mesma cor (`COR_TERRA_MOLHADA`, uniforme `uRelevoCorLamaBeira`; a lama da
  chuva segue com `cor_lama`) e varia pelo grão, pelos torrões e pelos baixos
  mais escuros. O barranco (`uBarranco`, `uCamada`) só no corte: a faixa rente
  à água da curva de fora pinta só a face inclinada (`corte`, pela normal do
  triângulo); o pé plano é lama. Praia e cascalho como estavam. O plano de
  terra do leito (`relevo_chunk.pesosJogo`, a terra fofa laranja) que vaza da
  célula d'água para a terra seca vira terra úmida na beira.

Custo medido (`prepararJanela`, semente 42, janelas 5×5 em volta do
`--lobo 131,190`): cartões ~117 mil → ~127 mil (+9%), fios ~77 mil → ~76
mil; a grama da janela ~2,1 s → ~1,55 s (a distância exata por instância
dentro d'água da N2 saiu). Fios dentro d'água por janela: 390–550 → 0; fios
da beira sem cartão a 0,6 u: ~16% → 0.

Testes: `margem_chao.test.ts` (nenhum fio nem cartão na água e nenhum fio
sem tapete em volta, nos dois trechos dos prints; plantas do olho d'água em
terra; nenhuma moita do sub-bosque na água; o GLSL do chão sem verde pintado nem tom em manchas, e a casca com a
mesma cor da lama). Ajustados: `margem_r1` (nenhum fio na água; 882 fios a
menos de 0,3 u da beira, 119 deitados, nos 5 chunks do gramado medido) e
`agua_a8b` (fator 0 na água). Capturas por software (semente 42) antes/depois:
`--lobo 131,190` (a moita no rio saiu, a beira tem tapete até a água),
`--lobo 141,203` (a faixa de terra escura com fios ralos e manchas verdes
virou tapete até a água e uma mancha de lama de uma cor) e o início. Não
verificado: o FPS no aparelho (+9% de cartões); no início a lama com causa
junto ao lago, já de uma cor, ainda lê marrom-alaranjada sob o sol da manhã
(a cor `#5b4733` é decisão do operador).

## Beira exuberante: grama alta e descidas de lama (CB2)

Pedido do operador depois da CB (print no aparelho, 2026-12-13;
[observação](../conceito/agua.md#beira-exuberante-observação-2026-12-13)): o
tapete baixo leu como grama rasa, não como musgo; a grama deve ficar
gradualmente MAIOR perto do rio, a mancha de lama ganha uma "entrada" de
grama baixa do lado do campo (a descida para a água), e as fronteiras de cor
da beira se suavizam. A flora diversificada da beira fica para a N3/R6.

- **Grama maior perto do rio** ([grama_chunk](../../web/src/sim/mapa/grama_chunk.ts),
  `margemDaGramaNaArea().crescer`; [grama_lote](../../web/src/sim/grama_lote.ts),
  `crescerNaAgua`): fator da altura ×1 a `CRESCE_LONGE` 3,2 u da linha
  d'água (ou do fim do banco de cascalho) até ×`CRESCE_MAX` 2,2 a
  `CRESCE_PERTO` 0,5 u, com a borda desencontrada por ruído. Vale nos fios e
  nos cartões; a largura cresce 30% disso (`CRESCE_LARGURA`). Onde cresce,
  desfaz 75% do encolhimento da orla da beira (`CRESCE_DESFAZ_ORLA`): medido,
  a orla deixava o fio rente à água a ~0,37 do campo — era ela o "tapete
  raso" — e só o fator não passava de ~0,8–1,3 do campo. O limiar
  (`GRAMA_SOME`), o recorte e "nada na água" não mudam; barranco (encosta) e
  praia/cascalho continuam sem grama. `ALTURA_MAX_INSTANCIA` da esfera do
  balde (grama_view) 1,2 → 1,6.
- **Descidas de lama** (`crescer`, mesma função): do ponto, pela normal da
  beira (gradiente da distância), acha o pé na linha d'água; se ali há lama
  com causa (`lama` ≥ `DESCIDA_LAMA` 0,45), anda ao longo da beira até a lama
  acabar dos dois lados (até `DESCIDA_VARRE` 6 u). O corredor é a faixa pela
  normal que passa pelo MEIO da mancha: inteiro até 0,5 u de lado, some até
  1 u (~1,5–2 u de largura), com a grama ×`DESCIDA_ALTURA` 0,8 até
  `DESCIDA_ALCANCE` 3,8 u da água. Mancha menor que 1 u ou maior que 12 u
  (as poças da várzea e do banhado) fica sem descida. Determinístico por
  posição; a primeira forma (o nó do ruído da mancha) caía longe da lama e
  foi trocada.
- **Fronteiras de cor** ([relevo_view](../../web/src/relevo_view.ts),
  [terreno_relevo_view](../../web/src/terreno_relevo_view.ts)): a casca de
  lama começava ~20% mais escura que o chão em volta (a cor pura × grão ×
  baixos dos torrões, contra a terra úmida ×1,18 misturada à lama do chão);
  agora a borda dela clareia ×`BORDA_CASCA_CLARA` 1,12 e escurece para o
  miolo (`relevoMiolo`), e os baixos e o bump dos torrões só no miolo. A
  lama do próprio chão faz o mesmo (×1,1 na franja). A praia entra numa
  faixa de ao menos ~0,45 u (antes ~0,16 u na praia estreita). Sem tom em
  manchas nem verde pintado.

Custo medido (`prepararJanela(96, 144)`, semente 42, janela 5×5 do
`--lobo 131,190`): cartões 126 998 e fios 76 178 — os mesmos (só muda o
tamanho); `gramaMs` ~1,14 s → ~1,19 s no container. Altura média (fios e
cartões) rente à água (< 1 u): ~0,15 → ~0,65 u; a 1–2 u ~0,26 → ~0,57; no
campo ~0,35 (igual).

Testes: `margem_cb2.test.ts` (rente à água > 1,6× o campo e a 1–2 u > 1,25×,
nenhuma instância na água nem acima da esfera do balde; a descida só onde há
lama com causa na beira, ~60 pontos contra ~1000 de grama alta; longe da água
fator 1). Os da beira (`margem_chao`, `margem_r1`, `margem_n1`, `agua_a8b`,
`margem_r2`, `pantano_r4`) passam sem mudar número.

Capturas por software (semente 42) antes/depois: `--lobo 131,190` (o capim
alto chega à água nas duas margens; o banco de cascalho da curva continua
limpo), `--lobo 141,203` (capim alto até a água; a mancha de lama da margem
de lá lê menor, coberta em parte pela grama alta em volta) e o início (a lama
laranja junto ao lago quase some sob a grama alta). Triângulos: iguais em
131,190 (722 mil); em 141,203, 594 → 696 mil (a esfera maior do balde
descarta menos baldes na borda da tela). Não verificado: o FPS no aparelho
(mesmas instâncias, mas lâminas maiores = mais preenchimento); se a descida
lê como trilho no print (nas capturas ela não aparece de forma clara); se a
lama coberta pela grama alta ficou escondida demais.

## Bebedouro e bordas da lama (CB3, lote L6)

Pedido do operador (2026-12-14): a mancha de lama da beira sem causa
hídrica é um bebedouro, o ponto onde os animais descem para beber. Ela ganha
um trilho de grama baixa e gasta até o campo. Junto vem o B11 (print no
aparelho): a lama e os chãos vizinhos se encontravam em bordas retas e
manchas chapadas.

- **Causa hídrica** (`MargemViva.causaHidrica`,
  [hidrografia](../../web/src/sim/mapa/hidrografia.ts)), de 0 a 1, é o maior
  destes termos: curva de dentro ou de fora (`|curva|` 0,25 → 0,5,
  `CURVA_HIDRICA`), água lenta (`calmaDoRio` 0,6 → 0,8, `LENTA_HIDRICA`),
  banco de cascalho ou várzea (0 → 0,25) e banhado (0,2 → 0,5). No lago só
  contam o banhado e as poças; a barra do delta ainda não conta. Ela não
  muda a lama: decide só o trilho. Nas sementes 42, 7 e 1234, entre 0 e
  400 u, 17–21% dos pontos de lama da beira saem sem causa, e a
  distribuição é bimodal.
- **Trilho** (`margemDaGramaNaArea().trilho`,
  [grama_chunk](../../web/src/sim/mapa/grama_chunk.ts)): substitui a descida
  da CB2. Do ponto, a regra acha o pé na beira e as pontas da mancha (de 1 a
  12 u, como antes). O trecho de ±2 u em volta do meio
  (`BEBEDOURO_TRECHO`) não pode ter causa em nenhum ponto
  (`BEBEDOURO_CAUSA` 0,5): a mancha cujo meio já entra na curva não é
  bebedouro. O trilho tem ~1,2–1,8 u de largura, serpenteia por um ruído de
  ~3 u e vai até `TRILHO_ALCANCE` 4,6 u da água, já no campo. Ali a grama
  fica ×`TRILHO_ALTURA` 0,42 (no lugar dos ×2,2 da margem), e no miolo
  somem 65% dos fios e todas as flores (`gastarNaAgua`, `TRILHO_RALEIA`,
  [grama_lote](../../web/src/sim/grama_lote.ts)). O tapete fica baixo e
  ralo. A lama com causa não tem trilho e segue cercada de grama alta.
- **Bordas da lama** (B11): a borda da mancha seguia os triângulos de 0,5 u.
  A altura acima da água, a causa e a distância chegam por vértice, e o
  ruído que as deslocava tinha ~30 u, quase nada. O chão
  ([terreno_relevo_view](../../web/src/terreno_relevo_view.ts)) e a casca
  de lama ([relevo_view](../../web/src/relevo_view.ts)) faziam contas
  diferentes, então as duas bordas não coincidiam. Agora os dois usam a
  mesma conta (`lamaBordaBeira`), com um ruído de ~2 u e ~0,7 u
  (`lamaBordaRuido`) que desloca os três limiares juntos.
- **Praia** (B11): o peso da praia e do barranco vinha só da curva por
  vértice, que muda devagar ao longo do rio, e o começo da praia era um
  corte reto de través. Agora a curva leva ruído (±0,17 e ±0,1), a borda
  pela distância também, e a cor ganha grão fino e manchas de areia úmida.
  Antes, a cor era chapada.

Testes: `margem_cb3.test.ts` procura bebedouros em janelas de 48 u num
quadrado de 384 u, nas sementes 42, 7 e 1234. Mede 4, 5 e 2 bebedouros para
98, 90 e 70 manchas de lama. Nenhum ponto do trilho tem só lama com causa
no pé, nenhum ponto em frente a lama só com causa tem trilho, e no miolo
do trilho a grama é baixa. Os testes da beira (`margem_cb2`, `margem_chao`,
`margem_n1`, `margem_r1`) passam sem mudar número.

Capturas por software (semente 42) antes e depois: `--lobo 216,256 --zoom
0.15` (riacho do campo com tronco caído: a praia deixou de ser chapada e a
borda da lama deixou de seguir a grade) e `--lobo 104,212 --zoom 0.3`.
Bebedouro: `--lobo 349,363 --zoom 0.45` (o lobo no trilho baixo). Com a cor
dos canais pintada para depurar, ficou de fora uma faixa escura de lados
retos sobre a praia em 216,256. Não é cor do chão nem da casca: aparece
igual na qualidade baixa e parece sombra projetada (árvore). Não
verificado: se o trilho lê como trilho no aparelho, e o FPS (o número de
instâncias cai pouco no trilho).

## Pegadas na lama (P1)

Pedido do operador (2026-12-14): a criatura, e depois a fauna, deixa
pegadas na lama, que somem com o tempo e com a chuva. É diferente da
pisada do splat (o disco de 0,4 u no canal A da `Superficie`), que segue
igual: ela deita a grama e, na neve, abre a trilha e a vala.

- **Onde e quando a pata marca: o pouso da pata do modelo (L14/B27).** A
  apresentação ([`patas_lobo.ts`](../../web/src/patas_lobo.ts)) lê, a cada
  quadro e depois do `mixer`, os ossos dos pés do `Lobo.glb` (`FF.L`,
  `FF.R`, `FFB.L`, `FFB.R` e a ponta `*_end` de cada um). Para cada pata
  ela passa o centro (o meio do osso e da ponta) e a altura da ponta acima
  do plano de apoio do modelo. A regra pura `ToquePatas`
  ([`sim/pegadas.ts`](../../web/src/sim/pegadas.ts)) decide o pouso. A
  pata pousou quando estava no ar e agora está baixa e quase parada. No ar
  quer dizer que subiu mais de 9 mm acima da altura de descanso (`apoio`,
  medido no modelo ao carregar) ou que andava mais de 1,3× a velocidade do
  corpo. Baixa é até 5 mm acima do apoio; quase parada é no máximo
  0,85× a velocidade do corpo, ou 0,3 u/s. Cada pouso dá uma marca no
  ponto da pata nesse quadro, com o rumo do corpo. A pata só marca de novo
  depois de subir. A que só se ajeita, a menos de um comprimento de pata
  da própria marca, não remarca. Assim a trilha tem o ritmo, a bitola, a
  curva e a parada do clipe: ao passo, sequência lateral (TE, DE, TD, DD)
  com 0,57 u entre as marcas de cada pata; a galope, grupos de quatro a
  cada 1,08 u, com as traseiras à frente das dianteiras (L17: a passada é a
  velocidade natural do clipe × o ciclo, a mesma em qualquer velocidade). Pulo e nado não
  marcam, mas a pata que pousa do pulo marca. Salto de mais de 3 u só
  ancora. A marca tem 11 cm na dianteira e 9,4 cm na traseira: a sola do
  modelo tem ~9 cm, e a lama empurrada em volta faz a marca ler no zoom de
  jogo.
- **Reserva sem esqueleto.** A `Passada` faz uma marcha sintética: a fase
  anda pela distância e as quatro patas tocam uma vez por `passada`, cada
  uma na sua fração (`fases`). As dianteiras ficam `adiante + eixo/2` à
  frente do ponto do corpo, as traseiras `adiante − eixo/2`, e cada lado a
  `bitola` da linha. A passada é a velocidade natural × o ciclo do clipe
  (`marchaDoClipe`; `Walk` 1,042 s a 0,55 u/s, `Gallop` 0,542 s a
  2,0 u/s). As fases, o eixo e a bitola do lobo (`MARCHA_LOBO_PASSO`,
  `MARCHA_LOBO_GALOPE`) são os pousos do próprio modelo medidos pelo
  `ToquePatas`, e o teste confere que batem (3 cm). O jogo só usa a
  reserva se o modelo não tiver os ossos dos pés.
- **A marca na lama** ([`sim/pegadas.ts`](../../web/src/sim/pegadas.ts)). A
  `Pegadas` é uma por mundo: a pata marca se a lama do ponto passa de
  `lama_min` 0,2, e a marca afunda mais na lama mais mole (`funda` de 0,45
  a 1). A força cai em meia-vida de 2,5 h de jogo (cerca de 10 min reais até
  sumir) e 11× mais depressa na chuva cheia (`EstadoClima.chuva`): a chuva
  apaga a trilha em cerca de 1 min real. Passando de 384 marcas, sai a mais
  velha. A fauna da Fase 2 usa as mesmas peças: com esqueleto, cada espécie
  dá ao `ToquePatas` os ossos dos pés e o tamanho da pata; sem, a
  `MarchaPatas` do clipe dela.
- **O que é lama** ([`pegadas_lama.ts`](../../web/src/pegadas_lama.ts)).
  É o que a casca desenha. Do splat vem a umidade sob a neve
  (`cobreLama`): chuva, chão molhado e os baixos do banhado. Da beira (a dos
  rios, o bebedouro da CB3, a várzea) vêm os atributos `beiraAgua` e
  `margemAgua` da malha do chunk, interpolados no triângulo, com a conta
  `lamaDaBeira`: é a da casca, sem o ruído da borda.
- **Desenho** ([`pegadas_view.ts`](../../web/src/pegadas_view.ts)). As
  marcas vivas são pintadas numa textura RG8 de 1024² que cobre 24 u em
  volta do animal (~2,3 cm por texel). Cada marca é um quad com a pata:
  almofada de dois lobos, quatro dedos e as unhas, a dianteira mais aberta.
  A mistura é MAX. A casca de lama ([relevo_view](../../web/src/relevo_view.ts))
  lê essa textura só onde já é lama (× `cobreL`). Ali ela escurece o fundo
  da marca (até 50%) e afunda a marca pela normal. A malha tem 1 vértice a
  cada 0,5 u e não cava uma pata de 11 cm. Em volta, um rebordo raso de
  lama empurrada clareia um pouco (canal G). Na neve nada muda.
- **Custo.** Antes: nada. Depois, na CPU, em Node: `Pegadas.passo` com 384
  marcas leva ~2,5 µs por quadro; ler os ossos dos pés e decidir o pouso
  leva ~6 µs por quadro, além dos ~10 µs que o `mixer` do lobo já gastava
  (L14; a `Passada` de reserva, ~0,6 µs por passo). A lama
  do ponto só é lida quando uma pata toca (~4 vezes por passada). Na GPU, a
  textura só é repintada quando entra ou sai marca, quando a área anda (em
  degraus de 6 u) e a cada 0,5 s enquanto houver marcas, para desbotar. Cada
  repintura é uma limpeza de 2 MB e um desenho instanciado. A casca ganha
  uma leitura de textura por pixel de lama.

Os [testes do toque](../../web/tests/pegadas_toque.test.ts) montam o
`Lobo.glb` de verdade no Node e o andam quadro a quadro como o jogo
(`andarModelo`). Eles conferem, ao passo e a galope, uma marca por pata
por ciclo, a passada do clipe (4%), os lados e a reserva batendo com o
modelo. Conferem também o mesmo resultado a 60, 30 e 20 quadros/s e com o
corpo a 0,6× e 1,8× (o ritmo do clipe acompanha), a curva (cada pata no seu arco, 3 cm) e a parada
(sem marca em cima de marca e nada depois de parado). Testam ainda a regra
pura: pouso, escorregão, pulo, teleporte, a pata que se ajeita e a trava. Os
[testes do P1](../../web/tests/pegadas_p1.test.ts) cobrem a reserva, a
lama mínima e a fundura, a meia-vida no seco e na chuva, o teto e a conta
da lama da beira. Captura por software: `tools/captura.sh --local
--pegadas [--galope]` acha a lama mais perto do lobo. O modelo anda por
ela uma trilha de ~5 u, ao passo ou a galope, e para no fim; as marcas
nascem nos pousos do clipe, e o lobo fica ao lado da trilha.

### A pata não desliza no apoio (L17/B30)

O operador viu a pata andar depois do pouso e escolheu **acelerar a
animação** (a velocidade de jogo e a física não mudaram). Medido no
`Lobo.glb`, do pouso até a pata subir, o quanto ela se afastava da marca
(cm por passo, máximo/média): ao passo 34/30 nas dianteiras e 27/24 nas
traseiras; a galope 26/20 e 13/10; na curva, até 37. Depois: 0 em todas,
a 60, 30 e 20 quadros/s, com o corpo a 0,6× e 1,3×, na curva e na troca
passo ↔ galope.

- **Ritmo do clipe** (`ritmoDoClipe`, `ritmoDoLobo` em
  [patas_lobo](../../web/src/patas_lobo.ts)): o clipe toca a `velocidade do
  corpo ÷ natural`, onde `natural` (`CLIPE_LOBO_PASSO` 0,55 u/s,
  `CLIPE_LOBO_GALOPE` 2,0 u/s) é a velocidade em que a pata do clipe a 1×
  fica parada no apoio. Na velocidade de jogo: passo ~1,6×, galope ~1,7×.
  A velocidade é a real do quadro (neve, rampa, inércia, sprint), limitada
  a 0,25–4×. Antes o clipe tocava a velocidade ÷ a de jogo (1× ao andar).
- **Trava** (`ToquePatas.desvio`): nenhum ritmo zera as quatro patas, porque
  o passo do clipe tem a dianteira recuando ~0,5 u/s e a traseira ~1 u/s no
  apoio. Então, do pouso até subir acima de `apoio + arma`, a pata fica
  presa no ponto do pouso e a regra diz quanto empurrá-la (até ~19 cm na
  traseira ao passo, ~6 cm a galope). Ao subir, solta e o desvio some em
  `solta` (0,04 s), já no ar. Desvio acima de `trava_max` (0,3 u: giro no
  lugar, tranco) solta; salto de janela zera. A marca nasce no ponto à
  vista (animação + o desvio que sobrou) e fica debaixo da pata.
- **IK da perna** (`fixar` do `LeitorPatas`): o osso de IK da pata
  (`IKFrontLeg*`/`IKBackLeg*`, onde a pata e o tornozelo pesam; o IK do
  Blender foi cozido no clipe, então a cabeça dele fica sempre na ponta da
  canela) anda o desvio, e coxa e canela dobram até ele (IK de dois ossos
  no plano de dobra do clipe). A canela fica a menos de 1 cm da pata ao
  passo. O próximo `mixer.update` reescreve os ossos: não acumula.
- **Troca de marcha** (`faseNaTroca`): entre `Walk` e `Gallop` o clipe novo
  entra na fase em que a dianteira esquerda pousa no velho (`pouso` 0,048 e
  0,185). Antes entrava do começo e o cruzamento de 0,18 s arrastava uma
  pata 37 cm.
- **Ordem no quadro** ([main](../../web/src/main.ts), `syncViews`): ritmo,
  `mixer.update`, pouso e trava logo depois; as pegadas usam os pousos
  desse quadro.

Os testes do L17 (no mesmo arquivo) medem o deslize por passo da pata à
vista, abaixo de 3 cm, e a marca a menos de 2 mm dela no pouso, em todos os
casos acima, e mostram a medida achando o bug antigo (clipe a 1×, sem
trava: mais de 20 cm). A captura procura lama descoberta: lama forte onde a
regra da beira não deixa nascer grama (`__GALAPAGO__.gramaEm` < 0,45).

Não verificado: a leitura no aparelho (o tamanho da marca no zoom de
jogo) e o FPS real.

## Vegetação da beira (N3)

Terceira etapa do bloco [margens naturais](../ROADMAP.md#blocos-fechados)
(2026-12-13), o núcleo da F3 e a expansão que o operador pediu na CB2 ("a
vegetação mais exuberante ao redor do rio vai ser expandida quando houver mais
flora diversificada"). Zonação da terra para a água: capim alto (a grama da
[CB2](#beira-exuberante-grama-alta-e-descidas-de-lama-cb2)) e ciperáceas na
beira baixa → junco e taboa no raso parado → nenúfar no lago e no remanso →
nada na correnteza.

- **Onde nasce** ([beira_plantas](../../web/src/sim/mapa/beira_plantas.ts),
  `plantasDaBeira`, puro): candidatos numa grade de mundo de `PASSO_BEIRA`
  0,7 u com sorteio por célula (o mesmo ponto em qualquer chunk), lidos de
  `aguaEm` (fundo, correnteza) e `margemVivaEm` (curva, barranco, cascalho,
  lama, várzea e o banhado, campo novo da `MargemViva`). Em colônias: ruído de
  ~7 u para a taboa, ~6 u para o nenúfar, ~4 u para a ciperácea e o junco.
  - **Na água** só parada: o lago e os dedos e poças da várzea
    (`AguaFixa.poca`, campo novo: 0..1 fora da lâmina do rio). Junco e taboa
    até `RASO_JUNCO` 0,24 u de fundo, mais no banhado e na várzea (a taboa nas
    colônias dela). Nenúfar de 0,1 a 0,9 u de fundo e a ≥ 0,45 u da beira.
  - **Remanso** (só nenúfar): rio lento (`declive` ≤ 0,008), margem de dentro
    da curva (`curva` > 0,3), perto da beira (`corrente` ≤ 0,75), a partir de
    0,04 u de fundo e 0,2 u da beira. Com os limites do lago nenhum ponto de
    rio servia (o rio é raso e estreito junto à margem de dentro); semente 42,
    área de 320 × 260 u: 23 touceiras.
  - **Correnteza**: nada. No rio fora do remanso e das poças não nasce planta.
  - **Na terra**, até `ALCANCE_TERRA` 1,6 u da linha d'água e no máximo
    `ALTURA_TERRA` 0,4 u acima dela (beira baixa, mais perto = mais planta):
    ciperácea na beira comum, junco também (mais na várzea e no banhado) e
    taboa no chão encharcado do banhado rente à água. Nada no barranco, no
    banco de cascalho, na lama com causa à vista (a descida da CB2 fica livre)
    nem em volta do olho d'água.
- **Desenho** ([beira_malha](../../web/src/sim/beira_malha.ts), malhas
  geradas no jogo como as raízes da R2, somadas ao asset da flora em
  `flora_detalhada.comRaizes`; tipo de flora `beira`, material do sub-bosque:
  vento pela altura, estação, dupla face; sem sombra projetada). Duas
  variantes de cada:
  - **Ciperácea** (a tiririca grande): touceira de folhas arqueadas
    verde-azuladas escuras e 3–5 hastes de ~0,8–1 u com a umbela em estrela e
    o cacho marrom — é a umbela que se lê de cima, acima do capim.
  - **Junco**: moita de 18–26 hastes eretas de ~0,85–1,25 u, verde-escuras,
    algumas com o tufo marrom de lado.
  - **Taboa**: 7–10 folhas em fita de ~1,2–1,65 u com a ponta caindo e 1–3
    hastes com a espiga marrom-escura e a ponta fina.
  - **Nenúfar**: 3–6 folhas redondas com o corte em V, verdes, às vezes uma
    flor branca de miolo amarelo. Boia a 4 cm acima do nível (a lâmina
    desenhada fica ~1 cm acima dele e ondula; a 1,2 cm metade das folhas
    sumia sob ela).
- **Por que malha instanciada da flora e não camada da grama:** a touceira é
  uma instância de 54–221 triângulos (a grama seria uma lâmina por instância e
  pediria camada e shader novos por espécie), o nenúfar não é grama, e o
  caminho das raízes já existe (plano puro no Worker, `InstancedMesh` por
  malha e chunk). Custo medido (`prepararJanela(96, 144)`, semente 42, janela
  5×5 do `--lobo 131,190`): 398 touceiras, triângulos da flora 792 mil → 846
  mil (+7%), grupos de instância (draw calls antes do corte de tela) 384 →
  439; o tempo da flora no preparo ficou dentro do ruído (~0,5–0,7 s nas
  duas). Grama, cartões e fios não mudam.

Testes: `margem_n3.test.ts` (na água só parada ou remanso, nada na
correnteza; junco e taboa no raso, nenúfar mais fundo e longe da beira; na
terra só na beira baixa, fora do barranco, do cascalho e da lama à vista; o
recorte de um chunk igual ao da janela; nada longe da água; malhas leves e
somadas ao asset). Semente 42, três janelas de 80 u: ~360 ciperáceas, ~190
juncos e ~55 taboas na água, ~75 juncos e ~18 taboas na terra, ~520
nenúfares. Os da beira (`margem_chao`, `margem_cb2`, `margem_r1`,
`margem_n1`, `agua_a8b`, `margem_r2`, `pantano_r4`) e os da flora passam sem
mudar número.

Capturas por software (semente 42) antes/depois: `--lobo 182,218` (a várzea:
junco e taboa com a espiga marrom tomam os dedos e poças rasas), `--na-agua`
no início (colônias de nenúfar no lago e junco na beira), `--lobo 131,190` e
`--lobo 141,203` (rio: nada na água; a ciperácea quase não se vê na escala
padrão — de perto, `--zoom 0.45` em `137,195`, as umbelas aparecem acima do
capim). Não verificado: o FPS no aparelho (+7% de triângulos e até ~55 draw
calls a mais por janela, antes do corte de tela); se a ciperácea lê no
celular ou some no capim alto; o nenúfar na cheia (A7e: a lâmina sobe e as
folhas ficam por baixo) e no gelo; a cor das plantas no outono e na neve (o
material do sub-bosque tinge pela estação).

## Beira de junco: densidade e custo (N3b)

Ajuste do operador depois da [N3](#vegetação-da-beira-n3) (2026-12-13;
[observação](../conceito/agua.md#beira-de-junco-densidade-e-custo-observação-2026-12-13)):
a ciperácea não se distinguia do capim, o junco era ralo na água, faltava
vegetação na beira do rio de pouca correnteza, e o jogo ficou pesado. No meio
da etapa o operador pediu também o nenúfar sem malha 3D, boiando na cheia.

- **Cartões no lugar das malhas**: junco, ciperácea e nenúfar viraram a
  camada `beira` da grama ([grama_lote](../../web/src/sim/grama_lote.ts),
  [grama_chunk](../../web/src/sim/mapa/grama_chunk.ts),
  [grama_view](../../web/src/grama_view.ts)): cartão cruzado de 2 quadrados
  verticais (4 triângulos), um `InstancedMesh` por chunk com o
  `instanceColor` levando o tipo (a coluna do atlas) e o tom. O atlas
  `texturaBeira` ([grama_textura](../../web/src/grama_textura.ts), 512 × 128,
  gerado em código, alfa binário) tem a cor PINTADA: junco verde-escuro com a
  ponta clara ou de palha e o tufo marrom; ciperácea de folhas
  verde-azuladas escuras com umbelas cor de ferrugem e ocre (é o que se lê de
  cima, acima do capim); nenúfar visto de cima, sem e com flor. O material
  balança o topo com o vento e seca para a palha no outono (40%) e no inverno
  (62%). Só a taboa continua malha da flora ([beira_malha](../../web/src/sim/beira_malha.ts)).
- **Molhos** (`cartoesDaBeira`, [beira_plantas](../../web/src/sim/mapa/beira_plantas.ts)):
  cada ponto de junco vira 4–6 cartões de 1,1–1,45 u num raio de 0,34 u
  (× escala), o miolo mais alto; a ciperácea 3–4 cartões de 0,85–1,05 u. Com
  a grade de 0,7 u os molhos vizinhos se fecham (mediana de 3 vizinhos a 1 u).
  `ALTURA_MAX_INSTANCIA` (esfera do balde) 1,6 → 1,8.
- **Mais junco, poucas taboas**: na água parada a colônia de junco cobre a
  maior parte do raso (até `RASO_JUNCO` 0,24 → 0,3 u; também na faixa do
  nenúfar quando ele não sai); a taboa só no miolo da colônia dela
  (`TABOA_COLONIA` 0,64) e em ~45% dos pontos dali. Na terra (qualquer rio ou
  lago) a colônia cobre quase toda a beira baixa livre, junco rente à água e
  ciperácea atrás.
- **Beira mansa do rio** (`beiraMansa`): rio com `declive` ≤ `DECLIVE_JUNCO`
  0,015 e `corrente` ≤ `CORRENTE_JUNCO` 0,45 (rente à margem) ganha junco na
  água, sem taboa. No meio da correnteza continua nada.
- **Nenúfar plano que boia na cheia**: o cartão do nenúfar (0,8–1,1 u, 30%
  com flor) fica no nível da água + 4 cm e o shader deita o cartão cruzado
  (o quadrado em z colapsa: 2 triângulos degenerados). Ele sobe com
  `uBeiraCheia`, que a cena atualiza a cada quadro com `Agua.sobeCheia` (A7e:
  a mesma subida de todo rio e lago fixo, até 15 cm) — sem isso ficaria sob a
  lâmina da cheia.
- **Uma consulta por chunk**: `plantasDaBeiraDoRelevo` guarda as plantas de
  cada chunk (as últimas 96) e a grama e a flora usam a mesma lista. Medido
  na N3: ~440 ms por janela de 80 u, quase tudo `aguaEm` perto da água (~36 µs
  por ponto); um pré-filtro por bloco ganhava pouco e perdia plantas nas
  poças da várzea (a `borda` ali não é distância), e saiu.

Custo medido (`prepararJanela(96, 144)` com o resumo da flora, semente 42,
janela 5×5 do `--lobo 131,190`): triângulos da flora 846 mil → 793 mil e
grupos de instância 439 → 388; a camada `beira` soma 2 562 cartões (~10 mil
triângulos) em 14 malhas (uma por chunk com beira) — flora + beira ~803 mil
contra 846 mil, com ~2,5× mais plantas. `floraMs` ~600 → ~150 ms; o cálculo
das plantas passou para a grama (`gramaMs` ~1,96 → ~2,17 s na primeira
janela, o resto da memória). Nas capturas: o lago do início 768 mil → 749 mil
triângulos e 245 → 233 draw calls; a várzea 798 mil → 789 mil.

Testes: `margem_n3b.test.ts` (molhos fechados, junco na beira mansa e só
ali no rio, cartões e nenúfar no nível, custo da camada no chunk, atlas);
`margem_n3` com a regra nova (nada no meio da correnteza, junco ≥ 8× a taboa;
semente 42, três janelas: ~565 juncos e ~28 taboas na água, ~630 juncos e
~14 taboas na terra, ~410 ciperáceas, ~520 nenúfares); `vegetacao` e
`prefetch_janela` contam a camada nova (4 subgrupos, 11 buffers por chunk).
`tools/captura.sh --cheia F` força a cheia para o print.

Capturas por software (semente 42) antes/depois: `--lobo 182,218` (a várzea
vira um juncal fechado), `--na-agua` (faixa contínua de junco na beira do
lago, nenúfares do tamanho dos antigos), `--na-agua --zoom 0.5 --cheia 1` (a
lâmina sobe e avança na margem; os nenúfares ficam por cima),
`--lobo 137,195 --zoom 0.45` (as umbelas de ferrugem acima do capim). Não
verificado: o FPS no aparelho; se o junco ainda some no capim alto da beira
do rio na escala padrão (nas capturas do `--lobo 131,190` ele lê pouco); a
pegada da criatura não dobra o junco (a grama dobra); o nenúfar no gelo.

### Junco de longe e faixa de abrigo na água (R4/B40)

- **Mip pintado** (R4, [grama_textura](../../web/src/grama_textura.ts),
  `JUNCO_LONGE` e `mipsDaBeira`): a cadeia de mips do atlas da beira é feita
  em código; na coluna do junco, do nível 1 em diante, o desenho é REPINTADO
  com menos hastes (6, 4 e 3 das 8, nas mesmas posições) e mais grossas
  (× 1,3, 1,9 e 2,5), a cobertura do cartão ~a mesma. Na câmera padrão a GPU
  lê o nível ~1,6 (retrato 720 × 1560) a ~2,7 (paisagem): as hastes de
  < 1 texel viravam listras cintilando; agora cada uma tem ≥ 1,5 texel. De
  perto (nível 0) nada muda. Custo zero no quadro: só troca a textura.
  Comparado com o alfa escalado pelo nível do mip no shader (cobertura
  preservada, à la alpha-to-coverage): fecha as hastes numa mancha escura e
  custa ALU no fragmento. Capturas em
  [docs/estudos/juncos](../estudos/juncos/).
- **Faixa do junco na água** (B40, operador 2026-12-17: "Faixa contínua";
  [abrigo_junco](../../web/src/sim/mapa/abrigo_junco.ts) e
  [grama_view](../../web/src/grama_view.ts), malha `sombra-junco`): uma faixa
  escura e macia NA SUPERFÍCIE da água ao longo de toda a touceira — a zona de
  abrigo de peixes e sapos da microfauna (E3d). Substitui a mancha por plano
  do R5/R5b, que ficava no pé (~0,4 u) e as hastes (1,1–1,45 u) cobriam quase
  toda na câmera do jogo: só um aro de ~0,1–0,2 u sobrava na água aberta.
  - O worker (`gramaDosChunks`) junta os pés dos planos de junco com água
    perto (`CartaoBeira.agua`), com folga do alcance em volta dos chunks (a
    faixa do vizinho entra sem corte na divisa), e monta por chunk uma grade
    de 0,5 u (`faixaDoJunco`, `LoteGrama.faixaJunco`): por vértice a
    distância ao pé mais perto e quanto a água cobre o chão (`aguaEm`: 0 no
    seco, 1 a partir de 0,06 u de lâmina). Só as células perto de junco com
    água; y = nível + 0,015 u. Fora da água não há faixa.
  - O shader multiplica a cor da tela por `1 − força × (1 − suave(d /
    largura)) × água`, depois da água (`renderOrder` 4: a lâmina 3 já copiou
    o fundo para a refração e o reflexo), com teste de profundidade e sem
    escrever nela. Uma chamada por chunk; força e largura são uniforms.
  - Padrão A: força 0,6, largura 0,9 u (B43, operador 2026-12-17; era
    1,2 u). A malha cobre até 2 u.
  - Para a sim: `abrigoJuncoEm(x, z, semente)` dá 0–1, a mesma conta com a
    largura padrão (aceita a lista de pés de uma área, `pesDeJuncoNaArea`).
  - Captura (semente 42, lobo em 167, 217; à esquerda a mancha R5b, à
    direita a faixa A): [faixa_b40_antes_depois](../estudos/juncos/faixa_b40_antes_depois.jpg).
- O junco de longe (mip pintado) e a faixa são fixos desde o R19 (a faixa
  ainda sai na etapa `grama-sem-sombra-junco` do TESTE DE GPU, por
  `OTIM.sombraJunco`). A faixa é a A (força 0,6 × largura 0,9 u em
  `FAIXA_JUNCO`), escolhida no teste guiado do T1 e fixa no T1b (saiu o
  botão FAIXA DO JUNCO, que comparava com B 0,75 × 0,9 u e C 0,6 × 1,2 u).
  O TESTE DE GPU mede a faixa na etapa
  `grama-sem-sombra-junco`.

## Lago pelo relevo e delta na foz (N4)

Etapa do bloco [margens naturais](../ROADMAP.md#blocos-fechados)
([análise](../conceito/agua.md#revisão-de-naturalidade-análise-2026-12-13)):
o lago era um disco cavado (±18% de ruído) e a foz uma trombeta. Tudo na
[hidrografia](../../web/src/sim/mapa/hidrografia.ts); nível, travessia e a
regra da água não mudam.

- **Beira pela curva de nível** (`contornoDoLago`): cada bacia guarda o relevo
  em volta do lago numa grade polar (`Bacia.anomalia`: 17 anéis até 2 raios ×
  32 setores, a média do anel menos a altura — > 0 num vale, < 0 num
  espigão), lida por Catmull-Rom (`anomaliaDoLago`), o que tira o ruído
  miúdo. A beira anda até ±`DESLOCA_LAGO` (35%) do raio por
  `tanh(anomalia / 0,07)`: braço onde chega um vale, ponta no espigão; o
  efeito some entre 1,35 e 1,8 raio. É a curva de nível com o desvio
  exagerado: a tigela do relevo é mansa (~0,035 por u) e a curva crua mal
  sairia do círculo. O campo é dividido pelo gradiente, para continuar
  ~distância (as uniões suaves com rio e delta arredondam na escala certa).
  O ruído antigo ficou em ±6% (`IRREGULAR_LAGO`, enseadas miúdas). No
  terminal-pântano (5 u) o relevo mexe só 12%.
- **Fundo e margem pelo contorno** (`chaoDoLago`): na água o fundo desce do
  lábio (6 cm) ao fundo cheio ao longo de um raso de 0,8 u (lado íngreme) a
  3 u (lado manso; mais largo, o junco da N3b, que ocupa todo raso até 0,3 u,
  fechava o lago inteiro na captura), pelo declive do chão logo além da beira. Fora, a margem
  sobe do lábio ao chão em `1 − (1 − u)²`. A terra rente ao lago nunca fica
  abaixo do nível: a baixada é aterrada até a soleira (3 cm acima da água) e
  o rio corta o canal depois (`solo`).
- **Delta** (`DeltaFoz`, `deltaDoRio`): onde a linha do rio cruza a beira
  pelo relevo, um lóbulo elíptico de terra baixa (`comp` ≈ 1,5 + 1,8 × a meia
  largura do rio, até metade do raio e do caminho ao centro; meia largura 1,3
  × `comp`; três lóbulos na frente) avança no lago, unido à beira por mínimo
  suave de 2 u. O chão dele sobe a soleira e uma coroa de 6 cm, e o banhado
  é cheio ali (o junco e a taboa da N3 tomam o delta). O canal atravessa o
  lóbulo com 60% da largura do tronco (`CANAL_DELTA`, distributário) e, nos
  rios largos com lugar antes do centro, uma barra de foz (ilhota de areia
  logo além da ponta, com baixio em volta) divide a saída em duas. A boca
  quase não abre mais (`FOZ_ALARGA` 1,1 → 0,35): sumiu a trombeta. Lóbulo
  que mal passa da largura do canal não entra; o terminal-pântano não tem
  delta (o rio se perde no brejo). A pluma (`bocasNaArea`) parte da ponta do
  delta.
- **Quem lê a beira nova**: `margemVivaEm` (nível e banhado do desenho da
  beira), o banhado e as poças do lago (R4, medidos da beira e não mais do
  círculo) e `hidroEm` (distância à água da flora e do habitat). A vegetação
  da beira (N3/N3b) acompanha sozinha.

Testes: `margem_n4.test.ts` (a beira segue a anomalia do relevo — correlação
mediana ~0,8 — e não é disco; raso mais largo no terço mais manso; o delta
tem terra encharcada ao lado do canal, o canal tem água e a linha chega ao
lago; barra de foz seca; sem cova seca rente ao lago). Ajustados com a causa
no comentário: `hidrografia` (a boca no lago abre > 0,4, não > 1; a barra é
terra no eixo), `agua_a5b` (a boca fica na ponta do delta; a pluma do outro
delta chega ao eixo), `pantano_r4` (a volta é medida 3 u fora da beira real),
`agua_a5c` (P99 das viradas 30° → 35°, medido 32,8°: as cúspides entre canal
e lóbulo e a barra na treliça de 0,5 u; quinas > 60° 0,1% → 0,15%, das poças
do banhado encostando na beira nova).

Não verificado: a leitura do delta e da beira no aparelho; em parte dos
deltas o canal serpenteia dentro do lóbulo e cobre um dos lados (a terra
fica só no outro); o FPS (o contorno usa a grade da bacia, sem amostrar o
relevo a mais).

## Planície: dique e lagoas (N5)

Etapa do bloco [margens naturais](../ROADMAP.md#blocos-fechados)
([análise](../conceito/agua.md#revisão-de-naturalidade-análise-2026-12-13)):
a várzea da [R3](#várzea--brejo-r3) era uma faixa plana com dedos d'água
perpendiculares ao rio (cápsulas em pente) e o banhado da
[R4](#pântano-completo-r4), dedos rumo ao centro do lago. Tudo na
[hidrografia](../../web/src/sim/mapa/hidrografia.ts); onde há várzea
(`varzeaEm`) e banhado não mudou.

- **Dique e baixada** (`perfilDaMargem`): depois da faixa rasa, a faixa da
  várzea começa no dique marginal — sobe até a crista (`DIQUE_ALTO` × peso,
  ~13 cm acima da água) a 30% de `DIQUE_LARG` × a faixa e desce em curva
  suave — e segue na baixada encharcada (`BAIXADA_ALTO`, ~1,5 cm acima da
  água, cheia já com 1/3 do peso: mais baixa, a faixa larga ficava sob o
  nível sem água) até a subida da margem. A faixa ficou mais larga
  (`LARG_VARZEA` 5–8 u, cheia com metade do peso; `ALCANCE_VARZEA` 10 u).
  Como todo o perfil, só corta o chão: o dique é o chão que fica de pé.
  Semente 42 (lados com várzea > 0,6): crista mediana ~0,12 u, baixada
  ~0,02 u acima da água.
- **Lagoas** (`formaLagoa`, `campoLagoa`): um arco de círculo engrossado de
  `PONTA_LAGOA` (1,35 u, ponta redonda) a `MEIA_LAGOA` (1,6–2,1 u) no meio,
  com as pontas curvadas para a água — o meandro abandonado. O ápice cai na
  baixada; as pontas param a `DIQUE_LAGOA` (1,6 u) da água, então quanto mais
  longe o ápice, mais fechado o crescente (até `ARCO_MAX`), e rente ao dique
  a lagoa é quase reta, deitada ao longo do rio. ~1/3 (`LIGADA`) tem um
  sangradouro (cápsula de 0,8 u, `ligaLagoa`) de uma ponta só até dentro da
  lâmina; as outras ficam soltas atrás do dique.
- **Várzea** (`lagoasDoRio`): candidatos a cada `PASSO_LAGOA` (8 u) ao longo
  da linha, um de cada lado, decididos pela várzea logo atrás do dique (≥
  0,35) com a alternância de lados da R3 (o meandro antigo ia de um lado e do
  outro); a beira conta com a margem que ondula. Cada lagoa precisa caber:
  o eixo a `DIQUE_LAGOA` da água (rio e lago) além da largura, e longe das
  outras (sem se fundir em mancha). Semente 42: 7 lagoas nas 9 bacias (7 na
  semente 7, 3 ligadas).
- **Banhado** (`criarPocaDoLago`, `candidatoDoLago`): as mesmas lagoas, com o
  ápice numa grade de `PASSO_POCA_LAGO` (4,5 u), uma por vizinhança de ±1
  célula, a normal pelo gradiente do contorno do lago (N4) e o sangradouro
  descendo esse gradiente. Precisa de banhado ≥ 0,2 no ápice e no corpo,
  chão baixo, e ficar longe da lâmina dos rios e das lagoas da várzea (níveis
  diferentes fariam serrote). Como a lagoa pede ~5 u de chão baixo e plano,
  são poucas: 3 na semente 42, 1 na 7 (o pântano tem as dele); onde o
  banhado é estreito, fica só o chão encharcado.
- **Fundo** (`fundoDaLagoa`): 5 cm na beira (a linha d'água é a do
  contorno), `FUNDO_LAGOA` (0,32 u) a partir de ~1,3 u para dentro — além do
  raso do junco (0,3 u), um espelho aberto que o nenúfar pode ocupar; sem
  passar do fundo máximo do rio (a lâmina desceria). Água parada, a vau.

Testes: `margem_n5.test.ts` (dique mais alto que a baixada; sem água rente
ao rio onde eram os dedos; lagoas alongadas, paralelas ao rio, paradas, com
espelho fundo, terra entre a lagoa solta e o rio, poucas ligadas e algum
crescente; no banhado, deitadas ao longo da beira e no nível do lago;
sementes 42 e 7). Ajustados com a causa no comentário: `margem_r3` (lagoas
na baixada a 2,6–7 u e baixada quase no nível no lugar dos dedos e da faixa;
a alternância medida a 3–5 u), `pantano_r4` (fundo até 0,36), `margem_n4`
(a cova ignora 12 u em volta dos rios: a baixada vai até ~10 u, no nível de
um rio que pode estar abaixo do lago) e `margem_n2` (rio calmo da semente 7:
~0,28 → ~0,17 sem os dedos colados à lâmina; fora da várzea, igual). O censo
da A5c passa sem mudança.

Capturas por software (semente 42) antes/depois: `--lobo 182,218` (o juncal
em pente vira o rio com uma lagoa comprida ao lado, atrás de uma faixa de
terra vegetada) e `--na-agua --zoom 0.9` (igual: o banhado do lago do início
é estreito demais para lagoa). Não verificado: o FPS e a montagem dos chunks
no aparelho (a várzea agora lê até 10 u do rio); a leitura do dique no
celular (13 cm, coberto de grama e junco); a lagoa reta rente ao dique pode
ler como um segundo rio; o nível da lagoa da várzea segue o do rio no ponto
mais perto (no rio lento, poucos cm de um lado ao outro); a cheia sobre as
lagoas.

## Rio no vale (N6)

Última etapa do bloco [margens naturais](../ROADMAP.md#blocos-fechados)
([análise](../conceito/agua.md#revisão-de-naturalidade-análise-2026-12-13)):
o rio era a reta nascente → destino com duas senoides de onda longa (50–100
u); onde o chão subia ele cortava canal de até ~3 u com encosta de 1:1,6, e
numa baixada o nível descia com o chão e subia de volta. Tudo na
[hidrografia](../../web/src/sim/mapa/hidrografia.ts); a regra da água, a
travessia e a cheia não mudam.

- **Espinha do vale** (`espinhaDoVale`): caminho de menor custo da nascente
  ao destino numa grade de `PASSO_VALE` (4 u), por Dijkstra a partir do
  destino, lendo o chão só das células visitadas. Cada u de caminho custa
  `1 + CUSTO_ALTURA` × a altura acima do destino (puxa para o fundo do
  vale) e cada u que a água subiria custa `CUSTO_SUBIDA` (30) u (contorna o
  espigão). Fica na bacia e, no afluente, longe do principal até a
  confluência. Reamostrada a 2 u e suavizada (3 médias de ±3 pontos). Sem
  caminho, ou se a linha não couber, vale a corda reta de antes.
- **Meandro pela largura** (`linhaPelaEspinha`): a linha é a espinha mais
  um desvio pela normal dela. A onda é `ONDA_MEANDRO` (10–14, sorteado por
  rio) × a largura da lâmina ali, ±20% por um ruído: curvas curtas no
  riacho, longas no rio largo. A amplitude é `FRACAO_MEANDRO` (0,17) da
  onda, cada curva de um tamanho (0,6–1,4), menos no declive (até −70%),
  nunca mais que cabe no fundo do vale (meia largura até a encosta 0,5 u
  acima do chão da espinha, menos a meia lâmina) nem que 0,6 do raio de
  curva da espinha. **Assimetria**: a fase passa por `φ = θ + κ(1 − cos
  2θ)/2` (`ASSIMETRIA` 0,3): o ápice de cada curva anda rio acima e os
  zeros ficam nos múltiplos de π — a chegada na foz (A5) segue igual.
- **Nível que não sobe** (`tracarRio`): o nível é o perfil `cheio` (cada
  baixada cheia até a soleira rio abaixo) enquanto a baixada tem até
  `ENCHE_PLANO` (1,6 u) de fundo; na serra (elevação 0,5–0,62,
  `SERRA_GARGANTA`) só `ENCHE_SERRA` (0,15) e a soleira é cortada. Saiu o
  teto da A8c (nível ≤ chão − 0,1), que fazia o nível subir de volta.
- **Lagoa e brejo de passagem** (`Passagem`, `passagensDoRio`,
  `passagemEm`): cada trecho em que o nível passa do normal vira uma
  baixada com nível único. O alcance para os lados é medido no relevo
  (onde o chão passa do nível, 3–12 u). Funda (≥ 0,22 u) e comprida (≥ 4
  u), fechada dos lados, é **lagoa**: a beira é a curva de nível do relevo
  no nível dela (o contorno pela diferença de altura ÷ gradiente), fechada
  no alcance com um talude de 0,3; a água é de lago, parada. Rasa, é
  **brejo**: o chão abaixo do nível é aterrado até 3 cm acima dele (some
  numa faixa de 3 u), o rio corta o canal por dentro e `brejoDePassagem`
  entra no banhado de `margemVivaEm` e `hidroEm` (junco, taboa, chão
  encharcado, bioma de pântano). O aterro é feito antes de qualquer corte (o canal de outro
  rio que passe ali corta depois) e a lagoa não cobre a lâmina mais baixa
  de outro rio. Nenhuma baixada a menos de 8 u da foz nem nos 2 primeiros
  pontos (o olho d'água corta o chão aterrado).
- **Planície aluvial** (operador, 2026-12-13: mais lagoas, aterrar a
  planície): a **baixada aberta** (relevo que não volta ao nível em 12 u,
  para algum lado) fica cheia como as outras — antes a soleira era cortada
  com vale largo e saía ~1 lagoa por semente. O alcance vai ao máximo (12 u)
  e o chão sob o nível é aterrado rente a ele (3 cm acima), com um **dique**
  na beira (`DIQUE_PLANICIE`, +10 cm, da beira da lâmina a 3 u dela). O
  aterro some numa faixa de `VALE_PLANO` u por u de aterro na borda (3–12 u,
  `BANDA_PLANICIE`): rampa de ~1:5, sem muro de aqueduto. Do mesmo rio vale
  a baixada mais perto (a de cima, mais alta, não aterra a de baixo).
- **Lagoas da planície** (`lagoasDaPlanicie`, `lagoaDaPlanicie`): a forma
  da [N5](#planície-dique-e-lagoas-n5) (arco engrossado, pontas curvadas
  para o rio a `DIQUE_LAGOA` da lâmina), candidatos a cada
  `PASSO_LAGOA_PLANICIE` (7 u) ao longo do trecho, um de cada lado, com
  chance de 0,85. Cada uma pede o chão original sob o nível em todo o eixo
  (é a baixada que o aterro fecha), cabe no alcance e não encosta em outra
  nem na lâmina do rio inteiro. O chão é cavado até o fundo da N5 (0,32 u)
  mesmo sobre o aterro de outra baixada; a água é de lago, parada, no nível
  da baixada. O brejo (`brejoDePassagem`) cobre a planície até o alcance:
  junco e taboa na volta; a rampa do aterro já não é banhado (longe da
  água não há banhado, R4).
- **Vale na escala do rio** (`valeEm`): onde o rio corta a soleira fora da
  serra, a encosta é `VALE_PLANO` (1:5); na serra, a `VALE` de antes (1:1,6).
- **Garganta** (`Rio.garganta`, `gargantaDoRio`): 0..1 por ponto, o corte
  além do normal de 0,35 a 1,1 u vezes a serra. Ali a margem é barranco dos
  dois lados com a parede inteira, menos nas saídas da
  [R5](#laje-de-pedra-quedinhas-e-garganta-transitável-r5), que também põe
  a rocha na margem e no leito.

Medido (sementes 42 e 7, 3×3 bacias): pontos com o nível subindo 19 e 198
→ 0; corte fora da serra P99 3,25/3,09 u → 1,32/0,65 u (P90 0,54/0,15), e
onde ele passa de 0,5 u o vale tem meia altura a ≥ 1,2 u por u de corte;
gargantas 7 e 44 pontos. Lagoas por semente (9 bacias; sementes 42, 7,
3, 11, 99): antes, só as de passagem, 1, 1, 1, 0, 0; com a planície
aterrada, mais 29, 20, 43, 43, 36 lagoas da planície (e ~60–75 brejos). A bacia
leva ~50–100 ms a mais (Dijkstra e sondagem do vale), uma vez por bacia.

Testes: `margem_n6.test.ts` (nível que nunca sobe; corte raso e vale largo
no plano, garganta só na serra; água no nível da baixada, brejo rente ao
nível e encharcado, sem cova seca; onda do meandro pela largura e ápice
rio acima). Ajustados com a causa no comentário: `hidrografia` (a junção pode cair numa lagoa de passagem; afluentes por principal 0,88). Os testes de etapas anteriores com
coordenada ou contagem fixa nos rios antigos passaram a procurar o caso
pela regra, em várias sementes e janelas (A5d, A7d, A7e, A8b, A8c, B1, CB2,
L2, N1, N2, N3, N5, R2, R6, T2/T4, chão da beira, rio interativo, flora
detalhada, cotas). Limites mudados, com a causa no comentário: N1 (faixa
da cheia < 1,4 u, grama até a água > 0,7: a encosta do vale é mansa), R2
(banco ≤ 0,7 das curvas de dentro fortes: o meandro pela largura tem
muita curva forte), A8b (pedra longe da água < 0,3%; grama longe ≥ 0,55,
> 80% inteira: a planície é rente ao nível), flora detalhada (piso da
janela do início 120 árvores: a planície tomou chão da mata), cotas (o
brejo de passagem tem limite próprio, ≤ 8%). Na tempestade (A7d, A7e, B1)
"não afogar o mapa" vale fora da planície aluvial, que alaga por regra
(39–44% dela funda). Junto: sem raiz na baixada aterrada, sem gramado no
banco de cascalho pleno e sem banco na garganta.

Não verificado: a leitura no aparelho (lagoa, brejo e vale largo), o FPS e
a montagem dos chunks (o vale mais largo e as baixadas leem mais chão em
volta do rio).

## Laje de pedra, quedinhas e garganta transitável (R5)

Bloco [rios, margens e pântano](../ROADMAP.md#blocos-fechados)
(2026-12-14). Onde o rio tem força na serra a água lava o solo: margem e
leito de rocha, e o rio desce em degraus. Tudo na
[hidrografia](../../web/src/sim/mapa/hidrografia.ts), por regra; a
travessia, a cheia e a regra da água não mudam.

- **Laje** (`Rio.laje`, `lajeDoRioEm`, 0..1 por ponto): o declive médio do
  nível em ±8 u (`JANELA_LAJE`), em rampa de 0,03 a 0,07 (`LAJE_DECLIVE`),
  vezes a serra (`LAJE_SERRA`, 0,2–0,5 da rampa `SERRA_GARGANTA`); toda
  garganta da N6 é laje. Nada no olho d'água; nas baixadas de passagem (e 2
  pontos em volta) só a garganta. Medido (9 bacias): 47–89 pontos de 2 u por
  semente (42, 7, 3, 11, 99, 5), só na serra.
- **Quedinhas d'água** (`Rio.queda`, `quedasDoRio`): na laje o nível não
  desce em rampa. Cada poço vai do ponto depois de uma queda até onde o nível
  original já desceu a altura sorteada (`QUEDA_ALVO`, 0,25–0,45 u) ou até 5
  pontos (`POCO_MAX`), e fica no nível do fim dele; a queda na entrada leva a
  descida toda. O nível só desce e nunca passa do original (a garganta é
  medida antes, pelo corte da N6). Quedas de 0,14 a 0,6 u (`QUEDA_MIN`,
  `QUEDA_MAX`; fora disso o trecho segue em rampa), a 6 u ou mais do olho e
  do destino, nunca na passagem. Medido: 16–38 quedas por semente, altura
  mediana ~0,28 u. No eixo (`pontoNoRio`) a queda ocupa `QUEDA_LARGURA` (2,2)
  u de caminho por u de altura no meio do segmento: o leito acompanha a ~34°,
  abaixo da falésia de 45° da [regra do relevo](criatura.md) — o lobo sobe e
  desce o rio a pé.
- **Água branca** (`AguaFixa.queda`, só desenho): da borda da laje ao pé da
  queda e um pouco no poço de baixo; `fluxoVisual` a soma à corredeira e à
  velocidade desenhada (a regra da correnteza não lê).
- **Saídas da garganta** (`Rio.saidas`, `saidaEm`): a parede dos dois lados
  prendia o lobo no leito (até 146 u na semente 7). A cada 10–14 u de
  garganta (`PASSO_SAIDA`, `PASSO_SAIDA_VAR`), alternando os lados, a parede
  vira rampa de laje — o tálus de uma grota lateral: sem barranco já na
  metade da saída e com a encosta a `VALE_SAIDA` (2,6) u por u de altura,
  ~30° no pé. A saída é medida no **mundo**, pelo eixo dela (ponto do rio e
  normal do lado), cheia até 2,5 u do eixo e sumindo em 5,5, um pouco mais
  larga em cima: pela fração do rio, no alto da rampa numa curva, o ponto do
  eixo mais perto andava vários u e a parede voltava no meio dela.
- **Desenho** ([`terreno_relevo_view`](../../web/src/terreno_relevo_view.ts)):
  canal novo da margem viva (`MargemViva.laje`, o 9º de `CANAIS_VIVA`,
  atributo `margemLaje`). Na parede e numa faixa recortada até ~1,8 u da
  água, rocha cinza (`uLaje`, `uLajeEscura`) em placas com fendas, estratos
  horizontais na parede e mais escura onde a água molha; no leito, laje
  escura com limo. Toma o lugar da terra do barranco, das camadas e da lama:
  a laje não tem lama (`lama` × (1 − laje)) nem raiz (`decorDaMargem`).
- **Mapa global (GL1):** a laje lê só o relevo (serra) e o rio; a
  temperatura por lugar, quando vier, pode entrar como mais um fator da
  receita (gelo na queda, musgo na laje úmida) sem mudar o traçado.

Testes: `margem_r5.test.ts` (laje só na serra com força e em toda
garganta; quedas na laje com o nível caindo de uma vez, leito abaixo de 45°
e água branca; nada de espuma fora delas; a saída sobe sem passo acima de
45°; margem de laje sem lama e sem raiz; 6 sementes, 9 bacias). A
`agua_a8c` volta a contar a garganta no canal fechado: o maior trecho preso
cai de 146 para ≤ 10 (semente 7). Ajustados, com a causa no comentário:
`margem_r2` (as raízes que ancoravam na semente 42 eram parede de serra, que
virou laje: os chunks de 3 sementes entram juntos, ordenados pelas raízes que
`ancoraDaRaiz` aceita no chão analítico tomado na malha de 0,5 u).

Custo (bench de 51 mil `aguaEm` e 25 mil `margemVivaEm` nas sementes 42 e
7, antes → depois): `aguaEm` 23,7/16,3 → 21,3/14,4 µs, `margemVivaEm`
8,4/5,7 → 7,0/6,2 µs, 9 bacias 298/225 → 323/221 ms — dentro do ruído; o
chunk com margem leva um float a mais por vértice.

Capturas por software: `tools/captura.sh --local --semente 7 --lobo 228,186
--zoom 0.6` (garganta com a parede de laje e a saída) e `--semente 42 --lobo
214,86 --zoom 0.5` (riacho da serra com as quedinhas). Não verificado: o FPS
no aparelho; a queda vista de perto no celular (a câmera de cima mostra pouco
do degrau). A vegetação da beira e a grama na laje: ver o
[L11](#chão-mineral-da-beira-lote-l11-b22-b26).

## Beira de mata e resto da F3 (R6)

Última etapa do bloco [rios, margens e pântano](../ROADMAP.md#blocos-fechados)
(2026-12-13): o que a [N3](#vegetação-da-beira-n3) não cobriu e a beira de
mata do [conceito](../conceito/agua.md#tipos-de-margem-análise-2026-12-13).
Seguiu a lição de custo da [N3b](#beira-de-junco-densidade-e-custo-n3b):
planta pequena e numerosa é cartão da camada `beira`; malha 3D só para peça
grande e pouca, e reaproveitada (nenhuma malha nova).

- **Cartões novos** ([beira_plantas](../../web/src/sim/mapa/beira_plantas.ts),
  `plantasDaBeira` e `cartoesDaBeira`; atlas `texturaBeira` com 8 colunas,
  1024 × 128; o shader deita os tipos 2 a 5, `cartaoPlano`):
  - **Agrião** (coluna 4, plano): tapete de folhinhas redondas verde-vivas
    com cachinhos brancos, boiando a 3,5 cm do nível (sobe com a cheia como
    o nenúfar), dois tapetes por ponto. Nasce na água rasa que CORRE: rio de
    `declive` ≥ 0,006, até `AGRIAO_FUNDO` 0,18 u de fundo, rente à beira
    (`corrente` ≤ 0,5) e fora da água turva; e no raso em volta do olho
    d'água. Na beira mansa (declive até 0,015) divide as colônias com o
    junco. Nada no meio da correnteza.
  - **Folhas boiando** (coluna 5, plana): folhas de outono soltas, até
    `FOLHAS_DA_BEIRA` 1,3 u da linha d'água (`corrente` ≤ 0,6), onde a
    mata chega na água: `mataEm` é o peso da floresta de `pesosBioma` sem a
    margem (umidade e altitude com o ruído de borda), lido numa grade de 2 u.
  - **Arbustos** (colunas 6 e 7, em pé; 30% com flores miúdas): a faixa de
    moitas do rio em **campo aberto** (mata ≤ 0,35, fora da serra e do
    banhado), de 0,7 a `ALCANCE_ARBUSTO` 3,4 u da água e até 1,6 u acima
    dela (no alto do barranco também, a 1,4 u da borda), em colônias de ~5 u
    que se fecham e abrem. Escolhido no lugar da mata de galeria de árvores:
    a margem já é mata ciliar rala (G2) e árvore a mais pesaria. Cada moita
    tem 1–2 cartões cruzados de 1–1,4 u (× escala) e uma **copa deitada** a
    70% da altura (`CartaoBeira.tampa`, `instanceColor.b` = 1: o desenho do
    arbusto sem o pé, deitado, sem a cheia) — de cima, só os cartões em pé
    liam como um X fino perdido no capim alto da CB2.
- **Árvore inclinada e raízes** ([beira_mata](../../web/src/sim/mapa/beira_mata.ts),
  `inclinacaoDaArvore`; `flora_plano`): a árvore da vegetação a até 3 u da
  linha d'água pende 8–24° para ela (90% rente à água, caindo com a
  distância; a direção é o gradiente da `borda`). Desde o L5 ela não
  tomba rígida: o tronco se **curva** para a água no shader (~13–38°, ver o
  [guia da flora](flora.md#porte-troncos-caídos-e-galhos-t1-e-a-árvore-curvada-l5));
  a arvoreta da mata ciliar (R6b) também. Na frente dela, se a beira é parede,
  duas raízes do R2 (`ancoraDaRaiz`) pendem do barranco.
- **Troncos caídos na curva de fora** (`troncosNaCurva`): uma célula de 4 u
  por candidato; o ponto anda até ~0,7 u da linha d'água, na margem de fora
  (`curva` ≤ −0,3), com rio a 1,5 u à frente; probabilidade 0,7 × a curva ×
  (0,25 + 0,75 × mata). A malha `Troncos_caidos` do asset deita da beira
  para dentro do rio (desvio de até ±26°), a ponta descendo até ~12 cm
  abaixo do nível. Cada tronco cai num chunk só (a varredura tem uma célula
  de folga).

Custo medido (`prepararJanela(96, 144)` com o resumo da flora, semente 42,
janela de mata, sobre o lago da [N4](#lago-pelo-relevo-e-delta-na-foz-n4)):
triângulos da flora 795 214 → 796 102, grupos de instância 393 → 393; camada
`beira` 3 111 → 3 240 cartões, 14 → 16 malhas (uma por chunk); `floraMs`
dentro do ruído (~100–200 ms). (Antes da N4: 793 077 → 793 965 e 2 562 →
2 694. Com o raso do lago mais curto da correção da N4, a janela fica em
795 360 tri, 393 grupos e 2 813 cartões.) Nas capturas: o campo do
`--lobo 184,122` 766 mil → 770 mil triângulos e 216 → 220 draw calls; o rio
do `--lobo 160,146` 663 → 665 mil e 296 → 299; a mata do `--lobo 131,190`
igual (618 mil, 361).

Testes: `margem_r6.test.ts` (onde nasce cada coisa: agrião só na água rasa
que corre, nada no meio da correnteza; folhas só rente à beira de mata;
arbustos só no campo aberto, fora da água; cartões planos no nível e copa do
arbusto; árvore inclinada para a água; troncos na curva de fora com o rio à
frente e o mesmo recorte por chunk; custo). Semente 42, janelas de 80 u da
mata (131,190) e do campo (184,122): 40 agriões, folhas 48 × 2, arbustos
129 no campo × 18 na mata, 4 troncos caídos na mata. `margem_n3` e
`margem_n3b` contam só as plantas delas (a N3 muda pouco: ~557 juncos na
água em vez de ~565, o agrião toma umas colônias da beira mansa).

Capturas por software (semente 42) antes/depois: `--lobo 184,122` (riacho
no campo: moitas redondas dos dois lados e um tronco caído atravessando),
`--lobo 160,146` (tronco caído entrando do lado de fora da curva, moitas na
margem do campo), `--lobo 154,167` (árvore pendendo sobre o rio e troncos
na curva), `--lobo 137,195 --zoom 0.45` (tronco atravessando o rio,
folhas de outono boiando rente à beira da mata), `--lobo 131,190`,
`--lobo 141,203`, `--lobo 232,242` e `--na-agua` (quase iguais: no lago e
na mata densa a R6 só soma folhas). Não verificado: o FPS no aparelho; se o
agrião e as folhas leem no celular na escala padrão (pequenos); a copa do
arbusto no gelo e na neve (seca para a palha como o junco); como a
criatura trata o tronco caído na água (passa por ele ou esbarra).

## O que boia e os molhos de junco (lote L2)

Rodada de ajuste da [N3b](#beira-de-junco-densidade-e-custo-n3b) e da
[R6](#beira-de-mata-e-resto-da-f3-r6) pelos bugs B2–B4 do operador
(2026-12-13), mais a parte flutuante da R6b
([conceito](../conceito/agua.md#beira-de-mata-arbustos-flutuantes-e-mata-ciliar-observação-2026-12-13)).
Tudo em [beira_plantas](../../web/src/sim/mapa/beira_plantas.ts),
[grama_lote](../../web/src/sim/grama_lote.ts),
[grama_view](../../web/src/grama_view.ts) e
[grama_textura](../../web/src/grama_textura.ts).

- **O cartão que boia segue a superfície** (B2, R6b): o nenúfar, o agrião e
  as folhas guardam a inclinação do nível (`PlantaBeira.inclina`,
  `inclinacaoDoNivel`: o plano por mínimos quadrados do nível de `aguaEm` em
  8 pontos na escala do cartão, até `BOIA_INCLINA_MAX` 0,15) e a matriz da
  instância cisalha os eixos deitados (`y += gx·dx + gz·dz`): no rio o
  cartão desce com a correnteza; no lago fica plano. O segundo tapete do
  agrião boia no nível de onde está. Nos cantos dos cartões que boiam
  (semente 42, três recortes) o desvio ao nível caiu de 4,0 para 1,2 cm
  (P95); o resto é a curvatura do próprio nível rente à beira.
- **A lâmina não corta o que boia** (B2): a superfície desenhada não é um
  plano fixo (sobe com a casca de lama e a folga, até ~3 cm; na cheia a
  água da grade sobe e desce com a simulação; a treliça interpola o nível).
  O shader da beira traz o cartão que boia `BOIA_VIES` 0,15 u para a frente
  ao longo do raio da câmera (a posição na tela não muda, só a
  profundidade): a lâmina, transparente e desenhada depois, perde o teste
  de profundidade sobre ele até ≥ 7 cm de subida com a câmera a 30°. A copa
  deitada do arbusto não entra.
- **O que boia não se cobre** (B3): só nasce na **vaga** — a grade de
  0,7 u em quadras de 2 × 2 células, uma célula sorteada por quadra
  (`raioDaVaga`). O raio livre é a metade da distância à vaga vizinha mais
  próxima × `BOIA_FOLGA` 0,94 (entre `BOIA_RAIO_MIN` 0,22 e
  `BOIA_RAIO_MAX` 0,75 u); o desenho de cada cartão
  (`ALCANCE_DESENHO` × o lado) cabe nele, então dois que boiam nunca se
  sobrepõem, em qualquer chunk (a conta usa só posições sorteadas). A vaga
  leva a chance da quadra inteira, 1 − (1 − p)⁴, e a célula fora da vaga
  que teria planta que boia fica água aberta: a colônia ocupa a mesma
  área. Menos cartões, espaçados: semente 42, a janela do `--lobo 131,190`
  tem 39 nenúfares (antes mais de 50, sobrepostos); agrião ~13 e folhas ~21 nos
  recortes da R6 (antes ~40 e ~48).
- **Junco em molhos de indivíduos** (B4): a arte do junco virou 13–16
  hastes quase eretas, cada uma com a sua base, espaçadas na largura do
  cartão (antes 22–28 saindo de um molho estreito e abrindo em leque, o
  "facho"); o molho espalha os 4–6 cartões num anel de 60–100% de
  `MOLHO_RAIO_JUNCO` 0,5 u (× escala), um por setor, e os molhos vizinhos
  se sobrepõem (~90% deles), como na grama. A ciperácea não mudou. O
  sorteio do atlas mudou, então o desenho das outras colunas também
  (mesmo estilo).

Testes: `margem_l2.test.ts` (nenhum par que boia mais perto que a soma dos
raios, e cada desenho dentro do raio; os cantos do cartão no nível da água
na matriz do lote; o viés cobre 7 cm; cartões do molho de junco espaçados,
molhos sobrepostos e as bases das hastes espalhadas no atlas);
`margem_n3b` e `margem_r6` contam menos que boiam, com a causa no
comentário. Custo: a janela da R6 ficou com 2 676 cartões da beira (antes
2 813), triângulos e grupos da flora iguais.

Capturas por software (semente 42): `--na-agua --zoom 0.5` (nenúfares
soltos, sem se cobrir; o junco do lago em hastes separadas),
`--lobo 182,218` (a várzea: juncal fechado pela sobreposição),
`--lobo 184,122 --zoom 0.45` (agrião inteiro sobre o riacho). Não
verificado: no aparelho, se a lâmina ainda corta algo na cheia forte ou na
chuva (o viés cobre até ~7–15 cm conforme o ângulo); se o viés deixa o
cartão que boia aparecer na frente de uma haste ou pata muito perto dele;
se a colônia de nenúfar ficou rala demais para o gosto do operador.

## Mata ciliar, arbustos vazados e o lote L3 (R6b)

Fecha a beira de mata pedida depois da [R6](#beira-de-mata-e-resto-da-f3-r6)
([conceito](../conceito/agua.md#beira-de-mata-arbustos-flutuantes-e-mata-ciliar-observação-2026-12-13))
e os bugs B5 e B6 do operador (2026-12-13). A densidade do que boia (lote L2)
não mudou.

- **Mata ciliar** ([vegetacao](../../web/src/sim/mapa/vegetacao.ts),
  `chanceCiliar`): a célula com terra numa faixa estreita junto de rios e
  lagos — de `CILIAR_DE` 1,1 a `CILIAR_ATE` 3,8 u da linha d'água, medido na
  posição da árvore (`aguaComBordaEm`) — ganha uma segunda chance de árvore,
  `CILIAR_DENSIDADE` 0,5 × o fator do bioma (banhado 0,25, serra 0,35), num
  sorteio próprio: as árvores de antes não mudam, e a faixa só entra onde a
  árvore do bioma não sairia nem com a densidade cheia (a mata reduzida do
  jogo continua subconjunto da padrão). Só **arvoreta**, também no perfil
  F1: espécie ou variante nova no chunk é grupo de instância novo (draw call,
  e outro na sombra) — com um quarto de mata a captura do campo ganhava ~40
  draw calls; com espécie F1 sorteada, +20 grupos por janela. A árvore da
  faixa pende para a água como as outras (R6). Não foi preciso a versão
  simplificada à distância.
- **Arbustos vazados** ([beira_plantas](../../web/src/sim/mapa/beira_plantas.ts),
  `cartoesDaBeira`; [grama_textura](../../web/src/grama_textura.ts)): cada
  moita tem 5–7 painéis em pé de 0,8–1,1 u (eram 1–2 de 1,15–1,55), o miolo
  e os outros com o CENTRO num anel de `ARBUSTO_ANEL` 0,22–0,48 u (um por
  setor) e giros sorteados, os de fora a 70–90% da altura; duas copas
  deitadas (o miolo a 70% da altura e uma deslocada a 50%). A arte das
  colunas 6 e 7 virou 11–14 cachos de folhas miúdas com vãos entre eles:
  a copa cobre ~55% do contorno (era 95–99%), a luz passa e o painel de
  trás aparece; as flores só nascem sobre folha. Ficou decente na captura,
  sem o modelo 3D.
- **Plantas finas mais grossas** (pedido do operador): as hastes do junco
  têm `JUNCO_HASTE` 6,5–8 px na base e `JUNCO_PONTA` 2,6 px na ponta (eram
  3,6–5 e 1,1; o traço médio foi de ~3 para ~5,6 px), em 10–12 hastes por
  cartão (eram 13–16); as folhas, hastes e brácteas da ciperácea engrossaram
  na mesma proporção.
- **B5 — junco só com água**: na terra o junco (e a taboa) só nasce na
  borda, até `JUNCO_TERRA` 0,35 u da linha d'água e até
  `JUNCO_TERRA_ALTURA` 0,12 u acima do nível; atrás é ciperácea. O molho da
  terra abre num raio menor (`MOLHO_RAIO_JUNCO_TERRA` 0,28 u): nenhum cartão
  passa de ~0,7 u da água (semente 42, três recortes: o mais longe a
  0,64 u). Antes o junco ia até 1,6 u terra adentro.
- **B6 — o que boia sem reflexo**: o cartão que boia (nenúfar, agrião,
  folhas; não a copa do arbusto) grava no alfa da cena `ALFA_BOIA`, a mesma
  marca do leito ([grama_view](../../web/src/grama_view.ts),
  `comBoiaSobreALamina`). O reflexo por tela (A3) só aceita acerto com alfa
  > 0,5, então o raio passa por ele. A refração o trata como leito.

Custo medido (`prepararJanela`, semente 42, perfil F1, resumo da flora com
as copas do estilo, como no jogo): a janela da mata (96,144) 357 mil → 382
mil triângulos da flora e 378 → 388 grupos; o campo (144,80) 143 → 157 mil e
241 → 249; o rio (128,112) 294 → 308 mil e 341 → 351. Cartões da beira da
janela da mata 2 574 → 2 403 (menos junco na terra, mais painéis no arbusto).
Nas capturas (build local): o campo do `--lobo 184,122` 758 → 777 mil
triângulos e 201 → 219 draw calls; a mata do `--lobo 131,190` 557 → 580 mil
e 284 → 311.

Testes: `margem_l3.test.ts` (B5: nenhum junco em terra firme, molho dentro
da borda; B6: a marca no alfa; arbusto com 5–7 painéis no anel e duas
copas; atlas com o traço do junco > 4,5 px e a copa vazada; a chance da mata
ciliar só na faixa, nenhuma árvore na água). `margem_l2` conta a
sobreposição só no juncal da água; `margem_r6` com as duas copas e o custo
novo; `flora_worker` confere a árvore inclinada pela forma fechada.

Capturas por software (semente 42) antes/depois: `--lobo 184,122 --zoom 0.6`
(o junco sai da faixa larga de terra e fica rente ao riacho, hastes que
leem; as moitas com vãos; arvoretas pendendo sobre o riacho),
`--lobo 131,190 --zoom 0.6` (troncos da mata ciliar dos dois lados do rio).
Não verificado: o FPS no aparelho; o reflexo sem o que boia na tela real
(a captura do lago não mostra o detalhe); se a mata ciliar fechou o bastante
para o gosto do operador ou tapa o rio demais vista de cima.

## O desenho do que boia e o junco sem X (lote L3: B7, B8)

Fecha o lote L3 depois da [R6b](#mata-ciliar-arbustos-vazados-e-o-lote-l3-r6b),
pelos bugs B7 e B8 do operador (2026-12-13). A densidade das plantas no mapa
não mudou; o espaçamento do [lote L2](#o-que-boia-e-os-molhos-de-junco-lote-l2)
continua.

- **B7 — folhas soltas no cartão que boia**
  ([grama_textura](../../web/src/grama_textura.ts), `texturaBeira`): o
  nenúfar tem 3–4 folhas redondas inteiras (`NENUFAR_FOLHAS`; a maior leva a
  flor); o agrião, 5–7 raminhos (`AGRIAO_RAMOS`), cada um uma roseta de
  folhinhas no seu pecíolo, sem uma folhinha tocar a outra; as folhas caídas,
  6–8 soltas. Entre duas folhas (ou raminhos) há sempre o vão `BOIA_VAO`
  8 px de 128, e o desenho fica num círculo de `BOIA_RAIO_PX` 60 px, abaixo
  do `ALCANCE_DESENHO` do mapa: a margem vira vão também entre cartões
  vizinhos. O sorteio (`espalhar`) encolhe a folha que não acha lugar (até
  65%) e larga a que não cabe. Antes era um cacho de folhas coladas e
  sobrepostas (o agrião, ~160 discos empilhados num tapete). Cada coluna
  tem a sua sequência de sorteio; a do junco e a do arbusto mudaram de
  desenho (mesmo estilo).
- **Um tapete de agrião por planta** (`cartoesDaBeira`): o segundo, a 0,18 u,
  colava os raminhos de um nos do outro.
- **B8 — o junco sem o X** (revisto no [lote L7](#o-junco-em-molhos-de-planos-lote-l7-b12b15): o par que nunca se cruza saiu) (`cartoesDaBeira`, [grama_lote](../../web/src/sim/grama_lote.ts),
  [grama_view](../../web/src/grama_view.ts)): cada instância de junco são
  **dois cartões soltos** — o segundo quadrado da geometria cruzada sai
  `PAR_AFASTA` 0,45 × a largura à frente do primeiro e `PAR_DESLIZA` 0,2 de
  lado, girado ±0,15–0,95 rad (`JUNCO_PAR`, no canal b do `instanceColor`);
  com o afastamento acima de 0,5 · sen(0,95) os dois nunca se cruzam
  (`quadrosDoJunco` faz a mesma conta do shader). O giro é sorteado solto
  (antes preso ao setor do anel) e cada cartão tomba 3–15° para a frente ou
  para trás (`JUNCO_TOMBO`, a matriz da instância). Menos hastes por cartão
  (`JUNCO_HASTES` 6–8, eram 10–12; o traço da R6b, ~5 px, não mudou) e
  cartões mais estreitos (`JUNCO_LARGURA` 0,4–0,54), dois por instância: o
  molho tem 8–12 cartões. A normal já apontava para cima. Visto de lado
  (cosseno entre a normal e a vista abaixo de `LADO_ATE` 0,24) o cartão de
  junco se apaga num pontilhado de tela até sumir em `LADO_DE` 0,06 — sem
  MSAA não há alpha-to-coverage. A ciperácea e o arbusto continuam em X.

Custo: o mesmo número de instâncias e de triângulos no junco (a instância
continua com 4 triângulos); nas capturas (build local, semente 42) o lago
do `--na-agua --zoom 0.5` 531 353 → 531 333 triângulos e 192 draw calls, a
várzea do `--lobo 182,218 --zoom 0.5` 594 278 → 594 270 e 342, o riacho do
`--lobo 184,122 --zoom 0.45` 343 141 → 343 133 e 190 (só os tapetes de
agrião a menos).

Testes: `margem_l3_b7b8.test.ts` — no atlas, em cinco sementes, as peças de
cada coluna que boia separadas por ≥ `BOIA_VAO` − 2 px e dentro do círculo,
e as folhinhas do agrião sem se tocar; no mapa (três sementes × três
janelas) um cartão por planta que boia e um vão entre os desenhos vizinhos;
no junco, os dois cartões da instância nunca se cruzam (a ciperácea sim),
o eixo se espalha por seis faixas de direção, o tombo nos dois sentidos e
menos de 5% de cruzamentos pelo meio em ângulo aberto dentro do molho
(3,1%; antes 50%, um por instância). `margem_l2` e `margem_n3b` com as
contas novas do atlas (6–8 hastes; o que boia pode ter < 8% de cobertura).

Capturas por software (semente 42) antes/depois: `--na-agua --zoom 0.5` e
`--zoom 0.3` (nenúfares em folhas soltas; o juncal da beira em hastes
desencontradas, sem X), `--lobo 182,218 --zoom 0.5` (a várzea). Não
verificado: o FPS no aparelho; o pontilhado do junco de perfil na tela real
(na captura ele não se nota); se a colônia do que boia ficou rala (decisão
pendente do operador); o agrião na captura (o recorte não o mostrou de
perto).

## O junco em molhos de planos (lote L7: B12–B15)

Revisão do junco depois do [lote L3](#o-desenho-do-que-boia-e-o-junco-sem-x-lote-l3-b7-b8),
pelos bugs B12–B15 do operador (2026-12-14); o cartão e o número de molhos
mudaram depois no [lote L12](#hastes-espaçadas-no-cartão-do-junco-lote-l12-b23). Ficam a grossura da R6b
(traço médio > 4,5 px), o pontilhado do cartão de perfil, o B5 (junco só
na água ou na borda, até `JUNCO_TERRA` 0,35 u) e o junco fora da vaga do
nenúfar. Tudo em [beira_plantas](../../web/src/sim/mapa/beira_plantas.ts)
(`juncoEmMolhos`), [grama_lote](../../web/src/sim/grama_lote.ts)
(`juncoNoChao`), [grama_view](../../web/src/grama_view.ts) e
[grama_textura](../../web/src/grama_textura.ts).

- **B15 — molho orgânico**: cada ponto de junco é uma touceira de
  `JUNCO_MOLHOS` molhos (3 no L7, 5 desde o L12; o primeiro perto do ponto,
  os outros em setores iguais, a 40–70% do raio do molho), e cada molho tem **3 ou 4 planos**
  (`JUNCO_PLANOS`), como a moita da R6b: o primeiro no pé do molho, os
  outros deslocados até `JUNCO_ESPALHA` 0,32 × o raio, eixos repartidos em
  meia volta com folga (o par mais aberto do molho abre ≥ 40° em todos),
  alturas de 72–98% da do plano mais alto e **sobreposição permitida** (os
  planos do molho se cruzam). Dois planos por instância: o segundo vai
  codificado no canal b do `instanceColor` (`codificaPar`: deslocamento,
  ângulo e altura relativos, inteiro exato em float32); o shader decodifica
  igual a `planoDoPar`. O molho de 3 planos tem uma instância de um plano
  só (o segundo quadrado colapsa num ponto). Largura do plano
  `JUNCO_LARGURA` 0,45–0,6 u.
- **B12 — pende parelho**: o junco não tomba mais para a frente ou para
  trás de cada cartão. O molho inteiro pende para o mesmo rumo
  (`CartaoBeira.pende`, o eixo y da matriz), tirado de um ruído largo
  (`JUNCO_RUMO_ESCALA` 24 u) com ± `JUNCO_RUMO_VARIA` 0,12 rad por molho;
  o quanto pende fica em `JUNCO_PENDE` 3,4–8,6°. Molhos vizinhos (< 1,5 u)
  diferem no P90 em ~15°; regiões diferentes têm rumos diferentes.
- **B13 — densidade do L2**: medida em hastes por u² de juncal (hastes do
  atlas × planos por ponto ÷ 0,49 u² da célula), semente 42, 7 e 1234,
  três janelas: **L2 (5548067) 285** na água e 286 na borda (14 hastes ×
  ~10 quadrados); **L3 143** (7 hastes); **L7 297** na água e 300 na borda
  (`JUNCO_HASTES` 14 por plano × ~10,4 planos por ponto). Com o traço da
  R6b as bases de hastes vizinhas podem encostar no atlas.
- **B14 — pé enterrado**: a base dos dois planos da instância segue a
  encosta do chão (a matriz cisalha os eixos x e z pelo gradiente, até
  1 u por u) e fica `JUNCO_ENTERRA` 0,07 u abaixo do chão em todos os
  pontos amostrados da base (pontas, quartos e meio de cada plano); a
  altura cresce o mesmo, então a parte à vista não muda. O pé escurece até
  45% na base e volta à cor da arte em 40% da altura (`JUNCO_PE_ESCURO`,
  `JUNCO_PE_ATE`): o molho faz sombra em si mesmo.

Custo: 6 instâncias de junco por ponto (eram 5), 4 triângulos cada (2
degenerados no plano único); nas capturas (build local, semente 42) o
juncal do `--lobo 168,218 --zoom 0.35` 471 340 → 471 960 triângulos e
293 → 293 draw calls; de longe (`--lobo 168,218`) 764 341 → 765 281 e
338 → 338.

Testes: `margem_l7.test.ts` (três sementes × três janelas: densidade ≥ a do
L2 e < 1,25 × ela, na água e na borda; molhos de 3–4 planos com eixos
abertos, alturas variadas e planos cruzados; o molho pende igual e os
vizinhos quase igual; o pé enterrado num chão curvo de teste; o código do
segundo plano). `margem_l3_b7b8` perdeu o teste do junco sem X (fica a
ciperácea em X); `margem_l2` confere o espalhamento dos molhos da touceira
e a largura do atlas do primeiro ao último pé; `margem_n3b` conta 2
instâncias por molho.

Capturas por software (semente 42) antes/depois: `--lobo 168,218 --zoom
0.35` (o juncal da lagoa de perto: mais fechado, pendendo junto) e
`--lobo 168,218` (de longe). Não verificado: no aparelho, o FPS e se o
pé enterrado lê orgânico na terra (a captura é na água); na água rasa a
captura mostra manchas claras de lados retos entre os molhos, já
presentes, mais fracas, antes do L7 — não mudam com o pé enterrado nem com
o pé escuro, então não são o cartão; a causa provável é a sombra dos
cartões no leito raso (não confirmada).

## Vento e passagem na vegetação alta (V1, lote L8: B16)

Pedido do operador (2026-12-14): o junco, a ciperácea, o capim alto da beira
e os arbustos balançam com o vento do [clima](clima.md#vento-e-fogo), cada
porte com a sua força, e abrem quando o animal passa, voltando logo depois
(sem trilho permanente). Junto, o B16: a trilha na grama alta da beira lia
como passagem de elefante. Tudo em [grama_view](../../web/src/grama_view.ts),
com as contas puras em [vento_porte](../../web/src/sim/vento_porte.ts) e
[passagem](../../web/src/sim/passagem.ts) (o shader é gerado dos mesmos
números).

- **Vento por porte** (`PORTES`): a ponta anda `flexivel` × a altura da
  planta (u) × o total do vento, até um `teto`, sempre no rumo do vento das
  árvores (`world.wind`). O total soma os sopros de **brisa** e as
  **rajadas** que passam pelo ponto, o **vento forte** (frente e tempestade)
  e o **tremor** rápido das folhas; fora de um sopro a planta fica quase
  parada ([V2b](#brisas-espaçadas-e-rajada-rara-v2b)). Planta alta anda mais em distância e mais
  devagar (ritmo ÷ √altura). Capim `flexivel` 0,35 (o `vento` do
  `superficie.json`; o cartão 0,75 disso), ciperácea 0,26, junco 0,2,
  arbusto 0,07 (a copa deitada anda com o topo dos painéis). A taboa,
  malha da flora, ganhou o mesmo vento e a mesma passagem no L13
  ([guia da flora](flora.md#vento-e-passagem-na-taboa-samambaia-e-sub-bosque-l13-b24)).
- **Passagem** (`Passagem`, uniforme `uPassagem` de `PASSAGEM_AMOSTRAS` 24
  amostras): a posição de agora do animal e as últimas por onde ele passou
  (uma a cada `PASSAGEM_PASSO` 0,3 u), cada uma com a idade. Cada **vértice**
  consulta as amostras no próprio ponto (dobra por contato: inteira até
  `PASSAGEM_RAIO` 0,28 u, nada a 0,62 u) e é empurrado para fora delas; a
  resposta é uma mola (abre na hora, volta em ~1 s com um balanço curto para
  o outro lado, zera em `PASSAGEM_VIDA` 1,6 s). Fora da caixa das amostras
  vivas o vértice não entra no laço; dentro dela, pula cada grupo de 4
  amostras cujo círculo (`uPassagemGrupos`) não o alcança (L1.12: a soma
  das outras segue na mesma ordem). A ponta abre `ABRE_PASSAGEM`: capim
  0,24 u, junco 0,32, ciperácea 0,28, arbusto 0,14. No ar ou fora da
  superfície o animal não toca nada.
- **B16 — a trilha só na grama baixa**: o ângulo da ponta penteada é o menor
  entre a `DOBRA_TRILHA` e o que leva a ponta a `DESLOCA_TRILHA` 0,22 u de
  lado (`asin(0,22 / altura)`): a grama do campo (≤ ~0,4 u) dobra como antes;
  a da beira dobra menos graus. A grama de `GRAMA_ALTA` 0,45–0,7 u para cima
  (altura no mundo) deixa de pentear e passa a abrir e voltar com a
  passagem; entre as duas, mistura. O canal A do splat e a regra da neve não
  mudam. Desde o [V3](#brisa-mais-forte-e-grama-baixa-abrindo-como-a-alta-v3)
  a baixa também abre na passagem, e a pegada só segura o caminho aberto.

Custo: nenhuma instância, amostra de splat nem draw call a mais; por vértice,
o vento troca algumas contas por outras e a passagem é um teste de distância
(o laço das 24 amostras só perto do animal). Medido no render por software
(build local, semente 42, junto da lagoa em 157,206, passada injetada,
mediana de 19 quadros com leitura de pixel): 1 990,9 → 1 992,2 ms, dentro
do ruído (±3%); 682 593 triângulos e 293 draw calls nos dois.

Testes: `vento_passagem_v1.test.ts` (a mola abre e some; a planta ao lado
abre para fora e a longe não se mexe; nada empurra depois da vida; o
trecho de trás já voltou com o da frente aberto; parado continua aberto e
no ar não toca; a caixa cobre as amostras; a brisa já balança pouco,
rajada e tempestade mais, com teto; capim > ciperácea > junco > arbusto;
a crista corre no rumo do vento; os três shaders leem o vento por porte e
a passagem no vértice; a dobra da trilha com teto em distância).
`vegetacao.test.ts` confere a nova conta da ponta.

Capturas por software (semente 42, `--lobo 157.05,205.59`, a grama ×2,2 e o
juncal da lagoa) antes/depois de uma passada injetada: logo depois e aos
3 s. Não verificado: o balanço em movimento e o FPS no aparelho (a captura
é um quadro parado a ~0,5 fps).

### Brisa visível e rajada na grama (V2)

Pedido do operador (2026-12-14): a brisa comum não se via e a rajada só
mexia as árvores. O vaivém contínuo que o V2 pôs em toda a vegetação foi
trocado no [V2b](#brisas-espaçadas-e-rajada-rara-v2b) (lia como água); fica
do V2, em [vento_porte](../../web/src/sim/vento_porte.ts):

- **Rajada no ponto** (`rajadaEm`): o `main` copia a cada quadro as até
  `RAJADAS_MAX` 4 bandas vivas mais perto do animal (`Vento.bandasDeRajada`,
  com o mesmo fator da rajada das árvores) no uniforme `uRajadas`. Cada
  planta soma a gaussiana das bandas no próprio ponto: a banda (8,5 u de
  largura) atravessa o campo no rumo do vento a 3,2 u/s e, quando passa
  pelo animal, as árvores dão o empurrão delas — é a mesma banda. Vale para
  cerda, cartão, beira, flor e para a taboa, samambaia e sub-bosque
  ([flora_vento](../../web/src/flora_vento.ts)).
- **Rajada atrás do animal** (`Vento.centro`, posto pelo `main`): a banda
  automática nasce atrás de onde o animal está, não da origem do mundo.

### Brisas espaçadas e rajada rara (V2b)

Pedido do operador (2026-12-14): a ondulação frequente do V2 deixou a
vegetação parecendo ondas de água; só brisas espaçadas no tempo e no espaço,
e rajadas ocasionais mais fortes e mais raras.

- **Fora de um sopro, quase parada**: sem brisa nem rajada no ponto, a ponta
  fica numa inclinação fixa mínima (`BRISA_REPOUSO`, < 1 px) — sem vaivém,
  sem ondinhas, sem cristas correndo; o tremor das folhas só existe dentro
  de um sopro ou no vento forte.
- **Brisas** ([brisas](../../web/src/sim/brisas.ts)): o mundo é cortado em
  células de `BRISA_CELULA` 28 u; cada uma tem janelas de `BRISA_JANELA`
  16 s, defasadas por sorteio da célula, e em cada janela, com chance
  `BRISA_CHANCE` 0,55, sopra uma brisa de `BRISA_DURACAO` 6 s: um disco de
  `BRISA_RAIO` 7 u que anda `BRISA_PERCURSO` 6 u no rumo do vento, sobe e
  desce em `sin²` e fica inteiro dentro da célula. Entre duas brisas no
  mesmo ponto há sempre ≥ `BRISA_FOLGA` 5 s de calma (em média ~50 s); a
  cada instante menos de 25% da área tem sopro (em média ~3%). Hash inteiro
  com semente (a do mundo), sem `Math.random`. O `main` copia a cada quadro
  as até `BRISAS_MAX` 6 brisas vivas das 3×3 células em volta do animal
  (`Vento.brisasPerto`) no uniforme `uBrisas`; o peso no espaço é
  `(1 − d²/R²)²` (`brisaEm`). O que a planta faz dentro do sopro mudou no
  [V2c](#resposta-à-brisa-pela-altura-v2c): pêndulo amortecido pela altura
  (fora do sopro, < 0,5 px).
- **Rajada**: `rajada.periodo_s` 34 em [vento.json](../../dados/vento.json),
  e o intervalo varia de 60% a 100% dele (20–34 s, era a cada 9,5 s);
  `forca` 0,55 (era 0,42). Na grama deita `RAJADA_DEITA` 1,5 (+ balanço
  0,15), sem ondinhas: capim de 0,4 u ~5 px, junco ~9 px (~1,5× a brisa). As árvores sentem a mesma banda, então
  o empurrão delas ficou igualmente raro e um pouco mais forte.
- **Força de fundo sem rajada** (`uVentoBase`): o `uVentoForca` das árvores
  tem a rajada no animal dentro, e a grama inteira mexia junto quando ela
  passava; a grama lê o fundo (brisa + vento forte × clima, ~0,2 no limpo) e
  a rajada só pelas bandas, no ponto. O vento forte (`FORTE_FAIXA` 0,8–2,0,
  frente e tempestade) inclina e balança o campo todo, sem cristas — no dia
  limpo ele não passa de ~0,6 e não entra.

Custo: por vértice da grama e da flora baixa, 4 gaussianas (rajada) e 6
discos (`dot` + `max`), sem as ondas de antes; nenhuma instância, textura nem
draw call a mais. Dois `Float32Array` (16 e 24 números) e um número sobem por
quadro.

Conferir no celular (movimento não aparece em print): no dia limpo, parado
no capim, a grama fica quieta; a cada ~10 s (irregular), em algum ponto da
tela, uma mancha de grama (~14 u de largura, meia tela) recebe um sopro de
~6 s (o que cada planta faz com ele: [V2c](#resposta-à-brisa-pela-altura-v2c)), e aquele lugar fica calmo um tempo — nunca a tela inteira.
Uma brisa no lugar exato do animal leva em média ~50 s. A rajada é a faixa larga que
atravessa a tela deitando mais a grama, com o empurrão das árvores quando
passa pelo animal: a cada 20–34 s (a primeira, ~7 s depois de abrir o
jogo). Grama baixa mexe pouco; capim alto e junco, mais.

Testes: `vento_v2.test.ts` (sem sopro a ponta fica < 1 px e plantas em
pontos diferentes ficam iguais; dentro do sopro capim e junco deitam alguns
píxeis; a rajada deita mais que a brisa; em cinco sementes, a calma mínima
entre brisas num ponto e a média > 15 s; o sopro inteiro dentro da célula;
a fração de área com sopro a cada instante < 25% e em média < 8%; intervalos
irregulares; o sopro anda no rumo do vento e entra sem pop; o que o shader
lê é a regra; as bandas dão a mesma rajada que a árvore sente; rajadas a
cada 20–34 s, irregulares; a banda chega longe da origem e anda na
velocidade do clima).

### Resposta à brisa pela altura (V2c)

Pedido do operador (2026-12-14): a grama balançava demais e por tempo
demais — ela acompanhava o envelope do sopro (~6 s) e ficava deitada o sopro
inteiro. Agora cada planta responde ao sopro como um **pêndulo amortecido**,
e tudo sai de uma lei contínua pela altura `h` da planta (u do mundo), sem
tabela por espécie — [resposta_altura](../../web/src/sim/resposta_altura.ts):

- **Período** `T = 0,9·√h` s (pêndulo; entre 0,3 e 3,5 s): grama de 0,4 u
  ~0,57 s, junco de 1,2 u ~1 s, planta de 3 u ~1,6 s.
- **Amortecimento**: constante de tempo `τ = 1,2·h` s (entre 0,15 e 3 s): a
  grama cala depressa, a alta oscila algumas vezes.
- **Amplitude** `A = 0,8·√h` (entre 0,3 e 2 × 0,8; no
  [V3](#brisa-mais-forte-e-grama-baixa-abrindo-como-a-alta-v3), `0,93·h^0,3`):
  a alta inclina mais também em ângulo; a ponta ainda anda `flexivel × h × total`
  ([vento_porte](../../web/src/sim/vento_porte.ts)), com o teto do porte.
- **Deitada** `L = 0,6·h²/(h² + 1,5²)`: a parte da resposta que acompanha o
  envelope do sopro — quase nada na grama (4% a 0,4 u), um terço no junco
  alto, metade numa planta de 3 u.

O sopro dá um **tranco** `BRISA_TRANCO` 0,9 s depois de começar (a força
subindo); a resposta é `A·[L·env(s) + (1−L)·e^(−u/τ)·sin(2πu/T)]`, com `u` o
tempo desde o tranco — o balanço vai para o lado do vento e volta um pouco
para o outro lado, cada vez menos. Na tela (câmera padrão): o capim de 0,4 u
dá um tremido de ~2 px e assenta em ~2 s (o sopro dura 6); a grama mais alta
(0,7 u) assenta antes do fim do sopro; o junco de 1,2 u anda ~5 px e oscila
~5 s; a taboa e plantas maiores, mais e mais devagar.

- **Cauda** ([brisas](../../web/src/sim/brisas.ts)): a brisa fica viva
  `BRISA_CAUDA` 4,5 s depois do fim do sopro (a planta alta ainda balança;
  força zero) e o balanço some suave no último `BRISA_SOME` 1 s. A cauda cabe
  na calma mínima (`BRISA_FOLGA` 5 s): num ponto nunca há duas brisas vivas.
  O espaçamento das brisas e a rajada não mudaram.
- **Uniforme** `uBrisas`: `[x, z, pico × some, s]` por sopro (era `[x, z,
  forca, 1/R²]`; o raio virou constante no shader). O envelope e a resposta
  saem de `s`, o tempo desde o começo do sopro.
- **Quem lê**: a cerda, o cartão, a flor e a beira da grama
  ([grama_view](../../web/src/grama_view.ts)) e a taboa, samambaia e
  sub-bosque ([flora_vento](../../web/src/flora_vento.ts)) chamam
  `ventoPorte(p, fase, ritmo, altura)` com a altura da planta no mundo. A
  versão de 3 argumentos `ventoPorte(p, fase, ritmo)` continua para as
  cortinas do salgueiro ([flora](flora.md)): a altura sai do ritmo,
  `h = (1,5 / ritmo)²` (cortina de 3 u ≈ 2,6 u). No TS, o `brisa` de
  `totalDoVento`/`balancoDaPonta` passou a ser a **resposta** da planta
  (`respostaBrisaEm`), não a força do sopro.
- **Fica como estava**: a rajada no ponto (`rajadaEm`) e o vento forte
  (frente e tempestade, força de fundo > 0,8, que ainda balança o campo
  inteiro junto; virou ondas no
  [V3](#brisa-mais-forte-e-grama-baixa-abrindo-como-a-alta-v3)). As copas e troncos das
  árvores passaram a ler os sopros e as ondas no
  [V3b](#copas-na-lei-da-altura-v3b), rígidos.

Custo: por vértice, a lei da altura uma vez (`sqrt`, duas divisões) e, por
sopro, um `if` — só dentro do disco entram dois `sin` e um `exp` (num ponto
cai no máximo um disco, já que cada um fica inteiro na sua célula); saiu o
`brisaEm` do shader. Medido no Chromium por software (SwiftShader), 600 mil
vértices só com o vento, mediana de 41 rodadas intercaladas: com seis sopros
em cima de todos os vértices (pior caso) 195,6 → 185,9 ms em WebGL1 e
163,5 → 181,7 ms em WebGL2; sem sopro, 175,2 → 186,1 e 180,5 → 191,0 —
dentro do ruído da medida (~±10%). Compila em WebGL1 e WebGL2 (as duas
versões de `ventoPorte`). Nenhuma instância, textura nem draw call a mais; o
uniforme continua com 24 números.

Conferir no celular (movimento não aparece em print): no dia limpo, parado
no capim, quando uma mancha de brisa passa a grama dá um tremido rápido e
curto e logo fica quieta, mesmo com o sopro ainda passando; perto da água, o
junco e a taboa na mesma mancha inclinam mais e vão e voltam devagar algumas
vezes, e ainda balançam um pouco depois que a grama já parou. As cortinas do
salgueiro balançam lentas, como pêndulo longo.

Testes: `vento_v2c.test.ts` (período, amortecimento, amplitude e a parte
deitada crescem com a altura, contínuos; o período segue √altura e é o que a
curva faz; a grama até 0,5 u assenta antes de 60% do sopro e a de 0,7 u
antes do fim, com tremido de 1–3 px; a planta alta oscila algumas vezes e
mais devagar; o mesmo sopro dá resposta proporcional — período/√h, τ/h e
amplitude/√h constantes, força em dobro dá resposta em dobro; sem pop no
começo nem no fim; a cauda nunca encosta no sopro seguinte; o que o shader
lê é a regra, também na cauda; grama, cartão, flor, beira e flora passam a
altura). `vento_v2.test.ts`, `vento_passagem_v1.test.ts` e
`flora_vento_l13.test.ts` medem a brisa no pico da resposta pela altura
(`picoDaResposta`).

### Brisa mais forte e grama baixa abrindo como a alta (V3)

Pedido do operador (2026-12-14): a brisa era quase imperceptível nas plantas
pequenas, e a grama baixa comum abria na passagem por outro sistema, "muito
travado".

- **Brisa** ([resposta_altura](../../web/src/sim/resposta_altura.ts)): a
  amplitude da lei da altura passou de `0,8·√h` para `0,93·h^0,3`
  (`BRISA_GANHO`, `BRISA_GANHO_EXPOENTE`). A grama de 0,2–0,4 u ganha
  ~1,4–1,6× (o capim de 0,4 u anda ~2,5 px no tranco, era ~1,8), o junco de
  1,2 u ~1,1×, a taboa ~1,05×, e de ~2 u para cima fica como estava (±5%).
  Período, amortecimento e a parte deitada não mudaram: a grama continua
  rápida e curta, o alto pendular e lento.
- **Grama baixa na passagem** ([trilha_baixa](../../web/src/sim/trilha_baixa.ts)):
  a pegada `A` do splat não gira mais a lâmina inteira pela base a cada
  carimbo da pata. A cerda e o cartão do campo usam a mesma passagem da alta
  (`passagemEm`, dobra por contato no vértice, mola que abre na hora e dá um
  balanço curto), abrindo a ponta até `aberturaBaixa(h)` — o deslocamento que
  a trilha penteada já dava (`h·sin(min(0,6, asin(0,22/h)))`, proporcional à
  altura). Quando a mola solta (1,6 s), quem segura o caminho é a pegada, só
  no que a mola deixou: `empurrão = passa·abre + fora·ponta(A)·(1 − |passa|)`.
  A ponta é a de antes (mesma rampa `ABRE_TRILHA`, mesma meia-vida da
  pegada), então o caminho fica aberto o **mesmo tempo**: medido com a
  superfície e a passagem de verdade (1×), metade aberto ~4–13 s e fechado
  (10%) em ~11–22 s depois da passada, igual antes e depois. A lâmina mantém
  o comprimento (a ponta desce `cos(asin(d/h))`) e a luz da grama penteada
  continua desenhando a trilha (o ângulo sai do deslocamento). A grama alta
  (`GRAMA_ALTA`) não mudou.

Custo: na cerda e no cartão, a passagem passou a ser consultada em toda
grama (fora da caixa das amostras é um teste de distância) e as contas da
abertura só rodam onde há pegada ou passagem; saiu o giro (`cos`/`sin`)
de toda cerda. Medido no Chromium por software (SwiftShader), 600 mil
vértices com o trecho da cerda, mediana de 41 rodadas intercaladas: caso
comum (animal num ponto, trilha numa faixa) 222,2 → 226,6 ms, no ruído; pior
caso artificial (a caixa da passada cobrindo todo o campo) 232 → 307 ms —
no jogo a caixa tem ~4 u de raio. Nenhuma amostra de textura, instância nem
draw call a mais.

Conferir no celular: andar devagar pelo campo de grama baixa — a grama abre
à frente do corpo, antes da pata, com um balancinho, e o caminho fica
aberto atrás por uns 10–20 s, voltando aos poucos, como antes. Parado no
capim, a brisa que passa já se vê na grama baixa (um tremido curto).

- **Vento forte em ondas** (parte 4, decisão do operador, 2026-12-14:
  "pode fazer o campo todo balançar, mas não de forma sincronizada"):
  com a força de fundo acima de 0,8 (frente, tempestade, ventania) o
  balanço vem de três ondas que correm no rumo do vento
  ([vento_forte](../../web/src/sim/vento_forte.ts), `CAMADAS_FORTE`: 20 u a
  4 u/s, 7 u a 3 u/s com rumo desviado 20°, 2,4 u a 2 u/s desviada −29°) e
  de uma modulação lenta ao longo da frente (faixas mais e menos fortes,
  70–100%). Cada planta acompanha a onda que o seu período (lei do V2c)
  deixa, `1/(1 + (T/P)⁴)`: a grama segue as três, o alto quase só as
  longas. O vento forte é `0,32 + 0,22 × ondas + 0,06 × balanço próprio`
  (era `0,35 + 0,25 × vaivém`, o campo todo em fase): mesmo máximo, mesma
  entrada suave com a força. No dia limpo (≤ 0,8) nada muda — o `if` do
  shader nem calcula as ondas. Custo (o mesmo banco de 600 mil vértices):
  dia limpo 208 → 215 ms, tempestade 211 → 206 ms — no ruído; no vento
  forte são três `sin` e uma divisão a mais por vértice.

- **Grama baixa mais rígida e trilho na largura do animal** (V3b, operador,
  2026-12-14: "o animal é pequeno mas o caminho se abre demais", o efeito
  elefante): na passada, a baixa lê a mesma memória da
  [passagem](../../web/src/sim/passagem.ts) com um contato do tamanho do
  animal (`PASSAGEM_RAIO_BAIXA` 0,08–0,24 u; o lobo medido no jogo tem
  ~0,27 u de largura, `ANIMAL_MEIA_LARGURA` 0,135) e uma mola que só abre
  (`molaBaixa`, sem o balanço de volta), e a ponta abre `RIGIDEZ_BAIXA` 0,6
  da abertura de antes. Medido numa passada reta: metade da abertura a
  ~0,15 u do caminho e nada além de ~0,22 u (a alta segue a ~0,55 u). O
  shader calcula as duas num laço só (`passagemEm(q, out baixa)`). O caminho
  que fica depois é o da pegada, sem mudança: o mesmo tempo aberto. Limite:
  a pegada mora numa grade de 0,5 u (o splat), então o corredor que fica
  depois da mola não afina abaixo disso sem mexer no chão.

Testes: `vento_v3.test.ts` (o ganho da brisa por altura e a forma do V2c
intacta; o tempo aberto igual em quatro passadas — velocidades de passo,
trote e corrida, rumos e alturas — nos limiares de 10, 25 e 50%, e depois
da mola a ponta é exatamente a de antes; abre antes do carimbo e sem o
tranco dele; a abertura na proporção da baixa; o GLSL é o da regra; no
vento forte, pontos a 2–8 u no rumo do vento sem correlação alta, o campo
espalhado num instante, as ondas correndo a favor do vento, o alto mais
liso que a grama, entrada suave com a força e nada muda no dia limpo);
`vegetacao.test.ts` confere que a cerda e o cartão chamam `empurraBaixo`.

### Copas na lei da altura (V3b)

Pedido do operador (2026-12-14): as copas entram na lei da altura do V2c,
"porém mais rígidas que a vegetação fina". Antes a copa, o tronco e os
frutos só liam a força do vento com a rajada no animal (`uVentoForca`, igual
em todas as árvores), cada árvore na sua fase.

- **Rigidez** ([resposta_altura](../../web/src/sim/resposta_altura.ts)):
  `leiDaAltura(h, r)` ganhou um fator contínuo `r` (0 = haste fina, 1 =
  lenhoso), sem tabela por espécie: amplitude × `1 − 0,75·r`, constante de
  tempo × `1 − 0,6·r` (assenta mais rápido) e período × `1 − 0,3·r`. No
  shader é a sobrecarga `brisaResposta(p, altura, rigidez)`; a de 2
  argumentos (grama e flora fina) não mudou.
- **Copa** ([vento_copa](../../web/src/sim/vento_copa.ts)): toda árvore
  entra com `ALTURA_COPA` 6 u (as escalas por espécie já as levam a ~5–9 u;
  o shader não sabe a altura da malha) e `RIGIDEZ_LENHOSA` 1. A brisa no
  lugar da árvore empurra a copa `COPA_FLEXIVEL` 0,08 × 6 × a resposta, até
  `COPA_TETO` 0,25 u — no pico de um sopro inteiro, ~0,12 u; a planta fina de 6 u
  responderia ~4× mais e oscilaria ~2,5× mais tempo. No vento forte (força
  de fundo > 0,8) o vaivém da árvore deixa a fase própria e acompanha as
  ondas que correm (`ondasDoForte`, pelo período da árvore): o bosque se
  move em faixas, nunca em uníssono. No dia limpo o vaivém é o de antes.
- **Dobra em parábola** (B50, abaixo): a brisa e o vaivém daqui entram no
  termo por árvore da [dobra](#árvore-que-dobra-em-parábola-b50); a copa
  não translada mais de pé. Rocha e caído (`casca`) não mudam. A inclinação
  da árvore curvada (`curva_arvore`) não foi tocada.

Custo: nenhuma instância, textura nem chamada de desenho a mais; três
programas mudam de chave (copa, tronco, fruto). Por vértice da copa, do
tronco e do fruto, a resposta da brisa (o laço dos 6 sopros, só dentro do
disco entram dois `sin` e um `exp`) e, no vento forte, as ondas. Medido no
Chromium por software, semente 42, build local, quadro inteiro, 2 rodadas
A/B alternadas de 11 quadros: antes 2 483 ms, depois 2 200 ms (mediana,
dentro do ruído). Teste:
[`v3b_copa_subbosque.test.ts`](../../web/tests/v3b_copa_subbosque.test.ts)
(a rigidez contínua; a copa responde menos e assenta antes que a planta fina
da mesma altura em 2, 4, 6 e 9 u; a brisa na copa no teto, zero fora do
sopro, em três janelas; o vaivém de antes no dia limpo e sem uníssono na
tempestade; o peso do tronco; o trecho da copa só lê a base; fruto e copa
com a mesma conta).

Conferir no celular: parado perto de árvores num dia limpo, quando uma
mancha de brisa passa pela grama a copa das árvores ali dá um empurrão
curto e volta logo — bem menos que a grama e o junco, e para antes deles; as
árvores fora da mancha ficam quietas. Na tempestade, o bosque balança em
faixas que correm no rumo do vento.

### Árvore que dobra em parábola (B50)

Pedido do operador (2026-12-17, sobre a 0.1.122): "o tronco é rígido
conforme a espessura; a árvore não se desloca de lado, ela se inclina como
uma parábola; quanto mais alto e mais longe a ponta do galho, mais longe
vai", e o mesmo no pêndulo do salgueiro. Antes o tronco curvava até 2,5 u e
a copa inteira transladava de pé por cima (lia-se como peça deslizando).

- **Uma conta para tudo** ([dobra_arvore](../../web/src/sim/dobra_arvore.ts)):
  tronco (`cascaArvore`), copa, copa T3 (cor e pré-passe), frutos e o pé das
  cortinas usam `dobraDaArvore` + `dobraNoVertice`, então nunca se separam.
- **Por árvore** (`dobraDaArvore`, um `vec4`): só da base e da escala da
  instância e do tempo — o vento forte com a **rajada no lugar da árvore**
  (`rajadaEm`, a banda que passa, ouvida 1,5 u atrás: a árvore entra depois
  da grama e uma depois da outra; antes era a rajada no animal, igual para
  todas), entrando por `smoothstep` 0,35 → 1,55 (sem quina), × 0,5 u ×
  `copaOnda`; a brisa (`copaBrisa`); o sopro do bote e a batida
  (`soproCopa`, com a mola do B41); e o par em quadratura da vibração das
  pontas (0,035 u na calma + 0,07 u × vento, 1,7 rad/s). É o termo que a
  proposta nº 1 do [AC14](../estudos/flora-sombra/README.md) levaria para um
  atributo de instância: o vértice não lê vento nenhum além dele.
- **Por vértice** (`dobraNoVertice`, só pesos): `(h / 5 u)²` da altura acima
  da base (o pé parado, o topo de uma árvore de 7 u anda ~2× a altura de 5
  u); a vibração pela distância ao eixo (`(r / 2,5 u)²`: o miolo e o tronco
  não vibram, a ponta do galho sim) com a fase atrasada até 1,2 rad para fora
  (a onda corre do tronco à ponta; a cruz em `sen/cos` sai do par da árvore
  por polinômio, sem `sin` por vértice) e 40 % de través (a ponta descreve
  uma elipse); o ponto desce o arco da parábola (`⅔ · x² / h`, não estica);
  teto de 1,2 u.
- **Rigidez pela espessura** (`rigidezDaArvore`): `(altura ÷ largura da
  instância)²`, entre 0,55 e 1,6 — a muda esguia dobra mais, a anciã grossa
  (largura que cresce mais que a altura, `sim/mapa/porte`) quase não sai do
  lugar. O fruto leva a rigidez da árvore no 10º número do buffer
  (`sim/frutos`, × o balanço da moita).
- **Salgueiro** ([pendulo](../../web/src/sim/pendulo.ts)): a mecha toda vai
  com o galho de onde pende (a altura da dobra é a do galho), e o pêndulo
  por cima também é parábola: `t²` da queda (`pesoNaCortina`, o meio anda ¼
  da ponta), a fase atrasa 0,7 rad até a ponta e a ponta sobe o arco
  `⅔ · x² / queda`.
- **TESTE DE GPU:** a etapa `copas-sem-vento` (AC14) tira a soma
  `transformed += dobraCopa;` da copa T3. **TELEPORTE › LUGARES › LEVAR A UM
  SALGUEIRO** leva ao salgueiro mais perto da janela.

Teste: [`b50_dobra_arvore.test.ts`](../../web/tests/b50_dobra_arvore.test.ts)
(base parada, a parábola 4× no dobro da altura, a ponta mais longe e
atrasada, o tronco grosso menos, a rajada sem quina, a descida do arco, o
teto, o termo por árvore sem vértice no shader, a cortina em parábola, a
rigidez no fruto).

Conferir no celular: perto de árvores, RAJADA FORTE AGORA — as árvores se
inclinam devagar e uma depois da outra conforme a banda passa, o pé parado e
o topo indo mais longe, as pontas dos galhos atrasadas; a árvore fina vai
mais que a grossa. No salgueiro, as cortinas seguem o galho e a ponta delas
ondula depois do meio.

#### Empurrão no ritmo da volta, folhas antes do tronco (B50b)

Pedido do operador (2026-12-17, sobre a 0.1.143): "o efeito de vento empurra
a árvore de repente, mas ela volta em velocidade normal; faça ela ser
empurrada na mesma velocidade e ritmo que ela retorna hoje. E faça as folhas
reagirem antes do tronco".

- **Onde estava o degrau.** (a) O sopro do bote/pulo e a batida usavam a
  mola do B41 (seno amortecido): subia ao pico em ~0,47 s (a das folhas,
  ~0,23 s) e voltava do pico ao zero em ~0,87 s (~0,36 s) — a ida ~2× mais
  rápida que a volta. (b) A rajada: a banda nova nascia com a força quase
  cheia nas árvores perto da linha de partida (a RAJADA FORTE AGORA com
  entrada de 3 u, ~0,9 s; a série com 6 u, ~1,9 s), e ia embora pelo rabo da
  gaussiana (largura 8,5 u a 3,2 u/s, 2,5–4 s). A habilidade de vento no
  shader é o mesmo sopro do pulo (a fonte do `Vento` só mexe no campo da CPU).
- **A curva do empurrão** ([sopro](../../web/src/sim/sopro.ts),
  `curvaDoEmpurrao`): a subida é meia onda (`½ − ½·cos`, sai e chega
  parada) com a **duração da volta de hoje** (do pico ao primeiro zero da
  mola); do pico em diante é a mola de hoje, igual (volta, balanço,
  assenta). O tronco começa 0,3 s depois (`EMPURRAO_ATRASO_TRONCO`) e sobe
  exatamente na duração da volta; as pontas da copa saem na hora e chegam ao
  pico junto com ele; a parte rápida das folhas (a mola das folhas, também
  com a subida no ritmo da volta dela) fica só nas pontas. O shader
  (`soproCopa`, agora `vec4`: o empurrão do tronco e o das pontas) mede a
  geometria uma vez por parcela (`soproParcela`, `batidaParcela`) e aplica
  as três curvas. O uniforme do sopro vive 5,4 s (era 4,6).
- **Pontas antes do tronco** ([dobra_arvore](../../web/src/sim/dobra_arvore.ts)):
  o termo por árvore deixa também o **avanço** (`dobraAvanco`: o que as
  pontas andam a mais na subida) e o vértice o soma × `pontaDaDobra`
  (`0,5·h/5 + 0,6·r/2,5`, até 1: 0 no pé, ~0,6 no miolo da copa, 1 na ponta
  do galho) — o atraso cresce para a base. Na rajada, as pontas ouvem a
  banda 2 u mais contra o vento (`DOBRA_RAJADA_AVANCO`, ~0,6 s antes) e
  valem o maior dos dois, então só a subida adianta.
- **A rajada das árvores** (`uRajadasArvore`, `UNIFORME_RAJADAS_ARVORE`):
  as mesmas bandas com a entrada esticada para ≥ 15 u de percurso
  (`DOBRA_RAJADA_ENTRADA`, `Vento.bandasDeRajada(…, entradaMin)`): perto da
  partida a subida vai de ~0,7 s para 1,9–2,7 s (a volta segue 2,9–3,4 s).
  Longe da partida (a banda já inteira) é a rajada de antes; perto do animal
  na RAJADA FORTE AGORA (9 u à frente da partida) a árvore vai ~20 % menos
  longe. A grama, a flora baixa, o vento visível e a microfauna (`sim/abalo`)
  seguem com as vagas de antes.
- **Salgueiro:** as cortinas pendem da copa (o pé delas leva o avanço das
  pontas, pela distância ao eixo) e o vaivém delas lê a rajada das árvores
  (`rajadaArvoreEm`). O empurrão do sopro em cada mecha (a onda do B38,
  atrasada por mecha) já subia e descia no mesmo ritmo e ficou igual: as
  cortinas saem antes do tronco. A copa deitada do B49b segue sem a dobra.

Teste: [`b50b_empurrao.test.ts`](../../web/tests/b50b_empurrao.test.ts) (a
mola de hoje subia em < 0,6 da volta; a curva nova parte de zero, parada,
sobe na duração da volta e passa pelo pico 1; tronco e pontas chegam juntos
ao pico; no sopro e na batida a ponta sai ≥ 0,15 s antes; pela dobra
inteira a folha chega a 25 % do pico ≥ 0,1 s antes do tronco; na rajada
perto da partida a grama sobe em < 0,35 da volta e a árvore em > 0,6, sem
degrau no primeiro quadro; o shader com as vagas, o avanço e os números).

#### Acúmulo de energia, tronco rígido e o campo por árvore (B50c)

Pedido do operador (TG1, 2026-12-17, sobre a 0.1.159): tronco grosso
rígido e o movimento nas folhas; o vento **acumula energia** (empurrão bem
mais lento e sem tranco, volta elástica e mais rápida); sem o "arco e
flecha" das árvores altas (a copa parava e o corpo seguia curvando); força
geral menor; salgueiro com pêndulo mais longo até a ponta fina, mais leve e
com a volta lenta. Junto, a proposta nº 1 do [AC14](../estudos/flora-sombra/README.md).
O que muda no que está acima (B50, B50b):

- **O termo por árvore saiu do vértice** ([vento_arvores](../../web/src/sim/vento_arvores.ts),
  [vista](../../web/src/vento_arvores_view.ts)): acumular pede estado, então
  a CPU calcula o vento das árvores uma vez por **célula de 2 u** numa grade
  de 32 × 32 presa ao mundo e dobrada como toro (a janela de 64 u anda com o
  animal; a árvore fica sempre na mesma vaga), com as mesmas contas de antes
  (a rajada das árvores 1,5 u atrás, `copaOnda`, `copaBrisa`, o sopro e a
  batida). Sai numa textura `64 × 32` RGBA float (`uCampoArvores`, ligada em
  `ligarVentoCopa`): o `dobraDaArvoreK` lê dois texels (`campoArvores`) e só
  aplica a rigidez e a fase das pontas. A CPU leva ~0,2 ms por quadro num
  desktop (32² células); o vértice não tem mais laço de rajada, brisa nem
  sopro. A sombra das copas é guardada parada, então não muda.
- **Acúmulo** (`ACUMULO`, `MOLA_TRONCO`): a força do tronco carrega com 2,4 s
  e solta com 0,35 s, e uma mola de 2 s (0,42 do crítico) leva a árvore até
  ela. Numa rajada em degrau: 50 % do empurrão em ~1,5 s (90 % em ~4,5 s),
  a volta a 50 % em ~0,7 s, passando ~13 % do repouso antes de assentar.
  O sopro e a batida somam por cima (× 0,75), com as curvas do B50b; a
  batida vale na célula da árvore batida.
- **Folhas** (`ACUMULO_FOLHAS`, `MOLA_FOLHAS`): uma camada leve à parte
  (0,9 s / 0,35 s, mola de 1,1 s) somada × `pontaDaDobra` — saem antes do
  tronco. O avanço das pontas na rajada (`DOBRA_RAJADA_AVANCO`) saiu.
- **Força menor e rigidez mais forte:** tronco 0,26 u (era 0,5) e folhas
  0,14 u por vento forte cheio à altura de 5 u, com teto macio (`tanh`) por
  árvore; a rigidez é o **cubo** da esbeltez, entre 0,3 e 1,25 (era o
  quadrado, 0,55–1,6), e as folhas e a vibração sentem só a raiz dela.
- **Sem arco e flecha:** o peso da altura é `(h/5)²` até 5 u e daí a reta
  tangente `2·h/5 − 1` (`pesoDaDobra`); as folhas não crescem acima de 5 u.
  Antes, na árvore alta e esguia, o `(h/5)²` batia no teto de 1,2 u do
  vértice a partir de ~6 u: o alto parava e o meio seguia. Agora até 10 u o
  deslocamento cresce até o topo sem tocar o teto, e a forma é a mesma em
  qualquer força.
- **Salgueiro:** o vento das mechas vem do campo (`ACUMULO_CORTINA`: sobe
  em ~1,1 s, volta com 3,4 s — o ar segura a mecha) e entra na inclinação e
  no vaivém; o peso na mecha é `t^1,4` (era `t²`: o meio anda ~0,38 da
  ponta), a cortina é mais solta (0,18) e mais lenta (ritmo 1,15), com
  menos harmônico (0,15) e o atraso até a ponta de 0,9 rad.
- **TESTE DE GPU:** etapa nova `arvores-campo-parado` (`OTIM.campoVentoArvores`
  desligada no bloco: o campo congela; negativo = o custo dele); a
  `copas-sem-vento` segue medindo o que sobrou do vento no vértice.

Teste: [`b50c_vento_arvores.test.ts`](../../web/tests/b50c_vento_arvores.test.ts)
(subida > 2 s até 90 % e sem tranco; volta mais rápida, passando do repouso
e assentando; folhas antes do tronco; cortina com a volta > 2× a subida;
tronco abaixo do B50; a grossa a < 0,3 da esguia e as folhas dela ainda
mexendo; a árvore alta crescendo até o topo sem teto; a mesma forma em
qualquer força; a vaga presa ao mundo; o módulo do GLSL igual ao do TS).
Teste guiado: `b50c_vento_arvores` (saiu no B50d: árvore alta e cortinas
aprovadas no TG2).

Conferir no celular: perto do salgueiro, SOPRO DO PULO AGORA e RAJADA FORTE
AGORA — a árvore não leva o tranco de uma vez: vai e volta no mesmo ritmo;
as folhas e as pontas (e as cortinas) saem primeiro, o tronco logo depois.

#### Sem a parada e a altura do vento (B50d)

Pedido do operador (TG2, 2026-12-18, sobre a 0.1.169): "praticamente
perfeito", mas (1) entre a inclinada leve inicial e o resto do movimento a
árvore dava uma **parada** (esticava um pouco, parava, terminava de esticar
e voltava); (2) a rajada do pulo, do bote e do sopro nasce perto do chão e
não devia inclinar tanto a copa da árvore muito alta — a ventania continua
igual. A árvore alta inteira e as cortinas do salgueiro (B50c) não mudam.

- **A parada era a camada das folhas no sopro** ([sopro](../../web/src/sim/sopro.ts)):
  a curva das folhas (`EMPURRAO_FOLHAS`) subia em ~0,36 s e já voltava pela
  mola dela enquanto o tronco subia até ~1,2 s; nas pontas a soma subia,
  ficava quase parada de ~0,4 a 0,8 s e voltava a subir. O acúmulo do clima
  (2,4 s + mola) não tinha degrau. Agora `curvaDasFolhas`: as folhas saem na
  hora e adiantadas (`subidaAdiantada`, `1 − (1−u)³(1+3u)`: sai e chega
  parada, a velocidade máxima em 1/3 do tempo), sobem até o **pico do
  tronco** e só então voltam pela mola delas. A soma das pontas sobe sem
  recuar nem reacelerar do começo ao pico.
- **A altura do vento** (`SOPRO_ALTURA` 2 u, `SOPRO_ALTURA_QUEDA` 2 u,
  `SOPRO_ALTURA_RESTO` 0,1): acima de 2 u a força do sopro cai
  (`forcaDoSoproNaAltura`, `0,1 + 0,9·e^(−(h−2)/2)`) e a dobra dele usa a
  **altura efetiva** (`alturaDoSopro`, a integral dessa força): abaixo de
  2 u nada muda; a 7 u o ponto anda ~0,4 do que andava; o topo de uma
  árvore de 15 u, ~0,2. Para isso o sopro saiu da soma do campo: a textura
  ganhou um **3º texel por célula** (`96 × 32`): `B.z` marca sopro e `C` =
  (sopro no tronco, sopro nas folhas); o vértice só lê `C` onde há sopro
  (fora dele, nenhum texel a mais) e soma `C.xy · peso(altura efetiva)` e
  `C.zw · pontas · força na altura`. A batida e o vento do clima seguem em
  `A`, iguais. A flora (`soproPonta`) usa a mesma altura efetiva (abaixo de
  2 u, igual).

Teste: [`b50d_vento.test.ts`](../../web/tests/b50d_vento.test.ts) (a curva
antiga reacelerava e a nova não; a cadeia campo → árvore → ponto da copa
sobe sem parar no pulo e na rajada em degrau; a força e a altura efetiva
pela altura; topo de 15 u < 1/4 do que era, igual abaixo de 2 u, o clima
igual; o sopro no 3º texel com a marca; o GLSL). Teste guiado: `b50d_vento`.

#### Sem interromper a animação (B50e)

Pedido do operador (2026-12-18, sobre a 0.1.172): "novos pulos ou ventos
durante o processo de movimento fazem a animação da árvore cancelar; ela
deve apenas balançar novamente pendulando".

- **A causa:** o `uSopro` tem **uma vaga** (`soproBote` no `main`): o pulo,
  o bote ou o SOPRO DO PULO AGORA novos trocavam o sopro antigo, e a curva
  dele (no meio do balanço) caía a zero num quadro — a árvore voltava de uma
  vez e recomeçava. A batida fazia o mesmo: bater de novo na mesma árvore
  reiniciava a idade (`baterArvore`), e a 3ª árvore batida tomava a vaga da
  mais velha. A rajada do clima não cortava (o acúmulo e a mola do campo já
  guardam o estado).
- **Agora** o campo ([vento_arvores](../../web/src/sim/vento_arvores.ts))
  guarda o que perdeu a vaga (`herdar`): o bloco do quadro anterior que não
  continua (lugar diferente ou idade que voltou) e ainda não assentou segue
  aqui, envelhecendo (`envelhecer`), até `SOPRO_VIDA_ARVORE`; até
  `HERDADOS_MAX` (4) sopros e 4 batidas. As parcelas de todos somam na
  célula (`empurraoDasParcelas`, com o teto de sempre). Cada curva sai
  parada (posição e velocidade zero), então a soma é contínua: a árvore
  segue de onde estava e balança de novo. Um sopro sozinho dá a mesma curva.
- **As cortinas do salgueiro** leem o sopro direto no vértice (`pendSopro`):
  o campo passa os dois sopros antigos mais novos em `uSoproAntes`
  (`soproAntes`, 2 × 8 números) e o pêndulo soma cada um só quando vivo
  (teste de uniforme: sem sopro antigo, nenhuma conta a mais).
- **Fora do escopo:** a grama e a flora baixa ainda liam só o sopro mais
  novo (a onda dela é curta, 1,7 s). Resolvido no
  [B50f](flora.md#plantas-baixas-no-sopro-do-pulo-contínuas-b50f): onda e
  mola, com os sopros somados.

Teste: [`b50e_vento_continuo.test.ts`](../../web/tests/b50e_vento_continuo.test.ts)
(dois e quatro pulos seguidos: sem degrau de posição nem de velocidade no
tronco e nas folhas; o segundo soma e tudo assenta; a cortina contínua; a
batida de novo e a vaga tomada; a rajada que reforça ou some; `herdar`).
Teste guiado: passo `sem-interromper` no `b50d_vento`.

## Hastes espaçadas no cartão do junco (lote L12: B23)

Pedido do operador (2026-12-14, depois do L7): com o traço grosso da R6b, as
14 hastes do cartão encostavam (na base, 14 hastes viravam 7 manchas; vão
mínimo de 1 px, 41% do cartão opaco) e cada imagem lia cheia, voltando ao
"facho". A espessura fica (`JUNCO_HASTE` 6,5–8 px na base, `JUNCO_PONTA`
2,6); muda a distribuição. Tudo em
[grama_textura](../../web/src/grama_textura.ts) (`texturaBeira`, coluna 0)
e [beira_plantas](../../web/src/sim/mapa/beira_plantas.ts) (`JUNCO_MOLHOS`).

- **O cartão**: `JUNCO_HASTES` 8 hastes, cada uma na sua faixa da largura
  (menos `JUNCO_MARGEM` 4 px de cada lado), com jitter só até onde o vão de
  `JUNCO_VAO` 5 px, borda a borda, ainda cabe com a haste mais grossa; a
  ponta abre em leque leve (0,1 × a distância ao meio, ± o resto da folga),
  sem cruzar a vizinha; alturas de 64 a 122 px. Medido: vão mínimo de 6 px
  na metade de baixo, 22,6% do cartão opaco, traço médio 4,94 px (cada
  haste sozinha; o 6 px de antes somava hastes coladas).
- **A densidade vem dos molhos**: a touceira passou de 3 a **5 molhos**
  (cada um com os 3 ou 4 planos do B15, pendendo parelho, pé enterrado).
  Hastes por u² (semente 42, 7 e 1234, as três janelas do L7): **285 na
  água e 287 na borda** (L7 297/300, L2 285/286). De longe o juncal segue
  fechado: na captura, a cor média do trecho de juncal muda menos de 3%
  (um pouco mais de água entre as hastes).
- B5, o vento por porte e a abertura na passagem do
  [V1](#vento-e-passagem-na-vegetação-alta-v1-lote-l8-b16) não mudam: os
  planos novos são as mesmas instâncias do mesmo shader.

Custo: ~10 instâncias de junco por ponto (eram ~6), 4 triângulos cada;
build local, semente 42: `--lobo 168,218 --zoom 0.35` 473 160 → 475 484
triângulos e 293 → 293 draw calls; de longe (`--lobo 168,218`) 766 681 →
770 341 e 338 → 338.

Testes: `margem_l12.test.ts` (um pé por haste, vão ≥ `JUNCO_VAO` na metade
de baixo, cartão < 30% opaco com o pé de 6,5–8 px, alturas variadas);
`margem_l7` confere a densidade entre 0,9 e 1,1 × a do L7 (e ≥ 0,95 × a do
L2); `margem_l2` conta 8 pés no atlas.

Capturas por software (semente 42) antes/depois: `--lobo 168,218 --zoom
0.35` (de perto: hastes soltas, com água entre elas, em vez de paredes) e
`--lobo 168,218` (de longe: o mesmo juncal, um pouco mais leve). Não
verificado: o FPS no aparelho e a leitura no celular.

B25 (manchas claras de lados retos na água rasa entre os molhos, ver o
fim do [L7](#o-junco-em-molhos-de-planos-lote-l7-b12b15)): na captura de
perto do antes, os polígonos claros acompanham a parte submersa dos
cartões, onde as 14 hastes coladas faziam a base quase sólida; no depois,
com o vão entre as hastes, eles não aparecem mais. Evidência só visual
(captura por software); a causa provável é a água ler raso sobre a base
opaca do cartão, não confirmada no shader.

## Chão mineral da beira (lote L11: B22, B26)

Dois relatos do operador (2026-12-14) sobre o chão de rocha e cascalho da
beira, na mesma camada da grama
([grama_chunk](../../web/src/sim/mapa/grama_chunk.ts), `margemDaGramaNaArea`)
e na [vegetação da beira](#vegetação-da-beira-n3).

- **B22 — grama até a praia de cascalho:** a grama da
  [R2](#praia-de-cascalho-e-barranco-variado-r2) começava 0,3 u além do fim do
  banco e só passava do limiar (`GRAMA_SOME` 0,45) a ~2,5 u da água; a praia
  pintada some antes (de 0,7 a 1× a largura dela + 0,25 u), e sobrava ~0,6 u
  de chão verde liso. Agora a orla sobe de `BANCO_GRAMA_ANTES` 0,55 u antes do
  meio da borda da praia (`meioDaPraia`, a mesma conta do shader) até cheia
  0,8 u depois, com o ruído da borda menor (±0,15 u).
  - **Entrada do banco para o campo** (banco largo, cascalho 0,3 → 0,7): a
    grama baixa do trilho do bebedouro
    ([CB3](#bebedouro-e-bordas-da-lama-cb3-lote-l6)), ×`TRILHO_ALTURA` 0,42 no
    meio da borda da praia, crescendo até a do campo a `ENTRADA_ALCANCE` 2,6
    u dele, no lugar da grama alta da margem (×2,2); um pouco rala
    (`gastar`: metade do gasto do trilho, sem flor no começo). O `trilho`
    continua só o do bebedouro.
  - A receita da margem é lida até 5 u da água (era 3): além disso a altura
    da grama perto de um banco saltava (o banco "sumia" a 3 u).
- **B26 — a laje barra a beira e a grama:** a margem de laje da
  [R5](#laje-de-pedra-quedinhas-e-garganta-transitável-r5) é rocha onde o
  chão a pinta (`rochaDaLaje`, [hidrografia](../../web/src/sim/mapa/hidrografia.ts):
  a laje em rampa de 0,15 a 0,6 e a faixa `LAJE_ROCHA` de 1 a 1,8 u da
  água, recortada por um ruído de ~1,8 u).
  - **Vegetação da beira** ([beira_plantas](../../web/src/sim/mapa/beira_plantas.ts)):
    na terra, nada onde a rocha passa de 0,5; atrás, ciperácea, junco e
    arbusto rareiam ao sair dela (× (1 − 2 × rocha)). Na água, o leito de
    laje não tem junco (B5: o junco só na água ou na borda de solo). O
    agrião (água que corre) fica.
  - **Grama:** na rocha, só nas fendas (`fendaDaLaje`: linhas finas de um
    ruído de ~0,8 u, ~1/6 da área), com a orla em `FENDA_GRAMA` 0,62 (rala,
    perto do limiar, sem flor) e a altura ×`FENDA_ALTURA` 0,5 — musgo e capim
    baixo. A parede da garganta já não tinha grama (a encosta da R2).

Custo (`prepararJanela`, semente 42, mediana de 3): janela da praia (96,144)
2,26 → 2,34 s e (96,176) 1,68 → 1,69 s, janela da laje (176,48) 0,76 →
0,76 s — dentro do ruído; cartões e fios +1% (grama nova na borda da praia,
menos na laje). Na caixa de 16 u em volta de (214, 86): 44 ciperáceas e 9
juncos → 1 ciperácea.

Testes: `margem_l11.test.ts` (sementes 42, 7 e 1234, lados de rio de 6
bacias: do meio da borda da praia para fora já há grama — antes 90–94% dos
bancos tinham falha —, a entrada é baixa e gasta e a altura cresce sem salto;
nada da beira na rocha nem junco no leito de laje; na rocha a grama só nas
fendas, rala e baixa — antes 86–93% dos pontos dela tinham grama; o riacho
de 214,86 quase sem plantas). Ajustados, com a causa no comentário:
`margem_n1` (a beira comum não conta a laje) e `margem_cb2` (a grama baixa da
entrada do cascalho e das fendas não é descida de lama).

Capturas por software (semente 42) antes/depois: `--lobo 214,86 --zoom 0.5`
(o riacho de laje: a faixa de ciperáceas, juncos e arbustos virou rocha com
tufinhos nas fendas) e `--lobo 44.5,202 --zoom 0.4` (praia de cascalho: a
grama alta na borda dela virou a baixa da entrada). Não verificado: o FPS no
aparelho; se as fendas leem como musgo no celular (a grama é a mesma do
campo, só baixa e rala); a cor da laje sob o sol da manhã lê parda na
captura.

## Beira viva: micro-relevo e ondulação da margem (R7)

Pedido do operador (2026-12-14): a beira dos rios era linear e fixa. Opção D
do [estudo](../ESTUDO-R7-BEIRA-VIVA.md) (B + C), regra pura em
[`sim/beira_viva.ts`](../../web/src/sim/beira_viva.ts) e o mesmo campo em
GLSL em [`beira_viva_view.ts`](../../web/src/beira_viva_view.ts) (hash
inteiro igual ao `aguaHash`).

- **Micro-relevo** (`microRelevoEm`): ±0,6–3 cm, três oitavas (~1,7, ~0,7 e
  ~0,33 u). Pela receita (`receitaDaBeira`): banco de cascalho o mais forte e
  de grão fino, brejo/banhado em lóbulos largos, lago médio, gramado e beira
  comum fracos; no barranco a inclinação alta segura a linha.
- **Ondulação da margem** (`ondulacaoEm`; correção do operador: não é
  maré, é ondulação natural da margem): **três trens de ondas** de 24, 12 e
  8 u (`ONDA_COMP`/k) que **correm rio abaixo** — a fase anda com
  `MargemViva.aoLongo` (o caminho desde a nascente do rio mais perto; no
  lago, a projeção numa direção fixa, `DERIVA_LAGO`: deriva lenta). Peso e
  fase de cada trem variam devagar ao longo da margem (`tremEm`, ruído de
  ~11–20 u): passam grupos maiores e menores, e trechos vizinhos nunca sobem
  em uníssono. **A corrente governa as duas coisas:** a amplitude
  (`fatorOndulacao`, contínuo: rio correndo 1 → remanso 0,5 → lago 0,4 →
  brejo ~0,18 → poça 0; a laje tira metade) e o **ritmo**
  (`ritmoDaOndulacao`: a energia do rio, 0 no lago, o brejo freia): na água
  parada os períodos são 22, 14 e 10 s; na corredeira, a metade (o trem
  longo em 11 s), e a crista corre ao dobro da velocidade. A **espera** nos
  extremos (a soma passa por `|s|^p`, `p` de 0,6 a 1) encurta com o ritmo.
  A hidrografia não dá velocidade em u/s: a corrente é a energia do rio
  (declive e tamanho). Duas frequências misturadas pelo ritmo, e não uma
  interpolada: `ω(x)·t` variando ao longo da margem apertaria as ondas sem
  fim com o relógio; a razão 2 exata evita o batimento lento.
- **A linha anda** `(ondulação − micro) ÷ inclinação` (`beiraAnda`, piso de
  inclinação 0,08): até 0,4 u terra adentro e 0,2 u água adentro (o fio
  estreito da garganta não seca no meio). No rio correndo a beira anda
  ~10–25 cm.
- **Por vértice** (`margem_chunk.vivaDoCampo`, `CANAIS_VIVA` = 16): inclinação
  (diferenças centrais em coordenada de mundo), fator, amplitude e grão — o
  atributo `beiraViva` — e a onda (`ondaDaBeira`: cos/sen de
  `2π·aoLongo/24` e o ritmo) — o `beiraOnda` —, o mesmo buffer no chão e na
  lâmina (sem cópia). O par cos/sen, e não `aoLongo` cru: onde a água mais
  perto troca (boca do afluente, rio que entra no lago) `aoLongo` salta, e o
  par interpolado só encolhe — a ondulação some suave ali (`ondulacaoEm`
  escala pelo tamanho do par) em vez de enfiar dezenas de ondas num
  triângulo; os trens de 12 e 8 u saem do mesmo par (harmônicos). A lâmina
  leva também `beiraAnel` (1 no vértice com água fixa, 0 no anel seco).
- **Lâmina** (`agua_relevo_view`, define `BEIRA_VIVA` na água fixa): o nível
  desenhado sobe e desce com a ondulação e o recorte da margem anda pela conta
  acima. O avanço tem **teto no anel** (`AVANCO_MAX × beiraAnel`, 0 na borda
  de fora da malha): é o que corrige a costura reta do cascalho/brejo e os
  degraus da laje da garganta do protótipo. Poça e cheia (água de grade,
  `BEIRA_POCA`): sem ondulação, o micro-contorno só recorta a borda para dentro.
- **Chão** (`terreno_relevo_view`): o micro-relevo desloca a linha média da
  faixa molhada, da lama, da praia e do leito, e ergue o chão nas pontas
  (`hAgua + micro`); a ondulação escurece a **faixa de recém-molhado** (três
  instantes: agora, −1,5 s e −3 s; seca em ~4 s, na laje ~1,5 s).
- **Recuo com teto pela meia largura** (`margem_chunk.tetoDoRecuo`, atributo
  `beiraRecuo` da lâmina): do vértice, sobe pelo gradiente da `margemAgua`
  até o máximo da seção (até 1 u) e tira `FOLGA_RECUO` (0,15 u), até o
  `RECUO_MAX`. No fio estreito o vale da ondulação recua as duas beiras sem partir
  o fio (o pescoço do poço de cima da garganta da laje, semente 7, partia em
  parte do ciclo com o teto fixo); na água larga nada muda.
  O teto sai do mesmo array com halo da margem, antes do recorte
  (`margemETetoDoCampo`; o Worker o manda em `MargemChunk.teto`): a mesma
  divisa dá o mesmo teto nos dois chunks (B6; antes a caminhada parava na
  borda do chunk e deixava um degrau de até 0,2 u na linha d'água). Fora do
  campo, o chão do halo e da inclinação da beira é o procedural com os selos
  (`chaoDoChunk`, B14): cratera ou aterro na divisa não abrem degrau. Teste:
  `costura_beira.test.ts` (sementes 42, 7 e 1234, com e sem selo).
- **Flora pela crista** (etapa 3, `hidrografia.ondaAltaEm` = a receita do
  ponto + `avancoDaOndaAlta`, a envoltória máxima `ONDA_AMP × fator` da
  ondulação): a grama (`grama_chunk.margemDaGramaNaArea`)
  conta a distância da linha da crista, não da média (a receita numa
  grade de 1 u, o micro-relevo exato no ponto); no decor da margem a planta
  baixa, as plantas e samambaias do olho d'água e os seixos secos em par só
  nascem além dela (`decorDaMargem`; os seixos do banco de cascalho e a
  pedra da beira, meio dentro d'água, ficam); na terra das plantas da beira
  a faixa que ela molha é do junco (no mínimo os 0,35 u de antes) e sob ela
  não nasce ciperácea (`plantaNoPonto`). Os arbustos (de 0,7 u) já ficavam
  além.
- **Casca de lama** (`relevo_view`, `relevoBeiraViva`): a mesma conta do
  chão — a borda da lama anda com o micro-relevo (parado; a ondulação não
  muda a lama) e a lama sobe nas pontas. As pegadas (P1) só se desenham onde a
  casca é lama, então seguem a mesma borda; a regra delas (`lamaDaBeira`)
  não muda.
- **Perfis e convivência:** `uBeiraOnda` = ondulação ligada (ALTA e MÉDIA, com as
  marolas; no BAIXA fica o micro-contorno parado) × (1 − peso da cheia): na
  cheia (A7e/A7f) a borda é só a da lâmina da grade. Chuva, pegadas,
  travessia, nível e respingos não mudam (só desenho). Nenhum triângulo,
  draw call nem textura novos; a lâmina ganha três atributos (vec4 + vec3 +
  float) e o chão dois (vec4 + vec3).
- **Captura:** `__GALAPAGO__.fixarTempoDaBeira(t)` congela o relógio da
  ondulação; `tools/captura.sh --onda N [--passo S]` tira N quadros, S s
  entre eles, no mesmo enquadramento.

![A regra pura: altura da ondulação ao longo de 60 u de margem × 60 s, no rio correndo, no remanso e no lago — as faixas inclinadas são as cristas correndo rio abaixo, mais deitadas (rápidas) na corrente](../estudos/r7/r7c_ondulacao_espaco_tempo.jpg)

![Rio correndo (semente 42, 241,257; energia ~0,4): a beira de cascalho em cinco instantes, 1,5 s entre eles](../estudos/r7/r7c_rio_onda_prancha.jpg)

![Lago (semente 42, o do início): a linha quase não anda — fator 0,4, ritmo lento, e o capim cobre a beira](../estudos/r7/r7c_lago_onda_prancha.jpg)

Animações: [rio](../estudos/r7/r7c_rio_onda.gif) · [lago](../estudos/r7/r7c_lago_onda.gif)
(captura por software, câmera com pequenos saltos entre quadros; o lobo e o
vento também mexem).

![Praia de cascalho (semente 42, 45,199), seis instantes de um ciclo (etapa 2, ainda com a mini-maré de onda única)](../estudos/r7/r7_cascalho_mare_prancha.jpg)

![Laje na garganta (semente 7, 229,−21): sem degraus do anel](../estudos/r7/r7_laje7_mare_prancha.jpg)

[Animação do cascalho](../estudos/r7/r7_cascalho_mare.gif).
[Testes](../../web/tests/beira_viva.test.ts) (sementes 42, 7, 1234): hash e
ruído, média zero do micro-relevo, fator por tipo de água (e na hidrografia
real), tetos, receita por tipo e a
inclinação dos vértices igual à do ponto; a **ondulação** (R7c): média
zero e nunca acima da crista `ONDA_AMP × fator` (a crista é o maior avanço
em qualquer instante; o par encolhido da junção só diminui), poça e vértice
sem conta parados, o período encurta com a corrente (cruzamentos do zero)
e a espera nos extremos também, a fase avança no sentido da corrente e mais
depressa na água rápida (atraso da correlação entre pontos a 2 u), 12
pontos vizinhos quase nunca do mesmo lado (< 5% do tempo), `aoLongo`
cresce rio abaixo na hidrografia real e a onda dos vértices é a do ponto.
Etapa 3:
[flora](../../web/tests/beira_viva_flora.test.ts) (sementes 42, 7, 1234:
nenhum fio nem cartão de grama, planta de terra ou ciperácea sob a crista
da ondulação; o junco da terra dentro da faixa que ela molha) e
[gargalo](../../web/tests/beira_viva_gargalo.test.ts) (semente 7: numa grade
fina, a água coberta de cada corpo d'água não se parte em nenhum instante
do ciclo; com o teto fixo de 0,2 u se partia). Medido na captura do
barranco (semente 42): 223 draw calls antes e depois, nenhum triângulo nem
textura novos. Não verificado: FPS no aparelho (`?debug=1`) e a casca de
lama em imagem (a regra dela é a do chão; o teste lógico não prova o
shader).

![Laje (semente 7): o fio inteiro nos seis instantes](../estudos/r7/r7_laje7_flora_prancha.jpg)

![Beira comum (semente 42, 138,386): a grama para na crista](../estudos/r7/r7_comum_flora_prancha.jpg)

![Barranco (semente 42, 48,202)](../estudos/r7/r7_barranco_flora_prancha.jpg)

![Gramado (semente 42, 25,163)](../estudos/r7/r7_gramado_flora_prancha.jpg)

[Animação da laje](../estudos/r7/r7_laje7_mare.gif).
