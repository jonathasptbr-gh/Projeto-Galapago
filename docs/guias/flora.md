# Flora — onde nasce, sub-bosque e grama

O mundo decide onde cada planta nasce por regra, sem lista de lugares: tudo sai do hash da célula de mundo e da semente. O Worker calcula o plano e os lotes; a cena só monta as malhas.

As malhas nascem na [oficina](../../tools/flora/README.md) ou, as que são regra pura, dentro do jogo. O que mora em outro guia:

| assunto | guia |
|---|---|
| porte, tronco, curva, copa e frutos das árvores | [árvores](arvores.md) |
| cor da estação, queda da folha, neve, vento, passagem do animal, pisada | [clima](clima.md#folhagem-na-estação-e-no-tempo) |
| onde nascem junco, nenúfar, arbusto da beira e a mata ciliar; grama na beira | [beira](beira.md#plantas-da-beira) |
| pré-passe, recorte de instâncias e custo do quadro | [desenho](render.md#folhagem-recortada) |
| sombra das plantas no mapa do sol | [sombra](sombra.md#o-que-entra-no-passe) |
| derrubar fruto | [criatura](criatura.md#frutos-em-destaque-e-derrubar-e3c) |
| esconder-se dos bichos | [fauna](fauna.md#volta-e-abrigo-da-microfauna) |

## Assets e copa

Arquivos: `flora_detalhada.ts`, `casca_betula.ts`, `flora_t3_bin.ts`, `world.ts`, `world_gen.ts`, `sim/natureza.ts`

[`flora_detalhada.ts`](../../web/src/flora_detalhada.ts) carrega os pacotes, monta geometrias e materiais e desenha cada chunk com uma malha instanciada por modelo.

| pacote | o que tem | baixado (gzip) |
|---|---|---|
| [`flora.json`](../../web/public/data/flora.json) | mata, tília, bétula, arvoreta, salgueiro; folha larga, samambaia, rocha e tronco caído de reserva | 0,82 MB (94 KB) |
| [`flora_f1.json`](../../web/public/data/flora_f1.json) | carvalho, macieira, cerejeira, castanheiro, pereira, conífera | 0,85 MB (94 KB) |
| [`flora_estilo.json`](../../web/public/data/flora_estilo.json) | folha larga, samambaia, rocha e tronco caído em uso; arbustos e plantas de chão | 0,57 MB (112 KB) |
| [`flora_t3.bin`](../../web/public/data/flora_t3.bin) | copas de ramos e billboards, e o atlas | 4,4 MB (824 KB) |

- **A copa T3 é binária** ([`flora_t3_bin.ts`](../../web/src/flora_t3_bin.ts)): números em milésimos de 16 bits e os 2 canais do atlas que o shader lê (brilho e alfa), com o gzip dentro do arquivo. O navegador o abre fora da thread principal; cada malha vira números só quando é pedida.
- **Uma copa só, a T3.** O boot a espera junto da flora (`carregarFloraT3`).
- As copas `Folhas_*` de `flora.json` e `flora_f1.json` são só um **resumo** (triângulos e faixa de altura, sem vértices). É o que o plano lê para achar o encaixe da árvore; por isso o plano não depende dela. Teste `flora_asset`.
- **Geradas no jogo**, somadas ao asset em `comRaizes`: raízes do barranco, taboa, troncos e galhos caídos, pedras, urze, zimbro e giesta. A copa deitada sai da copa T3, quando é pedida.
- **Normal da copa é de esfera**, não do cartão (`aplicarCopaEsferica`): no verso ela não se inverte. Senão, metade das folhas ficaria preta.
- **Perenes** (conífera, azinheira, que é uma variante do carvalho, azevinho e zimbro) não perdem folha; a cor no ano é do [clima](clima.md#folhagem-na-estação-e-no-tempo).
- Material novo de flora entra em `montarAquecimento`, para não compilar no meio do jogo.

**Se um arquivo falha:** quando ele não baixa, o boot avisa e espera a escolha do jogador (`floraIncompleta`; o ensaio dos testes não avisa). O que se vê sem ele:

| falha | o que se vê |
|---|---|
| `flora.json` | a mata simples de [`world_gen.ts`](../../web/src/world_gen.ts), sem apagar a vegetação da simulação |
| `flora_f1.json` | cada espécie dele vira a sua espécie-base (`BASE_DA_F1`); sem arbustos, plantas de chão nem cogumelo-ostra, que entram no mesmo passo |
| `flora_estilo.json` | folha larga, samambaia, rocha e tronco caído de reserva; sem arbustos nem plantas de chão |
| copa T3 ou o shader dela | árvore **sem copa** até recarregar; o erro sai no console e no registro (`falhas_copa`) |

Não há copa de reserva por decisão do operador: a T3 tem de funcionar. Shader que não compila no aparelho cai em `instalarQuedaSeguraT3`.

**Conferir:** testes `flora_asset` (malhas e contas de `flora.json`), `flora_fallback` (sem `flora.json`) e `copa_com_folhas` (sem a T3).

**Armadilhas:**

- Os pacotes são gerados: não editar à mão. Os testes da oficina conferem que o pacote se reproduz.
- **A gêmea do pré-passe divide as camadas da copa** (`layers`, o mesmo objeto). Quem guarda e repõe camadas numa árvore de objetos guarda por objeto `layers`, não por malha: por malha, a copa ficava só na camada de sombra e a árvore voltava do cache dos chunks só com os galhos.

## Onde cada planta nasce

Arquivos: `sim/mapa/vegetacao.ts`, `sim/mapa/clareiras.ts`, `sim/mapa/moitas_mata.ts`, `sim/mapa/flora_f1.ts`, `sim/flora_plano.ts`, `sim/raiz_malha.ts`, `sim/mapa/grama_alta.ts`, `sim/mapa/flora_montanha.ts`, `sim/mapa/mata_zonas.ts`

Dados: `flora_especies.json`

[`vegetacao.ts`](../../web/src/sim/mapa/vegetacao.ts) escolhe as árvores do mapa; [`flora_plano.ts`](../../web/src/sim/flora_plano.ts) escolhe a malha de cada uma e semeia o chão. Os dois são puros.

| árvore | onde | escala na tela |
|---|---|---|
| mata | floresta, margem, campo e serra | média |
| tília, bétula | floresta; a tília também no campo | tília ~4,8 u, bétula ~8,8 u |
| arvoreta | campo, margem, pântano, serra, mata ciliar; pouca na floresta | pequena |
| salgueiro | na frente da mata ciliar e no salgueiral da floresta longa | ~5 u |
| carvalho, castanheiro | floresta, pouco no campo; carvalho também na margem | grande |
| macieira, cerejeira | campo, margem, pouco na floresta | média |
| pereira | margem e campo | ~4,9 u |
| conífera | na serra, na encosta da montanha e no alto da floresta longa | cone largo |

- **Densidade:** `DENSIDADE_ARVORE` por bioma e, para mata, tília, bétula e arvoreta, `ESPECIES_POR_BIOMA`. O jogo ainda multiplica por `DENSIDADE_ARVORES_JOGO` e `DENSIDADE_SUB_BOSQUE_JOGO` ([`preparo.ts`](../../web/src/sim/mapa/preparo.ts)). A mata reduzida é um subconjunto da cheia: mudar o fator tira ou põe planta, não move.
- **Onde não nasce árvore**, em corte seco: a trilha da montanha, na largura toda; encosta acima de `ENCOSTA_MAX_ARVORE`, degrau acima de `DECLIVE_ARVORE` e, na serra, acima de `LINHA_ARVORE` (na floresta longa ela sobe com a mata: `altitudeDoClima`).
  O pinheiro solitário e a árvore velha passam da linha de árvore, não da encosta nem do degrau.
- **Na MONTANHA** ([`flora_montanha.ts`](../../web/src/sim/mapa/flora_montanha.ts)) as plantas rareiam com a altura, sem corte seco: mata do pé, bosquetes de árvore cada vez menor e torta para o mesmo lado (`tortaPeloVento`), depois só moita da serra, urze e capim. A folha larga acaba antes da árvore.
- **As seis de fruto não somam árvore:** `escolherArvoreF1` troca a espécie de uma que já ia nascer, em manchas, pelo `nicho` de `flora_especies.json`.
- **POIs** (clareira e ninho) vêm de uma grade grande de mundo; a clareira do início é fixa. Neles não nasce árvore nem sub-bosque, e nada os marca no chão. No início as plantas baixas nascem, menos em cima dela (`RAIO_NASCER`).
- **Sub-bosque** (`SUB_BOSQUE`): samambaia, planta de folha larga, rocha, tronco caído e galho, com chance e escala por célula. Samambaia e folha larga, poucas (operador). Não há na serra. Fica fora da célula de árvore, dos POIs (exceção acima), das crateras e da faixa da água (`SUB_LONGE_AGUA`).
- **Grama alta** ([`grama_alta.ts`](../../web/src/sim/mapa/grama_alta.ts)): o capim alto da beira também no campo e na mata, em **tufos** soltos e em **montes** do porte da faixa alta da beira (mesmo `CRESCE_MAX`), em grupos de até quatro. É a grama do lugar que cresce, sem instância a mais; não esconde nem dá fruto.
  - O monte aparece de cima pelo porte e pelo grupo; o tom segue o verde em volta, só um pouco mais quente (`TOM_DO_MONTE`). Quando a criatura passa, **abre para os lados e volta** com a mesma passagem do capim da beira.
- **A mata em zonas** ([`mata_zonas.ts`](../../web/src/sim/mapa/mata_zonas.ts)): `zonaEm` dá a luz que chega ao chão, e ela manda em planta, grama, passo e bicho. **Bosque** fechado com espécie dona, **borda** de fruteira, moita e capim alto, **clareira** de relva com flor e um marco (árvore velha, tronco ou pedra).
  - **Trilha de bicho:** liga as clareiras, some no capim e reaparece. É [terra nua](arte.md#terra-nua) (`terraDaTrilha`, no atributo `trilhaChao` do chão), a mesma da clareira de terra; no miolo só há moitinha solta, e o capim baixo da beira tomba sobre ela.
  - A densidade da grama só cai nesse miolo (operador). No bosque o capim é verde de sombra: marrom, só a folha caída (operador). No conjunto, fruto e abrigo ficam perto dos da mata sem zonas (`MATA_ZONAS.ligada = false`, só em teste).
  - **Na [floresta longa](mundo.md#campo-bacias-e-biomas)** (`NA_LONGA`) a clareira é rara e menor, e a trilha ainda liga os nós. As árvores se repartem num quadro de 8×8 células (`sorteioDaArvore`), sem vazio nem monte.
  - **As matas dela** (`MATAS`): cada trecho tem árvore dona, porte, luz e chão. No alto do morro, pinheiro com bétula; no fundo do vale, mais salgueiro, com samambaia; no resto, bétula (clara e florida), carvalho ou castanheiro. Pinheiral e salgueiral levam macieira (`fruteiras`), para ter fruto.
- **Raízes do barranco:** pendem da borda na parede da beira ([`raiz_malha.ts`](../../web/src/sim/raiz_malha.ts)). `ancoraDaRaiz` as prende no chão desenhado; em parede menos inclinada esticam para fora, não deitam.
- **Variantes por chunk:** `VARIANTES_POR_BLOCO` limita quantas malhas diferentes de caído e de galho cada bloco usa. O mundo usa todas; cada malha a mais num chunk é uma chamada a mais. Galho só na mata e na margem, sem sombra; cratera ganha escombros de rocha.

**Conferir:** `vegetacao_mapa.test.ts` e `flora_detalhada.test.ts` provam a regra; `flora_worker.test.ts`, que o Worker e a thread principal dão o mesmo plano; testes `mata_zonas`, `floresta_longa` e `floresta_longa_matas`, as zonas (⚙ › TELEPORTE › **MATA**, no meio da longa).

**Armadilhas:**

- Cada atributo tem o seu sal fixo de sorteio. Reaproveitar um sal correlaciona posição com espécie; trocar um muda todo o mundo.
- O sorteio olha só a própria célula. Regra que dependa do vizinho já plantado quebra a divisa dos chunks.
- As medidas de vento e passagem de cada forma (`FORMAS_FLORA`) são conferidas contra as malhas em `flora_vento_porte.test.ts`: malha com outra altura pede mudar as duas.

## Árvores caídas

Arquivos: `sim/caidas.ts`, `sim/caidos_malha.ts`, `sim/arvore_deitada.ts`, `sim/arvore_antiga.ts`, `sim/copa_deitada.ts`, `copa_caida_view.ts`

Dados: `caidas.json`

Há dois tipos, sorteados pela célula (`caidaRecente`, `proporcao_recente`). A caída não envelhece. As que deitam dentro do rio são sempre antigas. A antiga pequena [se arrasta](golpes.md#tronco-que-se-arrasta). A que o golpe derruba é das [árvores](arvores.md#corte-e-queda) e entra nas mesmas listas.

- **Recente** ([`arvore_deitada.ts`](../../web/src/sim/arvore_deitada.ts)): a árvore da espécie deitada, touceira (raízes de pé, com o carpete e os tufos da grama do lugar, que a clareira não tira), tronco da árvore em pé com os galhos (o fuste engrossa até o raio do contato) e copa.
  O desenho acompanha a encosta (`assenta`), menos na ponte; contato e ponte não. As raízes barram e o tronco se pula onde é baixo ([contato](criatura.md#contato-e-pulo-automático-r7)).
- **Cova** (`covaDaCaida`): malha rasa atrás da touceira, no plano do chão dali, sem grama, planta, urze nem moita de esconder dentro, também no chunk vizinho (pedra fica). É só desenho: não muda relevo, água nem save. Não abre em degrau nem com a borda na água.
- **Antiga** ([`arvore_antiga.ts`](../../web/src/sim/arvore_antiga.ts)): o tronco da espécie mais perto, seco, redondo à luz, com musgo em almofada e galhos partidos de ponta gasta, em três formas: rolada, arrancada com raízes nuas, partida e oca. A longa, do corte de serra (`Troncos_caidos_1`), tem desenho próprio.
- **Galho caído:** haste seca com ramos, enfeite sem sombra nem contato.

**Copa deitada** ([`copa_deitada.ts`](../../web/src/sim/copa_deitada.ts)): é a copa em pé da árvore mais perto (até 8 u; sem nenhuma, a da forma do lugar), a T3 mesma, virada ao longo do tronco: guarda a abertura e achata só a altura.

- Leva metade das folhas (`COPA_DEITADA.folhas`), porque inteira lia densa.
- No salgueiro cada cordão escorre do galho, cai e pousa em curva em volta da copa, com a ponta no capim ou na água (`CORTINA_DEITADA`).
- Segue estação, neve e queda da espécie; o sorteio das folhas que ficam volta a cobrir 0–1 (`rarearCopa`), senão o outono a despia antes da árvore em pé. Não tem curva, pêndulo nem pré-passe; só a [cortada](arvores.md#corte-e-queda) faz sombra; a beira abre quando o animal passa.
- **Vento** (`solturaDe`), o mesmo [das em pé](clima.md#árvores-no-vento): cada galho verga sem esticar, a folha com ele e a ponta mais; o tronco e o que o chão segura ficam. Vem do mundo em qualquer giro e inclinação. A sombra, guardada, não balança, como a das em pé.
- Sem copa nenhuma no asset, a caída nasce antiga.

**Para que serve** (`formasDeCaidas`; na janela, `cena.caidas()`):

- **Abrigo** (`abrigoDeCaidas`): cheio no meio da copa deitada, do tamanho da que se vê (`copaNoChao`), parcial encostado no tronco (`ENCOSTA`). A copa nua tapa metade, como em pé. Soma à copa das árvores para esconder-se.
- **Ponte** (`ponteDeCaidas`): sobre água ou vala mais funda que `VAO_PONTE`, anda-se no topo do tronco e a água não conta. Como a criatura sobe é do [contato](criatura.md#contato-e-pulo-automático-r7).
- **Vida:** cogumelo-ostra na casca; o tronco antigo é a casa dos insetos (`troncoAntigoEm`).

**Quantas:** `caidas.json` tem a chance no chão, a do rio e a **ponte como raridade**: a caída que deitaria sobre água ou vala só fica numa parte das vezes (`ponteFica`).

**Conferir:** ⚙ › TELEPORTE › LUGARES › **MATA**, entre os troncos caídos; testes `caida_tronco_copa` (cova, touceira, copa e abrigo), `flora_cova_pe` (a cova sem urze), `copa_deitada`, `caidas_antigas`, `caidas_densidade` e `caida_ponte`.

**Armadilhas:**

- A grama e a flora acham as recentes pela mesma regra (`lugarNoChao`, `recentesDaRegiao`): filtro posto só num lado deixa cova com grama ou buraco sem cova. O chão leva os selos de fora do chunk. A caída deita sem as crateras; se é ponte ou está na parede, decide o chão sem selo nenhum.
- Cinco contas leem a mesma forma: desenho, contato, abrigo, ponte e a casa dos insetos. Mudar raio ou comprimento da malha pede mudar `RAIO_CAIDO`, `RAIZES_CAIDO` e a medida da forma.
- Copa deitada feita de cartões próprios foi recusada: não parecia a folhagem da mata. As chances são baixas porque o operador achou caídas em excesso.

## Chão da mata

Arquivos: `sim/chao_mata.ts`

Por cima do sub-bosque comum entra uma **camada a mais**, só com plantas que já existem, para a mata não parecer árvores num campo.

- **Fator** (`CHAO_MATA`): 1× é o chão sem a camada, **2× é o do jogo**, 3× soma duas (só nos testes da suíte).
- **Moita de esconder** (`MOITA_MATA`): a principal da camada, pedida pelo operador. São as moitas da beira dos rios em touceiras, com clareiras entre elas, longe da água. Encostam no tronco e valem de esconderijo.
  - **Onde:** mata, borda da mata, campo e pântano; fora da serra. Na mata, touceiras de 3 a 8; no resto, de 2 a 5 e mais esparsas. Por tela (160 u²): ~9 no campo, ~16 na mata.
  - **Onde não:** nas [clareiras](#onde-cada-planta-nasce), na trilha de bicho, no miolo do monte de grama alta e no fundo de cratera.
- **Plantas pequenas** (`MISTURA_EXTRA`): samambaia, folha larga, moitas que o chunk já tem, mirtilo e morango, espalhados por igual. Vão a tamanhos menores que os comuns, com a altura variando à parte (`ALTURA_EXTRA`).
- **Beira do rio** (`BEIRA_EXTRA`): moitas a mais, menores, no campo e na mata. **Flores e folhagem rasteira** (`RASTEIRA_EXTRA`): no desenho do cenário vivo, em volta do animal.
- **O que conta como mata:** para as plantas pequenas, floresta, mais margem e pântano com clima de mata (`MATA_MINIMA`); para a moita de esconder, só o clima (`mataMin`), sem olhar o bioma.

**Custo do 2× sobre o 1×**, por chunk (o teste o imprime): na flora, ~6 plantas, +2 % de triângulos e ~2 chamadas, contando a da sombra. À parte, ~20 moitas de oito cartões da grama. Beira e rasteira não entram na conta. Etapa `sub-bosque-fl1` das [etapas da GPU](medicao.md#etapas-da-gpu).

**Conferir:** TELEPORTE › LUGARES › **MATA**. `chao_mata.test.ts` prova que o 1× é idêntico ao chão sem a camada; `moita_mata.test.ts`, as touceiras.

**Samambaia, folha larga, taboa e moita de vara em grupos rígidos:** a malha traz o grupo de cada triângulo e o pivô (`aFronde`), e a [passagem](clima.md#passagem-na-vegetação) gira o grupo inteiro. Malha sem grupos leva zeros e dobra vértice a vértice.

**Casca da bétula** ([`casca_betula.ts`](../../web/src/casca_betula.ts)): desenho por pixel, sem textura, reconhecida pela cor clara do vértice; no outono a copa dela só amarela (`folhagens`).

**Armadilhas:**

- As plantas a mais ficam **no fim** de cada grupo instanciado (`fl1`), e as moitas da mata no fim da lista: a etapa de medição as corta por aí. Outra ordem mede errado.
- A camada pode passar do teto de espécies de arbusto por chunk.
- Escolhas do operador: espalhar por igual (colônia só nas moitas de baixo), samambaia e folha larga com peso pequeno, e a fatia `livre` de `MISTURA_EXTRA`, que é o lugar da moita.

## Arbustos, plantas de chão e cogumelos

Arquivos: `sim/flora_f2.ts`, `sim/lugar_folha.ts`, `folha_recortada.ts`, `luz_folha.ts`, `sim/urze.ts`, `sim/face_planta.ts`, `urze_view.ts`, `sim/mapa/lugar_planta.ts`

Somam ao sub-bosque. Espécie, nicho, escala e comida estão em `flora_especies.json` (`f2` e `cogumelos`); a regra, em [`flora_f2.ts`](../../web/src/sim/flora_f2.ts).

| planta | onde | forma | comida |
|---|---|---|---|
| amora; framboesa | margem, campo, mata; mata, serra, campo | varas em arco; eretas | fruto |
| mirtilo | serra em tapete, mata | moita baixa | fruto |
| rosa-mosqueta | campo, margem | varas em arco, altas | fruto, no galho até o inverno |
| azevinho; zimbro | mata; a serra | arbusto perene, cheio e redondo, de tronco até o alto; moita rasteira azulada | **tóxico**; fruto, no galho pelo inverno |
| morango | campo, margem, mata | roseta rente ao chão | fruto |
| cenoura-selvagem (sem a cicuta: operador) | campo, margem | hastes com umbela | a raiz (cavar), ainda sem uso |
| boleto; mata-moscas | perto de carvalho, castanheiro, conífera; de conífera, bétula | chapéu largo; vermelho | cogumelo; **tóxico** |
| ostra | casca do tronco caído | prateleira | cogumelo |

- **Teto por chunk:** cada bloco sorteia no máximo `MAX_F2_POR_BLOCO` espécies de moita, pelo nicho do lugar. Segura as chamadas e faz manchas; a troca pelo lugar pode somar uma.
- **Onde não nasce:** nos mesmos lugares proibidos ao [sub-bosque](#onde-cada-planta-nasce), mas a moita passa da linha de árvore; na serra, só no abrigo da pedra.
- **O lugar escolhe a planta** (`lugar_planta.ts`, `lugares`): sombra, umidade e altura. A sorteada fora do lugar dá a vez à certa dali, no mesmo ponto; se a que sai esconde, a que entra também. Olha o clima (`mataEm`), não a árvore vizinha, que daria emenda entre chunks.
- **Colônia** (`coloniaEm`): dentro do bloco a moita só nasce onde o ruído dela passa do limiar. Fora dela há a **moita pequena** solta (`arbustoMiudoDaCelula`): espécie do mesmo bloco, menor e com metade dos frutos.
- **Cogumelos** (`tufosDeCogumelo`, `cogumelosDoCaido`): tufo em volta do tronco certo, em chão seco, fora de parede e de laje; a ostra, no flanco do caído. Nascem e murcham no lugar: os do chão, do fim do verão ao outono; a ostra, até o começo do inverno.
  Seguem só o calendário (decisão do operador).
- **Urze** ([`urze.ts`](../../web/src/sim/urze.ts)): tapete baixo, em manchas, na faixa do meio da montanha, na serra e no campo alto de fora. Não dá fruto, não esconde e não barra.
  - **Forma** ([`urze_view.ts`](../../web/src/urze_view.ts)): de um pé lenhoso saem hastes arqueadas; cada uma são duas fitas em que o shader recorta agulhas e sininhos, e longe a forma fica cheia, sem cintilar. Três idades: jovem na beira da mancha, cheia, e velha aberta no miolo.
  - **Ano** (`urzeNoAno`): rosa e lilás do verão ao começo do outono, parda no inverno (com a folha bronze) e verde na primavera. Abre com o corpo, tomba no vento, molha e pega neve e fogo.
- **Na [serra](mundo.md#serra):** urzal fechado (`urzeNaSerra`), em malha sem tronco nem pé de haste, que não se veem; sob ele nasce o cartão, sem a cerda (`SOB_A_COPA`). No abrigo, moitas (`moitaDoAbrigo`), como o **zimbro**, que esconde. Bosquetes nas dobras e junto da mata (`arvoreNaSerra`).
- **Folha recortada** ([`folha_recortada.ts`](../../web/src/folha_recortada.ts)): em arbusto, planta de chão, samambaia, folha larga e taboa, a folha é um cartão, e o pixel desenha o contorno redondo, a nervura e o bojo. Com triângulos, a beira lê como polígono.
  Cada vértice traz a forma e o lugar na folha (`fo`, [`lugar_folha.ts`](../../web/src/sim/lugar_folha.ts)). Na sombra, a moita é o cartão inteiro; samambaia e folha larga recortam o contorno (`aplicarFolhaNaSombra`).
- **Luz da folha** ([`luz_folha.ts`](../../web/src/luz_folha.ts)): a normal pende para o céu e é igual na frente e no verso, e a planta lê a sombra `folga` mais perto do sol. Folha a folha, metade delas ficava preta e a planta se apagava na própria sombra.
- A **forma** (`FORMAS_F2`) escolhe o material: vento por altura e abertura na passagem. O fogo queima a moita como o sub-bosque; a de cartões, da camada da beira, encurta com o capim do lugar.

**Conferir:** `f2_arbustos.test.ts`, `folha_recortada.test.ts`, `luz_folha.test.ts`, `lugar_planta.test.ts`, `plantio_montanha_serra.test.ts`.

## Grama

Arquivos: `grama_view.ts`, `grama_textura.ts`, `sim/vegetacao.ts`, `sim/grama_lote.ts`, `sim/grama_borda.ts`, `sim/grama_caixas.ts`, `sim/grama_estilo.ts`, `sim/mapa/grama_chunk.ts`
Arquivos: `sim/mapa/regra_grama.ts`, `sim/mapa/margem_grama.ts`, `sim/mapa/praia.ts`, `sim/mapa/tiradas_grama.ts`, `sim/mapa/repartir_grama.ts`, `sim/mapa/estilo_no_lugar.ts`

O gramado é cheio e lê como massa: o furo que sobra tem a [cor da grama](arte.md#o-visual-do-jogo). A densidade não se reduz (regra do operador).

- **Números:** densidade, altura, largura, cores por estação e vento são `visual.grama` e `visual.flores` de `superficie.json`, que é do [clima](clima.md#superfície-do-chão).
- Por cima, `chao` de `dados/estilo.json` multiplica altura e largura da lâmina e dá o tom da base, da ponta e do matiz.

| camada | o que é | por instância |
|---|---|---|
| cartões | o carpete que fecha o piso: dois quadros cruzados com lâminas finas, de beira macia | 4 triângulos |
| cerdas | lâminas de geometria em leque, a leitura 3D de perto | 12 triângulos (9 sem a lâmina mínima) |
| flores | só na primavera; fora dela o material sai do desenho | 6 triângulos |
| beira | junco, ciperácea, moita e o que boia ([abaixo](#cartões-da-beira)) | 4 triângulos |

- **Semeio:** `gramaDosChunks` calcula vários chunks numa região só, com `MARGEM_GRAMA_CHUNK` células de vizinhança, e reparte. O sorteio é por célula de mundo, então o fio nasce no mesmo lugar em qualquer janela.
- **Uma casa por pergunta:** se nasce e com que altura, `regra_grama` (a mesma conta no semeio e no som do passo); o que a água muda, `margem_grama`; o fim da praia, `praia`; o que cova, cratera e laje tiram de cada camada, `tiradas_grama`; o tom, `estilo_no_lugar`.
- **Moitas e clareiras** vêm de um ruído largo (`BLOCO_DENSIDADE`). Na borda do gramado os tufos encolhem e se adensam (`fatorOrla`, `ORLA_RAIO`), para a divisa ser irregular e não um degrau.
- **Na beira** o carpete se desfaz em tufos soltos ([`grama_borda`](beira.md#grama-na-beira)).
- **Altura e encosta:** o fio nasce na altura do chão desenhado, menos no fundo da cratera. A base do cartão e da cerda se deita no triângulo do chão até ~45° (`seguirEncosta`; na quina do barranco volta a ser reta), e a altura segue em pé.
  A célula rala leva pelo menos `CARTOES_FECHAM` cartões. O empurrão do vento e da passagem desconta essa subida (`paraLocalXZ`). `grama_encosta.test.ts`.
- **Textura em código** ([`grama_textura.ts`](../../web/src/grama_textura.ts)): de semente fixa e quase cinza, porque a cor vem da estação. No cartão o alfa é a distância à silhueta (`alfaDaBeira`), e a beira se mistura ao gramado. O fundo é o de toda [folhagem recortada](render.md#folhagem-recortada).
- **Luz:** a normal aponta sempre para cima, dos dois lados (com a da face, metade dos cartões sairia escura). A sombra entre lâminas é pintada (base um pouco mais escura que a ponta); a grama recebe sombra (menos a flor) e não projeta.
- **Neve** encurta e branqueia a ponta; **umidade** escurece; clareira de terra e mancha de cor são as mesmas do chão. Na borda da terra o chão vai ao verde em degradê e o pé do fio leva a cor dela (`vNaTerra`), como na trilha e na lama da beira (`aEstilo.y` negativo: só pinta, não encurta).
- **Vento:** em cartão e cerda a força é `visual.grama.vento`; de `PORTES.capim` eles só usam teto e ritmo. A flor e as plantas da beira tiram a força de [`PORTES`](clima.md#plantas-baixas-no-vento).

**O que o quadro desenha:** cada chunk em trechos, cada um com a **caixa real** das plantas em repouso (`sim/grama_caixas.ts`) mais o que o shader mexe (`FOLGA_DINAMICA`). Pré-passe, contorno do cartão, lâmina mínima e trechos estão no [desenho](render.md#folhagem-recortada).

**Conferir:** `grama.test.ts` e `grama_baldes.test.ts`; `grama_subbaldes.test.ts` prova que nada sai da caixa. **Armadilhas:**

- Movimento novo no shader da grama pede somar o teto dele em `FOLGA_DINAMICA`; senão a planta some na borda da tela. Folga fixa não cobria o cartão grande da beira. O que só existe às vezes entra como o sopro do pulo (`folgaDoSopro`), só enquanto vive.
- O carpete lê o splat uma vez por vértice fora da trilha (com fogo ou com [poça na janela](agua.md#retoques-da-água), mais uma). Leitura a mais multiplica por dezenas de milhares de instâncias.
- Sem teto por janela: com ele a mesma área tinha grama diferente conforme a janela.
- As contas de `sim/grama_estilo.ts` repetem o GLSL do chão em float32: mudar um lado só separa a lâmina da mancha do piso.

## Trilha na grama baixa

É do desenho da grama ([`grama_view.ts`](../../web/src/grama_view.ts)), com as contas de `trilha_baixa.ts`. Quem abre a grama e quanto dura está no [clima](clima.md#passagem-na-vegetação).

- Onde a pisada marca (`ABRE_TRILHA`), cerda e cartão se inclinam até `DOBRA_TRILHA`, com teto em distância (`DESLOCA_TRILHA`). A base não anda e a lâmina não encolhe: o chão continua coberto.
- As da borda deitam para fora do caminho; as do miolo, para o lado que o plantio sorteou.
- A normal acompanha a inclinação (`BRILHO_TRILHA`), e é essa luz que desenha a trilha. A que corre na direção da câmera é a mais fraca.

**Conferir:** testes `vento_camadas`, `vento_passagem` e `glsl_vento`: até onde dobra e quanto dura.

**Armadilha:** deitar demais (a lâmina parecia 3 a 4 vezes mais longa) e abrir um corredor de chão foram recusados.

## Cartões da beira

O que é pequeno e numeroso na beira é uma camada da grama, com atlas próprio. Onde cada planta nasce está na [beira](beira.md#plantas-da-beira); aqui, o desenho.

**Atlas** (`texturaBeira`): `BEIRA_COLUNAS` colunas geradas em código. A cor da instância leva a coluna, o tom e um canal livre.

| coluna | cartão |
|---|---|
| 0 e 1 | junco e ciperácea, em pé |
| 2 e 3 | nenúfar sem e com flor, deitado |
| 4 e 5 | agrião e folhas caídas, deitados |
| 6 e 7 | tufo da moita sem e com flor: miolo cheio e raminhos soltos na borda |

A cor é **pintada** na arte, ao contrário da grama, para a planta se separar do capim. No outono e no inverno puxa para a palha (`BEIRA_SECURA`), mais no alto.

**Ciperácea:** pincelada macia (`pincel`): folha e haste em curva, mais claras no meio, e a flor em leque de gotas de ponta redonda. O alfa desce em volta da silhueta (`MACIA_PX`).
De longe o alfa sobe (`CIPERACEA_LONGE`) e, do nível 3 em diante, a haste é repintada mais grossa (`CIPERACEA_HASTE_LONGE`), senão ela se parte: é o que lê metade dos cartões no PC com a câmera no alto, e um quarto no celular. Ela é verde-azulada: a cor do gramado foi recusada.

**Junco:**

- Pincelada macia, redonda e de ponta redonda (teste `junco_macio`): hastes separadas por vão (`JUNCO_VAO`), com o pé escuro (`JUNCO_PE_ESCURO`): claro, a parte sob a água lia como mancha pálida.
- O pé fica enterrado (`JUNCO_ENTERRA`), com a base inclinada pela encosta: o corte reto do cartão some no solo.
- Os molhos vizinhos pendem para o mesmo lado, o rumo da região (`rumoDoJunco`).
- **De lado** o cartão se apaga num pontilhado entre `LADO_ATE` e `LADO_DE`: de perfil ele era uma risca que desenhava um X.
- **De longe** entra o mip pintado (`mipsDaBeira`, `JUNCO_LONGE`): menos hastes, mais grossas, nos mesmos lugares. Com o mip comum as hastes cintilavam.

**O que boia** (nenúfar, agrião, folhas), no mesmo desenho macio, visto de cima e sem o pé escuro: folha de nenúfar com nervuras largas e o corte de quinas redondas, pétalas e folhinhas em gota, folha caída em arco.

- Deitado no nível da água, sem vento; sobe com a cheia. [Reage ao animal](agua.md#retoques-da-água).
- `BOIA_VIES` puxa o vértice para a câmera: a lâmina ondula e cortava a folha. Na tela ele quase não anda (centésimos de unidade na borda).
- `ALFA_BOIA` marca o cartão como leito: a refração o entorta com o fundo. As folhas de um cartão não se tocam (`BOIA_VAO`, `BOIA_RAIO_PX`).

**Moita:** um domo de tufos de folhas (`MOITA_ANEIS`), dois por cartão, como as copas: por fora presos no mundo, um para cada lado; no miolo, dois escuros de frente para a câmera. O tufo anda inteiro com vento, passagem e fogo. A da mata é a mesma, marcada no tom (`TOM_MOITA_MATA`).

**Conferir:** testes `ciperacea_macia`, `boia_macia`, `juncos_faixa`, `margem_beira_junco`, `margem_hastes_junco`, `margem_folhas_separadas`, `margem_boia_molhos` e `moita_tufos`.

**Armadilhas:**

- Escalar o alfa do junco no shader, em vez de pintar o mip, foi recusado.
- O canal livre da cor tem três usos: no junco é o segundo plano (`codificaPar`), na moita o segundo tufo e a pose dos dois, no resto é zero. O código passa de 2²³: no shader, somar 0,5 a ele erra. O cartão deitado reaproveita a malha em pé: um quadro vira o plano e o outro colapsa num ponto.
- Recusadas: moita de painéis em pé, que se destacavam, e só de tufos de frente para a câmera, que liam como bolas e pareciam girar com ela. Na neve, o canto enterrado do tufo vem para a frente pelo raio da câmera (`comTufos`): a neve lisa o cortava numa linha reta.
