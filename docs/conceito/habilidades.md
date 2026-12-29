# Habilidades — animais, elementos e combos

Estado: decidido-não-implementado

O que cada elemento faz em cada animal. Proposta aceita em linhas gerais: Alcateia, Brasa, Chocalho, Ilhas e a divisão por animal. Gestos, formas e plantas no [núcleo](nucleo.md); a matéria, nos [desafios](desafios.md#base-das-mecânicas).

## Regras

- **A habilidade é do animal,** não da categoria (decidido pelo operador): cada um tem um conjunto para cada elemento, e explorar as combinações é o que o jogador faz, não só em luta. O grande tem área e efeito maiores e é mais lento; o pequeno, área menor e resposta mais rápida.
- **Agressivo** destrói e fere; **defensivo** protege e constrói, em geral somando ao mundo; **evasivo** move-se e escapa. É o temperamento do animal, escolhido caso a caso, e não decide mais a habilidade. O javali é agressivo.
- **As três habilidades do mesmo elemento no mesmo animal se ligam:** há combo para cada par de comandos. Habilidade nova só entra se ligar com as outras duas.
- **O toque mira sempre o fim do caminho.** Não há trava em inimigo. O segundo toque reage ao primeiro.
- **A ave voa só na corrida.** Dois toques em voo são rasante ou mergulho; no chão, fazem subir.
- **O pulo automático basta em quase todo o jogo,** e os dois toques ficam para a técnica especial.
- **O segundo toque só vale depois que o disparo sai;** dois toques rápidos seguem sendo o pulo.
- **Parado, um toque também dispara:** sem alvo, o tiro vai para a frente do animal.
- **Gasto da carga por uso:** um toque gasta pouco, dois toques gastam mais, e segurar correndo gasta enquanto durar. O combo custa só a soma das duas habilidades: o efeito extra é o prêmio.
- **Cada animal é bem diferente dos outros** (decidido pelo operador): tem uma ideia própria, que os seus quatro conjuntos seguem.
- **O elemento, em qualquer animal:** terra muda firmeza, altura e peso; fogo queima, seca, derrete e assusta; água molha, empurra, enche e faz brotar; vento leva, seca, espalha e sustenta no ar.
- **Cada conjunto tem um ponto fraco,** escrito abaixo, para nenhum vencer tudo com facilidade.

### Primeiros animais

São quatro para que cada elemento tenha um animal que combina com ele no visual. É simetria, não restrição: qualquer animal usa qualquer elemento. Cobrem os três tipos básicos de corpo: quatro patas, cobra e ave. Os animais menores são, por enquanto, cenário ou alimento.

| animal | temperamento | combina com |
|---|---|---|
| lobo | agressivo | fogo |
| cobra | agressivo | água |
| bisão | defensivo | terra |
| garça | evasivo | vento |

**Sem elemento, golpes do corpo,** que também resolvem problemas do mundo, e não só lutam:

| animal | segurar correndo | um toque | dois toques |
|---|---|---|---|
| lobo | dispara e derruba quem esbarrar | mordida que segura um bicho ou arrasta tronco; outro toque solta | bote que derruba o alvo |
| cobra | desliza rente ao chão, por fresta e por baixo de tronco | bote curto, que deixa o alvo lento por um tempo | enrola-se: prende um bicho ou sobe por tronco e pedra |
| bisão | cabeça baixa, empurra tronco e pedra | cabeçada, joga para a frente o que está diante dele | firma as patas: por um instante nada o move, e quem está atrás fica protegido |
| garça | levanta voo e voa enquanto segurar | pega com o bico algo pequeno e leva no voo; outro toque solta | no chão, sobe de uma vez; no ar, mergulha |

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
| um toque | **Pedregulho:** arranca uma pedra do chão e a arremessa no fim do caminho. Quebra tronco, gelo e represa. | **toque e pulo:** a cratera deixa pedras soltas em volta. O tiro seguinte leva todas de uma vez. |
| dois toques | **Martelo:** salta e cai com todo o peso. Abre uma cratera e joga para longe o que está solto. | **pulo e corrida:** saltar com a onda atrás faz a terra toda cair junto: a cratera é maior e a terra sai em anel. |

**Segundo toque:** a pedra se parte no ar em lascas que se espalham.

### Vácuo (vento)

**O que liga as três:** o que foi sugado. **Ponto fraco:** não escolhe o que leva: vão junto semente, ninho e brasa. O que é pesado fica.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Vácuo:** suga o que está em volta e leva de arrasto, na direção do caminho. | **corrida e toque:** um toque no meio da corrida joga à frente tudo o que foi sugado e lança várias lâminas, que acertam sozinhas o lugar onde aquilo caiu. |
| um toque | **Lâmina de ar:** lança até o fim do caminho um corte que atravessa tudo o que encontra. Corta cipó, galho e capim alto. | **toque e pulo:** bater o ar na hora em que a lâmina volta a parte em várias, para todos os lados. |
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

**A ideia dela:** armar e esperar. Ela age por baixo, escondida, e o efeito vem depois, onde ela escolheu.

### Enchente (água)

**O que liga as três:** água solta e pressão. **Ponto fraco:** longe de rio ou poça a água é pouca. Morro acima, ela volta.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Onda:** empurra uma onda à frente, que derruba e arrasta. Cresce ao passar por água. | **corrida e toque:** o jato nas costas da onda a afunila: ela fica estreita, rápida e fura barragem. |
| um toque | **Jato:** dispara água com pressão até o fim do caminho. Empurra bicho, cava terra mole e apaga fogo. | **toque e pulo:** o jato suga a poça que o gêiser deixou e sai mais grosso e mais longe. Dentro da água, o efeito é o mesmo. |
| dois toques | **Gêiser:** cai no chão e faz a água jorrar de baixo, lançando para o alto o que está em volta. Deixa uma poça. | **pulo e corrida:** saltar com a onda à frente a levanta: ela quebra do alto e alcança mais longe. |

**Segundo toque:** o jato se abre em leque e varre para os lados.

### Toca (terra)

**O que liga as três:** buracos e túneis. **Ponto fraco:** não atravessa rocha nem chão encharcado, e debaixo da terra ele anda mais devagar.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Mergulho na terra:** corre por baixo do chão, imune a obstáculo e a ataque da superfície, em velocidade reduzida. O túnel fica um tempo e escoa a água parada. | **corrida e toque:** toda toca aberta serve de saída: ao passar por baixo dela, ele sai com impulso. |
| um toque | **Toca:** abre um buraco no fim do caminho. Quem estiver ali afunda e fica preso por um instante. O buraco permanece. | **toque e pulo:** dois toques em cima de um buraco o fazem entrar nele e sair pelo buraco mais perto do fim do caminho. Buracos antigos também valem. |
| dois toques | **Finta:** afunda no lugar por um instante. O golpe passa por cima, e ele sai atrás de quem atacou. | **pulo e corrida:** usada debaixo da terra, vira um salto para fora, alto, com uma chuva de terra que cega quem persegue. |

**Segundo toque:** ele entra no chão onde está e sai por esse buraco.

**Com vários buracos,** ele sai pelo mais perto do fim do caminho: o jogador escolhe a saída desenhando até ela.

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
| um toque | **Muro:** ergue uma parede de pedra no fim do caminho. Segura água, fogo e investida. | **toque e pulo:** pilar e muro encostados se soldam. Vários juntos viram represa ou abrigo coberto. |
| dois toques | **Pilar:** ergue uma coluna debaixo de si e fica no alto. Ela permanece no mundo: serve de degrau, mirante e para-raios. | **pulo e corrida:** saltar de armadura solta as placas: elas se cravam em círculo e formam um abrigo para quem está perto. |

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
| um toque | **Nuvem:** põe no fim do caminho uma nuvem pequena, que chove por um tempo. Enche poça e rega. | **toque e pulo:** a bolha debaixo da nuvem enche até estourar e deixa uma lagoa pequena, que fica no mundo. |
| dois toques | **Bolha:** envolve a si e a quem está perto numa bolha, que barra fogo e amortece golpe. | **pulo e corrida:** correr dentro da bolha a leva junto: os animais pequenos atravessam rio ou incêndio dentro dela. Ela estoura quando a corrida para. |

**Segundo toque:** a nuvem despeja tudo de uma vez.

### Calmaria (vento)

**O que liga as três:** ar que empurra e abre espaço. **Ponto fraco:** o que é muito pesado passa. E o vento afasta também quem ele queria perto.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Manto de vento:** leva um vento forte em volta do corpo. Desvia ataque leve, afasta as chamas e empurra, sem tocar, o adversário que chega muito perto. | **corrida e toque:** correr dentro da corrente alarga o manto: a manada inteira vai junto, mais depressa. |
| um toque | **Corrente:** cria um vento que sopra por um tempo até o fim do caminho. Empurra inimigos e objetos, e leva semente, cheiro, fumaça e nuvem. | **toque e pulo:** lançar a corrente de dentro do olho da tempestade o solta do corpo: ele é arremessado e enfraquece com a distância. |
| dois toques | **Olho da tempestade:** abre em volta de si um círculo de ar parado. Chuva, neve, fumaça e brasa não entram. | **pulo e corrida:** usado no meio da corrida, ele perde velocidade e o tornado em volta cresce aos poucos. Quanto maior e mais forte, mais afasta tudo. |

**Segundo toque:** o vento inverte o sentido.

## Garça

**A ideia dela:** agir do alto. Ela leva, solta e escapa pelo ar, e o que cai dela muda o chão. A adaptar: Correnteza, Fumaça e Pluma foram escritas para quem corre no chão, e ela corre voando.

### Pluma (vento)

**O que liga as três:** ar que sustenta. **Ponto fraco:** leve demais: um golpe o joga longe, e o vento contra o segura.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Passo leve:** fica quase sem peso. Passa por cima de vala, capim e neve sem afundar nem deixar rastro. Também plana ao cair de um lugar alto. | **corrida e toque:** passar pela coluna de ar com o passo leve o põe planando, bem alto e longe. |
| um toque | **Coluna de ar:** cria no fim do caminho um vento que sobe. Levanta quem pisar nela: ele, um filhote ou um tronco leve. | **toque e pulo:** a arrancada que atravessa a coluna o joga para cima e para a frente, e ele segue planando. |
| dois toques | **Arrancada:** dá um impulso instantâneo na direção do caminho, no chão ou no ar. Deixa folhas onde estava. | **pulo e corrida:** com o passo leve, até três arrancadas seguidas sem tocar o chão. |

**Segundo toque:** a coluna tomba para a frente: suga o ar dos lados e empurra para a frente quem estiver na área.

### Fumaça (fogo)

**O que liga as três:** fumaça e ar quente. **Ponto fraco:** o vento leva a fumaça embora, e a luz também chama quem estava longe.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Cortina de fumaça:** solta fumaça enquanto corre. Quem o persegue perde a pista. | **corrida e toque:** a centelha dentro da fumaça forma um vulto dele correndo, e o perseguidor vai atrás do vulto. |
| um toque | **Centelha:** lança ao fim do caminho uma luz que flutua e chama a atenção dos animais. Serve para atrair, desviar ou guiar. | **toque e pulo:** a centelha no ar serve de degrau: dois toques ao passar por ela dão um segundo salto, e a centelha estoura embaixo dele. |
| dois toques | **Salto térmico:** uma explosão sob as patas o joga para cima, e pequenas chamas o fazem planar na descida. | **pulo e corrida:** saltar na própria fumaça a espalha com a explosão: a cortina fica bem maior. |

**Segundo toque:** estoura num clarão que cega e assusta.

### Correnteza (água)

**O que liga as três:** lâmina de água lisa. **Ponto fraco:** escorregar tira o controle nas curvas, e no calor a pista seca depressa.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Correr sobre a água:** corre na superfície de rio e lago sem afundar. | **corrida e toque:** a pista vale como água: com ela, a corrida sobre a água continua em terra seca. |
| um toque | **Pista:** lança até o fim do caminho uma faixa de água lisa. Ele desliza nela depressa; os outros escorregam. | **toque e pulo:** virar água em cima da pista o leva de uma ponta à outra num instante. |
| dois toques | **Virar água:** desfaz-se em água por um instante. O golpe passa, e ele se refaz adiante. | **pulo e corrida:** durante a corrida sobre a água, ele quica como pedra chata, em saltos longos e seguidos. |

**Segundo toque:** a pista vira correnteza e leva devagar o que puder ser arrastado. Ele mesmo ignora a corrente.

### Ilhas (terra)

**O que liga as três:** terra que cai do alto. **Ponto fraco:** carregada, ela voa baixo e devagar. Em água funda a terra rende pouco, e a corrente a leva.

| comando | habilidade | combo |
|---|---|---|
| segurar correndo | **Voo de barro:** voa soltando terra. Na água nascem ilhotas em fila, e no chão a terra abafa brasa e fogo baixo. | **corrida e toque:** a estaca cravada numa ilhota a firma, e a corrente não a leva mais: firmando a fila, ela vira ponte. |
| um toque | **Estaca:** lança uma lasca de pedra que se crava no fim do caminho. Racha gelo, prende o que está solto e serve de poleiro. | **toque e pulo:** mergulhar sobre uma estaca a enfia até o fundo: fura barragem ou abre um poço. |
| dois toques | **Mergulho de pedra:** no ar, endurece e cai como pedra. No chão, sobe de uma vez e leva um torrão junto. | **pulo e corrida:** mergulhar no meio do voo solta toda a terra num ponto só: nasce uma ilha grande, que fica. |

**Segundo toque:** a estaca se desfaz em terra fofa, onde semente pega.
