# Tempo, clima, vento e superfícies

## Calendário e clima

[`tempo.ts`](../../web/src/sim/tempo.ts) mantém relógio, estação, semana e
fases da lua; os parâmetros em [`calendario.json`](../../dados/calendario.json)
definem o calendário do item 5 (design de 2026-12-14; era dia de 24 min):

| | dia | semana | mês = estação | ano |
|---|---|---|---|---|
| dias | 1 | 7 (um quarto de lua) | 28 (uma lunação) | 112 (4 meses) |
| tempo real | ~6,4 min (`segundos_reais_por_dia` 386) | ~45 min | ~3 h | ~12 h |

Cada estação começa na lua nova e tem a cheia no dia 14; a semana 0 é a da
lua nova, a 1 a do quarto crescente, a 2 a da cheia e a 3 a do minguante. A
noite guarda a proporção de antes (sai da declinação solar, 10 a 14 h de
24): ~2,7 min no verão, ~3,2 nos equinócios e ~3,8 no inverno, sem degrau
na virada do mês. Fenologia (flor, fruto, cogumelo, desfolha, serapilheira
por estação) segue a fração do ano e encurtou junto. O jogo novo começa no
dia 9 da primavera às 9 h (`inicio`), depois da brotação. O cartão do HUD
mostra hora · estação, a data ("dia 10 · sem. 2", contando a partir de 1,
`rotuloData`) e a fase da lua (operador, 2026-12-14).

**Virada suave** (B7/B8; operador, 2026-12-14): a temperatura base é a da
estação (18, 27, 14 e 1 °C), mas nos primeiros 7 dias de cada uma
(`dias_de_virada`, `pesoDaVirada`) ela sai da base da estação anterior e
chega à da atual em smoothstep; do dia 7 ao fim da estação vale a tabela.
A paleta das copas (cor, mistura, queda da copa sem T3, brilho) segue a
mesma semana (`paletaDoAno`): a copa amarela no começo do outono e brota no
começo da primavera. A rampa acaba antes do dia 9, então o jogo novo é o
mesmo; a desfolha da T3 (`desfolhaGradual`) não mudou. A grama e o chão
viram na mesma semana (AC10): `EstadoTempo.posicaoEstacao` (`estacao − 1 +
peso da virada`) vai ao `chao_view` (tinta `uTinta`) e ao `grama_view`
(paleta `uGramaA/B`, matiz e secura da beira), e `misturaDeEstacao` dá a
estação anterior, a atual e o peso; tudo por uniform, sem passe nem textura
nova, e só reescrito quando a rampa anda 1/512. A flor da grama segue a
estação que começou (abre no 1º dia da primavera, como antes). O teste
`virada_grama_chao` prova que é contínua e na mesma fase das copas. Ver a
virada: ⚙ › TELEPORTE › MOMENTOS › **VIRADA DA ESTAÇÃO** (pula
ao meio da próxima virada, dia 3 às 12 h = 50 %; o acelerador do HUD mostra o
resto, ~27 s a 100×), `?calib=1` **+1 dia** a partir do dia 28 do verão, ou
`tools/captura.sh --local --dia 59` (meio da virada verão → outono).

