> **v0.48.1.**
>
> **CONTRATO DO PORT — build Godot v0.48.1 (2026-11-29).** Este é o controle do build atual que será portado.
> O conceito v2 muda a narrativa, mas **não descarta** este sistema: ele entra
> na versão web. A comunicação sensorial de [`comunicacao.md`](comunicacao.md)
> é conteúdo futuro, não substituta desta fase.

# Gestos e ações — como a criatura se move e age

> Regra toda em `sim/` (testada) e nas tabelas `dados/gestos.json` +
> `dados/acoes.json` (editáveis); `jogo/` lê os contatos e desenha. **v0.48.1.**

## O fluxo

```
dedos (toque real ou demo roteirizada — mesmo caminho)
  → sim/gestos.gd   : UM dedo = caminho · toque · toque duplo · segurar
  → sim/comandos.gd : traduz o gesto em COMANDO (ação + alvo no mundo)
  → sim/corpo.gd    : ROTA ao vivo (estrada) + marcas (batida) +
                      MARCA do alvo (tiro/golpe) + PERSEGUIÇÃO + AUTONOMIA
```

Tempo **simulado** (`tempo_ms`): teste, demo e oráculo são determinísticos.

## A regra de ouro: um dedo faz tudo

| gesto | vira |
|---|---|
| **1 dedo arrastando** (acima de 16 px) | **caminho**, desenhado **AO VIVO** (sem espera) |
| **laço** no caminho | **só caminho** — a rota é andada e nada acende. A onda em área do laço foi desligada na v0.11.5 e **removida em 2026-11-27** (com o `sim/formas.gd`) |
| **bico** (ida e volta brusca, em "T" ou "V") | **v0.11: o bico é ANDADO** — o traço é obedecido como foi desenhado, nada é ignorado |
| **levar o fim do caminho até o alvo** | ele fica **MARCADO** (um "X" amarelo que anda com ele); a marca vale para o **tiro** e para o **golpe físico** — e está ligada ao caminho. **v0.11.4:** a marca segue a **PONTA** do traço — passar por cima e **seguir longe** não marca (não há volta para bater) |
| **passar por cima** de um alvo com a linha | **batida/empurrão** ao chegar naquele ponto (embalo longo) |
| **terminar o caminho** com alvo marcado | o animal **vai atrás** (perseguição final) e só bate **ao chegar perto**. Com o destino longe do alvo **não há marca** e ele **não volta** (v0.11.4) |
| **segurar** | **com caminho → CORRER**: o **SPRINT CONTÍNUO** enquanto o dedo fica (`sprint.fator` 1,7×), gastando a **energia** (`sprint.gasto_s` 0,45/s, que recupera `sprint.recarga_s` 0,22/s); ao soltar, a **CAUDA** (`sprint.cauda_s`, 0,60 s) mantém o embalo em queda de 1,7× até 1,0×. **Sem caminho → habilidade em si mesmo** (cavar), no limiar do segurar (380 ms). O segurar **cancela uma carga** de tiro em curso |
| **toque simples** | **TIRO carregado com TEMPO CONFIGURÁVEL**: o toque começa o **PREPARO** e o animal **para**. O tempo vem do **slider da HUD** (`corpo.carga_tiro_s`): **0 a 1,5 s**, padrão **0,5 s** (`combate.tiro_carga_s`), teto `combate.tiro_carga_max_s` (**1,5 s**). **O tempo define o TAMANHO/FORÇA do tiro**: **0 s = tiro BASE 9 px de raio / 280 de alcance / 24 de empurrão, instantâneo, sem preparo**; **0,5 s = 10,5 / 336 / 32**; **1,5 s = MÁXIMO 13,5 / 448 / 48**. O disparo sai **sozinho** ao completar o tempo, no **alvo marcado vivo** ou no **fim do caminho** — **nunca** na direção do toque. Sem rota e sem alvo não atira (`"recusado: sem destino"`, a carga nem começa). O **preenchimento da barra/anel é o PREPARO**, não o tamanho. A recarga (`tiro_recarga_s`, 1 s) segura o próximo toque; o toque fica **pendente** pela janela do duplo (280 ms) |
| **toque duplo** | **PULO**. **v0.11.4:** o pulo pedido **durante o ar** entra na **FILA** e sai no quadro em que o anterior pousa (`pular.buffer_s`) — pulsos seguidos emendam sem atraso. **v0.13:** com o **PULO AUTO** ligado (botão da HUD), o corpo pula sozinho o degrau de **1 nível** quando o caminho continua — ver a seção própria |

**Dois dedos controlam a câmera** (v0.44): a pinça ajusta a aproximação
**continuamente** — a altura ortográfica visível vai de **25 a 8 unidades** e
para **em qualquer ponto**, mantendo o valor ao soltar os dedos. Ela cancela o
gesto em curso e bloqueia os dedos até todos serem levantados; não é ataque nem
pulo. **Só existe um modo de comando**: um dedo arrastando desenha o caminho
igual em qualquer aproximação — o antigo joystick/controle relativo da vista
íntima (v0.20) foi **removido**. Não há ação de salto ou ataque exclusiva de uma
vista, e a HUD de teste permanece disponível em toda a faixa (só o CONFIG a
esconde). A captura do segundo dedo sobre a HUD após o primeiro no mundo existe,
mas a ordem inversa (primeiro sobre botão, segundo no mundo) permanece sem
arbitragem segura comprovada.

### Câmera automática: borda, zoom e visão (2026-12-01)

- **Giro automático em direção à ponta do caminho**: com atraso inicial de 0,7 s,
  tau 1,2 s e teto de 45°/s. Quando a ponta chega às **laterais da tela**
  (`|NDC.x| > 0,45`), o atraso cai até 10× mais rápido, o tau desce para 0,35 s
  e o teto sobe para **215°/s** — no retrato, dá espaço para continuar o traço
  lateral. O reforço é cheio durante o desenho e 60% ao seguir um caminho fechado.
- **Distância mínima para girar escala com o zoom**:
  `distanciaMinimaCameraAuto(altura)` vai de **10 px** na altura 8 a **56 px** na
  25 (linear) — no zoom próximo, caminhos curtos já viram a câmera.
- **Cone no zoom próximo (inalterado)**: o cone de antes, que estava bom e
  continua idêntico. Nasce no animal e abre por ângulo `raio =
  max(cone_raio_min; tan(25°)·max(0; distância − cone_folga))`; a força é
  `smoothstep(0,55; 0,95; t)` (t = (25−altura)/17). Descarta por dither — é o
  sistema do zoom íntimo.
