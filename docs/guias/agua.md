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

Direção escolhida: cristalino ([estudo](../conceito/agua.md)).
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
- **Chão** (`beiraAgua`): terra molhada escura até ~1,35 u da linha d'água e
  verde úmido até 2 u. Isso cobre o chão nu que a grama deixa (ela para pela
  célula `~`, a 0,6 célula), que era a franja verde-néon em degraus.

A cintilação usa dois ruídos em deriva (a de antes, produto de senos, desenhava
uma grade de bolinhas). Ordem de desenho fixa: lagos/rios `renderOrder` 2,
poças da simulação 3, só a face de cima. As poças da simulação continuam com a
borda pela cobertura.

## Traçado da foz (A5)

O antigo **canal reto** na entrada do lago vinha do traçado da
[hidrografia](../../web/src/sim/mapa/hidrografia.ts): o envelope do meandro
zerava na foz. Desde a A5 (aprovada pelo operador em 2026-12-11):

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
  dele. Acabou o poço escuro na junção: antes 18 de 94 confluências passavam
  de 0,35 u de fundo (máx. 0,77); agora o máximo é 0,35 e a mediana 0,27.

Censo (4 sementes, 7×7 bacias): bocas que ainda viram antes da margem
passaram de 74% para 84%; a virada máxima na entrada caiu de 79° para 20°.
Cerca de 16% das bocas ainda chegam quase retas (o limite de curva reduz a
chegada). Muda rio, leito e passagem na foz dos mundos já vistos.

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
  ponto desviado quando ele **e** o pixel dela são leito. Sem essa marca, a
  onda puxava pixels do lobo (e de troncos e pedras) para a água ao lado: um
  vulto ondulando no contorno dele. O que está sobre o leito — pernas
  submersas, troncos — aparece por baixo da água sem desvio. A refração lê
  só a cor; para o [reflexo A3](#reflexo-por-tela-a3), a profundidade tem uma
  cópia separada — ler o anexo do alvo em uso formaria um laço de leitura e
  escrita.
- **Sem refração (MÉDIA/BAIXA):** a mesma absorção vira alfa médio sobre o
  leito; nenhum programa novo na troca de perfil, só uniforms.
- **Cáusticas:** rede clara de dois ruídos em deriva sobre o leito raso, só
  com luz e mais fraca no fundo (`agua.causticas`); ALTA e MÉDIA.

Lagos e rios daqui têm ≤ 0,33 u de fundo, então a absorção é calibrada para
essa faixa. As poças da simulação continuam no material antigo.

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
pixel (sem acumulação temporal ele pontilhava as silhuetas). Onde o raio não
acerta ou sai da tela, entra um céu pintado com as cores atuais do horizonte
e zênite; a transição também suaviza a borda da tela e o fim do alcance.

O Fresnel aumenta o reflexo no ângulo rasante, com um piso estilizado para
continuar legível na vista de cima. `agua.reflexo` controla a força;
`agua.reflexo_nitidez` (0–1) em [`estilo.json`](../../dados/estilo.json)
controla desfoque e ondulação: 1 é nítido, 0 é suave. O operador escolheu
**0,8 (nítido)**, que é o padrão. O desfoque só mistura vizinhos de
profundidade compatível, sem puxar o leito para a silhueta.
Espuma continua fosca; a transparência da A2 continua por baixo do reflexo.

| perfil | reflexo da cena | alcance | refino | desfoque |
|---|---|---|---|---|
| ALTA | até 32 passos | 14 u | 6 passos | pela nitidez |
| MÉDIA | até 12 passos | 10 u | 3 passos | não |
| BAIXA | só céu; sem cópias | — | — | não |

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
profundidade nem travessia. Essa normal continua alimentando refração,
cáusticas e R2; a nitidez escolhida na A3 permanece 0,8. As poças continuam no
material anterior.

O B2 (revisado em 2026-12-11) é o **reflexo físico do disco do astro** nessas
águas, em [`agua_relevo_view.ts`](../../web/src/agua_relevo_view.ts):

- **Ondulações capilares em coordenadas de mundo** (`aguaCapilar`), só para o
  brilho: cinco ondas direcionais de 0,7–2,3 u com dispersão de água funda
  desacelerada (ω = √(9,8k)·0,42, e o tempo todo a 0,4 — ritmo calmo pedido
  pelo operador) e duas oitavas da derivada analítica de um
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
  pixel, × `agua.brilho`. Espuma permanece fosca.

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
relâmpagos não a acendem. A hora dourada e as tintas já existentes dos feixes
matizam o nascer de dourado e o pôr de avermelhado; o luar é prateado frio e
mais fraco, conservando um pouco da cor lunar do calendário.

`agua.brilho` (0–3) em [`estilo.json`](../../dados/estilo.json) multiplica só
o B2; zero desliga. O padrão escolhido pelo operador é **0,45 (discreto)**.
**ALTA, MÉDIA e BAIXA** mantêm o B2 por uniforms, sem
textura, malha, cópia ou passe novo. O BAIXA continua sem cópias; o corte do R2
e da refração por perfil continua o da A2/A3. A força compensa a composição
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

- **Correnteza.** A água fixa (`AguaFixa`) ganhou `declive`: a queda do
  nível por unidade de caminho, média de ±3 pontos da linha do rio (±6 u) e
  interpolada no segmento, então é contínua ao longo do rio; lago = 0. A
  velocidade vem dele por Manning, `0,3 + 3,2·√declive`, até 1,6 u/s (semente
  42: mediana 0,004 → ~0,5 u/s; p97 0,11 → ~1,4 u/s). A mesma velocidade e a
  `direcao` vão para `Agua.rio` (antes 0,9 fixo; o mínimo 0,3 segue acima de
  `CORRENTE`, então a célula solta não muda) e para o atributo `fluxoAgua`
  (direção, velocidade, corredeira) da malha, calculado com halo no mesmo laço
  do nível: chunks vizinhos concordam. No shader, linhas finas de espuma
  correm com a água em **duas fases** de mapa de fluxo (ciclo 2,2 s), sem girar
  o domínio (um grau de diferença entre vértices deslocaria o ruído em metros).
  É uma fase só desta camada: as ondas da normal e a capilar do B2 continuam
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
  entra no lago. No shader o corte `step` do rio virou rampa
  (`smoothstep(0, 0,3, vel)`) e as marolas cedem onde há pluma.
- **Marolas no lago** (velocidade ≈ 0): cristas largas e lentas, em manchas
  que derivam, que só reforçam o reflexo do céu (cor do reflexo; a normal, o R2
  e o B2 seguem iguais).
- **Anéis de chuva** com `densidadeAneisChuva(clima.chuva)`: zero sem chuva;
  um anel por célula sorteada (~1,1 u), que abre e some em ~0,9 s, pelo relógio
  da água.
- **Rastro da criatura (A5b): epicentros presos ao mapa.** `avancarRastroAgua`
  guarda até 24 epicentros `{x, z, t0, força, tipo}` no relógio da água: na
  água, um a cada 0,35 u andado (posição e hora interpoladas no caminho,
  força 0,45 andando até 1 correndo) e um forte por ação — entrar na água, decolar,
  pousar ou começar um ataque. Cada um abre um anel de raio 0,18 + 0,65·idade
  que some em 3,6 s; a sequência forma a linha que se abre atrás e fica no
  caminho quando ela para ou sai. O passo nasce na **frente do corpo**
  (0,45 u à frente do eixo, `RASTRO_FRENTE_CORPO`), onde o peito empurra a
  água. O anel de passo guarda a direção do movimento e tem forma de **seta**: ponta circular do tamanho do corpo
  (0,3 u) que avança com a onda e lados retos tangentes a ela, abrindo para
  trás a 22° do eixo. Atrás some; a **frente** nasce forte e cai para 15% em
  ~0,3 s (`pesoFrenteRastro`), quando o passo seguinte já a tomou — nos
  anéis passados ficam só as laterais, e a linha do caminho não acumula
  frentes. O de ação não tem direção e é um anel igual em volta.
  **Na correnteza** o centro de cada anel e a espuma descem com a água
  (0,8 × v × idade, pelo fluxo do próprio fragmento), então o caminho entorta
  enquanto é feito, e a vida cai para 3,6 / (1 + 0,9 v) s (`vidaRastro`).
  **Espuma no caminho:** cada passo deixa espuma fosca no trecho andado até
  ele (cápsula de 0,16 u que alarga com a idade), recortada por um ruído preso
  ao mundo cujo limiar sobe com a idade — a faixa se desfaz em pontos e some
  junto com o anel. No perfil menor cada ponto enviado cobre um trecho maior
  (`uAguaEpicentrosPasso`), então o caminho continua inteiro. Teleporte, relógio que volta e seco não
  desenham. Parada: só anéis curtos e fracos no formato do corpo (elipse
  orientada pelo olhar) e dos quatro pés (ossos `FF.*`/`FFB.*` do
  `Lobo.glb`; sem eles, a pegada da elipse), e uma onda larga muito sutil e
  lenta. O V de Kelvin preso ao corpo saiu.
- **Pedra e tronco:** `obstaculosNaAgua` filtra, uma vez por chunk, as rochas
  e troncos caídos da flora que tocam a água fixa (a flora não nasce em célula
  d'água, então ficam na margem); por quadro, `obstaculosPerto` manda ao
  shader os mais perto da criatura. Linha de contato, anéis lentos e, no rio,
  a espuma escorrendo corrente abaixo.

**Perfis** (`fluidezAgua` em [`qualidade.ts`](../../web/src/qualidade.ts),
só uniforms, nenhum programa novo na troca): correnteza, pluma, corredeiras e
rastro em todos, com 24/12/6 epicentros em ALTA/MÉDIA/BAIXA (o perfil menor
amostra o caminho inteiro, não só a cauda); ALTA 2 camadas de chuva, 12 obstáculos e marolas; MÉDIA 1 camada, 6
obstáculos e marolas; BAIXA 1 camada, sem obstáculos nem marolas.
Custo medido (captura por software, semente 42, e Node neste aparelho): nenhuma
malha, passe, textura ou chamada de desenho nova (lago 416–419 chamadas e
0,72 M triângulos, rio 288 e 0,53 M, iguais nos três perfis); 31 programas
em ALTA, MÉDIA e BAIXA (a troca não compila nada). A malha de 4 chunks com
água sobe de ~37 para ~40 ms (o declive e o atributo, uma vez por chunk);
filtrar 60 rochas/troncos custa ~3 ms por chunk. O custo por pixel no celular
(~8 amostras de ruído no rio, até 12 obstáculos) não foi medido: conferir
`?debug=1` no aparelho.
Os [testes](../../web/tests/agua_fluidez.test.ts) cobrem as regras, o declive
na semente 42, o atributo nos chunks e na divisa, os perfis e a forma do
shader. Não provam movimento nem FPS.

**Por fazer:** estados (A6 no roadmap);
pântano mais comum, andar lento e neblina baixa; vegetação
palustre F3 ([roadmap](../ROADMAP.md)). Não confundir o campo local vivo com
uma simulação global e persistente de todas as bacias.