**Taxas no dia curto.** O que é efeito em tempo real foi dividido por 4 (o
dia encurtou ~3,73×), em horas ou segundos de jogo, para quase o mesmo ritmo
real de antes: acúmulo e degelo da neve no chão e nas copas, chuva que molha
o chão e a secagem, a aproximação da serapilheira, as meias-vidas da pisada
e das pegadas na lama, a rampa e o ruído do clima. O plano do clima tem 1 ou
2 segmentos de 10 a 24 h por dia (um estado dura ~2,7 a 6,4 min reais; eram
3–5 de 4–9 h). Em segundos reais e intocados: brisas, rajadas, frentes de
vento, água/poças/cheia (A7), folha molhada e fogo (a rebrota anda em dias
de jogo, do calendário: o capim volta em 3 dias ≈ 19 min).
[`clima.ts`](../../web/src/sim/clima.ts) escolhe estados e transições
contínuas, governados por [`clima.json`](../../dados/clima.json). A opção
**CLIMA: AUTO** permite forçar um estado para teste; não é um clima persistido.
O sol, a lua, as estrelas, a luz e a neblina são desenhados por
[`ceu_view.ts`](../../web/src/ceu_view.ts); a cena de nuvens usa
[`nuvens.ts`](../../web/src/nuvens.ts). Céu de dia,
cinzas das nuvens e névoa do cenário usam a paleta de
[`estilo.json`](../../dados/estilo.json); a sombra de nuvem fica azul-acinzentada
e a neblina do clima engrossa a névoa baixa ([arte](arte.md#o-visual-do-jogo));
de perto a névoa só fica mais leve, nunca mais grossa pelo ângulo da câmera.
O sol e a lua são UMA luz com sombra, cuja direção mistura os dois pelo peso
da lua. No crepúsculo com a lua do lado oposto ao sol, essa mistura passa pelo
zênite em ~5 s a 1×, e a sombra longa varria o chão (operador, 2026-12-16).
Agora a sombra some enquanto a luz está a mais de 1,5–8° do astro que domina
(`sombraNaTrocaDeLuminar`) e volta já na direção do novo astro; de dia e de
noite fechada nada muda ([teste](../../web/tests/sombra_troca_luminar.test.ts)).
No banhado, de madrugada e de manhã cedo, a névoa do pântano (R4,
[`pantano.ts`](../../web/src/sim/pantano.ts)) também a engrossa — mais
provável em clima úmido, só visual ([água](agua.md#pântano-completo-r4)).

A [`superficie.ts`](../../web/src/sim/superficie.ts) acompanha neve,
umidade, lama, serapilheira e pisadas; neve desacelera a criatura e aumenta
custo de sprint; no banhado (R4) o chão não seca e a lama tira 25% da marcha. [`relevo.ts`](../../web/src/sim/relevo.ts),
[`chao_view.ts`](../../web/src/chao_view.ts) e
[`neve_objetos.ts`](../../web/src/neve_objetos.ts) conectam regra e desenho.
[`folhagem.ts`](../../web/src/sim/folhagem.ts) e
[`folhagem_view.ts`](../../web/src/folhagem_view.ts) dão cor sazonal, umidade
e neve às copas. O clima também muda quem da microfauna e do cenário vivo
sai e quem aparece (R18c, [`sim/clima_fauna.ts`](../../web/src/sim/clima_fauna.ts);
a tabela em [criatura](criatura.md#comida-mínima-e-microfauna-e3d)).
[`particulas_view.ts`](../../web/src/particulas_view.ts)
desenha chuva, neve e folhas. As folhas caem das copas da janela até o chão da
árvore ([`folhas_queda.ts`](../../web/src/sim/folhas_queda.ts)): no outono são
muitas, na primavera pétalas claras em menor número, no verão poucas verdes e no
inverno nenhuma; na troca de janela só muda de árvore a folha cuja árvore saiu ou
que sobra na divisão. **Partículas estão sempre ligadas** no jogo,
sem botão de modo. A classe interna de autoqualidade permanece no módulo,
mas o modo da partida é `ligado`.

### Painel de calibração (`?calib=1`, item 5)

Para calibrar no aparelho: `?calib=1` no link (ou `galapago-calib` = `1` no
`localStorage`) abre, embaixo à direita, o painel
[`calibracao_view.ts`](../../web/src/calibracao_view.ts) com o texto de
[`sim/calibracao.ts`](../../web/src/sim/calibracao.ts): dia, estação,
semana, hora, sol, lua, nascer/pôr, noite em minutos reais, clima (plano ou
forçado), temperatura, canais (nuvem, chuva, neve, vento, névoa) e o chão
sob o animal (neve, úmido, lama) e a neve na copa. Botões: **+1 h**,
**+6 h**, **+1 dia**, **+1 semana**, **estação ▸** (mesmo dia e hora na
próxima) e **clima ▸** (o clima forçado sem mexer no relógio, ao contrário
do botão CLIMA das opções). Tocar no título recolhe. Atualiza a cada ~0,4 s.

### Pingos de chuva (A7e)

Pedido do operador (2026-12-13): a chuva e sobretudo a tempestade eram ralas
demais para a água que acumulam. Cada pingo agora é uma **fita virada para a
câmera** (antes, linha de 1 px, que some na tela densa do celular), com a
largura em px de CSS (`largura` [1,2; 2,4], × a densidade de pixels do
perfil), comprimento variado por pingo (±25%), miolo cheio e beira macia, a
cabeça mais viva que o rastro. A quantidade cresce com
`intensidade^expoente` (1,15) até `max` (3200; era 700 × intensidade): garoa
~450 pingos, chuva ~1700, tempestade ~3200 (antes ~400 e ~700). Perfis:
ALTA e MÉDIA desenham tudo; BAIXA, 40% (a tempestade da BAIXA ainda passa a
da ALTA de antes). Números em [`particulas.json`](../../dados/particulas.json)
(seção `chuva`); [testes](../../web/tests/particulas.test.ts). Capturas por
software (semente 42) antes/depois nos três perfis. Não verificado: o FPS no
aparelho.

## Vento e fogo

[`vento.ts`](../../web/src/sim/vento.ts) calcula brisa, frentes, rajadas e
fontes locais com semente; [`vento.json`](../../dados/vento.json) tem
intensidades e tempos. O mesmo vento influencia folhagem, nuvens, partículas
e propagação do fogo. O bote gera uma rajada radial **só com a habilidade
VENTO ligada nas opções**; as fontes locais (`adicionarFonte`) só entram no
campo da CPU, e o que a tela mostra é o **sopro** do bote
([`sopro.ts`](../../web/src/sim/sopro.ts), B38: onda radial a partir da
linha do bote no uniforme `uSopro`, que todo material de vento lê; ver o
[guia da criatura](criatura.md#toque-marca-e-habilidades-e2b)). Materiais visuais balançam a copa; o campo da
simulação é quem determina a força para regras ecológicas. A grama e as
plantas da beira (junco, ciperácea, capim alto, arbustos) balançam por porte
— só quando passa um sopro de brisa ou uma rajada; fora disso ficam quase
paradas — e abrem quando o
animal passa ([V1](agua.md#vento-e-passagem-na-vegetação-alta-v1-lote-l8-b16));
a taboa, a samambaia e as plantas do sub-bosque também
([L13](flora.md#vento-e-passagem-na-taboa-samambaia-e-sub-bosque-l13-b24)).
As bandas de rajada nascem atrás do animal (`Vento.centro`) e atravessam a
grama, as mesmas que empurram as árvores, a cada 20–34 s; entre elas só
brisas espaçadas no tempo e no espaço passam pela vegetação
([V2](agua.md#brisa-visível-e-rajada-na-grama-v2),
[V2b](agua.md#brisas-espaçadas-e-rajada-rara-v2b)); no
[V3](agua.md#brisa-mais-forte-e-grama-baixa-abrindo-como-a-alta-v3) a brisa
ficou um pouco mais forte nas plantas pequenas, a grama baixa passou a abrir
na passagem como a alta e o vento forte (frente, tempestade) balança o campo
em ondas que correm no rumo do vento, em camadas, nunca em uníssono.
As copas e os troncos seguem o vento rígido de antes.

**Vento forte do clima** (item 5, operador: tempestade e ventania fracas
demais): o multiplicador do clima só escalava a brisa de fundo (~0,2), então
a tempestade (2,2) ficava em ~0,45 de força de fundo — abaixo da faixa do
vento forte (0,8–2,0) — e só os pulsos de 6 s a cada 57 s chegavam lá. Agora
a parte do multiplicador acima do limiar também SOMA à força de fundo
(`clima_forte` em [`vento.json`](../../dados/vento.json)). O multiplicador
chega com o ruído lento do clima (±15%), então a chuva (1,0) vai a 1,15; o
limiar é 1,15 e o ganho 1,15 (B15), o que deixa a tempestade com ~1,2 a
mais e a ventania com ~1,0; limpo, nublado, neblina e chuva nunca somam. A força maior entra nas ondas do V3 da vegetação, nas copas e
troncos e na inclinação da chuva e das partículas.

### Vento visível (AC12)

Pedido do operador (2026-12-17): o vento forte explícito na tela, só no
**sopro do bote** e nas **rajadas fortes**; a brisa calma fica limpa.
[`sim/vento_visivel.ts`](../../web/src/sim/vento_visivel.ts) (lógica pura,
semente fixa) e [`vento_visivel_view.ts`](../../web/src/vento_visivel_view.ts)
(desenho):

- **Limiar**: a rajada no ponto, na escala das bandas da grama (`rajadaEm`,
  já × o fator do clima), + 0,6 × a parte forte do fundo; o efeito começa
  em **0,7** e fica inteiro em 1,1. A rajada do dia limpo chega a ~0,63 e
  nunca passa; na chuva só as mais fortes (~0,8) acendem de leve; na
  tempestade e na ventania toda rajada acende, e entre elas fica limpo. O
  sopro conta pelo empurrão dele (0,15 a 0,9).
- **Linhas de vento**: traços brancos em véu (estilo no R13b, abaixo), de
  1,6 a 2,8 m, que correm no rumo do vento (no sopro, para fora da linha do bote,
  junto da crista) e somem em 0,45–0,85 s. **B50d** (TG2, 2026-12-18: "hoje
  serpenteiam"): a trilha é **reta** com uma curva leve e constante
  (`LINHA_CURVA`, ±0,008/m: ≤ ~0,2 m num traço de 5 m) e uma espiral mínima
  em volta do eixo (`LINHA_ESPIRAL_RAIO` 1,2–3,5 cm; era um seno de lado de
  16–34 cm); a partir de 45 % da vida a fita **alarga** até 2,8× e o alfa se
  espalha nela (`difusaoDaLinha`, o módulo do lado no atributo `ladoAlfa`):
  some difusa, como um véu. Na água viram **cristas**: arcos
  curtos deitados na lâmina, de través ao vento, que andam devagar a favor
  dele (a ondulação).
- **Partículas** (pixels quadrados, como as gotículas): **folha** onde há
  copa, mata ou campo, na cor da estação (verde-claro na primavera, verde
  no verão, alaranjada no outono, parda no inverno, na mesma rampa da
  virada, `corDaFolha`); **poeira** só da terra dominante (margem, leito
  seco, fundo de cratera), sem grama, umidade nem neve (`tipoDoChao`);
  **microgotículas** respingando onde passa sobre a água.
- **Folhas do sopro do pulo** (R13, operador 2026-12-17: "vêm do chão e
  sobem rolando, indo para a frente"): onde o sopro passa sobre planta, a
  folha nasce **parada, rente ao chão** (1–4 cm), no rumo do pulo (com 0,35
  do rumo para fora da linha e espalhada de lado), e segue o redemoinho
  abaixo. No desenho é um retângulo de 0,11–0,15 m que gira devagar no
  plano e achata e abre com o giro, com o verso mais escuro (atributo
  `forma` do mesmo `Points`, sem chamada nova). A folha da rajada não muda.
  Todos os números em [`dados/vento_visivel.json`](../../dados/vento_visivel.json).
- **Redemoinho e véu** (R13b, operador 2026-12-17, sobre a 0.1.112: "o
  vento vem de baixo e levanta; a resistência faz a folha subir e torcer de
  volta para trás, como num redemoinho"; é o padrão): a folha do sopro faz um
  **laço** (`trajetoDoRedemoinho`, uma trocoide). O rolo tem eixo horizontal,
  de lado para o pulo, e raio de 0,26–0,42 m. O centro dele avança 0,6–1,1 m
  no rumo do pulo em uma volta, como uma onda. A folha parte parada do pé do
  rolo, sobe pela frente, passa por cima **andando para trás** (2π·raio >
  deriva), desce atrás e pousa à frente de onde subiu, em 85 % da vida
  (1,7–2,3 s). Gira 1,6 rad por radiano do rolo, no mesmo sentido. As
  **linhas** viram um véu: fita de 4,5 px de CSS com a borda sumindo suave
  (perfil `smoothstep` de lado a lado no fragmento, `uSuave`) e 0,2 de
  opacidade no miolo da cabeça. O pool, a malha única e os vértices são os
  mesmos; só preenche mais pixels, e fracos. Números em `linhas_r13b` e
  `folha_redemoinho`; teste em
  [`r13b_redemoinho.test.ts`](../../web/tests/r13b_redemoinho.test.ts).
- **Custo**: orçamento fixo (pool) de 40 traços (R13; eram 28) × 8 pontos e 160
  partículas (metade na BAIXA); duas chamadas de desenho (uma malha de
  fitas abertas na tela e um `Points`), escondidas quando nada vive; nada
  de passe de tela. A CPU (nascer + encher os buffers com o pool cheio) mede
  ~0,011 ms por quadro no Node (R13: ~0,018 ms com 40 traços, contra
  ~0,016 com 28 na mesma máquina; as duas chamadas seguem duas); o chão só é consultado para o candidato que
  o vento já aceitou (na calmaria, nunca).
- **Testar** (fixo desde o R19, sem botão): ⚙ › TELEPORTE › MOMENTOS ›
  **RAJADA FORTE AGORA** (uma banda de força 1,05 nasce 9 m atrás
  do animal no rumo do vento; no dia limpo sai ~1,2, acima do limiar),
  **SOPRO DO PULO AGORA** (R13: o sopro de um pulo de 2,5 m para a frente do
  olhar, sem pular; testes em
  [`r13_vento_pulo.test.ts`](../../web/tests/r13_vento_pulo.test.ts)); o
  sopro do bote fica em 1× (o botão SOPRO DO BOTE, 1×/2×/DESLIGADO, saiu
  no T1b com a escolha do teste guiado do T1). As cortinas do salgueiro
  também pendulam sempre ([flora](flora.md#árvore-em-duas-metades-e-salgueiro-cheio-t2b)).
  Testes em [`ac12_vento_visivel.test.ts`](../../web/tests/ac12_vento_visivel.test.ts).

### Folha molhada e fogo

**Brilho molhado e noite** (item 5): o especular da folha molhada usa
`luzBrilho` do [`ceu_view`](../../web/src/ceu_view.ts) — só o luminar no
céu, na proporção da força dele e apagado pelo céu fechado e pela chuva —
em vez de `luzCena`, que tem piso de 25% da luz do meio-dia e salpicava as
copas de cinza-claro à noite, na chuva e na tempestade
([antes/depois](../estudos/item5/noite_antes_depois.jpg)).

[`fogo.ts`](../../web/src/sim/fogo.ts) propaga por combustível, umidade e
vento, apaga em água/chuva, varia com as estações; os parâmetros vivem em
[`fogo.json`](../../dados/fogo.json). O
[`fogo_janela.ts`](../../web/src/sim/fogo_janela.ts) adapta as células à
janela, terreno e edições de relevo; a grade é refeita a cada troca de
janela, no mesmo quadro, por isso a ficha de cada combinação (bioma,
espécie, sub-bosque) é montada uma vez só (~2 ms, antes ~100 ms e um tranco
a cada 16 células andadas). [`fogo_view.ts`](../../web/src/fogo_view.ts)
desenha as chamas e o estado da flora que queima; cada malha guarda o que o
fogo já escreveu nela e só volta a subir à GPU (o que também invalida o cache
da sombra) quando uma célula muda. Corrida deixa rastro ígneo só com **habilidades de teste**;
raio da tempestade seca continua um evento ambiental, não é habilidade.
Fogo ainda não é persistido nem altera fauna; fumaça, área queimada durável
e combustíveis próprios das árvores F1 estão no
[conceito](../conceito/nucleo.md#cenário-destrutível).
