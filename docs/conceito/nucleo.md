# Núcleo do jogo — o que vem no músculo

Estado: decidido-não-implementado

O que já se joga (barra, toque e marca, comer, dormir, caçadores, fases, relatório, save da vida) está nos guias da [criatura](../guias/criatura.md) e da [fauna](../guias/fauna.md). Aqui fica o que falta, com as [perguntas abertas](#perguntas-abertas) no fim. A ordem é do [roadmap](../ROADMAP.md); a história está na [narrativa](narrativa.md).

## Premissa (regra do operador)

- **O jogador é uma IA dentro de um corpo biológico artificial**, responsável pelo equilíbrio de um mundo vivo. **Não há drone.**
- **Aprende a forma dos animais** observando-os e **absorve elementos** das plantas que come.
- **Com o que tem no momento, resolve os desequilíbrios** do ecossistema. Explorar e interagir são o jogo.
- **O corpo não tem necessidades nem idade:** não precisa comer, beber nem dormir e não envelhece, enquanto tudo em volta come, envelhece e morre. É indício da [simulação](narrativa.md#simulação).
- **Sem relatório da noite, fases nem evolução do corpo** (decidido pelo operador; o jogo de hoje ainda os tem): o progresso é conhecer animais, descobrir o que cada um faz com cada elemento e ver o mundo mudar.
- **Morre só por dano e volta** como slime a um mundo que seguiu em frente.
- **Comer (pegar o elemento ou curar a vida) e dormir (passar a noite) ficam como escolha;** frio e calor não ferem aos poucos, e o lugar difícil pede a forma certa.

## Desequilíbrios

- **O mundo é normal, com desafios normais** (decidido pelo operador): não há região ruim ou feia à espera de ser recuperada.
- Catástrofe e praga. **Ignorado, piora; a natureza acaba se ajeitando, com perdas.**
- Nascem do ecossistema e têm mais de uma solução: a praga se resolve com fogo ou trazendo o predador dela.
- O desafio não é conseguir o elemento: é entender o que o lugar precisa e resolver com o que se tem. Para isso o problema se vê a tempo e o jogador sabe onde cada planta nasce.
- Os elementos também podem ser usados contra outros animais.
- Os pontos de interesse, os eventos e a física que os resolve estão nos [desafios](desafios.md).

## Movimento curto e interação (decidido pelo operador)

- **O jogo é um só** (decidido pelo operador): sem necessidades básicas, a opção SOBREVIVÊNCIA sai de ⚙ e estes comandos valem para todos. Os caçadores de hoje, que só existem com ela ligada, não passam a atacar: o perigo entra com a etapa dele.
- **Controle total:** o animal nunca anda sozinho, nem parado há muito tempo. Sem comando, fica onde está.
- **O começo do traço é um joystick:** enquanto é curto, não desenha caminho e move o animal direto, de bem lento até o passo normal, conforme a distância do dedo ao ponto em que tocou. Dedo parado ali mantém a velocidade; soltar para na hora, sem deslizar. O tempo corre normal.
- **Passando do limite, vira o caminho desenhado,** que começa limpo no animal, e com o mesmo dedo não volta a ser joystick. Traço rápido vai direto ao caminho, sem tranco. O caminho trota; segurar com caminho corre. O limite (cerca de um dedo de largura) se acerta no aparelho.
- **Segurar é o mundo, tocar é o poder** (decidido pelo operador): comer, mexer, deitar e virar o animal liberado que está à vista são todos segurar. Um toque e dois toques são sempre habilidade, até perto das coisas.
- **O ícone manda** (decidido pelo operador): com ele na tela, segurar faz o que ele mostra; sem ele e com caminho, corre. Fica no item mais próximo, e só sem nada ao alcance vai ao animal à vista. Segurar em cima de um item escolhe aquele.
- **Destaque do que se usa** (decidido pelo operador): nada brilha o tempo todo; de longe, a cor e o lugar já o mostram, e o modo foco ajuda a procurar. Perto, acende só o alvo do ícone, um por vez.
- **Quase parado também vale** (decidido pelo operador): o ícone aparece parado, no andar lento do traço curto e logo no começo ou no fim de um caminho, e o animal para sozinho para agir. No traço curto, trazer o dedo de volta ao ponto em que tocou conta como segurar.
- **Tempo de segurar** (decidido pelo operador; o ponto certo se acerta no aparelho): curto para comer, e continuar segurando dá outra bocada; cerca de 1 segundo para transformar. Soltar antes desiste.
- **No trote, na corrida ou em perigo** não há ícone. No jogo de hoje, segurar parado abre a cratera.
- **Correr e pular são livres, sem cansaço.** O que limita é a carga do elemento, o terreno (lama, água funda, subida) e os animais, que se assustam com a corrida.
- **Segurar correndo** ativa a habilidade de movimento; a corrida é a básica.
- **Um toque** ativa a habilidade de alvo ou de percurso, como um tiro. O alvo é o fim do caminho ([sem caminho](controles.md#mira), a mira), sem trava em inimigo; parado, o tiro vai para a frente, sem alvo. Um toque depois dele pode reagir ao primeiro disparo.
- **Dois toques** são pulo, esquiva ou ataque (bote). O pulo automático basta em quase todo o jogo, então o gesto fica livre para técnicas especiais de movimento.

## Perigo e combate (decidido pelo operador)

- **A vida fica escondida** e aparece no perigo. Volta na hora ao comer, ou devagar, sozinha, fora de combate (decidido pelo operador).
- **Cada animal se cura com a comida dele** (decidido pelo operador): o bisão pasta, a garça pesca, o lobo caça, a cobra engole a presa.
- **O combate tem motivo:** proteger uma espécie de predadores, controlar um animal agressivo ou descontrolado.
- **Afastar ou acalmar basta, sem matar,** e o descontrolado tem sempre uma causa a achar: resolvida, ele se acalma.

## Formas

- **Um animal por vez, com um elemento** (decidido pelo operador). Ao aprender outro, o elemento continua: leva-se o fogo do bisão até a cobra para ver o que muda. Por dentro, **um corpo só** serve ao jogador e à fauna (operador): nasce na E6b, e cada animal é dado e peças.
- **A fauna é abundante** e compensa a forma única. **Animal já conhecido: basta vê-lo** para virar ele (decidido pelo operador).
- **A primeira vez se merece observando o animal no lugar onde ele vive,** sem precisar chegar perto, e cada um de um jeito diferente (decidido pelo operador):
  - **Bisão:** ficar algum tempo com a manada.
  - **Garça:** observá-la um pouco de cada vez. Ela voa de um lugar a outro e pode sumir; o que já foi visto conta.
  - **Lobo:** seguir os rastros e achá-lo caçando, de longe.
  - **Cobra:** sobreviver a uma emboscada dela: levar a picada e fugir.
- **Observar vale em qualquer forma, e liberar não transforma** (decidido pelo operador): dá para só preparar e virar o animal quando quiser. O progresso não muda o corpo de quem observa.
  - **A silhueta do animal observado** (decidido pelo operador) aparece acima do jogador, enche conforme observa e some, como a barra de elementos; no mapa, fica guardada até onde encheu.
- **O corpo do jogador é sempre albino** (decidido pelo operador), na bola de pelo e em todos os animais: só o elemento lhe dá cor. Branco levemente rosado, com olhos e focinho marcados, para se ler na neve. O selvagem da mesma espécie tem a cor natural; a garça selvagem é cinza-azulada.
- **Quem não se copia aparece menos** (decidido pelo operador): peixe, ave pequena e microfauna em cores próximas às do lugar; os que se copiam contrastam com ele.
- **Outro jeito, em todos: derrotar o animal e ficar perto dele debilitado** (decidido pelo operador). O jogo é sobre liberdade, e o errado também é da natureza. É extremamente difícil: ou ele é forte demais, ou não cai, ou escapa sempre. Aprendida a forma, ele se recupera.
  - **Sem motivo para atacar, o primeiro instinto do animal é fugir** (decidido pelo operador), e a perseguição não é fácil.
  - **A espécie lembra de quem a caçou** (decidido pelo operador): por um tempo, foge de mais longe.
- **O começo é a bola de pelo,** um slime peludo ([desenho](../estudos/bola-de-pelo/conceito-1-slime.jpg)): low poly, sem pernas. Com um elemento, muda de cor e o guarda, mas só o usa depois que vira um animal (decidido pelo operador).
- **Movimentos do slime** (decidido pelo operador): caminha pulando (parada, carga, salto, pouso) e corre rolando, com esbarrão em quem estiver na frente. Parado, um toque dá o esbarrão; dois toques o camuflam onde está, até ele se mexer.
- **Cada animal é agressivo, defensivo ou evasivo,** e os primeiros são lobo, cobra, bisão e garça (decidido pelo operador). A habilidade de cada elemento é própria do animal (decidido pelo operador); estão nas [habilidades](habilidades.md).

## Elementos

- **Independentes da forma:** qualquer animal com qualquer elemento.
- **Um ativo por vez,** vindo de planta que em geral não se come. Tem carga, que se reabastece na fonte. A carga só se gasta com o uso, nunca com o tempo, e dura bastante (decidido pelo operador).
- **Barra em camadas** (decidido pelo operador): cada bocada põe uma fatia do elemento por cima, e o uso gasta de cima para baixo. Provar um novo custa pouco: a fatia acaba e volta o de baixo; comer até encher troca tudo.
  - Com a barra cheia, a fatia nova toma o lugar da que está logo abaixo; uma bocada dá para usar os três comandos uma vez; o elemento nunca muda no meio de uma habilidade; dois elementos se combinam no mundo, sem poder misto.
  - **Aparece só quando uma divisão se gasta ou se enche,** e some (decidido pelo operador). É vertical, logo acima do animal.
- **O corpo mostra o elemento ativo** (decidido pelo operador): o lobo de fogo tem chamas; acabou o fogo e resta água, cria escamas azuis. Sem carga, é o animal comum. A forma não muda, só os [adereços](habilidades.md#regras).
- **A fonte nunca é uma planta só:** onde há uma, há várias juntas, para se abastecer, e as fontes têm certa abundância no mundo (decidido pelo operador).

| elemento | planta | onde leva |
|---|---|---|
| vento | dente-de-leão | campo aberto |
| fogo | girassol | campo aberto |
| água | copo-de-leite: disputa a margem com o junco sem mudar o visual | margem e brejo |
| terra | rosa-de-pedra | rocha e montanha |

São só quatro: a energia saiu (decidido pelo operador), e sem elemento valem os [golpes do corpo](habilidades.md#primeiros-animais).

## Tempo

- **Sem calendário nem hora na tela** (regra do operador): estação, lua e tempo passado se percebem pelo mundo.
- **Semana de 7 dias = uma estação;** o ano tem 28 dias (~3 h reais sem dormir, ~1,5 h dormindo), com o dia de ~6,4 min de hoje.
- **A lua gira em 9 dias,** fora do compasso da estação: cada verão tem noites diferentes.
- Dormindo, a noite corre acelerada; acordado, há mais tempo de jogo por ano.

## Morte

- Por dano, **volta como slime no [marco](desafios.md#marcos-mapa-e-rumo) mais próximo** (decidido pelo operador), depois de um tempo: as estações passaram, o que foi salvo cresceu e o resto mudou.
- **As formas ficam na memória:** basta ver o animal de novo para virar ele.

## Em espera

Ficaram para depois (operador); o que se segue é ideia, não decisão.

### Filhote

Órfão encontrado no mundo ([cena](narrativa.md#o-filhote-órfão)) ou broto de vínculo com um parceiro da fauna, nunca de cruzamento; poucos genes legíveis, o corpo não se herda.

### A planta da metamorfose

Planta rara que devolve ao slime. Talvez fique sem função.

## Saúde completa

As barras de fome, sede e sono saem com as necessidades, e o desenho da vida fica por fazer. A afinidade e o instinto de hoje, que desobedecem ou andam sozinhos, saem com o controle total.

- **Linguagem corporal** para medo, vontades e personalidade: postura, orelhas, andar, som.

### Modo foco (decidido pelo operador)

- **Entrar:** desenhando a rota, o dedo para na tela por cerca de 1 segundo (o tremor não conta). Segurar parado sem ter desenhado não entra no foco, e segurar com rota é a habilidade de movimento.
- **Sair:** voltar a desenhar, e a rota segue de onde estava, ou soltar o dedo, e ela anda a rota desenhada. A cor volta na hora.
- **No foco:** a tela acinzenta aos poucos e o tempo quase para (~0,2×). Não custa nada à criatura.
- **O que se marca** (proposta, no lugar das cores das barras):

| marca | cor | o que é |
|---|---|---|
| alimento | verde | o que devolve vida |
| elemento | a cor de cada um | planta de elemento |
| animal | amarelo | o que se pode observar ou copiar |
| perigo | vermelho | o que fere: caçador, fogo |
| rastro, recanto e ponto de interesse | branco | o que se segue ou se visita |

- **Alcance:** só o que está por perto; o escondido atrás de algo aparece mais fraco. Não revela o mapa.
- Forma ou símbolo acompanha a cor, para ler sem depender só dela.

### Escalada (decidido pelo operador)

Quem joga sabe, antes de ir, se dá para passar. Vale em toda pedra e degrau, e não só na montanha.

- **Três alturas fixas**, medidas do pé ao topo do apoio e multiplicadas pelo porte do animal:
  - **degrau baixo:** sobe andando;
  - **altura média:** pula de apoio em apoio;
  - **altura maior, até um limite:** agarra a borda com as patas da frente e se puxa.
- Parede mais alta que isso, sem apoio no meio, não passa.
- **O traço responde:** enquanto se desenha, o pontilhado vira arco onde ela pula e muda de cor no ponto exato em que não passa.
- **Fiel ao caminho:** ela usa os apoios mais próximos do traço, em qualquer direção; não dá a volta nem escolhe outra rota. É menos preso que a [ponte](../guias/criatura.md): a automação só cuida do gesto.
- **Pulo com cara de pulo:** mira, agacha, salta e pousa com as patas na pedra e o corpo inclinado; nunca se joga contra o bloco.
- **Descida:** o caminho desenhado além da beira pula para baixo, de qualquer altura, em qualquer animal. Machuca conforme a altura, nunca mata, e a água funda amortece (decidido pelo operador). Proposta: o traço muda de cor na queda grande, para ninguém pular sem querer.
- **Pedra é o que se vê:** o apoio é o topo desenhado, sem parede invisível.

## Cenário destrutível

- Hoje a cratera altera o solo, remove a flora e deixa escombro. Falta a resistência da árvore, a queda na direção do impacto, o tronco que vira obstáculo, a rebrota do que a cratera e a derrubada tiraram. Simulação determinística antes da animação.
- O fogo já queima, rebrota em dias e afeta a microfauna e os caçadores. Faltam fumaça, queimada que dure fora da janela, reação da fauna grande e combustível próprio de cada espécie de árvore.

## Perguntas abertas

1. **Desequilíbrios:** quais entram primeiro, como o jogador os percebe e o que se perde em cada um?
2. **Sem a sobrevivência:** o que o jogador sente como pressão, além dos desequilíbrios e das [pequenas interações](desafios.md#pequenas-interações-não-motivadas-decidido-pelo-operador)?