- **Clareira cilíndrica no zoom afastado**: um cilindro no eixo câmera→animal
  (o MESMO eixo do cone) atravessa a vegetação. O shader mede a distância
  **perpendicular** do fragmento a esse eixo (`oclusaoPerp`) e, dentro do raio,
  descarta **todos** os fragmentos: transparência **total**, sem dither, sem
  máscara, sem textura e sem gradiente espacial, com borda de **corte limpo**
  (círculo). Como o eixo é o da câmera, o buraco fica centrado na posição do
  **animal na tela** para qualquer yaw ou pitch — foi o que corrigiu o disco de
  chão aparecendo deslocado para cima do bicho na câmera inclinada.
- **Entrada suave no tempo**: o raio efetivo é `raioClareira(altura) ·
  pesoClareira(altura)`, com `pesoClareira = 1 − smoothstep(0,35; 0,70; t)` (1
  no afastado, 0 no íntimo); como a altura do zoom varia contínua, o buraco
  abre e fecha junto com o zoom — sem máscara, sem upload, sem dither.
- **Transição**: o cone vale de t=0,55 a 0,95 e a clareira de 1 a 0 entre 0,35
  e 0,70; elas se **sobrepõem** de 0,55 a 0,70, então não existe altura do zoom
  sem nenhuma transparência.
- **Só árvores**: copa (`leafTree`) e casca (`barkMat`). Arbustos, sub-bosque,
  capim e grama **não** recebem; a casca só participa acima de `tronco_min_y`
  (pedra e tronco caído ficam).
- **Zoom e clareira**: `raio_far` **2,4** (altura 25) → `raio_perto` **4,0**
  (altura 8). Nada de máscara, textura ou reenvio à GPU: a clareira é uma conta
  por fragmento no shader.
- Números em [`dados/camera3d.json`](../../dados/camera3d.json) → `clareira`
  (`cone_*`, `raio_far`, `raio_perto`, `tronco_min_y`); a conta vive em
  `web/src/oclusao_view.ts`.

**Não há efeito de esquiva.** Esquivar é **caminhar**: o tempo lento do desenho
e a rampa de aceleração já dão a janela de reação; a criatura desvia andando.
Defesa também saiu (não há gesto para ela).

## A rampa de aceleração (v0.18)

Toda caminhada **NOVA** começa devagar e acelera: a criatura sai a **~15%** da
velocidade e chega a **100%** em `rota.rampa_s` (**0,30 s**), com curva
**smoothstep** (`_fator_rampa` em `sim/corpo.gd`). **Não há pausa de saída** —
o animal **anda enquanto o dedo desenha**; a rampa é o começo suave no lugar do
antigo delay (a pausa de 0,35 s da v0.17 foi **removida**).

- a rampa **rearma num caminho NOVO de CAMINHADA** (`tracar(inicio=true)` e o
  comando de `mover`): o **traço ao vivo que cresce não reinicia** a rampa, e
  **retomar** depois de um tiro, de um contorno ou de um pulo também **não**
  reinicia. Já em **trote**, o caminho novo mantém a velocidade da corrida
  (sem rearmar a rampa) — ver "A marcha pelo tamanho do caminho";
- o relógio da rampa só anda quando a criatura anda de fato: **carregar o tiro
  e a pausa do disparo não a consomem** (ela continua de onde parou);
- **não é a mesma coisa** que o tempo lento do desenho: `planejamento`
  (escala 0,35×, retomada de 0,45 s) desacelera o **MUNDO** enquanto o dedo
  desenha; a rampa é da **caminhada**;
- a frenagem depois do fim continua sendo a **inércia** (`freio_extra_px`),
  agora maior no **sprint do segurar** (ou na cauda), não mais num toque;
- **a inércia ainda é marcha**: a animação continua em Walk/Gallop enquanto o
  corpo desliza e só entra em Idle quando ele para (2026-11-29 — antes o lobo
  trocava para Idle no fim da rota e "travava escorregando");
- **pausa depois do caminho**: terminada a inércia, a criatura fica parada
  `rota.auto_espera_s` (**5 s**) antes de a autonomia (vagar/parar, sorteada)
  agir — o operador pediu em 2026-11-29; um caminho novo durante a pausa corta
  a espera.

## A marcha pelo tamanho do caminho (v0.45)

O **tamanho do traço** decide a marcha, e as velocidades foram calibradas com a
passada real dos clipes (Walk `0,52` e Gallop `0,93` unidade por ciclo), então o
pé não patina:

- caminho até `mover.caminhada_max_px` (**45 px**, ≈ o comprimento do corpo) é
  **CAMINHADA**: `mover.velocidade_caminhada` (**28 px/s**) e o clipe **Walk**;
- caminho maior que isso é **TROTE**: `mover.velocidade` (**110 px/s**) e o
  clipe **Gallop**;
- o traço ao vivo só **promove**: nasce curto (caminhada) e, ao crescer além do
  corpo, vira trote. O trote **trava** até a rota acabar: um traço novo e curto
  desenhado durante a corrida **não rebaixa a marcha nem rearma a rampa** —
  quem já corre segue correndo na mesma velocidade;
- correr acelerado (**segurar**) **força o trote**, mesmo num caminho curto;
- só sair do repouso (ou vaguear) decide a marcha de novo;
- **a passada acompanha a velocidade real (2026-11-29)**: o clipe de marcha
  acelera/desacelera junto com o corpo (neve funda 0,65×, rampa, inércia,
  sprint e vaguear), medindo o deslocamento do quadro. Sem isso o pé patinava
  sempre que a velocidade não era a nominal (28 px/s no Walk, 110 no Gallop);
- **andar não é só rota**: inércia de chegada, perseguição final e o vaguear
  da autonomia também escolhem Walk/Gallop. Antes o clipe caía em Idle e o lobo
  "travava duro" escorregando pelo chão.

## O caminho (um dedo): sem espera, ao vivo, com origem congelada

1. O primeiro dedo desce e a **origem** é congelada: a posição da criatura
   NAQUELE instante (e o mapa tela→mundo daquele instante). A linha **não anda
   junto com o animal** nem com a câmera enquanto o dedo desenha. **Segurar que
   vira desenho:** se o traço nasce de um **segurar** que se move sem levantar
   o dedo, a origem é **recongelada na posição ATUAL** (ver "Correr").
