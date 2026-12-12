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

## Bordas dos rios (A5c)

A margem dos rios andava em escada, com quinas nas curvas e pontas de terra
nas junções (2026-12-11). Diagnóstico e correção, por camada:

- **Recorte (a maior parte):** a lâmina do rio acaba a `AGUA_NO_RAIO` do raio
  com o chão ainda abaixo do nível, e a travessia da margem caía no vértice
  seco — a linha seguia a treliça de 0,5 u (70–99% das travessias dos rios).
  `aguaEm` devolve agora `borda`, o contorno analítico da água (distância com
  sinal à beira do lago e da lâmina de cada rio), e `distanciaMargem` põe a
  travessia no zero dele quando ele corta antes do plano × chão.
- **Polilinha:** a distância ao rio usa `Rio.fino`, a mesma curva do meandro
  amostrada a 0,5 u (na de 2 u a virada chegava a 74° num vértice). Níveis,
  raios, boca e testes da foz seguem nos pontos de 2 u.
- **União:** os contornos se juntam por máximo suave (`UNIAO` = 1,2 u), que
  arredonda a ponta de terra na confluência e na foz. O nível do rio é o do
  contorno mais perto, rebaixado pelos outros em rampa (`RAMPA_NIVEL`, 0,5 por
  unidade além do contorno): a lâmina de cima desce até a de baixo sem degrau.
  A lâmina do rio nunca passa de `PROF_MAX_RIO` (0,35) de fundo.

Censo do contorno desenhado (3 sementes, 1.012 janelas de 16 u ao longo dos
rios): viradas acima de 60° caíram de ~63 para 0,02 por 100 u de margem; P99
12°. Resta, rara, alguma quina onde a beira do lago é feita pelo relevo junto
à boca. No shader, o ruído que empurrava a margem (0,3 u num passo de ~1 u)
partia a beira lisa em dentes a cada metro: virou uma ondulação larga e fraca
(0,12 u, passo de 2,5 u), também na largura da espuma e na fase da marola. Custo medido na amostragem de vértices: igual ou menor (38 µs contra
76 µs por vértice no mesmo roteiro); chamadas, triângulos e programas iguais.
Muda rios e margens dos mundos já vistos.

**Cortes retos só no celular (rodada 3):** o ruído de valor da água usava
`fract(sin(dot(canto, k)) × 43758)`. O compilador do celular reassocia
`dot(i + (1,0), k)`, e o 1 ulp de diferença, amplificado pelo seno, dava ao
mesmo canto da grade dois valores nas duas células vizinhas: a linha d'água
saltava ~0,1 u em linhas retas a cada canto do ruído da beira (2,5 u) e as
cáusticas viravam mosaico — preso ao mapa, em qualquer perfil, invisível no
navegador de teste (a malha e a divisa dos chunks medem iguais). O hash agora
é inteiro (`aguaHash`, canto em `ivec2` + hash de multiplicação), e o ruído da
fluidez usa o mesmo: soma inteira é exata, o canto vale o mesmo dos dois lados.
Reproduzido no navegador forçando a reassociação no hash antigo; com o hash
novo, a margem fica contínua. O padrão aleatório do ruído mudou (o mesmo
aspecto, outros valores).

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
- **Rastro da criatura (A5b): envelope tangente do histórico.**
  `avancarRastroAgua` guarda até 24 epicentros em coordenadas de mundo e no
  relógio da água. Mede **U = deslocamento real / dt − corrente visual local**
  (inclui a pluma), emitindo a cada 0,35 u de distância relativa integrada no
  tempo. Parado no rio deixa esteira a jusante; parado no lago não emite passos;
  acompanhando a água quase não marca e contra ela marca mais. Não altera
  `Agua.rio`. O vetor `{dx, dz}` guarda U em u/s, não só a direção.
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
  a 0,14 no total do rastro; a capilar B2 continua presa ao mundo e inalterada.
  A espuma é fraca, fosca, quebrada e advectada no referencial de cada emissão;
  crista e espuma recebem destaque discreto de 1,15× na amplitude, sem mudar
  forma, transporte ou duração. As cáusticas cedem suavemente perto da crista,
  sem apagar a camada do leito.
  Centros e espuma descem com o fluxo do fragmento (v·idade), e a vida cai de
  3,6 para 3,6 / (1 + 0,9 v) s. Ações (entrada, pulo, pouso, ataque) continuam
  isotrópicas, com vetor zero e raio 0,18 + 0,65·idade.
  Seco, voo e teleporte não ligam trechos; relógio reiniciado limpa o histórico.
  O contato sutil do corpo e dos quatro pés permanece, orientado pelo olhar
  e pelos ossos do modelo. Estados como gelo não existem ainda (A6).
- **Pedra e tronco:** `obstaculosNaAgua` filtra, uma vez por chunk, as rochas
  e troncos caídos da flora que tocam a água fixa (a flora não nasce em célula
  d'água, então ficam na margem); por quadro, `obstaculosPerto` manda ao
  shader os mais perto da criatura. Linha de contato, anéis lentos e, no rio,
  a espuma escorrendo corrente abaixo.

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
FPS e custo por pixel na GPU do celular não foram medidos: conferir
`?debug=1` no aparelho.
Os [testes](../../web/tests/agua_fluidez.test.ts) cobrem as regras, o declive
na semente 42, o atributo nos chunks e na divisa, os perfis e a forma do
shader. Não provam movimento nem FPS.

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
leito local, então rearma também em encosta.

Antes da A5d o jogo procurava `FF.L`… e não achava nenhum osso, então o
contato sutil das patas da A5b caía sempre na reserva do shader; agora ele
recebe os quatro pés reais.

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
  vivas. Desenho translúcido frio com pequeno brilho, teste de profundidade
  ligado e escrita desligada; não é mais um anel de espuma. A caixa móvel
  das partículas de clima não é usada nos contatos.

[Testes de regras](../../web/tests/agua_respingos.test.ts) cobrem emissão,
seco, parado, voo, teleporte, entrada/saída, encosta, borda analítica com
centro seco, trecho solto, cadência 60/120/144 Hz, expiração, determinismo e
teto dos perfis; [teste com o modelo](../../web/tests/agua_respingos_modelo.test.ts)
carrega o GLB real e verifica Walk lento submerso, além da reutilização dos
buffers. Captura por software (lago, rio, Walk real, três perfis): as gotas
aparecem junto às patas/peito e somam 1 chamada de desenho, sem triângulo,
geometria, textura ou programa novos. Isso não mede FPS/GPU no aparelho.

**Por fazer:** estados (A6 no roadmap);
pântano mais comum, andar lento e neblina baixa; vegetação
palustre F3 ([roadmap](../ROADMAP.md)). Não confundir o campo local vivo com
uma simulação global e persistente de todas as bacias.
