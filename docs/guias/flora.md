# Flora — árvores, sub-bosque, frutos e grama

O mundo decide onde cada planta nasce por regra, sem lista de lugares: tudo sai do hash da célula de mundo e da semente. O Worker calcula o plano e os lotes; a cena só monta as malhas.

As malhas nascem na [oficina](../../tools/flora/README.md) ou, as que são regra pura, dentro do jogo. O que mora em outro guia:

| assunto | guia |
|---|---|
| cor da estação, queda da folha, neve, vento, passagem do animal, pisada | [clima](clima.md#folhagem-na-estação-e-no-tempo) |
| onde nascem junco, nenúfar, arbusto da beira e a mata ciliar; grama na beira | [beira](beira.md#plantas-da-beira) |
| pré-passe, recorte de instâncias, sombra e custo do quadro | [desenho](render.md#folhagem-recortada) |
| derrubar fruto | [criatura](criatura.md#frutos-em-destaque-e-derrubar-e3c) |
| esconder-se dos bichos | [fauna](fauna.md#volta-e-abrigo-da-microfauna) |

## Assets e copa

Arquivos: `flora_detalhada.ts`, `casca_betula.ts`, `flora_t3_bin.ts`, `world.ts`, `world_gen.ts`, `sim/natureza.ts`

[`flora_detalhada.ts`](../../web/src/flora_detalhada.ts) carrega os pacotes, monta geometrias e materiais e desenha cada chunk com uma malha instanciada por tipo.

| pacote | o que tem | baixado (gzip) |
|---|---|---|
| [`flora.json`](../../web/public/data/flora.json) | mata, tília, bétula, arvoreta, salgueiro; sub-bosque; samambaia, rocha e tronco caído de reserva | 0,87 MB (100 KB) |
| [`flora_f1.json`](../../web/public/data/flora_f1.json) | carvalho, macieira, cerejeira, castanheiro, pereira, conífera | 0,98 MB (106 KB) |
| [`flora_estilo.json`](../../web/public/data/flora_estilo.json) | samambaia, rocha e tronco caído em uso; arbustos e plantas de chão | 0,35 MB (79 KB) |
| [`flora_t3.bin`](../../web/public/data/flora_t3.bin) | copas de ramos e billboards, e o atlas | 4,4 MB (824 KB) |

- **A copa T3 é binária** ([`flora_t3_bin.ts`](../../web/src/flora_t3_bin.ts)): números em milésimos de 16 bits e os 2 canais do atlas que o shader lê (brilho e alfa), com o gzip dentro do arquivo. O navegador o abre fora da thread principal; cada malha vira números só quando é pedida.
- **Uma copa só, a T3.** O boot a espera junto da flora (`carregarFloraT3`).
- As copas `Folhas_*` de `flora.json` e `flora_f1.json` são só um **resumo** (triângulos e faixa de altura, sem vértices). É o que o plano lê para achar o encaixe da árvore; por isso o plano não depende dela. Teste `flora_asset`.
- **Geradas no jogo**, somadas ao asset em `comRaizes`: raízes do barranco, taboa, troncos e galhos caídos. A copa deitada sai da copa T3, quando é pedida.
- **Normal da copa é de esfera**, não do cartão (`aplicarCopaEsferica`): no verso ela não se inverte. Senão, metade das folhas ficaria preta.
- **Perenes** são a conífera e o azevinho: não perdem folha nem mudam de cor.
- Material novo de flora entra em `montarAquecimento`, para não compilar no meio do jogo.

**Se um arquivo falha:** quando ele não baixa, o boot avisa e espera a escolha do jogador (`floraIncompleta`; o ensaio dos testes não avisa). O que se vê sem ele:

| falha | o que se vê |
|---|---|
| `flora.json` | a mata simples de [`world_gen.ts`](../../web/src/world_gen.ts), sem apagar a vegetação da simulação |
| `flora_f1.json` | cada espécie dele vira a sua espécie-base (`BASE_DA_F1`); sem arbustos, plantas de chão nem cogumelo-ostra, que entram no mesmo passo |
| `flora_estilo.json` | samambaia, rocha e tronco caído de reserva; sem arbustos nem plantas de chão |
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
| salgueiro | só na frente da mata ciliar | ~5 u |
| carvalho, castanheiro | floresta, pouco no campo; carvalho também na margem | grande |
| macieira, cerejeira | campo, margem, pouco na floresta | média |
| pereira | margem e campo | ~4,9 u |
| conífera | na serra e na encosta da montanha | cone largo |

- **Densidade:** `DENSIDADE_ARVORE` por bioma e, para as cinco da base, `ESPECIES_POR_BIOMA`. O jogo ainda multiplica por `DENSIDADE_ARVORES_JOGO` e `DENSIDADE_SUB_BOSQUE_JOGO` ([`preparo.ts`](../../web/src/sim/mapa/preparo.ts)). A mata reduzida é um subconjunto da cheia: mudar o fator tira ou põe planta, não move.
- **Onde não nasce árvore**, em corte seco: a trilha da montanha, na largura toda; encosta acima de `ENCOSTA_MAX_ARVORE`, degrau acima de `DECLIVE_ARVORE` e, na serra, acima de `LINHA_ARVORE` (na floresta longa ela sobe com a mata: `altitudeDoClima`).
- **Na MONTANHA** ([`flora_montanha.ts`](../../web/src/sim/mapa/flora_montanha.ts)) as plantas rareiam com a altura, sem corte seco: mata do pé, bosquetes de árvore cada vez menor e torta para o mesmo lado (`tortaPeloVento`), depois só moita da serra, urze e capim. A folha larga acaba antes da árvore.
- **As seis de fruto não somam árvore:** `escolherArvoreF1` troca a espécie de uma que já ia nascer, em manchas, pelo `nicho` de `flora_especies.json`.
- **POIs** (clareira e ninho) vêm de uma grade grande de mundo; a clareira do início é fixa. Neles não nasce árvore nem sub-bosque, e nada os marca no chão. No início as plantas baixas nascem, menos em cima dela (`RAIO_NASCER`).
- **Sub-bosque** (`SUB_BOSQUE`): samambaia, planta de folha larga, rocha, tronco caído e galho, com chance e escala por célula. Samambaia e folha larga, poucas (operador). Não há na serra. Fica fora da célula de árvore, dos POIs (exceção acima), das crateras e da faixa da água (`SUB_LONGE_AGUA`).
- **Grama alta** ([`grama_alta.ts`](../../web/src/sim/mapa/grama_alta.ts)): o capim alto da beira também no campo e na mata, em **tufos** soltos e em **montes** do porte da faixa alta da beira (mesmo `CRESCE_MAX`), em grupos de até quatro. É a grama do lugar que cresce, sem instância a mais; não esconde nem dá fruto.
  - O monte aparece de cima pelo porte e pelo grupo; o tom segue o verde em volta, só um pouco mais quente (`TOM_DO_MONTE`). Quando a criatura passa, **abre para os lados e volta** com a mesma passagem do capim da beira.
- **A mata em zonas** ([`mata_zonas.ts`](../../web/src/sim/mapa/mata_zonas.ts)): `zonaEm` dá a luz que chega ao chão, e ela manda em planta, grama, passo e bicho. **Bosque** fechado com espécie dona, **borda** de fruteira, moita e capim alto, **clareira** de relva com flor e um marco (árvore velha, tronco ou pedra).
  - **Trilha de bicho:** liga as clareiras, some no capim e reaparece. É terra à mostra (`terraDaTrilha`, no atributo `trilhaChao` do chão, com o desenho da clareira de terra); o miolo não tem fio e o capim baixo da beira tomba sobre ela.
  - A densidade da grama só cai nesse miolo (operador). No bosque o capim é verde de sombra: marrom, só a folha caída (operador). No conjunto, fruto e abrigo ficam perto dos da mata sem zonas (`MATA_ZONAS.ligada = false`, só em teste).
  - **Na [floresta longa](mundo.md#campo-bacias-e-biomas)** (`NA_LONGA`) a clareira é rara e menor, e a trilha ainda liga os nós. As árvores se repartem num quadro de 8×8 células (`sorteioDaArvore`), sem vazio nem monte.
  - **As matas dela** (`MATAS`): cada trecho tem árvore dona, porte, luz e chão. No alto do morro, pinheiro com bétula; no fundo do vale, mais salgueiro, com samambaia; no resto, bétula (clara e florida), carvalho ou castanheiro. Pinheiral e salgueiral levam macieira (`fruteiras`), para a comida.
- **Raízes do barranco:** pendem da borda na parede da beira ([`raiz_malha.ts`](../../web/src/sim/raiz_malha.ts)). `ancoraDaRaiz` as prende no chão desenhado; em parede menos inclinada esticam para fora, não deitam.
- **Variantes por chunk:** `VARIANTES_POR_BLOCO` limita quantas malhas diferentes de caído e de galho cada bloco usa. O mundo usa todas; cada malha a mais num chunk é uma chamada a mais. Galho só na mata e na margem, sem sombra; cratera ganha escombros de rocha.

**Conferir:** `vegetacao_mapa.test.ts` e `flora_detalhada.test.ts` provam a regra em várias sementes; `flora_worker.test.ts`, que o Worker e a thread principal dão o mesmo plano; testes `mata_zonas`, `floresta_longa` e `floresta_longa_matas`, as zonas (⚙ › TELEPORTE › **MATA**, no meio da longa).

**Armadilhas:**

- Cada atributo tem o seu sal fixo de sorteio. Reaproveitar um sal correlaciona posição com espécie; trocar um muda todo o mundo.
- O sorteio olha só a própria célula. Regra que dependa do vizinho já plantado quebra a divisa dos chunks.
- As medidas de vento e passagem de cada forma (`FORMAS_FLORA`) são conferidas contra as malhas em `flora_vento_porte.test.ts`: malha com outra altura pede mudar as duas.

## Porte, tronco e curva

Arquivos: `sim/mapa/porte.ts`, `sim/tronco_grosso.ts`, `sim/curva_arvore.ts`

**Porte.** Cada árvore sorteia uma faixa, de muda a anciã (`FAIXAS_PORTE`, 0,6 a 1,9 vezes a altura), com pesos do bioma.

- A **idade do bosque** (`idadeDoBosque`, um ruído largo) desloca o sorteio: há bosque velho e capoeira nova.
- A largura cresce um pouco mais que a altura (`LARGURA_EXPOENTE`). Arvoreta, salgueiro, macieira, cerejeira e pereira param na faixa grande (`FAIXA_MAX`).
- Árvore maior não custa triângulo: é a mesma malha instanciada. O tronco caído segue a mesma idade e nunca é mais grosso que o tronco ancião da janela.

**Tronco.** Ao carregar, `ENGROSSA_TRONCO` engrossa o pé de algumas espécies até perto da copa. Copa, galhos altos e âncoras de fruto não mudam.

- **Pé enterrado:** a árvore desce metade da altura do pé aberto (`ENTERRA_PE`, `peDaMalha`), a partir do menor chão sob a raiz. Na encosta a raiz de cima entra no chão e a de baixo encosta nele.

**Curva da beira.** A árvore junto da água se curva para ela ([quem se curva](beira.md#plantas-da-beira)), em duas metades:

- O **tronco** sai inclinado, chega ao máximo no meio (`CURVA_SOBE`) e volta à vertical no **encaixe**, sem quebra.
- A **copa** só anda de lado com o encaixe e fica de pé. O encaixe (`encaixeDaMalha`) é o mais alto entre o fim do fuste e a base da copa.
- O vértice faz a conta com o atributo `aCurva` da instância (`GLSL_CURVA`), em casca, copa e sombra. `curvarPonto` é a mesma conta em TypeScript, para os frutos.

**Conferir:** testes `arvores_porte`, `arvore_duas_metades` (a curva e o encaixe) e `arvores_pendor_pe`.

**Armadilhas:**

- `GLSL_CURVA` e `curvarPonto` mudam juntos, senão o fruto solta do galho.
- `CURVA_FATOR` foi acertado com o operador, em ~4 a 12°: com 1,6 a árvore lia caindo; com 0,35 quase não se via. Tombar a árvore inteira, rígida, faz as folhas caírem de lado: recusado.
- `aCurva` obriga cada chunk a ter a sua geometria de tronco e copa; os vértices são os compartilhados. Soltar a do chunk não pode soltar os buffers comuns.

## Copa de ramos e billboards

Arquivos: `copa_t3_view.ts`, `malha_t3.ts`

As folhas de fora são **cartões de ramo** recortados do atlas; as de dentro, **billboards** com um tufo solto. O salgueiro ganha cortinas em camadas.

- **Uma malha só:** o billboard é marcado em `aT3` (lado e sorteio da queda), então não há chamada de desenho a mais.
- **Ordem no vértice:** o billboard abre **depois** do `project_vertex`, quando curva, vento e pêndulo já andaram o centro. O patch da copa entra depois de vento, folhagem, oclusão, curva e pêndulo; só medição, `mediump` e pré-passe vêm depois dele.
- **Ordem dos cartões** (`doTopoParaABase`, ao montar o modelo): do mais alto para o mais baixo, na tela, na sombra e na deitada. A placa que rejeita cedo o pixel escondido poupa o de baixo. Vai o cartão inteiro, não o triângulo. O [espelho](agua.md#reflexo), que olha de baixo, usa o avesso.
- **Cor:** a do vértice e da estação. O atlas é cinza (brilho e alfa) e multiplica depois da paleta e da neve; por isso o desenho da folha não some no outono. `uTomT3` acerta o tom na cena.
- **Recorte:** o alfa cresce com o mip, para a folha não afinar de longe.
- **Em massa, no modo Artístico** (`COPA_EM_MASSA`, `definirCopaEmMassa`): a luz e a cor são da copa inteira, não de cada folha. Topo claro, base escura, folha quase lisa, e o recorte pega mais folha para a silhueta fechar.
  - A normal é a de uma bola do tamanho da copa, pendendo para cima (`massaDaCopa`), ou o topo escurecia com o sol às costas. A rampa de cor é contínua: em degraus, a emenda aparecia nos cartões altos.
  - Normal e altura vão num atributo de 4 bytes (`aMassaT3`), criado quando o modo o pede; o Natural não o tem, e o programa dele é o de sempre. A sombra e o reflexo são os mesmos nos dois.
- **Queda:** cada cartão some pelo próprio sorteio misturado ao da árvore. O miolo cai primeiro e os galhos aparecem. Quando cai é do [clima](clima.md#folhagem-na-estação-e-no-tempo).
- **Sombra:** rendada, com menos ramos e maiores que na tela, no mesmo recorte ([copa simples](render.md#sombra-do-sol)). O operador recusou a forma opaca. **Cortinas do salgueiro:** têm material próprio e balançam como [pêndulo](clima.md#cortinas-do-salgueiro). O miolo não tem pêndulo: só acompanha a árvore.

**Custo hoje**, em triângulos por árvore:

| espécie | tronco | copa T3 |
|---|---|---|
| arvoreta | 246 | 388 |
| bétula | 684 | 976 |
| macieira, cerejeira, pereira | 750–816 | 1 065–1 246 |
| carvalho, castanheiro | 882 | 1 414–1 434 |
| tília | 843 | 1 571–1 579 |
| conífera | 1 533 | 1 223–1 243 |
| mata | 1 758 | 1 685 |
| salgueiro | 819 | 4 958 |

**Conferir:** `t3_folhagem.test.ts` (o jogo), `copa_com_folhas.test.ts` (copa cheia no jogo novo e as falhas de carga).

### Armadilhas da copa

- **No aparelho a mata custa pelo vértice, não pela camada:** o `discard` desliga o descarte antecipado da GPU móvel, mas recortar o cartão ao contorno da folha não poupou nada medível e soma triângulos. Transparência de verdade seria pior: ordenar e pintar todas as camadas.
- **O miolo de billboards fica:** só com os ramos a copa fica rala e mostra os galhos. Miolo opaco enche barato, mas os octógonos aparecem de perto; só billboards cruzados apagam a forma da espécie.
- **Painel grande de copa inteira, não:** corta os galhos, achata a copa, faz da cortina do salgueiro um lençol e assa luz e estação numa textura por copa.
- **Cartão grande e cheio lia como uma folha só.** Os de hoje são menores, com folhas soltas e vãos.

## Copa transparente diante do animal

Arquivos: `oclusao_view.ts`

Dados: `camera3d.json`

Um **cone** nasce no animal e abre até a câmera; a copa e o tronco dentro dele somem num pontilhado, com beira suave. É o mesmo cone em todo zoom. Na [câmera próxima](render.md#câmera-próxima), a copa diante dela some inteira.

- **Forma:** abre depressa junto dela (`furo_angulo_graus`) até `furo_raio_perto` e estreita para `furo_raio_longe` perto da câmera. A copa baixa abre o bastante e a alta não some inteira.
- Recebem o cone a copa, a casca do tronco em pé acima de `tronco_min_y` e o fruto preso ao galho. Pedra, tronco caído, galho, raiz, arbusto, sub-bosque e capim, nunca.
- O fruto usa o centro da instância e `aOclusaoFruto` (1 no galho, 0 no chão, caindo, na moita e no cogumelo). Sem isso ele flutuava na copa transparente.

**Conferir:** testes `oclusao` e `frutos_oclusao`.

**Armadilhas:**

- `tronco_min_y` é a altitude do **mundo**, não a altura sobre o chão: em terreno alto o tronco em pé some inteiro. Por isso pedra, tronco caído e galho têm um material próprio (`casca`), sem o cone.
- Disco no chão com máscara de polígonos e cilindro de corte limpo foram tentados: o primeiro saía deslocado e serrilhado, o segundo cortava reto.

## Árvores caídas

Arquivos: `sim/caidas.ts`, `sim/caidos_malha.ts`, `sim/arvore_deitada.ts`, `sim/arvore_antiga.ts`, `sim/copa_deitada.ts`, `copa_caida_view.ts`

Dados: `caidas.json`

Há dois tipos, sorteados pela célula (`caidaRecente`, `proporcao_recente`). A caída não envelhece. As que deitam dentro do rio são sempre antigas.

- **Recente** ([`arvore_deitada.ts`](../../web/src/sim/arvore_deitada.ts)): a árvore da espécie deitada, touceira (raízes de pé, com o carpete e os tufos da grama do lugar, que a clareira não tira), tronco da árvore em pé com os galhos (o fuste engrossa até o raio do contato) e copa.
  O desenho acompanha a encosta (`assenta`), menos na ponte; contato e ponte não. As raízes barram e o tronco se pula onde é baixo ([contato](criatura.md#contato-e-pulo-automático-r7)).
- **Cova** (`covaDaCaida`): malha rasa atrás da touceira, no plano do chão dali, sem grama, planta nem moita de esconder dentro (pedra fica). É só desenho: não muda relevo, água nem save. Não abre em degrau nem com a borda na água.
- **Antiga** ([`arvore_antiga.ts`](../../web/src/sim/arvore_antiga.ts)): o tronco da espécie mais perto, seco, com musgo e galhos partidos, em três formas: rolada, arrancada com raízes nuas, partida e oca. A longa, do corte de serra (`Troncos_caidos_1`), tem desenho próprio.
- **Galho caído:** haste seca com ramos, enfeite sem sombra nem contato.

**Copa deitada** ([`copa_deitada.ts`](../../web/src/sim/copa_deitada.ts)): é a copa em pé da árvore mais perto (até 8 u; sem nenhuma, a da forma do lugar), a T3 mesma, virada ao longo do tronco: guarda a abertura e achata só a altura.

- Leva metade das folhas (`COPA_DEITADA.folhas`), porque inteira lia densa.
- No salgueiro cada cordão escorre do galho, cai e pousa em curva em volta da copa, com a ponta no capim ou na água (`CORTINA_DEITADA`).
- Segue estação, neve e queda da espécie; o sorteio das folhas que ficam volta a cobrir 0–1 (`rarearCopa`), senão o outono a despia antes da árvore em pé. Não tem vento, curva, pêndulo, pré-passe nem sombra; a beira abre quando o animal passa.
- Sem copa nenhuma no asset, a caída nasce antiga.

**Para que serve** (`formasDeCaidas`; na janela, `cena.caidas()`):

- **Abrigo** (`abrigoDeCaidas`): cheio no meio da copa deitada, do tamanho da que se vê (`copaNoChao`), parcial encostado no tronco (`ENCOSTA`). A copa nua tapa metade, como em pé. Soma à copa das árvores para esconder-se.
- **Ponte** (`ponteDeCaidas`): sobre água ou vala mais funda que `VAO_PONTE`, anda-se no topo do tronco e a água não conta. Como a criatura sobe é do [contato](criatura.md#contato-e-pulo-automático-r7).
- **Comida:** cogumelo-ostra na casca; o tronco antigo é a casa dos insetos.

**Quantas:** `caidas.json` tem a chance no chão, a do rio e a **ponte como raridade**: a caída que deitaria sobre água ou vala só fica numa parte das vezes (`ponteFica`).

**Conferir:** ⚙ › TELEPORTE › LUGARES › **MATA**, entre os troncos caídos.

**Armadilhas:**

- A grama e a flora acham as recentes pela mesma regra (`lugarNoChao`, `recentesDaRegiao`): filtro posto só num lado deixa cova com grama ou buraco sem cova. O chão leva os selos de fora do chunk. A caída deita sem as crateras; se é ponte ou está na parede, decide o chão sem selo nenhum.
- Quatro contas leem a mesma forma: desenho, contato, abrigo e ponte. Mudar raio ou comprimento da malha pede mudar `RAIO_CAIDO`, `RAIZES_CAIDO` e a medida da forma.
- Copa deitada feita de cartões próprios foi recusada: não parecia a folhagem da mata. As chances são baixas porque o operador achou caídas em excesso.

## Chão da mata

Arquivos: `sim/chao_mata.ts`, `nervura_view.ts`

Por cima do sub-bosque comum entra uma **camada a mais**, só com plantas que já existem, para a mata não parecer árvores num campo.

- **Fator** (`CHAO_MATA`): 1× é o chão sem a camada, **2× é o do jogo**, 3× soma duas (só nos testes da suíte).
- **Moita de esconder** (`MOITA_MATA`): a principal da camada, pedida pelo operador. São as moitas da beira dos rios em touceiras, com clareiras entre elas, longe da água. Encostam no tronco e valem de esconderijo.
  - **Onde:** mata, borda da mata, campo e pântano; fora da serra. Na mata, touceiras de 3 a 6; no resto, de 2 a 5 e mais esparsas. Por tela (160 u²): ~8 no campo, ~11 na mata.
  - **Onde não:** nas [clareiras](#onde-cada-planta-nasce), no miolo do monte de grama alta e no fundo de cratera.
- **Plantas pequenas** (`MISTURA_EXTRA`): samambaia, folha larga, moitas que o chunk já tem, mirtilo e morango, espalhados por igual. Vão a tamanhos menores que os comuns, com a altura variando à parte (`ALTURA_EXTRA`).
- **Beira do rio** (`BEIRA_EXTRA`): moitas a mais, menores, no campo e na mata. **Flores e folhagem rasteira** (`RASTEIRA_EXTRA`): no desenho do cenário vivo, em volta do animal.
- **O que conta como mata:** para as plantas pequenas, floresta, mais margem e pântano com clima de mata (`MATA_MINIMA`); para a moita de esconder, só o clima (`mataMin`), sem olhar o bioma.

**Custo do 2× sobre o 1×**, por chunk (o teste o imprime): na flora, ~8 plantas, +4 % de triângulos e ~2 chamadas, contando a da sombra. À parte, ~20 moitas de oito cartões da grama. Beira e rasteira não entram na conta. Etapa `sub-bosque-fl1` das [etapas da GPU](medicao.md#etapas-da-gpu).

**Conferir:** TELEPORTE › LUGARES › **MATA**. `chao_mata.test.ts` prova que o 1× é idêntico ao chão sem a camada; `moita_mata.test.ts`, as touceiras.

**Samambaia, folha larga, taboa e moita de vara em grupos rígidos:** a malha traz o grupo de cada triângulo e o pivô (`aFronde`), e a [passagem](clima.md#passagem-na-vegetação) gira o grupo inteiro. Malha sem grupos leva zeros e dobra vértice a vértice.

**Nervura da folha larga** ([`nervura_view.ts`](../../web/src/nervura_view.ts)): desenho por pixel sobre a malha, sem textura. **Casca da bétula** ([`casca_betula.ts`](../../web/src/casca_betula.ts)): idem, reconhecida pela cor clara do vértice; no outono a copa dela só amarela (`folhagens`).

**Armadilhas:**

- As plantas a mais ficam **no fim** de cada grupo instanciado (`fl1`), e as moitas da mata no fim da lista: a etapa de medição as corta por aí. Outra ordem mede errado.
- A camada pode passar do teto de espécies de arbusto por chunk.
- Escolhas do operador: espalhar por igual (colônia só nas moitas de baixo), samambaia e folha larga com peso pequeno, e a fatia `livre` de `MISTURA_EXTRA`, que é o lugar da moita.

## Arbustos, plantas de chão e cogumelos

Arquivos: `sim/flora_f2.ts`, `sim/urze.ts`, `sim/face_planta.ts`, `urze_view.ts`, `sim/mapa/lugar_planta.ts`

Somam ao sub-bosque. Espécie, nicho, escala e comida estão em `flora_especies.json` (`f2` e `cogumelos`); a regra, em [`flora_f2.ts`](../../web/src/sim/flora_f2.ts).

| planta | onde | forma | comida |
|---|---|---|---|
| amora; framboesa | margem, campo; mata, serra, campo | varas em arco; eretas | fruto |
| mirtilo | serra em tapete, mata | moita baixa | fruto |
| rosa-mosqueta | campo, margem | varas em arco, altas | fruto, no galho até o inverno |
| azevinho; zimbro | mata; a serra | cone perene; moita rasteira azulada | **tóxico**; fruto, no galho pelo inverno |
| morango | campo, margem, mata | roseta rente ao chão | fruto |
| cenoura-selvagem (sem a cicuta: operador) | campo, margem | hastes com umbela | a raiz (cavar) |
| boleto; mata-moscas | perto de carvalho, castanheiro, conífera; de conífera, bétula | chapéu largo; vermelho | cogumelo; **tóxico** |
| ostra | casca do tronco caído | prateleira | cogumelo |

- **Teto por chunk:** cada bloco sorteia no máximo `MAX_F2_POR_BLOCO` espécies de moita, pelo nicho do lugar. Segura as chamadas e faz manchas.
- **Onde não nasce:** nos mesmos lugares proibidos ao [sub-bosque](#onde-cada-planta-nasce), mas a moita sobe na serra, também acima da linha de árvore.
- **O lugar escolhe a planta** (`lugar_planta.ts`, `lugares`): sombra, umidade e altura. A sorteada fora do lugar dá a vez à certa dali, no mesmo ponto; se a que sai esconde, a que entra também. Olha o clima (`mataEm`), não a árvore vizinha, que daria emenda entre chunks.
- **Colônia** (`coloniaEm`): dentro do bloco a moita só nasce onde o ruído dela passa do limiar. Fora dela há a **moita pequena** solta (`arbustoMiudoDaCelula`): espécie do mesmo bloco, menor e com metade dos frutos.
- **Cogumelos** (`tufosDeCogumelo`, `cogumelosDoCaido`): tufo em volta do tronco certo, em chão seco, fora de parede e de laje; a ostra, no flanco do caído. Nascem e murcham no lugar, só no outono e começo do inverno: seguem só o calendário (decisão do operador).
- **Urze** ([`urze.ts`](../../web/src/sim/urze.ts)): tapete baixo, em manchas, na faixa do meio da montanha, na serra e no campo alto de fora. Não dá fruto, não esconde e não barra.
  - **Forma** ([`urze_view.ts`](../../web/src/urze_view.ts)): de um pé lenhoso saem hastes arqueadas; cada uma são duas fitas em que o shader recorta agulhas e sininhos, e longe a forma fica cheia, sem cintilar. Três idades: jovem na beira da mancha, cheia, e velha aberta no miolo.
  - **Ano** (`urzeNoAno`): rosa e lilás do verão ao começo do outono, parda no inverno (com a folha bronze) e verde na primavera. Abre com o corpo, tomba no vento, molha e pega neve e fogo.
- **Na [serra](mundo.md#serra):** urzal fechado (`urzeNaSerra`), em malha sem tronco nem pé de haste, que não se veem; sob ele nasce o cartão, sem a cerda (`SOB_A_COPA`). No abrigo, moitas (`moitaDoAbrigo`), como o **zimbro**, que esconde. Bosquetes nas dobras e junto da mata (`arvoreNaSerra`).
- A **forma** (`FORMAS_F2`) escolhe o material: vento por altura e abertura na passagem. O fogo queima a moita como o sub-bosque; a de cartões, da camada da beira, encurta com o capim do lugar.

**Conferir:** `f2_arbustos.test.ts`, `lugar_planta.test.ts`, `plantio_montanha_serra.test.ts`.

## Frutos e flores das árvores

Arquivos: `sim/frutos.ts`, `frutos_view.ts`

Dados: `frutos.json`

As seis árvores de fruto, a tília (flor e semente) e os arbustos frutificam nas âncoras da malha. Derrubar, destacar e apodrecer é da [criatura](criatura.md#frutos-em-destaque-e-derrubar-e3c).

- **Fase** (`estadoDoFruto`, `estadoAgora`): pela fração do ano e pelo sorteio de cada fruto, ele é flor, verde, maduro, está no chão, podre ou não existe. Cada um tem atraso próprio, então a árvore amadurece aos poucos.
- **Lugar** (`pontosDoFruto`): cada âncora vira um cacho, levado pela curva, porte e giro da árvore. A âncora já vem da oficina na casca da copa, senão o fruto some dentro das folhas: `copa_resumo.mjs` repete `ancoraNaCasca`, e mudar a conta pede regerar o pacote.
- **No chão** cai sob o galho dele, a até `ROLA_NO_CHAO`; o que cai na água some. Fica maior e erguido (`chao_x`, `chao_sobe`), senão a grama o esconde.
- **Escala:** o fruto é exagerado de propósito; no tamanho real sumiria na tela.
- **Desenho:** uma malha instanciada por chunk, sem sombra, mais uma de boleto e mata-moscas onde há, com a mancha de contato deles; a ostra vai com os frutos. Só os visíveis são escritos, a cada 1/8 de dia de jogo; sem nenhum, não há chamada.
- O fruto no galho balança com a copa, e o da moita, com a moita (`frutoDaPlanta`): na de vara, com a vara dele, também quando o animal passa (`aHaste`); no chão fica parado.

O pico é do fim da primavera ao começo do verão: alguns milhares de frutos na janela, a 20 triângulos cada. No inverno, quase nada.

**Conferir:** em ⚙ › TEMPO E CLIMA, CLIMA pula de estação e o ACELERADOR passa o ano. `frutos_f1.test.ts` prova as quatro estações.

**Armadilhas:**

- As datas de `frutos.json` ficam dentro das estações de `flora_especies.json`; as exatas são plausíveis, não medidas.
- O fruto entra no recorte da vista com folga própria (`FOLGA_RECORTE_FRUTO`): movimento novo pede rever a folga.
- Os atributos da geometria do fruto são compartilhados: ao soltar um chunk, desligar os comuns antes.

## Grama

Arquivos: `grama_view.ts`, `grama_textura.ts`, `sim/vegetacao.ts`, `sim/grama_lote.ts`, `sim/grama_caixas.ts`, `sim/grama_estilo.ts`, `sim/mapa/grama_chunk.ts`
Arquivos: `sim/mapa/regra_grama.ts`, `sim/mapa/margem_grama.ts`, `sim/mapa/praia.ts`, `sim/mapa/tiradas_grama.ts`, `sim/mapa/repartir_grama.ts`, `sim/mapa/estilo_no_lugar.ts`

O gramado é cheio: o chão não aparece entre as lâminas. A densidade não se reduz (regra do operador).

- **Números:** densidade, altura, largura, cores por estação e vento são `visual.grama` e `visual.flores` de `superficie.json`, que é do [clima](clima.md#superfície-do-chão).
- Por cima, `chao` de `dados/estilo.json` multiplica altura e largura da lâmina e dá o tom da base, da ponta e do matiz.

| camada | o que é | por instância |
|---|---|---|
| cartões | o carpete que fecha o piso: dois quadros cruzados com pinceladas curvas | 4 triângulos |
| cerdas | lâminas de geometria em leque, a leitura 3D de perto | 12 triângulos (9 sem a lâmina mínima) |
| flores | só na primavera; fora dela o material sai do desenho | 6 triângulos |
| beira | junco, ciperácea, moita e o que boia ([abaixo](#cartões-da-beira)) | 4 triângulos |

- **Semeio:** `gramaDosChunks` calcula vários chunks numa região só, com `MARGEM_GRAMA_CHUNK` células de vizinhança, e reparte. O sorteio é por célula de mundo, então o fio nasce no mesmo lugar em qualquer janela.
- **Uma casa por pergunta:** se nasce e com que altura, `regra_grama` (a mesma conta no semeio e no som do passo); o que a água muda, `margem_grama`; o fim da praia, `praia`; o que cova, cratera e laje tiram de cada camada, `tiradas_grama`; o tom, `estilo_no_lugar`.
- **Moitas e clareiras** vêm de um ruído largo (`BLOCO_DENSIDADE`). Na borda do gramado os tufos encolhem e se adensam (`fatorOrla`, `ORLA_RAIO`), para a divisa ser irregular e não um degrau.
- **Altura e encosta:** o fio nasce na altura do chão desenhado, menos no fundo da cratera. A base do cartão e da cerda se deita no triângulo do chão até ~45° (`seguirEncosta`; na quina do barranco volta a ser reta), e a altura segue em pé.
  A célula rala leva pelo menos `CARTOES_FECHAM` cartões. O empurrão do vento e da passagem desconta essa subida (`paraLocalXZ`). `grama_encosta.test.ts`.
- **Textura em código** ([`grama_textura.ts`](../../web/src/grama_textura.ts)): sem arquivo, de semente fixa e quase cinza, porque a cor vem da estação. Verde aqui escureceria tudo. O fundo é o de toda [folhagem recortada](render.md#folhagem-recortada).
- **Luz:** a normal aponta sempre para cima, dos dois lados (com a da face, metade dos cartões sairia escura). A sombra entre lâminas é pintada (base um pouco mais escura que a ponta); a grama recebe sombra (menos a flor) e não projeta.
- **Neve** encurta e branqueia a ponta; **umidade** escurece; clareira de terra e mancha de cor são as mesmas do chão.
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

**Junco:**

- Hastes separadas por vão (`JUNCO_VAO`), com o pé escuro (`JUNCO_PE_ESCURO`): claro, a parte sob a água lia como mancha pálida.
- O pé fica enterrado (`JUNCO_ENTERRA`), com a base inclinada pela encosta: o corte reto do cartão some no solo.
- Os molhos vizinhos pendem para o mesmo lado, o rumo da região (`rumoDoJunco`).
- **De lado** o cartão se apaga num pontilhado entre `LADO_ATE` e `LADO_DE`: de perfil ele era uma risca que desenhava um X.
- **De longe** entra o mip pintado (`mipsDaBeira`, `JUNCO_LONGE`): menos hastes, mais grossas, nos mesmos lugares. Com o mip comum as hastes cintilavam.

**O que boia** (nenúfar, agrião, folhas):

- Deitado no nível da água, sem vento; sobe com a cheia. [Reage ao animal](agua.md#retoques-da-água).
- `BOIA_VIES` puxa o vértice para a câmera: a lâmina ondula e cortava a folha. Na tela ele quase não anda (centésimos de unidade na borda).
- `ALFA_BOIA` marca o cartão para a água não o refletir: não há espaço entre a folha e a lâmina. As folhas de um cartão não se tocam (`BOIA_VAO`, `BOIA_RAIO_PX`).

**Moita:** um domo de tufos de folhas (`MOITA_ANEIS`), dois por cartão, como as copas: por fora presos no mundo, um para cada lado; no miolo, dois escuros de frente para a câmera. O tufo anda inteiro com vento, passagem e fogo. A da mata é a mesma, marcada no tom (`TOM_MOITA_MATA`).

**Conferir:** `juncos_faixa.test.ts`, `beira_viva.test.ts`, `moita_tufos.test.ts`.

**Armadilhas:**

- Escalar o alfa do junco no shader, em vez de pintar o mip, foi recusado.
- O canal livre da cor tem três usos: no junco é o segundo plano (`codificaPar`), na moita o segundo tufo e a pose dos dois, no resto é zero. O código passa de 2²³: no shader, somar 0,5 a ele erra. O cartão deitado reaproveita a malha em pé: um quadro vira o plano e o outro colapsa num ponto.
- Recusadas: moita de painéis em pé, que se destacavam, e só de tufos de frente para a câmera, que liam como bolas e pareciam girar com ela. Na neve, o canto enterrado do tufo vem para a frente pelo raio da câmera (`comTufos`): a neve lisa o cortava numa linha reta.
