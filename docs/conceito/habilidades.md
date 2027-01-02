# Habilidades — animais, elementos e combos

Estado: decidido-não-implementado

O que cada elemento faz em cada animal. A regra do gesto é do operador; lobo, cobra e bisão estão fechados, e a garça espera revisão.
**Ordem de criação** (operador): lobo (vento, fogo, terra, água), cobra, bisão, garça; só começa quando ele autorizar. Gestos, formas e plantas no [núcleo](nucleo.md); a matéria, nos [desafios](desafios.md#base-das-mecânicas).

## Regras

- **O gesto é do corpo, e o elemento muda o resultado** (operador): mesmo controle e mesma animação, com ou sem elemento. Nenhum elemento pede gesto nem animação nova.
- **A força sai da boca, da testa, do bico ou do corpo enrolado** (operador), no que o gesto pega ou acerta. Não há tiro de longe: alguns alcançam um pouco à frente, sem mira. Sem nada ao alcance, o gesto sai igual, e o elemento age ali mesmo.
- **Outro toque solta ou desfaz, como sem elemento,** e o elemento decide o que fica: cada conjunto diz. Soltar não gasta carga.
- **A habilidade é do animal,** e vale na [build](combate.md#builds) de outro (decidido pelo operador): cada um tem um conjunto para cada elemento, e explorar as combinações é o que o jogador faz, não só em luta. O grande tem área e efeito maiores e é mais lento; o pequeno, área menor e resposta mais rápida.
- **Habilidade copiada: vem o efeito, e o gesto continua o do corpo** (segue da primeira regra). O que o lobo põe no que morde, o bisão põe no que a testa bate, a cobra no que enrola e a garça no que o bico leva. Proposta: no bisão, que não segura, o efeito de soltar sai na chifrada seguinte.
- **Agressivo** destrói e fere; **defensivo** protege e constrói, em geral somando ao mundo; **evasivo** move-se e escapa. É o temperamento do animal, escolhido caso a caso, e não decide mais a habilidade. O javali é agressivo.
- **As três habilidades do mesmo elemento no mesmo animal se ligam:** há combo para cada par de comandos. Habilidade nova só entra se ligar com as outras duas. **Cada conjunto tem um ponto fraco,** para nenhum vencer tudo com facilidade.
- **Modo elemental** (operador): o [toque no animal](../guias/elemento.md) já o liga e desliga, com a água e o vento de hoje. Falta a carga: desligado, ou só andando, não a gasta; o poder começa ao segurar. Para pegar algo sem mudá-lo, desliga-se. Ao comer a planta, entra ligado. Talvez ganhe toque na barra.
- **Nenhum animal tem comando de toque para metralhar** (operador): repetidos, um e dois toques se confundem. O que se repete ou se mantém usa o segurar, e entre um golpe e outro há a pausa do corpo.
- **Gasto da carga por uso:** um toque gasta pouco, dois toques gastam mais, e segurar correndo gasta enquanto durar; a tração do bisão, enquanto ele anda com ela. O combo custa só a soma das duas habilidades: o efeito extra é o prêmio.
- **Cada animal é bem diferente dos outros** (decidido pelo operador): tem uma ideia própria, que os seus quatro conjuntos seguem.
- **O elemento faz a mesma coisa no mundo, em qualquer animal:** terra firma, pesa e ergue; fogo queima, seca, derrete e assusta; água molha, empurra, enche e faz brotar; vento leva, corta, espalha e sustenta no ar.
- **O visual do elemento é de adereços** (decidido pelo operador): peças e efeitos (barbatana, pena, pedra, chama) presos a pontos definidos de cada corpo e reaproveitados entre os animais, com ajustes. A forma do animal não muda.

### Primeiros animais

**Cada animal tem um elemento que mais combina com o seu estilo** (decidido pelo operador), e qualquer um usa os outros. Ele não é mais forte, só mais sintonizado: vence o limite do corpo, e cada outro faz algo que ele não faz. Os menores são, por enquanto, cenário ou alimento.

| animal | temperamento | combina com | limite do corpo que ele vence |
|---|---|---|---|
| lobo | agressivo | fogo | só alcança o que está à frente: a chama se espalha por ele |
| cobra | agressivo | água | exposta no terreno aberto: a poça a camufla, e no fundo da água ela some |
| bisão | defensivo | terra | pesado, não sobe: a terra o ergue |
| garça | evasivo | vento | voa baixo: o vento a leva acima de tudo |

**Sem elemento, golpes do corpo,** que também resolvem problemas do mundo, e não só lutam ([quanto cada um move](combate.md#força-de-cada-animal-decidido-pelo-operador)). Os do lobo já estão no jogo:

| animal | andar (sempre) | segurar correndo | um toque | dois toques |
|---|---|---|---|---|
| lobo | [no jogo](../guias/golpes.md) | [no jogo](../guias/desvio.md): dispara e se desvia sozinho de tudo | [no jogo](../guias/golpes.md) | o bote, [no jogo](../guias/golpes.md), também derruba o fruto da árvore perto |
| cobra | desliza por fresta e por baixo de tronco; no capim alto, some | dispara rente ao chão e surpreende quem não a viu | [enrola-se](combate.md#força-de-cada-animal-decidido-pelo-operador): prende o alvo, sobe na árvore ou arma o bote; outro toque desfaz (operador) | bote, quase o pulo de hoje; deixa o alvo lento por um tempo |
| bisão | passo pesado: abre o mato e firma-se na correnteza | [no jogo](../guias/forca.md): não desvia; falta empurrar a pedra solta | a cabeçada, [no jogo](../guias/forca.md#cabeçada-e-patas-firmes) | firma as patas, no jogo; vira [tração](combate.md#o-bisão-é-pesado-decidido-pelo-operador), que liga e desliga (operador) |
| garça | voa baixo, sobre água, vala e capim; no traço curto, anda | sobe ao teto, [no jogo](../guias/fauna.md#voo-baixo) | pega com o bico algo pequeno e leva no voo; outro toque solta | no chão, sobe de uma vez até a altura das copas e desce; no ar, o rasante rente ao chão, [no jogo](../guias/fauna.md#voo-baixo) |

## Lobo

**Os quatro conjuntos, decididos pelo operador. A ideia do lobo:** o elemento corre junto e passa pela boca. A mordida muda o que ele segura; sem presa, o elemento sai logo à frente dos dentes.

### Incêndio (fogo)

**O que liga as três:** chamas que ele carrega. **Ponto fraco:** no molhado quase não pega. No seco foge do controle e queima o que ele queria salvar.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Rastro de chamas:** deixa fogo por onde corre, que se espalha no capim seco. | **corrida e mordida:** a tocha na boca cresce a cada chama do rastro que cruza. |
| um toque | **Tocha:** o que ele segura pega fogo, e o galho vira tocha. Sem presa, solta uma labareda curta. | **mordida e bote:** saltar com a tocha na boca empurra o anel para fora, como uma onda de fogo. |
| dois toques | **Cometa:** salta em chamas e cai à frente. Deixa um anel de fogo onde bate. | **bote e corrida:** saltar de cima do próprio rastro puxa as chamas para o corpo: ele cai mais forte e apaga o rastro. |

**Outro toque:** o que ele solta segue aceso, com tudo o que juntou, e passa o fogo ao que está seco em volta.

### Avalanche (terra)

**O que liga as três:** terra e pedra soltas. **Ponto fraco:** fica pesado: a onda não sobe encosta e não passa por água funda.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Onda de terra:** junta terra atrás de si. Quando ele para, ela passa e desliza para a frente, como um deslizamento. | **corrida e mordida:** a pedra que ele solta correndo entra na onda, que passa a derrubar árvore e barragem. |
| um toque | **Arranque:** a mordida tira do lugar o que era pesado demais ou estava preso no chão. Sem presa, arranca um bloco de terra, que fica na boca e deixa um buraco. | **mordida e bote:** saltar com a pedra ou o bloco na boca os crava no fundo: racha gelo, rocha e represa. |
| dois toques | **Martelo:** salta e cai com todo o peso. Abre uma cratera e joga para longe o que está solto. | **bote e corrida:** saltar com a onda atrás faz a terra toda cair junto: a cratera é maior e a terra sai em anel. |

**Outro toque:** o que ele solta se finca no chão e fica firme: nem a correnteza o leva.

### Lâminas (vento)

**O que liga as três:** cortes de ar. **Ponto fraco:** pedra não se corta. E o bote não escolhe o que puxa: brasa, ninho e bicho bravo vêm para cima dele.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Lâminas de vento:** um corte leve em tudo o que ele toca. Abre caminho no capim e no cipó. | **corrida e mordida:** morder durante a corrida aumenta a meia-lua. |
| um toque | **Meia-lua:** a mordida corta o objeto em dois. Sem presa, dispara alguns passos à frente um corte horizontal, em meia-lua. Árvore grande pede dois ou mais. | **mordida e bote:** o bote puxa a meia-lua de volta, e ela corta de novo a caminho do ponto. |
| dois toques | **Vácuo:** o bote suga o que está em volta para o ponto em que ele cai. O pesado fica. | **bote e corrida:** as lâminas da corrida giram em volta do ponto e picam tudo o que foi puxado. |

**Outro toque:** a metade que ficou na boca é soprada para a frente, mais longe quanto mais leve.

### Alcateia (água)

**O que liga as três:** lobos feitos de água. **Ponto fraco:** longe de rio ou poça, cada lobo é pequeno e dura pouco. O calor os evapora.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Alcateia:** lobos de água brotam e correm ao lado dele. Apagam o fogo por onde passam, e cada poça ou rio cruzado junta mais um. | **corrida e mordida:** morder no meio da corrida chama a alcateia inteira, que morde o mesmo alvo por todos os lados. |
| um toque | **Batedor:** um lobo de água brota e morde junto com ele. Sem presa, salta logo à frente, empurra o que é leve e se desfaz em poça. | **mordida e bote:** a poça do batedor vale como água: saltar dela faz o Lobo-onda maior, mesmo no seco. |
| dois toques | **Lobo-onda:** a água o reveste com a forma de um lobo maior, meio onda, e maior ainda se ele está na água. Ao cair, quebra para a frente e empurra tudo. | **bote e corrida:** a alcateia entra no Lobo-onda, e cada lobo o aumenta: com todos, passa por cima de barragem. |

**Outro toque:** ele solta, e o batedor continua segurando o bicho ou o tronco por um tempo.

## Cobra

**Os quatro conjuntos, decididos pelo operador. A ideia da cobra:** emboscada, armadilha e truque. O elemento age no que ela prende e embaixo dela; desfeita, a armadilha fica. Enroscada na árvore, ele age nela.

### Remanso (água)

**O que liga as três:** água parada que esconde força. **Ponto fraco:** longe da água, tudo é pequeno. A armadilha leva tempo para encher e seca no calor.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Submersa:** mergulha e vai pelo fundo, onde fica invisível. Na água rasa ou na poça, sem fundo para descer, só se camufla mais. Em terra, deixa um fio de água atrás de si. | **corrida e enrolar:** o fio liga os poços por onde ela passou: quando um se solta, todos se soltam em sequência. |
| um toque | **Poço falso:** enrolada, abre debaixo de si um poço que parece raso, e afunda nele o que prendeu. | **enrolar e bote:** saltar do poço o faz jorrar por baixo: ela sobe no jato e cai longe. Arrebenta barragem. |
| dois toques | **Jato:** o bote sai num jato de água, alcança mais, empurra o alvo e apaga fogo. | **bote e corrida:** o jato deixa uma poça onde ela cai, e ela já se camufla ali, mesmo no terreno aberto. |

**Outro toque:** o poço fica armado e jorra quando algo pisa nele, mais forte quanto mais tempo ela passou enrolada. **Na árvore:** encharca do tronco à copa, que não pega fogo. O poço se abre ao pé, e o bote de cima traz a água da copa junto.

### Toca (terra)

**O que liga as três:** buracos e túneis. **Ponto fraco:** não atravessa rocha nem chão encharcado, e debaixo da terra ela anda mais devagar.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Mergulho na terra:** desliza por baixo do chão, imune a obstáculo e a ataque da superfície, em velocidade reduzida. O túnel fica um tempo e escoa a água parada. | **corrida e enrolar:** o túnel que passa por duas tocas as liga: a água, e ela, entram por uma e saem pela outra. |
| um toque | **Toca:** o chão endurece em volta do que ela prendeu. Sem alvo, ela afunda enrolada, e uma casca de terra a esconde. | **enrolar e bote:** de dentro de uma toca, o bote sai pela mais próxima do lado para onde ela salta. |
| dois toques | **Finta:** salta e deixa no lugar uma cobra de barro. O golpe acerta o barro. | **bote e corrida:** usado debaixo da terra, o bote sai com uma chuva de terra que cega quem está em volta. |

**Outro toque:** o que ela prendeu segue preso na terra por um tempo. Sem alvo, a toca fica aberta sob a casca, e quem pisa cai. **Na árvore:** o tronco ganha uma casca de pedra por um tempo: não tomba nem queima. No bote de cima, a cobra de barro fica no galho.

### Brasa (fogo)

**O que liga as três:** brasas que se acumulam: demoram a pegar fogo, mas, quando a primeira queima, todas queimam, e mais forte que a chama comum. **Ponto fraco:** outro fogo que toque uma acende todas antes da hora, e a chuva as apaga.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Rastro de brasa:** desliza e enterra brasas em fila, sem chama à vista. | **corrida e enrolar:** enrolar-se no rastro junta as brasas dele numa só, tão forte quanto todas. |
| um toque | **Forno:** enrolada, aquece o que está no meio. Derrete gelo, endurece lama e mantém vivos ovos e filhotes no frio. | **enrolar e bote:** saltar sobre uma brasa a acende na hora, e todas queimam com ela. |
| dois toques | **Bote de brasa:** gruda uma brasa no que acerta. Enquanto espera, ela seca o que está molhado. | **bote e corrida:** correr em volta do que levou a brasa fecha um círculo, que vira cerco de fogo quando tudo acende. |

**Outro toque:** fica no lugar uma brasa, que vale por várias quanto mais tempo ela passou enrolada. **Na árvore:** seca o tronco e deixa nele a brasa. Com uma em cada árvore, todas queimam juntas.

### Chocalho (vento)

**O que liga as três:** som, que atrai e espanta: baixo, chama; alto, afasta. **Ponto fraco:** não move o que é pesado, e o canto chama também o caçador. Quem ouve sempre o mesmo som deixa de ligar, e na tempestade ninguém ouve.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Barreira do som:** acelera aos poucos até um estrondo, que abre o capim em anel e fica para trás. Daí em diante ela vai sem som. Parar ou virar fechado perde o embalo. | **corrida e enrolar:** depois do silêncio, o canto imita o último animal por que ela passou, e os da mesma espécie vêm ver. |
| um toque | **Canto:** enrolada sem alvo, a cauda treme baixo e atrai os animais. Com um alvo preso, chacoalha alto, e os outros fogem. | **enrolar e bote:** saltar no meio de quem o canto juntou os espanta todos para o mesmo lado, à frente do bote. |
| dois toques | **Estalo:** o bote estala onde cai. Os animais fogem dali, e cai o que estava por um fio: pedra, neve, galho. | **bote e corrida:** o som guardado durante o silêncio sai de uma vez no estalo e atordoa quem está perto. |

**Outro toque:** o canto fica tocando ali por um tempo e continua a atrair, sem ela. **Na árvore:** do alto, o canto chama de mais longe, também as aves, e quem vem se junta embaixo, ao alcance do bote.

## Bisão

**Os quatro conjuntos, decididos pelo operador. A ideia do bisão:** uma força da natureza que ele conduz. Move o que os outros não movem (chão, rocha, lago, tufão), devagar, e abriga quem anda com ele. A árvore e a pedra que ele empurra também mudam com o elemento.

### Muralha (terra)

**O que liga as três:** pedra erguida. **Ponto fraco:** pedra é lenta: erguer leva um instante, e o que foi erguido também barra os animais que ele protege.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Armadura de pedra:** cobre o corpo de pedra, e nada o para. A árvore grande e a rocha, que o barravam, caem ou racham. | **corrida e chifrada:** atravessar o próprio muro absorve a pedra dele: a armadura fica mais grossa e aguenta mais. |
| um toque | **Muro:** a chifrada ergue uma parede de pedra à frente. Segura água, fogo e investida. | **chifrada e tração:** na tração ele empurra o muro inteiro. Encostados, os muros se soldam: viram represa ou abrigo. |
| dois toques | **Trator:** a tração ergue o chão que ele empurra. Abre uma vala atrás e junta um monte à frente, que vira dique ou rampa por onde ele sobe. | **tração e corrida:** travar as patas de armadura solta as placas, que se cravam à frente em meia-lua, como abrigo. |

**Outra chifrada no muro:** ele tomba e vira ponte. **Desligar a tração:** o monte endurece e fica. **Empurrando:** tronco e pedra entram no monte e o reforçam; a árvore em pé vai junto, com a raiz e o torrão, e pega onde ele a deixar.

### Fornalha (fogo)

**O que liga as três:** calor sem chama, guardado no corpo: pouco, seca e derrete gelo; muito, evapora água e faz carvão; cheio, derrete pedra. **Ponto fraco:** sem fogo por perto, enche devagar; na neve, quase nada. Derreter o esfria. Cheio, não chega perto de quem protege.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Absorver:** puxa o calor de tudo em volta, sem precisar de fogo. O chão cobre-se de geada, a água cria uma casca fina de gelo, a chama se apaga, e o corpo fica incandescente. O incêndio não cruza a faixa fria. | **corrida e chifrada:** quanto mais calor guardou na corrida, mais duro é o que a testa derrete, e maior a área. |
| um toque | **Fusão:** a testa em brasa derrete o que toca. A rocha escorre como lava, a água vira vapor na hora, e a madeira, carvão. | **chifrada e tração:** ele empurra a lava que abriu e a molda: dique, rampa ou ponte de rocha nova. |
| dois toques | **Derretimento:** na tração, tudo cede ao calor do corpo. Ele atravessa rocha e gelo, anda pelo fundo do rio que evapora em volta e empurra a lava à frente. | **tração e corrida:** travar as patas correndo joga todo o calor à frente, numa onda que evapora e derrete em linha. |

**Outra chifrada na lava ou na água:** puxa o calor de volta: a lava vira rocha, e a água congela. **Desligar a tração:** a lava esfria e fica como pedra. **Empurrando:** a pedra amolece e se funde às outras; o tronco vira carvão e se quebra.

### Enxurrada (água)

**O que liga as três:** lama e água que mudam de lugar. **Ponto fraco:** longe da água, não há o que arrastar, e o lugar de onde ela saiu fica seco. A lama também atola a manada.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Lamaçal:** a terra por onde passa vira lama grossa. Apaga fogo e atola quem vem atrás; depois, brota. | **corrida e chifrada:** a chuva da nuvem sobre a lama a deixa funda: vira um atoleiro que prende até bicho grande. |
| um toque | **Nuvem:** a chifrada solta logo à frente uma nuvem carregada, de chuva grossa num ponto só. Abre poça onde não há água. | **chifrada e tração:** chifrar com a água que arrasta a joga inteira à frente, numa enxurrada que leva barragem. |
| dois toques | **Arrasto:** na tração, puxa consigo a poça, a lagoa ou o trecho de rio, com os peixes. A água sai de onde estava e vai com ele. | **tração e corrida:** travar as patas correndo joga a lama do rastro à frente, numa onda grossa que soterra fogo e fecha brecha. |

**Outra chifrada na nuvem:** despeja tudo de uma vez. **Desligar a tração:** a água fica ali, vira lagoa ou desce a ladeira. **Empurrando:** tronco e pedra vão dentro da água, mais pesados do que ele moveria; a árvore de raiz encharcada tomba fácil.

### Tufão (vento)

**O que liga as três:** o tufão em volta dele. **Ponto fraco:** destrói também o que ele queria salvar, e espalha brasa e fumaça. Fora do olho, ninguém está seguro.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Tufão:** corre com o vento girando em volta. Arranca mato, derruba árvore e joga tronco, pedra e bicho para os lados. | **corrida e chifrada:** o que girava no tufão vai todo com a onda: tronco e pedra saem arremessados. |
| um toque | **Onda de ar:** a chifrada empurra o ar numa onda larga. Joga longe o que é solto e tomba árvore; perde força com a distância. | **chifrada e tração:** de dentro do olho, a onda sai em anel, para todos os lados. |
| dois toques | **Olho do furacão:** na tração, o vento gira longe do corpo, e no meio o ar fica parado. A manada anda segura ali, sem chuva, fumaça nem golpe. | **tração e corrida:** travar as patas correndo abre o olho de uma vez, maior quanto mais ele correu. |

**Desligar a tração:** o tufão se solta, segue sozinho para a frente e enfraquece. **Empurrando:** ele move sem encostar: tronco e pedra solta rolam à frente do vento, e a árvore se inclina para fora do olho até tombar.

## Garça

**Registrada, não fechada: o operador quer rever, e é a última a ser feita. A ideia da garça:** agir do alto. O que ela faz no céu cai no chão, e a semente do bico nasce de um jeito em cada elemento. Sem nada ao alcance, o bico colhe um bocado do próprio elemento.

### Pluma (vento)

**O que liga as três:** ar que sustenta. **Ponto fraco:** leve demais: um golpe a joga longe, e o vento contra a segura.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Planar:** sobe com o vento e plana bem alto, sem bater asa nem assustar quem está embaixo. A favor do vento, vai muito mais longe. | **subida e bico:** planando, o bico puxa várias coisas leves de uma vez, que a seguem em fila. |
| um toque | **Puxão:** o bico puxa coisas leves de longe, e o que ela leva pesa menos: um filhote, um tronco leve. | **bico e rasante:** soltar no meio do rasante lança a coisa adiante, por cima de rio ou vala. |
| dois toques | **Arrasto:** o rasante leva junto o que está embaixo. No chão, ela sobe numa coluna de ar, que fica um tempo e levanta quem entrar. | **rasante e subida:** passar planando pela coluna a leva ao ponto mais alto, acima até de paredão. |

**Outro toque:** o que ela solta desce devagar, como pluma, e pousa inteiro. **Semente:** o vento a espalha, e nasce uma faixa de mata na direção em que ele sopra. **Na copa:** o rasante leva folha, fruto e semente.

### Fumaça (fogo)

**O que liga as três:** fumaça e ar quente. **Ponto fraco:** o vento leva a fumaça embora, e a luz também chama quem estava longe.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Véu de fumaça:** voa soltando fumaça, que desce como um véu. Esconde ela e quem estiver embaixo, até uma manada inteira. | **subida e bico:** a centelha solta dentro da fumaça forma um vulto dela voando, e o perseguidor vai atrás do vulto. |
| um toque | **Centelha:** o que ela leva no bico se acende e chama a atenção dos animais. Serve para atrair, desviar ou guiar. | **bico e rasante:** passar rente pela centelha a estoura debaixo das asas: cega quem está perto e devolve a altura. |
| dois toques | **Túnel de fogo** (operador): o rasante abre um caminho sem chamas. O fogo que há se afasta; sem fogo, nascem duas ondas, uma de cada lado, que se reviram como as folhas no sopro do bote. No chão, uma explosão quente a joga para cima. | **rasante e subida:** subir puxa a fumaça das ondas, e o véu fica bem maior e mais escuro. |

**Outro toque:** a centelha cai devagar, brilhando, e acende o que for seco onde pousar. **Semente:** cai na cinza, que a faz crescer depressa. **Na copa:** o véu esconde os ninhos; as ondas acendem a copa seca.

### Correnteza (água)

**O que liga as três:** água que ela busca e leva. **Ponto fraco:** longe da água, pouco tem para levar, e no calor a pista seca depressa.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Asas de chuva:** sobe com água nas asas, que cai fina por onde ela passa. Rega, apaga brasa e enche poça. | **subida e bico:** a gota solta no meio da chuva cresce na queda e abre uma poça grande. |
| um toque | **Gota:** o que ela leva vai dentro de uma gota de água: o peixe chega vivo, a brasa apaga. Sem nada, colhe uma gota grande. | **bico e rasante:** a gota solta sobre a pista vira correnteza e leva o que está nela. |
| dois toques | **Lençol:** na água, o rasante ergue um lençol de água que a segue, com o que boia. Em terra, deixa uma pista lisa, onde até o pesado escorrega. No chão, ela sobe num esguicho. | **rasante e subida:** subir leva o lençol junto, e ele cai do alto de uma vez: apaga um incêndio ou enche uma lagoa. |

**Outro toque:** a gota cai, molha em volta e deixa uma poça que fica. **Semente:** germina onde a gota cai, até no seco. **Na copa:** a chuva a deixa molhada, sem pegar fogo, e traz fruto.

### Ilhas (terra)

**O que liga as três:** terra que cai do alto. **Ponto fraco:** carregada, ela sobe menos e voa devagar. Em água funda a terra rende pouco, e a corrente a leva.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Voo de barro:** voa soltando terra. Na água nascem ilhotas em fila, e no chão a terra abafa brasa e fogo baixo. | **subida e bico:** a estaca cravada numa ilhota a firma, e a corrente não a leva mais: firmando a fila, ela vira ponte. |
| um toque | **Estaca:** o que ela leva no bico endurece como pedra. Sem nada, arranca do chão uma lasca. | **bico e rasante:** a estaca solta no rasante vai com toda a velocidade: fura barragem e gelo grosso. |
| dois toques | **Arado:** o rasante abre uma vala rente ao chão. No chão, ela sobe de uma vez, leva um torrão e deixa um buraco. | **rasante e subida:** a terra da vala sobe com ela e cai num ponto só: nasce uma ilha grande, que fica. |

**Outro toque:** a estaca cai e se crava, mais fundo quanto mais alto: racha gelo, prende o que está solto e serve de poleiro. **Semente:** vai dentro de um torrão e pega até em rocha ou ilha. **Na copa:** a estaca solta de cima derruba o galho e o fruto.
