# Fauna — bichos, cenário vivo, caçadores e presa

Tudo o que se mexe sozinho além da criatura. O que falta está no [ecossistema](../conceito/ecossistema.md). O que ela faz com os bichos (marcar, atirar, morder, digerir) está na [criatura](criatura.md).

| grupo | alimenta? | ataca? | sem a sobrevivência |
|---|---|---|---|
| [microfauna](#comida-mínima-e-microfauna-e3d) | sim | não | existe, foge, não é comida |
| [cenário vivo](#cenário-vivo-e3e) | não | não | igual |
| [caçadores](#caçadores-e4b-1) | não | sim | não existem |
| [presa](#presa-e-fogo-e4) | sim | não | não existe |

As regras são puras e testadas em Node; posições em metros de mundo. Na microfauna e no cenário vivo, lugar e sorteio saem do hash da célula: voltar acha os mesmos bichos. Caçador e presa são sorteados em volta dela e não ficam guardados.

## Comida mínima e microfauna (E3d)

Arquivos: `sim/microfauna.ts`, `sim/mapa/platos_montanha.ts`

Dados: `microfauna.json`

**Comida é abundante e só varia de qualidade:** quanto mais comum, mais fraca (regra do operador). A `escada` diz o quanto cada item repõe, da grama à presa. A microfauna é cenário com o comportamento mínimo: livre no lugar dela, fugindo ou escondida.

| bicho | onde | como se pega | foge para |
|---|---|---|---|
| nuvem de insetos | campo, beira, mata, tronco caído antigo | passando | não foge |
| cigarra | mata e campo | passando | não foge |
| rato | campo e mata | bote ou corrida | a toca, um disco escuro |
| pássaro | campo, beira e mata, no chão ou na copa | bote ou corrida | voa e pousa longe, à vista |
| sapo | margem aberta | bote ou corrida | a água, onde mergulha |
| peixe | raso do lago e do rio | bote ou corrida | juncos, quase sempre perto, o vão entre pedras grandes ou o fundo do lago |

- **Susto:** só ela andando perto (`susto_m`) ou quase encostada. Parada, ou no ar, não assusta. A caminhada não pega ninguém que foge; nadando, nada se pega.
- **Pássaro no alto:** só se pega o que está ao alcance do pulo dela na fase (`alcance_corpo_m` soma o corpo). Na copa ou no alto do voo, nem o bote nem a mira o alcançam; saindo do chão ou pousando, sim.
- **Mira do bote:** sem marca, ele mira o bicho mais perto num cone à frente, onde ele vai estar no pouso (`mira_cone_graus`).
- **Quem come:** inseto e cigarra, só com fome; o que foge é comido mesmo com ela saciada. Os dois só se a [dieta](criatura.md#comer-beber-dormir-e-afinidade-e3b) come bicho.

**Quantos são** (bloco `populacao`): células em volta dela, cada uma com no máximo uma espécie, sorteada pelo habitat (na serra, na clareira da mata e nos platôs da montanha, o do campo), a estação e a noite. Nenhuma densidade é zero. O comido volta depois de um dia de jogo.

- **Platô da trilha da montanha** (`jardimEm`): a altura diz as flores, a moita, a urze e a parte de cada bicho (`andares`). Embaixo, campina com cigarra e inseto; no meio, urzal com rato; no alto, almofadas com pássaro. No eixo da trilha, quase nenhuma (`moitasNoPlato`).
  **Conferir:** ⚙ › TELEPORTE › **MONTANHA**, NO PLATÔ; teste `r49_platos`.
- **À vista ninguém troca de estalo** (`vista_m`, o alcance da tela), nem no cenário vivo. Na virada do dia cada célula muda no seu tempo (`virada_s`). Quem sai vai ao refúgio, à copa ou para fora da vista; a nuvem se apaga. Quem chega sai do refúgio ou vem voando.
- **Leitura aos poucos:** até `celulas_por_quadro` células novas e `leituras_por_quadro` leituras por quadro, as mais perto primeiro; a busca do lugar do sapo e do peixe segue no quadro seguinte. Sem os rios dali, que vêm do Worker (`entorno`), o anel novo espera, aqui e no cenário vivo.

**Conferir:** ⚙ › SOBREVIVÊNCIA › **MICROFAUNA EM VOLTA**; ⚙ › TELEPORTE › LUGARES › **CAMPO** e **MATA**. O registro traz `microfauna`, com o custo da leitura. Testes `e3d_microfauna.test.ts` e `cb3_bichos.test.ts`.

**Armadilhas:**

- Lagostim e lagartixa saíram por decisão do operador; não voltam.
- Ler o anel inteiro num quadro travava a abertura; quase todo o custo era a busca do junco. Consulta nova por célula entra no limite de leituras.

## Volta e abrigo da microfauna

Arquivos: `sim/clima_fauna.ts`

- **Volta quando é seguro** (bloco `volta`): ela longe, ou parada e escondida, sem correr nem pular. Sapo e peixe reaparecem em casa.
- **Rato e pássaro demoram a confiar:** o rato sai da toca depois de um tempo e volta a pé, em arrancadas com pausas. O pássaro espera onde pousou e volta em voos curtos; longe de casa, os dois se assustam de mais longe.
- **Ela está escondida** parada sob copa cheia, árvore caída, moita ou junco (`escondidaAgora`, em [`main.ts`](../../web/src/main.ts)).

**Clima** (bloco `clima`): cada espécie tem um fator para chuva, tempestade, vento, neve, neblina e calor. A presença é o produto deles, e cada bicho tem um limiar fixo: abaixo, se abriga. A presença anda devagar, então a saída e a volta se espalham.

- O bicho do chão vai à toca sem pressa; o pássaro voa para dentro de uma copa ou para longe; o voador desce e some na vegetação. Quem nasce no anel com clima ruim já nasce abrigado. Sapo e peixe não ligam para o clima.
- O cenário vivo usa a mesma tabela. O vagalume não voa com chuva nenhuma: o fator negativo esconde todos antes da chuva cheia.

**Conferir:** ⚙ › TEMPO E CLIMA › CLIMA. Teste `r18c_microfauna_refinada.test.ts`.

**Armadilhas:**

- A casa é sempre a da célula: com o pouso da fuga por casa, o pássaro nunca volta.

## Reação a pulo, vento e habilidade

Arquivos: `sim/abalo.ts`

Um **abalo** é um acontecimento num ponto, com raio por tipo (bloco `reacao`): pouso do pulo, pouso do bote, fogo, água, cratera e vento. O `main` junta os do quadro (`abalar`) e a microfauna e o cenário vivo os leem.

- **No chão:** o bicho corre ao refúgio dele, se fica mais longe do susto que ele; senão, ao primeiro abrigo do lado de fora (`abrigoParaEsconder`); senão, para longe, à vista.
- **Em cheio vira comida:** o pulo ou o bote em cima do bicho do chão o pega.
- **Fogo** queima quem fica perto do impacto ou em célula em chamas, menos o escondido, o da água e o do alto. O queimado não alimenta e volta: a microfauna como o comido, o cenário vivo em `volta_queimado_s`. Água e cratera só espantam.
- **Vento** leva os voadores: a nuvem se desfaz e se estica; depois do vento, fica um tempo parada, volta devagar e se junta. O pássaro levanta voo a favor dele uma vez por rajada, e só até `deriva_max_m` de casa.

**Conferir:** teste `r18_microfauna_reage.test.ts`.

**Armadilhas:**

- A lista de abalos tem teto por quadro e se apaga no fim de `quadroDoCenario`: quem lê depois não vê nada.

## Pássaro

- **Voo em arco** (`VooAve`): sobe, atravessa e pousa, acelerando na saída e freando na chegada. O corpo aponta para onde vai: subindo bate as asas, descendo plana.
- **Pousa no seco:** com água à frente, procura mais para o lado, mais perto ou mais longe; por fim, uma copa.
- **No chão nunca fica parado:** bica, saltita ou dá uns pulinhos com batida de asa, perto do lugar dele (bloco `ave`). No poleiro, só vira a cabeça.
- **Árvore que sai ou muda de altura** (`copasMudaram`): quem estava nela voa e passa a viver no chão, ou acompanha a copa.
- **Bicada dividida** (`BICADA`): parte o corpo inclina, parte a cabeça desce no pescoço. Só a cabeça, ela descolava do corpo.
- **Asa** (`PUNHO`, `dobraDaMao`): braço até o punho e mão até a ponta fina. Na descida a mão se estende; na subida cai e recua, e a asa encurta. Planando, fica quase reta. Abre e fecha aos poucos; fechada, a ponta fica sobre a base da cauda.
- **Espécie pelo bioma** (`AVES`): cada um tem as suas, com ventre claro, asa escura e uma mancha. No chão pousa no alto do capim, senão o capim o cobre.

**Conferir:** com a CRATERA ligada em ⚙ › CONTROLE E CÂMERA, abrir uma perto dos bichos. Testes `r28_asa.test.ts`, `r18d_bicada_tamanho.test.ts` e `b72_relevo_editado.test.ts`.

## Peixe e sapo

Arquivos: `sim/fuga_peixe.ts`, `sim/agua_editada.ts`

**Peixe** (bloco `peixe_rio` e `raso_*`):

- **No lago** nada em volta da casa, no raso, afastado da beira visível, com um arranque de vez em quando. Pode vir em cardume. **No rio** fica parado contra a corrente forte, com a cauda na velocidade da água e o cardume em fila; no rio calmo nada como no lago.
- **Assustado,** nada pela água, sem cruzar a terra, ela nem uma queda (`QUEDA_M`), até um **esconderijo**, e só some nele: feixe de juncos (o cheio, longe dela), o vão entre duas pedras grandes (`PEDRA_QUE_ESCONDE`, `VAO_QUE_ESCONDE`) ou, só no lago, água de `FUNDO_QUE_ESCONDE` ou mais.
- **Temperamento** (`temperamentoDoPeixe`): a semente do peixe diz até onde ele vai (a maioria perto, poucos longe), quando se assusta, a demora e a velocidade. A cada susto só o alcance varia um pouco.
- **Sem esconderijo até `esconde_m`,** nada para longe, de trecho em trecho (`lerAdiante`), seja qual for o temperamento, até achar um ou sair da vista; sem saída, fica à vista. Se ela lhe corta o caminho (`cortaACaminho`), escolhe outro, até `DESVIOS_SEGUIDOS` vezes, e dispara por um lado.
- **O mapa da fuga** (`mapearFuga`) é um por célula, lido aos poucos quando ela se aproxima, com o que sobra do limite de leituras do quadro.
- **Volta** nadando para casa, com ela longe da casa e dele. Sem caminho, o que está à vista passa a morar ali e o escondido reaparece em casa. O que a regra não quer mais (a estação) foge e só sai da lista escondido ou fora da vista. Aparece aos poucos, fundo e transparente. O pego some na hora.

**Sapo:** fica na margem de lama ou cascalho, com água visível perto; sem margem aberta, na linha d'água ao lado do junco. Sem os dois, a célula não tem sapo. Dá um pulinho de vez em quando.

**Cratera e aterro** (`agua_editada.ts`):

- No trecho que eles soltam, a borda, o junco e a margem aberta saem da água da grade, não da do mapa. O junco que a cratera arrancou não conta: vale o próximo de pé.
- A célula perto deles guarda o desenho da água de quando foi lida. Quando ele muda, é relida, também na troca de janela.
- Rato, pássaro, nuvem e cigarra ficam onde estavam: uma poça não os tira, só a água que cobre a casa do rato e do pássaro do chão (`ALAGADO_M`), também na cheia do rio; ela baixando, eles voltam. Alcançado por ela longe de casa, o pássaro volta voando.
- O sapo vai aos pulos para o lugar novo. O peixe que fica no seco corre para a água vizinha (`aguaVizinha`) e dali se esconde; o que não tem água ao alcance se apaga deitado no chão e pode aparecer noutra água da célula. A água nova pode ganhar os dois.
- A altura do bicho também é a da lâmina da grade, e na cheia ela vale em toda margem. Com a do mapa, o peixe da cratera e o sapo da cheia ficam embaixo.
- O [cenário vivo](#cenário-vivo-e3e) relê os lugares dele pela mesma conta.

Arranque, fuga e mergulho abrem **ondas na lâmina**, na mesma ondulação do [rastro](agua.md#rastro-e-obstáculos) (`ONDA_MICRO`).

**Conferir:** ⚙ › TELEPORTE › LUGARES › **LAGO** e **RIO**, com os peixes no raso e os sapos na lama da margem. Testes `b51_agua_micro`, `b51c_peixes_sapos`, `b51d_peixes_rio`, `r25_fuga_peixe`, `bg2_peixe_esconde`, `cb6_bichos`, `b63_agua_mudou` e `b120_bichos`.

**Armadilhas:**

- Anel desenhado por cima da água foi recusado: piscava sobre peixe que não se via.
- O avanço do arranque fica somado. Voltar a zero fazia o peixe pular para trás.
- O rio é estreito: com a folga do lago (`raso_borda_m`), nenhum rio tinha peixe.

## Desenho da microfauna

Arquivos: `microfauna_view.ts`, `bichos_forma.ts`

Quatro chamadas no máximo: pontos, formas, buracos e água.

- **Formas:** uma malha só tem todos os desenhos (`geometriaDasFormas`); a instância escolhe o dela em `aPose.x` e o resto colapsa num ponto. Pose e cor vêm por instância; patas e cauda se mexem no vértice, pelo osso (`aOsso`, `GLSL_BICHO_ANIMA`).
- **Água** (`geometriaDaAgua`): peixe em fuso com nado no vértice e a sombra borrada no leito, depois da lâmina. De noite ele é uma silhueta mais escura que a água (`PEIXE_DE_NOITE`), em qualquer lua. No ARTÍSTICO é uma silhueta lisa na [cor da água](agua.md#água-plana).
- **Tamanho de leitura** (`PISO_LEITURA`): o bicho não fica menor que um piso, fixo em qualquer altura da câmera, senão some na tela. São pontos a nuvem de insetos (de noite, clara sobre o capim) e, de longe, a cigarra.

**Conferir:** etapa `microfauna` das [etapas da GPU](medicao.md#etapas-da-gpu). Testes `b51b_r18b_bichos.test.ts` e `r18e_esquilo_rato.test.ts`.

**Armadilhas:**

- O piso já encolheu com a câmera baixa: de longe o pássaro parecia maior que de perto. O operador escolheu o tamanho de longe.
- Forma nova soma triângulos em toda instância, porque a malha é uma só.
- O peixe leva só metade da névoa: na câmera ortográfica ela é um véu igual e apagava o dorso.

## Cenário vivo (E3e)

Arquivos: `sim/cenario_vivo.ts`, `cenario_vivo_view.ts`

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
- **O lugar escolhe a flor** (bloco `lugar`): na sombra da mata, a de sol vira violeta ou campainha. Na montanha, onde falta grama, vira a almofada baixa da fenda, cor de musgo seco; nos platôs, as flores são as do andar (`campina`, `urzal`, `almofada`).
- **Preparo aos poucos:** células novas por até `ms_por_quadro` em cada quadro. O chão de cada planta (`PREPARO_PLANTAS`) vale até a cratera (`chaoMudou`), a troca de janela ou a laje (`janelaMudou`) que a alcança. A lista só aparece inteira. Na montanha, a grama vem do Worker (`relvaDaJanela`).
- **Dentro da grama:** o topo da flor fica numa fração da altura do capim, e algumas ficam meio escondidas. O caule vai até o chão, e a folhagem é uma roseta de folhas que sai dele, com capim em volta ou no chão nu. Balança com o [capim ao lado](clima.md#plantas-baixas-no-vento).

**Desenho:** no máximo cinco chamadas, sem sombra: pontos, vagalumes, formas (esquilo, buraco e corpos), asas e rasteira.

- **Vagalume** é um disco de borda suave de tamanho fixo na tela: em tamanho de mundo sumia na câmera alta.
- **Borboleta e libélula** têm quase o tamanho real e se destacam por cor e brilho leve. As asas leem um atlas com borda, mancha e nervura (`pixelsAtlasAsas`).
- **Flor de perto** é um cartão deitado com cinco pétalas e o miolo da espécie; de longe, um ponto.

**Conferir:** ⚙ › TELEPORTE › LUGARES › **CAMPO** e **MATA**, de dia; MOMENTOS › **NOITE COM VAGALUMES**, as [três luas](clima.md#céu-e-luz) e **PRIMAVERA FLORIDA**; etapa da GPU `cenario-vivo`. Testes `e3e_cenario_vivo`, `lc8_flores`, `r25_borboletas`, `r34_esquilo`, `esquilo_casca` e `cb6_bichos`.

**Armadilhas:**

- Inseto grande demais foi recusado pelo operador: destaque é cor, não tamanho.
- O esquilo já subiu a uma altura fixa e saía pelo topo da árvore baixa. O limite é o galho da árvore.
- O raio do contato (`raioDoTroncoEmPe`) é bem maior que o tronco desenhado: por ele, o esquilo subia no ar.
- Quem muda a lista de árvores avisa (`troncosMudaram`): sem isso o esquilo sobe na que a cratera tirou.

## Caçadores (E4b-1)

Arquivos: `sim/cacadores.ts`, `sim/perigo.ts`, `sim/angulos.ts`, `perigo_view.ts`

Dados: `perigo.json`

Cada caçador vive num lugar e ataca por um **motivo que se lê na postura e no ritmo**, sem ícone (regra do operador). Há no máximo um de cada, e só com a sobrevivência ligada.

- **Carnívoro solitário:** escuro, na mata.
- **Herbívoro de manada:** maior, pardo, com chifres e a manada em volta, junto da água.
- Aparecem a uma distância que a deixa fora da área deles (`lugar_m`), e somem quando ela se afasta do lugar. Às vezes têm cria ali.
- **Filhotes e manada** (`Cacadores.grupos`) andam em volta do lugar. Se ele foge ou morre, correm dela. Ele e o grupo só surgem e somem fora da vista: seguido ou encurralado, segue fugindo; na volta vêm andando de lá.
- **Contornar** (`moverContornando`, também da presa): olha à frente e segue por um lado até a reta abrir de verdade. A parede íngreme (`parede`) também não é chão para eles; quem ficou em cima sai descendo. A `encosta` os freia como a ela, menos no golpe, que a acerta nos saltos dali.
- **Área:** em volta do lugar ele age; fora dela, recua e a ignora. O carnívoro faminto caça um pouco além.

| motivo | o que se vê |
|---|---|
| fome (só o carnívoro) | agachado e parado; rasteja; dá o bote com a carga na metade do tempo; depois persegue, acerte ou não |
| território | trota rodeando entre ela e o lugar; se ela fica, esbarra; se ela sai, vigia da borda |
| disputa | corre direto à presa e come; só esbarra se ela está em cima da comida |
| cria | alto e parado entre ela e o lugar; se ela insiste, investe |
| herbívoro | avisa (cabeça baixa, pata cavando); se ela recua, acalma; senão investe reto, descansa e avisa de novo |

- **Prioridade:** cria, disputa, fome, território. O herbívoro não usa fome nem disputa; ferido, investe na hora.
- **Corrida do carnívoro:** uma fração da corrida máxima dela (`fracao_da_corrida_dela`), em qualquer fase. Só a alcança desprevenida. O fôlego acaba e ele desiste.
- **Fome:** sobe com o tempo e cai quando ele come ou morde na caça.

**Zona vermelha:** todo ataque mostra no chão onde vai cair, e a carga enche até o golpe. O dano, o raio e o preparo de cada um estão em `ataques` e `investida`.

| ataque | como escapa |
|---|---|
| mordida: círculo onde ela está, com ela devagar | andar |
| salto: círculo onde ela estava no começo da carga; na perseguição, só com ela em movimento | sair antes de encher |
| esbarrão: linha que passa dela | sair da linha |
| investida do herbívoro: linha longa | pulo de lado |

- No ar ninguém a acerta. O golpe que acerta empurra e atordoa um instante. O golpe dela o faz deslizar, freando.
- **A defesa dela** (`criatura.dano`): fogo, bote, esbarrão, mordida no marcado e o [golpe do fim do traço](criatura.md#toque-marca-e-habilidades-e2b). O fogo o afugenta; com pouca vida ele foge; sem vida, morre e outro demora a aparecer.

**Conferir** (⚙ › SOBREVIVÊNCIA): **CARNÍVORO PERTO**, **HERBÍVORO PERTO** e **MOTIVO**, que força o motivo do carnívoro (CRIA vale também para o herbívoro; DISPUTA chama a presa). O registro traz `perigo.cacadores`. Testes `e4b_cacadores.test.ts` e `cb3_cacadores.test.ts`.

**Armadilhas:**

- O predador genérico deu lugar aos dois. Do bloco `predador` de `perigo.json` valem só a corrida e o rosnado.

## Saídas além de fugir e lutar (E4b-2)

Regra em `Cacadores.saidas`, números em `cacadores.saidas` e `cacadores.dieta`. Valem quando ele está agressivo; indo à comida, não.

- **Ceder a comida:** o carnívoro com fome larga ela pela comida que ela deixou para trás: a presa, o fruto marcado ou a carne do teste. Segurar a comida não vale.
- **Esconder-se:** parada no abrigo, só é percebida de muito perto. Ele perde a pista e recua.
- **Usar o terreno.** Sem alcançá-la, ele encara da borda e desiste. O golpe que já carregava não chega.

| obstáculo | barra |
|---|---|
| água onde ela nada | os dois, que recuam na hora |
| água acima de `terreno.agua_m`, ainda de pé | carnívoro |
| degrau alto, com ela em cima (rampa suave não) | herbívoro |
| tronco-ponte sob ela | os dois |
| fogo entre os dois; parede íngreme entre os dois, ao alcance do golpe mais longo (salto, investida) | os dois |

- **Intimidar:** ficar firme perto dele, sem recuar. Ele sorteia ceder a cada segundo. A chance sobe com o porte e a vida dela e com o rosnado; cai com a fome dele e perto do lugar, e quase some perto da cria. O carnívoro cede menos à herbívora e mais à carnívora. Se quase cede, hesita um instante.
- **Trato pela dieta**, só do carnívoro:

| dieta dela | trato | caça por fome | poupa |
|---|---|---|---|
| herbívora | presa | com fome média | nunca |
| onívora | meio | com muita fome | quase morta, se ele não está faminto |
| carnívora | concorrente | nunca | ferida: briga e expulsa, não mata |

Poupar vale na caça e no território, não na defesa da cria.

**Conferir** (⚙ › SOBREVIVÊNCIA): **OFERECER COMIDA**, **ESCONDER PERTO DO CARNÍVORO**, **TERRENO: ÁGUA OU PONTE**, **INTIMIDAR: FICAR FIRME** e **TRATO PELA DIETA**. Teste `e4b2_saidas.test.ts`.

## Presa e fogo (E4)

Números no bloco `presa` de [`perigo.json`](../../dados/perigo.json); regra em [`perigo.ts`](../../web/src/sim/perigo.ts).

- **Presa** (bolinha clara): aparece de tempos em tempos perto dela e vaga devagar. Com ela perto, foge depressa e cansa: o trote não a alcança na fuga, a corrida sim. A bola de pelo só a alcança cansada. Encostar nela é comê-la.
- Contorna obstáculo com desvios curtos, não entra em água funda e some longe, com o tempo ou no fogo.
- **Fogo:** [célula em chamas](clima.md#fogo) queima a presa e acende a queimadura [dela](criatura.md#sobrevivência-e1).

**Conferir:** ⚙ › SOBREVIVÊNCIA › **CHAMAR PREDADOR E PRESA** e **PREDADOR PERTO**. O registro traz `perigo`.

**Armadilhas:**

- `fogo.dano_por_s` só liga a queimadura: mudar o valor não muda o dano, que é `queimadura_vida_s` em `necessidades.json`.