2. Passou de `desenho_min_px` (16 px), **já é caminho** — não há espera. A rota
   é refeita a cada quadro e a criatura **já anda por ela**, atrás do traço.
3. Se ela se mexeu até o traço começar, o primeiro trecho da rota a **traz de
   volta ao começo**.
4. Ao soltar, a rota é fechada com o último trecho — **sem pausa**: a criatura
   já vinha andando (a rampa do início é o único amaciamento). O **alvo** é
   marcado **durante** o caminho: quando a ponta do traço
   alcança um adversário, ele fica marcado (e a marca **anda com ele**, ligada a
   este caminho).
5. **Sensibilidade por direção (2026-11-30)**: o MESMO arrasto de tela rende
   mais traço quando o dedo anda para os **lados** ou para **baixo**: **2×**.
   Para **cima** fica **1×** — é a direção com folga no retrato. O fator é
   contínuo e sai do delta de TELA, `1 + max(|dx|, max(0, dy)) / comprimento`,
   então a diagonal mistura (45° para o lado e para baixo ≈ **1,7×**). No
   retrato, o traço lateral e o para baixo param de morrer na borda antes de a
   câmera girar. O port web usa base **1** (o `desenho.ganho` 1,6 do contrato
   Godot não é aplicado).

### Estrada, caminho orgânico e inércia (v0.9.1+ / v0.11.3)

A linha desenhada é o **eixo de uma ESTRADA**, não a risca que a criatura pisa:

- a criatura anda **por dentro da faixa** (`estrada_largura_px` = 30 px, ±15):
  pode ir mais à esquerda, mais à direita ou no centro;
- o desvio lateral é uma **onda suave** (`estrada_desvio_px` = 9 px, dois
  períodos de `estrada_onda_px` 120 e `estrada_onda2_px` 47, com fases
  sorteadas pela semente): o caminho do animal **não fica retilíneo**;
- ela **mira o ponto mais LONGE da estrada que a VISÃO alcança andando**
  (`olhar_px` = 22 px de horizonte, amostras de 2 px) e só aceita o que está
  **NA FRENTE** do sentido atual. É o que faz a criatura **contornar** a curva
  em vez de cortar a corda por dentro de uma pedra/beira de mar — e o que faz
  ela **chegar na ponta do bico** em vez de virar antes;
- o **desvio orgânico lateral** só vale se o ponto desviado também for
  alcançável: perto da barreira ele volta ao eixo da estrada;
- a criatura vai até o **fim na velocidade normal**. A frenagem é uma
  **INÉRCIA curta DEPOIS do fim** (`freio_extra_px` = 16 px, ~0,3 s), fora da
  rota: ela passa do último ponto e para logo adiante. No **sprint do
  segurar** (ou na cauda) a frenagem é um pouco maior (`freio_sprint_x` = 1,6×,
  ~26 px). `parada_px` = 4 é a folga para virar `rota:fim`;
- **v0.10+:** com ALVO MARCADO o fim não freia: começa a perseguição/golpe.

Um tronco no caminho: o alvo à frente **pula** o ponto que cai dentro dele e a
criatura contorna com o leque de desvios; o **lado** é mantido (histerese), mas
se aquele lado não passar ela **tenta o outro** — nunca fica presa na beirada.

### Água, rocha e DESNÍVEL (v0.11.2 / v0.11.3)

A mesma regra do tronco vale para **qualquer barreira** que o traço atravesse
— água, rocha e **encosta/desnível** — **quando a rota volta a um ponto
alcançável**:

- a barreira é lida como **"não dá para ANDAR"** (`Mundo.caminho_livre` entre
  as amostras da rota, de 4 px): pega água, rocha, **degrau de altura > 0,5**
  e canto diagonal — não só o `bloqueio` de terreno;
- se a rota entra na barreira **perto do horizonte** (`olhar_px` + 24 px) e
  encontra um ponto **andável e de nível alcançável** (mesmo nível ±0,5, ou
  mais baixo) **de volta**, a criatura entende que o destino não é a barreira:
  **mira a continuação** e usa o **mesmo leque de desvios**. O topo de um
  barranco (mais alto) não conta como continuação; a volta por baixo/rampa
  conta;
- a continuação precisa estar a **`contorno_raio_px` = 128 px** do animal (raio
  x próximo, ~4 células) e a **`contorno_alcance_px` = 260 px** de arco — um
  rio/lago/encosta longe demais fica de fora;
- **se a rota termina no bloqueio**, não há continuação: para na fronteira. O
  **PULO** é o que atravessa (e enquanto está no ar a checagem do chão é
  ignorada, como já era);
- **teimosia limitada:** um contorno que roda `desvio_teimoso_apos` = 36
  passos sem a rota andar 6 px para na fronteira em vez de ficar indo e
  voltando no muro. Um caminho novo ou um pulo reinicia.

### Direção estável (v0.11.3)

O alvo da estrada pode andar 2 px de um quadro para o outro; a criatura não
pisca a direção por causa disso:

- `_dir_suave` filtra a direção de **andar** e `_olhar_suave` a direção
  **desenhada** (`giro_suavidade` = 10/s, `giro_max_graus_s` = 720°/s): no
  máximo ~24° por quadro a 30 fps (12° a 60 fps);
- o **ângulo do contorno** é mantido (`_desvio_angulo`): o leque tenta o mesmo
  ângulo do quadro anterior antes de escolher outro, então o desvio vira uma
  linha estável em vez de uma escolha nova a cada quadro;
- o passo REAL continua sendo o do desvio (a segurança de não entrar na
  barreira é do `_passo_com_desvio`); a suavização é da direção, não da
  checagem de colisão.

### Amontoados e laços minúsculos (v0.11.1)

O traço tem ruído: um laço de 20 px, um cruzamento de passagem, um vai-e-volta
nervoso. Andar isso não parece intenção — parece tremida, e ainda pode acender
a área por engano. Depois do Douglas-Peucker:

- **`Trajetoria.limpar_amontoados`** corta o trecho que sai e **volta para
  dentro de `amontoado_raio_px` = 24 px** em menos de
  `amontoado_janela_px` = 100 px de arco (a **zona do tamanho do animal**); a
  rota liga o ponto anterior direto ao ponto de retorno. O corte só é aceito se
  o atalho for **andável** (`mundo.caminho_livre`);
- o teste é o **RETORNO**, não a proximidade: o arco precisa ser bem maior do
  que a distância líquida (`arco ≥ d·1,8 + 12`) — reta e curva de verdade não
  são tocadas;

