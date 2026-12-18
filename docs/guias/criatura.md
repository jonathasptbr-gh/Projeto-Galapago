# Criatura — entrada e corpo existentes

A criatura visível é o [Lobo.glb](../../web/public/models/Lobo.glb), ator
provisório. O [corpo](../../web/src/sim/corpo.ts) decide caminho, movimento,
colisão, saltos, energia, autonomia e ações; os clipes do modelo são apenas
apresentação em [`main.ts`](../../web/src/main.ts). Vida, fome, sede, sono e
morte existem em versão crua, na barra unificada
([sobrevivência](#sobrevivência-e1)); o resto do núcleo entra no
esqueleto ([conceito](../conceito/nucleo.md#esqueleto-jogável)).

## Gestos e ações

- Um dedo arrasta para desenhar uma rota viva no chão. A
  [`Gestos`](../../web/src/sim/gestos.ts) classifica eventos; a
  [`trajetoria.ts`](../../web/src/sim/trajetoria.ts) simplifica pontos, e
  [`corpo.ts`](../../web/src/sim/corpo.ts) acompanha/contorna objetos, água e
  desníveis ([contato e pulo automático](#contato-e-pulo-automático-r7)). Caminho curto anda; longo trota; após a rota há inércia e,
  após descanso, autonomia. Na lama cada pata do modelo deixa a marca onde
  pousa: os ossos dos pés são lidos depois do clipe
  ([água](agua.md#pegadas-na-lama-p1)); nadando (água acima de `PROF_NADO`)
  a pata não marca o leito. A regra vale para qualquer animal.
  O clipe de marcha anda no ritmo da velocidade real do corpo (passo ~1,6×,
  galope ~1,7× na velocidade de jogo) e a pata no apoio fica presa no chão,
  com a perna dobrando até ela (L17,
  [água](agua.md#pegadas-na-lama-p1)); a velocidade de jogo não mudou. O terreno freia a marcha: neve funda −35%, lama
  do banhado −25% ([água](agua.md#pântano-completo-r4)) e, na água, o vau.
- **Toque, marca e habilidades (E2b):** o toque só vale num alvo válido e
  **marca**; com um inimigo marcado, o toque fora de tocável **atira** (tiro
  carregado, só no alvo marcado); andar é só pelo traço. Dois toques: **bote**;
  o pouso, manual ou automático, segue a regra do relevo (até `puloSobe`
  acima da decolagem, nunca na falésia) e, fora dela, recua pela linha do
  salto até o pouso válido. Segurar com rota: sprint; segurar parado:
  cratera (o escavar saiu do gesto). Ver [abaixo](#toque-marca-e-habilidades-e2b). Pinça controla zoom (altura
  ortográfica de 6 a 18,75, partida na máxima; o pitch segue a reta de
  `pitchDaAltura`, ≈ −50,8° longe — faixa do operador em
  2026-12-15, antes 8 a 25 com partida em 18,75). **Vista íntima**
  (operador, 2026-12-16): o pitch é uma reta da altura 18,75 (≈ −50,8°, o de
  partida de sempre) à 6 (−23°; era −32,1° até a 0.1.45 e −26,1° na 0.1.46,
  que deitava só de 12 a 6, de repente no meio), ≈ 2,2° por unidade de altura
  em toda a pinça. O quadro sobe também em reta com a pinça (`aproximacao`):
  0 na altura de partida, 0,4 da meia altura na 6, com o animal a 30 % da
  altura da tela a partir de baixo (terço de baixo): a vista passa por cima
  dele e mostra mais do que vem à frente (na 0.1.46–0.1.47 o deslocamento
  entrava só de 12 a 6). O deslocamento é do quadro (`top`/`bottom` da ortográfica),
  não da câmera: ela segue no raio do foco, então o cone de oclusão, o
  tilt-shift pela distância e o modo pixel ficam iguais; a sombra e o céu
  centram em `CameraRig.centroTela` (o centro da tela no plano do foco); a
  barra do topo (`#bar`, 84 px de toque desde o CAM1) gira a câmera.
  `pointercancel`/aba oculta cancelam o gesto inacabado, sem transformá-lo em
  tiro.
- **Dois dedos (CAM1, 2026-12-18):** em qualquer lugar da tela, além da
  barra. **Juntos** (o primeiro ainda não desenhava): o gesto de um dedo é
  anulado e os dois viram GIRO (o ponto do meio anda 12 px para o lado, mais
  do que a distância muda) ou PINÇA (a distância muda 24 px em dois eventos
  seguidos — um evento só pode ser o passo de um dedo arrastando junto);
  decidido, fica até um dedo sair (pinçar não gira, girar não dá zoom; a
  pinça parte da distância da decisão). **Um desenhando e o outro
  arrastando**: com o primeiro já desenhando, o segundo só gira e o caminho
  continua (os pontos já traçados ficam no mundo; os novos seguem a câmera
  girada). Um terceiro dedo não faz nada. O giro é o da barra: arraste
  lateral em px → `rotatePixels` (0,35°/px, mesma direção). Regra pura em
  [`sim/dois_dedos.ts`](../../web/src/sim/dois_dedos.ts), ligada no `main`;
  [teste](../../web/tests/cam1_dois_dedos.test.ts). Gestos que já existiam:
  um dedo (arrastar = caminho, toque = tiro, dois toques = pulo, segurar =
  correr/cavar), pinça de dois dedos (zoom), barra do topo (giro); no
  computador, botão direito (giro), roda (zoom) e WASD.
- **Sensibilidade do traço (2026-12-15):** slider em Opções > CONTROLE E
  CÂMERA, de 0,5× a 3× (padrão 1×, salvo em `galapago-sens-traco`). Multiplica
  o ganho por direção (`fatorSensibilidade`): com 2×, o mesmo arrasto de dedo
  rende o dobro de traço. O limite do passo (`LIMITE_PASSO_TRACO_PX`) cresce
  junto, para o arrasto rápido não ser descartado.
- **Teclado (computador, 2026-12-15):** W A S D andam direto, sem rota nem
  traço, relativos à câmera (W = fundo da tela; diagonais normalizadas);
  Espaço pula; Shift segurado andando é o sprint (parado não cava). A regra é
  [`sim/teclado.ts`](../../web/src/sim/teclado.ts) e passa pelo mesmo corpo
  (`Corpo.dirigir`): mesma velocidade, rampa, terreno, sprint, colisão; contra
  a parede escorrega; soltar freia na inércia de fim de rota. Começar a andar
  cancela a rota de toque. Sem contorno nem pulo automático (os colisores
  do [R7](#contato-e-pulo-automático-r7) valem). A escuta
  ([`teclado.ts`](../../web/src/teclado.ts)) ignora campos de texto e
  Ctrl/Alt/Meta e solta tudo no `blur`; `(pointer: fine)` + `(hover: hover)`
  marcam o computador (um toque de dedo desmarca) e mostram a linha TECLADO
  nas opções. No celular nada muda.
- **Mouse (computador, 2026-12-15):** botão direito segurado + arrastar gira
  a câmera pelo mesmo caminho da barra lateral (`rotatePixels`, 0,35°/px), e o
  W segue o yaw novo na hora; o menu de contexto do canvas fica bloqueado e o
  giro solta no `pointerup`, ao sair da janela e no `blur`. A roda dá zoom
  pelo caminho da pinça (`setHeight`, pitch junto): para frente aproxima,
  `deltaMode` normalizado e teto por evento, para mouse e touchpad renderem
  parecido. No canvas o mouse não faz gesto nenhum (nem rota, toque, duplo
  toque ou segurar; o esquerdo não age no jogo): no computador o andar é o
  WASD. HUD e painéis seguem clicáveis; dedo e caneta seguem iguais. Regras e escuta
  em [`mouse.ts`](../../web/src/mouse.ts).
- [`comandos.ts`](../../web/src/sim/comandos.ts),
  [`alvos.ts`](../../web/src/sim/alvos.ts),
  [`gestos.json`](../../dados/gestos.json) e
  [`acoes.json`](../../dados/acoes.json) contêm parâmetros de gestos,
  velocidades, cargas, sprint, batida e reações. `alvos.ts` aceita objetos e
  alvos reativos genéricos; **não** pressupõe inimigo no mundo. Objeto do mapa
  (árvore, tronco, ponto de interesse) nunca é alvo: não recebe batida na
  travessia, mira nem golpe no fim da rota; a árvore é só obstáculo e o toque
  nela leva ao chão sob o dedo (B34). Só o alvo reativo (que tem `empurrar`)
  reage; no jogo de hoje a lista de reativos está vazia.
- O pontilhado do caminho e o marcador do destino ([`path_view.ts`](../../web/src/path_view.ts))
  são desenhados numa cena própria depois do passe final
  (`Pipeline.cenaPorCima`), sem profundidade: nada da cena os cobre, e a
  névoa e o tilt-shift não os borram. O contorno escuro fino nasce
  **desligado** (operador, 2026-12-17: o tom se lê sozinho). O por cima é
  fixo desde o R19; sem contorno desde o T1b (escolha do teste guiado do T1;
  o contorno saiu do código) (B33; capturas [antes](../estudos/caminho/antes.jpg)
  e [depois](../estudos/caminho/depois.jpg)).
- O pontilhado começa **à frente do corpo** (pedido na 0.1.77;
  `inicioDoPontilhado`): no arco `tracoT` (sob o centro do lobo) mais
  `FOLGA_CORPO` (1) × o comprimento do corpo — o focinho fica ~meio corpo à
  frente do centro e o primeiro ponto, ~meio corpo além dele. O comprimento é
  o da caixa do modelo na nascença (`WolfActor.comprimento`, 1,32 u com a
  cauda) na escala de agora (`root.scale`, que as fases do E5 mudam com a
  SOBREVIVÊNCIA ligada). Perto do destino o último ponto também respeita a
  folga; o marcador fica.
- **Cor do caminho** ([`cor_caminho.ts`](../../web/src/cor_caminho.ts)):
  pontos, anel e diamante do destino num tom só, menos saturado que o ouro
  antigo (`#ffe066`), lido sem o contorno: o creme claro A `#f0e4c2`
  (`COR_CAMINHO`), escolhido no teste guiado do T1 e fixo no T1b (saíram o
  botão COR DO CAMINHO e os tons B `#c8bea6` e C `#d6bf78`). Capturas em
  [docs/estudos/caminho](../estudos/caminho/) (`cores_grama_*`,
  `cores_noite_*`, `cores_inverno_*`, `inicio_antes_depois`, `sem_contorno_*`).
- **CAMINHO: PONTILHADO / SÓ DESTINO** (⚙ › CONTROLE E CÂMERA, opção do
  jogador, padrão PONTILHADO, gravada em `galapago-caminho-so-destino`): em
  SÓ DESTINO o pontilhado não aparece nem enquanto o traço se forma nem
  depois; o anel e o diamante do destino seguem (`ESTILO_CAMINHO.soDestino`,
  lido a cada quadro pelo `PathView`).
- [`controls.ts`](../../web/src/controls.ts) cuida da câmera ortográfica,
  mola, pitch, zoom e barra de giro; oclusão da mata diante do corpo em
  [`oclusao_view.ts`](../../web/src/oclusao_view.ts). CÂMERA AUTO e PULO AUTO
  são opções separadas.

## Painel de opções (⚙)

O ⚙ do cartão do topo abre o painel no topo da tela, centrado, dentro das
áreas seguras e da altura visível (`dvh`/`innerHeight`); se o conteúdo passa
da altura, a lista rola por dentro, sem rolar o jogo. A versão fica no título
(**OPÇÕES · VERSÃO 0.S.P**, e **ATUALIZAR PARA …** logo abaixo quando houver).
O resto vem em seis categorias recolhíveis (`<details>`, cabeçalho de 44 px
com seta), **sempre fechadas** ao abrir o painel, também ao reabrir na mesma
partida (nada lembra quais estavam abertas; operador, 2026-12-16); abrir uma
não fecha as outras:

| categoria | botões |
|---|---|
| IMAGEM E DESEMPENHO | MODO: NATURAL / ARTÍSTICO (EM CONSTRUÇÃO) ([web](web.md#modo-natural-e-artístico)) |
| CONTROLE E CÂMERA | CÂMERA AUTO, PULO AUTO, CAMINHO: PONTILHADO / SÓ DESTINO, seletor de HABILIDADES (FOGO · TIRO, CRATERA · SEGURAR PARADO, ÁGUA · CORRER, VENTO · BOTE) |
| SOBREVIVÊNCIA | SOBREVIVÊNCIA (OFF por padrão), DIETA, RELÓGIO DE TESTE, REPOR FOME, SEDE E SONO (TESTE), CHAMAR PREDADOR E PRESA (TESTE), PREDADOR PERTO (TESTE), CARNÍVORO PERTO e HERBÍVORO PERTO (TESTE), MOTIVO (TESTE) ([E4b-1](#caçadores-e4b-1)), OFERECER COMIDA, ESCONDER PERTO DO CARNÍVORO, TERRENO, INTIMIDAR e TRATO PELA DIETA (TESTE) ([E4b-2](#saídas-além-de-fugir-e-lutar-e4b-2)), os testes dos frutos (E3c), MICROFAUNA EM VOLTA (TESTE), CONTADOR DO QUE COMEU |
| TEMPO E CLIMA | ACELERADOR, CLIMA |
| MUNDO E SAVE | SEMENTE / TROCAR SEMENTE; RELEVO EDITADO / APAGAR EDIÇÕES |
| TELEPORTE | LUGARES e MOMENTOS: os botões que levam a um ponto ou disparam um momento ([web](web.md#teleporte)) |
| MEDIÇÃO E TESTES | PAINEL DEBUG, ESPERAR GPU, TESTE DE GPU, GRAVAR DADOS, COPIAR REGISTRO; TESTES DA VERSÃO ([web](web.md#testes-da-versão)); SOMBRA (TESTE) |

Fecha pelo ✕, pelo ⚙, por Esc ou **tocando fora do painel**: enquanto ele
está aberto, um fundo (`#configFundo`) cobre o jogo e engole o toque inteiro
(do dedo descer até o `click` que vem depois de soltar), então o toque que fecha não manda o lobo andar nem
mexe a câmera. Comportamento em
[`painel_opcoes.ts`](../../web/src/painel_opcoes.ts).

## Opções de teste

O **seletor de HABILIDADES** (E2b) substitui o antigo HABILIDADES DE TESTE:
quatro chaves, **desligadas por padrão**, cada uma em `galapago-hab-<nome>`
([abaixo](#toque-marca-e-habilidades-e2b)). A habilidade desligada não
desliga clima natural, raios ou os próprios sistemas de mundo. **CLIMA: AUTO** fica nas opções como comando
de forçar estado para examinar a cena, não por essa chave. O menu não tem
botões de gerar cratera/aterro; mantém **APAGAR EDIÇÕES**. Partículas ficam
sempre ligadas. Em **MEDIÇÃO E TESTES**, **PAINEL DEBUG** abre o painel de números
(o mesmo do `?debug=1`, com a linha `fases` das 4 mais caras) e **ESPERAR
GPU** inclui o desenho na medição; os dois persistem. **TESTE DE GPU** roda
~1 min com o jogo parado e mostra quanto cada etapa do desenho custa (tabela
e frases "a sombra custa X ms de Y"); tocar de novo cancela, e fechar o
painel, tocar outra opção ou sair do app também — o jogo volta como estava
([web](web.md#teste-de-gpu)). **GRAVAR DADOS** /
**COPIAR REGISTRO** levam o registro detalhado de desempenho ([web](web.md)).
Em **SOMBRA (TESTE)**, **SOMBRA NA GRADE** e **SOMBRA GUARDADA** (OFF → 0,5
px → 1 px) ligam e desligam as otimizações L3.4 e L3.5 da sombra, ligadas por
padrão desde 2026-12-15 ([web](web.md)); a escolha persiste. O cartão do topo mostra o fps real e, embaixo, o `potencial`
(quantos quadros caberiam sem o teto da tela, ver [web](web.md)). A HUD e os botões vivem em
[`index.html`](../../web/index.html) / [`hud.ts`](../../web/src/hud.ts).

## Sobrevivência (E1)

Primeiro item do esqueleto (E1, 2026-12-16), refeito como **barra
unificada** pelo conceito polido no **E1b** (2026-12-17; [conceito](../conceito/nucleo.md#necessidades-e-barra-unificada)).
Regra pura em [`sim/necessidades.ts`](../../web/src/sim/necessidades.ts);
tela e opção em [`sobrevivencia.ts`](../../web/src/sobrevivencia.ts);
números provisórios no bloco `barra` de
[`necessidades.json`](../../dados/necessidades.json).

- **SOBREVIVÊNCIA começa DESLIGADA** (operador, 2026-12-17; salvo em
  `galapago-sobrevivencia`, só `1` liga). Desligada, o jogo é o de antes:
  sem barra, nada cai, ninguém morre, a estamina antiga do sprint volta (a
  barra fina da base) e o lobo tem o tamanho normal. As necessidades não
  ficam no save: recarregar a página as enche de novo.
- **A barra é uma só, no topo, minimalista (R9; no topo desde o R15):** cores sólidas, sem
  margem, sem texto nem número ([`sim/barra.ts`](../../web/src/sim/barra.ts)
  é a geometria). A **vida é uma faixa vermelha grossa** (`#d62828`, 16 px)
  sobre a **sombra do máximo** (escura, sempre a largura inteira); **por
  dentro dela** corre a **linha fome | sede | sono** (8 px), três terços da
  vida, só em cor: fome **amarelo** `#ffc61a`, sede **azul** `#1e9bff`, sono
  **lilás** `#c38cff`, o vazio do trecho vinho-escuro `#3a0a0a`. **Ícones só
  no alerta:** abaixo de 25 % da caixa o ícone do trecho (🍖 💧 💤) pisca
  sobre ele; zerado, pisca mais rápido. **Vida ferida:** a faixa encurta e o
  pedaço perdido fica em tom claro (`#ffb4a8`) por 0,6 s e some em ~0,8 s.
  **Estados** (❄️ frio, ☀️ calor, 🔥 queimadura, ☠️ envenenado): um ícone
  pequeno por estado, à esquerda da ponta da vida, pulsando.
- **Barra física (R12, o padrão):** a mesma barra com corpo. A vida é uma
  **cápsula** de 18 px (raio 9) e a linha fome | sede | sono corre **dentro**
  dela, com **margem de 4 px em cima e embaixo e 5 px nas pontas** (no
  máximo 15 % da largura da vida, para a vida curta); linha e trechos têm
  raio concêntrico de 5 px e 2 px de vão entre si (bloco `barra.fisica`,
  geometria em `formaFisica`). **Sombreamento** discreto, só CSS: gradiente
  vertical (claro em cima, escuro embaixo) no corpo, no rastro e no cheio de
  cada trecho, brilho de 1 px no topo, a pista da linha afundada (sombra
  interna) e sombra externa de 1–2 px. **Símbolos** de formas básicas em
  SVG, na cor sólida do trecho (`SIMBOLOS` em `sim/barra`): fome
  **círculo**, sede **gota**, sono **meia-lua**; frio **floco de 3 traços**
  (azul-gelo), calor **círculo com 8 raios** (laranja), queimadura
  **triângulo** (laranja-fogo), envenenado **X** (verde). Os emojis ficam só
  na R9 e na ANTIGA. **BARRA: FÍSICA → R9 → ANTIGA** (⚙ › SOBREVIVÊNCIA,
  salvo em `galapago-barra-estilo`; a escolha antiga de
  `galapago-barra-antiga` é respeitada) compara as três.
- **No topo e no tom do bioma (R15):** a barra fica no **topo da tela**, à
  direita do cartão (marca, versão e ⚙), abaixo da área segura (câmera
  furada do S24) e recuada da lateral segura na paisagem; a fase e o aviso
  ficam logo embaixo dela (bloco `barra.topo`, `lugarNoTopo`). As cores
  ficam as mesmas, mas o **tom** segue o bioma onde ela está
  (`biomaNoPonto`, lido a cada 0,5 s em [`barra_tom.ts`](../../web/src/barra_tom.ts)):
  saturação × 0,62–0,82, brilho × 0,86–0,97 e o matiz puxado de leve para
  a cor do lugar (grama, mata, lama, areia, água; a montanha só esmaece),
  **no máximo 8°**; contraste ≥ 3 contra a pista escura, para o cheio e o
  alerta piscando; a troca assenta em ~2 s (bloco `barra.tom`, `tonar` e
  `passoTom` em `sim/barra`). **TOM DA BARRA: BIOMA / ORIGINAL** (⚙ ›
  SOBREVIVÊNCIA, salvo em `galapago-barra-tom`) volta às cores do R12. A
  ANTIGA também vai para o topo (os estados dela, embaixo da caixa), sem tom. Ligada, a barra da estamina some:
  **não há estamina separada**, os três trechos são a energia.
- **Receitas** (por dia de jogo de 386 s reais; o pulo e as habilidades por
  vez): **sede = movimento** (parado 0,15, andando 0,4, trote 0,55, sprint
  2,4, nado 0,9; **bote 0,04**, pulo automático 0,015); **fome =
  habilidades** (cratera e vento 0,04, fogo do tiro 0,03, água da corrida
  0,015 por segundo; andar puxa só um pouco, 0,25 por dia); **sono = estar acordada** (0,35 por dia) **e cada comando** do
  jogador (0,003 por gesto; soltar o segurar não conta). Andando sem beber,
  a sede zera em 2,5 dias (≈ 16 min); parada, o sono em ≈ 18 min.
- **Trecho zerado** tira a vida inteira em meio dia de jogo (somam), anula a
  regeneração e bloqueia: **fome** — as habilidades não saem (nem
  gastam; o tiro não sai); **sede** — não corre (o sprint para na hora) nem dá o bote, e andar
  sai a 0,6× (ação fraca); **sono** — ela **apaga**: deita onde está, ignora
  traço e toques (APAGOU DE SONO, APAGADA na linha) e **só acorda sozinha
  com o sono cheio** (até a caixa); **tocar nela a acorda a partir de 25 %**
  do sono (antes disso, EXAUSTA: AINDA NÃO ACORDA). **E3b:** antes de apagar ela procura copa cheia
  (≥ 60 %) até 12 m e anda até lá sozinha (EXAUSTA: PROCURA ABRIGO); sem
  copa, ou se não chega em 8 s reais, apaga onde está.
- **Regeneração passiva:** sem trecho zerado, a vida volta inteira em 1 dia
  com os três cheios, mais devagar quanto mais vazios (vale a média). Frio,
  calor, queimadura e envenenado **não cortam** a regeneração (só tiram o
  seu dano baixo); só um trecho zerado a anula.
- **Gasto absoluto:** cada ação gasta sempre a mesma quantidade; com a
  caixa ferida os trechos são menores e esvaziam antes.
- **A caixa ferida aperta a linha:** nenhum trecho passa da vida (ferida a
  60 %, comer, beber, dormir e REPOR só enchem até 60 %).
- **Ícones de estado** (❄️ frio, ☀️ calor, 🔥 queimadura, ☠️ envenenado do E3b): dano baixo
  e constante; o frio gasta também fome e o calor, sede (E3, abaixo). Estar
  no fogo acende a queimadura por 4 s reais (0,03 da vida por segundo; ficar
  no fogo mata em ≈ 35 s, "QUEIMADO").
- **Morte:** vida zero escurece a tela com a causa ("MORREU DE SEDE") por
  3 s; as edições do relevo são gravadas e o jogo recarrega na mesma semente
  sem o canto da janela, isto é, na origem da semente
  (`urlDoRecomeco`), como bola de pelo (E5). O recomeço volta o calendário
  ao dia 9 da primavera.
- **Relógio:** as necessidades andam no tempo **real**, não no ACELERADOR
  do calendário (que serve para ver estações). **RELÓGIO DE TESTE** (1× →
  10× → 60×, salvo em `galapago-relogio-teste`) acelera só a sobrevivência:
  a 60× a sede zera em ≈ 16 s. **REPOR (TESTE)** enche os três trechos até a
  caixa e apaga a queimadura. Testes da barra (R9): **FERIR A VIDA EM 30 %**
  (o rastro e a sombra; não mata), **ZERAR TRECHO: FOME → SEDE → SONO** (um
  por toque: o ícone piscando; o sono zerado a apaga, para testar o acordar
  pelo toque), **ESTADO (TESTE): OFF → FRIO → CALOR → QUEIMADURA →
  ENVENENADO → TODOS** (força a temperatura, a queimadura ou o veneno de
  verdade: o ícone na ponta, o dano e o gasto; TODOS acende os quatro
  juntos) e **BARRA: FÍSICA / R9 / ANTIGA**.
- **Tamanho (B35):** o porte sai sempre da medida de nascença do lobo
  (`porteDoLobo`); desligar volta à escala normal. A chave antiga
  `galapago-bola-de-pelo` do E1 é apagada no boot.
- No corpo ([`sim/corpo.ts`](../../web/src/sim/corpo.ts)): `bloqueio`
  (`correr`, `pular`, `quieta`); no `main.ts`, cada gesto passa por
  `sobrevivencia.comando` e cada habilidade por
  `sobrevivencia.habilidade`. As receitas do E2b (bote, fogo do tiro, água
  da corrida) estão em [toque, marca e habilidades](#toque-marca-e-habilidades-e2b).
- O registro (COPIAR REGISTRO) traz `sobrevivencia` com os valores, os
  `icones` acesos, `apagada` e a `escala` do lobo.

## Toque, marca e habilidades (E2b)

Refaz o controle pelo [conceito](../conceito/nucleo.md#toque-marca-e-habilidades)
(2026-12-17). Regra pura em [`sim/marca.ts`](../../web/src/sim/marca.ts)
(toque, marca, seletor, destino do bote) e no
[`corpo`](../../web/src/sim/corpo.ts) (`marcaId`, bote, tiro, cratera);
números no bloco `pular.bote` de [`acoes.json`](../../dados/acoes.json) e
nas receitas `bote`, `fogo` e `agua` de
[`necessidades.json`](../../dados/necessidades.json). Testes em
[`e2b_controle.test.ts`](../../web/tests/e2b_controle.test.ts).

- **O toque marca, não anda.** Toque simples só vale num **tocável** (folga
  de 26 px ≈ 0,8 m do dedo): o **predador** e a **presa** do E4 (inimigos), a
  **comida** ao alcance (fruto maduro ou caído, planta de chão, cogumelo; com
  SOBREVIVÊNCIA) e o **próprio animal** (deita ou acorda: [E3b](#comer-beber-dormir-e-afinidade-e3b)). Toque no vazio não cria caminho nem solta água: **andar é só pelo
  traço**. O teclado (WASD) segue igual.
- **A marca é uma trava de mira** (anel vermelho no alvo, por cima de tudo):
  tocar de novo no marcado desmarca, tocar noutro troca; ela sai sozinha
  quando o alvo some (o bicho foi embora ou morreu, a comida foi comida) e,
  se não é bicho inimigo, também quando o alvo **sai da tela** (predador e
  presa seguem marcados fora dela). Vale com a SOBREVIVÊNCIA ligada ou
  desligada (desligada não há bicho nem comida marcável). O toque usa o que
  estava sob o dedo **ao soltar** (o toque só vira evento depois da janela
  do duplo, e o bicho anda nesse meio tempo). Comida marcada não
  leva tiro; com a afinidade alta ela vai até lá e come ([E3b](#comer-beber-dormir-e-afinidade-e3b)).
- **Tiro:** com um inimigo marcado, cada toque fora de tocável carrega e
  dispara nele, com **força e carga fixas** (`combate.tiro_carga_s`,
  0,5 s provisório; ela para enquanto carrega). Com **FOGO** ligado o
  projétil é laranja e **acende fogo** onde cai (pela regra do fogo: célula
  úmida ou sem combustível não pega), gastando fome 0,03; o acerto empurra o
  predador, que perde o rastro por 2,5 s (o dano é do E4b), e o fogo queima
  a presa. **Sem elemento** (FOGO desligado ou fome zerada) a mesma carga
  solta só um **rosnado**, sem projétil nem fome: o predador que persegue a
  até 6 m hesita (para) 1,5 s (`predador.raio_rosnado_m`,
  `pausa_rosnado_s` em `perigo.json`; o rosnado também pesa na [intimidação](#saídas-além-de-fugir-e-lutar-e4b-2) do E4b-2).
  Sem marca não há tiro.
- **Pulo = bote:** dois toques (ou Espaço) dão um impulso para cima e para
  frente, **parada também**: 3 m parada (antes o pulo parado não andava),
  × 1,5 correndo, × o pulo da fase (E5). **Com alvo marcado a até 1,5× o
  comprimento do bote, ela mira e cai no alvo**. **Andando pela rota (B36)**,
  ela mira o ponto do caminho no fim do alcance, contado ao longo da rota a
  partir de onde está, e salta em linha reta até ele (atalho, mesmo com
  curvas); o caminho acabando antes, o fim dele; no pouso a rota segue dali.
  Sem rota, pula reto na direção do teclado ou do olhar. No ar a rota espera; no
  pouso, se a célula não é andável, recua pela linha do salto. O pouso é um
  **esbarrão concentrado** (raio 20 px) com empurrão 40 (a batida é 26); o
  bote em cima da **presa** a pega e come. Gasta **sede 0,04** (≈ 6 s de
  sprint; o pulo automático do degrau, que não é bote, segue 0,015); com a
  sede zerada não sai. O número de dano (0,15, entre o esbarrão e a
  mordida) fica em `pular.bote.dano` para o E4b.
- **Bote sem quebrar o jogo (B37):** o voo do bote (de, até) e a decolagem
  do pulo são posições locais e entram no `Corpo.rebasear`: a troca de
  janela no meio do voo puxava o corpo de volta para a reta antiga (≈ 16
  células de teletransporte, e a câmera atrás, saindo do mapa). Proteção:
  `Corpo.passo` sai sempre com posição, altura, olhar e empurrão finitos
  (`_sanear`: posição inválida volta à última boa e cancela o bote; dt
  inválido vale 0), `destinoDoBote` nunca devolve ponto inválido e
  `CameraRig.elasticFollow` ignora alvo inválido e leva o foco direto ao
  alvo se ele ficou inválido ou a mais de 40 m (`FOCO_SALTO_M`). Testes em
  [`b36_b37_bote.test.ts`](../../web/tests/b36_b37_bote.test.ts).
- **Bote = vento:** com VENTO ligado o bote solta o anel de rajadas, agora a
  2,2 de força (2× um vendaval: VENTANIA multiplica o campo por 2, e a
  rajada base é 0,55); gasta fome 0,04. **B38:** esse anel (fontes do
  `Vento`) só mexia o campo da CPU (fogo, partículas); a grama, a flora e as
  copas leem só bandas, brisas e a força de fundo, então nada se mexia na
  tela. Agora o bote também solta o **sopro**
  ([`sim/sopro.ts`](../../web/src/sim/sopro.ts)): uma onda que sai da linha
  do bote (decolagem ao pouso) a 3,2 m/s, empurra para fora dela até 5,5 m,
  com um balanço de volta atrás da crista, e some em 1,7 s. Chega a todo
  material de vento por um uniforme (`uSopro`, dois `vec4`, no
  `GLSL_VENTO_PORTE`): a grama (cerda, cartão, flor) e a beira (junco,
  ciperácea, arbusto) dobram a ponta até 0,85 da altura, a taboa, a
  samambaia e o sub-bosque também, e a copa anda até 0,8 u com o tronco
  curvando junto (frutos e cortinas do salgueiro acompanham). Sem passe
  novo. Comparar: ⚙ › MEDIÇÃO E TESTES › TESTES DA VERSÃO › **SOPRO DO
  BOTE** (1× → 2× → DESLIGADO, que é o de antes). Testes em
  [`b38_sopro.test.ts`](../../web/tests/b38_sopro.test.ts); capturas em
  [`docs/estudos/bote/`](../estudos/bote/) (mesmo instante desenhado sem e
  com o sopro, em 0,35, 0,7 e 1,1 s, e a diferença: só a grama até 5,5 m
  muda; de cima, numa foto parada, a dobra é discreta).
  **B41** (operador, 2026-12-17: as árvores saltavam para o lado): a copa e o
  tronco (e os frutos, que seguem a copa) não seguem mais a crista, e sim
  uma **mola amortecida** que conta da chegada da crista à árvore
  (`soproNaCopa`/`soproCopa`, `SOPRO_ARVORE_*`: período 2,4 s,
  amortecimento 0,45, entrada 0,45 s): começa parada, chega ao pico ~0,5 s
  depois, volta devagar com um balanço de ~20 % do outro lado e assenta em
  ~3 s. Na copa entra também uma mola mais rápida, a das **folhas**
  (`soproFolhas`, período 1,1 s, pico em ~0,25 s, até 0,09 u × força): ela
  começa o movimento e a lenta pesa depois. As duas vão num deslocamento só,
  porque a copa é rígida (V3b: frutos e topo do tronco andam com ela); as
  folhas não se mexem cada uma por si. A causa do salto: a crista do B38 já
  nascia empurrando 30–60 % do pico nas árvores a 1–1,5 m da linha, no
  primeiro quadro; a mola parte sempre de zero. Força e alcance do B38 iguais; o uniforme vive
  até 4,6 s (`SOPRO_VIDA_ARVORE`) para a árvore voltar, e a grama segue
  sumindo em 1,7 s. Limite: um bote novo antes disso troca o sopro, e a
  árvore que ainda voltava recomeça do zero. Testes em
  [`b41_arvore_elastica.test.ts`](../../web/tests/b41_arvore_elastica.test.ts).
- **Segurar parado = cratera** à frente (3 células), com recarga de 0,8 s;
  gasta fome 0,04. O escavar antigo (descer à toca) saiu do gesto.
- **Correr = água:** correndo (sprint ou cauda) com ÁGUA ligada, no seco ela
  deixa um rastro de água (0,12 a cada 0,25 s) e **sobre a água corre por
  cima** (na lâmina, sem vau e sem nado); gasta fome 0,015 por segundo; a
  fome zerada corta. O fogo da corrida de antes saiu (o fogo é o tiro).
- **Seletor** em ⚙ › CONTROLE E CÂMERA: FOGO · TIRO, CRATERA · SEGURAR
  PARADO, ÁGUA · CORRER, VENTO · BOTE, **todas desligadas por padrão**
  (operador, 2026-12-17). Tudo desligado: o tiro é o rosnado, o bote sai sem
  vento e só gasta sede, segurar parado não abre cratera e correr não solta
  água.
- **Teste:** SOBREVIVÊNCIA › CHAMAR PREDADOR E PRESA (TESTE) faz os dois
  aparecerem no próximo quadro (com SOBREVIVÊNCIA ligada), para marcar,
  atirar e dar o bote sem esperar. **PREDADOR PERTO (TESTE)** (B43) troca o
  predador por um novo a 6 m dela (`perto_teste_m`), para testar a corrida.

## Comer, beber, dormir e afinidade (E3b)

Refaz o E2 e o sono do E3 pelo [conceito](../conceito/nucleo.md#comer-beber-e-dormir)
e põe a [afinidade mínima](../conceito/nucleo.md#afinidade-mínima)
(2026-12-17). Regra pura em [`sim/instinto.ts`](../../web/src/sim/instinto.ts)
(afinidade, recusas, instinto, ida, abrigo), em
[`sim/comer.ts`](../../web/src/sim/comer.ts) (sede da fruta, beber),
[`sim/frio_sono.ts`](../../web/src/sim/frio_sono.ts) (`podeDormirPorToque`)
e [`sim/necessidades.ts`](../../web/src/sim/necessidades.ts) (envenenado);
a ligação em [`sobrevivencia.ts`](../../web/src/sobrevivencia.ts). Números
nos blocos `instinto`, `afinidade`, `comer` e `barra` de
[`necessidades.json`](../../dados/necessidades.json). Testes em
[`e3b_comer_dormir.test.ts`](../../web/tests/e3b_comer_dormir.test.ts).
Só com SOBREVIVÊNCIA ligada.

- **Comer pela marca:** tocar no comível o marca (E2b). Com a **afinidade
  efetiva ≥ 0,55** ela vai sozinha até ele (para a ~0,7 m, do lado dela) e
  come; abaixo disso a marca fica e é o traço que a leva. Parada ao alcance,
  morde o marcado primeiro. **Sem marca e sem instinto, parar perto não come.**
- **Instinto de fome:** abaixo de 60 % de fome ele cresce de 0 a 1 (fome
  zerada). Ela enxerga comida de 4 m a 14 m conforme a força; a partir de
  0,2 vai sozinha ao comível mais perto que não recusa (FOME: VAI COMER) e
  come o que alcança. O traço que a **afasta** da comida (mais de 90°) é
  ignorado com chance igual à força (QUER COMER). A ida sozinha termina ao
  chegar ao alcance; sem chegar em 12 s (tronco, água), ou com a rota
  recusada, desiste e evita aquele ponto por 20 s. Traço do jogador, deitada
  ou apagada, ela não vai; saciada (≥ 98 %), também não.
- **Nutrição:** carne > fruta e verdura — a presa repõe 0,35 de fome, a maior
  fruta 0,15. A **fruta suculenta** repõe também sede (maçã e pera 0,05,
  cereja 0,03, frutas miúdas 0,01–0,02); verdura, cogumelo e castanha, não.
- **Beber automático:** parada na beira, bebe sozinha (antes de comer). Começa
  com a sede abaixo de 98 % e segue até encher (a sede que mal caiu não a
  prende na beira).
- **Tóxico (☠️ envenenado):** a mordida não repõe fome e acende o ícone por
  20 s reais: 0,006 da vida e 0,003 da sede por segundo (−12 % de vida por
  mordida); mordidas seguidas somam até 60 s, e o envenenado mata
  ("MORREU ENVENENADO"). Na primeira vez ela não sabe.
- **Recusa em graus:** cada vez que passa mal com uma espécie o grau sobe
  (AZEVINHO: FEZ MAL (RECUSA 2)). Sem marca ela nunca come o recusado, e o
  instinto o ignora; marcado, só obedece com a afinidade efetiva a partir de
  0,4 (grau 1), 0,65 (grau 2) ou 0,85 (grau 3 ou mais); senão RECUSA AZEVINHO.
  Mandar comer o recusado tira afinidade (0,08 se ela come, 0,02 se recusa).
  A recusa é da vida (a morte a zera).
- **Dormir pelo toque:** ver [Noite, sono e frio](#noite-sono-e-frio-e3). Sono
  zerado: procura copa (ver [Sobrevivência](#sobrevivência-e1)).
- **Afinidade (oculta, 0–1, começa em 0,5):** sobe 0,03 a cada necessidade
  atendida com o trecho abaixo de 50 % (uma vez por refeição, por vez que
  bebe e por toque de dormir) e 0,05 por dia de jogo andando junto; desce
  0,15 por dia e por trecho abaixo de 25 % (o que mais pesa), 0,002 por
  comando além de 12 em 10 s e ao mandar comer o recusado. O **sono
  controlado** (≥ 50 %) soma 0,15 enquanto dura (a efetiva). **Pesa em:**
  seguir a marca (≥ 0,55), obedecer o recusado (acima) e o traço: abaixo de
  0,45 ela **hesita** parada até 1,2 s antes de sair e às vezes (até 30 %
  dos traços) **larga a rota** no meio (LARGOU A ROTA); nunca trava.
- **Teste** em ⚙ › SOBREVIVÊNCIA: FOME A 20 % E SONO A 40 % (TESTE) (instinto
  e dormir pelo toque sem esperar) e AFINIDADE (TESTE): NORMAL → ALTA (0,9)
  → BAIXA (0,15), travada enquanto forçada; NORMAL devolve o valor de antes.
  O registro traz `afinidade`, `afinidadeEfetiva`, `recusas`, `instinto`,
  `instintoAlvo`, `ida`, `abrigo` e `venenoS`.

## Contato e pulo automático (R7)

Pelo [conceito](../conceito/mundo.md#árvores-caídas-contato-e-rio--conceito-fechado-2026-12-17)
(2026-12-17). Regra pura em [`sim/contato.ts`](../../web/src/sim/contato.ts)
(colisores, decisão, limites) e em [`corpo.ts`](../../web/src/sim/corpo.ts)
(contorno, deslize, pulo); números no bloco `contato` de
[acoes.json](../../dados/acoes.json). Testes em
[`r7_contato.test.ts`](../../web/tests/r7_contato.test.ts).

- **Colisores finos:** a árvore em pé é o círculo do tronco (0,3 m × o porte
  da árvore), não mais a célula inteira de 1 m; a **pedra** é um círculo com a
  altura dela e o **tronco caído** uma cápsula, os dois do plano da flora de
  cada chunk (`colisoresDaFlora`, no Worker e no caminho síncrono; o `main`
  os põe na `Mundo` a cada troca de janela). Antes, pedra e tronco caído
  eram só desenho. O escombro da cratera fica de fora.
- **A régua é o porte** (a escala da fase do E5), em metros × porte — adulto
  1, filhote 0,75, bola de pelo 0,5:

  | o quê | adulto | filhote | bola de pelo |
  |---|---|---|---|
  | pisa por cima (mais baixo que) | 0,12 | 0,09 | 0,06 |
  | **pulo automático** até (obstáculo e degrau que sobe) | **0,45** | 0,34 | 0,23 |
  | degrau que desce sozinha até | 0,9 | 0,68 | 0,45 |
  | contorna se a meia-largura vista do caminho é até | 0,35 | 0,26 | 0,18 |
  | meia-largura do corpo | 0,2 | 0,15 | 0,1 |

- **Contorna ou pula:** árvore e obstáculo estreito (pedra pequena, tronco
  visto de ponta) ela **contorna**; baixo e largo (tronco atravessado, pedra
  larga e baixa) ela **pula sozinha** — o arco do pulo, não o bote, sem a
  recarga nem o gasto do bote (gasta o `pulo`, sede 0,015), com a
  velocidade no ar que a leva ao pouso do outro lado; o caminho precisa
  seguir depois dele e o pouso estar livre. **Alto** (acima do pulo
  automático) ela contorna se der; senão para com a rota guardada, e o
  **bote** do jogador passa. O tronco caído antigo (~35 cm) é baixo para o
  adulto e o filhote e alto para a bola de pelo.
- **Degrau do relevo:** o mesmo pulo automático sobe a falésia de até 0,45 m
  (× porte) e desce até 0,9 m quando o caminho continua do outro lado;
  andando, ele alcança 1,5 m × porte (antes, a passo, o arco nem saía do
  lugar). Mais alto, só o bote. Eventos `pulo:auto` e `pulo:degrau` /
  `pulo:obstaculo:<tipo>`.
- **Ponte (B44b):** o tronco caído sobre água ou vala (a ponte do R6, ver
  [flora](flora.md)) vai marcado `ponte` no colisor (`marcarPontes`, no
  `main`). Se o traço **adere** a ele (`aderePonte`, em `dados/acoes.json` ›
  `contato`): corre a até **0,5 m** do eixo (`ponte_dist_m`) por **1,5 m**
  (`ponte_trecho_m`) do caminho à frente (lido até 3 m), ou segue no sentido
  do tronco até **35°** (`ponte_angulo_graus`) e chega a 0,5 m do eixo — o
  colisor não barra: ela **sobe** com o pulinho automático (`ponte:sobe`,
  `pulo:ponte`), anda com o centro a até 0,6 × o raio do eixo
  (`ponte_centro_fracao`; a água não conta), e **desce** andando na ponta ou,
  quando o traço sai do tronco no meio, com o pulinho (`ponte:desce`,
  `pulo:ponte:desce`). O traço que **cruza** o tronco segue a régua de cima
  (contorna ou pula). Tronco em terra firme não muda. Só no traço (rota); o
  teclado não sobe. Teste: **LEVAR À PONTE** (cabeceira no seco do
  tronco-ponte mais perto, com o traço ao longo dele).
- **Árvore:** andando ou trotando ela passa a **0,2 m de folga** do tronco
  (preferência: num vão estreito entre dois troncos ela passa rente); na
  **corrida acelerada** (sprint ou a cauda) não há folga: ela **esbarra** no
  tronco (evento `esbarrao:arvore`, uma vez por árvore). B48: o esbarrão
  **para o animal e desfaz o caminho** (`rota:cancelada`; o jogador traça de
  novo) e **não gera vento**: só aquela árvore balança, isolada, pela mola do
  B41 (`uBatida` em [`sim/sopro.ts`](../../web/src/sim/sopro.ts), duas vagas,
  raio 0,9 m da base; só a copa, o tronco e os frutos a leem — a grama, a
  flora e o vento visível não). Os frutos que caem são do
  [E3c](#frutos-em-destaque-e-derrubar-e3c). Pedra, tronco caído e ponte
  seguem a régua de cima. Teste: **CORRER CONTRA ÁRVORE** (o lobo a 7 m da
  árvore mais perto com corredor livre, em corrida acelerada num traço que
  passa por ela). Testes em
  [`b48_esbarrao.test.ts`](../../web/tests/b48_esbarrao.test.ts).
- **Contorno que não trava:** barrada por um colisor, ela **escorrega pela
  tangente** dele, com o sentido do giro mantido enquanto encosta (um grupo
  de troncos inteiro no mesmo sentido; no canto entre dois, vira uma vez); o
  leque antigo fica de reserva. O defeito antigo: depois de um desvio o leque
  renovava a própria folga a cada quadro e nunca saía do contorno — ela
  seguia em paralelo ao caminho, a 1–2 m dele, e acabava fora do fim ou
  parava. Água, rocha do mapa e desnível contornam como antes.
- **Medida (janela real da semente 42, rotas retas de 10 m com árvore no
  meio):** contato antigo, 254 de 394 terminam no fim; novo, 394 de 394
  andando, correndo e na bola de pelo.
- O contato novo é fixo desde o R19 (`corpo.contatoNovo` nasce do dado; o
  antigo fica só como régua dos testes da T4); o pulo automático é o PULO
  AUTO de CONTROLE E CÂMERA (nasce ON). Testar: ⚙ › TELEPORTE › LUGARES ›
  **CORRER CONTRA ÁRVORE**. O teclado (WASD)
  usa os mesmos colisores, sem contorno nem pulo automático.

## Frutos em destaque e derrubar (E3c)

Pelo [conceito](../conceito/nucleo.md#frutos-e-pasto) (2026-12-17). Regra
pura em [`sim/derrubar.ts`](../../web/src/sim/derrubar.ts) (balanço,
esbarrão, rajada, registro das quedas) e em
[`sim/frutos.ts`](../../web/src/sim/frutos.ts) (metade, destaque, chão bom e
podre: `estadoAgora`); a ligação em
[`frutos_queda.ts`](../../web/src/frutos_queda.ts). Números no bloco `e3c`
de [frutos.json](../../dados/frutos.json), em `gasto_evento.esbarrao` e em
`podre_*` de [necessidades.json](../../dados/necessidades.json). Testes em
[`e3c_frutos.test.ts`](../../web/tests/e3c_frutos.test.ts).

- **Menos frutos:** nas cinco árvores de fruto comível (maçã, pera, cereja,
  bolota, castanha) fica cerca de metade dos frutos de cada âncora (sorteio
  fixo por fruto). A pinha e a flor da tília ficam como eram; a moita também.
- **Destaque:** o maduro comível (árvore ou moita) fica mais saturado e com um
  brilho e um contorno claro leves; o bom no chão tem 0,6 do destaque; verde,
  flor e podre, nenhum. Está no material dos frutos (atributo `aDestaque` e
  uniforme), sem passe novo; vale no Natural e no Artístico.
- **Derrubar:** correndo (sprint ou a cauda dele), passar com o centro a até
  1,2 m da base de uma árvore de fruto é um **esbarrão**: só aquela árvore
  balança (a batida do B48, sem sopro nem vento) e caem de 1 a 3 maduros; a
  batida do corpo no tronco também conta, no quadro em que ela para. A mesma
  árvore só conta de novo depois que ela se afasta além de 1,8 m (uma
  trombada, um balanço). A **rajada do bote** com VENTO balança cada árvore
  de fruto a até 3 m da linha do bote quando a crista chega a ela. Esvaziar uma árvore pede vários balanços. A moita
  não é derrubada.
- **Gasto:** o esbarrão gasta o evento `esbarrao` (sede 0,015, como o pulo;
  com a sede zerada não sai); a rajada já pagou o `vento` (fome) ao sair do
  bote. Só com SOBREVIVÊNCIA ligada.
- **No chão:** o comível derrubado ou caído sozinho se come pela marca
  (E3b); fica bom 2–3 dias de jogo (sorteio por fruto), depois 1 dia podre
  (escuro, murchando) e some. O podre repõe metade da fome da espécie, sede
  nenhuma, e acende o ☠️ envenenado por 6 s ("BOLOTA PODRE: FEZ MAL"); não
  conta como recusa da espécie. O instinto também pode ir ao podre (é
  comível). O derrubado sai do galho até o ciclo seguinte.
- **Teste** em ⚙ › SOBREVIVÊNCIA: FRUTOS: TODOS MADUROS (TESTE) (todo fruto
  que vinga fica maduro, fora do calendário), APODRECER FRUTOS DO CHÃO
  (TESTE) (o bom no chão fica podre na hora; o rótulo diz quantos) e
  DESTAQUE DO MADURO: ON/OFF (guardado; `?destaqueMaduro=0|1`). O registro
  traz `frutos()` (balanços, caídos, o último) e `arvoresFruto(raio)`.

## Comida mínima e microfauna (E3d)

Pelo [conceito](../conceito/ecossistema.md#comida-mínima-e-microfauna)
(2026-12-17). Regra pura em [`sim/dieta.ts`](../../web/src/sim/dieta.ts)
(escada, dieta, pasto) e [`sim/microfauna.ts`](../../web/src/sim/microfauna.ts)
(população, fuga, volta, captura, mira do bote); desenho em
[`microfauna_view.ts`](../../web/src/microfauna_view.ts); a ligação em
[`sobrevivencia.ts`](../../web/src/sobrevivencia.ts) e no `main.ts`
(`quadroDaMicrofauna`). Números em
[`microfauna.json`](../../dados/microfauna.json). Testes em
[`e3d_microfauna.test.ts`](../../web/tests/e3d_microfauna.test.ts).

- **Escada** (fome por item): grama e insetos 0,01 < rato, pássaro, sapo,
  cigarra 0,025 < peixe 0,04 < fruta 0,05 (referência;
  cada fruta tem o seu número do E2/E3b, 0,03–0,15) < presa 0,35.
- **DIETA** em ⚙ › SOBREVIVÊNCIA (HERBÍVORA → CARNÍVORA → ONÍVORA, guardada em
  `galapago-dieta`; **padrão ONÍVORA**, o jogo de antes mais a microfauna).
  Herbívora: pasta e come fruta e verdura (×1,3); carnívora: microfauna e
  presa (×1,3), a fruta não alimenta (o instinto não vai a ela; marcada, avisa
  CARNÍVORA: FRUTA NÃO ALIMENTA); onívora: microfauna, fruta, verdura e presa
  (×1), sem grama. A presa do E4 também passa pela dieta (herbívora: nada).
- **Pasto (herbívora):** parada há 0,4 s no chão seco, com fome e nada melhor
  ao alcance, ela pasta sozinha a cada 0,8 s (PASTANDO), como bebe. Beber, o
  fruto marcado e o instinto vêm antes.
- **Microfauna é cenário, só com o comportamento mínimo:** livre no lugar
  dela, fugindo ou escondida. Aparece sempre (com SOBREVIVÊNCIA desligada ela
  só foge; nada é comido).
  - **Comidos ao passar** (andando ou correndo, a até 0,9 m, com fome): a
    nuvem de insetos (7 pontos girando baixo) e a cigarra (forma um pouco
    grande, voando em volta).
  - **Fogem** quando ela chega andando (2,5–3,5 m; o pássaro a 2,5 m desde o
    R18): o rato para o buraco (disco
    escuro, visível sempre), o pássaro levanta voo e pousa a 7 m, à vista
    (R18; antes sumia), o sapo para a água (mergulha; B51b)
    ou, sem margem aberta, para o pé de junco com água mais perto (a faixa do
    B40, `pesDeJuncoNaArea`). Parada, ou no ar do bote, não assusta.
  - **Só o bote ou a corrida pegam:** a corrida (sprint) por cima, a até 0,8 m,
    ou o **pouso do bote** a até 1,1 m (evento `bote:pouso` do corpo). A
    caminhada não pega. **Mira automática:** sem marca, o bote mira o bicho
    que se pega mais perto à frente (cone de 50°, até 1,5× o comprimento do
    bote), onde ele vai estar no fim do voo (`Corpo.miraAuto`).
  - **Peixe** (sozinho ou cardume de 1–4) nasce só no raso
    (lâmina até 0,45 u e, desde o B51, a pelo menos `raso_borda_m` 0,6 u
    para dentro da lâmina VISÍVEL — `aguaComBordaEm().borda`; a faixa da
    grade de 1 u molhada sob o capim da margem conta como beira); densidade
    no raso 0,5. Assustado, vai para o fundo (B51d: ou o junco) e
    some. Pegos como o rato; nadando ela não pega nada.
  - **Sapo (B51b):** fica na **margem aberta** junto da água
    (`lamaDoSapo`: o ponto mais perto da célula, até 4 m, onde a grama não
    nasce — lama ou cascalho, a consulta `lama` do `main`:
    `crescerDaGramaEm` < 0,44 — e aberto também a 0,7 m em volta,
    `margemAberta`), com a água visível (`borda` ≥ 0,3 m) a até 3 m como
    refúgio: assustado, salta para a água e mergulha. Sem margem aberta
    perto, a linha d'água ao lado do junco (`beiraDoSapo`, o do B51); sem os
    dois, a célula não tem sapo. Um pulinho a cada 6–9 s (na água, abre uma
    ondulação).
  - **Volta quando é seguro:** escondido, volta ao lugar depois de 5 s (rato
    e pássaro: 12 s e aos poucos, R18c abaixo) com
    ela a mais de 8 m, ou parada escondida (copa ≥ 50 % ou junco a 1,2 m — o
    capim alto ainda não tem consulta), sem correr nem pular. Desde o R6 a
    árvore caída também esconde: debaixo da copa deitada da recente ou
    encostada no tronco (`abrigoEm` no `main`, [flora](flora.md#árvores-caídas-em-dois-tipos-r6-das-caídas)).
- **Reage (R18, operador 2026-12-17)** a pulos, botes, vento e habilidades
  ([`sim/abalo.ts`](../../web/src/sim/abalo.ts), bloco `reacao` do JSON;
  testes em [`r18_microfauna_reage.test.ts`](../../web/tests/r18_microfauna_reage.test.ts)).
  O `main` junta os **abalos** do quadro (`abalar`) e a microfauna e o
  cenário vivo os leem no seguinte: o pouso de um pulo (raio 3 m), o pouso
  do bote (4,5 m), o impacto do tiro de FOGO (6 m), a corrida com ÁGUA (a
  cada 0,25 s, 3,5 m), a CRATERA (6 m) e o bote com VENTO (6 m). No raio:
  - o bicho do chão (rato, sapo) foge para o refúgio dele se fica
    mais longe do susto; senão para o **primeiro abrigo** num leque do lado
    de fora, até 5 m (`abrigoParaEsconder`, a consulta única do R14); sem
    abrigo, foge para longe e fica ali à vista; o da água mergulha para
    longe; o pássaro levanta voo e pousa longe;
  - **em cheio vira comida:** o pulo a até 0,7 m do bicho do chão o pega
    (`como: 'pulo'`); o bote, a até 1,1 m, como no E3d;
  - o **FOGO queima** quem fica a até 2 m do impacto por 4 s e quem está
    numa célula em chamas (`fogo.estado`), menos o escondido, o da água e o
    pássaro no alto; o queimado não alimenta e volta como o comido (o ser
    do cenário vivo, em 240 s; o esquilo no alto do tronco escapa); a ÁGUA
    e a CRATERA só espantam; o VENTO empurra os voadores como uma rajada
    forte (1,8 por 1,2 s; o abalo comum 1,6 por 0,8 s).
  - **Deriva dos voadores** (nuvem de insetos, cigarra; no cenário vivo
    borboleta, libélula e vagalume): o vento no ponto — a rajada
    (`vento.rajada` × o rumo) mais o sopro do pulo (`soproEm`) — acima de
    0,35 leva a 4 m/s por unidade; a nuvem **se desfaz** (abre até 6× o raio
    e se estica pelo caminho) e, sem vento, tudo **volta e se junta** — desde
    o R18c devagar: fica parado onde o vento o deixou 3 s (`espera_s`), a
    velocidade da volta cresce em 3 s até no máximo 0,45 m/s (`volta_ms`) e
    a nuvem se junta em ~10 s (`junta_s`; eram 3 s para tudo). O pássaro no
    vento forte levanta voo a favor dele.
- **Refinada (R18c, TG1, operador 2026-12-18)** — testes em
  [`r18c_microfauna_refinada.test.ts`](../../web/tests/r18c_microfauna_refinada.test.ts):
  - **Voo do pássaro:** todo voo (fuga, volta, abrigo) é um **arco** na sim
    (`VooAve`, `alturaNoVoo`): sai da altura de partida (o chão ou o
    poleiro na copa), sobe até 0,5 + 0,35 m por metro (teto 3 m) e pousa na
    de chegada, acelerando na saída e freando no pouso (`avancoDoVoo`). O
    desenho aponta o corpo para a **direção 3D do movimento** — o rumo pela
    velocidade no chão e a inclinação pela subida, até ±0,75 rad, alisados
    (`orientarAve`): subindo aponta para cima e bate as asas, descendo
    aponta para baixo e plana com batidas curtas; a cada batida o corpo
    **sobe e desce** (6 % do comprimento, em fase com a asa) e o bico
    balança junto (±0,07 rad). Antes subia reto e descia reto, a 2,5 m/s.
  - **Pássaro no chão** (bloco `ave`): nunca parado esperando — **bica**
    seguido (1,2–3,2 s, a cabeça bica a cada ~1 s), **saltita** 10–28 cm
    procurando e para 0,4–1,2 s, ou faz uma **caminhada** de 3 a 5 pulinhos
    de 22–42 cm com **batida de asa** (a asa abre meio e bate rápido no
    ar); fica a até 1,2 m do lugar dele. No poleiro só vira a cabeça.
  - **Demora a confiar** (`volta.lenta`: rato, pássaro): o
    pássaro pousa longe, à vista, e a casa continua a dele (antes o pouso
    virava a casa nova); depois de **10 s seguros** (ela a mais de 2,5× o
    susto, ou parada, sem correr nem pular) volta em **voos curtos** de
    1,5–3,5 m a 2,4 m/s com **pausas de 4–9 s** (perto, a pé, na
    caminhada); o último voo pousa no poleiro dela. O rato
    sai da toca depois de **12 s** (eram 5 s, e apareciam já em casa) e
    voltam **a pé em arrancadas** de 25–60 cm a 0,9 m/s com pausas de
    1,5–4 s; o que fugiu sem abrigo espera 8 s à vista antes. Longe de
    casa, o susto é 1,3× maior. Os voadores do cenário e as nuvens: a
    deriva acima.
  - **Microfauna por clima** ([`sim/clima_fauna.ts`](../../web/src/sim/clima_fauna.ts),
    bloco `clima`): as **condições** (0–1) saem dos canais do clima
    (chuva, neve, tempestade = chuva forte × vento forte, vento forte,
    neblina e calor acima de 29 °C; faixas medidas nos climas do botão
    CLIMA) e a **presença** de cada espécie é o produto, por condição, de
    `1 − intensidade × (1 − fator)`. Cada bicho tem um **limiar fixo**
    (pelo sorteio dele) e se abriga quando a presença cai abaixo dele (com
    folga de 0,04, sem piscar); a presença anda suavizada (4 s), então a
    saída e a volta se espalham. A noite segue pela `noite` de cada espécie.
    Fatores (chuva · tempestade · vento · neve · neblina · calor): insetos
    0,3 · 0 · 0,2 · 0 · 0,8 · 0,9; cigarra 0,15 · 0 · 0,4 · 0 · 0,6 · 1;
    rato 0,5 · 0,1 · 0,8 · 0,4 · 1 · 0,5; pássaro 0,35 · 0,03 · 0,4 · 0,5 ·
    0,6 · 0,6; vagalume 0,2 · 0 ·
    0,3 · 0 · 0,7 · 1; borboleta 0,1 · 0 · 0,25 · 0 · 0,4 · 0,8; libélula
    0,25 · 0 · 0,3 · 0 · 0,5 · 1; esquilo 0,4 · 0,05 · 0,6 · 0,6 · 0,9 ·
    0,6. Sapo e peixe ficam fora (o B51c fechou; o sapo gosta de
    chuva, o peixe está debaixo d'água). Nos climas do botão: TEMPESTADE
    deixa fora ~4 % dos ratos e ≤ 1 % das outras espécies da tabela; CHUVA, o fator de chuva; NEVE,
    VENTANIA e NEBLINA o fator delas; ENSOLARADO ao meio-dia (~32 °C) tira
    ~1/3 dos ratos, pássaros e esquilos. **Quem se abriga:** o bicho do chão
    vai para o refúgio a meia velocidade e fica escondido até o clima
    deixar (depois volta aos poucos, como acima); o pássaro voa para a copa
    a até 12 m (some dentro dela) ou, sem copa, para longe; a nuvem e a
    cigarra (e, no cenário vivo, borboleta, libélula e vagalume) descem
    para a vegetação e somem em 2,5 s; quem nasce no anel com o clima
    ruim já nasce abrigado. O registro traz em `microfauna` a presença
    (`clima`), os `abrigados` e os `longeDeCasa`.
  - **Custo:** nenhuma chamada nem triângulo a mais (as mesmas 4 da
    microfauna e 5 do cenário vivo); a CPU soma uma conta por espécie por
    quadro e o rumo/inclinação de cada pássaro.
- **População:** células de 5 m num anel de 28 m em volta dela, no máximo 64
  bichos; cada célula sorteia uma espécie pelo habitat (raso, beira, pedra,
  tronco — a casca do tronco caído antigo, R6: insetos —, mata,
  campo), a estação e a noite (inverno: menos insetos, cigarras e sapos,
  mais ratos; noite: menos pássaros e cigarras). Nenhuma densidade é zero. O
  comido volta depois de 1 dia de jogo (o relógio do calendário). **Pássaros
  (R18):** densidade 0,16 (era 0,06) no campo, na beira e também na mata;
  60 % pousam na borda de uma copa a até 4 m da célula, na altura da folhagem
  (`copa` do JSON; a lista de copas das partículas). Medido nas sementes
  42/7/123 (225 pontos da janela): pássaros por anel 4,1/8,6/2,1 → 15,7/17,5/17,9;
  pontos com pássaro a até 12 m 56/91/30 % → 99/98/99 %; o teto de 64 não enche.
- **Desenho:** quatro chamadas com teto — pontos (`THREE.Points`: nuvens e,
  além de 12 m, a cigarra), formas, buracos e, desde o B51,
  **a água**. **Formas (R18b):** um `InstancedMesh` de UMA malha com quatro
  desenhos (`geometriaDasFormas`, 314 triângulos: o icosaedro de antes, 20,
  para a cigarra; o **pássaro**, 39 desde o R18d (o pescoço); o **sapo**, 98 desde o B51c; o **rato**, 157 desde o R18e); cada
  instância escolhe o dela em `aPose.x` e os outros triângulos colapsam num
  ponto no vértice (nenhuma chamada a mais). A pose e as cores vêm por
  instância (`aPose`: asa aberta 0–1, batida, cabeça; `aCorA/B/C`: ventre e
  bicada, asa, mancha e onde ela fica) num Lambert com `onBeforeCompile`.
  O **pássaro** tem corpo, cabeça com bico, cauda em leque e asas: subindo
  na fuga bate as asas (8 Hz), descendo plana com batidas curtas, pousado
  fecha as asas no flanco, vira a cabeça a cada ~1,6 s e, no chão, bica
  (`poseDoPassaro`); no chão pousa no alto do capim (0,5 m: a 0,14–0,4 m o
  capim o cobria na captura). **Espécies** por bioma (`AVES`, pela fase):
  campo — pardal, bem-te-vi, canário-da-terra; mata — sabiá, tiê-sangue,
  saíra; beira (margem e pântano) — martim-pescador, lavadeira, garibaldi;
  montanha — tico-tico, andorinha; 13–25 cm, ventre claro, asa escura e uma
  mancha (cabeça, peito ou ombro). O **sapo** (B51c: "hoje está cru") é uma
  rã verde (10–11 cm) sentada: corpo largo e achatado (fuso de 6 lados), a
  frente mais alta, cabeça larga com os **olhos saltados** no alto (a face de
  fora escura), a dobra clara do flanco, as **pernas de trás dobradas em Z**
  rente ao corpo (coxa para a frente, canela para trás, pé espalmado; ossos
  em telhado de 4 faces) e os braços apoiando o peito; no pulo as pernas
  esticam para trás e, parado, a garganta pulsa (`aPose.z`). O **rato**
  (R18e, [`bichos_forma.ts`](../../web/src/bichos_forma.ts), `desenharRato`)
  tem corpo comprido de anéis, focinho fino com nariz escuro, olhos escuros,
  **orelhas redondas** (discos em pé, cor de pele), a **cauda fina e
  comprida** rente ao chão e quatro patas curtas; as patas alternam em
  diagonal correndo e andando para casa (`aPose.y`, a passada) e a cauda
  balança sempre (`aPose.z`), no vértice pelo osso de cada vértice
  (`aOsso`: pivô, sinal da perna, peso da cauda; `GLSL_BICHO_ANIMA`).
  Pássaro, sapo e rato ficam em forma a qualquer distância. **Tamanho (B51b, R18d):** o real ou o **piso
  de leitura** (`PISO_LEITURA`, `tamanhoDeLeitura`), o maior: o sapo não
  fica abaixo de 0,28 m, o pássaro 0,5 m, o peixe 0,46 m e o rato 0,36 m
  (do focinho à ponta da cauda; o real ~0,3 m). Até o R18d o
  piso descia com a altura da câmera (no mais perto valia o real) e de
  longe o pássaro parecia maior que de perto; desde o R18d (operador:
  "tamanho de longe") o piso é **fixo** — o tamanho da câmera no alto vale
  em qualquer altura, e a vista não recebe mais a altura da câmera. Com a
  câmera no mais baixo (6 m) isso fica ~3,1× maior na tela que no alto
  (18,75 m): pássaro 2,0–3,8× o real (13–25 cm → 0,5 m), sapo 2,5–2,8×
  (10–11 cm → 0,28 m), peixe 1,3–1,8× (26–35 cm → 0,46 m). Desde o R18e o
  rato e o esquilo também (antes, além de 12 m, viravam um ponto de 0,13 m).
  Cigarra, nuvem e o resto do cenário vivo (borboleta, libélula, vagalume)
  nunca tiveram aumento pela câmera: só
  trocam de forma para ponto pela distância dela (`perto_m`), e o ponto
  não cresce. Medido na captura: o sapo real de 11 cm dava 4–5 px de tela com
  a câmera no alto. **Bicada (R18d):** a cabeça tem **pescoço** (8
  triângulos, malha da cabeça) da base, dentro do corpo, em volta do pivô
  (`PESCOCO`, antes solto na frente do peito), até a nuca e a garganta; a
  bicada se divide (`BICADA`, `divisaoDaBicada`): 45 % o corpo inclina
  para a frente em volta dos pés (rotação da instância) e 55 % a cabeça
  desce no pescoço (`pontoDaCabeca` repete a conta do shader) — a cabeça
  não descola e o bico chega perto do chão. Testes em
  [`r18d_bicada_tamanho.test.ts`](../../web/tests/r18d_bicada_tamanho.test.ts). **Água** (`microfauna-agua`,
  `ShaderMaterial`, depois da lâmina e da faixa do junco, `renderOrder` 5;
  B51c: UMA malha `geometriaDaAgua` com o quad e o peixe 3D, 62 triângulos,
  cada instância mostra a parte dela): o **peixe** (26–35 cm desde o B51c;
  eram 22–30) é **3D** — fuso de 6 lados, cauda bifurcada, dorsal e
  peitorais, faces chapadas (dorso escuro, flanco oliva-prata, ventre claro,
  luz por face), o dorso ~1 cm abaixo da superfície; grava a profundidade
  (a cauda não vaza pelo corpo). O **gingado** é no vértice (`aNado`): uma
  onda que corre da cabeça à cauda, mais larga atrás, e o corpo curva na
  virada. O nado é **contínuo** (`passoDoPeixe`, `NADO`): o peixe desenhado
  segue o ponto da volta (ou o da fuga) com uma mola, o rumo segue a
  velocidade com virada limitada e a **fase da cauda soma** (frequência e
  amplitude pela velocidade em corpos/s) — nada salta; o avanço do arranque
  **fica somado** (`avancoDoArranque`; no B51b voltava a zero 1,3 s depois
  e o peixe pulava para trás: o "corte"). **Entra e sai aos poucos:** nasce
  (ou volta do esconderijo) transparente e fundo e aparece em 1,4 s nadando
  de volta para casa; escondido (mergulhou), afunda e some em 0,9 s; o que
  sai do anel some onde estava; o comido sai na hora. A **sombra** borrada
  no leito e só metade da névoa (na câmera ortográfica a névoa é um véu
  igual e apagava o dorso) continuam. O peixe nada em volta da casa (0,35 m, volta de 9 s)
  e a cada 5–9 s dá um **arranque** de 0,5 s com o flanco claro. **Ondas (B51b):** o arranque
  (a até 10 m dela), a fuga do peixe e o mergulho do sapo
  viram **epicentros** isotrópicos da água (`ondas`, no máximo 4, no fim da
  lista do rastro dela no `main`): a ondulação ANTIGA do próprio shader da
  lâmina (A5b), no lugar do anel desenhado por cima, que piscava sobre
  peixes que não se viam (`AGUA_MICRO`, `ONDA_MICRO` em `microfauna_view.ts`).
  Capturas: [peixes](../estudos/b51b/b51b_peixes_longe.png), [sapos na
  lama](../estudos/b51b/b51b_sapos_lama_longe.png), [pássaros pousado × em
  voo](../estudos/b51b/r18b_passaros_pousado_voo_longe.png) (câmera de jogo
  no alto) e [as formas no palco](../estudos/b51b/r18b_formas_palco.png);
  B51c: [peixe 3D nadando (4 quadros a 0,1 s) e o sapo novo, no palco](../estudos/b51c/b51c_palco.png).
  **Custo da abertura (B51c):** o 1º quadro lia o anel inteiro do mundo
  (`agua_micro` 131,8 ms no S24, 0.1.159; ~175 ms no navegador sem GPU) —
  ~90 % era o `junco` (~1 ms por consulta), pedido por toda célula de beira e,
  na busca da lama, a cada ponto aberto sem água, de novo a cada segundo.
  Agora o junco só na célula de sapo, uma vez (`juncoDaCelula`), e o anel
  é lido aos poucos: no máximo `celulas_por_quadro` (8) células novas por
  quadro, as mais perto primeiro (`refazer(…, novas)` devolve se leu tudo;
  sem o anel inteiro lido, nada sai). Medido sem GPU, semente 42: 1º quadro
  175 → ~26 ms, os seguintes ≤ ~19 ms (o primeiro acesso do mundo à lama
  ainda pesa ~13 ms num deles); `custo` em `microfauna.desenho` do registro
  (`primeiro_ms`, `pior_ms`, `abertura_ms`). Etapa `microfauna` no TESTE
  DE GPU (as 4 chamadas); testes em [`b51c_peixes_sapos.test.ts`](../../web/tests/b51c_peixes_sapos.test.ts). **Sapos (B51c):** densidade 0,18 → 0,27 na beira
  ("um pouco mais frequentes"; continuam só na margem aberta).
- **Peixes nos rios, com volume e escondidos na beira (B51d**, operador,
  2026-12-18, TG2**):** o corpo é ~35 % mais alto e largo (`FUSO_PEIXE`; a
  sombra no leito mais larga e forte) e bem mais escuro (dorso quase
  preto-oliva), para contrastar com a água clara; mesma malha (60
  triângulos), mesma chamada. **Rio:** antes o raso pedia 0,6 m para dentro
  da lâmina e o rio é estreito (a lâmina mal passa de 1 m da beira): não
  havia peixe de rio. Agora a consulta `corrente` (a do desenho: direção e
  velocidade, rápida no meio e parada na beira) define o raso do rio a
  `peixe_rio.borda_m` (0,25 m) da beira; a célula da beira sem sorteio (o
  sapo, o pássaro e a nuvem não mudam) procura o rio numa grade de 4×4
  (`lugarNoRio`, uma vez por célula) e tem peixe com a densidade do raso.
  Com corrente ≥ `forte_ms` (0,55 m/s) ele fica no ponto mais forte, parado
  no lugar e de frente para ela (`passoDoPeixe(…, contra)`: o corpo aponta
  rio acima, a cauda bate na velocidade da água, balanço leve; o arranque é
  uma arrancada curta contra a água), o cardume em fila; no rio lento, na
  beira calma, nadando em volta como no lago. **Esconderijo:** assustado,
  vai para o ponto da água a até `esconde_m` (4 m) com o junco, a
  ciperácea, a taboa, o arbusto da beira, o capim alto ou a moita a
  `cobre_m` (0,7 m) — a consulta `cobertura` (capim e moita primeiro; as
  plantas da beira por ladrilho de 4 m, lidas só quando um ponto pede) —,
  se o caminho não passa por ela; sem nada, o fundo, para dentro da água.
  Nunca a margem limpa de cascalho ou barro. A busca é uma por célula e
  antecipada (um peixe por quadro, a até 14 m dela; `buscasEsconderijo` no
  registro). Números em `dados/microfauna.json` (`peixe_rio`); testes em
  [`b51d_peixes_rio.test.ts`](../../web/tests/b51d_peixes_rio.test.ts).
- **Testes** em ⚙ › SOBREVIVÊNCIA: **MICROFAUNA EM VOLTA (TESTE)** põe rato,
  pássaro, sapo e peixe (este só com água rasa a até 12 m) a 2 m
  dela, dentro do bote da bola de pelo (o rótulo diz quantos); **CONTADOR DO QUE COMEU: ON/OFF** mostra na
  linha de estado o que ela comeu na vida (COMEU GRAMA 12 · RATO 1). O
  registro traz `microfauna` (total, por espécie e estado, comidos, desenho)
  e, em `sobrevivencia`, `dieta` e `comeu`. Em ⚙ › TELEPORTE › LUGARES,
  **LEVAR À ÁGUA COM PEIXES** (B51) acha o raso com peixe mais perto (até
  80 m, pela regra do anel: `aguaComPeixes`) e a deixa parada no seco a
  2,5–4,5 m dele (o rótulo diz quantos e a distância); testes em
  [`b51_agua_micro.test.ts`](../../web/tests/b51_agua_micro.test.ts).
  **LEVAR AOS BICHOS** (R18) acha a célula mais perto (até 80 m) com um
  pássaro e pelo menos 3 bichos de terra a até 6 m dele (`lugarComBichos`) e
  a deixa parada no seco a 4 m (o rótulo diz quantos, os pássaros e a distância).
  **LEVAR AO PEIXE NO RIO** (B51d) acha o peixe na corrente forte com
  junco ou mato alto perto (sem esse, só a corrente forte; até 120 m) e a
  deixa no seco a 2,5 m.
  **LEVAR AO SAPO NA LAMA** (B51b) acha o sapo na margem aberta mais perto
  (até 80 m, `sapoNaLama`) e a deixa parada no seco a 3,2 m, do lado oposto
  à água; testes em [`b51b_r18b_bichos.test.ts`](../../web/tests/b51b_r18b_bichos.test.ts).
- **Do E3c (operador, 2026-12-17):** o fruto derrubado **cai do galho** em
  0,7 s com um quique (`posicaoNaQueda`, `queda_s` e `quique` no bloco
  `e3c` de frutos.json), e **com um fruto marcado ela morde exatamente o
  marcado** (a busca no ponto da marca), não o mais perto da mesma espécie.
- **B42 (operador, 2026-12-17):** o fruto no chão ficava escondido na grama.
  Todo fruto (não a flor) fica 1,15× maior e o do chão mais 1,3× e erguido
  0,14 u, por cima das pontas da grama baixa (`FRUTOS_CHAO` em
  `sim/frutos.ts`; `escala`, `chao_x` e `chao_sobe` no bloco `e3c`); fixo
  desde o R19.

## Cenário vivo (E3e)

Pelo [conceito](../conceito/ecossistema.md#comida-mínima-e-microfauna),
parte "Só cenário" (2026-12-17): **vida só visual, nada disto alimenta**.
Regra pura em [`sim/cenario_vivo.ts`](../../web/src/sim/cenario_vivo.ts),
que reaproveita o habitat e a grade de células da microfauna (E3d); desenho
em [`cenario_vivo_view.ts`](../../web/src/cenario_vivo_view.ts); ligação no
`main.ts` (`quadroDoCenario`, depois da microfauna). Números em
[`cenario_vivo.json`](../../dados/cenario_vivo.json). Testes em
[`e3e_cenario_vivo.test.ts`](../../web/tests/e3e_cenario_vivo.test.ts).

- **Seres** em células de 6 m num anel de 30 m, no máximo 96 (enxame conta um
  a um); cada célula sorteia no máximo uma espécie pelo habitat do E3d, a
  hora e a estação:
  - **vagalumes** só à noite, na beira (lago, rio, pântano) e no raso, em
    enxame de 4–9 a 0,5–1,6 m do chão, à deriva e piscando; nenhum no
    inverno, mais no verão;
  - **borboletas** só de dia, no campo e na beira, e só em célula com
    **mancha com flor** a até 6 m (o campo florido); 1–3, cores claras;
    nenhuma no inverno, mais na primavera;
  - **libélulas** só de dia, sobre o raso e a beira, em laço largo e rápido;
  - **esquilos** só de dia, na mata, ao pé de uma copa a até 6 m (o tronco
    vem da lista de copas das partículas). **Fogem** quando ela chega
    andando a 2,5 m (era 5 m até o R18; ou a 1,5 m parada), **quando um bicho
    da microfauna foge a até 2,5 m** ou no raio de um abalo (R18, acima):
    correm ao tronco e sobem; saem, descem e voltam depois de
    14 s com ela a mais de 9 m, sem correr nem pular (eram 6 s). Ninguém os
    pega. **R18c:** correm até a **casca** do tronco, do lado em que estão,
    e sobem colados nela — o raio do tronco em pé é o do contato
    (`raioDoTroncoEmPe`: 0,3 m × o porte, 0,2–0,6 m; o porte vem na lista
    de copas), afinando 25 % até 3 m, com o corpo a 7 cm da casca e de
    frente para ela (antes ficavam a 22 cm do centro, num lado fixo, e
    flutuavam ao lado do tronco grosso); descem **aos poucos**, em trechos
    de 0,5–0,9 m a 0,9 m/s com pausas de 0,8–2,2 s, e voltam ao lugar em
    arrancadas de 0,6–1,2 m com pausas (`desce`, `volta`). **R18e (o
    buraco):** fugindo ou no clima ruim, sobem até **logo abaixo do 1º
    galho** da árvore real (`buraco.abaixo_m` 0,3 m abaixo; nunca acima; na
    árvore baixa, no mínimo a 60 % do galho) e entram num **buraco**: o
    círculo escuro na casca, do lado em que sobem, aparece só no último
    trecho da subida (0,35 s), ele entra encolhendo (até 35 %) e escurecendo
    (0,7 s) e o círculo some depois (~1,8 s). Dentro, espera os 14 s seguros
    (no clima ruim, o clima deixar); então o círculo aparece de novo, ele
    **sai pelo mesmo buraco** (mesma altura e lado) e **desce de cabeça para
    baixo**, de costas para o tronco (`orientacaoDoEsquilo`); o círculo
    some quando ele se afasta 0,3 m. Antes subiam 2,6 m e ficavam à vista,
    e no clima ruim iam a 4,5 m (acima do 1º galho na árvore baixa: foram
    vistos saindo pelo topo). **O 1º galho** vem da árvore real:
    `flora_plano.galhoDaArvore` lê o **encaixe da copa** da malha do tronco
    (`encaixeDoTronco`, T2b: onde o fuste termina e os galhos abrem, no
    resumo do asset) na escala dela (a mesma escolha de malha e escala do
    plano, `arvoreDoAsset`), menos o pé enterrado; o `main` o põe no
    `tronco()` do mundo do cenário. Sem o asset (mata simples), `galho_m`
    2,6 m. Quem fica fora do anel dentro do buraco sai da lista. **Forma
    (R18e):** `bichos_forma.desenharEsquilo` — corpo baixo e roliço,
    cabeça redonda com orelhas curtas pontudas, olhos grandes e nariz
    escuros, ventre claro, a **cauda grande e peluda em S** (mais larga que
    o corpo, achatada de lado) e quatro patas (as de trás fortes); as
    patas **alternam em diagonal** subindo, descendo e correndo, e a cauda
    **balança e ergue** sempre, mais na ponta (no vértice, `aOsso`). No
    tronco, de cabeça para cima e a barriga na casca; no chão, de nível.
    Em forma a qualquer distância, com 0,5 m do focinho à ponta da cauda
    (`PISO_ESQUILO`, R18d: o mesmo de perto e de longe; o real ~0,4 m).
    Sem sombra projetada. Testes em
    [`r18e_esquilo_rato.test.ts`](../../web/tests/r18e_esquilo_rato.test.ts).
- **Manchas** de flor e folhagem rasteira em células de 5 m num anel de
  36 m, no máximo 720 plantas: cada bioma tem, por estação, **uma ou duas
  espécies** de flor e a chance da célula ter mancha (planície: margarida e
  botão-de-ouro na primavera, papoula no verão, calêndula no outono; mata:
  violeta e campainha; margem: botão-de-ouro e cravo; pântano: violeta;
  montanha: urze). Mancha de 0,8–2,2 m com 5–12 plantas × 1,5 na primavera
  (× 0,5 no inverno), 80 % flor na primavera, 5 % no inverno; o resto é
  folhagem rasteira (verde; parda no outono e no inverno). Nada na água.
  Na **virada** (AC10) cada célula passa à estação nova no seu ponto da rampa
  (`posicaoEstacao`).
- **Sem pico de CPU (AC19).** O chão de cada planta (altura, grama da beira,
  cratera) fica guardado entre as listas (a planta da mancha é o mesmo
  objeto); só a troca de janela e a edição do relevo (`chaoMudou`) o relêem.
  A lista nova é preparada aos poucos (`PREPARO_PLANTAS`: até 2 ms por
  quadro, ao menos uma planta ou uma linha da grama) e a rasteira só é
  redesenhada com todas prontas — até lá fica o desenho anterior. A área de
  32 m da grama da beira, a conta cara, anda por linhas
  (`obraMargemDaGrama`, `prepararGrama` no `main`). Na abertura, manchas e
  rasteira saem atrás da tela de carregamento (`antecipar`). Antes:
  `refazerPlantas` relia ~700 chãos a cada lista (95 ms no 1º quadro, até
  26 ms no jogo, S24). Testes em
  [`ac19_picos_cpu.test.ts`](../../web/tests/ac19_picos_cpu.test.ts).
- **Desenho:** no máximo **5 chamadas**, todas com teto e sem sombra:
  pontos (de longe — além de 12 m — todo voador, e cada flor além de 16 m; a
  folhagem de longe some na grama), vagalumes (pontos aditivos, sempre, de
  tamanho fixo na tela — com tamanho de mundo sumiam na câmera alta —, cada
  um um **disco de borda suave**, textura de 16×16, 7 px na tela, miolo
  quase branco e halo verde-limão saturado, pisca de 0,4 a 1,1; R10),
  formas (R18e: UMA malha com três desenhos, 219 triângulos — o
  icosaedro, 20, para o corpo da libélula e da borboleta; o **esquilo**,
  191; e o **buraco**, um disco escuro de 8 — cada instância mostra o dela
  por `aPoseCena.x`, nenhuma chamada a mais), asas
  (quadrado batendo, 2 por voador). R10, "não precisamos de insetos
  gigantes": borboleta e libélula quase no tamanho real (1,2× e 1,15×) e
  destacadas por **cor e brilho leve** (emissão de 0,35 e 0,3 da própria
  cor, atributo `brilho` por instância): borboletas branco, amarelo-limão,
  laranja, azul e magenta; libélula de corpo azul vivo e asas quase
  brancas. E rasteira (octaedro: cabeça da flor e moita baixa, refeita só
  quando a lista muda ou ela anda 1,5 m). R10: o topo da flor e da moita
  fica **dentro da grama**, a 40–80 % da altura local (0,34 m × o crescer da
  beira; fração fixa por planta, então algumas ficam meio escondidas; sem
  grama, 5 cm); o ponto de longe acompanha. **R11 (flores no vento):** a
  cabeça da flor e o alto da moita balançam como o capim da mesma altura
  no mesmo ponto (`sim/flor_vento`: porte do capim, ponta 0,35 × h, ritmo
  1,5/√h rad/s — ~4 rad/s numa flor de 14 cm; a mesma fase da cerda) e, no
  sopro do bote, pela mola rápida do B41 (`MOLA_FOLHAS`, período 1,1 s):
  parte parada, sobe em ~0,17 s, pico ~0,25 s depois da crista do capim,
  volta ~30 % do outro lado e assenta em ~2,2 s. Só o patch do material
  (atributo `aRasteira` = altura do topo e tipo); o ponto de longe fica
  parado. A camada `flores` da grama usa a mesma conta. **R17 (detalhe,
  sem chamada a mais):** as asas leem um atlas de 64×32 com mipmap
  (`pixelsAtlasAsas`; atributo `asaInfo` = 2ª cor e metade): a borboleta tem
  a asa da frente maior e a de trás redonda, recortadas, a de trás na **2ª
  cor** (`cores2_borboleta`, pelo índice da 1ª: limão, laranja, vermelho,
  céu, violeta) e a **borda e uma mancha pretas**; ela segue forma até 22 m
  (os outros seres, 12 m). A **libélula** tem **dois pares** de asas claras
  (nervura e pterostigma escuros) batendo **sem parar**, a 52–66 rad/s
  (ritmo próprio, ~8–10 Hz), 0,75 rad de amplitude com tremor de 18 % e o
  par de trás 1,7 rad atrás. A **flor** de perto deixa o octaedro por um
  **cartão deitado** (2 triângulos, 2,4 × o tamanho) com cinco pétalas e o
  **miolo** da espécie (`miolos`: amarelo na margarida e na violeta, preto
  na papoula, castanho na calêndula…); a moita segue octaedro, a malha é uma
  só (`geometriaRasteira`, atributo `aParte`: o vértice fecha num ponto a
  parte que não é da instância). A flor da camada `flores` da grama troca
  uma das pétalas cruzadas pelo mesmo cartão (pétalas e miolo no
  fragmento: castanho na amarela, amarelo-ouro nas outras), nos mesmos 6
  triângulos. Custo: a rasteira manda 10 triângulos por planta (eram 8; a
  flor desenha 2, a moita 8), a libélula 8 nas asas (eram 4), o resto igual.
  **R17 (d):** a altura do chão de cada planta fica guardada; a cratera (e
  o aterro) avisa o cenário vivo (`chaoMudou`), que relê o chão: a flor e a
  moita da borda descem com ele, e as do fundo da cratera saem
  (`semPlanta` = `fundoDeCratera`, a regra da grama e das árvores)
  ([testes](../../web/tests/r17_detalhe_cenario.test.ts)). O registro traz `cenarioVivo` (seres por espécie, plantas, flores,
  e no `desenho` instâncias e chamadas).
- O cenário vivo, o R10 (vagalume, borboleta, libélula, flores na grama) e
  o R11 (flores no vento) são fixos desde o R19. **Testes** em ⚙ ›
  TELEPORTE › MOMENTOS: **NOITE COM VAGALUMES (22 H)** e **PRIMAVERA
  FLORIDA (10 H)** (ver [web](web.md#teleporte)); no TESTE
  DE GPU, a etapa `cenario-vivo`.

## Comer e beber (E2)

> Refeito no [E3b](#comer-beber-dormir-e-afinidade-e3b): o "parar perto"
> só come o marcado ou, com o instinto de fome, o que ela não recusa; o
> tóxico é o ícone de envenenado (não tira mais 25 % de uma vez); a fruta
> suculenta dá sede. O que segue vale para o resto (alcance, mordida, beira,
> o comido some e volta).

Regra pura em [`sim/comer.ts`](../../web/src/sim/comer.ts); números
provisórios no bloco `comer` de
[`necessidades.json`](../../dados/necessidades.json). Só com SOBREVIVÊNCIA
ligada.

- **Forma: parar perto.** O jogador leva a criatura até a comida ou a água e
  para; parada há 0,4 s, ela age sozinha. Não há botão: é o que dá para jogar
  no celular sem tela nova. Andar interrompe.
- **Beber:** na beira de qualquer água (rio, lago, poça da chuva), isto é,
  dentro dela ou com água a até 1,2 u em volta, enche a sede em 5 s reais
  (0,2/s, sem o relógio de teste). Tem prioridade sobre comer.
- **Comer:** a cada 0,8 s, a mordida no comível mais perto a até 1,1 u na
  horizontal e 1,4 u acima do chão dela: fruto **maduro** na moita ou planta
  de chão, fruto **caído** de árvore, cogumelo (F1/F2, pelo calendário de
  cada um em `dados/frutos.json`). O fruto alto na copa fica fora do
  alcance; a pinha não se come. Saciada (fome ≥ 98 %), não morde. A fome
  reposta é por espécie (maçã, pera, cenoura, boleto 0,15; amora e frutas
  miúdas 0,03–0,05).
- **Tóxico** (o `scanner: toxico` do registro: azevinho, mata-moscas): a
  mordida não repõe fome e tira 25 % da vida; quatro matam ("MORREU
  ENVENENADO"). Ela não sabe de antemão: o jogador aprende a evitar.
- **Retorno:** uma linha curta sob as barras (COMEU AMORA, BEBENDO, SEDE
  MATADA, AZEVINHO: FEZ MAL).
- **O comido some** da planta (o desenho da camada de fruto pula ele) e
  **volta pela regra da janela**: fica escondido enquanto ainda estaria
  maduro ou no chão neste ciclo; quando o calendário o leva para fora disso,
  o registro o esquece e no ano seguinte ele cresce de novo. O registro é só
  da sessão (nada vai ao save; recarregar devolve tudo); desligar
  SOBREVIVÊNCIA o limpa e o fruto volta na hora.

## Noite, sono e frio (E3)

Regra pura em [`sim/frio_sono.ts`](../../web/src/sim/frio_sono.ts) e no
passo de [`sim/necessidades.ts`](../../web/src/sim/necessidades.ts);
números provisórios no bloco `frio_sono` de
[`necessidades.json`](../../dados/necessidades.json). Só com SOBREVIVÊNCIA
ligada; desligada, nada muda (nem a energia do sprint).

- **Dormir — forma (E3b): toque no animal.** Parar não deita mais: o toque
  nela a faz deitar com o sono abaixo de 50 %, ou à noite (`luzSolar` < 0,3)
  abaixo de 80 % (DEITOU; a linha diz DORMINDO); com sono alto, SEM SONO.
  Andar ou outro toque acorda; de dia, com o sono cheio, ela acorda sozinha
  (à noite segue deitada). Sem arte nova (deitar é ficar parada).
- **Sono:** dormindo ao relento ele vai de 0 a 100 % em 8 h de jogo
  (≈ 2 min reais); **sob copa cheia ou na toca (subsolo), 2× mais rápido**
  (a copa parcial fica no meio; a cobertura é a mesma das partículas).
  Dormindo, fome e sede caem a 0,6× e o sono não cai.
- **Temperatura sentida** = ar (base da estação + ciclo do dia + estado do
  clima, a mesma do HUD) + **lugar** (GL1: latitude e altitude,
  `temperaturaMedia`) − 8 °C × molhado + 2 °C × abrigo. Na origem, a noite
  de primavera seca (~14 °C) não esfria; o inverno, a serra fria, a chuva
  molhada à noite sim.
- **Frio (ícone ❄️, E1b):** abaixo de **6 °C** sentidos acende o ícone, que
  tira 0,3 da vida por dia de jogo (pouco e constante; com os trechos cheios a
  regeneração segura) e gasta 0,04 de fome por dia e por grau abaixo — o frio
  mata zerando a fome ("MORREU DE FOME") ou, com os trechos baixos, de frio
  ("MORREU DE FRIO"). A resistência ao frio da fase (E5) divide os dois.
- **Calor (ícone ☀️, E1b):** a sentida para o calor é ar + lugar − molhado −
  4 °C de sombra (copa cheia ou toca); acima de **30 °C** acende o ícone: 0,2
  da vida por dia e 0,08 de sede por dia e por grau acima. O meio-dia de
  verão a céu aberto passa disso; a sombra ou um mergulho refrescam.
- **Molhado:** a chuva a céu aberto molha (a chuva cheia, de 0 a 1 em 20 s
  reais; a copa, a toca e — E5b — a mata do chão, peso × 0,6, abrigam),
  entrar em água a partir de 0,2 u molha na hora; seca em 90 s. Acima de
  30 % a linha diz MOLHADO. **E5b — frio e molhado:** molhada, o frio começa
  mais cedo (a sentida cai até 8 °C) e dói mais: o dano do frio cresce
  × (1 + molhado × `frio_molhado_dano_x`) — encharcada, o dobro. Teste:
  SOBREVIVÊNCIA › MOLHAR.
- **Relógio:** frio, calor e sono andam no tempo do E1 (real × RELÓGIO DE
  TESTE); deitar, molhar e secar são em segundos reais. O registro traz
  `dormindo`, `molhado`, `sentidaC` e `calorC`. Necessidades seguem fora do
  save.

## Caçadores (E4b-1)

Pelo [conceito](../conceito/nucleo.md#caçadores) (2026-12-17). Substitui o
predador genérico do [E4](#perigo-mínimo-e4) (que não nasce mais: fixo
desde o R19, `Perigo.semPredador`). Regra pura em
[`sim/cacadores.ts`](../../web/src/sim/cacadores.ts); desenho em
[`perigo_view.ts`](../../web/src/perigo_view.ts); números no bloco
`cacadores` de [`perigo.json`](../../dados/perigo.json). Só com
SOBREVIVÊNCIA. Testes em
[`e4b_cacadores.test.ts`](../../web/tests/e4b_cacadores.test.ts).

- **Um de cada, cada um no seu lugar:** o **carnívoro solitário** (corpo
  escuro, cabeça vermelho-escura) mora na **mata** (copa ≥ 0,4: bosque,
  capão); o **herbívoro de manada** (maior, pardo, com chifres e mais 3 da
  manada em volta) mora **junto da água** (lago, nascente, rio raso a 3 m).
  Nasce a 20–38 m dela, fora da área, a cada 20–60 s × relógio quando falta,
  e some a 70 m do lugar. Às vezes tem **cria** (2 filhotes no lugar:
  carnívoro 40 %, herbívoro 50 %).
- **Área:** 11 m (carnívoro) e 10 m (herbívoro) em volta do lugar. Dentro,
  ele age; fora, recua para o lugar e ignora ela por 2 s. Percebe a até 13 m.
- **Motivo → padrão** (sem ícone; a postura e o ritmo dizem):
  - **fome** (só o carnívoro): **agachado e parado** (corpo rente, cabeça
    baixa); depois de 4 s se arrasta devagar até ela; perto (≤ 4,5 m) dá o
    bote ou morde com a zona em **metade do tempo**; falhou, **persegue**;
  - **território:** **trota rodeando** entre ela e o lugar; se ela fica (ou
    encosta) 2,5 s, esbarra; ela saindo da área, ele para na borda e vigia;
  - **disputa:** com a presa dentro da área, **corre direto nela** (não na
    criatura) e a come; só esbarra se ela estiver em cima da comida;
  - **cria:** **alto e parado** entre ela e o lugar, de frente; ela insistindo
    (2,5 s ou a menos de metade do raio da cria, 7 m), investe;
  - **herbívoro:** **aviso** de 2 s (cabeça baixa, pata cavando, tremendo;
    1,2 s com cria). Ela recuando 1 m ele acalma; senão **investida** reta de
    8 m a 9 m/s; descansa 1,5 s e, se ela ficou, avisa de novo (cada
    investida gasta 1/3 do fôlego). Não sai da área.
- **Fome e fôlego:** a fome do carnívoro sobe 0,004/s (× relógio) e cai
  quando ele come a presa (−0,5) ou morde na caça (−0,25). **Saciado** só
  liga para ela dentro da área; **faminto** (≥ 0,6) caça até 8 m além. A
  corrida dele é a do predador do **B43c** (0,95 × a corrida máxima dela:
  um pouco mais lenta que o sprint dela, em qualquer fase), gasta o fôlego em 9 s e o salto gasta 0,1; sem
  fôlego, ou longe do lugar, desiste e recua.
- **Ataques com zona vermelha** (círculo ou faixa no chão, por cima de tudo;
  o fundo mostra onde cai, a carga cresce até encher e o golpe cai):

  | ataque | zona | preparação | dano | como escapa |
  |---|---|---|---|---|
  | mordida (ele para; até 1,3 m) | círculo de 0,6 m onde ela está | 0,8 s | 0,2 | andando já sai |
  | salto (2–4,5 m, ela correndo) | círculo de 0,8 m onde ele pousa | 1,0 s | 0,15 | sair antes de encher |
  | esbarrão (em movimento) | linha até 1,5 m além dela, 1 m de largura | 0,8 s | 0,06 | sair da linha |
  | investida do herbívoro | linha de 8 m, 1,2 m de largura | 1,0 s | 0,1 | pulo de lado (bote) |

  A emboscada carrega na metade. No ar (bote) ninguém acerta. O golpe que
  acerta empurra (0,5–2 m) e atordoa 0,25 s (`Corpo.levarGolpe`); a morte
  diz MORTO POR PREDADOR.
- **A dieta dela (trato base):** para o carnívoro a **herbívora é presa**
  (caçada com fome ≥ 0,5), a **onívora fica no meio** (≥ 0,7) e a
  **carnívora é concorrente** (nunca caçada por fome: território e disputa).
  O trato completo está nas [saídas (E4b-2)](#saídas-além-de-fugir-e-lutar-e4b-2).
- **Defesa dela:** marcado, o **tiro de fogo** tira 0,25 da vida dele e o
  afugenta (some e volta ao lugar 60 s × relógio depois); o **bote** tira
  0,15, o **esbarrão** da rota 0,05 e a **mordida** 0,2 — parada, a até
  1,4 m do caçador marcado, uma por segundo, gastando fome 0,02 (fome zerada:
  metade do dano). Abaixo de 0,4 da vida ele foge; zerada, morre (outro
  aparece depois). O rosnado faz hesitar 1,5 s quem não está carregando um
  golpe.
- **Testes** em ⚙ › SOBREVIVÊNCIA: **CARNÍVORO PERTO** e **HERBÍVORO PERTO**
  põem o lugar dele a 7 m dela (ela dentro da área); **MOTIVO (TESTE)**
  força NATURAL → FOME → TERRITÓRIO → DISPUTA (chama a presa) → CRIA (o
  herbívoro nunca usa fome nem disputa). CHAMAR PREDADOR E PRESA traz a
  presa e o carnívoro. O registro traz `perigo.cacadores` (estado, motivo,
  fome, fôlego, vida, ataque). Captura no navegador headless (a linha da
  investida carregando): [`docs/estudos/cacadores/`](../estudos/cacadores/).

### Saídas além de fugir e lutar (E4b-2)

Pelo [conceito](../conceito/nucleo.md#caçadores) ("como lidar, além de fugir
e lutar"). Regra em `Cacadores.saidas` ([`sim/cacadores.ts`](../../web/src/sim/cacadores.ts)),
números no bloco `cacadores.saidas` e em `cacadores.dieta` de
[`perigo.json`](../../dados/perigo.json); testes em
[`e4b2_saidas.test.ts`](../../web/tests/e4b2_saidas.test.ts). Valem nos
estados agressivos (caça, território, cria, aviso); com ele indo à comida,
não.

- **Ceder a comida:** o carnívoro caçando ou rodeando, com fome ≥ 0,3, larga
  ela pela comida que ela **largou**: a presa, o **fruto marcado** ou a carne
  do teste, a até 7 m dele, com ela a 2 m ou mais da comida (segurando a
  comida, não vale). Ele vai comer (fome −0,2 o fruto, −0,5 a carne ou a
  presa), fica 5 s comendo e ignora ela por mais 8 s. O fruto comido some do
  mundo. A disputa por conta própria continua só pela presa (carne).
- **Esconder-se:** parada no abrigo (copa ≥ 0,5, a caída deitada do R6, o
  junco do B40 — o mesmo "escondida" da microfauna), ela só é percebida a
  **2 m** (13 m fora do abrigo). Na caça, ele para onde está (perdeu a
  pista) e, depois de 1,5 s, recua e ignora ela por 5 s.
- **Usar o terreno** (cada um com o seu ponto fraco; inalcançável, ele para
  na borda encarando e desiste em 2,5 s, ignorando ela por 4 s; o golpe que
  já carregava não chega):
  - **água** (ponto fraco do **carnívoro**): ele não entra na água mais funda
    que 0,3 m (o vau já barra), nem atrás dela;
  - **desnível** (ponto fraco do **herbívoro**): um degrau de 0,8 m ou mais
    num trecho de até 1,6 m da reta entre os dois (inclinação ≥ 0,5); a
    rampa suave não conta;
  - a **ponte do R6**: ninguém sobe no tronco atrás dela;
  - **fogo entre os dois** (5 pontos da reta queimando): barra os dois.
  A água onde não dá pé e o subsolo seguem como no E4b-1 (ele recua na hora).
- **Intimidar (automático):** ela a até 5 m dele, sem recuar (afastando-se a
  menos de 0,4 m/s), a cada 1 s ele sorteia ceder. Chance = 0,15 + 0,5 ×
  (porte dela ÷ porte dele − 1) + 0,3 × (vida − 0,5) − 0,3 × fome dele − 0,3
  × proximidade do lugar (1 no lugar, 0 na borda da área) + 0,25 nos 3 s
  depois do **rosnado** + o bônus do trato; × 0,1 perto da cria; entre 0 e
  0,6. O porte é o da fase (bola de pelo 0,5, filhote 0,75, adulta 1) e o
  dele é 0,9 (carnívoro) e 1,3 (herbívoro). Sorteio abaixo da chance: ele
  recua e ignora ela 8 s; abaixo do dobro: hesita 0,8 s. Ex.: adulta, vida
  cheia, onívora, a 8 m do lugar de um carnívoro com fome 0,3 = 0,18 por
  sorteio (0,43 com o rosnado); bola de pelo, quase nada.
- **Trato pela dieta (completo):** além da fome de caça do E4b-1, para o
  carnívoro:

  | dieta dela | trato | caça por fome | intimidar | poupa (para de atacar) |
  |---|---|---|---|---|
  | herbívora | presa | fome ≥ 0,5 | −0,1 | nunca (vai até o fim) |
  | onívora | meio | fome ≥ 0,7 | 0 | vida < 0,15, se ele não estiver faminto |
  | carnívora | concorrente | nunca | +0,15 | vida < 0,35 (briga e expulsa, não mata) |

  Poupar vale na caça e no território, não na defesa da cria.
- **Testes** em ⚙ › SOBREVIVÊNCIA: **OFERECER
  COMIDA** (carne no chão onde ela está e o carnívoro faminto caçando:
  saia de perto); **ESCONDER PERTO DO CARNÍVORO** (ela vai à copa ou caída
  mais perto, a até 18 m, e o carnívoro caça); **TERRENO: ÁGUA OU PONTE**
  (ela vai à ponte ou à água com mais de 0,4 m mais perto, a até 24 m, e o
  carnívoro caça); **INTIMIDAR: FICAR FIRME** (o carnívoro rodeando no
  território, sem fome); **TRATO PELA DIETA** (o carnívoro com fome 0,75 e o
  trato da dieta atual no rótulo). O registro traz `comida` e
  `chanceIntimidar` em `perigo.cacadores`.

## Perigo mínimo (E4)

Regra pura em [`sim/perigo.ts`](../../web/src/sim/perigo.ts); malhas em
[`perigo_view.ts`](../../web/src/perigo_view.ts); números provisórios em
[`perigo.json`](../../dados/perigo.json). Só existe com **SOBREVIVÊNCIA**
ligada: desligada (ou morto), nada aparece, nada morde e nada queima.
Posições em coordenada de mundo (célula = metro), sem arte nova. Desde o
E4b-1 o predador genérico não nasce (o botão CAÇADORES saiu no R19): são os
[caçadores](#caçadores-e4b-1). A presa e o fogo seguem iguais.

- **Predador** (cápsula escura com cabeça vermelha): aparece a cada 70–160 s
  (vezes o RELÓGIO DE TESTE), a qualquer hora, a 13 m, e morde a 1,1 m: 0,2
  de vida a cada 1,4 s (parado, morre em ≈ 6 s, "MORTO POR PREDADOR").
  **Corrida** (B43, operador 2026-12-17): relativa à dela — 0,95 × a
  corrida máxima dela (`fracao_da_corrida_dela`), a corrida máxima sendo o
  sprint cheio × a velocidade da fase × o traço de velocidade do E5
  (`corridaMaxima` em `sim/perigo.ts`; o cansaço da sede zerada não entra).
  Adulta sem traço: ela 5,84 m/s, ele 5,55; filhote 4,96 / 4,71; bola de
  pelo 4,09 / 3,88. Ele só a alcança desprevenida (parada, andando,
  trotando) ou quando ela para de correr no máximo. Escapa-se **correndo**
  (depois de chegar a menos de 4,5 m, se o lobo abre mais que isso ele
  desiste — no sprint cheio a distância abre devagar, 5 % da corrida —;
  desde o E1b o sprint só gasta sede (sem SOBREVIVÊNCIA não há predador);
  trotando ele segue mordendo), **pulando** perto dele (perde o rastro
  por 2,5 s e não morde no ar) ou na **água funda** / no subsolo (não entra,
  não morde e desiste em 3 s). Também desiste depois de 30 s e foge do fogo.
- **Presa** (bolinha clara): aparece a cada 35–80 s a 8 m, vaga devagar e,
  com o lobo a menos de 5 m, foge a 4,4 m/s por 4 s e cansa (2,2 m/s) por
  4 s: o trote não a alcança na fuga, o sprint sim. Pegá-la é comê-la:
  +0,35 de fome (dieta onívora). Some em 2 min, longe (28 m) ou no fogo.
- **Fogo** ([`sim/fogo.ts`](../../web/src/sim/fogo.ts)): estar numa célula
  queimando acende a queimadura (E1b: ícone por 4 s, 0,03 da vida por
  segundo, "QUEIMADO"; antes tirava 0,25 por segundo).
- Predador e presa não entram em água funda nem em célula não andável e
  contornam com desvios curtos; fora da janela carregada ficam parados.
- O registro traz `perigo` (estado de cada um e os relógios de aparecer).

## Fases e relatório (E5b)

Refaz o E5 pelo [conceito](../conceito/nucleo.md#fases-e-relatório)
(2026-12-17). Regra pura em [`sim/fases.ts`](../../web/src/sim/fases.ts);
painel, vivência e botões em [`sobrevivencia.ts`](../../web/src/sobrevivencia.ts);
números provisórios no bloco `fases` de
[`necessidades.json`](../../dados/necessidades.json). Só com
**SOBREVIVÊNCIA** ligada: desligada, o lobo tem o tamanho e os números de
sempre e não há relatório.

- **Fases:** **bola de pelo** (0,5× do tamanho; velocidade 0,7×, pulo 0,6×,
  resistência ao frio 0,7×, dano 0,6×) até o dia 7 de idade, **filhote**
  (0,75× / 0,85× / 0,8× / 0,85× / 0,8×) até o dia 14, depois **adulto** (1×).
  Cada fase dura **uma troca de lua** (7 dias de jogo): a lua que fecha a
  fase aplica o tema dela. A idade corre no tempo do E1 (real × RELÓGIO DE
  TESTE): a 1× a lua troca a cada ~45 min reais; a 60×, a cada ~45 s.
- **Vivência:** o que ela faz conta no **dia** (desde a manhã, luz > 0,6) e
  na **semana** (desde a lua), em segundos reais ou vezes: correr, andar,
  nadar, passar frio, correr sobre a água (s); pular/bote, caçar (mordida,
  presa, microfauna), comer fruta, pastar, fogo, vento, cratera (vezes). O
  placar de cada vivência é quantidade ÷ `ref` (ex.: 20 s correndo = 1).
- **Relatório:** só quando ela **dorme à noite** (B43: toque ou desmaio;
  luz < 0,3; uma vez por noite, rearma com a luz > 0,6). O jogo pausa; o
  painel mostra fase, dia, dias até a lua, os números, o que ela fez hoje
  ("CORREU 60 s · PULOU 16×") e **3 opções do tema da fase** — as que mais
  casam com o dia, depois a semana, depois a ordem dos dados. Cada opção traz
  o nome da evolução e o efeito ("PATAS LONGAS — CORRER −20 % SEDE ·
  VELOCIDADE +10 %") e o peso que já tem. Embaixo, as evoluções da vida.
- **Noites acumulam, a lua aplica:** a escolha soma **1** de peso à opção
  (`peso_escolha`); na troca de lua a vivência da semana soma **2**
  (`peso_vivencia`, repartido pelo placar) e uma opção é **sorteada pelos
  pesos** — favorece, não garante. Sem escolhas, a vivência decide sozinha;
  sem nada, a lua passa e nada muda. O painel TROCA DA LUA mostra o que mudou
  e os pesos; SEGUIR fecha.
- **Três camadas por mudança:** **especialização** (multiplica a receita de
  gasto da barra: `"sprint.sede": 0,8` = correr gasta 20 % menos sede;
  vale para as ações, os eventos, a água da corrida e a fome do frio),
  **adaptação** (soma ao número da fase: velocidade, pulo, resistência ao
  frio, dano) e **evolução** (nome e efeito escritos; o modelo do lobo não
  muda).
- **Tema por fase:**
  - bola de pelo → **arquétipo** (classe de parte): PATAS LONGAS, ANCAS
    FORTES, PATAS ESPALMADAS (locomoção), PELO DENSO (cobertura),
    MANDÍBULA FORTE, FOCINHO DOCE, ESTÔMAGO DE CAPIM (dieta), FARO DE TRILHA
    (sentidos), GLÂNDULA ELEMENTAL (órgão);
  - filhote → **elemento inicial** (fogo, água, vento, cratera; puxados pelo
    uso da habilidade e por vivências vizinhas, ex.: frio e caça → fogo); a
    habilidade dele gasta 25 % menos fome. No jogo, libera uma habilidade e
    mais uma a cada 7 dias (`libera_dias`, só no texto); **no teste as quatro
    seguem liberadas no seletor**;
  - adulto → **desempenho** (PASSADA LONGA, IMPULSO, BOTE CERTEIRO, SANGUE
    QUENTE, BRAÇADA, FÔLEGO DE ANDARILHA, DIGESTÃO LENTA, DOMÍNIO DO
    ELEMENTO) e, em 15 % dos relatórios (`segundo_elemento_chance`), a 3ª
    opção vira o **segundo elemento**.
- **Aperfeiçoamento do adulto:** usar a ação melhora o número dela, sem
  mudar o corpo: correr +0,05 % de velocidade por segundo (teto +10 %),
  pular +0,4 % de pulo por vez (teto +10 %), caçar +1 % de dano por vez (teto
  +15 %).
- **No corpo:** `fatorVelocidade` multiplica marcha e trote (e a corrida do
  predador segue 0,95 da dela, B43c), `fatorPulo` a altura do pulo, e o
  **dano** multiplica os golpes dela nos caçadores (mordida, bote, esbarrão,
  fogo).
- **Botões** (⚙ › SOBREVIVÊNCIA): ABRIR RELATÓRIO AGORA (com a vivência do
  dia até ali), PULAR PARA A TROCA DA LUA (pula a idade e aplica), FASE
  (TESTE) (bola de pelo → filhote → adulto; as mudanças ficam) e MOLHAR.
- **Morte:** zera idade, vivência, pesos e mudanças; o recomeço é a bola de
  pelo. A morte apaga a vida salva ([E5c](#salvar-a-vida-e5c)).
- O registro (`sobrevivencia`) traz `fase`, `tema`, `idadeDias`,
  `relatorio`, `opcoes`, `escolhas`, `pesos`, `luas`, `mudancas`,
  `elementos`, `receita`, `vivenciaDia` e `fatores`.

## Salvar a vida (E5c)

Recarregar a página continua a mesma vida (`sim/salvar_vida.ts`, regra pura;
`salvar_vida_view.ts`, a gravação; [conceito](../conceito/nucleo.md#esqueleto-jogável)).

- **Chave:** `galapago-vida-v1` no `localStorage`, com `versao: 1` dentro.
  Save de outra versão ou corrompido: vida nova, aviso no console
  (`E5c: …`) e a chave apagada. Campo estranho num save válido é preso à
  faixa ou vira o começo, sem quebrar.
- **Entra:** vida, fome, sede, sono; veneno, queimadura, apagada, dormindo e
  molhada; idade (e a fase que sai dela), vivência do dia, da semana e do
  adulto, escolhas e pesos da semana, mudanças das luas e o relatório aberto
  (volta aberto, com as mesmas 3 opções); afinidade (a de verdade, não a
  travada pelo botão de teste) e recusas; o relógio do jogo
  (`Tempo.segundos`: dia, hora, estação e lua); a **posição e o rumo** dela
  com o canto da janela, na mesma semente — o PWA aberto sem `?x=&z=` monta
  a janela em volta dela. Outra semente: a vida volta, o lugar é o início.
- **Não entra:** caçadores e microfauna (voltam pela regra da janela), o
  comido no mundo e as opções de ⚙ (cada uma tem a chave dela).
- **Quando grava:** a cada 4 s (`INTERVALO_SALVAR_S`), em
  `visibilitychange` (aba escondida) e em `pagehide`; só com a
  SOBREVIVÊNCIA ligada. **A morte apaga** a chave na hora.
- **Botões** (⚙ › SOBREVIVÊNCIA): RECARREGAR E CONFERIR (grava, recarrega e
  mostra no topo o que voltou: fase, dia, barra, escolhas, pesos, mudanças,
  recusas e se o lugar voltou; toque some) e APAGAR VIDA SALVA (pede
  confirmação, apaga e recomeça como bola de pelo no início).
