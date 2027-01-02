# Fauna — bichos e cenário vivo

Tudo o que se mexe sozinho além da criatura, e o [corpo de cada animal](#o-corpo-de-cada-animal), o dela também. O que falta está no [ecossistema](../conceito/ecossistema.md). São dois grupos: a [microfauna](#microfauna-e3d), que foge dela, e o [cenário vivo](#cenário-vivo-e3e).

**Nenhum bicho ataca nem é comido;** o que ela derruba ou segura [levanta e foge](golpes.md#o-bicho-que-leva-o-golpe). As regras são puras e testadas em Node; posições em metros de mundo. Lugar e sorteio saem do hash da célula: voltar acha os mesmos bichos.

## Microfauna (E3d)

Arquivos: `sim/microfauna.ts`

Dados: `microfauna.json`

Cenário com o comportamento mínimo: livre no lugar dela, fugindo ou escondida.

| bicho | onde | foge para |
|---|---|---|
| nuvem de insetos | campo, beira, mata, tronco caído antigo | não foge |
| cigarra | mata e campo | não foge |
| rato | campo e mata | a toca, um disco escuro |
| pássaro | campo, beira e mata, no chão ou na copa | voa e pousa longe, à vista |
| sapo | margem aberta | a água, onde mergulha |
| peixe | raso do lago e do rio | juncos, quase sempre perto, o vão entre pedras grandes ou o fundo do lago |

- **Susto:** só ela andando perto (`susto_m`, vezes a [notoriedade](percepcao.md#notoriedade) do animal) ou quase encostada. Parada, ou no ar, não assusta.

**Quantos são** (bloco `populacao`): células em volta dela, cada uma com no máximo uma espécie (mais a da água, onde ela chegou a um lugar seco), sorteada pelo habitat (na serra e na clareira da mata, o do campo), a estação e a noite. Nenhuma densidade é zero.

- **À vista ninguém troca de estalo** (`vista_m`, o alcance da tela), nem no cenário vivo. Na virada do dia cada célula muda no seu tempo (`virada_s`). Quem sai vai ao refúgio, à copa ou para fora da vista; a nuvem se apaga. Quem chega sai do refúgio ou vem voando.
- **Leitura aos poucos:** até `celulas_por_quadro` células novas e `leituras_por_quadro` leituras por quadro (com o [orçamento](web.md#limite-de-quadros) do ritmo), as mais perto primeiro; a busca do lugar do sapo e do peixe segue no quadro seguinte.
  Sem os rios dali, que vêm do Worker (`entorno`), o anel novo espera, aqui e no cenário vivo.

**Conferir:** ⚙ › MEDIÇÃO E TESTES › **MICROFAUNA EM VOLTA**; ⚙ › TELEPORTE › LUGARES › **CAMPO** e **MATA**. O registro traz `microfauna`, com o custo do quadro dela. Testes `microfauna.test.ts`, `peixes_sapos.test.ts` (o anel lido aos poucos) e `bichos_sem_estalo.test.ts`.

**Armadilhas:**

- Lagostim e lagartixa saíram por decisão do operador; não voltam.
- Ler o anel inteiro num quadro travava a abertura; quase todo o custo era a busca do junco. Consulta nova por célula entra no limite de leituras.

## Volta e abrigo da microfauna

Arquivos: `sim/clima_fauna.ts`

- **Volta quando é seguro** (bloco `volta`): ela longe, ou parada e escondida, sem correr nem pular. O sapo sai da água aos pulos até a margem, e o peixe volta nadando.
- **Rato e pássaro demoram a confiar:** o rato sai da toca depois de um tempo e volta a pé, em arrancadas com pausas. O pássaro espera onde pousou e volta em voos curtos; longe de casa, os dois se assustam de mais longe.
- **Ela está escondida** parada sob copa cheia, árvore caída, moita ou junco (`escondidaAgora`, em [`main.ts`](../../web/src/main.ts)).

**Clima** (bloco `clima`): cada espécie tem um fator para chuva, tempestade, vento, neve, neblina e calor. A presença é o produto deles, e cada bicho tem um limiar fixo: abaixo, se abriga. A presença anda devagar, então a saída e a volta se espalham.

- O bicho do chão vai à toca sem pressa; o pássaro voa para dentro de uma copa ou para longe; o voador desce e some na vegetação. Quem nasce no anel com clima ruim já nasce abrigado. Sapo e peixe não ligam para o clima.
- O cenário vivo usa a mesma tabela. O vagalume não voa com chuva nenhuma: o fator negativo esconde todos antes da chuva cheia.

**Conferir:** ⚙ › TEMPO E CLIMA › CLIMA. Teste `microfauna_refinada.test.ts`.

**Armadilhas:**

- A casa do pássaro é sempre a da célula: com o pouso da fuga por casa, ele nunca volta.

## Reação a pulo, vento e habilidade

Arquivos: `sim/abalo.ts`

Um **abalo** é um acontecimento num ponto, com raio por tipo (bloco `reacao`): pouso do pulo, pouso do bote, fogo, fumaça, cratera, a árvore que bate no chão, a água que ela solta [correndo](criatura.md#toque-tiro-e-bote) e o vento do bote. O `main` junta os do quadro (`abalar`) e a microfauna e o cenário vivo os leem.

- **Embaixo da árvore que cai** (`abrirCaminho`), o bicho do chão e a casa dele saem de lado, sem se ferir ([regra](arvores.md#corte-e-queda)).
- **No chão:** o bicho corre ao refúgio dele, se fica mais longe do susto que ele; senão, ao primeiro abrigo do lado de fora (`abrigoParaEsconder`); senão, para longe, à vista.
- **Fogo** queima quem fica perto do impacto ou em célula em chamas, menos o escondido, o da água e o do alto. O queimado volta: a microfauna em `volta_dias`, o cenário vivo em `volta_queimado_s`. Água e cratera só espantam.
- **Vento** leva os voadores: a nuvem se desfaz e se estica; depois do vento, fica um tempo parada, volta devagar e se junta. O pássaro levanta voo a favor dele uma vez por rajada, e só até `deriva_max_m` de casa.

**Conferir:** teste `microfauna_reage.test.ts`.

**Armadilhas:**

- A lista de abalos tem teto por quadro e se apaga no fim de `quadroDoCenario`: quem lê depois não vê nada.

## Pássaro

- **Voo em arco** (`VooAve`): sobe, atravessa e pousa, acelerando na saída e freando na chegada. O corpo aponta para onde vai: subindo bate as asas, descendo plana.
- **Pousa no seco:** com água à frente, procura mais para o lado, mais perto ou mais longe; por fim, uma copa.
- **No chão nunca fica parado:** bica, saltita ou dá uns pulinhos com batida de asa, perto do lugar dele (bloco `ave`). No poleiro não sai do lugar: vira a cabeça e, de tempos em tempos, o corpo.
- **Árvore que sai ou muda de altura** (`copasMudaram`): quem estava nela voa e passa a viver no chão, ou acompanha a copa.
- **Bicada dividida** (`BICADA`): parte o corpo inclina, parte a cabeça desce no pescoço. Só a cabeça, ela descolava do corpo.
- **Asa** (`PUNHO`, `dobraDaMao`): braço até o punho e mão até a ponta fina. Na descida a mão se estende; na subida cai e recua, e a asa encurta. Planando, fica quase reta. Abre e fecha aos poucos; fechada, a ponta fica sobre a base da cauda.
- **Espécie pelo bioma** (`AVES`): cada um tem as suas, com ventre claro, asa escura e uma mancha. No chão pousa no alto do capim, senão o capim o cobre.

**Conferir:** abrir uma cratera (o segundo toque depois do tiro) perto dos bichos. Testes `passaro_asa.test.ts`, `passaro_bicada_tamanho.test.ts`, `microfauna_refinada.test.ts` (o voo e o chão) e `relevo_editado.test.ts`.

## Peixe e sapo

Arquivos: `sim/fuga_peixe.ts`, `sim/agua_editada.ts`

**Peixe** (bloco `peixe_rio` e `raso_*`):

- **No lago** nada em volta da casa, no raso, afastado da beira visível, com um arranque de vez em quando. Pode vir em cardume. **No rio** fica parado contra a corrente forte, com a cauda na velocidade da água e o cardume em fila; no rio calmo nada como no lago.
- **Assustado,** nada pela água, sem cruzar a terra, ela nem uma queda (`QUEDA_M`), até um **esconderijo**, e só some nele: feixe de juncos (o cheio, longe dela), o vão entre duas pedras grandes (`PEDRA_QUE_ESCONDE`, `VAO_QUE_ESCONDE`) ou, só no lago, água de `FUNDO_QUE_ESCONDE` ou mais.
- **Temperamento** (`temperamentoDoPeixe`): a semente do peixe diz até onde ele vai (a maioria perto, poucos longe), quando se assusta, a demora e a velocidade. A cada susto só o alcance varia um pouco.
- **Sem esconderijo até `esconde_m`,** nada para longe, de trecho em trecho (`lerAdiante`), seja qual for o temperamento, até achar um ou sair da vista; sem saída, fica à vista. Se ela lhe corta o caminho (`cortaACaminho`), escolhe outro, até `DESVIOS_SEGUIDOS` vezes, e dispara por um lado.
- **O mapa da fuga** (`mapearFuga`) é um por célula, e outro em volta do peixe que se afastou dela, lido aos poucos quando a criatura se aproxima, com o que sobra do limite de leituras do quadro.
- **Volta** nadando para casa, com ela longe da casa e dele. Sem caminho, o que está à vista passa a morar ali e o escondido reaparece em casa. O que a regra não quer mais (a estação) foge e só sai da lista escondido ou fora da vista. Aparece aos poucos, fundo e transparente.

**Sapo:** fica na margem de lama ou cascalho, com água visível perto; sem margem aberta, na linha d'água ao lado do junco. Sem os dois, a célula não tem sapo. Dá um pulinho de vez em quando.

**Cratera e aterro** (`agua_editada.ts`):

- No trecho que eles soltam, a borda e o junco saem da água da grade, não da do mapa; o fundo da cratera conta como margem aberta. O junco que a cratera arrancou não conta: vale o próximo de pé.
- A célula perto deles guarda o desenho da água de quando foi lida. Quando ele muda, é relida, também na troca de janela.
- Rato, pássaro, nuvem e cigarra ficam onde estavam: uma poça não os tira, só a água que cobre a casa do rato e do pássaro do chão (`ALAGADO_M`), também na cheia do rio; ela baixando, eles voltam. Alcançado por ela longe de casa, o pássaro volta voando.
- O sapo vai aos pulos para o lugar novo. O peixe que fica no seco corre para a água vizinha (`aguaVizinha`) e dali se esconde; o que não tem água ao alcance se apaga deitado no chão e pode aparecer noutra água da célula. A água nova pode ganhar os dois.
- A altura do bicho também é a da lâmina da grade, e na cheia ela vale em toda margem. Com a do mapa, o peixe da cratera e o sapo da cheia ficam embaixo.
- O [cenário vivo](#cenário-vivo-e3e) relê os lugares dele pela mesma conta.

Arranque, fuga e mergulho abrem **ondas na lâmina**, na mesma ondulação do [rastro](agua.md#rastro-e-obstáculos) (`ONDA_MICRO`).

**Conferir:** ⚙ › TELEPORTE › LUGARES › **LAGO** e **RIO**, com os peixes no raso e os sapos na lama da margem. Testes `bichos_na_agua`, `peixes_sapos`, `peixes_rio`, `peixe_fuga`, `peixe_esconde`, `esquilo_peixe_acuados`, `agua_mudou_bichos` e `bichos_queda_e_cheia`.

**Armadilhas:**

- Anel desenhado por cima da água foi recusado: piscava sobre peixe que não se via.
- O avanço do arranque fica somado. Voltar a zero fazia o peixe pular para trás.
- O rio é estreito: com a folga do lago (`raso_borda_m`), nenhum rio tinha peixe.

## Desenho da microfauna

Arquivos: `microfauna_view.ts`, `bichos_forma.ts`, `sim/angulos.ts`

Quatro chamadas no máximo: pontos, formas, buracos e água.

- **Formas:** uma malha só tem todos os desenhos (`geometriaDasFormas`); a instância escolhe o dela em `aPose.x` e o resto colapsa num ponto. Pose e cor vêm por instância; patas e cauda se mexem no vértice, pelo osso (`aOsso`, `GLSL_BICHO_ANIMA`).
- **Água** (`geometriaDaAgua`): peixe em fuso com nado no vértice e a sombra borrada logo abaixo e ao lado dele, depois da lâmina. De dia é mais claro que a água; de noite, uma silhueta mais escura que a água (`PEIXE_DE_NOITE`), em qualquer lua. No ARTÍSTICO é uma silhueta lisa na [cor da água](agua.md#água-plana).
- **Tamanho de leitura** (`PISO_LEITURA`): o bicho não fica menor que um piso, fixo em qualquer altura da câmera, senão some na tela. São pontos a nuvem de insetos (de noite, clara sobre o capim) e, de longe, a cigarra.

**Conferir:** etapa `microfauna` das [etapas da GPU](medicao.md#etapas-da-gpu). Testes `bichos_forma_e_lugar.test.ts` e `esquilo_rato.test.ts`.

**Armadilhas:**

- O piso já encolheu com a câmera baixa: de longe o pássaro parecia maior que de perto. O operador escolheu o tamanho de longe.
- Forma nova soma triângulos em toda instância, porque a malha é uma só.
- O peixe leva só metade da névoa: na câmera ortográfica ela é um véu igual e apagava o dorso.

## Cenário vivo (E3e)

Arquivos: `sim/cenario_vivo.ts`, `sim/chao_lembrado.ts`, `cenario_vivo_view.ts`, `formas_cena_view.ts`, `rasteira_view.ts`, `malhas_cena.ts`

Dados: `cenario_vivo.json`

Vida só visual: nada disto alimenta. Usa o habitat e a grade da microfauna, com células e tetos próprios.

| ser | quando e onde |
|---|---|
| vagalume | noite, na beira e no raso, em enxame; nenhum no inverno |
| borboleta | dia, em grupo (`enxame`), cada uma numa flor (na virada, voa para a nova), em parte dos lugares floridos (`grupo`): juntas, são tantas quantas uma ou duas em cada um deles; nenhuma no inverno |
| libélula | dia, sobre o raso e a beira; nenhuma no inverno |
| esquilo | dia, na mata, ao pé de uma árvore |

**Esquilo:** foge de quem chega, de bicho que foge perto e de abalo. Ninguém o pega.
- Mora na árvore mais perto em que cabe (`troncoDoEsquilo`). Corre à casca e sobe colado nela até logo abaixo do 1º galho. Casca (`cascaDaArvore`) e galho (`galhoDaArvore`) são os da malha desenhada, com porte, giro e curva. Ali entra **de cabeça** num buraco que aparece e some.
- **No buraco** (`GLSL_ESQUILO`): ele para com a cabeça na beira (`paradaNoTronco`) e `toca` diz quanto passou. No vértice, o que passou da boca dobra para dentro da madeira: cabeça, corpo e, por último, cauda.
- Seguro, sai de cabeça pelo mesmo buraco, desce e volta em arrancadas com pausas. Assustado com a cauda ainda no buraco, recua para dentro. No pé do tronco se endireita antes de a cabeça tocar o chão.
- **Se a árvore sai** (`perderArvore`), ele cai até o chão e corre para outra perto, onde passa a morar. Sem outra, foge pelo seco até sair da vista. O que está dentro do buraco sai com ela.
- **Corpo** (`moverEsquilo`): corre aos saltos, com os pares de patas juntos, a espinha que estica e arqueia e a cauda esticada atrás, ondulando. Parado, a cauda volta ao S e treme de vez em quando, e ele às vezes se senta e olha.

**Manchas de flor e folhagem rasteira** (bloco `manchas`): cada bioma tem uma ou duas flores por estação. Na virada, cada célula muda no seu próprio ponto. Nada na água, que elas acompanham (`REVER_MANCHAS_S`), nem no fundo da cratera.
- **O lugar escolhe a flor** (bloco `lugar`): na sombra da mata, a de sol vira violeta ou campainha. Na montanha, onde falta grama, vira a almofada baixa da fenda, cor de musgo seco.
- **Preparo aos poucos:** células novas por até `ms_por_quadro` em cada quadro (em 30, outra volta se couber). A lista só aparece inteira. Na montanha, a grama vem do Worker (`relvaDaJanela`).
- **Dentro da grama:** o topo da flor fica numa fração da altura do capim, e algumas ficam meio escondidas. O caule vai até o chão, e a folhagem é uma roseta de folhas que sai dele, com capim em volta ou no chão nu. Balança com o [capim ao lado](clima.md#plantas-baixas-no-vento).

**O chão lido** (`sim/chao_lembrado`): só ele diz se uma leitura ainda vale. A da planta vale até a cratera, a troca de janela ou a laje que a alcança. Quem muda o chão avisa, e a rasteira se refaz `ja` (cratera) ou `aosPoucos` (janela).

**Desenho:** no máximo cinco chamadas, sem sombra: pontos, vagalumes, formas (esquilo, buraco e corpos, em `formas_cena_view`), asas e rasteira (`rasteira_view`, com a conta do pé e do topo e o shader).
O laço dos seres é um só, em `cenario_vivo_view`: a ordem deles dá a vaga, e ali saem o voo, o pisca e as asas.

- **Vagalume** é um disco de borda suave de tamanho fixo na tela: em tamanho de mundo sumia na câmera alta.
- **Borboleta e libélula** têm quase o tamanho real e se destacam por cor e brilho leve. As asas leem um atlas com borda, mancha e nervura (`pixelsAtlasAsas`).
- **Flor de perto** é um cartão deitado com cinco pétalas e o miolo da espécie; de longe, um ponto.

**Conferir:** ⚙ › TELEPORTE › LUGARES › **CAMPO** e **MATA**, de dia; MOMENTOS › **NOITE COM VAGALUMES**, as [três luas](clima.md#céu-e-luz) e **PRIMAVERA FLORIDA**; etapa da GPU `cenario-vivo`.
Testes `cenario_vivo`, `flores_no_lugar`, `borboletas`, `esquilo_corrida`, `esquilo_casca`, `esquilo_peixe_acuados` e `chao_lembrado`.

**Armadilhas:**

- Inseto grande demais foi recusado pelo operador: destaque é cor, não tamanho.
- O esquilo já subiu a uma altura fixa e saía pelo topo da árvore baixa. O limite é o galho da árvore.
- O raio do contato (`raioDoTroncoEmPe`) é bem maior que o tronco desenhado: por ele, o esquilo subia no ar.
- Quem muda a lista de árvores avisa (`troncosMudaram`): sem isso o esquilo sobe na que a cratera tirou.


## O corpo de cada animal

Arquivos: `corpos/ator.ts`, `corpos/atores.ts`, `corpos/ator_lobo.ts`, `corpos/ator_forma.ts`, `pose_deitar.ts`, `sim/animal.ts`

Dados: `corpos.json`

Um corpo só serve ao jogador e, adiante, à fauna; de que animal ele é (`Corpo.animal`) está nos dados: a bola de pelo (na tela, **Anuaf**), o lobo, a cobra, a garça e o bisão. Contato, câmera, toque, água, grama, som e silhueta leem o corpo de agora, e nenhum pergunta qual é.

- **Trote** (`trote`): a velocidade sem correr, em partes da do lobo. A bola e o bisão andam mais devagar e correm igual.
- **Peso:** `vira` diz com que pressa ele muda de rumo (o bisão faz [arco e tem inércia](peso.md)), e `pulo`, quanto o dele é mais baixo e mais curto, em partes do do lobo, e a [pausa](criatura.md#toque-tiro-e-bote) dele (`pausa_s`), se não for a de todos.
  - Com `so_andando`, os dois toques só o fazem pular em movimento: parado, não fazem nada (operador).
  - O porte maior perde o pé mais fundo e se atrasa menos na mesma água: é o que o firma no rio, que não empurra ninguém.
- **Medidas** (`medidasDe`): o porte, a altura, o ponto que a câmera segue, o que o dedo toca, a que largura o mato abre (`abre`, também a força da pisada) e quanto a neve o ergue (`sobre_neve`: a bola e a cobra andam por cima). O que ele alcança com a boca fica em `corpos`, de `interagir.json`.
- **Por onde passa:** `contato` muda os limites dele contra tronco, pedra e degrau; com `sob_tronco`, o tronco caído não barra; com `voo`, ele [voa baixo](#voo-baixo).
- **Desenho** (`Ator`): recebe o que o corpo fez no quadro (`Movimento`) e devolve o que pousou no chão; diz também o passo que soa, os pés e o ventre na água, e toma a cor do pelo. `criatura.ator()` é o de agora.
- **Dormir** (`criatura.dormir`, só no [menu](mundo.md#menu-inicial)): cada um tem a pose `dormir`, e o lobo, a `PoseDeDeitar`, sobre o clipe parado. O mato em volta abre mais (`noMato`), e nada marca o chão.
- **Animal novo:** um bloco em `corpos.json`, o alcance em `interagir.json`, a forma e a linha em `ATORES`. O compilador cobra os que faltarem.
- **Trocar** (`Corpo.vestir`): na hora, também andando e no ar, no mesmo lugar e no mesmo embalo; só o que ele fazia com a boca se perde. Todos os desenhos nascem na abertura e ficam escondidos, e o que volta recomeça parado (`recomecar`).
  - O corpo maior que surge encostado numa coisa, ou entre duas, sai dali; cercado de perto por três, pode só sair pulando.
- **O que a bola não faz,** pelos dados: sem `no_alto`, não pega a fruta do alto; sem pés (`pes`), a água se abre em volta do corpo inteiro e a marca na lama é uma cova redonda.
- **O bisão** alcança do chão até a altura da cabeça dele, sem `no_alto`. O capim ainda não se come.
- **Nem a cobra e a garça:** sem `no_alto` e sem pés na água, comem só o que o bico ou a boca alcança do chão, e a água se abre em volta do corpo inteiro.

**Conferir:** ⚙ › MEDIÇÃO E TESTES › **ANIMAL**; testes `animal`, `trocar_animal` e `sistema_criatura`.

## Corpos em formas simples

Arquivos: `corpos/molde.ts`, `corpos/pelo.ts`, `corpos/pose.ts`, `corpos/forma.ts`, `corpos/crescer.ts`, `corpos/corpo_animal.ts`, `corpos/bola.ts`, `corpos/garca.ts`, `corpos/asa.ts`, `corpos/bisao.ts`

Cada `CorpoAnimal` é uma malha só com juntas: uma chamada na tela e uma na sombra, contra quatro do lobo. Só o bisão, todo de pelo, passa dele em triângulos: 3,7 mil, quase o dobro.

- **Forma:** as juntas, o molde e as poses de um animal, num arquivo. O `AtorDeForma` escolhe a pose pelo que o corpo faz e passa de uma a outra aos poucos.
- **A fase da marcha é a distância andada** sobre a `passada_m`: o que toca o chão não desliza. Devagar, o passo encurta (`ciclo_s`) em vez de flutuar. Quem tem quatro patas as [prende onde pousaram](peso.md#patas).
- **A forma da bola** (`torta`, `mechas`): bochechas e garupa largas, calombos e mechas grandes no pelo miúdo, para não ler como esfera. Parada, a `base` achata a barriga. Anda e trota aos pulos (carga, salto, pouso), e só na corrida rola (`so_na_corrida`; operador), até o embalo dela acabar.
- **Pernas** (`Forma.pernas`): a pose diz onde o pé pousa, e a coxa e a canela dobram até ele. Com `pisa`, cada pé marca a lama na sua vez.
- **A garça:** o pescoço é uma fila de gomos curtos numa curva só, sem quina; a asa tem três segmentos e dobra em Z junto ao corpo.
- **Remo da garça:** na água funda, só a canela rema, uma de cada vez (`remo`, `remada`; operador), com a coxa deitada para trás sob as penas: o pé aberto empurra para trás; fechado, volta. O ritmo é o da distância; parada, remam de leve, e o corpo só balança com a água.
- **O bisão:** a corcova, a cabeça enorme e baixa e a manta de pelo da frente fazem a silhueta.
  - Andando, a perna da frente vai quase reta, e é o corpo que passa por cima dela (operador). Correndo, a cabeça não passa do dorso.
  - **De quatro patas** (`Forma.quatro`): cada pata acha o chão que tem embaixo (`noChaoDelas`), e em cima do tronco elas vão quase em linha. Ele abre o mato ao longo do corpo e mostra os pés e a barriga à água.
  - O ponto do jogo fica atrás do peito (`recuo_m`), e o corpo se deita no plano das patas dele (`apoios_m`).
  - Pastando e no pouso as patas se afastam e se firmam (`FIRMES`). Dormindo, ele fecha os olhos.
- **Pelo** (`pelo.ts`): `pelagem` cobre um `Couro` (onde a pele está) de tufos. O `tufo` recebe luz como a superfície sob ele, e por isso centenas deles leem como pelagem macia.
- **A sombra** sai das faces viradas para o sol (`shadowSide`): das de trás, a folga do mapa a apagaria junto ao corpo, e ele pareceria no ar.
- **Peles** (`peles`, uma cor por parte do molde): `albino` é o jogador: branco de verdade, só com olhos, focinho e orelha marcados. `pelo(neve, noite)` é o mesmo do lobo.

**Conferir:** testes `corpos_dos_animais` e `bisao`.

## Voo baixo

Arquivos: `sim/voo.ts`, `sim/chao_medio.ts`

A garça voa como quem anda (regra do operador), pelos dados (`medidas.voo`): o caminho é o mesmo do chão, a altitude é dela, e `Corpo.foraDoChao` diz a todos que nada do chão a toca, no pulo ou no voo.

- **Nunca parada no ar** (regra do operador): sem caminho nem direção, ela segue em frente, até onde cabe (`_irPousar`), e pousa; na água funda, boia. Atira sem parar, e diante do que a barra desvia ou pousa. Presa num canto sem saída, volta por onde veio (`_recuar`).
- **Quando voa:** o caminho de até `curto_m` ela anda; o mais longo, voa, depois de uma corridinha. Com joystick ou teclado, anda `curto_direto_m`, um pouco menos, e voa, também devagar; solta, pousa sozinha. O caminho que o dedo redesenha no ar a mantém voando atrás dele.
- **Decola** (`impulso`, `ATIRA`): no fim da corridinha se agacha por 0,15 s, sem parar de andar, e se joga para cima e para a frente, com as pernas indo direto para trás.
- **A altitude é dela** (regra do operador; `Voo.altitude`, no mundo, não sobre o chão): vale, barranco e margem que descem não a baixam nem a desviam. Só três coisas mudam a altura: o planeio, o fim do caminho e o relevo que sobe até ela.
- **Sobe e plana** (`cruza_m`): bate as asas até a altura normal, plana até a mínima sobre o que há embaixo e repete. O planeio comprido, sobre um vale, desce aos poucos mais depressa.
- **Segurar a corrida a faz subir** (`teto_m`; regra do operador), em todo controle: ela bate as asas até o teto, acima da maioria das árvores, e fica nele. Solta, plana de volta à altura normal. Do chão, decola e já sobe.
- **Dois toques no ar são o rasante** (`rasante`; regra do operador): de asas coladas ao corpo, em flecha, ela cai cada vez mais depressa, abre-as perto do chão, plana rente a ele por `rente_s`, com o bico ao alcance do que está nele (`S_RENTE`), e sobe em curva à altura normal, sem pousar.
  - **Do voo comum** ele abre com uma batida forte no toque (`golpe_s`): a velocidade nasce quando as asas descem, e passa em 1 s na volta. **Asas fechadas, só na queda** (regra do operador): a altura que falta as abre (`Voo.fecha`), e no mais baixo, também em curva, ela já plana.
  - **Rente** (`Relevo.rente`), ela acompanha vala, ladeira, margem e água, abre o mato e passa um palmo acima da pedra e do tronco baixos. Começa a subir antes do que é íngreme. Sobre a copa que está logo ali, ou o paredão, só desce depois dela; a árvore mais longe, contorna.
  - Em curso não recomeça, e depois há uma pausa (`pausa_s`). Com a corrida segurada ele vence, e ela torna a subir. Não há rasante ao decolar, no pouso do fim de um caminho nem sem caminho até ele; do que acaba junto do fim, ela pousa direto. **Solta no ar, ele pousa** (`pousaCaindo`; pedido do operador): ao soltar o controle ou com o pouso já em curso, a queda a leva ao chão, sem batida nem volta, bem antes do pouso comum; solta no meio dela, também. Retomado o controle, ele volta a ser o comum. Onde não cabe, segue rente até caber. A pega (por fazer) lerá `Corpo.aoAlcanceDoChao` e `Ator.boca`.
- **O que sobe ela vê antes** (`_relevoAdiante`): bate as asas a tempo e passa com a altura mínima, sem tranco; diante do muito íngreme, encurta o passo (`lenta`). Encosta, neve e mato não a atrasam.
- **Curva:** o raio cresce com a velocidade (`curva_s`), e nela ela plana e se inclina para dentro, também correndo. Aperta se o ponto a que vai cai dentro da curva ou se não há passagem. Perto do chão ela se inclina menos, ou ergue as asas, só o que a ponta pede (`pontasLivres`).
- **Pouso:** uma rampa de `pouso_s` da velocidade em que vem. Ela freia, toca antes do fim e anda o resto. Onde não cabe, passa rente até caber. O vento forte e a troca de animal no ar também pousam assim.
- **O teto** (regra do operador) conta do chão médio da região (`chaoMedio`, raio `REGIAO_M`), que vala e barranco quase não movem. Acima dele ela só desce, suave. Mais que ele vale a folga do que vem à frente: ao pé do paredão, a média já conta o alto dele, e correndo ela passa o de até uns 13 m.
- **Mergulho:** alta e perto do fim do caminho, recolhe as asas, desce na diagonal (`DIAGONAL`) e freia junto ao chão. Com pouco caminho, mais fechado e mais devagar, sem parar; se o fim está quase embaixo dela, passa dele e pousa adiante.
- **Por cima do quê:** de tudo o que desce, da água, e do que sobe até `teto_m` acima do chão do último voo normal (`alcancaAte`): a margem de lá do vale conta como a de cá. Da árvore, só já acima da copa (`Colisor.copa`); a mais alta ela contorna, e o paredão a barra.
- **A vista** (`chaoParaAVista`) segue o chão embaixo dela aos poucos, e acima da altura normal sobe e desce com ela. A laje da montanha, que a simulação não conhece, a ergue aos poucos desde antes da beira (`lajeNoVoo`).
- **No alto ela cresce só na imagem** (operador; `crescerNaTela`), pela altura sobre a região (`alturaNaVista`), que morro e vala não mexem: sombra, contato e alcance são os do tamanho de verdade; o toque nela vale o que [se vê](camera.md#câmera).
- **A pose** (`voo`, em `corpos/garca.ts`) é contínua: força da batida, freio, pernas, inclinação, subida e asa recolhida, a meio no mergulho (`CAINDO`) e toda no rasante (`FLECHA`). O corpo sobe quando a asa desce. O molde descansa de peito erguido: o voo o deita, e a asa desfaz o mesmo giro.

**Conferir:** testes `garca`, `garca_altitude`, `garca_rasante`, `garca_pouso_rasante` e `garca_na_vista`.

## Corpo comprido

Arquivos: `sim/fio.ts`, `corpos/ator_fio.ts`, `corpos/cobra.ts`

A cobra é desenhada pelo `AtorDeFio`, sem poses por momento: o ponto do jogo é a cabeça, e o resto do corpo passa por onde ela passou. Ela tem uns 5 m, fina para o comprimento (regra do operador).

- **O fio** (`Fio`) guarda o caminho da cabeça e, uma vez por ponto, a altura do chão dali e do lugar para onde a onda o leva (`chaoEm`): o corpo assenta na ladeira e no degrau. De costas, ele volta pelo próprio caminho.
- **A onda do deslizar fica no chão.** O corpo corre por ela, e nada escorrega de lado; parada, ela fica deitada como parou, e só a cabeça se ergue, olha em volta e mostra a língua. Correndo, a onda é mais estreita e mais longa.
- **Na fresta** a onda se estreita até o que a folga deixa (`Corpo.folga`).
- **No pulo**, na queda da cachoeira e no salto entre pedras o corpo segue o arco da cabeça, e o que ficou no ar cai sozinho (`Movimento.ar`).
- **Por baixo do tronco caído** ela passa reto, sem pular. Sobre o tronco-ponte, anda em cima, como os outros.
- **A cabeça** é a de uma jiboia (operador): larga atrás, focinho largo e rombudo, cheia e redonda em toda volta (`cheio`). O focinho é pálido, não rosa; a linha escura da boca e a pálpebra dão o rosto.
  - Só um pouco mais larga que o corpo (`CABECA`; operador), com a nuca sem degrau para o pescoço. Comendo do chão, quem abre é o crânio: o queixo não entra nele.
- **Na água** ela é mais rápida do que em terra, e do que qualquer outro (operador; `nado`), também correndo. O V atrás dela balança de leve com a cabeça (`balanco`).
- **No capim alto ela some:** o mato se abre estreito, em pontos presos ao chão ao longo do corpo, e só se fecha quando a cauda sai (`deitado`, na [passagem](clima.md#passagem-na-vegetação)).

**Limite:** o apoio que muda sob a cobra parada (a cratera, a água em que ela para de correr) só leva o corpo quando ela anda.

**Conferir:** testes `fio` e `cobra`.