### O laço e o bico são ANDADOS (v0.11.1)

Duas peças garantem que o traço não seja "cortado" no cruzamento:

- **projeção com continuidade**: o ponto da rota onde a criatura está custa
  `distância + 0,25 × |arco − arco_esperado|`; num cruzamento (ou num bico,
  cujos dois braços são a MESMA linha) ela continua o braço que já andava em
  vez de pular para a volta. Um teto de segurança limita o avanço por quadro;
- **alvo na frente**: o alvo da estrada precisa estar no sentido do trecho
  atual; no bico, o braço de volta fica atrás e é rejeitado até ela cruzar a
  ponta. Na volta, a projeção já está do outro lado e ela segue.

### Desconto inicial

Ao começar um traço é comum um pequeno **vai e volta**; obedecer isso faz a
criatura ir e voltar antes de seguir. `sim/trajetoria.descontar_inicio`
descarta esse trecho (volta de verdade ≥ 6 px, dentro de
`desconto_janela_px` = 140 px, alinhando a `desconto_raio_px` = 44 px).

**v0.11:** o espinho (bico) é **andado** como foi desenhado; o desconto inicial
continua valendo só para o tremor do começo (um bico grande no começo não é
cortado porque o desconto só mexe no primeiro vai-e-volta curto).

### Pontos de referência, não o traço inteiro

O traço é reduzido com Douglas-Peucker (`Trajetoria.simplificar`,
`simplificar_px` = 10). **v0.9:** a distância é ao **segmento**, não à reta
infinita — um ponto que passa da PONTA do segmento conta como desvio. É o que
mantém a **ponta de um bico** na rota (na reta infinita a ida e a volta se
anulavam e a criatura nunca chegava a fazer o espinho).

A criatura procura a rota **em ordem**, mirando o ponto mais longe que a visão
alcança. Em **objetos** (troncos) ela contorna com um leque de pequenos desvios
(com o lado mantido; se não passar, troca de lado); **terreno** (água/rocha)
também é contornado **quando a rota volta à terra perto** (v0.11.2); se a rota
termina no bloqueio — ou a continuação está longe/fora do raio — é barreira de
verdade: para e espera, e a rota **não é apagada** (um pulo passa por cima e
retoma). A criatura **não corta a curva** da rota: se a linha passa perto da
água e faz a volta, ela segue a linha, não a corda.

### A LINHA do caminho (v0.9.2 / v0.11.3)

A linha desenhada mostra o **traço real do dedo** — os pontos **densos** do
desenho, não a rota simplificada (que traçava retas entre os pontos de
referência e ficava quebrada):

- **contínua**: os pontinhos seguem a curva de verdade (o espaçamento é por
  ARCO, então não há "emenda" de retas);
- **pontilhada**, **escura e transparente** (azul-quase-preto a 55%) e **no
  chão** (`z_index` 1, embaixo dos objetos e da criatura);
- a **rota** (a estrada) continua sendo a referência do movimento — a linha é o
  desenho, o animal anda dentro da faixa;
- **v0.11.3: a linha APAGA o trecho já andado.** `sim/corpo.gd` projeta a
  criatura no traço cru (`traco_t`, contínuo e sem voltar) e `jogo/trilha.gd`
  desenha só do corte para a frente, com um **rabinho de fade** de 22 px atrás.
  O que já passou some; o caminho à frente fica inteiro.

## O ataque nasce do desenho

O leitor de formas (`sim/formas.gd`) e a **onda do laço** saíram em
2026-11-27 (decisão do operador); o que o traço faz de ataque está no
`sim/corpo.gd`: a **travessia** (passar por cima → batida, a até
`combate.batida_gatilho_px` do ponto) e o **fim no alvo** (marca, abaixo).

- **O bico é andado.** O espinho faz parte do traço: a criatura sai, vai até a
  ponta e volta, como desenhado. (v0.10 ele era ignorado; v0.11 não é mais.)
- **O laço é andado**: desenhar um círculo é só caminho.

## A MARCA do alvo e o TIRO CARREGADO (v0.10/v0.19)

O jogador **leva o fim do caminho até o alvo** (durante o desenho ou a
caminhada): quando a ponta do traço alcança um adversário, ele fica **marcado**
("X" amarelo no inimigo, andando com ele). A marca é **ligada ao caminho**.

O **toque** é o tiro (v0.18/v0.19). O toque **começa o PREPARO**; o dedo **não**
escolhe a direção:

- **com alvo marcado VIVO**: automira nele — a posição **de agora** (a marca
  anda com ele). O ponto onde o dedo desceu **não** muda a direção;
- **sem marca**: o **DESTINO FINAL do caminho** — o último ponto da rota,
  capturado no começo do preparo. Se o alvo marcado sumir antes do disparo, a
  marca cai e vale o destino capturado;
- **sem rota e sem alvo**: o **tiro** em si responde `"recusado: sem destino"`
  e a carga **nem começa** — não se atira "no dedo"; e o **segurar** sem
  caminho/alvo é a **HABILIDADE** (cavar), não um tiro.

O animal **para** para carregar (a rota fica guardada e ele **retoma** depois
do tiro). O **tempo do preparo** é o do slider da HUD: `corpo.carga_tiro_s`
nasce de `combate.tiro_carga_s` (**0,5 s**, o padrão) e vai até
`combate.tiro_carga_max_s` (**1,5 s**, lido por `corpo.tiro_carga_max_s()`).
**O tempo escolhido é o TAMANHO/FORÇA do tiro** — a carga que o disparo usa é
`carga_tiro_s / tiro_carga_max_s()` (0 a 1). Com **0 s** não há preparo: o tiro
é **BASE** (9/280/24) e sai **na hora** (`"ok: tiro"`, sem estado de
"CARREGANDO"). Nos outros tempos o disparo sai **sozinho** ao completar o
tempo — soltar o dedo **não** dispara nem cancela. Depois do disparo o animal
faz a pausa curta `tiro_pausa_s` (0,25 s) e a recarga `tiro_recarga_s` (1 s)
segura o próximo toque.

| tempo de preparo | carga (`carga_tiro_s / tiro_carga_max_s`) | raio | alcance | empurrão |
|---|---|---|---|---|
| **0 s** (instantâneo) | 0,00 | **9 px** (base) | **280 px** | **24 px** |
| **0,5 s** (padrão) | 0,33 | **10,5 px** | **336 px** | **32 px** |
| **0,75 s** | 0,50 | **11,25 px** | **364 px** | **36 px** |
| **1,5 s** (máximo) | 1,00 | **13,5 px** | **448 px** | **48 px** |

