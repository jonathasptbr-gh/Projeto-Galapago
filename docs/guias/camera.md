# Câmera — a vista e o caminho na tela

O que mostra a criatura e o rumo dela. O gesto que gira, aproxima e desenha está na [criatura](criatura.md#gestos-e-traço); a silhueta e o passe final, no [desenho](render.md#silhueta-do-lobo).

## Câmera

Arquivos: `sistemas/camera.ts`, `controls.ts`, `enquadrar.ts`, `sim/camera3d.ts`, `sim/vista_larga.ts`, `sim/altura_na_vista.ts`

O [sistema da câmera](../../web/src/sistemas/camera.ts) é o dono: a cada quadro segue a criatura, vira, sobe pelo morro e a segura na tela. Os outros leem `jogo.camera.rig` e pedem (`girar`, `zoom`, `focar`, `chacoalhar`).

A peça que ele move é a `CameraRig` ([`controls.ts`](../../web/src/controls.ts)): mola, giro e zoom. Ela parte ortográfica e, ao aproximar, no Natural, vira a perspectiva da [câmera próxima](#câmera-próxima). A copa que some diante do animal é das [árvores](arvores.md#copa-transparente-diante-do-animal).

- **Zoom:** a altura vai de 6 a 18,75 e parte da máxima. A inclinação é uma reta da altura (`pitchDaAltura`): de cerca de −51° longe a −23° perto. Parada e sem caminho, ela fica no centro da tela em qualquer zoom: só o movimento a desloca (câmera na frente, abaixo).
- **Giro:** a barra do topo da tela, dois dedos ou o botão direito do mouse, todos por `rotatePixels` e para o mesmo lado: no caminho, a vista acompanha o arraste; no [joystick](criatura.md#joystick-invisível), vai ao contrário dele (operador). Quem decide o lado é só o `girar` da [entrada](../../web/src/sistemas/entrada.ts).
  - **INVERTER GIRO** (⚙ › CONTROLE E CÂMERA, `galapago-inverter-giro`) troca o lado de todos, nos dois modos de controle, na hora. No joystick, com a tela em pé, o segundo dedo gira mais por arrasto (`ganho`).
- **Morro na frente:** `pitchSemOclusaoSeparado` ergue a câmera até o relevo não esconder a criatura (`SEM_OCLUSAO_PADRAO`). No jogo ela para em 74° (`SEM_OCLUSAO_MONTANHA`), e a [silhueta](render.md#silhueta-do-lobo) mostra o que ainda fica tapado.
- **CÂMERA AUTO** (`CameraAuto`, em `camera3d.ts`; `galapago-camera-auto`, ligada por padrão): vira devagar para o fim da rota; mais rápido quando ele chega perto da borda lateral da tela, sobretudo durante o desenho. Chegou ao fim, a vista para (de perto, aos poucos), mesmo com o dedo na tela.
- **A mão manda:** girar a vista (barra, dedos ou mouse, a partir de `GIRO_NA_MAO_PX`) no meio do caminho cala a CÂMERA AUTO até o próximo traço, ou até religá-la em ⚙. Um toque não é traço.
- **No joystick** (operador; `CameraAuto.noJoystick`) ela vai para trás do animal, para qualquer lado, até para trás. O [rumo fica preso ao mundo](criatura.md#joystick-invisível) enquanto ela gira: ele segue reto, e o giro acaba.
  - Começa quando o rumo passa de `DEDO_MUDA` do "para cima" da tela; correção menor e tremor (`FIO_PX`) não a movem. Quase para trás (`DEDO_ATRAS`), fica o lado que ela escolheu. Com o dedo andando ela freia e espera (`sossegado`).
  - **A mão que gira** leva o rumo junto e a cala por `MAO_ESPERA_S`, e depois até o dedo mudar. **A caminho de tronco-ponte ou pedras, e em cima** (`emTravessia`), ela espera.
- **GIRO AUTOMÁTICO** (⚙ › CONTROLE E CÂMERA, `galapago-giro-automatico`; operador): de `GIRO_MIN` a `GIRO_MAX` vezes a velocidade, com a espera menor na mesma medida, nos dois controles. Com a CÂMERA AUTO desligada, fica apagado.
- **Segundo dedo na tela** (com o primeiro desenhando, ou os dois juntos): para a CÂMERA AUTO até o próximo traço. Toque de um dedo, segurar e toque duplo não a param, nem o segundo dedo do joystick que toca ou corre.
- **Câmera na frente** (`FrenteDaCorrida`): perto, a vista começa a abrir o lado do caminho já no traço e chega lá sem pressa (`ADIANTO_MAX`). Entra aos poucos da altura máxima ao meio da pinça (`vistaDePerto`), e dali para perto vale inteira; longe, vale o meio-termo com o destino.
- **O adianto** é a mesma fração da tela para todo lado (`FRENTE_MAX`): caminho para a esquerda, ela fica à direita; para cima, abaixo do centro, com quase três quartos da tela à frente dela. Na tela deitada, baixa, para antes na vertical (`FOLGA_DO_TRANCO`).
  - **No joystick** vale inteiro em todo zoom, pela velocidade do corpo (`adiante`), e com ele o passo da vista elástica, abaixo: a mola de longe a deixaria para trás do voo e da corrida. De lado, o aperto chega macio.
  - Segue o rumo do caminho, não o comprimento nem a marcha: curto e a passo adianta igual, até o fim dele. Em S ou zigue-zague o rumo se anula e a vista fica no meio. Sem caminho (teclado), vale a velocidade.
- **De perto a vista é elástica** (`FrenteDaCorrida.junto`): segue o passo dela por uma mola sem balanço, mais dura quando ela se afasta (`PASSO_FOLGA`). Arrancada, freada e pulo chegam macios. A outra mola só leva o adianto. O traço soma o deslocamento do dedo: a vista anda sem o entortar.
- **Giro devagar de perto** (`calmaDoGiro`): inclinada, a vista varre mais tela por grau. O teto vai de 45°/s longe (75 no joystick) a 24°/s na mínima: a imagem passa até `GIRO_PERTO` vezes mais depressa (1,85 no caminho para cima). Meia espera; arranca e para aos poucos, sem reforço da borda.
- **Ela nunca sai da tela** (`CameraRig.manterNaVista`, `limitesDaVista`): o adianto da rota e a mola param onde o corpo chegaria à borda, em qualquer zoom. De perto, só o tranco dela passa um instante (`FOLGA_ELASTICA`). No esbarrão o quadro chacoalha (`chacoalhar`), e o foco não se move.
- **O voo alto se vê** (operador; `AlturaNaVista`): até o teto (`NO_TETO`), o corpo [cresce na imagem](fauna.md#voo-baixo), de perto só até a asa caber, e a vista abre um pouco (`aberta`). Subindo, ela vai para cima na tela; descendo, para baixo (`SAI`); firme, volta. No planeio comum, quase nada.
- **Entre dois passos** (`Corpo.vista`): o corpo anda em passos de 1/60 s, e o quadro a mostra no ponto entre os dois últimos. Sem isso ela treme quando a tela não anda a 60 exatos. Desenho segue `vista`; regra de jogo lê `pos`.
- **Celular deitado** (`escalaDaTela`): o animal tem o mesmo tamanho e a mesma inclinação que em pé, em toda a pinça. `CameraRig.height` é a altura da pinça, igual nos dois, e manda em tudo o que depende do zoom. A tela mostra `alturaNaTela`, só a parte que cabe.
  - Girar não muda nada disso. Só quem abre já deitado no navegador vê o tamanho se acertar no primeiro giro, por causa das barras dele. A regra pede tela de toque: a janela baixa do computador fica com a vista de sempre.
- **Tela larga do computador, bordas:** a janela do mapa troca mais cedo (`margemDaVista`). Na muito larga e no voo alto, o foco ainda recua até o canto caber, pelo chão da região, lá embaixo (`manterNaJanela`). O canto não mostra o vazio.
- **O que nasce, some ou vira ponto por distância** soma `VISTA_LARGA.aMais`, o que a tela larga do computador alcança além da do celular (0 no celular, em pé ou deitado): fauna, flor e bicho miúdo.
  Distância nova desse tipo soma também. As pegadas não somam: com ele acima de 0, o lado da área e o da textura delas dobram.
- **Girar com o dedo na tela** (`DedosNoGiro`): o dedo do traço e o da barra seguem de onde estavam, sem salto. A pinça em curso acaba ali.
- **No [menu](mundo.md#menu-inicial)** (`camera.enquadrar`) ela fica parada no corpo inteiro, mais perto do que a pinça deixa. Só fecha a abertura, sem andar (`CameraRig.enquadrar`): a grama não chega à lente.
  - Todos saem de tamanho parecido (`TAMANHO`), que não muda ao girar: o corpo é medido ao surgir, e animal novo não pede número. Ele fica no centro, ou o mais perto dele que os botões deixam.
  - Arrastar fora dos botões gira a vista (`entrada.girar`), que sobe onde algo o taparia (`voltaDaCamera`). JOGAR abre a vista aos poucos, do giro em que ela está e do meio do corpo ao ponto que o jogo segue.

**Conferir:** `enquadrar.test.ts`, `sistema_camera.test.ts`, `camera_joystick.test.ts`, `camera_vista.test.ts`, `camera.test.ts` (zoom e centro), `camera_proxima.test.ts`, `camera3d.test.ts` (o caminho mais curto que a CÂMERA AUTO segue), `tela_deitada.test.ts` e o e2e `paisagem`.

**Armadilhas:**

- A inclinação e o deslocamento já foram de repente, só no meio da pinça, e a passagem incomodava. A inclinação é uma reta da ponta à ponta, e a câmera na frente, uma reta até o meio.
- `CameraRig.elasticFollow` ignora alvo inválido e salta direto ao alvo a mais de `FOCO_SALTO_M`; sem isso a câmera atravessa o mapa depois de um teleporte.

## Câmera próxima

Arquivos: `camera_vista.ts`, `sim/camera_proxima.ts`

Na pinça a perspectiva abre do zero, na partida, a `ABERTURA_GRAUS` na mínima: 20° deixa copa na frente, e 45° mostra o fim do mundo, com 2 a 3 vezes os triângulos. O Artístico segue na ortográfica (`CAMERA_PROXIMA.cabe`).

- **Medida nela, não no foco:** a câmera fica a `olho` unidades da criatura. No plano dela a tela mostra o mesmo que a ortográfica; tamanho, lugar na tela, limites, adianto e elasticidade são os mesmos, na corrida e com o celular deitado também.
- **Uma câmera só** (`CameraVista`): `olho` infinito é a ortográfica do three. Conta nova que use a direção da vista ou a profundidade trata as duas: o raio de um ponto da tela vem de `raioDoCanto`, e o do toque, de `screenToGround`.
- **Véu:** o mundo some na cor do horizonte antes de `ALCANCE`, ou antes da borda da janela do mapa (`fimDoVeu`); o plano de longe corta ali, e é isso que limita o custo na beira do paredão. A janela troca mais cedo (`MARGEM_PROXIMA`), e na descida a vista baixa até achar chão (`pitchComChao`).
- **Além do véu** (`alemDoVeu`): sem chão à vista, cristas de mata em alturas fixas; é desenho, entra com a pinça e some na neblina (`forcaDasSerras`). O pixel vazio pula antisserrilhado e nitidez, e o domo do céu não se desenha. Textura deitada no fundo do vale parece um lago.
- **Copa e tronco diante dela** somem pela distância à câmera (`faixaDoSumico`), por pontos finos na tela, iguais em toda a árvore; a sombra fica. Arbusto e sub-bosque não somem. A [silhueta do lobo](render.md#silhueta-do-lobo) olha a linha dele à câmera e para nela.
- **Toque:** longe da câmera ela aparece menor, e a folga do dedo cresce com a distância (`CameraRig.folgaDoPonto`).
- **Sombra:** o mapa guardado, o preso ao mundo e a tesoura valem iguais. O atraso do sol se mede no chão mais perto da câmera (`chaoMaisPerto`, lido no relevo), o maior da tela.

**Conferir:** `camera_proxima.test.ts` e o e2e `sombra_teto`.

## Caminho desenhado

Arquivos: `sistemas/caminho.ts`, `path_view.ts`, `overlays.ts`, `cor_caminho.ts`

O pontilhado e a marca do destino são desenhados numa cena própria **depois** do passe final (`Pipeline.cenaPorCima`), sem profundidade: nada os cobre, e névoa e tilt-shift não os borram.

- **Começa à frente do corpo** (`inicioDoPontilhado`): `FOLGA_CORPO` vezes o comprimento dela, na escala do corpo, contado do centro do corpo. Perto do destino, o último ponto também respeita a folga.
- **Cor:** um creme só para pontos, anel e diamante (`COR_CAMINHO`), lido na grama, na noite e na neve.
- **CAMINHO: PONTILHADO / SÓ DESTINO** (⚙ › DESENVOLVEDOR, `galapago-caminho-so-destino`): em SÓ DESTINO ficam o anel e o diamante.

**Conferir:** `caminho_por_cima.test.ts` e `caminho_corpo_cor.test.ts`.

**Armadilhas:**

- O contorno escuro e o ouro saturado foram recusados: o tom se lê sozinho.
