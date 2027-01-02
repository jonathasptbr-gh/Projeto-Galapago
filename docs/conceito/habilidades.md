# Habilidades — animais, elementos e combos

Estado: decidido-não-implementado

O que cada elemento faz em cada animal. Aceito em linhas gerais; a redação dos quatro animais, revista pelo corpo de cada um, espera o operador. Gestos, formas e plantas no [núcleo](nucleo.md); a matéria, nos [desafios](desafios.md#base-das-mecânicas).

## Regras

- **A habilidade é do animal,** e vale na [build](combate.md#builds) de outro (decidido pelo operador): cada um tem um conjunto para cada elemento, e explorar as combinações é o que o jogador faz, não só em luta. O grande tem área e efeito maiores e é mais lento; o pequeno, área menor e resposta mais rápida.
- **Agressivo** destrói e fere; **defensivo** protege e constrói, em geral somando ao mundo; **evasivo** move-se e escapa. É o temperamento do animal, escolhido caso a caso, e não decide mais a habilidade. O javali é agressivo.
- **As três habilidades do mesmo elemento no mesmo animal se ligam:** há combo para cada par de comandos. Habilidade nova só entra se ligar com as outras duas.
- **O toque mira sempre o fim do caminho;** sem caminho, vale a [mira do joystick e do mouse](controles.md#mira). Não há trava em inimigo. O segundo toque reage ao primeiro.
- **Andar não ativa habilidade nem gasta carga** (operador), com ou sem elemento: é o corpo puro do animal. O poder começa ao segurar.
- **Modo elemental** (operador): um toque no próprio animal o liga e desliga. Desligado, valem os golpes do corpo, sem gastar carga; ligado, os mesmos gestos são os poderes. Ao comer a planta, entra ligado. Depois ganha tecla e, talvez, toque na barra.
- **O pulo automático basta em quase todo o jogo,** e os dois toques ficam para a técnica especial.
- **O segundo toque só vale depois que o disparo sai;** dois toques rápidos seguem sendo o pulo. **Nenhum animal tem comando de toque para metralhar** (operador): repetidos, um e dois toques se confundem. O que se repete ou se mantém usa o segurar.
- **Parado, um toque também dispara:** sem alvo, o tiro vai para a frente do animal.
- **Gasto da carga por uso:** um toque gasta pouco, dois toques gastam mais, e segurar correndo gasta enquanto durar. O combo custa só a soma das duas habilidades: o efeito extra é o prêmio.
- **Cada animal é bem diferente dos outros** (decidido pelo operador): tem uma ideia própria, que os seus quatro conjuntos seguem.
- **O elemento, em qualquer animal:** terra muda firmeza, altura e peso; fogo queima, seca, derrete e assusta; água molha, empurra, enche e faz brotar; vento leva, seca, espalha e sustenta no ar.
- **O visual do elemento é de adereços** (decidido pelo operador): peças e efeitos (barbatana, pena, pedra, chama) presos a pontos definidos de cada corpo e reaproveitados entre os animais, com ajustes. A forma do animal não muda.
- **Cada conjunto tem um ponto fraco,** escrito abaixo, para nenhum vencer tudo com facilidade.

### Primeiros animais

**Cada animal tem um elemento que mais combina com o seu estilo** (decidido pelo operador), e qualquer um usa os outros. Ele não é mais forte, só mais sintonizado: vence o limite do corpo, e cada outro faz algo que ele não faz. Os menores são, por enquanto, cenário ou alimento.

| animal | temperamento | combina com | limite do corpo que ele vence |
|---|---|---|---|
| lobo | agressivo | fogo | só alcança o que está à frente: a chama se espalha por ele |
| cobra | agressivo | água | exposta no terreno aberto: some em qualquer poça |
| bisão | defensivo | terra | pesado, não sobe: a terra o ergue |
| garça | evasivo | vento | voa baixo: o vento a leva acima de tudo |

**Sem elemento, golpes do corpo,** que também resolvem problemas do mundo, e não só lutam ([quanto cada um move](combate.md#força-de-cada-animal-decidido-pelo-operador)). Os do lobo já estão no jogo, menos o desvio da corrida e o fruto:

| animal | andar (sempre) | segurar correndo | um toque | dois toques |
|---|---|---|---|---|
| lobo | [no jogo](../guias/golpes.md) | dispara e se desvia sozinho de árvore, pedra, bicho e golpe, sem esbarrar em nada: é sagaz, não inabalável (operador); falta o desvio | [no jogo](../guias/golpes.md) | o bote, [no jogo](../guias/golpes.md), também derruba o fruto da árvore perto |
| cobra | desliza por fresta e por baixo de tronco; no capim alto, some | dispara rente ao chão e surpreende quem não a viu | enrola-se e prende o que está ali; outro toque desenrola (operador) | bote, quase o pulo de hoje; deixa o alvo lento por um tempo |
| bisão | passo pesado: abre o mato e firma-se na correnteza | cabeça baixa, não desvia: derruba árvore pequena, empurra tronco e pedra, bate no grande e tudo treme (operador) | cabeçada, joga para a frente o que está diante dele | firma as patas: por um instante nada o move, e quem está atrás fica protegido |
| garça | voa baixo, sobre água, vala e capim; no traço curto, anda | sobe ao teto, [no jogo](../guias/fauna.md#voo-baixo) | pega com o bico algo pequeno e leva no voo; outro toque solta | no chão, sobe de uma vez até a altura das copas e desce; no ar, o rasante, [no jogo](../guias/fauna.md#voo-baixo); falta ser rente ao chão, ao alcance de pegar algo com um toque, e voltar à altura comum (operador) |

## Lobo

**A ideia dele:** o elemento corre junto. Tudo o que ele solta o acompanha e cai de frente sobre o alvo.

### Incêndio (fogo)

**O que liga as três:** chamas no chão. **Ponto fraco:** no molhado quase não pega. No seco foge do controle e queima o que ele queria salvar.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Rastro de chamas:** deixa fogo por onde corre, que se espalha no capim seco. | **corrida e toque:** a bola de fogo que passa por cima do rastro cresce a cada chama que cruza. |
| um toque | **Bola de fogo:** lança fogo no fim do caminho. Acende o que é seco e derrete gelo. | **toque e pulo:** atirar no anel do Cometa o empurra para fora, como uma onda de fogo. |
| dois toques | **Cometa:** salta em chamas e cai à frente. Deixa um anel de fogo onde bate. | **pulo e corrida:** saltar de cima do próprio rastro puxa as chamas para o corpo: ele cai mais forte e apaga o rastro. |

**Segundo toque:** explode na hora, no ar, e acerta tudo em volta.

### Avalanche (terra)

**O que liga as três:** terra e pedra soltas. **Ponto fraco:** fica pesado: a onda não sobe encosta e não passa por água funda.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Onda de terra:** junta terra atrás de si durante a corrida. Ao esbarrar ou chegar ao fim do caminho, ela desliza para a frente como um deslizamento. | **corrida e toque:** a pedra lançada no caminho é engolida pela onda, que passa a derrubar árvore e barragem. |
| um toque | **Pedregulho:** desenterra uma pedra com as patas e a arremessa no fim do caminho. Quebra tronco, gelo e represa. | **toque e pulo:** a cratera deixa pedras soltas em volta. O tiro seguinte leva todas de uma vez. |
| dois toques | **Martelo:** salta e cai com todo o peso. Abre uma cratera e joga para longe o que está solto. | **pulo e corrida:** saltar com a onda atrás faz a terra toda cair junto: a cratera é maior e a terra sai em anel. |

**Segundo toque:** a pedra se parte no ar em lascas que se espalham.

### Vácuo (vento)

**O que liga as três:** o que foi sugado. **Ponto fraco:** não escolhe o que leva: vão junto semente, ninho e brasa. O que é pesado fica.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Vácuo:** suga o que está em volta e leva de arrasto, na direção do caminho. | **corrida e toque:** um toque no meio da corrida joga à frente tudo o que foi sugado e lança várias lâminas, que acertam sozinhas o lugar onde aquilo caiu. |
| um toque | **Lâmina de ar:** rasga o ar com a pata e lança até o fim do caminho um corte que atravessa tudo o que encontra. Corta cipó, galho e capim alto; árvore grande, em dois ou mais golpes. | **toque e pulo:** bater o ar na hora em que a lâmina volta a parte em várias, para todos os lados. |
| dois toques | **Pancada de ar:** salta e bate o ar para baixo. A rajada achata tudo em volta e derruba árvore já inclinada. | **pulo e corrida:** saltar durante a corrida joga para cima tudo o que foi sugado; depois o ar bate para baixo e achata tudo contra o chão. |

**Segundo toque:** a lâmina volta para ele e corta de novo no caminho.

### Alcateia (água)

**O que liga as três:** lobos feitos de água. **Ponto fraco:** longe de rio ou poça, cada lobo é pequeno e dura pouco. O calor os evapora.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Alcateia:** lobos de água brotam e correm ao lado dele. Apagam o fogo por onde passam, e cada poça ou rio cruzado junta mais um. | **corrida e toque:** durante a corrida, o toque manda a alcateia inteira: ela se divide e chega ao fim do caminho por todos os lados. |
| um toque | **Batedor:** manda um lobo de água ao fim do caminho. Derruba bicho, empurra o que é leve e se desfaz em poça. | **toque e pulo:** saltar sobre a poça de um batedor o levanta de novo, com mais um ao lado. |
| dois toques | **Estouro:** salta, cai à frente e se abre numa onda em anel, que empurra tudo para longe. | **pulo e corrida:** a alcateia salta junto e cai com ele: os anéis viram uma onda só, que passa por cima de barragem. |

**Segundo toque:** o batedor para onde está e segura pela boca o bicho ou o tronco que estiver ali.

## Cobra

**A ideia dela:** emboscada, armadilha e truque (decidido pelo operador). Ela arma escondida, e o efeito vem depois, onde ela escolheu. A Enchente (onda, jato e gêiser), de ataque de frente, fica guardada para outro animal.

### Remanso (água)

**O que liga as três:** água parada que esconde força. **Ponto fraco:** longe da água, tudo é pequeno. A armadilha leva tempo para encher e seca no calor.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Submersa:** some dentro de qualquer água, até poça rasa, e segue por ela sem ser vista. Em terra, deixa um fio de água atrás de si. | **corrida e toque:** o fio liga os poços por onde ela passou: quando um se solta, todos se soltam em sequência. |
| um toque | **Poço falso:** põe no fim do caminho uma poça que parece rasa e é funda. Quem pisa afunda e fica preso por um tempo. | **toque e pulo:** o gêiser armado dentro do poço lança para o alto quem estiver preso nele. |
| dois toques | **Gêiser armado:** enrola-se e prende água debaixo do chão. Quanto mais espera, mais forte jorra quando algo pisa ali. Arrebenta barragem por baixo. | **pulo e corrida:** passar submersa por um gêiser armado o dispara com ela: sobe no jato e cai longe. |

**Segundo toque:** o poço se rompe, e a água corre morro abaixo, levando o que está nele.

### Toca (terra)

**O que liga as três:** buracos e túneis. **Ponto fraco:** não atravessa rocha nem chão encharcado, e debaixo da terra ela anda mais devagar.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Mergulho na terra:** desliza por baixo do chão, imune a obstáculo e a ataque da superfície, em velocidade reduzida. O túnel fica um tempo e escoa a água parada. | **corrida e toque:** toda toca aberta serve de saída: ao passar por baixo dela, ela sai com impulso. |
| um toque | **Toca:** abre um buraco no fim do caminho, coberto por uma casca de terra. Quem pisa afunda e fica preso por um instante. O buraco permanece. | **toque e pulo:** dois toques em cima de um buraco a fazem entrar nele e sair pelo buraco mais perto do fim do caminho. Buracos antigos também valem. |
| dois toques | **Finta:** afunda no lugar por um instante e deixa a pele vazia. O golpe acerta a pele, e ela sai atrás de quem atacou. | **pulo e corrida:** usada debaixo da terra, vira um bote para fora, com uma chuva de terra que cega quem está em volta. |

**Segundo toque:** ela entra no chão onde está e sai por esse buraco.

### Brasa (fogo)

**O que liga as três:** fogo que espera. **Ponto fraco:** demora para fazer efeito, e a chuva apaga a brasa antes da hora. A esquecida acende sem ela por perto.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Rastro de brasa:** desliza e enterra brasas, sem chama à vista. Cada uma acende quando algo pesado pisa nela. | **corrida e toque:** a brasa cuspida no rastro acende todas em fila, de uma ponta à outra, como pavio. |
| um toque | **Cuspe de brasa:** gruda uma brasa no fim do caminho. Ela esquenta devagar, seca o que está molhado e só então pega fogo. | **toque e pulo:** enrolar-se numa brasa grudada a alimenta: quanto mais tempo fica, mais longe ela alcança ao acender. |
| dois toques | **Forno:** enrola-se e aquece o que está no meio. Derrete gelo, endurece lama e mantém vivos ovos e filhotes no frio. | **pulo e corrida:** sair do forno correndo leva o calor junto: as brasas enterradas ficam mais fortes e duram dias. |

**Segundo toque:** a brasa estoura na hora.

### Chocalho (vento)

**O que liga as três:** som. **Ponto fraco:** não move nem quebra o que é pesado. O animal que ouve sempre o mesmo som deixa de ligar, e na tempestade ninguém ouve.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Silêncio:** desliza sem som nem cheiro. Só a percebe quem olhar para ela. | **corrida e toque:** o assobio lançado em silêncio imita o último animal por que ela passou, e os da mesma espécie vêm ver. |
| um toque | **Assobio:** deixa no fim do caminho um som que toca por um tempo e atrai os animais, tanto a presa como o caçador. | **toque e pulo:** chacoalhar com o assobio no ar passa o medo para ele: aquele lugar deixa de atrair e espanta. |
| dois toques | **Chocalho:** ergue-se e chacoalha. Os animais em volta recuam, e cai o que estava por um fio: pedra, neve, galho. | **pulo e corrida:** o som guardado durante o silêncio sai de uma vez no chocalho e atordoa quem está perto. |

**Segundo toque:** o assobio volta para ela e traz junto quem o seguia.

## Bisão

**A ideia dele:** erguer e abrigar. O que faz fica no mundo e protege quem está perto.

### Muralha (terra)

**O que liga as três:** pedra erguida. **Ponto fraco:** pedra é lenta: erguer leva um instante, e o que foi erguido também barra os animais que ele protege.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Armadura de pedra:** cobre o corpo de pedra. Durante a corrida, nenhum dano nem atordoamento o para. | **corrida e toque:** atravessar o próprio muro absorve a pedra dele: a armadura fica mais grossa e aguenta mais. |
| um toque | **Muro:** bate as patas e ergue uma parede de pedra no fim do caminho. Segura água, fogo e investida. | **toque e pulo:** pilar e muro encostados se soldam. Vários juntos viram represa ou abrigo coberto. |
| dois toques | **Pilar:** ergue uma coluna debaixo de si e fica no alto. Ela permanece no mundo: serve de degrau, mirante e para-raios. | **pulo e corrida:** erguer o pilar de armadura solta as placas: elas se cravam em círculo e formam um abrigo para quem está perto. |

**Segundo toque:** o muro tomba para a frente e vira ponte.

### Fornalha (fogo)

**O que liga as três:** o calor guardado no corpo. **Ponto fraco:** sem nada quente por perto, ele guarda pouco. E, com o corpo cheio de calor, não consegue chegar perto dos animais que protege.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Absorver:** corre puxando para si o calor de tudo por onde passa. A chama se apaga, e o corpo fica incandescente, mais claro quanto mais guarda. Atrás fica uma faixa que o incêndio não cruza. | **corrida e toque:** quanto mais calor guardou na corrida, maior é a área que a transferência transforma. |
| um toque | **Transferir:** passa o calor guardado para o que está no fim do caminho e o transforma: lama vira barro firme, gelo vira água, água vira vapor, chão frio fica morno. | **toque e pulo:** a erupção em cima do que ele transformou espalha a mudança por tudo o que está encostado e é igual. |
| dois toques | **Erupção de calor:** bate no chão e solta de uma vez todo o calor guardado. Evapora água, descongela gelo na hora e afasta inimigos. | **pulo e corrida:** bater em cima da faixa que a corrida deixou ergue um muro de calor ao longo dela. |

**Segundo toque:** puxa o calor de volta: a coisa esfria de repente, e a água congela.

### Jardim (água)

**O que liga as três:** chão molhado e broto. **Ponto fraco:** quase tudo leva tempo para crescer, e água demais vira brejo.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Rastro de vida:** molha o chão por onde passa. Apaga fogo, faz brotar e deixa lama, gelo ou água no caminho, que atrasam os inimigos. | **corrida e toque:** passar correndo debaixo da nuvem a divide numa fileira de nuvens pequenas, que chovem no rastro. |
| um toque | **Nuvem:** bufa no fim do caminho uma nuvem pequena, que chove por um tempo. Enche poça e rega. | **toque e pulo:** a bolha debaixo da nuvem enche até estourar e deixa uma lagoa pequena, que fica no mundo. |
| dois toques | **Bolha:** envolve a si e a quem está perto numa bolha, que barra fogo e amortece golpe. | **pulo e corrida:** correr dentro da bolha a leva junto: os animais pequenos atravessam rio ou incêndio dentro dela. Ela estoura quando a corrida para. |

**Segundo toque:** a nuvem despeja tudo de uma vez.

### Calmaria (vento)

**O que liga as três:** ar que empurra e abre espaço. **Ponto fraco:** o que é muito pesado passa. E o vento afasta também quem ele queria perto.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Manto de vento:** leva um vento forte em volta do corpo. Desvia ataque leve, afasta as chamas e empurra, sem tocar, o adversário que chega muito perto. | **corrida e toque:** correr dentro da corrente alarga o manto: a manada inteira vai junto, mais depressa. |
| um toque | **Corrente:** bufa um vento que sopra por um tempo até o fim do caminho. Empurra inimigos e objetos, e leva semente, cheiro, fumaça e nuvem. | **toque e pulo:** lançar a corrente de dentro do olho da tempestade o solta do corpo: ele é arremessado e enfraquece com a distância. |
| dois toques | **Olho da tempestade:** abre em volta de si um círculo de ar parado. Chuva, neve, fumaça e brasa não entram. | **pulo e corrida:** usado no meio da corrida, ele perde velocidade e o tornado em volta cresce aos poucos. Quanto maior e mais forte, mais afasta tudo. |

**Segundo toque:** o vento inverte o sentido.

## Garça

**A ideia dela:** agir do alto. Ela leva, solta e escapa pelo ar, e o que cai dela muda o chão. Segurar correndo é sempre em voo.

### Pluma (vento)

**O que liga as três:** ar que sustenta. **Ponto fraco:** leve demais: um golpe a joga longe, e o vento contra a segura.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Planar:** sobe com o vento e plana bem alto, sem bater asa nem assustar quem está embaixo. A favor do vento, vai muito mais longe. | **corrida e toque:** passar planando pela coluna de ar a leva ao ponto mais alto, acima até de paredão. |
| um toque | **Coluna de ar:** cria no fim do caminho um vento que sobe. Levanta quem pisar nela: ela, um filhote ou um tronco leve. | **toque e pulo:** a arrancada que atravessa a coluna leva junto, pelo ar, o que ela estava erguendo. |
| dois toques | **Arrancada:** dá um impulso instantâneo na direção do caminho, no chão ou no ar. Deixa penas onde estava. | **pulo e corrida:** planando, faz até três arrancadas seguidas sem perder altura. |

**Segundo toque:** a coluna tomba para a frente: suga o ar dos lados e empurra para a frente quem estiver na área.

### Fumaça (fogo)

**O que liga as três:** fumaça e ar quente. **Ponto fraco:** o vento leva a fumaça embora, e a luz também chama quem estava longe.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Véu de fumaça:** voa soltando fumaça, que desce como um véu. Esconde ela e quem estiver embaixo, até uma manada inteira. | **corrida e toque:** a centelha dentro da fumaça forma um vulto dela voando, e o perseguidor vai atrás do vulto. |
| um toque | **Centelha:** lança ao fim do caminho uma luz que flutua e chama a atenção dos animais. Serve para atrair, desviar ou guiar. | **toque e pulo:** dois toques ao passar pela centelha a estouram debaixo das asas: ela ganha altura de novo, sem pousar. |
| dois toques | **Sopro quente:** uma explosão debaixo das asas a joga para cima e empurra para longe o que está no chão. | **pulo e corrida:** usado dentro do véu, espalha a fumaça com a explosão: o véu fica bem maior. |

**Segundo toque:** estoura num clarão que cega e assusta.

### Correnteza (água)

**O que liga as três:** lâmina de água lisa. **Ponto fraco:** longe da água o rasante não tem o que puxar, e no calor a pista seca depressa.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Rasante:** voa com a ponta das asas na água e puxa uma esteira, que leva adiante o que boia: tronco, folha ou filhote. | **corrida e toque:** a pista vale como água: com ela, a esteira continua em terra seca. |
| um toque | **Pista:** lança até o fim do caminho uma faixa de água lisa. Tudo o que está nela escorrega, até o que é pesado. | **toque e pulo:** virar água em cima da pista a leva de uma ponta à outra num instante. |
| dois toques | **Virar água:** desfaz-se em água por um instante. O golpe passa, e ela se refaz adiante. | **pulo e corrida:** no meio do rasante, entra na água e sai voando mais adiante, em mergulhos seguidos. |

**Segundo toque:** a pista vira correnteza e leva devagar o que puder ser arrastado.

### Ilhas (terra)

**O que liga as três:** terra que cai do alto. **Ponto fraco:** carregada, ela voa baixo e devagar. Em água funda a terra rende pouco, e a corrente a leva.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Voo de barro:** voa soltando terra. Na água nascem ilhotas em fila, e no chão a terra abafa brasa e fogo baixo. | **corrida e toque:** a estaca cravada numa ilhota a firma, e a corrente não a leva mais: firmando a fila, ela vira ponte. |
| um toque | **Estaca:** lança uma lasca de pedra que se crava no fim do caminho. Racha gelo, prende o que está solto e serve de poleiro. | **toque e pulo:** mergulhar sobre uma estaca a enfia até o fundo: fura barragem ou abre um poço. |
| dois toques | **Mergulho de pedra:** no ar, endurece e cai como pedra. No chão, sobe de uma vez e leva um torrão junto. | **pulo e corrida:** mergulhar no meio do voo solta toda a terra num ponto só: nasce uma ilha grande, que fica. |

**Segundo toque:** a estaca se desfaz em terra fofa, onde semente pega.