| grandeza | dado bruto | multiplicador no teto | chave |
|---|---|---|---|
| `raio` | 9 px | 13,5 px | `tiro_carga_raio_x` 1,5 |
| `alcance` | 280 px | 448 px | `tiro_carga_alcance_x` 1,6 |
| `empurrão` | 24 px | 48 px | `tiro_carga_empurrao_x` 2,0 |

A escala é **linear**:
`1 + (x − 1) × (carga_tiro_s / tiro_carga_max_s)`, com `x` o multiplicador de
cada grandeza. O 9/280/24 é o **dado bruto** do projétil (a régua que o tempo
multiplica) e só sai inteiro com o preparo em **0 s**; o teto de 1,5 s sai com
**13,5 / 448 / 48**. O projétil base é `tiro_velocidade` 420 px/s e para no
primeiro alvo. Um **toque durante a recarga** é recusado
(`"recusado: recarga"`) e a caminhada segue.

**Desde a v0.48.0 o tiro é uma BOLA DE ÁGUA por padrão** (teste do sistema de
água do P27): a mesma carga também define o **volume** (`tiro_agua_volume`
0,35 × `tiro_carga_agua_x` 2,5) e o **raio do respingo** (`tiro_agua_raio`
0,9 × `tiro_carga_agua_raio_x` 1,4), que caem no campo ao fim do voo; o raio,
o empurrão e a recarga do projétil não mudam. `--tiro=pedra` volta à pedra
amarela. Detalhes: [`agua`](agua.md).

**A BOLA DE ÁGUA cai no PONTO MARCADO (v0.48.1):** o fim do caminho (ou o alvo
vivo, se ele estiver marcado) define o **alcance do voo** — a bola para ali,
não no alcance máximo da carga; a distância só ENCURTA o voo, nunca o
aumenta. É por isso que o "alcance" 280/336/448 da tabela é o **teto da
carga**: com a marca perto, a água cai perto. A **pedra** ignora a marca e vai
até o alcance máximo, sem depositar. O disparo continua saindo no fim do
caminho, nunca na direção do toque.

**O teto é TRAVADO no começo** do preparo (`_iniciar_carga`): arrastar o slider
no meio **não reinicia nem encurta** o preparo em curso. O **tamanho**, sim, é
lido **no disparo** — mudar o slider durante a carga vale para o tiro que
sair.

A carga só é **CANCELADA** por um **caminho novo** (a rota que o jogador acabou
de fechar vale para o próximo tiro) ou por um **segurar** (o jogador mudou de
ideia e vai correr). Soltar o dedo não faz nenhum dos dois.

A marca **não sai** no disparo — sai no golpe físico ou num caminho novo; dá
para carregar e atirar de novo após a recarga.

**v0.11.4 — a marca acompanha a PONTA:** ela só nasce enquanto a ponta do
traço está no alvo e **sai** se o traço continua e termina mais de
`combate.mira_final_raio` (34 px) longe dele (`_soltar_marca_longe_da_ponta`;
evento `mira_final:` vazio). Um caminho que **passa por cima** (batida) e
**segue** para longe não volta para dar o golpe de perseguição. Depois de
soltar o dedo, a marca **não é revalidada**: ela anda com o alvo, como antes.

### Habilidade: o segurar sem caminho nem alvo

Sem rota e sem alvo, o segurar não é tiro: é a
**HABILIDADE em si mesmo** (hoje: **cavar**), ativada no `segurar_min_ms`
(380 ms). Ela desce ao subsolo numa célula escavável e sobe de novo; dura o
tempo das fases (`cavar.fases`) e a HUD diz o motivo quando não dá para cavar.

## Travessia e alvo final (no `sim/corpo.gd`)

- **Travessia:** se a rota passa **por cima** de um alvo (a menos de
  `raio + batida_cruza_px` = +8 px do centro), a marca de **batida** nasce
  naquele ponto. Ao chegar, se o alvo ainda está ali (`batida_tol_px` = 34 px),
  a criatura **bate e empurra** (adversário desliza 26 px e pisca; árvore só
  leva a batida, porque não se move).
- **Alvo final / perseguição:** com alvo marcado, no fim do caminho o animal
  **vai atrás dele** (perseguição final, `embalo.perseguir_s` 3 s de teto, sem
  freio antes do fim) e só dá o **golpe físico** quando chega perto
  (`ataque.alcance` + raio + 10 px). Se o alvo estiver inalcançável/tempo
  esgotar, a marca se perde (`mira_final:perde`). A marca **sai no golpe**.
  (v0.10 tirou a "automira perdida se ele andar > 48 px": o animal persegue.)

## Correr: o sprint do segurar (v0.18)

O **segurar** é o correr. Com um **caminho em curso**, segurar o dedo liga o
**SPRINT CONTÍNUO** no `sprint.fator` (**1,7×**) enquanto o dedo fica,
gastando a **BARRA DE ENERGIA** (`sprint.gasto_s` 0,45/s; a energia recupera
`sprint.recarga_s` 0,22/s). Ao **soltar**, entra a **CAUDA**
(`sprint.cauda_s`, 0,60 s) em **queda linear de 1,7× até 1,0×** — o embalo não
acaba de uma vez.

- **o toque não corre mais** (era a v0.17): o toque é o **tiro carregado**;
- a energia **mínima** para correr é `sprint.minimo` (0,08); sem energia o
  segurar é recusado e ela anda no passo normal;
- **sem caminho** o segurar não corre: é a **HABILIDADE em si mesmo**
  (**cavar**), no `segurar_min_ms` (380 ms);
- o segurar **cancela uma carga** de tiro em curso (o jogador mudou de ideia);
- **v0.13 — o ar acelera MAIS:** com o sprint (ou a cauda) ativo, o avanço
  horizontal **no ar** ganha `pular.sprint_fator` (1,5) — o fator só vale
  durante o pulo, a caminhada acelerada não mudou. Medido em teste: pulo
  normal 46,9 px; acelerado **66,8 → 98,2 px** (de ~2,1 para ~3,1 células). Um
  vão de 2 células, que antes só passava no sprint apertado, passa com folga;
- a **cauda** é o que deixa **pular ainda acelerado**: o pulo sobe a mesma
  altura, mas o avanço horizontal cresce. A barra de energia aparece na HUD
  (embaixo, à esquerda) e fica laranja quando está baixa.
