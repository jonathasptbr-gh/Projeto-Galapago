# Criatura — controle, corpo e sobrevivência

A criatura é o corpo que o jogador guia. O [corpo](../../web/src/sim/corpo.ts) decide caminho, velocidade, colisão, salto e ações. O modelo só mostra: nenhuma regra depende do clipe. O que falta do núcleo está no [conceito](../conceito/nucleo.md). O que mora em outro guia:

| assunto | guia |
|---|---|
| bichos, caçadores e presa | [fauna](fauna.md) |
| modelo do lobo, pelo e som | [arte](arte.md) |
| neve, lama e temperatura do lugar | [clima](clima.md#superfície-do-chão) |
| vau, nado e rastro na água | [água](agua.md#rastro-e-obstáculos) |
| subir e descer o relevo | [mundo](mundo.md#andar-no-relevo) |
| painel ⚙ e preferências | [web](web.md#painel-de-opções) |

## Gestos e traço

Arquivos: `sim/gestos.ts`, `sim/dois_dedos.ts`, `sim/trajetoria.ts`, `sim/traco_dedo.ts`, `sim/comandos.ts`, `sim/corpo.ts`

Dados: `gestos.json`, `acoes.json`

[`gestos.json`](../../dados/gestos.json) tem os limiares do toque; [`acoes.json`](../../dados/acoes.json), velocidades, cargas, sprint, rota e contato.

| gesto | o que faz |
|---|---|
| arrastar um dedo | desenha a rota no chão, ao vivo |
| toque num alvo | [marca](#toque-marca-e-habilidades-e2b); nela mesma, deita ou acorda |
| toque fora, com inimigo marcado | tiro nele |
| toque fora, sem inimigo marcado, no meio de um traço | com FOGO e fome para ele, tiro no destino; senão, nada |
| dois toques | bote |
| segurar com rota | corrida (sprint), até soltar |
| segurar com rota e arrastar o mesmo dedo | corrida travada, com rota nova |
| segurar parada | cratera (no embalo do fim da rota, nada) |
| dois dedos | giro ou zoom |

- **Rota:** o traço curto anda, o longo trota (`caminhada_max_px`). A saída tem rampa; no fim sobra um pouco de inércia. Depois de `auto_espera_s` sem comando, ela passeia sozinha, devagar: vira no ritmo da rota, segue a fase, a fraqueza e o chão, e não entra em chamas que a queimam.
- **Fim do traço com o dedo na tela:** ela chega e para (`Corpo.tracoFeito`). O dedo parado não recomeça nada, nem no meio da ida sozinha à comida. Se ele segue desenhando, a ida acaba (`tracarDoDedo`) e só o pedaço novo vale, a partir dela. O mesmo quando a rota é desfeita no meio do desenho.
- **Fim em cima de um obstáculo:** ela para encostada nele, onde começaria a se afastar do fim (`_passouDoFimCoberto`).
- **O caminho andado não volta:** o avanço na rota (`rotaT`) só cresce, também no contorno e na ida e volta.
- **O chão freia:** neve funda, lama e vau tiram velocidade.
- **Sensibilidade do traço** (⚙ › CONTROLE E CÂMERA, `galapago-sens-traco`): multiplica o ganho por direção (`fatorSensibilidade`), que já é dobrado para os lados e para baixo. O traço sai igual em qualquer velocidade do dedo: não há teto por passo.
- **O tempo do toque** é o do dedo (`timeStamp` do evento), não o do quadro que o tratou: com o jogo engasgado, um toque curto segue sendo toque. Depois de um quadro lento (`ENGASGO_MS`), o gesto só é decidido com a fila de toques vazia.
- **Câmera lenta:** enquanto o traço é desenhado, o mundo todo anda a `planejamento.escala_tempo`: ela, caçadores, fome, relógio, água, vento. Com o dedo parado (`desenho_parado_ms`, sem contar o tremor, `TREMOR_PX`) ou fora da tela, volta ao normal. A câmera e o som não mudam.
- **Dois toques:** conta a hora em que o segundo dedo **desce** (`toque_duplo_janela_ms` depois do primeiro sair). Se desce longe (`toque_duplo_dist_px`), são dois toques, e o primeiro vale na hora.
- **Quem não obedece não desenha** (`Sobrevivencia.obedece`): morta, apagada (também a caminho da copa) ou com o relatório aberto, traço, toque e tecla não valem nem custam. Na pausa o gesto em curso acaba e o caminho já desenhado fica. Só o toque nela passa quando apagada.
- **Cancelar:** `pointercancel`, aba escondida e a chegada do TELEPORTE anulam o gesto inacabado, sem virar tiro nem rota.
- **Bater na árvore desenhando** encerra o traço: o resto daquele arrasto não vale, e ela só volta a andar com um toque novo. Se o dedo só segurava, arrastá-lo depois da batida é traço novo.

**Corrida travada** (função, por decisão do operador): com ela já correndo pelo segurar, arrastar o mesmo dedo desenha a rota nova a partir dela sem parar a corrida, e ao soltar ela **continua correndo**. Outro traço também não a para.

- **Para** no fim da rota, com o esbarrão, o golpe ou a sede zerada. Correr não cansa: sem a SOBREVIVÊNCIA nada a limita.
- **Para na mão:** segurar de novo, sem arrastar, e soltar.
- **Por que o soltar não para:** depois do arrasto o gesto termina como `trajetoria`, não como `segurar_fim`, e só este manda `soltar_segurar`. É de propósito: não "corrigir".

**Dois dedos** ([`dois_dedos.ts`](../../web/src/sim/dois_dedos.ts)), em qualquer lugar da tela:

- **Juntos:** o gesto de um dedo é anulado. Se o meio anda para o lado (`LIMIAR_DOIS_DEDOS_PX`), é giro; se a distância muda (`LIMIAR_PINCA_PX`, em dois eventos seguidos), é pinça. Decidido, fica até um dedo sair: pinçar não gira e girar não dá zoom.
- **Um já desenhando:** o segundo só gira a câmera e o caminho continua. O papel é do dedo: se o que desenha sai e o da câmera fica, o próximo dedo desenha outro caminho. Um terceiro dedo não faz nada; se os outros dois saem, ele espera sair ou fazer par com um dedo novo.
- **Na barra do topo** (`BarraGiro`) o giro é o do ponto do meio dos dedos que estão nela: entrar ou sair um não faz a vista saltar. O dedo na barra é da câmera; outro no jogo desenha.

**Conferir:** `cam1_dois_dedos.test.ts`, `e2b_controle.test.ts`, `corrida_travada.test.ts` (do toque até cada parada), `cb1_rota.test.ts`, `cb1_toque.test.ts` e o e2e `dois_dedos`.

**Armadilhas:**

- Um evento só de distância pode ser o passo de um dedo que arrasta junto com o outro: por isso a pinça pede dois.
- Objeto do mapa (árvore, tronco, clareira) nunca é alvo: não recebe batida, mira nem golpe no fim da rota.

## Câmera

Arquivos: `controls.ts`, `sim/camera3d.ts`, `sim/vista_larga.ts`

[`controls.ts`](../../web/src/controls.ts) guarda a câmera (`CameraRig`): mola, giro e zoom. Ela parte ortográfica e, ao aproximar, vira a perspectiva da [câmera próxima](render.md#câmera-próxima). A copa que some diante do animal é da [flora](flora.md#copa-transparente-diante-do-animal).

- **Zoom:** a altura vai de 6 a 18,75 e parte da máxima. A inclinação é uma reta da altura (`pitchDaAltura`): de cerca de −51° longe a −23° perto.
- **No centro:** parada e sem caminho, ela fica no centro da tela em qualquer zoom. Só o movimento a desloca, pela câmera na frente (abaixo).
- **Giro:** a barra do topo da tela, dois dedos ou o botão direito do mouse, todos por `rotatePixels`.
- **Morro na frente:** `pitchSemOclusao` ergue a câmera até o relevo não esconder a criatura (`SEM_OCLUSAO_PADRAO`). No jogo ela para em 74° (`SEM_OCLUSAO_MONTANHA`), e a [silhueta](render.md#silhueta-do-lobo) mostra o que ainda fica tapado.
- **CÂMERA AUTO** (`CameraAuto`, em `camera3d.ts`; `galapago-camera-auto`, ligada por padrão): vira devagar para o fim da rota; mais rápido quando ele chega perto da borda lateral da tela, sobretudo durante o desenho. Chegou ao fim, a vista para (de perto, aos poucos), mesmo com o dedo na tela.
- **A mão manda:** girar a vista (barra, dedos ou mouse, a partir de `GIRO_NA_MAO_PX`) no meio do caminho cala a CÂMERA AUTO até o próximo traço, ou até religá-la em ⚙. Um toque não é traço.
- **Segundo dedo na tela** (com o primeiro desenhando, ou os dois juntos): para a CÂMERA AUTO até o próximo traço. Toque de um dedo, segurar e toque duplo não a param.
- **Câmera na frente** (`FrenteDaCorrida`): perto, a vista começa a abrir o lado do caminho já no traço e chega lá sem pressa (`ADIANTO_MAX`). Entra do meio da pinça; longe, vale o meio-termo com o destino.
- **O adianto** é a mesma fração da tela para todo lado (`FRENTE_MAX`): caminho para a esquerda, ela fica à direita; para cima, abaixo do centro, com quase três quartos da tela à frente dela. Na tela deitada, baixa, para antes na vertical (`FOLGA_DO_TRANCO`).
  - Segue o rumo do caminho, não o comprimento nem a marcha: curto e a passo adianta igual, até o fim dele. Em S ou zigue-zague o rumo se anula e a vista fica no meio. Sem caminho (teclado), vale a velocidade.
- **De perto a vista é elástica** (`FrenteDaCorrida.junto`): segue o passo dela por uma mola sem balanço, mais dura quando ela se afasta (`PASSO_FOLGA`). Arrancada, freada, pulo e golpe chegam macios. A outra mola só leva o adianto. O traço soma o deslocamento do dedo: a vista anda sem o entortar.
- **Giro devagar de perto** (`calmaDoGiro`): inclinada, a vista varre mais tela por grau. O teto vai de 45°/s longe a 24°/s na mínima: a imagem passa até `GIRO_PERTO` vezes mais depressa (1,85 no caminho para cima). A espera é a metade. Arranca e para aos poucos, sem o reforço da borda.
- **Tremor** (`CameraRig.chacoalhar`): no esbarrão o quadro chacoalha e para em um terço de segundo. O foco não se move.
- **Ela nunca sai da tela** (`CameraRig.manterNaVista`, `limitesDaVista`): o adianto da rota e a mola param onde o corpo chegaria à borda, em qualquer zoom. De perto, só o tranco dela passa (`FOLGA_ELASTICA`): num golpe forte parte do corpo sai por um instante.
- **Entre dois passos** (`Corpo.vista`): o corpo anda em passos de 1/60 s, e o quadro a mostra no ponto entre os dois últimos. Sem isso ela treme quando a tela não anda a 60 exatos. Desenho segue `vista`; regra de jogo lê `pos`.
- **Celular deitado** (`escalaDaTela`): o animal tem o mesmo tamanho e a mesma inclinação que em pé, em toda a pinça. `CameraRig.height` é a altura da pinça, igual nos dois, e manda em tudo o que depende do zoom. A tela mostra `alturaNaTela`, só a parte que cabe.
  - Girar não muda nada disso. Só quem abre já deitado no navegador vê o tamanho se acertar no primeiro giro, por causa das barras dele. A regra pede tela de toque: a janela baixa do computador fica com a vista de sempre.
- **Tela larga do computador, bordas:** a janela do mapa troca mais cedo (`margemDaVista`). Na muito larga, o foco ainda recua até o canto caber (`manterNaJanela`). O canto não mostra o vazio.
- **O que nasce, some ou vira ponto por distância** soma `VISTA_LARGA.aMais`, o que a tela larga do computador alcança além da do celular (0 no celular, em pé ou deitado): fauna, flor, bicho miúdo e pegadas. Distância nova desse tipo soma também.
- **Girar com o dedo na tela** (`DedosNoGiro`): o dedo do traço e o da barra seguem de onde estavam, sem salto. A pinça em curso acaba ali.

**Conferir:** `rt2_camera.test.ts`, `camera3d.test.ts`, `r43_paisagem.test.ts` e o e2e `paisagem`.

**Armadilhas:**

- A inclinação e o deslocamento já foram de repente, só no meio da pinça, e a passagem incomodava. As duas são retas da ponta à ponta.
- `CameraRig.elasticFollow` ignora alvo inválido e salta direto ao alvo a mais de `FOCO_SALTO_M`; sem isso a câmera atravessa o mapa depois de um teleporte.

## Teclado e mouse

Arquivos: `teclado.ts`, `sim/teclado.ts`, `mouse.ts`

Feito para o computador, mas as teclas valem sempre que chegam. Dedo e caneta não mudam.

- **W A S D** andam direto, relativos à câmera, sem rota, pelo mesmo corpo (`Corpo.dirigir`): mesma velocidade, rampa, terreno e colisão. Contra a parede, escorrega. Começar a andar cancela a rota de toque.
- **Espaço** dá o bote. **Shift** andando corre; parado, não cava. Se a corrida para com ele apertado, volta assim que puder.
- **Não há contorno, pulo automático nem ponte** no teclado. Os colisores valem. Correr contra a árvore a balança e solta fruto, mas não a para.
- **Botão direito** arrastando gira a câmera. **Roda** é a pinça: para a frente aproxima, com teto por evento, para mouse e touchpad renderem parecido.
- **O botão esquerdo no canvas não faz nada:** nem rota, nem toque. Painéis seguem clicáveis.
- A escuta ignora campo de texto e Ctrl, Alt e Meta, e solta tudo no `blur`. As teclas são físicas (`code`), então valem em qualquer layout. A linha TECLADO do ⚙ aparece com mouse ou depois de uma tecla do jogo, e some ao toque de dedo.

**Conferir:** `teclado.test.ts` e `mouse.test.ts`.

## Caminho desenhado

Arquivos: `path_view.ts`, `cor_caminho.ts`

O pontilhado e a marca do destino são desenhados numa cena própria **depois** do passe final (`Pipeline.cenaPorCima`), sem profundidade: nada os cobre, e névoa e tilt-shift não os borram.

- **Começa à frente do corpo** (`inicioDoPontilhado`): `FOLGA_CORPO` vezes o comprimento dela, na escala da fase, contado do centro do corpo. Perto do destino, o último ponto também respeita a folga.
- **Cor:** um creme só para pontos, anel e diamante (`COR_CAMINHO`), lido na grama, na noite e na neve.
- **CAMINHO: PONTILHADO / SÓ DESTINO** (⚙ › CONTROLE E CÂMERA, `galapago-caminho-so-destino`): em SÓ DESTINO ficam o anel e o diamante.

**Conferir:** `caminho_por_cima.test.ts` e `caminho_corpo_cor.test.ts`.

**Armadilhas:**

- O contorno escuro e o ouro saturado foram recusados: o tom se lê sozinho.

## A pata não desliza no apoio (L17/B30)

Arquivos: `patas_lobo.ts`, `sim/inclina_corpo.ts`

A pata que pousou fica parada no chão até subir. A cada quadro, `syncViews` ([`main.ts`](../../web/src/main.ts)) faz ritmo, `soltar`, `mixer.update`, trava e perna, nesta ordem:

- **Ritmo do clipe** (`ritmoDoLobo`): o clipe toca na velocidade real do corpo dividida pela natural dele (`natural` em `CLIPE_LOBO_PASSO` e `CLIPE_LOBO_GALOPE`), entre `RITMO_MIN` e `RITMO_MAX`. Vale na neve, na rampa, na inércia e na corrida.
- **Trava** (`ToquePatas`, em [`pegadas.ts`](../../web/src/sim/pegadas.ts)): do pouso até a pata subir, `desvio` guarda quanto falta para ela ficar na marca. Ao subir volta a zero, já no ar; longe demais (`trava_max`: giro no lugar, tranco) também solta.
- **Perna** (`fixar`, em [`patas_lobo.ts`](../../web/src/patas_lobo.ts)): o osso de IK anda esse desvio e a coxa e a canela dobram até ele. `soltar` devolve os ossos à pose do clipe, então nada acumula.
- **Encosta** (`InclinacaoDoCorpo`): o plano do chão sob as quatro patas chega amaciado em `INCLINA_S`. Subindo ou descendo, o corpo se deita nele; de lado, fica quase a prumo (`TOMBA`); na diagonal, mistura os dois. No tronco, na pedra, na lâmina e no bote, nivelado.
- **Pernas na encosta:** `fixar` leva cada pata do plano do corpo ao do chão (`ChaoDasPatas`): a perna de cima dobra e a de baixo estica. O corpo agacha um pouco (`AGACHA`) para a de baixo alcançar; acima de `DESNIVEL_MAX`, as patas se juntam sob ele.
- **Troca de marcha:** entre passo e galope o clipe novo entra na mesma altura da passada, casado pelo pouso da dianteira esquerda (`faseNaTroca`, chamada em `world_gen.ts`).

A velocidade de jogo não muda. O ponto do pouso é também o da [pegada na lama](clima.md#pegadas-na-lama). **Conferir:** `pegadas_toque.test.ts` e `inclina_corpo.test.ts`; ⚙ › TELEPORTE › LUGARES › **RAVINAS** e **MONTANHA**.

**Armadilhas:**

- Nenhum ritmo zera as quatro patas: no clipe, dianteira e traseira têm passadas diferentes. Por isso a trava existe.
- `ler` vem depois do `mixer.update`, e `fixar` depois do `ler`. O `mixer` só reescreve o osso que mudou no clipe: sem `soltar` antes, a pose parada soma o `fixar` a cada quadro.
- `natural` e `pouso` são medidos no `Lobo.glb`. Clipe novo pede medir de novo, e modelo sem esses ossos não tem trava.

## Toque, marca e habilidades (E2b)

Arquivos: `sim/marca.ts`, `sim/alvos.ts`

**O toque marca, não anda.** Andar é só pelo traço ou pelo teclado. O toque vale em alvo, com folga de dedo: caçador, presa, comida (com a sobrevivência ligada) e ela mesma. No vazio, sem inimigo marcado, só faz algo no meio de um traço e com FOGO.

- **A marca é uma trava de mira** (anel vermelho por cima de tudo). Tocar de novo desmarca; tocar noutro troca. Sai sozinha quando o alvo some e, se é comida, também quando sai da tela.
- **Vale o que estava sob o dedo ao soltar:** o toque só vira evento depois da janela do duplo, e o bicho anda nesse meio-tempo.
- **O alvo é o desenho do bicho:** a folga vale do pé ao meio do corpo como aparecem na tela (`pontoVisto`), também de perto e com ele mais alto que ela.
- **Seletor de habilidades** (⚙ › CONTROLE E CÂMERA, `galapago-hab-<nome>`): FOGO, CRATERA, ÁGUA e VENTO, **todas desligadas por padrão**. Não desliga clima, raio nem os sistemas do mundo.

| ação | sem a habilidade | com ela |
|---|---|---|
| tiro | rosnado: o caçador perto hesita | projétil que acende fogo onde cai |
| bote | impulso, gasta sede | solta também o [sopro](clima.md#sopro-do-bote-e-do-pulo) |
| segurar parada | nada | cratera à frente |
| correr | nada | rastro de água no seco; sobre a água, corre na lâmina |

- **Mira do tiro:** o inimigo marcado; sem ele, o destino que o traço do jogador tem na hora do toque (`Corpo.destinoDoTraco`); indo sozinha, nenhum. Mais longe que o alcance, o tiro cai no meio, na direção dele. Depois do disparo ela segue o caminho.
- **Tiro:** força e carga fixas (`tiro_carga_s`); ela para enquanto carrega, e no ar a carga espera o pouso. Sem fome ou sem FOGO, o inimigo marcado leva o rosnado. A fome é gasta no **disparo**: carga desfeita (também por traço novo) ou toque repetido não custa.
- **Cratera recusada** (chão mexido demais, fora da janela) não gasta fome.
- **Fogo** só pega em célula com combustível e seca.
- **Bote:** para cima e para a frente, também parada; vai mais longe correndo e muda com a fase.
  - Com alvo marcado a até `mira_x` do alcance, cai nele; morro acima, o alcance se conta ao longo do chão. Sem marca, mira sozinho o [bicho miúdo](fauna.md#comida-mínima-e-microfauna-e3d) à frente.
  - Tronco de árvore em pé no meio do voo: ela para antes dele. Pedra e tronco caído, passa por cima.
  - Na rota, mira o ponto do caminho no fim do alcance e corta a curva; no pouso a rota segue.
  - O pouso empurra o que está perto. Em célula não andável, dentro de tronco em pé ou pedra alta, na falésia ou alto demais ([regra do pulo](mundo.md#andar-no-relevo)), recua pela linha do salto. A falésia e a altura se conferem na decolagem (`Mundo.alvoDoBote`): contra o paredão, o voo já vai ao pé dele.
  - Pedido no ar, o bote espera o pouso (`buffer_s`).
- **Trecho zerado barra a ação:** sem fome não há habilidade; sem sede não há bote nem corrida ([sobrevivência](#sobrevivência-e1)).
- **Golpe do fim do traço** (no inimigo marcado): tem dano próprio (`criatura.dano.golpe`), sem fogo e sem gastar fome, com FOGO ligada ou não.
- **Levou um golpe:** fica um instante sem poder ser atingida de novo (`invencivel_s`): o golpe de outro caçador erra.

**Conferir:** ⚙ › SOBREVIVÊNCIA › **CHAMAR PREDADOR E PRESA** traz alvos na hora, com a sobrevivência ligada. Testes `e2b_controle.test.ts` e `b36_b37_bote.test.ts`, `b119_bote.test.ts` e `cb1_decisoes.test.ts`.

**Armadilhas:**

- O voo do bote e a decolagem são posições locais: entram em `Corpo.rebasear`. Sem isso, a troca de janela no meio do voo puxava o corpo de volta e a câmera saía do mapa.
- `Corpo.passo` sai sempre com números finitos (`_sanear`). Conta nova no corpo passa por ela.

## Contato e pulo automático (R7)

Arquivos: `sim/contato.ts`, `sim/saida_rota.ts`, `sim/travessia.ts`, `sim/atracao_travessia.ts`

Números no bloco `contato` de [`acoes.json`](../../dados/acoes.json). A régua é o **porte**: os limites do corpo e do pulo são multiplicados pela escala da fase, então a bola de pelo pula metade do que o adulto pula. Os do contorno e da ponte valem em metros para todos.

- **Colisores finos:** a árvore em pé é o círculo do tronco (`colisoresDasArvores`); a pedra, um círculo com a altura dela, e o tronco caído, uma cápsula, com outra atravessada no pé para as raízes (`colisoresDaFlora`). O escombro da cratera, a cova, os galhos e a copa deitada não barram.
- **O que ela faz diante de um** (`decidir`):

| obstáculo | ação |
|---|---|
| mais baixo que `passa_por_cima_m` | pisa por cima |
| árvore, ou estreito visto do caminho | contorna |
| baixo e largo, com caminho e pouso livres | pula sozinha |
| alto e largo | contorna se der; senão para com a rota guardada, e o bote passa |

- **Tronco caído:** ela só o pula se o traço o cruza (`_cruzaTronco`), no ponto baixo para o porte; senão, vai pela ponta ou pela frente das raízes, na volta mais curta (`_voltaDoTronco`). Ao longo dele, segue ao lado; no canto com as raízes, rodeia por elas.
- **Pulo automático** (PULO AUTO, ligado; a escolha fica em `galapago-pulo-auto`): é um arco, não o bote, e gasta menos sede. Também sobe e desce degrau do relevo (`pulo_auto_sobe_m`, `pulo_auto_desce_m`) quando o caminho continua. Degrau maior pede o bote.
  - O pouso se escolhe na decolagem (`_mirarPouso`), e ela voa reto até ele, na velocidade que tinha: ao lugar mais longe que alcança e em que cabe, virando para o traço (`PULO_VIRA`). Se só cabe perto, o arco encurta. Traço e tiro pedidos no ar esperam o chão.
- **Pulo da encosta** (`_tentarPuloEncosta`, `pular.encosta`): correndo barranco acima, ela sobe em saltos curtos, só onde são mais rápidos que a corrida que a [encosta](mundo.md#andar-no-relevo) freia (~40°). Gasta a sede do pulo automático; vale no teclado. A quina ao lado de um traço livre se contorna (`aoLado`).
- **Contorno:** barrada, ela escorrega pela tangente do colisor e mantém o sentido do giro até se afastar dele (`esquece_lado_m`). No canto entre dois obstáculos, vira. Andando, passa um pouco longe da árvore; em vão estreito, rente. Água, rocha e desnível usam o leque (`desvio_angulos`).
- **Quina** (`_acharQuina`): barrada, sem contorno nem pulo, se há reta livre até o traço logo adiante, com o traço livre depois, ela vai reto a esse ponto e segue. Sem reta livre, para ali.
- **Rodear** (`_rodear`): se contorna `rodeia_m` sem avançar no traço (tronco com pedra na ponta, duas pedras juntas), segue a parede sempre do mesmo lado, passando ao vizinho no canto, até ver o traço depois do obstáculo. Numa cunha onde nenhum passo cabe, começa na hora.
- **Saída** (`acharSaida`): se em `desiste_volta_m` a parede não a levou ao traço, procura uma vez o caminho mais curto até ele, numa grade fina de 12 m para cada lado, e anda por ele. Se o traço logo depois está num bolso fechado, vai ao primeiro ponto adiante que alcança.
- **Caminho perdido** (o pulo a tirou dele, algo o barrou): procura outro, até `SAIDAS_BARRADAS_MAX` vezes. **Cercada**, sem caminho, para ali, com a rota guardada, e só procura de novo se o traço crescer.
- **Esbarrão:** na corrida, e no freio do fim dela, não há folga, e o corpo conta mais fino contra a árvore (`raio_corpo_correndo_m`): raspar não é bater.
- **Na batida,** ela bate no tronco, para e a rota se desfaz. Só aquela árvore balança e solta fruto. Conta só o passo reto dela que entra no tronco: o contorno de uma pedra sonda a árvore ao lado sem tocá-la. Num bicho, uma batida por traço, mesmo com o dedo na tela.
- **Ponte** (`aderePonte`): o [tronco caído sobre água ou vala](flora.md#árvores-caídas), não em terra firme. Se o traço corre junto dele, ela sobe (por cima das raízes também), anda no topo sem contar a água e desce na ponta ou onde o traço sai; o que só cruza segue a tabela. O puxão para o meio é de até meio passo.
- **Travessia de pedras** ([o dado](agua.md#margem-na-montanha)): ponte de apoios soltos, com a mesma regra de aderir. Entra-se pelas margens, com PULO AUTO e sede (gasta um pulo só; só a sede zerada a deixa a nado), e ela salta de apoio em apoio.
- **Atração** (`atrair`), dela e do tronco-ponte: o traço que cruza a água perto (`ATRAI_MEDIA_M`, `ATRAI_PONTA_M`) passa pela linha; não o longe, ao longo do rio, de volta à mesma margem ou que acaba na água. Com o dedo na água, espera em terra (`dedoNoTraco`). Barrada, volta ao traço.
- **Na pedra:** o traço que acaba no rio a deixa de pé na mais perto, sem passear; o que sai para o lado a leva à água; o bote pousa nela. O golpe a derruba para o lado em que bateu (`ponte:cai`), e às pedras ela só volta depois de sair em terra. O caçador a alcança ali, ao contrário do tronco.
- **Troca de janela:** os colisores são refeitos, e o corpo acha na lista nova, pelo lugar, o tronco em que anda, a pedra que contorna e a árvore já batida (`_religarColisores`).

**Conferir:** ⚙ › TELEPORTE › LUGARES › **MATA**, correndo contra uma árvore; a travessia de pedras, no e2e `montanha.spec.mjs`.
Testes `r7_contato.test.ts`, `b44b_ponte.test.ts`, `b48_esbarrao.test.ts`, `b70_esbarrao_certo.test.ts`, `b75_b76_contato.test.ts`, `cb6_rota.test.ts`, `saida_rota.test.ts`, `cb7_raizes.test.ts`, `pt1_travessia.test.ts`, `bg2_subida.test.ts`, `b119_pulo.test.ts` e `b119_quina.test.ts`.

**Armadilhas:**

- A célula inteira da árvore como parede foi trocada pelo círculo: ela travava rotas que hoje chegam.
- O leque de desvios sozinho seguia em paralelo ao caminho, sem sair do contorno: por isso o colisor usa a tangente. E um passo reto livre não encerra o contorno: esquecer o lado nele a prendia num vaivém diante da pedra.
- No canto, seguir pelo vizinho sem largar o passo reto a deixa tremendo, e só virar de lado a faz ir e voltar. Por isso `_rodear` ignora o passo reto e mira o traço depois do obstáculo: o alvo comum, logo à frente, a puxa de volta ao canto.
- A reta se confere de 4 em 4 px: a lasca de falésia mais fina não aparece nela, mas barra o passo miúdo. E virar com o traço no ar fazia a criatura passar do pouso conferido e ser puxada de volta.
- O esbarrão já soltou vento e balançou a mata em volta: recusado. A batida só chega à copa, ao tronco e aos frutos daquela árvore.

## Sobrevivência (E1)

Arquivos: `sobrevivencia.ts`, `sim/necessidades.ts`, `sim/barra.ts`, `barra_tom.ts`

Dados: `necessidades.json`

**Começa desligada** (⚙ › SOBREVIVÊNCIA, `galapago-sobrevivencia`). Desligada, não há barra, bicho que ataque nem morte, a corrida não gasta nem cansa e o lobo tem o tamanho normal. Os números, todos provisórios, estão em [`necessidades.json`](../../dados/necessidades.json).

**A barra** fica no topo, sem texto nem número. A faixa vermelha é a **vida**; por dentro corre a linha **fome, sede e sono**, em três terços da vida. Os três trechos são a energia: não há estamina à parte.

- **A caixa ferida aperta a linha:** nenhum trecho passa da vida. Ferida a 60 %, comer e dormir só enchem até 60 %.
- **Alerta:** abaixo de `alerta_baixo` o símbolo do trecho pisca; zerado, pisca mais rápido. A vida perdida fica clara um instante antes de sumir.
- **Estados** (frio, calor, queimadura, envenenado): um símbolo por estado, à esquerda da barra. Os símbolos são formas simples em SVG (`SIMBOLOS`).
- **Forma e lugar:** blocos `barra.fisica` e `barra.topo`. **Tom:** as cores ficam, mas saturação, brilho e um pouco do matiz seguem o bioma ([`barra_tom.ts`](../../web/src/barra_tom.ts)), sem perder o contraste mínimo.

**O gasto** (`gasto_dia`, `gasto_evento`, `gasto_s`) é absoluto: a mesma ação gasta o mesmo em qualquer fase, menos o que a evolução baixar.

- **Sede** é o movimento: a corrida é a mais cara. **Fome** são as habilidades. **Sono** é estar acordada e cada comando do jogador.
- **Regeneração:** sem trecho zerado, a vida volta sozinha, mais depressa com os três cheios. Frio, calor, queimadura e veneno não a cortam: só tiram o próprio dano.
- **Trecho zerado** drena a vida, corta a regeneração e trava uma coisa:

| zerou | o que acontece |
|---|---|
| fome | as habilidades não saem |
| sede | não corre nem dá bote, e anda devagar (`fraco_velocidade`) |
| sono | procura copa perto por uns segundos, sem ouvir o jogador; sem copa, apaga onde está e ignora traço e toques. Acorda com o sono cheio, no toque nela a partir de `sono_acorda_toque`, ou com um golpe |

- **Fogo:** passar por uma célula queimando, no chão ou no bote por cima das chamas, acende a queimadura, que segue uns segundos depois de sair.
- **Imune ao fogo:** com a habilidade FOGO ligada, mesmo com fome, chama nenhuma a queima, acorda ou desvia (`imuneAoFogo`); os bichos seguem queimando.
- **Morte:** a tela escurece com a causa e o jogo recomeça na mesma semente, na origem e na data inicial do calendário, como bola de pelo. As edições do relevo ficam; a [vida salva](#salvar-a-vida-e5c) é apagada.
- **Relógio:** as necessidades andam no tempo real, não no ACELERADOR do calendário.

**Conferir** (⚙ › SOBREVIVÊNCIA):

- **RELÓGIO DE TESTE** acelera só as necessidades; **REPOR** enche os trechos.
- **FERIR A VIDA**, **ZERAR TRECHO** e **ESTADO** mostram cada caso da barra. O estado é de verdade: tira vida.
- O registro traz `sobrevivencia`. Testes `barra.test.ts` e `necessidades.test.ts`.

**Armadilhas:**

- O porte sai sempre da medida de nascença do lobo (`porteDoLobo`), nunca da escala atual. Senão, ligar e desligar encolhia o lobo.
- `proteger` e `amparar` seguram a vida durante os [dois testes](medicao.md#os-dois-testes). Não são regra de jogo.

## Comer, beber, dormir e afinidade (E3b)

Arquivos: `sim/comer.ts`, `sim/instinto.ts`, `sim/dieta.ts`

Não há botão de comer. Parada um instante (`parado_para_agir`), ela age sozinha nesta ordem: **bebe, morde, pasta**. Andar interrompe.

- **Beber:** na beira de qualquer água, ou nadando parada, até encher. Nadando ela não come nem se deita. Começa com a sede um pouco abaixo do cheio, para não prendê-la na margem.
- **Comer pela marca:** a comida marcada é mordida quando está ao alcance. Com afinidade (`seguir_marca`), ela vai sozinha até lá. Sem marca e sem instinto, parar perto não come. Saciada, não morde.
- **O que se come pela marca:** fruto maduro na moita e na planta de chão, fruto caído (o podre também) e cogumelo. O fruto no alto da copa precisa [cair](#frutos-em-destaque-e-derrubar-e3c). A pinha não se come.
- **Presa e bicho miúdo** não se mordem pela marca: ela os [pega](fauna.md#comida-mínima-e-microfauna-e3d).
- **Nutrição:** por espécie em `fome_por_mordida`; fruta suculenta também mata sede. Carne alimenta mais.
- **O comido some da planta** e volta no ciclo seguinte do calendário. O registro é só da sessão, e desligar a sobrevivência o limpa.

**Instinto de fome:** abaixo de `instinto.inicio` ele cresce com a fome. Ela enxerga comida mais longe, vai sozinha à mais perto que não recusa e pode ignorar o traço que a afasta. Se não chega a tempo, desiste e evita aquele ponto por um tempo.

**Bebendo**, ou com sede na beira, o instinto de fome espera ela acabar; a marca do jogador, não.

**Tóxico:** azevinho e mata-moscas não alimentam e envenenam. Na primeira vez ela não sabe. Cada mal-estar sobe um grau de **recusa** da espécie: o instinto a ignora, e marcada só obedece com afinidade maior a cada grau (`recusa_limiar`). A recusa vale pela vida.

**DIETA** (⚙ › SOBREVIVÊNCIA, `galapago-dieta`, padrão onívora; bloco `dieta` de [`microfauna.json`](../../dados/microfauna.json)):

| dieta | come | rende mais |
|---|---|---|
| herbívora | grama, fruta e verdura | tudo o que come |
| carnívora | bichos miúdos e presa | tudo o que come |
| onívora | bichos miúdos, fruta e presa; grama não | nada |

- A herbívora com fome **pasta** parada no chão seco, se não há nada melhor ao alcance.
- A dieta também muda o [trato dos caçadores](fauna.md#saídas-além-de-fugir-e-lutar-e4b-2).

**Afinidade** (oculta, 0 a 1): quanto ela segue o jogador.

- **Sobe** ao atender uma necessidade baixa e andando junto. **Desce** com trecho baixo (o que mais pesa), comandos demais seguidos e mandar comer o recusado. Com o sono em dia ela vale mais.
- **Baixa**, ela hesita antes de sair e às vezes larga a rota no meio. Nunca trava.

**Conferir** (⚙ › SOBREVIVÊNCIA): **FOME A 20 % E SONO A 40 %** mostra o instinto; **AFINIDADE** a força alta ou baixa. O BAIXAR REGISTRO traz o que ela comeu desde que a página abriu. Teste `e3b_comer_dormir.test.ts`.

**Armadilhas:**

- Comer só por parar perto foi trocado pela marca: ela é o jeito de mandar comer.
- A recusa vale para a espécie, não para o fruto podre.

## Noite, sono e frio (E3)

Arquivos: `sim/frio_sono.ts`

Números no bloco `frio_sono` de [`necessidades.json`](../../dados/necessidades.json).

- **Dormir é tocar nela.** De dia só com sono baixo; à noite, com mais folga. Mandar andar ou tocar nela de novo acorda; dormindo, ela não passeia sozinha. Com o sono no que cabe na vida de agora e com luz, acorda sozinha. Dormindo ou atordoada, ela não morde.
- **Golpe ou fogo a acordam**, com o aviso, sem fuga: ela só não fica dentro das chamas. Vale mesmo apagada de exaustão ou a caminho da copa.
- **Quase sem sono** (abaixo de `golpe_desmaia_abaixo`), o golpe só a acorda por `golpe_desmaia_s`: ela obedece e desmaia de novo no lugar, com o aviso.
- **O prazo do desmaio** recomeça a cada golpe; queimando ela segue acordada, também se o sono zera ali, e o prazo conta do fim do fogo. Deitar nesse meio-tempo não evita o desmaio.
- **Abrigo:** dormindo debaixo de copa cheia o sono volta duas vezes mais rápido. Contam a copa e a [árvore caída](flora.md#árvores-caídas), não a moita. A regra aceita toca, mas o jogo não tem nenhuma. Dormindo, fome e sede caem menos.
- **Temperatura sentida:** ar e lugar ([clima](clima.md#temperatura)), menos o molhado, mais o abrigo. Para o calor, a sombra refresca.
- **Frio** abaixo de `limiar_c`: tira pouca vida e gasta fome. **Calor** acima de `limiar_calor_c`: tira pouca vida e gasta sede.
- **Molhado:** a chuva a céu aberto molha aos poucos; entrar na água, na hora. Copa e árvore caída abrigam; a mata do chão, só em parte. Encharcada, o frio começa antes e dói o dobro.
- Deitar, molhar e secar andam em segundos reais; o resto, no relógio das necessidades.

**Conferir:** `sono_passeio.test.ts`; ⚙ › SOBREVIVÊNCIA › **MOLHAR** e **ESTADO**; ⚙ › TEMPO E CLIMA para acelerar e mudar o clima.

## Frutos em destaque e derrubar (E3c)

Arquivos: `frutos_queda.ts`, `sim/derrubar.ts`, `sim/registro_lugar.ts`

Números no bloco `e3c` de [`frutos.json`](../../dados/frutos.json). O ciclo e o desenho do fruto são da [flora](flora.md#frutos-e-flores-das-árvores).

- **Menos frutos:** nas árvores de fruto comível fica só `fracao_arvore` de cada âncora. Esvaziar uma árvore pede vários balanços.
- **Destaque:** o maduro comível fica mais saturado, com brilho e contorno leves; o bom no chão, um pouco menos. Verde, flor e podre, nenhum.
- **Derrubar:** [esbarrar](#contato-e-pulo-automático-r7) correndo numa árvore de fruto, ou passar perto dela com a rajada do bote com VENTO, balança a árvore e solta uns maduros. Passar correndo rente a ela, sem tocar, não solta. A mesma árvore só conta de novo depois que ela se afasta. A moita não é derrubada.
- **Queda:** o fruto cai do galho com um quique.
- **No chão:** fica bom uns dias, depois podre, e some. O podre repõe metade e envenena por pouco tempo; não vira recusa.
- **Comidos e derrubados** ficam em `RegistroPorLugar`, só na sessão.

**Conferir** (⚙ › SOBREVIVÊNCIA): **FRUTOS: TODOS MADUROS** e **APODRECER FRUTOS DO CHÃO**. ⚙ › TELEPORTE › **MATA**, junto de uma árvore com frutos. Teste `e3c_frutos.test.ts`.

## Fases e relatório (E5b)

Arquivos: `sim/fases.ts`

Números no bloco `fases` de [`necessidades.json`](../../dados/necessidades.json). Três fases, **bola de pelo**, **filhote** e **adulto**, mudam tamanho, velocidade, pulo, resistência ao frio e dano. As duas primeiras duram uma troca de lua cada, no relógio das necessidades.

- **Vivência:** o que ela faz conta no dia e na semana: correr, nadar, passar frio, caçar, comer fruta, usar habilidade. O `ref` diz quanto de cada uma vale um ponto.
- **Relatório:** abre quando ela **dorme à noite** (exausta, só depois de deitar), uma vez por noite, e pausa o jogo: corpo, bichos, relógio, chão, fogo, chuva nas poças, rastro na água e folha molhada seguem de onde estavam ao fechar.
- **O relatório** mostra o dia e três opções do tema da fase, as que mais casam com a vivência.
- **As noites acumulam, a lua aplica:** cada escolha soma peso; na troca de lua a vivência da semana soma mais e uma opção é **sorteada pelos pesos**. Favorece, não garante. Sem nada, nada muda.
- **Cada mudança** pode baratear uma receita de gasto, somar a um número da fase e tem nome e efeito escritos. O modelo do lobo não muda.

| fase | tema |
|---|---|
| bola de pelo | arquétipo: locomoção, cobertura, dieta, sentidos, órgão |
| filhote | elemento inicial: fogo, água, vento ou cratera, que passa a gastar menos |
| adulto | desempenho; às vezes a terceira opção é o segundo elemento |

- **O adulto se aperfeiçoa** no uso: correr, pular e caçar melhoram o próprio número, até um teto (`aperfeicoamento`).
- **As luas têm teto:** a soma das melhoras de cada número para em `teto_melhoras`, e o gasto não cai abaixo de `receita_min`. Números provisórios. O painel da lua avisa o que já está no teto.
- A liberação das habilidades pelo elemento é só texto: no jogo as quatro seguem no seletor.

**Conferir** (⚙ › SOBREVIVÊNCIA): **ABRIR RELATÓRIO AGORA**, **PULAR PARA A TROCA DA LUA** e **FASE**. Teste `fases.test.ts`.

**Armadilhas:**

- Com o relatório aberto a vivência não conta.
- `corridaMaxima` usa a velocidade da fase: mudar a dela muda também a do [carnívoro](fauna.md#caçadores-e4b-1).

## Salvar a vida (E5c)

Arquivos: `sim/salvar_vida.ts`, `sim/chao_firme.ts`, `salvar_vida_view.ts`

Recarregar a página continua a mesma vida, com a SOBREVIVÊNCIA ligada. A chave é `galapago-vida-v1` no `localStorage`, com a versão dentro (`VERSAO_VIDA`).

- **Entra:** a barra e os estados, idade e fase, vivência, escolhas, pesos e mudanças, o relatório ou o painel da lua aberto, afinidade e recusas, o relógio, a posição e o rumo. Em outra semente, o lugar é o início; com outra `VERSAO_GERADOR`, o chão firme mais perto (`chaoFirmePerto`).
- **Não entra:** caçadores e bichos, o comido no mundo e as opções do ⚙, que têm chave própria.
- **Quando grava:** a cada `INTERVALO_SALVAR_S`, ao esconder a aba e ao sair da página, só com a sobrevivência ligada e se outra aba não entrou no mundo depois ([duas abas](web.md#preferências-e-save)). A morte apaga na hora, e recarregar na tela dela recomeça na origem.
- **Desligada:** o jogo abre no lugar do link, às 9 h, e a vida guardada fica intacta. Ligar a opção recarrega nela. Desligar na tela de morte cancela o recomeço: ela segue onde está, e religar dá uma vida nova.
- **Save de outra versão ou corrompido:** vida nova, aviso `E5c:` no console e chave apagada. Campo estranho num save válido é preso à faixa.

**Conferir** (⚙ › SOBREVIVÊNCIA): **APAGAR VIDA SALVA** recomeça. Testes `salvar_vida.test.ts`, `vida_guardada.test.ts`, `chao_firme.test.ts` e `dono_do_save.test.ts`.

**Armadilhas:**

- Campo novo na vida entra em `sim/salvar_vida.ts` com faixa e valor de começo, senão save antigo volta quebrado.
- Uma versão antiga guardada no aparelho lê o mesmo save e apaga o que não entende: o que ela recusa vai em campo novo, como o relógio negativo (`relogioAntesS`).
- A afinidade gravada é a de verdade, não a forçada pelo botão de teste.
