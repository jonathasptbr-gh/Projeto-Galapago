# Criatura — comandos e corpo

A criatura é o corpo que o jogador guia. O [corpo](../../web/src/sim/corpo.ts) decide caminho, velocidade, colisão, salto e ações. O modelo só mostra: nenhuma regra depende do clipe. O que falta do núcleo está no [conceito](../conceito/nucleo.md). O que mora em outro guia:

| assunto | guia |
|---|---|
| câmera e caminho desenhado | [câmera](camera.md) |
| bichos | [fauna](fauna.md) |
| modelo do lobo, pelo e som | [arte](arte.md) |
| neve e lama | [clima](clima.md#superfície-do-chão) |
| vau e nado | [rios](rios.md#água-simulada) |
| rastro na água | [água](agua.md#rastro-e-obstáculos) |
| subir e descer o relevo | [mundo](mundo.md#andar-no-relevo) |
| painel ⚙ e preferências | [web](web.md#painel-de-opções) |

## Comandos

Arquivos: `sistemas/criatura.ts`, `sim/comandos.ts`, `sim/corpo.ts`

O [sistema da criatura](../../web/src/sistemas/criatura.ts) é o dono do corpo dela: faz nascer, dá o passo fixo (o mesmo em qualquer taxa de quadros), diz o que ela fez e onde aparece no quadro (`VistaDela`).

O que se pede a ela, sem dizer com que dedo ou tecla (`Comandos`). O caminho, o teclado e o ensaio pedem por aqui, e só por aqui: a mesma ação dá o mesmo resultado, e um controle novo pede as mesmas.

- **Andar:** `dirigir` (na direção, sem rota, a trote ou na marcha `livre`, no quanto do trote que se pede), `seguir` (um caminho dado de uma vez) e o traço ao vivo (`tracar`, `concluirTraco`, `desfazerCaminho`).
- **Agir:** `correr`, `pararDeCorrer`, `abaixar` (parada, sem nada ao alcance: hoje só abre a cratera, com ela ligada), `pular` (o bote), `atirar` (só com a habilidade FOGO) e `interromper` (corta a corrida, sem embalo).
- **Mexer no mundo:** `interagir` (o que fazer, hoje só comer, com o ponto do alvo) e `desistir` (largar antes de acabar). O corpo para na hora, vira-se e avisa `fez:comer` no fim; andar, pular ou levar golpe interrompe.
- **Ela nunca anda sozinha** (operador): sem comando, fica onde está, por quanto tempo for.
- **Trocar de comando não dá tranco:** a direção e o caminho novos partem da velocidade em que ela está (`_vel`, `_rampaDe`).
- **Correr é de quem anda, abaixar é de quem está parada:** fora disso, o pedido é recusado. Quem escolhe entre os dois é o gesto (`temRumo`).
- **Cada corpo tem os seus comandos** (`criarComandos`), que leem o mundo e os alvos a cada pedido: a janela os troca.

**Conferir:** `comandos.test.ts` põe o dedo, a tecla e o pedido direto lado a lado, quadro a quadro, e procura no código quem chame os métodos de mando do corpo por fora.

## Gestos e traço

Arquivos: `sistemas/entrada.ts`, `sim/caminho.ts`, `sim/gestos.ts`, `sim/dois_dedos.ts`, `sim/trajetoria.ts`

Dados: `gestos.json`, `acoes.json`

O [caminho](../../web/src/sim/caminho.ts) guarda o gesto em curso e o traço no chão, e transforma o que o dedo faz em pedido aos [comandos](#comandos). Qual dedo é o do gesto e qual gira a câmera é da [entrada](../../web/src/sistemas/entrada.ts), com a barra, o mouse e as teclas; o [sistema do caminho](../../web/src/sistemas/caminho.ts) guarda o gesto e diz que chão está sob o dedo.

[`gestos.json`](../../dados/gestos.json) tem os limiares do toque e a ação do toque duplo e do segurar (`pular`, `segurar`, `soltar_segurar`; outra não faz nada); [`acoes.json`](../../dados/acoes.json), velocidades, cargas, sprint, rota e contato.

| gesto | o que faz |
|---|---|
| arrastar um dedo, perto | joystick: ela anda para onde ele aponta, até o trote |
| arrastar além do raio, ou soltar logo | desenha a rota no chão, com o traço inteiro desde o toque |
| um toque, no meio de um traço | com FOGO, [tiro](#toque-e-habilidades-e2b) no destino; senão, nada |
| dois toques | bote |
| segurar com [ícone](#segurar-é-o-mundo) | faz o que ele mostra |
| segurar com rota, sem ícone | corrida (sprint), até soltar |
| segurar com rota e arrastar o mesmo dedo | corrida travada, com rota nova |
| segurar parada, sem ícone | com CRATERA, abre uma (no embalo do fim da rota, nada) |
| dois dedos | giro ou zoom |

- **Joystick, o começo do traço:** da beira do toque (`toque_max_px`) até o raio (`joystick_limite_mm`, em mm de tela por `PX_POR_MM`), a velocidade vai de `joystick_minimo` ao trote, sem degrau, pela distância do dedo ao toque; no meio do raio já é o passo normal. O tempo corre normal.
  - Dedo parado mantém a velocidade. Ao soltar, ou de volta ao ponto do toque, ela para na hora; o dedo que fica nesse ponto passa a segurar. De pé numa pedra da travessia, ele só a vira: quem segue pelas pedras é o caminho.
  - Pega `joystick_espera_ms` depois de o dedo sair do toque, pela hora dos eventos. O traço rápido, que passa de `traco_rapido_mm` e se solta logo (`SOLTO_MS`), é caminho. O clipe segue a velocidade dela (`DEPRESSA_X`), não o comando.
- **O traço é guardado desde o toque** (operador), sem aparecer dentro do raio. Passou do raio, aparece e vale **inteiro**, com a forma que o dedo fez (`virarCaminho`). Não volta a ser joystick com o mesmo dedo.
  - Sai dela, onde ela está: o que ela já andou não come o começo do traço nem a faz voltar.
  - **Quem dirigia não rabisca o chão:** se dentro do raio o dedo andou pouco para o tempo que levou (`DIRIGE_PX_S`), parou num rumo (`FIRME_MS`) ou deu voltas (`VOLTAS_RAIOS`), vale a reta do toque até ele. Parou de volta no ponto do toque: vale o traço que sair dali.
- **Rota:** trota sempre. A saída tem rampa; no fim sobra um pouco de inércia.
- **Atrás do dedo que ainda desenha** (`ACOMPANHA_PX`): perto do fim do traço a velocidade cai com o que falta, e ela vai no ritmo dele. O traço ainda curto (na corrida) anda com ela, até dar um caminho (`brotou`). Solto o dedo, ela acelera pela rampa; correndo, o teto não vale.
- **Fim do traço com o dedo na tela:** ela chega e para (`Corpo.tracoFeito`). O dedo parado não recomeça nada. Se ele segue desenhando, só o pedaço novo vale, a partir dela. O mesmo quando a rota é desfeita no meio do desenho.
- **Fim em cima de um obstáculo:** ela para encostada nele, onde começaria a se afastar do fim (`_passouDoFimCoberto`).
- **O caminho andado não volta:** o avanço na rota (`rotaT`) só cresce, também no contorno e na ida e volta.
- **O chão freia:** neve funda, lama e vau tiram velocidade.
- **Sensibilidade do traço** (⚙ › CONTROLE E CÂMERA, `galapago-sens-traco`): multiplica o ganho por direção (`fatorSensibilidade`), que já é dobrado para os lados e para baixo. Não há teto por passo.
- **O tempo do toque** é o do dedo (`timeStamp` do evento), não o do quadro que o tratou: com o jogo engasgado, um toque curto segue sendo toque. Depois de um quadro lento (`ENGASGO_MS`), o gesto só é decidido com a fila de toques vazia.
- **Câmera lenta:** enquanto o traço é desenhado, o mundo todo anda a `planejamento.escala_tempo`: ela, bichos, relógio, água, vento. Com o dedo parado (`desenho_parado_ms`, sem contar o tremor, `TREMOR_PX`) ou fora da tela, volta ao normal. A câmera e o som não mudam.
- **Dois toques:** conta a hora em que o segundo dedo **desce** (`toque_duplo_janela_ms` depois do primeiro sair). Se desce longe (`toque_duplo_dist_px`), são dois toques, e o primeiro vale na hora.
- **Cancelar:** `pointercancel`, aba escondida e a chegada do TELEPORTE anulam o gesto inacabado, sem virar tiro nem rota.
- **Bater na árvore desenhando** encerra o traço: o resto daquele arrasto não vale, e ela só volta a andar com um toque novo. Se o dedo só segurava, arrastá-lo depois da batida é traço novo.

**Corrida travada** (função, por decisão do operador): com ela já correndo pelo segurar, arrastar o mesmo dedo desenha a rota nova a partir dela sem parar a corrida, e ao soltar ela **continua correndo**. Outro traço também não a para, e já é caminho desde o toque: correndo não há joystick.

- **Para** no fim da rota, ou com o esbarrão. Correr não cansa: nada a limita.
- **Para na mão:** segurar de novo, sem arrastar, e soltar.
- **Por que o soltar não para:** depois do arrasto o gesto termina como `trajetoria`, não como `segurar_fim`, e só este manda `soltar_segurar`. É de propósito: não "corrigir".

**Dois dedos** ([`dois_dedos.ts`](../../web/src/sim/dois_dedos.ts)), em qualquer lugar da tela:

- **Juntos:** o gesto de um dedo é anulado. Se o meio anda para o lado (`LIMIAR_DOIS_DEDOS_PX`), é giro; se a distância muda (`LIMIAR_PINCA_PX`, em dois eventos seguidos), é pinça. Decidido, fica até um dedo sair: pinçar não gira e girar não dá zoom.
- **Um já desenhando ou no joystick:** o segundo só gira a câmera e ela segue o primeiro. O papel é do dedo: se o que desenha sai e o da câmera fica, o próximo dedo desenha outro caminho. Um terceiro dedo não faz nada; se os outros dois saem, ele espera sair ou fazer par com um dedo novo.
- **Na barra do topo** (`BarraGiro`) o giro é o do ponto do meio dos dedos que estão nela: entrar ou sair um não faz a vista saltar. O dedo na barra é da câmera; outro no jogo desenha.

**Conferir:** `traco_curto` (o joystick e a passagem ao caminho, também com o quadro atrasado), `sistema_entrada` (o dedo, a barra, o mouse e as teclas até o corpo e a câmera),
`caminho`, `dois_dedos`, `toque_atira_e_bote`, `corrida_travada` (do toque até cada parada), `rota_acaba`, `toque_duplo_e_barra`, `gestos`, `sensibilidade_traco` e os e2e `traco_curto` e `dois_dedos`.

**Armadilhas:**

- Com o quadro atrasado, os eventos chegam velhos e em fatias, com o resto do traço ainda na fila. Medir a espera do joystick pelo relógio do quadro lia o traço rápido como joystick, e o tamanho do caminho mudava com o ritmo dos quadros.
- Um evento só de distância pode ser o passo de um dedo que arrasta junto com o outro: por isso a pinça pede dois.
- Objeto do mapa (árvore, tronco, clareira) nunca é alvo: não recebe batida, mira nem golpe no fim da rota.

## Teclado e mouse

Arquivos: `teclado.ts`, `sim/teclado.ts`, `mouse.ts`

Feito para o computador, mas as teclas valem sempre que chegam. Dedo e caneta não mudam.

- **W A S D** andam direto, relativos à câmera, sem rota, pelos mesmos [comandos](#comandos) (`dirigir`): mesma velocidade, rampa, terreno e colisão. Contra a parede, escorrega. Começar a andar cancela a rota de toque.
- **E** segurada faz o do [ícone](#segurar-é-o-mundo). **Espaço** dá o bote. **Shift** andando corre; parado, não cava. Se a corrida para com ele apertado, volta assim que puder.
- **No teclado e no joystick não há contorno, travessia nem pulo automático** de obstáculo ou degrau; só o [pulo da encosta](#contato-e-pulo-automático-r7). Os colisores valem. Correr contra a árvore a balança e solta fruto, mas não a para.
- **Botão direito** arrastando gira a câmera. **Roda** é a pinça: para a frente aproxima, com teto por evento, para mouse e touchpad renderem parecido.
- **O botão esquerdo no canvas não faz nada:** nem rota, nem toque. Painéis seguem clicáveis.
- A escuta ignora campo de texto e Ctrl, Alt e Meta, e solta tudo no `blur`. As teclas são físicas (`code`), então valem em qualquer layout. A linha TECLADO do ⚙ aparece com mouse ou depois de uma tecla do jogo, e some ao toque de dedo.

**Conferir:** `teclado.test.ts` e `mouse.test.ts`.

## A pata não desliza no apoio (L17/B30)

Arquivos: `corpo_view.ts`, `patas_lobo.ts`, `sim/inclina_corpo.ts`

A pata que pousou fica parada no chão até subir. A cada quadro, `CorpoView` ([`corpo_view.ts`](../../web/src/corpo_view.ts)) faz ritmo, `soltar`, `mixer.update`, trava e perna, nesta ordem:

- **Ritmo do clipe** (`ritmoDoLobo`): o clipe toca na velocidade real do corpo dividida pela natural dele (`natural` em `CLIPE_LOBO_PASSO` e `CLIPE_LOBO_GALOPE`), entre `RITMO_MIN` e `RITMO_MAX`. Vale na neve, na rampa, na inércia e na corrida.
- **Trava** (`ToquePatas`, em [`pegadas.ts`](../../web/src/sim/pegadas.ts)): do pouso até a pata subir, `desvio` guarda quanto falta para ela ficar na marca. Ao subir volta a zero, já no ar; longe demais (`trava_max`: giro no lugar, tranco) também solta.
- **Perna** (`fixar`, em [`patas_lobo.ts`](../../web/src/patas_lobo.ts)): o osso de IK anda esse desvio e a coxa e a canela dobram até ele. `soltar` devolve os ossos à pose do clipe, então nada acumula.
- **Encosta** (`InclinacaoDoCorpo`): o plano do chão sob as quatro patas chega amaciado em `INCLINA_S`. Subindo ou descendo, o corpo se deita nele;
  de lado, fica quase a prumo (`TOMBA`); na diagonal, mistura os dois. No tronco, na pedra da travessia e na lâmina, nivelado; no ar, a inclinação some com a altura do salto (`SALTO_NIVELA`).
- **Pernas na encosta:** `fixar` leva cada pata do plano do corpo ao do chão (`ChaoDasPatas`): a perna de cima dobra e a de baixo estica. O corpo agacha um pouco (`AGACHA`) para a de baixo alcançar; acima de `DESNIVEL_MAX`, as patas se juntam sob ele.
- **Troca de marcha:** entre passo e galope o clipe novo entra na mesma altura da passada, casado pelo pouso da dianteira esquerda (`faseNaTroca`, chamada em `world_gen.ts`).

A velocidade de jogo não muda. O ponto do pouso é também o da [pegada na lama](clima.md#pegadas-na-lama). **Conferir:** `sistema_criatura.test.ts`, `pegadas_toque.test.ts` e `inclina_corpo.test.ts`; ⚙ › TELEPORTE › LUGARES › **RAVINAS** e **MONTANHA**.

**Armadilhas:**

- Nenhum ritmo zera as quatro patas: no clipe, dianteira e traseira têm passadas diferentes. Por isso a trava existe.
- `ler` vem depois do `mixer.update`, e `fixar` depois do `ler`. O `mixer` só reescreve o osso que mudou no clipe: sem `soltar` antes, a pose parada soma o `fixar` a cada quadro.
- `natural` e `pouso` são medidos no `Lobo.glb`. Clipe novo pede medir de novo, e modelo sem esses ossos não tem trava.

## Segurar é o mundo

Arquivos: `sistemas/interacao.ts`, `sim/interagir.ts`, `interacao_view.ts`, `pose_corpo.ts`

Dados: `interagir.json`

- **O ícone manda** (operador): com ele na tela, segurar faz o que ele mostra. Fica no comível mais perto que a boca alcança (`alcance_m`, `alto_m`, `baixo_m`), sem pular de um a outro parecido (`troca_m`). Sem nada por perto não há ícone, e segurar parada não faz nada.
- **Coisa nova** (a toca, o que se mexe): uma entrada em `fazer` (tempo, alcance, se repete), o desenho no ícone e quem a procura (`FONTES`). O resto do sistema não sabe o que é fruto.
- **Quando há** (`atenta`): parada, andando devagar no joystick (`lento`, pela velocidade dela, não pela do dedo) e logo no começo ou no fim de um caminho (`comeco_m`, `fim_m`); ela para sozinha para agir. No trote, na corrida e no embalo dela, no ar e desenhando, não.
- **Qual item:** o dedo que desce em cima de um (`dedo_mm`) escolhe aquele, mesmo antes de ela chegar (`mira_m`), e no caminho que leva até lá ela não para por outro; senão, vale o que o ícone mostrava, mesmo que ela ande um pouco até o segurar valer (`folga_m`).
- **Comer:** o anel do ícone enche em `dura_s`. Continuar segurando dá outra bocada; soltar antes desiste. Verde e podre não se comem. Não dá elemento nem cura.
- **Segurar vale a cada quadro:** quem chega correndo com o dedo ainda ali, ou é interrompida, come assim que para. Dedo e `E` podem segurar juntos: ela só larga quando os dois soltam. Com o joystick ou as teclas a levando, `E` espera ela parar.
- **O comido some da planta** e volta no ciclo seguinte dela, também longe da tela (`COMIDOS`, só na sessão).
- **Só o alvo do ícone acende,** um por vez (operador): nada brilha o tempo todo.
- **Um toque e dois toques** são sempre habilidade, também perto das coisas.
- **Com CRATERA ligada,** segurar parada sem ícone abre a cratera; com ele, faz o dele.
- **A pose** (cabeça baixa, a boca trabalhando) se soma ao clipe: não há clipe novo.

**Conferir:** ⚙ › MEDIÇÃO E TESTES › **FRUTOS: TODOS MADUROS**, junto de uma moita; **DEVOLVER O QUE ELA COMEU** repõe. Testes `interagir`, `sistema_interacao` e o e2e `segurar`.

## Toque e habilidades (E2b)

Arquivos: `sim/toque.ts`, `sim/alvos.ts`

**O toque não anda.** Andar é só pelo traço ou pelo teclado. Um toque só faz algo no meio de um traço, com FOGO (o comando recusa sem ele), e fora dela (`toqueAtira`).

- **Vale o que estava sob o dedo ao soltar:** o toque só vira evento depois da janela do duplo.
- **O toque nela é no desenho dela:** a folga vale do pé ao meio do corpo como aparecem na tela (`pontoVisto`), também de perto.
- **Seletor de habilidades** (⚙ › CONTROLE E CÂMERA, `galapago-hab-<nome>`): FOGO, CRATERA, ÁGUA e VENTO, **todas desligadas por padrão**. Não desliga clima, raio nem os sistemas do mundo.

| ação | sem a habilidade | com ela |
|---|---|---|
| tiro | nada | projétil que acende fogo onde cai |
| bote | impulso | solta também o [sopro](clima.md#sopro-do-bote-e-do-pulo) |
| segurar parada | nada | cratera à frente |
| correr | nada | rastro de água no seco; sobre a água, corre na lâmina |

- **Mira do tiro:** o destino que o traço do jogador tem na hora do toque (`Corpo.destinoDoTraco`); sem traço, nenhum. Mais longe que o alcance, o tiro cai no meio, na direção dele. Depois do disparo ela segue o caminho.
- **Tiro:** força e carga fixas (`tiro_carga_s`); ela para enquanto carrega, e no ar a carga espera o pouso. O traço novo a desfaz.
- **Fogo** só pega em célula com combustível e seca.
- **Bote:** para cima e para a frente, também parada; vai mais longe correndo.
  - Tronco de árvore em pé no meio do voo: ela para antes dele. Pedra e tronco caído, passa por cima.
  - Na rota, mira o ponto do caminho no fim do alcance e corta a curva; no pouso a rota segue.
  - O pouso empurra o que está perto. Em célula não andável, dentro de tronco em pé ou pedra alta, na falésia ou alto demais ([regra do pulo](mundo.md#andar-no-relevo)), recua pela linha do salto. A falésia e a altura se conferem na decolagem (`Mundo.alvoDoBote`): contra o paredão, o voo já vai ao pé dele.
  - Pedido no ar, o bote espera o pouso (`buffer_s`).
- **Alvo que reage** (`sim/alvos.ts`): o corpo já sabe perseguir, acertar no bote ou no fim do traço, empurrar e levar golpe (`invencivel_s`), mas hoje nada no mundo é esse alvo.
  Um golpe pararia a corrida e a derrubaria da pedra da travessia, para o lado em que bateu (`ponte:cai`); num bicho, uma batida por traço, mesmo com o dedo na tela. Espera as formas e o perigo do [esqueleto](../ROADMAP.md).

**Conferir:** testes `toque_atira_e_bote.test.ts` e `bote_no_caminho.test.ts`, `bote_no_paredao.test.ts` e `camera_lenta_golpe.test.ts`.

**Armadilhas:**

- O voo do bote e a decolagem são posições locais: entram em `Corpo.rebasear`. Sem isso, a troca de janela no meio do voo puxava o corpo de volta e a câmera saía do mapa.
- `Corpo.passo` sai sempre com números finitos (`_sanear`). Conta nova no corpo passa por ela.

## Contato e pulo automático (R7)

Arquivos: `sim/contato.ts`, `sim/saida_rota.ts`, `sim/travessia.ts`, `sim/atracao_travessia.ts`

Números no bloco `contato` de [`acoes.json`](../../dados/acoes.json). A régua é o **porte**: os limites do corpo e do pulo são multiplicados por ele, então um corpo da metade do tamanho pula metade; hoje só há o adulto. Só `esquece_lado_m`, `rodeia_m`, `desiste_volta_m` e os `ponte_*` valem em metros para todos.

- **Colisores finos:** a árvore em pé é o círculo do tronco (`colisoresDasArvores`); a pedra, um círculo com a altura dela (a solta, uma cápsula na pegada da forma; o arco e a de vários pés, um círculo por pé).
  O tronco caído é uma cápsula, com outra atravessada no pé para as raízes (`colisoresDaFlora`).
  O escombro da cratera, a cova, os galhos e a copa deitada não barram.
- **O que ela faz diante de um** (`decidir`):

| obstáculo | ação |
|---|---|
| mais baixo que `passa_por_cima_m` | pisa por cima |
| árvore, ou estreito visto do caminho | contorna |
| baixo e largo, com caminho e pouso livres | pula sozinha |
| alto e largo | contorna se der; senão para com a rota guardada, e o bote passa |

- **Tronco caído:** ela só o pula se o traço o cruza (`_cruzaTronco`), no ponto baixo para o porte; senão, vai pela ponta ou pela frente das raízes, na volta mais curta (`_voltaDoTronco`). Ao longo dele, segue ao lado; no canto com as raízes, rodeia por elas.
- **Pulo automático** (PULO AUTO, ligado; a escolha fica em `galapago-pulo-auto`): é um arco, não o bote. Também sobe e desce degrau do relevo (`pulo_auto_sobe_m`, `pulo_auto_desce_m`) quando o caminho continua. Degrau maior pede o bote.
  - O pouso se escolhe na decolagem (`_mirarPouso`), e ela voa reto até ele, na velocidade que tinha: ao lugar mais longe que alcança e em que cabe, virando para o traço (`PULO_VIRA`). Se só cabe perto, o arco encurta. Traço e tiro pedidos no ar esperam o chão.
- **Pulo da encosta** (`_tentarPuloEncosta`, `pular.encosta`): correndo barranco acima, ela sobe em saltos curtos, só onde são mais rápidos que a corrida que a [encosta](mundo.md#andar-no-relevo) freia (acima de ~43°). Vale no teclado. A quina ao lado de um traço livre se contorna (`aoLado`).
- **Contorno:** barrada, ela escorrega pela tangente do colisor e mantém o sentido do giro até se afastar dele (`esquece_lado_m`). No canto entre dois obstáculos, vira. Andando, passa um pouco longe da árvore; em vão estreito, rente. Água, rocha e desnível usam o leque (`desvio_angulos`).
- **Quina** (`_acharQuina`): barrada, sem contorno nem pulo, se há reta livre até o traço logo adiante, com o traço livre depois, ela vai reto a esse ponto e segue. Sem reta livre, para ali.
- **Rodear** (`_rodear`): se contorna `rodeia_m` sem avançar no traço (tronco com pedra na ponta, duas pedras juntas), segue a parede do mesmo lado (só troca se água ou falésia o fecha), passando ao vizinho no canto, até ver o traço depois do obstáculo.
  Numa cunha onde nenhum passo cabe, começa na hora.
- **Saída** (`acharSaida`): se em `desiste_volta_m` a parede não a levou ao traço, procura uma vez o caminho mais curto até ele, numa grade fina de 12 m para cada lado, e anda por ele. Se o traço logo depois está num bolso fechado, vai ao primeiro ponto adiante que alcança.
- **Caminho perdido** (o pulo a tirou dele, algo o barrou): procura outro; na `SAIDAS_BARRADAS_MAX`ª barrada, desiste. **Cercada**, sem caminho, para ali, com a rota guardada, e só procura de novo se o traço crescer.
- **Esbarrão:** na corrida, e no freio do fim dela, não há folga, e o corpo conta mais fino contra a árvore (`raio_corpo_correndo_m`): raspar não é bater.
- **Na batida,** ela bate no tronco, para e a rota se desfaz. Só aquela árvore balança e solta fruto. Conta só o passo reto dela que entra no tronco: o contorno de uma pedra sonda a árvore ao lado sem tocá-la.
- **Ponte** (`aderePonte`): o [tronco caído sobre água ou vala](flora.md#árvores-caídas), não em terra firme. Se o traço corre junto dele, ela sobe (por cima das raízes também), anda no topo sem contar a água e desce na ponta ou onde o traço sai; o que só cruza segue a tabela. O puxão para o meio é de até meio passo.
- **Travessia de pedras** ([o dado](beira.md#margem-na-montanha)): ponte de apoios soltos, com a mesma regra de aderir. Entra-se pelas margens, com PULO AUTO, e ela salta de apoio em apoio.
- **Atração** (`atrair`), dela e do tronco-ponte: o traço que cruza a água perto (`ATRAI_MEDIA_M`, `ATRAI_PONTA_M`) passa pela linha; não o longe, ao longo do rio, de volta à mesma margem ou que acaba na água. Com o dedo na água, espera em terra (`dedoNoTraco`). Barrada, volta ao traço.
- **Na pedra:** o traço que acaba no rio a deixa de pé na mais perto; o que sai para o lado a leva à água; o bote pousa nela.
  Derrubada, a rota só volta às pedras depois de ela sair em terra; o bote volta na hora.
- **Troca de janela:** os colisores são refeitos, e o corpo acha na lista nova, pelo lugar, o tronco em que anda, a pedra que contorna e a árvore já batida (`_religarColisores`).

**Conferir:** ⚙ › TELEPORTE › LUGARES › **MATA**, correndo contra uma árvore; a travessia de pedras, no e2e `montanha.spec.mjs`.
Testes `contato_obstaculos`, `caida_ponte`, `esbarrao`, `esbarrao_so_de_frente`, `pedra_alta_no_caminho`, `rota_mata_fechada`, `saida_rota`, `contato_raizes`, `travessia_pedras`, `subida_que_parece_dar`, `pulo_cai_onde_mirou` e `quina_da_falesia`.

**Armadilhas:**

- A célula inteira da árvore como parede foi trocada pelo círculo: ela travava rotas que hoje chegam.
- O leque de desvios sozinho seguia em paralelo ao caminho, sem sair do contorno: por isso o colisor usa a tangente. E um passo reto livre não encerra o contorno: esquecer o lado nele a prendia num vaivém diante da pedra.
- No canto, seguir pelo vizinho sem largar o passo reto a deixa tremendo, e só virar de lado a faz ir e voltar. Por isso `_rodear` ignora o passo reto e mira o traço depois do obstáculo: o alvo comum, logo à frente, a puxa de volta ao canto.
- A reta se confere de 4 em 4 px: a lasca de falésia mais fina não aparece nela, mas barra o passo miúdo. E virar com o traço no ar fazia a criatura passar do pouso conferido e ser puxada de volta.
- O esbarrão já soltou vento e balançou a mata em volta: recusado. A batida só chega à copa, ao tronco e aos frutos daquela árvore.


## Frutos em destaque e derrubar (E3c)

Arquivos: `frutos_queda.ts`, `sim/derrubar.ts`, `sim/registro_lugar.ts`

Números no bloco `e3c` de [`frutos.json`](../../dados/frutos.json). O ciclo e o desenho do fruto são das [árvores](arvores.md#frutos-e-flores-das-árvores).

- **Menos frutos:** nas árvores de fruto comível fica só `fracao_arvore` de cada âncora. Esvaziar uma árvore pede vários balanços.
- **Destaque:** só o alvo do [ícone](#segurar-é-o-mundo), mais saturado, com brilho e contorno.
- **Derrubar:** [esbarrar](#contato-e-pulo-automático-r7) correndo numa árvore de fruto, ou passar perto dela com a rajada do bote com VENTO, balança a árvore e solta uns maduros. Passar correndo rente a ela, sem tocar, não solta. A mesma árvore só conta de novo depois que ela se afasta. A moita não é derrubada.
- **Queda:** o fruto cai do galho com um quique.
- **No chão:** fica bom uns dias, depois podre, e some.
- **Derrubados** ficam em `RegistroPorLugar`, só na sessão.

**Conferir** (⚙ › MEDIÇÃO E TESTES): **FRUTOS: TODOS MADUROS** e **APODRECER FRUTOS DO CHÃO**. ⚙ › TELEPORTE › **MATA**, junto de uma árvore com frutos. Teste `frutos_derrubar.test.ts`.