- **segurar e mover o dedo vira caminho novo:** se, correndo, o dedo se
  move além de `desenho_min_px` (16 px) **sem levantar**, o traço **recomeça na
  posição ATUAL** da criatura (a origem da descida deixa de valer) e o
  **sprint continua** — a rota nova nasce já acelerada, sem rearmar a rampa. Ao
  soltar, a trajetória **encerra o segurar** (não fica sprint preso). O desenho
  normal, sem segurar, não muda.

## Pulo automático (v0.13)

Um **botão na HUD** (`PULO AUTO: LIGADO/DESLIGADO`, canto superior esquerdo)
liga e desliga o sistema; o padrão vem de `pular.auto_padrao` (**falso** — o
jogo continua igual até o jogador ligar). O estado é do corpo
(`sim/corpo.gd: pulo_auto`), então o teste e a simulação usam a mesma regra.

Ligado, quando a **rota para na beirada** e o desenho **continua**:

| situação | pula sozinho? |
|---|---|
| célula à frente é **andável 1 nível acima** (passarela/planalto) | **sim** |
| **vão de água curto** antes do degrau de 1 nível, com o pouso **dentro do alcance** | **sim** (cruza o vão e sobe) |
| vão de **2 células** antes do degrau, sem o sprint | **não** (pousaria na água) |
| o mesmo vão **com o sprint** (o pulo alonga) | **sim** |
| água no **mesmo nível**, rocha/objeto, degrau de **2+ níveis** | **não** |
| o caminho **acaba** na beirada (nada do outro lado) | **não** |

O disparo é o **mesmo** `_iniciar_pulo` do toque duplo (respeita a recarga) e
sai com o evento `pulo:on` + `pulo:auto`. Não há "pular no vazio": a decisão
checa o **pouso dentro do alcance** e a **continuação** da rota depois dele.

## Tempo lento, escurecida e a rampa de saída

Só o **desenho confirmado** desacelera: `planejamento.escala_tempo` (0,35×), a
tela escurece `planejamento.escurecer` (0,22) e, ao soltar, o tempo acelera
numa rampa de `planejamento.retomada_ms` (0,45 s). O segurar (sprint ou
habilidade) **não** desacelera o mundo.

> Esta rampa de **retomada** é do **MUNDO** (o tempo voltando ao normal), não a
> **rampa de aceleração da caminhada** da v0.18 (`rota.rampa_s`); o desenho
> desacelera o tempo até durante o arrasto, não é um atraso da criatura.

## Overlays

| overlay | o que faz | efeito na rota |
|---|---|---|
| **tiro** (toque) | projétil no **alvo marcado vivo** ou no **fim do caminho** (destino final); o **tempo de preparo** (slider 0–1,5 s) escala raio/alcance/empurrão — 0 s é o tiro base instantâneo, 1,5 s o máximo; para no primeiro alvo | nenhum: o animal **PARA** para carregar (a rota fica guardada e ele **retoma** depois; **não há pausa de saída**) |
| **golpe** (`ataque`/`batida`) | arco de fases (antecipação → ativa → recuperação) | nenhum |
| **pulo** | arco no ar enquanto segue; atravessa barreira; **v0.13:** o automático sobe o degrau de 1 nível quando a rota continua | nenhum |
| **habilidade** | em si mesmo, com duração; cavar troca de camada | cavar apaga a rota (outra camada) |

## A HUD de teste: o botão CONFIG e o slider da carga (v0.19)

A HUD é de **desenvolvimento** (mockup), e o que ela mostra é estado da `sim/`.
Duas peças v0.19:

- **Botão `CONFIG`** (240×34, na coluna da esquerda, abaixo do
  `HOSTILIDADE`): esconde/mostra **toda a HUD de teste** — rótulos, legenda,
  estado, barras, botões e o slider. O texto alterna **`CONFIG` ↔ `MOSTRAR`**.
  **Ficam sempre**: o **próprio botão**, o **`veu`** (o retângulo de tela cheia
  que escurece o desenho durante o planejamento; o `main` o põe no índice 0) e
  o **`atualizador`** (o aviso de atualização do app, filho direto). O botão
  `Verificar atualização` (filho direto, só montado com build > 0) **esconde
  junto** com a HUD, como todo `Control` filho. A **barra amarela de carga**
  volta a aparecer só enquanto o corpo carrega.
- **Slider `CARGA DO TIRO`**: o rótulo (`CARGA DO TIRO: 0,50 s`; em 0 diz
  `instantâneo`) e o `HSlider` logo abaixo — **0 a 1,5 s**, passo **0,05**,
  padrão **0,5 s**. O teto real vem de `corpo.tiro_carga_max_s()` na primeira
  `estado()`. O slider é um `Control` com `FOCUS_NONE`: o toque nele é
  **consumido** (não vira caminho) e `value_changed` escreve
  `corpo.carga_tiro_s`. Quem decide o tamanho é a `sim/`; a HUD só escolhe o
  tempo — e o valor **não é salvo** entre aberturas (runtime-only).

O **preenchimento** da barra amarela e o **anel** na criatura continuam
mostrando o **PREPARO** (0 → 1 no tempo escolhido), **não** o tamanho do tiro.

## Autonomia (sem rota)

Ao terminar a rota, a criatura decide sozinha, com sorteio **semeado**:
**fica parada** ou **vagueia devagar** (o aproximar/rondar do alvo travado saiu
com o `travar` em 2026-11-27). Cada passo é cortado pelo mundo.

## Ações (`dados/acoes.json`)

| ação | parâmetros |
|---|---|
| `mover` | `velocidade` 110 px/s |
| `ataque` | golpe físico do fim do caminho: `fases` [0,10 · 0,14 · 0,18] s, `alcance` 40, `arco` 90°, `recarga` 0,15 |
| `batida` | pancada de travessia: `fases` [0,06 · 0,10 · 0,12] s, `alcance` 30, `arco` 120° |
| `pular` | `fases` [0,06 · 0,42 · 0,06] s, `altura` 26 px, `recarga` 0,08 (cooldown de POUSO), `buffer_s` 0,60 (fila do pulo no ar), `auto_padrao` falso (PULO AUTO começa desligado), `sprint_fator` 1,5 (avanço no ar com o sprint/cauda) |
| `habilidade` | `nome` = `cavar` (o que o segurar ativa **sem caminho nem alvo**) |
| `cavar` | `fases` [0,15 · 0,55 · 0,15] s |
| `sprint` | **o sprint do segurar** no caminho (tabela abaixo) |
| `combate` | tiro carregado/batida/alvo final (tabela abaixo) |
| `rota` | `simplificar_px` 10 · `desconto_raio_px` 44 · `desconto_janela_px` 140 · `amontoado_raio_px` 24 · `amontoado_janela_px` 100 · `contorno_alcance_px` 260 · `contorno_raio_px` 128 · `desvio_teimoso_*` 36/6 · `rampa_s` 0,30 (rampa de início) · **estrada/inércia** abaixo |

