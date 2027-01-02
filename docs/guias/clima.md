# Clima — tempo, céu, superfície, partículas, vento e fogo

O relógio manda na estação e na luz; o clima manda na chuva, na neve e na força do vento; o chão, as plantas e os bichos respondem. As regras moram em `web/src/sim/` e os números em `dados/`.

A chuva que enche poças e rios está nos [rios](rios.md#chuva-e-cheia); quem sai e quem some em cada tempo, na [fauna](fauna.md#volta-e-abrigo-da-microfauna); a paleta do céu e o estilo, na [arte](arte.md#o-visual-do-jogo).

## Relógio e calendário

Arquivos: `sim/tempo.ts`

Dados: `calendario.json`

`segundos_reais_por_dia` é o único número de ritmo; o resto do calendário sai dele.

| | dia | semana | mês = estação | ano |
|---|---|---|---|---|
| dias | 1 | 7 (um quarto de lua) | 28 (uma lunação) | 112 |
| tempo real | ~6,4 min | ~45 min | ~3 h | ~12 h |

- **Lua:** cada estação começa na lua nova e tem a cheia no dia 14.
- **Noite:** a duração sai da declinação do sol (10 a 14 h de luz), sem degrau na virada do mês. São ~2,7 min reais no verão e ~3,8 no inverno.
- **Jogo novo** começa no dia e na hora de `inicio`, depois da brotação, para a copa já estar cheia. Cada visita abre ali: a hora não se grava.
- **Temperatura do ar:** a base da estação mais a onda do dia (mais quente às 15 h) mais o que o clima soma. É uma só para o mundo inteiro; neve e degelo a leem, e a [temperatura por lugar](../conceito/biomas.md#o-que-falta) falta.
- **Virada suave:** nos primeiros `dias_de_virada` dias da estação, temperatura, grama e chão saem juntos da estação anterior (`pesoDaVirada`, `posicaoEstacao`). Com 0 seria um degrau. As copas viram na mesma semana por uma constante (`VIRADA_FRACAO_ANO`): mudar o calendário pede mudar as duas.
- A flor da grama é exceção: abre no primeiro dia da primavera.
- **ACELERADOR** (⚙ › TEMPO E CLIMA) muda só a passagem do tempo. No meio o dia fica PARADO, à esquerda ele volta, à direita avança, até 1000× em cada sentido.
- **Voltando,** sol, lua, estação e clima refazem as mesmas horas; neve, poça e umidade seguem o clima de cada hora, e a rebrota da queimada espera. Antes do primeiro dia, o relógio segue para o ano −1.
- **O que segue o relógio:** brisa, rajada, água e fogo correm em segundos reais; neve, secagem, pegada e rebrota, em tempo de jogo.

**Conferir:** ⚙ › TELEPORTE › MOMENTOS › **VIRADA DA ESTAÇÃO** pula ao meio da próxima virada.

**Armadilha:** mudar a duração do dia muda o ritmo real de tudo o que se mede em hora de jogo. Taxa de neve, secagem, pisada, pegada e rampa do clima precisam da mesma razão.
Testes `tempo`, `estacoes_sem_degrau` e `virada_grama_chao`.

## Clima

Arquivos: `sim/clima.ts`

Dados: `clima.json`

- **Plano do dia:** 1 ou 2 trechos longos, cada um com um estado (limpo, ensolarado, nublado, chuva, tempestade, ventania, neblina) sorteado pelos pesos da estação. Repetir o estado anterior pesa menos.
- **Canais contínuos:** nuvens, precipitação, vento, neblina e temperatura andam em rampa entre os trechos; todos menos a temperatura têm também um ruído lento. O rótulo do cartão sai dos canais (`rotuloDe`); o nome do estado só importa ao raio que acende [fogo](#fogo).
- **Neve** é precipitação com frio (`neve.limiar_c`), não um estado. O plano sai do dia e da estação, com semente própria: é o mesmo em todo mundo.
- **CLIMA: AUTO** (⚙ › TEMPO E CLIMA) força um estado e leva o relógio à estação e à hora em que ele se vê bem. Não fica guardado. A GAROA só existe ali: o plano do dia não a sorteia.
- **Conferir:** teste `clima`.

## Céu e luz

Arquivos: `ceu_view.ts`, `luz_dos_elementos.ts`, `nuvens.ts`, `sim/pantano.ts`

- **Uma luz só com sombra.** Direção e cor misturam sol e lua pelo peso da lua; a força é a do mais forte dos dois. Uma luz do céu alinhada ao luminar dá a transição macia no lado oposto e, no horizonte, acende aos poucos com a dele (`LUZ_SEM_LUMINAR`), também sob chuva e neblina.
- **Troca de luminar:** com a lua oposta ao sol, a mistura passa pelo zênite em segundos e a sombra varreria o chão. `sombraNaTrocaDeLuminar` a apaga enquanto a luz está longe do astro que domina.
- **Céu fechado** apaga a sombra aos poucos e desbota as cores para um cinza que acompanha o dia. Na tempestade forte há o clarão do relâmpago, sem raio desenhado. Neblina e chuva trazem a névoa da cena e a [baixa](arte.md#atmosfera); sem elas, só a do banhado.
- **Noite:** a claridade vem da parte iluminada da lua (`lua.expoente`) e da altura dela, que também clareia o céu (`ceu_no_luar`). O piso são as estrelas: luz de todo lado (`luz_minima_noite`) e de um rumo fixo, sem sombra (`luz_estrelas`). Com o sol acima de 4°, nada disso entra.
- **Quem não recebe iluminação** usa `luzCena`: de dia tem piso de 25 % do meio-dia; de noite é a luz do chão (`luzNoChao`). O brilho da folha molhada usa `luzBrilho`, sem piso: com ele, as copas salpicam de cinza-claro na chuva.
- **Bicho, inseto e flor** não recebem a sombra e acenderiam no escuro: só de noite, cada vértice lê o mapa dela uma vez, ou duas na mistura (`luz_dos_elementos.ts`). Elemento novo sem `receiveShadow` passa por `comSombraDaNoite` ou `comLuzDaNoite`. Vagalume e fogo brilham por si.
- **Sem lua** (`semLuaAgora`) o olho perde a cor: caem a saturação da tela, a cor de bicho e flor (`COR_SEM_LUA`), o corpo da água (`CORPO_SEM_LUA`) e a folha, mais no pé que no topo (`FOLHA_SEM_LUA`). Sem isso a copa vira um recorte claro e o azul acende.
- **Névoa do banhado** ([`pantano.ts`](../../web/src/sim/pantano.ts)): sobre a lama do pântano, de madrugada e de manhã cedo, com um resto à noite. É sorteada por dia, mais provável no clima úmido, e só visual.
- **Nuvens** ([`nuvens.ts`](../../web/src/nuvens.ts)): uma textura feita por código serve ao domo e à sombra que anda no chão com o vento.

**Armadilhas:**

- `castShadow` não se liga nem desliga em jogo: recompila tudo e trava. Para esconder a sombra, `shadow.intensity`.
- A luz tem piso de elevação; com o sol rente, a sombra ficaria sem fim. O reflexo na água usa os astros reais (`luminaresAgua`).
- A sombra da nuvem é uma rampa larga; com limiar, vira mancha recortada no chão.

**Conferir:** ⚙ › TELEPORTE › MOMENTOS › **PÔR DO SOL** e as três luas; testes `noite_lua`, `sombra_troca_luminar` e `pantano`.

## Superfície do chão

Arquivos: `sim/superficie.ts`, `sim/superficie_volta.ts`, `sim/mapa/neve_montanha.ts`, `sim/relevo.ts`, `chao_view.ts`, `relevo_view.ts`, `neve_objetos.ts`

Dados: `superficie.json`

A `Superficie` guarda quatro canais numa grade de 2 × 2 texels por célula, na janela: R neve, G umidade, B serapilheira, A pegada.

- **Neve** acumula com frio e precipitação, menos sob a copa e nunca na água. O degelo vira umidade. A copa queimada deixa de cobrir e a rebrota volta a cobrir (`definirCopas`). A cratera leva a neve do fundo, e a que enche de água não junta outra (`tirarNeve`).
- **Neve perene** (`neve_montanha.ts`): no alto da [montanha](mundo.md#montanha) o chão tem um piso de neve que não derrete: a frieza do lugar (`friezaEm`: altura, ruído, cova, dobra e sombra, menos a parede) contra a linha da estação (`LINHA_DA_NEVE`), que desce no inverno e fica sempre abaixo do cume.
  - A neve pisada volta devagar (`REPOE_HORA`). Atrás das rochas ela junta mais (`ROCHA_NA_NEVE`), e na água não há. A grade vem pronta do Worker (`friezaDaJanela`). Na divisa a neve acaba em mais de um texel (`nevePereneDaArea`): num só, ela mostraria a grade.
- **Ao abrir o jogo**, o chão nasce só com a neve perene do alto (`superficieDoJogoNovo`, `nascerNeve`): neve caída, poça e trilha não se guardam. `superficieDepoisDe` faz o chão que horas de um clima deixam, com a neve da copa: hoje, só nas cenas do ensaio.
- **Umidade** sobe com a chuva e seca em horas de jogo. No banhado ela tem piso: os baixos são lama sempre, menos na praia (`praiaNoPonto`), que é pedra lavada. **Serapilheira** segue a estação, com pico no outono.
- **Marcha:** neve funda fora da trilha atrasa; a lama do banhado atrasa menos. A conta lê o chão logo adiante, na trilha mesmo em curva, não o que a própria pata acabou de baixar, e a trilha pela metade alivia pela metade.
- **Pisada:** andar, e não voar no pulo ou no bote, carimba o canal A, em discos que se sobrepõem. Na neve abre trilha e vala, que duram dias de jogo; fora dela o rastro some em dezenas de segundos reais. É ela que segura a [grama baixa aberta](#passagem-na-vegetação).
- **Troca de janela:** a área comum passa por cópia e a faixa nova recebe só a umidade típica da anterior; neve caída, serapilheira e pegada nela começam do zero, e a neve perene já vem. O que sai da janela se perde.

**No desenho:**

- O chão pinta em camadas, nesta ordem: detalhe, umidade, serapilheira, [queimada](#fogo), neve, pegada, sombra da grama, tinta da estação ([`chao_view.ts`](../../web/src/chao_view.ts)).
- **Casca** ([`relevo_view.ts`](../../web/src/relevo_view.ts)): cópia da malha do chão, deslocada por vértice, dá volume à neve e à lama; debaixo da água, a lama acaba na beira. É uma chamada de desenho por chunk.
- **Pedras e troncos** recebem neve do mesmo splat, na face de cima, com a trilha pisada por cima ([`neve_objetos.ts`](../../web/src/neve_objetos.ts), números em `NEVE_PADRAO`).

**Armadilhas:**

- A pisada não pinta terra na grama (`tMascaraGrama`); ali ela só escurece um pouco.
- A malha tem um vértice a cada 0,5 u: uma pata não cabe nela. Marca fina se faz por cor e normal, e a vala da pisada só vale na neve (na lama saía em triângulos).
- A textura só sobe quando um byte muda. Canal que mexe todo quadro mata a economia.
- `origem` no JSON é do mapa antigo; a janela passa a dela. As chaves `visual.grama` e `visual.flores` são da [flora](flora.md).

**Conferir:** testes `superficie`, `neve_montanha`, `neve_cobertura`, `neve_objetos` e `continuidade` (a troca de janela).

## Pegadas na lama

Arquivos: `sistemas/pegadas.ts`, `sim/pegadas.ts`, `pegadas_lama.ts`, `pegadas_view.ts`

É a marca da pata, à parte da pisada do splat. Na neve não muda nada.

- **Quando marca:** no pouso da pata do modelo. `patas_lobo.ts` lê os ossos dos pés depois do `mixer.update` e passa posição e altura ao `ToquePatas`, que decide: estava no ar, agora está baixa e quase parada. A trilha tem o passo, a curva e a parada do clipe.
- Uma pata que só se ajeita não remarca; pulo e nado não marcam, o pouso do pulo sim.
- **Trava da pata:** do pouso até subir, a pata fica presa no ponto, e a perna dobra até ela. O ritmo do clipe está na [criatura](criatura.md#a-pata-não-desliza-no-apoio-l17b30).
- **Onde marca:** onde a casca desenha lama, pelo splat e pela beira da malha do chunk (`lamaNoPonto`); no gramado, só na beira e na terra nua molhada (`lamaNoGramado`). Lama mais mole, marca mais funda.
- **Quanto dura:** meia-vida em horas de jogo, muito mais curta na chuva, que apaga a trilha em cerca de um minuto real. Passando do teto, sai a mais velha. Números em `PADRAO_PEGADAS`.
- **Desenho:** as marcas vivas são pintadas numa textura que acompanha o animal (na tela larga do computador, o lado da área e o da textura dobram), repintada só quando a lista ou a área muda e para desbotar. A casca de lama a lê, escurece o fundo e o afunda pela normal.
- **Outra espécie:** precisa de um leitor dos ossos dela, como `patas_lobo.ts`, e dá ao `ToquePatas` a altura de apoio e o tamanho da pata. Modelo sem ossos usa a `Passada`, uma marcha sintética pela distância andada; [corpo sem pés](fauna.md#corpos-em-formas-simples) deixa a marca redonda dele inteiro (`CORPO_INTEIRO`).

**Conferir:** `tools/captura.sh --local --pegadas [--galope]` anda o modelo pela lama mais perto. `pegadas_toque.test.ts` monta o `Lobo.glb` no Node e confere uma marca por pata por ciclo.

**Armadilhas:**

- `lamaDaBeira` e `lamaEntra` repetem a conta da casca, sem o ruído da borda. Mudar uma pede mudar a outra.
- Trocar o porte pede um leitor novo: com a altura de apoio antiga, a pata não pousa.

## Folhagem na estação e no tempo

Arquivos: `sim/folhagem.ts`, `sim/folhas_especie.ts`, `folhagem_view.ts`

Dados: `folhagem.json`

- **Cor:** `paletaDoAno` mistura as estações na virada do chão, em duas cores que se alternam em ondas largas: as da espécie ou as gerais; a perene sem cor própria fica com a da malha. A planta baixa guarda o claro-escuro da folha, e nela o galho e a flor não mudam.
- **Queda:** as folhas brotam no começo da primavera e caem ao longo do outono, aos poucos (`desfolhaGradual`); o salgueiro é o último.
- **Por espécie** (`folhagens` de [`flora_especies.json`](../../dados/flora_especies.json), uma linha por variante da malha): a **perene** (conífera, azinheira) fica verde e escurece no inverno; a **semiperene** (alfeneiro, carvalho-cerquinho) perde metade.
- **A caduca** fica nua, mas a faia e o carvalho-roble novos seguram parte da folha, seca.
- **Quem lê a mesma linha:** a copa em pé, a caída (sempre adulta), a sombra, a folha no ar e o abrigo (`coberturaDaFolha`: a copa nua tapa metade); a neve do chão ainda conta a copa cheia.
- **Fontes:** folha seca retida em faia e carvalho novos ([Clemson](https://hgic.clemson.edu/winter-leaf-marcescence/)), alfeneiro semiperene ([Virginia Tech](https://dendro.cnre.vt.edu/dendrology/syllabus/factsheet.cfm?ID=1053)), azinheira perene ([PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC4885944)), salgueiro por último ([NC State](https://plants.ces.ncsu.edu/plants/salix-babylonica/common-name/weeping-willow)). As cores da macieira e da pereira e a metade do cerquinho são escolha de desenho.
- **Neve na copa** acumula e derrete em tempo de jogo; a chuva não a lava.
- **Folha molhada** escurece e brilha em segundos reais, e o brilho segue a [luz do céu](#céu-e-luz).
- **Conferir:** testes `folhagem`, `folhas_especie` e `copa_com_folhas`.

## Folhas no chão

Arquivos: `folhas_chao_view.ts`, `cartoes_chao_view.ts`, `sim/folha_cartao.ts`, `sim/folhas_soltas.ts`, `sim/lotes_vivos.ts`, `sim/mapa/folhas_chao.ts`, `sim/mapa/cartao_deitado.ts`

- **O que é:** folhas secas soltas e grupinhos de até quatro (`GRUPINHOS`), deitados entre a grama, que continua inteira. Tamanho, giro, tom e altura variam por peça.
- **Onde:** cheia sob a copa que perde a folha, rareando em manchas até bem além dela (`alcanceDaFolha`), e amontoada contra o tronco e a moita (`MONTE`); nada na água, na cratera, na cova da árvore caída nem na encosta íngreme.
- **Cratera:** a árvore que ela levou não solta mais; o chunk vizinho já na tela só a perde quando é refeito.
- **Sorteio:** a célula de mundo sorteia as suas peças, com a cor e a forma da espécie (`folhagens`).
- **Quando:** `folhasNoChao` põe os cartões na ordem da queda da copa, apodrece-os no inverno e os some até o começo da primavera. Só a da [terra nua](arte.md#terra-nua) fica o ano todo (`SEMPRE_NO_CHAO`), pouca e parda.
- **O que a move** (`sim/folhas_soltas.ts`): cada peça por si. O corpo a levanta para o lado em que ela está dele e um pouco para trás; ela gira, às vezes vira, plana balançando e **fica onde pousou**, até o chunk ser refeito. Andando quase nada, correndo mais.
- **Também a levantam** o sopro do pulo e a rajada. Molhada, podre ou sob a neve, quase não se mexe. No chão, o vento só treme a ponta dela; a neve cobre e o fogo queima.
- **No ar** ela sai do lote (tamanho zero) e é desenhada numa malha só (`folhas-chao:no-ar`, até `MAX_VOANDO`); ao pousar volta. O buffer do lote só é escrito nessas duas horas.
- **Custo:** viaja no lote da grama do Worker e usa os uniforms dela; não projeta sombra. Um chunk são até duas malhas (`TRECHOS_FOLHAS`), e só as já caídas são desenhadas.
- **Peso:** na mata mais cheia medida, ~4.800 peças por chunk (até 6.700); o resto da janela fica fora do recorte da câmera.
- **Outro cartão sobre o chão** usa `malhaDeCartoes` e `matrizDeitada`, com o seu material.
- **Conferir:** `__GALAPAGO__.folhasNoAr()`; a etapa da GPU `grama` as soma. Testes `folhas_chao` e `folhas_soltas`.

## Partículas

Arquivos: `particulas_view.ts`, `sim/folhas_queda.ts`, `sim/cobertura_copa.ts`

Dados: `particulas.json`

Andam em tempo real: não aceleram com o relógio.

- **Chuva e neve** ocupam uma caixa em volta do foco que se repete no shader. A quantidade cresce com a intensidade até `max`; na tempestade o pingo também alonga e cai mais rápido. Na água ela levanta [respingos](agua.md#respingos-da-chuva).
- **Pingo:** fita virada para a câmera, com largura em px de CSS. Linha de 1 px some na tela densa do celular.
- **Copa** (`GradeCopas`): com o foco da câmera sob uma copa, a chuva e a neve da tela inteira rareiam, menos sob a copa que perdeu a folha (`coberturaEm`; `mataEm` ignora a folha). Não há abrigo por árvore.
- **Folhas** (`intensidadesDe`; o voo é do [vento visível](#vento-visível)): muitas no outono, pétalas na primavera, poucas no verão, nenhuma no inverno. A copa rala solta menos e a nua, nada; a cor vira com a da copa e, no outono, é a da espécie. O vento engrossa a queda.
- **Quem solta folha** (`soltaFolha`): da perene não cai folha e da semiperene cai menos.
- **Modo:** o jogo desenha todas (`ligado`), sem botão. O ajuste automático por FPS (`auto`, que cai a `escala_baixa`) existe na classe e nada o usa.

**Armadilhas:**

- O deslocamento é acumulado quadro a quadro. Posição + velocidade × tempo teleporta tudo quando o vento muda.
- As copas chegam por `definirCopas` na troca de janela, na cratera ou aterro que mexe no pé de uma árvore (`seloMoveArvore`) e quando o fogo queima ou a rebrota devolve uma copa (`CopasDoFogo`). Quem tira árvore precisa avisar.

**Conferir:** testes `particulas` e `folhas_queda`.

## Campo de vento

Arquivos: `sistemas/vento.ts`, `vento_view.ts`, `sim/vento.ts`, `sim/vento_local.ts`, `sim/peso_vento.ts`, `sim/brisas.ts`, `sim/vagas.ts`

Dados: `vento.json`

Um campo só, na CPU, com semente. O dono é o [sistema do vento](../../web/src/sistemas/vento.ts), que guarda também as batidas nas árvores e manda tudo ao desenho (`vento_view.ts`): plantas, árvores, partículas e nuvens.

- **Quem pergunta:** o fogo, `jogo.vento.em`; os bichos que voam, `quemVoa` (a rajada e o sopro, sem a brisa). O que ele [leva](#vento-visível) lê o ar que o `passo` devolve.

O vento do clima tem três partes, e a planta quase não se mexe fora delas:

1. **Brisa:** sopros espaçados no tempo e no espaço ([`brisas.ts`](../../web/src/sim/brisas.ts)). O mundo se parte em células; em cada janela de tempo uma célula pode ter um disco de vento que anda um pouco e some. Entre dois sopros no mesmo ponto há sempre calma.
2. **Rajada:** faixa larga que nasce atrás do animal e atravessa o campo no rumo do vento, a cada 20 a 34 s. A mesma faixa deita a grama e empurra as árvores.
3. **Vento forte:** só na tempestade e na ventania, constante. O pulso de `vento_forte` existe em todo clima, mas no tempo bom e na chuva fica abaixo de `FORTE_FAIXA`: a planta baixa não o sente, e a árvore, só de leve na chuva.

- **Clima:** o canal vento multiplica a base e, acima de `clima_forte.acima`, também soma. Só multiplicar deixava a tempestade abaixo da faixa do vento forte. Dia limpo e chuva comum nunca somam.
- **No shader:** a força de fundo vai sem a rajada (`uVentoBase`); a rajada entra pelas faixas, em cada ponto. Com ela no fundo, o campo inteiro mexia junto.
- **Rumo** muda com inércia: nada vira de lado num quadro.
- **Vento local** ([`vento_local.ts`](../../web/src/sim/vento_local.ts)): nasce num lugar, dura e acaba, por cima do vento do clima e sem crescer com ele. Hoje só o `anel` do pulo: uma onda, a mesma que a tela mostra, que leva quem voa e que o fogo sente ([sopro](#sopro-do-bote-e-do-pulo)). Ela passa depressa: um pulo ao lado do fogo pequeno quase não o segura.
- **Peso** ([`peso_vento.ts`](../../web/src/sim/peso_vento.ts)): cada peso só se mexe com o vento acima do `limiar` dele. Por ora há o leve, o de inseto, borboleta e pássaro: a rajada e o anel o levam. A brisa e o vento forte do clima não, porque `noQueVoa` os deixa de fora.

**Armadilhas:**

- Vaivém contínuo em toda a vegetação foi recusado pelo operador: lê como água. Fora de um sopro, a planta baixa fica quieta. Só dois movimentos nunca param, de propósito: as cortinas do salgueiro e um tremor mínimo na ponta dos galhos.
- Rajadas e brisas vivas vêm juntas no começo do uniforme (`sim/vagas.ts`), e os sopros também (`SoprosBaixos`): o shader para na primeira vaga vazia.

**Conferir:** testes `sistema_vento`, `vento_local`, `vento`, `vento_brisas`, `vento_camadas` e `clima_luz_vento`.

## Plantas baixas no vento

Arquivos: `sim/vento_porte.ts`, `sim/resposta_altura.ts`, `sim/vento_forte.ts`, `sim/flor_vento.ts`, `flora_vento.ts`, `sim/tomba_planta.ts`

Grama, flor, beira, taboa, samambaia e sub-bosque usam a mesma conta, `ventoPorte`; cada forma tem a sua força em `PORTES`. A exceção é a grama: a força dela é `visual.grama.vento`, em `superficie.json`.

- **Lei da altura** (`leiDaAltura`): a planta é um pêndulo amortecido. Mais alta, balança mais longe, mais devagar e por mais tempo. A grama dá um tremido e assenta antes de o sopro acabar.
- **Rigidez:** o mesmo cálculo com `RIGIDEZ_LENHOSA` serve à copa, que anda menos e para antes.
- **Rajada** deita a planta quando a faixa passa no ponto dela.
- **Vento forte** vem em ondas que correm no rumo do vento, em camadas (`CAMADAS_FORTE`), nunca em uníssono (decisão do operador). A fase anda quadro a quadro a partir do lugar do animal (`FasesDoForte`): longe da origem do mundo a onda tem a mesma velocidade. A planta alta só acompanha as longas.
- **Inclinar, não esticar** ([`tomba_planta.ts`](../../web/src/sim/tomba_planta.ts)): samambaia, folha larga, taboa e arbustos de malha giram inteiros em volta do pé, como a árvore. A moita de vara, vara por vara (`tombarHaste`). O fruto faz a mesma conta. A de cartões, da camada da beira, dobra pouco, com o capim.
- **Flor da grama:** balança com o porte do capim, na altura dela. Quando a criatura passa, a flor do campo (nas duas camadas) acena: inclina de leve para longe do corpo, pela mola da [passagem](#passagem-na-vegetação) com contato curto (`florAceno`, `FLOR_ACENO`), e volta com um só contrabalanço, pequeno.

**Armadilhas:**

- O `flexivel` do capim move só a flor. Mude-o junto com `visual.grama.vento`, ou a flor se solta da grama.
- Os números do shader são gerados das constantes. Mudar a conta pede mudar os dois textos da mesma função.
- O deslocamento tem teto por porte, e o [recorte da flora](render.md#menos-vértices-e-menos-instâncias) conta com ele.

**Conferir:** testes `vento_altura`, `flora_vento_porte`, `planta_tomba`, `flores_vento` e `flor_acena`.

## Passagem na vegetação

Arquivos: `sim/passagem.ts`, `sim/trilha_baixa.ts`, `sim/fronde.ts`

A planta abre quando o animal passa e volta em cerca de 1 s, sem trilho. A memória é curta: as últimas posições dele, com a idade e a largura de cada uma (`abre`, do [corpo](fauna.md#o-corpo-de-cada-animal)). Sob o [corpo comprido](fauna.md#corpo-comprido), fica aberta da cabeça à cauda até ele sair. O [bicho derrubado](golpes.md#o-bicho-que-leva-o-golpe) abre um lugar dele enquanto está no chão.

- **Dobra por contato:** cada vértice consulta a passada no próprio ponto e é empurrado para fora por uma mola. No ar ele não toca nada.
- **Grama baixa** abre só na largura do animal, com mola que não balança de volta (`molaBaixa`). Depois, a [pisada](#superfície-do-chão) segura o caminho aberto por 10 a 20 s reais.
- **Grama alta** (`GRAMA_ALTA`) abre e fecha, sem caminho. Entre as duas alturas, mistura. Com trilha na alta, a passagem parecia a de um elefante.
- **Samambaia:** frondes em grupos rígidos que giram inteiros pela base. Vértice a vértice, a planta parecia vista por uma lupa.
- **Sub-bosque, taboa e moita de vara** (amora, framboesa, rosa-mosqueta): cada haste, com as folhas, a espiga ou os frutos dela, tomba inteira no rumo do empurrão. A regra está em [`fronde.ts`](../../web/src/sim/fronde.ts); a malha traz o grupo de cada vértice.

**Armadilhas:** o empurrão na taboa, na moita de vara e no tufo da de cartões cai a 0 perto do pé (`HASTE_MACIO`); sem isso a haste troca de lado num quadro quando o animal o cruza. A pisada mora numa grade de 0,5 u: o caminho que fica não afina abaixo disso.

**Conferir:** testes `vento_passagem`, `fronde` e `moitas_de_vara`.

## Sopro do bote e do pulo

Arquivos: `sim/sopro.ts`, `sim/sopro_baixo.ts`

Todo bote solta uma onda que sai da linha do pulo e empurra para fora dela, até `SOPRO_ALCANCE`. É assim até as [habilidades](../conceito/habilidades.md) de vento (operador).

- **Velocidade:** a frente arranca forte e o ar a freia sem parar, até sumir (decisão do operador). A força depende só da distância. O vapor, folhas, poeira, frutos, grama e árvores leem a mesma conta: `frenteDoSopro` (onde está), `chegadaDoSopro` (quando chega) e `velocidadeDoSopro`.
- **Plantas baixas:** a onda chega, a planta dobra em ~0,2 s e volta por uma mola curta. Pulos seguidos somam (`SoprosBaixos`); a última das `SOPROS_BAIXOS` vagas é do mais velho, que sai apagando.
- **Árvores:** mais lentas. A ida dura o mesmo que a volta; as folhas saem antes e o tronco, `EMPURRAO_ATRASO_TRONCO` depois; os dois chegam juntos ao pico. A soma é do [campo das árvores](#árvores-no-vento).
- **Altura do sopro:** ele nasce perto do chão. Acima de `SOPRO_ALTURA` a força cai, e a copa da árvore alta quase não o sente. O vento do clima não tem essa queda.
- **Batida:** correr contra uma árvore balança só aquela árvore (`baterArvore`), mesmo com outra na mesma célula do campo, sem sopro e sem mexer a grama.

**Conferir:** ⚙ › TELEPORTE › MOMENTOS › **SOPRO DO PULO AGORA** solta o anel sem pular. Testes `sopro_do_bote`, `plantas_baixas_sopro` e `sopro_troca_janela`.

**Armadilhas:**

- `uSopro` tem uma vaga só. Quem lê direto dele vê a planta voltar de uma vez no pulo seguinte; por isso árvores, plantas baixas e cortinas guardam os sopros antigos até assentarem.
- Em árvore e planta baixa, toda curva sai de posição e velocidade zero; a onda que já nasce em cima da planta dava um tranco. As cortinas leem a crista direta, só com atraso por mecha.
- Folhas que voltam antes de o tronco chegar ao pico (`curvaDasFolhas`) fazem a árvore parecer parar no meio.

## Árvores no vento

Arquivos: `sim/vento_arvores.ts`, `sim/dobra_arvore.ts`, `sim/vento_caida.ts`, `sim/vento_copa.ts`, `vento_arvores_view.ts`

A árvore se inclina em parábola: pé parado, topo mais longe, ponta do galho mais longe ainda. Tronco, copa, frutos e o pé das cortinas usam a mesma dobra e nunca se separam. Na [deitada](flora.md#árvores-caídas), cada galho gira na base, preso no tronco: anda conforme o comprimento, sem a parábola, que o esticaria.

- **Campo por árvore:** a CPU calcula o vento uma vez por célula de 2 u, numa grade em volta do animal, e manda uma textura (`uCampoArvores`). O vértice só aplica pesos. A batida vai à parte, por árvore, na última linha da textura (`BATIDAS_VAGAS_CAMPO`): numa célula cabem duas árvores.
- **Acúmulo:** a força entra devagar (`ACUMULO.carga`) e solta depressa, por uma mola que passa um pouco do repouso. O empurrão vem sem tranco e a volta é elástica.
- **Folhas** são uma camada leve à parte, que sai antes do tronco.
- **Rigidez pela espessura:** tronco grosso quase não dobra; muda esguia dobra mais. As folhas sentem menos essa diferença.
- **Rajada no lugar da árvore:** a faixa entra uma árvore depois da outra, um pouco depois da grama, com subida mais longa (`DOBRA_RAJADA_ENTRADA`).
- **Sopro ou batida novos somam** ao que ainda balança: quem perde a vaga segue a curva até o fim (`herdar`).
- **Peso da altura:** parábola até `DOBRA_ALTURA` e daí uma reta. Só com a parábola, a copa da árvore alta batia no teto e parava enquanto o corpo seguia curvando.

**Conferir:** **RAJADA FORTE AGORA**, em ⚙ › TELEPORTE › MOMENTOS; para a deitada, **GOLPE QUE CORTA, À FRENTE** antes. Nas [etapas da GPU](medicao.md#etapas-da-gpu), `copas-sem-vento` e `arvores-campo-parado` medem o custo.
Testes `arvore_dobra`, `arvore_elastica`, `arvore_vento_acumula`, `arvore_sopros_somam`, `arvore_empurrao` e `vento_caida`.

**Armadilhas:**

- A sombra da flora não balança: o mapa de sombra fica guardado, e movimento nele o derrubaria todo quadro.
- Pedra, tronco caído e raiz não usam o campo das árvores: o material da casca ainda tem a curva antiga por `uVentoForca`, invisível em peça baixa. Peça alta nesse material balançaria.

## Cortinas do salgueiro

Arquivos: `sim/pendulo.ts`, `pendulo_view.ts`

As mechas pendem do galho e vão com ele; por cima, balançam como pêndulo, com a ponta mais longe e atrasada. A forma da árvore está nas [árvores](arvores.md#copa-de-ramos-e-billboards).

- O vaivém nunca para: curto e lento na calma, largo na rajada e no sopro. Mecha longa é mais lenta e cada uma tem a sua fase.
- O vento da cortina sobe com a rajada e volta devagar (`ACUMULO_CORTINA`): o ar segura a mecha.
- O sopro do bote a empurra para fora da linha do pulo, com atraso por mecha.

**Conferir:** ⚙ › TELEPORTE › LUGARES › **LAGO** ou **RIO**, junto de um salgueiro da margem. Testes `arvore_vento_acumula` e `arvore_sopros_somam`.

## Vento visível
Arquivos: `sistemas/no_ar.ts` (a ligação), `ar_vento_view.ts` (o desenho), `sim/vento_visivel.ts` (a força e quanto levanta), `sim/levantado.ts` (poeira, pedrinhas e respingos), `sim/ar_vento.ts` (folhas e capim), `sim/anel_pulo.ts` (o pulo)
Dados: `vento_visivel.json`
O vento não tem linha nem aro: o lugar é que reage a ele (decisão do operador). A brisa fica limpa: a rajada comum do dia limpo não chega a `FORCA_QUE_LEVANTA`.

- **Uma conta só** (`quantoLevanta`, seção `levanta`), para a rajada, a ventania e o sopro do pulo: a força no ponto (`ventoNoPonto`) e a umidade do chão.
  A habilidade, mais focada e forte, levanta mais; a ventania tira pouca poeira do úmido e pouco respingo (decisão do operador).
- **O que sai de cada chão** (`tipoDoChao`): terra nua, poeira; rocha e laje, poeira e pedrinhas; água, respingos aos punhados; planta, folhas e lâminas; neve, nada.
  Terra com grama é planta: quem diz se o chão está à mostra é o fio na tela (`grama.coberto`), não os pesos do mapa. A poeira são fios finos, ralos e rentes ao chão, na cor dele (decisão do operador: nem bola nem lençol), que se apagam antes da grama, da água e do úmido.
- **Folha e grama no ar** (`SoltasNoVento`), uma mecânica só: cada peça é puxada para a velocidade do ar (`arEm`: fundo, rajada e sopro do pulo), cai no seu peso com vaivém, sobe na rajada, pousa e some.
  - **Sem ordem** (decisão do operador): só a direção é comum. Cada peça sente a rajada adiantada ou atrasada (`espalha`) e tem a sua parte do ar (`leva`), pressa (`arrasto`) e desvio (`abre`). Iguais, elas se juntam na frente da faixa, mais lenta que o ar, e vão em linha.
  - **Folha:** sai de uma copa. A quantidade é a soma das copas em volta (`pesoDaCopa`) × a queda da estação (`Particulas.folhasAgora`): sem árvore, só com perene ou de copa nua, nenhuma. Não passa da altura da copa de onde saiu. Ao chegar num lugar o ar já se enche.
  - **Capim:** só com rajada a até `espalha` m, onde há planta; lâminas e folhas menores, rente ao chão, na cor do lugar de onde saíram, mais claras com a luz por trás (`brilho`).
- **Sopro do pulo** (`AnelDoPulo`), como a poeira de quem cai de uma altura, no compasso da onda que dobra a grama:
  - **Vapor** (`vapor`): poucos tufos macios, em punhados, com vãos grandes. Nascem rente ao chão com a onda, na linha do pulo, abrem-se, sobem um pouco, desfiam e somem. Na onda, poeira e respingo tentam `no_pulo` vezes mais.
  - **Folhas** (sob copa que solta folha; fora dela, lâminas de grama: `pecaDoRolo`): cada uma com peso, arranque e arrasto sorteados, em punhados e falhas. Umas ficam baixas pelo caminho; as outras o rolo levanta, cada uma na sua borda, e larga num ponto diferente.
  - **Cor do lugar** (`lugarDaPeca`): lâmina e folha verde pela conta da grama (`GLSL_COR_MEDIA_GRAMA`), com a mancha do fio dali (`quenteEm`) e mais claras (`brilho`); com a folha da espécie já no chão, a seca dela (`GLSL_COR_FOLHA_CHAO`). Luz do chão (`luzNoChao`), sem sombra de planta ou nuvem.
  - Caem dos dois lados da borda, num círculo solto e não numa borda (decisão do operador), e encostam devagar. Elas vão um pouco mais longe no rumo do pulo. Seguem o relevo e param no paredão.
- **Baque da [árvore cortada](arvores.md#corte-e-queda):** folha quanto a copa tem na estação, graveto e, de baixo do tronco, tufos de poeira (`PoeiraDoBaque`) na cor do chão, fracos no molhado; na água, gotas. Cresce com a árvore e, menos as gotas, tem lugar próprio nos buffers.
- **Custo fixo:** duas chamadas, com teto de fios e de peças, escondidas quando nada vive. No Artístico sai metade do que vem do chão, sem pedrinhas.

**Conferir:** **RAJADA FORTE AGORA**, **SOPRO DO PULO AGORA** e `__GALAPAGO__.noAr()` (quanto há de cada coisa); os quatro chãos, no TELEPORTE. Testes `vento_visivel`, `levantado`, `vento_nevoa`, `sistema_no_ar`, `pulo_anel` e `folha_do_pulo`.

## Fogo

Arquivos: `sistemas/fogo.ts`, `sim/fogo.ts`, `sim/brasas.ts`, `sim/fumaca.ts`, `sim/queimadura.ts`, `sim/queimada.ts`, `sim/fogo_janela.ts`, `fogo_view.ts`, `queima_grama.ts`, `queima_chao.ts`

Dados: `fogo.json`

Uma grade de fogo por janela, que só o [sistema do fogo](../../web/src/sistemas/fogo.ts) muda. Cada célula tem três camadas de combustível: capim, arbusto e árvore, conforme bioma, espécie e sub-bosque.

- **Quem acende:** o [**tiro**](criatura.md#toque-tiro-e-bote) e o raio (`raioDaTempestade`), raro: só na tempestade com pouca chuva, no começo dela ou quando neva; com CLIMA: TEMPESTADE forçado ele não cai.
- **Ritmo** (operador: lento, cresce aos poucos): a célula nasce fagulha, e a chama cresce em uns 10 s. No mato seco, ~15 s numa célula só e ~1 min até 10 m de largura; na mata, mais. O capim arde 15 s, o arbusto 45, a árvore 150. A cinza com poucos fios não reacende (`PEGA_DE_NOVO`).
- **No mato verde** espalha pelo calor às vizinhas até perto de `foco.raio_verde` do ponto em que começou, mais longe a favor do vento, e para. O **vento forte** apaga ali o foco pequeno sem árvore.
- **No mato seco** (`Fogo.seca`) segue até água, chão úmido, terra nua ou chuva (operador). É seco onde secura × (1 − umidade) × (1 − verdor) chega a `seco.limiar` e há o que queimar: no verão e no fim do outono; no começo dele, só o aberto. Chuva recente desconta.
  - **O verde o segura** (operador; `verdorDaJanela`): sombra da copa, mata fechada, baixada, água perto e mancha fria do capim; só a borda chamusca, e a faixa de 1 m não basta. No verão um tiro queima ~30 % da terra da janela: pouco na mata, até ~90 % no campo raso (`bench/incendio.test.ts`).
  - **O que dura seca em volta** (operador; `Fogo.ressecado`): o calor até 4 m, acima de `calor_minimo`, tira verdor e umidade. A árvore verde no seco quase sempre pega; o fogo alimentado entra na beira úmida, não na muito verde; o solto, pouco; o de ~3 m, não. O que ele secou seca pouco: aí para.
  - Some em ~4 min, ou logo na chuva, ao fechar o jogo e com a célula que sai da janela. **`Fogo.podeQueimar`** é a pergunta única de lugar: o recanto (E6h), onde o fogo nunca entra (operador), responde não ali.
- **Brasa** ([`brasas.ts`](../../web/src/sim/brasas.ts)): a chama crescida do mato seco às vezes solta uma, a árvore mais. Ela voa com o vento do lugar, o do pulo também, e acende onde cai se ali for mato seco: pula o riacho.
- **Não pega** no que está úmido: margem e banhado são barreira, até o fogo grande ao lado os secar. Água e neve no chão da célula apagam; cratera e aterro são aceiro (`Fogo.exposta`). A planta que fica de pé neles guarda o que o fogo deixou dela, e volta com a rebrota.
- **Chuva e neve caindo:** a tempestade apaga em instantes; a chuva comum, devagar, e o fogo quase não passa adiante (`chuva_apaga`, `chuva_abafa`); a garoa não apaga. A neve caindo só enfraquece as chamas (`neve_enfraquece`). Decisão do operador.
- **Rebrota** em sucessão, em dias de jogo: capim, arbusto, árvore, em prazos do operador; rápida na primavera, parada no inverno. A malha fora de cena guarda o que o fogo escreveu nela e se acerta quando volta (`floraMudou`).
- **Quem ele fere** (`jogo.fogo.fere`, em [`queimadura.ts`](../../web/src/sim/queimadura.ts)): quem está na chama ou perto do impacto do tiro, menos no alto ou com o elemento fogo. Os bichos queimam por essa conta; a criatura ainda não perde nada.
- **Fumaça** ([`fumaca.ts`](../../web/src/sim/fumaca.ts)): grade de 2 m que as chamas enchem, o vento leva (o do pulo também) e o tempo desfaz. Não fere; espanta os bichos para o ar limpo, menos os da água, e esconde a criatura parada nela (`jogo.fogo.fumaca`). A que se vê é [desenho](render.md#chama-e-fumaça), que lê esta para saber até onde ir.
- **Desenho** ([`fogo_view.ts`](../../web/src/fogo_view.ts)): a brasa em arco (a [chama e a fumaça](render.md#chama-e-fumaça) são de outro sistema), o capim (`queima_grama.ts`) e a copa, que amarela, torra, some e volta com os frutos (`queimarFrutos`): sem ela, não cai folha nem se segura chuva e neve.
- **Chão queimado** (`queima_chao.ts`), no material do chão: no Natural (operador), carvão, cinza e brasas em ponto e fio, que a água e a chuva apagam, e que se abre até o verde; no Artístico, a cor da marca. Ela cresce com a chama. Sem marca, nada se lê. A neve o cobre, a lama o escurece.
- **Capim:** no Natural, some e volta por sorteio, tostado na beira, broto na volta; no Artístico, encurta e afunda. A flor e a folhagem [rasteira](fauna.md#cenário-vivo-e3e) queimam e voltam com ele (`miudaDePe`); ela não chama borboleta. A marca do save volta igual, fria. A que a água apaga no meio vira o que sobrou em 1 min.
- **Moita queimada** não [esconde](arte.md#sombra-e-abrigo-das-plantas-baixas) nem faz sombra, e volta com a rebrota: a de cartões com o capim do lugar (`capimQueimadoEm`, a conta do desenho), as outras com o arbusto da célula. O junco queimado também não esconde, nem o peixe (`juncoDePe`).
- **Na troca de janela** a parte comum passa com o fogo aceso, e o que sai fica guardado como estava ([`queimada.ts`](../../web/src/sim/queimada.ts)), com a rebrota em dia. Vai ao [save](mundo.md#edições-do-relevo-e-save).
- **Longe dela** o fogo não se calcula ao vivo: quando o mato seco em volta entra na janela, uma conta sem sorteio diz até onde a frente foi e o que rebrotou. A chuva e o fim da seca a param; brasa não conta. Nenhuma célula queima antes da última vez que ela a viu (`Queimada.visto`).

**Armadilha:** a malha da flora só sobe à GPU quando uma célula muda. Escrever todo quadro derruba a sombra guardada. Mudar `queima_s` sem `taxa_aquecimento` e `longe.frente_ms` muda até onde o fogo chega (bench `incendio`).

**Conferir:** ⚙ › TELEPORTE › MOMENTOS › **INCÊNDIO NO MATO SECO**, **ÁRVORE EM CHAMAS**, **FOGO EM CADA PLANTA** e **QUEIMADA EM VOLTA**. Testes `fogo*`, `sistema_fogo`, `fumaca`, `queimada*`, e `mancha_queimada`; bench `queimada_cpu`.
