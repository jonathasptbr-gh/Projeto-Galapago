# Arte — visual, modelo do ator e som

O jogo é 3D estilizado, low poly pintado, sem contorno. A direção para o que ainda vai nascer está no [estilo-alvo](../conceito/estilo.md); aqui fica o que a cena já aplica. O que mora em outro guia:

| assunto | guia |
|---|---|
| ordem dos passes, modo e resolução, FXAA, modo Artístico | [desenho](render.md) |
| mapa de sombra | [sombra](sombra.md) |
| sol, lua, noite, nuvens, neblina, neve no chão | [clima](clima.md#céu-e-luz) |
| copas | [árvores](arvores.md#copa-de-ramos-e-billboards) |
| samambaia, pedra, tronco e a malha da grama | [flora](flora.md) |
| cor, reflexo e margem da água | [água](agua.md#lâmina) |

## O visual do jogo

Arquivos: `estilo.ts`, `estilo_chao.ts`, `cor_grama.ts`

Dados: `estilo.json`

[`estilo.json`](../../dados/estilo.json) guarda os números; o `_leia` e as interfaces de `estilo.ts` dizem o que cada um faz. `lerEstilo` ([`estilo.ts`](../../web/src/estilo.ts)) os valida; campo ausente ou inválido cai em `ESTILO_PADRAO`. O bloco `artistico` (copa em massa, sombra e água plana) só vale no [modo Artístico](render.md#modo-artístico).

| bloco | o que pinta | quem lê |
|---|---|---|
| `luz` | luz do céu e sol **de dia**, luz envolvente, maciez da sombra | `ceu_view.ts` |
| `ceu` | zênite, horizonte, bruma e a cor da sombra das nuvens | `ceu_view.ts`, `mundo_chunks.ts` |
| `pos` | bruma, brilho do lado do sol e, por estado do mundo, exposição, contraste, saturação, tintas | `render.ts` |
| `atmosfera` | [feixes, névoa baixa e tilt-shift](#atmosfera) | `render.ts` |
| `chao` | manchas, grão, clareiras e tom da lâmina de grama | `estilo_chao.ts`, `grama_view.ts` |
| `agua` | raso e fundo, margem, reflexo | `agua_relevo_view.ts` |
| `criatura` | [pelo](#aparência-da-criatura) | `criatura_estilo.ts` |

- **Luz:** de dia, céu verde-claro e sol quente. Uma parte da luz do luminar vira **luz envolvente**, alinhada a ele: suaviza a passagem para o lado escuro e o tinge de verde-azulado. Noite e crepúsculo seguem o calendário e os valores `*_lua_*` e `*_noite` de `pos`.
- **Cor da tela:** o tone mapping age na luminância. Depois, em sRGB: saturação, contraste, sombras azul-esverdeadas, luzes quentes e preto levantado. A bruma, só com [névoa no ar](#atmosfera), clareia o que está longe do foco, no alto da tela.
- **Céu:** horizonte creme-esverdeado e zênite azul suave. Na câmera do jogo a abóbada não aparece; o horizonte vale porque dá a cor da névoa, do fundo e do céu refletido na água.
- **Cada estado tem a sua cor** (`corDaTela`), e a passagem é contínua. Quando dois se juntam, vence o de baixo; mas a neve não mexe na exposição, senão a tela clarearia ao andar na beira do nevado, e a tinta quente da luz só some com ela:

| estado | valores em `pos` | por quê |
|---|---|---|
| sol limpo | sem sufixo | o tom vivo |
| hora dourada (`feixesDoHorario`) | `*_dourado` | mais exposição e sombra quente; com a fria, o chão fica pardo |
| neve no chão (`neveNaVista`) | `*_neve` | sombra azul e sem tinta quente; o sol e o céu também esfriam (`luz.*_neve`), senão o branco sai creme |
| céu fechado (chuva, neve, nublado) | `*_nublado` | mais exposição e pouca tinta da sombra; com ela, neve, chuva e pelo saem azulados |
| noite, com e sem lua | `*_noite`, `*_lua_*` | o olho perde a cor, mais ainda sem lua; a exposição é a do sol limpo, para não clarear a noite |

- **Chão e grama** ([`estilo_chao.ts`](../../web/src/estilo_chao.ts)): manchas largas, quentes e frias, saem do mesmo ruído do mundo nos dois, então piso e lâmina concordam.
  - **O piso do gramado tem a cor da grama de cima** (operador): o chão usa a conta da lâmina (`corMediaDaGrama`) e as manchas largas do campo (`estiloCampo`), com o tom do lugar por vértice (`tomDoChunk`: bosque, monte, montanha, serra). O furo entre as lâminas não lê como terra.
  - Pedra, terra, lama, praia, barranco e leito descontam em `pisoVerde`: chão novo que não é gramado desconta também. O miolo da clareira é a terra sobre a cor do bioma, sem o verde: a cor dela acaba onde a grama acaba (`FAIXA_RALA`).
- **O tom é vivo:** a cor vem das massas (chão, copa, água, flor), não do ruído entre lâminas. A lâmina quase não muda da base à ponta, nem de um tufo ao outro (`grama_base`, `grama_variacao`), e o cartão do carpete tem pouco tom gravado (`CARTAO_PINTADO_TOM_BASE`).
- **Outono e inverno:** a lâmina recebe só parte do matiz pintado (`grama_matiz_estacao`), para a cor da estação aparecer.

**Conferir:** `?estacao=`, `?hora=` e `?clima=` ([guia web](web.md#captura-de-tela)); testes `estilo.test.ts`, `noite_lua.test.ts`, `chao_estilo.test.ts` e `agua_ceu_estilo.test.ts`.

**Armadilhas:**

- A mancha, a do campo e a clareira têm a conta duas vezes: `GLSL_ESTILO_CHAO` no chão e `sim/grama_estilo.ts` na [grama](flora.md#grama). Mudou uma, mude a outra, senão piso e lâmina discordam.
- Vento, neve, estação, oclusão e sombra de nuvem se encadeiam nos materiais por cima da tinta. Material novo entra pela [cadeia de remendos](render.md#o-quadro).

## Atmosfera

O passe em meia resolução e o passe final são de [`render.ts`](../../web/src/render.ts), descritos em [o quadro](render.md#o-quadro). Os números são do bloco `atmosfera`.

- **Feixes de luz:** cada raio anda pelo ar acima do chão e soma o que o sol alcança, lido no mapa de sombra e na sombra das nuvens. A copa vira uma faixa escura até a sua sombra no chão, e o ar aceso ao lado vira feixe.
- **São tempero, não base** (`feixesDoHorario`): fracos com sol alto, fortes na hora dourada, amarelados de manhã e avermelhados à tarde. O luar dá um resto. Céu fechado, chuva, neve e noite apagam (`forcaFeixes`).
- **Na superfície:** folha, arbusto e grama acesos sob o feixe clareiam na proporção da própria cor; a sombra fica como está.
- **Névoa só com névoa no ar** (regra do operador; `nevoaNoAr`, `Ceu.nevoaAgora`): no limpo, ensolarado, nublado e ventania, a qualquer hora, não há névoa da cena, bruma nem névoa baixa. As três entram e saem aos poucos com chuva, neve, tempestade, neblina ou a do banhado.
- **Névoa baixa:** uma camada até perto da altura do foco, mais densa nos vales, com manchas lentas. Com névoa no ar, é cheia na hora dourada, rala com sol alto e à noite. A neblina do clima a engrossa. De perto ela [alivia](render.md#névoa-de-perto).
- **Tilt-shift:** desfoca o que está longe do foco em profundidade, mais fraco no celular, em pé ou deitado. Vale em qualquer tempo: o operador o quis mantido, leve, quando tirou a névoa do tempo limpo.

**Armadilhas:** o feixe lê o mapa de sombra do quadro: quem mexe na sombra do sol mexe no feixe.

**Conferir:** ⚙ › TELEPORTE › MOMENTOS › **PÔR DO SOL**; testes `estilo` (feixes por horário, leitura do bloco, névoa no ar), `clima` e `agua_ceu_estilo`.

## Sombra e abrigo das plantas baixas

Arquivos: `mancha_contato_view.ts`, `sim/mapa/mancha_contato.ts`

**Regra do operador:** quem projeta sombra do sol fica só com ela. Planta baixa, flor, moita da beira e bicho não têm mancha de contato.

- **Sombra do arbusto:** arbusto, sub-bosque e samambaia projetam uma sombra mais larga que o desenho (`LARGURA_SOMBRA_ARBUSTO`), só no passe de sombra. Do tamanho da planta, ela caía quase toda debaixo da própria planta.
- **Moita da beira e da mata:** projeta os próprios tufos, deitados na altura de cada um, com o recorte de folha do atlas: os do pé, os do meio e o mais alto, que já cobrem a mancha de todos. `sombraDasMoitas` os monta no Worker, numa malha que só a câmera da sombra vê (`CAMADA_SO_SOMBRA`).
  - A moita lê o mapa `FOLGA_SOMBRA_ARBUSTO` mais perto do sol, para o tufo não se cortar na própria sombra.
- **Mancha de contato:** resta só nos cogumelos, um disco por pé (`materialPonto`, `MANCHA_PADRAO`). Ela multiplica a cor da tela em três alturas, então escurece o chão e a base da grama em volta. Com sol, anda para o lado oposto; sem sol, volta ao pé, mais fraca e larga.
- **Abrigo:** as plantas de `ABRIGA` escondem quem para dentro delas da [microfauna](fauna.md#microfauna-e3d), como a copa, a árvore caída e o [junco](beira.md#faixa-de-abrigo-do-junco). A que o [fogo](clima.md#fogo) levou não esconde até rebrotar (`abrigoDePlantasDePe`).

**Conferir:** ⚙ › TELEPORTE › LUGARES › **MATA** e **RIO**, ao lado das moitas; etapa `sombra-moitas-beira` das [etapas da GPU](medicao.md#etapas-da-gpu); testes `mancha_contato` e `mancha_queimada` (a moita queimada não esconde).

**Armadilhas:**

- Mancha de contato em planta, flor e bicho foi feita e recusada: a moita somava as duas e ficava com a sombra forte e grande demais.
- Sombra da moita por um domo fechado foi recusada: opaco e mais largo que a planta, ele escurecia a moita inteira e o chão em volta, até do lado do sol.
- A camada de cima da mancha fica acima das pontas do capim. Mais baixa, a ponta, que é o que a câmera alta vê, não escurecia.

## Terra nua

Arquivos: `sim/mapa/terra_nua.ts`, `terra_view.ts`, `sim/chao_restos.ts`, `sim/mapa/terra_solta.ts`, `sim/terra_solta_malha.ts`, `terra_solta_view.ts`, `pedra_cor_view.ts`, `sim/pedra_rola.ts`, `sim/terra_solta_mov.ts`, `sistemas/terra_solta.ts`

- A clareira de terra e a trilha de bicho são o mesmo chão (`terraNua`): grama, peças, passo e pegada leem dali. Na margem a grama baixa, rareia e avança em moitinhas (`tufoNaTerra`), pela [borda da beira](beira.md#grama-na-beira). Na montanha a clareira segue a da [rocha](render.md).
- **A cor é a do lugar** (`terraDoLugar`; operador): marrom seco no campo, mais escura e fofa na mata fechada, sem esconder a pedra e o graveto, acinzentada perto da rocha. Sai dos pesos do bioma e do tom no vértice, sem emenda. Na chuva escurece, e clareia ao secar.
- **Pintado** é só o que está preso: torrão, rachadura e raiz (operador). **Pedra e graveto são peças em 3D** no lote da grama: uma malha por chunk (de longe, mais simples), sem sombra; no pântano, nenhum. A folha vai com as [folhas no chão](clima.md#folhas-no-chão).
- **A terra se lê primeiro** (operador): a pedra vem em grupinhos (`GRUPINHO`), mais na borda que no meio pisado. O graveto, marrom médio, cai das árvores (`GRAVETOS`); longe da copa, um ou outro. Sob ela há galho pousado no capim (`NO_CAPIM`), que desce com ele no fogo, no corte e na neve.
- **A maioria está presa** (operador): cortada pelo chão, nada a move (`presaAoChao`). A solta (`SOLTAS`), pequena, **reage a todo corpo**, pelo porte: o cascalho se espalha, a pedra rola, o graveto fino anda e o grosso parte, com estalo. Tudo fica onde parou.
- **O sopro leva pelo peso** (`SOPRA`), também o galho do capim, que o passo não empurra e que na terra nua pousa no chão; a rajada do clima mal mexe o graveto fino. **Conferir:** testes `terra_solta*`, `terra_exposta` e `grama_borda`.

## Pedras soltas

Arquivos: `sim/pedra_unica.ts`, `sim/pedra_peca.ts`

A pedra do campo, da mata, do sopé, da margem e da cratera tem uma forma só dela: `sementeDoLugar(x, z)` sorteia a malha, sem lista de modelos. A menos de 24 u nenhuma maior que a pata se repete, nem girada ou noutro tamanho (`pedras_forma.test.ts`).

- **Composição** (`COMPOSICOES`): um bloco, dois encostados, um partido por uma fenda, um baixo e comprido, três portes ou, só na rocha em camadas e mais rara, bancos na mesma rocha. Os blocos são das famílias da montanha de pedra (`criarForma`).
- **Lugar** (`LUGARES_DA_PEDRA`): na encosta a quina é viva; no campo, gasta e quente; na mata, arredondada, escura e com limo no pé. A cor é a do paredão ([montanha](mundo.md#montanha)).
- **Custo:** as de um chunk vão com as [da água](beira.md#margem-na-montanha) numa malha só. Abaixo de `MIUDA_UNICA`, menor que a pata, a pedra sai de um conjunto fixo (`sementeDaForma`), sem quina gasta: são muitas, e montar cada uma atrasaria o chão.
- **O que barra** (`Unica.pegada`): uma cápsula no rumo mais comprido da pedra vista, com a altura do topo dela. A medida fica num `Float64Array`, não em campos: no V8 do Node 24.22 dois objetos às vezes dividiam os números dos campos, e a pedra barraria com a medida de outra.
- **Conferir:** testes `pedras_forma` e `pedras_do_rio_malha`.

## Pedras da serra

Arquivos: `sim/mapa/bancadas_serra.ts`, `sim/mapa/pedras_serra.ts`

A pedra é a camada de rocha que chega à superfície. É feita de blocos assentados ([chão de pedras](render.md#chão-de-pedras)), com quina larga e clara, cada face no seu tom e tufo de capim nas juntas:

- **Degrau** (`fazerTrecho`): blocos encaixados na linha da fiada (`pontoDaFiada`), rachados em até quatro (`rachada`), com outros mais baixos na frente e pedras caídas adiante.
  A face olha para o lado sem vento; onde o morro sobe forte para lá, vira para o outro, e o trecho não abriga (`ladoDaFace`).
  Nenhum passa do degrau que ela sobe (`DEGRAU`); nada fica no ar, nem na água, nem em clareira.
- **Coroa** (`coroaDoCastelo`): no topo mais alto de cada `LONGE` u, blocos altos em ferradura aberta para sotavento, com degraus na volta. Só os altos barram (`vaosDosCastelos`). O vão do meio abriga, e o fogo não o leva. A cratera tira o bloco e a barreira juntos.
- **Conferir:** ⚙ › TELEPORTE › LUGARES › **SERRA**; testes `serra` e `serra_mundo`.

## Aparência da criatura

Arquivos: `criatura_estilo.ts`, `sim/normal_macia.ts`

O corpo do jogador é sempre albino ([conceito](../conceito/nucleo.md#formas)): o pelo é branco, com pernas e ponta da cauda um tom abaixo, e só o focinho e os olhos são marcados (`criatura` em `estilo.json`). As manchas ficam presas à posição de repouso da pele e acompanham os ossos. É fosco e recebe a luz e a sombra da cena.

- **Realce:** o pelo recebe a luz do céu do quadro (`uElCeu`) mais uma vez (`realce`). Como é a mesma luz da cena, ele escurece com a chuva; de noite o realce some, para ela não brilhar. De dia o pelo devolve mais luz do que recebe, de propósito: é o que a faz ser achada na mata.
- **Na neve** (`neveNaVista`) o pelo vai a `claro_neve` e o realce some: ela segue branca, e quem a separa do chão são a sombra, o focinho e os olhos.
- Só os materiais `Main` e `Main_Light` do modelo mudam. Olhos e nariz ficam com a cor e o brilho do GLB.
- **Normal macia** (`amaciarCorpo`, no corpo todo, olhos e nariz também): o GLB tem uma normal por face, e o dorso leria em placas. Ao ler o arquivo, cada vértice passa à média das faces vizinhas até a dobra `DOBRA_MACIA`; a mais fechada (orelha, focinho, garra) segue em quina. Não soma triângulo.
- Não há textura, contorno, luz em faixas nem passe extra. Modelo, escala, clipes e regras não mudam: quem a caça não vê diferença.

- **Armadilha:** a distância de cor média não serve de prova: um cinza escuro fica mais longe da grama que o branco, e mesmo assim se confunde com a sombra dela. Castanho por inteiro tem a claridade da grama.
- **Recusada:** a luz de recorte na borda do corpo. Rendia 1 a 4 de claridade, valia também de noite e fazia o pelo devolver mais luz do que recebia.
- **Limite:** nadando e na neve ela se destaca menos.

**Conferir:** testes `criatura_estilo.test.ts` e `normal_macia.test.ts`.

## Modelo do ator

O ator provisório é o [`Lobo.glb`](../../web/public/models/Lobo.glb), com a [ficha de origem](../../arte/modelos/Lobo.credito.txt). Os clipes se escolhem em [`ator_lobo.ts`](../../web/src/corpos/ator_lobo.ts) e [`world_gen.ts`](../../web/src/world_gen.ts). Nenhuma regra de jogo depende de osso, clipe ou malha.

O arquivo servido traz só os clipes que o jogo toca. O [original](../../arte/modelos/Lobo.glb) tem mais (comer, morrer, reagir a golpe): para usar outro, ponha-o em `CLIPES_DO_JOGO` e rode [`tools/lobo.mjs`](../../tools/lobo.mjs).

A apresentação depende. Um modelo que troque o lobo precisa de:

- **ossos dos pés** (`FF.L`, `FF.R`, `FFB.L`, `FFB.R` e as pontas `*_end`), para a [pegada](clima.md#pegadas-na-lama) nascer no pouso;
- **ossos de IK, coxa e canela** (`IKFrontLeg*`, `IKBackLeg*`, `FrontUpperLeg*`, `FrontLowerLeg*`, `BackUpperLeg*`, `BackLowerLeg*`), para a [pata não deslizar](criatura.md#a-pata-não-desliza-no-apoio-l17b30);
- **velocidade natural e pouso medidos** nos clipes de marcha (`CLIPE_LOBO_PASSO`, `CLIPE_LOBO_GALOPE`);
- **os clipes** `Idle`, `Walk`, `Gallop`, `Gallop_Jump` e `Attack`, com `batidas` em `audio.json`: sem elas o passo fica mudo;
- **os materiais** `Main` e `Main_Light`, para o pelo ser pintado.

Sem os ossos, o jogo usa a marcha de reserva, sem trava. Trocar o ator ou as proporções é decisão do operador.

**Conferir:** testes `pegadas_toque` e `criatura_estilo`, com o GLB de verdade, e `tools/lobo.test.mjs` (os clipes servidos).

## Som

Arquivos: `sim/som.ts`, `sim/som_ambiente.ts`, `sim/som_bichos.ts`, `audio/*.ts`

Dados: `audio.json`

Gravações reais de natureza, macias e próximas, como num documentário: posicionais (menos vento, chuva e trovão), sem música, e por enquanto sem os sons da interface. Som novo só de biblioteca CC0, porque o repositório é público.

- **Partes:** [`sim/som.ts`](../../web/src/sim/som.ts) decide (puro, testado); [`audio/motor_som.ts`](../../web/src/audio/motor_som.ts) toca no Web Audio (camadas em laço, golpes curtos e a voz que segue o bicho); [`audio/som_jogo.ts`](../../web/src/audio/som_jogo.ts) lê o retrato do quadro; [`audio/som_ui.ts`](../../web/src/audio/som_ui.ts) cuida do ⚙ e cala o jogo com a aba escondida.
- **Volumes, distâncias, cortes e limiares** moram em [`dados/audio.json`](../../dados/audio.json); origem e licença, em [`CREDITOS.md`](../../web/public/audio/CREDITOS.md). Os arquivos se refazem por [`tools/audio/preparar.py`](../../tools/audio/preparar.py).
- **Distância:** a câmera é o ouvinte e dá o lado; o volume cai pela distância da fonte até a **criatura**.
- **Passos:** macios, quase calados, bem abaixo dos outros sons (até do vento calmo), e no compasso da passada: saem quando a fase do clipe que toca (`WolfActor.faseMarcha`) cruza as `batidas`. Parado, no pulo ou no ataque, nada. Animal sem clipe pisa por distância andada.
- **Chão do passo**, na ordem: água rasa, neve, grama, lama, pedra, folhas ou terra (na trilha da mata, `pisoDaMata` diz terra).
  - **Regra do operador:** onde se vê grama, o passo é o da grama. Quem responde é `gramaDesenhada`, a regra do semeio, não o bioma nem a estação.
- **Roçar:** ao atravessar um arbusto (as plantas de [abrigo](#sombra-e-abrigo-das-plantas-baixas)) o passo vira um roçar abafado; esbarrão, empurrão e pulo automático também roçam. Ele e a água soam só um pouco acima dos outros passos.
- **Criatura:** ganido no golpe e mordida em cada [bocada](criatura.md#segurar-é-o-mundo). Goles, ofego e a respiração dormindo só se ouvem no TESTAR SONS (⚙ › TELEPORTE), à espera do jogo novo. O pulo que acaba em água funda (`mergulho.prof`) respinga.
- **Vento do pulo** (`VentoDoPulo`): cada [sopro](clima.md#sopro-do-bote-e-do-pulo) solta uma lufada, uma vez só. O volume segue a força e o comprimento do pulo: parada, sopra mais baixo que correndo. A gravação já vem com a curva do sopro: abre num instante e o ar freia.
- **Árvore que cai** (bloco `baque`): três gravações que o jogo já tem, juntas: o passo na terra, lento; o começo do trovão, abafado; e as folhas, conforme a copa. Na água, espirra.
  - O volume segue o comprimento da árvore e a distância: a grande, ao lado, soa um pouco acima do trovão e abaixo do ganido.
- **Trovão** (`Trovao`): vem de 0,8 a 3 s depois do clarão da tempestade; quanto mais tarde, mais baixo.
- **Ambiente** ([`sim/som_ambiente.ts`](../../web/src/sim/som_ambiente.ts), bloco `area`): segue o lugar, com volume e posição em rampa. O fundo é o vento, que nunca some, mais a chuva e o fogo mais perto. O vento fraco sai grave (`corte_calmo_hz`): aberto, ele tem o timbre da água.
  - **Água:** o som nasce de queda rápida com corrente (`forcaDoSom`), em rio de qualquer largura: a água branca do declive (`corredeira`) com a velocidade, ou a queda d'água (`AguaFixa.queda`). Rio e riacho calmos, lago, lagoa, poça, pântano e o trecho solto por cratera calam.
    - Ela borbulha: o volume vai e vem (`borbulho`), num desenho que só volta depois de um minuto.
  - **Cachoeira:** cada queda da montanha tem a voz dela (`vozDaQueda`), do lugar onde a água bate no poço: a força sai da batida e da altura, e o som vai mais longe que o do rio (`area.queda.distancia`).
    - É a gravação do rio mais lenta; a da [coluna](rios.md#cachoeira-a-prumo) é a mais grave. A que mais soa dá o volume e o timbre, e ao lado dela o rio baixa. A queda só soa com o chunk dela carregado.
  - **Volume da água:** sai do lugar do trecho (`EscutaDoRio`) e cai com a distância. O teto (`area.agua.volume`) fica na altura das mordidas.
- **Bichos** ([`sim/som_bichos.ts`](../../web/src/sim/som_bichos.ts), `area.bichos`): cada som sai de um pássaro, sapo, cigarra ou nuvem de insetos da [microfauna](fauna.md#microfauna-e3d), do lugar e da altura dele, e o acompanha enquanto soa. Rato e peixe não têm som.
  - **Regra do operador:** o número e a distância mandam. Cada um canta uma frase e faz a sua pausa (`pausa_s`), sempre com o mesmo timbre e tom; vários se ouvem como vários, até `vozes_max` ao mesmo tempo, e juntos não passam de `soma_max`. O volume some antes de o bicho sair da lista da microfauna.
  - **Cala no meio da frase**, em rampa curta, quem foge, se esconde, se abriga ou some. Quem volta espera a menor pausa.
  - **Hora e clima:** o canto pede luz e tempo calmo; grilo e sapo, noite (a cigarra também de dia, baixa). Chuva abafa, neve cala os insetos.
  - **Gravação:** só frase de um bicho sozinho. Bando gravado junto soa como bando mesmo com um pássaro só. A entrada e a saída da frase já vêm no arquivo (`FRASES` no `preparar.py`, que imprime os `cortes` e os `golpes`).
- **Controles:** ⚙ › SOM (`galapago-som-ligado`, `galapago-som-volume`). Nada sai antes do primeiro gesto, por regra do navegador; com a aba escondida o contexto suspende.
- **Carga:** os arquivos baixam um por vez depois da abertura, [sob demanda](web.md#pwa-e-publicação); o que falhar é pedido de novo, cada vez mais espaçado. Camada calada por um tempo para de tocar.
- **Som novo:** fita antiga traz a voz de quem anuncia a tomada, e gravação de parque, conversa ao fundo: passar um detector de voz no trecho cortado. O volume se nivela pelo que se ouve (`preparar.py`, ponderação A), porque o celular não toca o grave.
- **Proporção entre os sons:** o número do JSON não se compara, porque cada gravação tem o seu nível.
  - [`tools/audio/medir.py`](../../tools/audio/medir.py) dá o que se ouve de cada som, já com corte, filtro, taxa e volume.
  - Os `ganhos` põem os cortes de um passo no mesmo volume; o `ataque_s` tira o estalo do corte que começa no meio da gravação.

**Conferir:** ⚙ › TELEPORTE › **TESTAR SONS** abre a lista, com um botão por som e todos em sequência.

- Cada um sai no volume que tem no jogo (o passo, três vezes andando e três correndo).
- Também TELEPORTE › CACHOEIRA (a segunda vez, a coluna): anda-se para longe e o som cai. SOPRO DO PULO AGORA e `__GALAPAGO__.som()`. Testes `som.test.ts`, `som_ambiente.test.ts`, `cachoeira_som.test.ts`, `som_passo_na_grama.test.ts` e `som_vozes_bichos.test.ts`.

## Modelo 3D pronto

[`tools/sketchfab.mjs`](../../tools/sketchfab.mjs) busca (`buscar <termo>`), consulta (`info <uid>`) e baixa (`baixar <uid> ~/tmp/modelos/Nome.glb`) modelos animados, com o crédito gerado ao lado. Buscar não pede chave; baixar pede autorização e credencial privada, que nunca aparece em log, commit ou chat.

- **Candidato fica fora do git** até a escolha do operador. Antes de importar, confirme no olho silhueta, movimento, autor, licença e crédito.
- **Licenças aceitas:** CC0, CC-BY (crédito visível obrigatório) e Sketchfab Free Standard. O kit recusa NC, ND, SA, pago e marca de IA. Fan-art ou marca pede revisão humana mesmo com licença aceita.
- **O escolhido** entra com `<Nome>.credito.txt`: título, autor, licença, URL, data e alteração.
- Escala, pivô, clipes e materiais se ajustam no código, sem tocar no GLB. Mudar o GLB pede script reproduzível e crédito atualizado.
- **Conferir:** `tools/sketchfab.test.mjs`, a licença aceita e a recusada.