### `embalo` — a aceleração dos golpes físicos (v0.9.2)

| chave | valor | o quê |
|---|---|---|
| `curto_s` / `curto_fator` | 0,25 s / 1,7× | EMBALO CURTO da **marcação** (golpe final) |
| `longo_s` / `longo_fator` | 0,6 s / 2,0× | EMBALO LONGO do **empurrão** (travessia) |
| `gatilho_px` | 70 | a que distância do alvo final a marcação embala |
| `perseguir_s` | 3,0 s | teto da perseguição final |

O embalo é um **pico de velocidade** que sobe e desce suave (`sin(π·u)`): o
empurrão embala antes e **passa mais rápido que a caminhada normal** pelo alvo,
desacelerando depois da batida; a marcação dá um puxão curto na direção do alvo
final. O cooldown de 1 s segura a marca do especial (ela fica **pendente** e
acende quando a recarga termina).

### `rota` — estrada, visão, contorno e inércia (v0.9.1+ / v0.18)

| chave | valor | o quê |
|---|---|---|
| `olhar_px` | 22 | horizonte do alvo (o ponto mais longe **visível e à frente**) |
| `alvo_pulo_objeto_px` | 56 | quanto o alvo nominal pode pular um tronco para o desvio trabalhar |
| `projecao_peso` | 0,25 | peso do desvio de ARCO na projeção (continuidade no laço/bico) |
| `amontoado_raio_px` / `amontoado_janela_px` | 24 / 100 | zona do amontoado e arco máximo do corte |
| `contorno_alcance_px` / `contorno_raio_px` | 260 / 128 | arco máximo e raio do contorno de **água/rocha** até a terra |
| `desvio_teimoso_apos` / `desvio_teimoso_px` | 36 / 6 | passos de contorno sem progresso antes de parar na fronteira |
| `estrada_largura_px` | 30 | largura da estrada (±15 px) |
| `estrada_desvio_px` | 9 | amplitude do desvio orgânico lateral |
| `estrada_onda_px` / `estrada_onda2_px` | 120 / 47 | os dois períodos da onda do desvio |
| `giro_suavidade` / `giro_max_graus_s` | 10 / 720 | filtro e teto de giro da direção (estabilidade) |
| `freio_extra_px` / `freio_sprint_x` | 16 / 1,6× | INÉRCIA depois do fim; no sprint do segurar ×1,6 |
| `parada_px` | 4 | folga para virar `rota:fim` (a inércia continua) |
| `rampa_s` | 0,30 | **v0.18:** RAMPA de aceleração do começo da caminhada NOVA — 15% → 100%, smoothstep |
| `auto_espera_s` | 5,0 | **2026-11-29:** pausa mínima depois do fim da rota (e da inércia) antes da AUTONOMIA agir |

### `sprint` — o sprint do segurar (v0.18)

| chave | valor | o quê |
|---|---|---|
| `fator` | 1,7× | quanto o sprint acelera |
| `gasto_s` / `recarga_s` | 0,45 / 0,22 por s | quanto a barra gasta e quanto recupera |
| `cauda_s` | 0,60 s | quanto o embalo dura DEPOIS do soltar (1,7× → 1,0×) |
| `minimo` | 0,08 | energia mínima para correr |

### `combate`

| chave | valor | o quê |
|---|---|---|
| `tiro_velocidade` / `tiro_alcance` | 420 px/s / 280 px | base do tiro carregado do **toque** (alvo marcado vivo ou fim do caminho) |
| `tiro_raio` / `tiro_empurrao` | 9 / 24 px | acerto e empurrão **brutos** do tiro — só saem inteiros com o preparo em 0 s |
| `tiro_carga_s` | **0,5 s** | **v0.19:** o **padrão** do tempo de preparo do toque (o slider da HUD escreve `corpo.carga_tiro_s`); com 0 o tiro é instantâneo e base |
| `tiro_carga_max_s` | **1,5 s** | **v0.19:** o **teto** do slider e a **referência do tamanho** (`carga_tiro_s / tiro_carga_max_s` = 0..1) |
| `tiro_carga_raio_x` | 1,5× | raio 9 → 13,5 px no preparo **máximo** (1,5 s) |
| `tiro_carga_alcance_x` | 1,6× | alcance 280 → 448 px no máximo |
| `tiro_carga_empurrao_x` | 2,0× | empurrão 24 → 48 px no máximo |
| `batida_cruza_px` / `batida_tol_px` | 8 / 34 px | quando a linha "passa por cima" e a tolerância na chegada |
| `batida_empurrao` | 26 px | empurrão da batida |
| `batida_gatilho_px` | 24 px | distância ao ponto da travessia que acende a batida (era `formas.gatilho_raio_px`) |
| `tiro_recarga_s` | 1,0 s | **cooldown** do tiro |
| `tiro_pausa_s` | 0,25 s | a pausa curta DEPOIS do disparo; o animal retoma a rota em seguida |
| `mira_final_raio` | 34 px | onde o fim do caminho MARCA o alvo — e o quanto a PONTA pode se afastar dele sem perder a marca (v0.11.4) |
| `mira_final_empurrao` | 44 px | empurrão do golpe final |

## O inimigo hostil (v0.14)

- **Botão HOSTILIDADE** na HUD: liga/desliga a caçada em todos os adversários.
  Desligado, ele é o passeio de sempre (vagueia, leva empurrão e pisca).
- **Caçada:** 104 px/s (o passeio é 26), zigue-zague na aproximação, **órbita**
  a 70 px e abre espaço quando encosta. Mesma semente = mesma caçada; ele não
  entra na água (o mundo corta o passo).
- **Preparação + área no chão:** toda ação tem `fases` = [preparo, ativo,
  recuperação] (o mesmo formato da criatura). No preparo ele **para**, a área
  acende no chão, o miolo enche e a borda pisca perto do fim. Levar um golpe
  cancela o ataque em preparo.
- **As quatro ações:** **bote** (até 78 px) = círculo de raio 30 no lugar onde
  o jogador estava; **esbarrão** (80–240 px) = faixa de 34 px de largura,
  corrida a 380 px/s; **cuspe** (150–460 px) = linha fina, projétil a 280 px/s;
  **esconder** (especial) = afunda, fica **intocável** 2 s e reaparece a
  ~110 px do jogador (recarga 7 s; dispara ao levar um golpe).
- **O golpe no jogador:** empurrão + atordoamento curto (sem vida, decisão do
  operador); 0,8 s de invencibilidade depois de levar um; atordoada, a criatura
  **não obedece** e a rota espera.
- **Onde fica:** regra em `sim/adversario.gd`; área no chão e projétil em
  `jogo/perigos.gd`; número em `dados/adversario.json`.

## Alvos

- **Adversário:** fica **marcado** quando o fim do caminho o alcança (X amarelo
  que anda com ele); é o alvo do **tiro carregado** (do **toque**) e do
  **golpe físico** (a marca sai no golpe, ou num caminho novo).
- **Árvore:** alvo da **batida de travessia** (leva a pancada, mas não é
  empurrada — não reage).
- **Baú** e **mira vermelha** (`travar`/`alvo_id`): sem gesto desde a v0.10,
  **removidos em 2026-11-27** (decisão do operador).

## Como mudar sem tocar em código

- **Ação de cada gesto**: `mapa` em `dados/gestos.json` (`toque` = tiro,
  `toque_duplo` = pular, `segurar` = segurar/correr-habilidade).
- **Sensibilidade do desenho**: `desenho.ganho`.
- **Limiares dos gestos** (toque, duplo, segurar 380, desenho): `limiares`; o
  planejamento é `planejamento`.
- **Rampa de início da caminhada**: `rota.rampa_s` (0,30 s, 15% → 100%).
- **Tiro carregado e carga**: `combate` (`tiro_carga_s` = o **padrão** do
  slider, `tiro_carga_max_s` = o **teto** do slider e a referência do tamanho,
  `tiro_carga_*_x` e `tiro_*`).
- **CONFIG e slider**: são da **HUD** (`jogo/hud.gd`), não do dado — não há
  chave para eles nem valor salvo; a HUD de teste não grava configuração.
- **Sprint do segurar**: `sprint` (`fator`, `gasto_s`, `recarga_s`, `cauda_s`,
  `minimo`; sem `dura_s`).
- **O que cada ataque faz no alvo**: `combate` (empurrões, alcances, raio).
- **Inimigo hostil**: `dados/adversario.json` (movimento, as quatro ações,
  recarga do esconder) e `reacao` em `dados/acoes.json` (invencibilidade e
  velocidade do empurrão).
- **Peso de cada ação**: fases/alcance/arco em `dados/acoes.json`.
- **Caminho** (simplificação, desconto, desvio, chegada): bloco `rota`
  (inclui `rampa_s`).

## O que fica para depois

- **Dano e vida**: agora o adversário **ataca** (v0.14), mas ninguém tem vida:
  o golpe dele é empurrão + atordoamento e o seu é empurrão. Vida/derrota
  continua sendo uma decisão futura.
- **Defesa e esquiva como efeito**: não existem (esquivar é andar).
- **Especiais por criatura/evolução** (P4/P5).
- **Afinidade** (P4): hoje a criatura obedece.
- **Habilidades além de cavar**: o estado genérico está pronto (nome +
  `duracao`), falta conteúdo.
- **Bico**: é **andado** como desenhado (v0.11) e não tem ataque próprio; o
  espinho pode deixar o caminho mais longo.
- **Estrada**: a largura, a amplitude/onda, a inércia (`freio_extra_px`,
  `freio_sprint_x`) e o giro (`giro_suavidade`/`giro_max_graus_s`) são pontos
  de partida — ajustar no aparelho com o operador.
- **Contorno de altura**: o topo do barranco não é continuação; se a rota
  termina lá, para (o pulo sobe/desce).
- **Linha**: mostra o traço CRU do dedo (inclusive o beco e o tremor inicial);
  se o operador preferir a linha do **caminho andado** (o rastro do animal), é
  outra decisão.
- **Embalo/cooldown**: os valores (0,25 s/1,7× e 0,6 s/2,0× · 1 s) são pontos
  de partida.
- **Tempos da v0.19**: rampa 0,30 s · carga **padrão 0,5 s** (faixa 0–1,5 s) ·
  segurar 0,38 s · multiplicadores 1,5/1,6/2,0 · sprint 1,7× com cauda 0,6 s
  são **pontos de partida** — ajustar no aparelho com o operador.
- **Toque e a janela do duplo**: o toque espera a janela do duplo (**280 ms**)
  **antes** de começar o preparo, para o primeiro toque de um duplo não atirar
  antes do PULO. Se o operador quiser resposta imediata, é mexer nessa janela —
  e o PULO sofre.
- **Tempo de carga configurável**: o tempo do slider **define o tamanho** do
  tiro (0 s = base 9/280/24 instantâneo; 1,5 s = máximo 13,5/448/48), o
  **padrão é 0,5 s** e o instantâneo (0) **não tem** estado de "CARREGANDO". O
  preparo é **linear** no tempo (0,5 s já é 1/3 do ganho) e o slider é
  **runtime-only**: cada abertura começa no padrão de `dados/acoes.json` (a HUD
  de teste **não salva** configuração).
- **Sem rota e sem alvo o toque não atira** (`"recusado: sem destino"`): o tiro
  não vai "no dedo". Depender do destino final do caminho é decisão do desenho.
- **Segurar sem caminho cava**: na perseguição final (sem rota) o segurar não
  acelera; ele tenta a habilidade (cavar), se a célula for escavável.
- **HUD de carga e CONFIG**: o texto `CARREGANDO %`, a barra amarela acima da
  energia, o anel na criatura, o **slider da carga** e o **botão CONFIG** são
  **mockup** de desenvolvimento — a UI real decide depois (sem layout final e
  sem valor salvo).
- **Oráculo**: os 60 quadros do CI só cobrem os 2 primeiros segundos; as cenas
  novas (rampa/segurar/toque/carga/slider/CONFIG) pedem a demo inteira para o
  olho. O baseline `testes/baseline/` foi atualizado com os 60 quadros desta
  versão (CI #45, `llvmpipe`).
