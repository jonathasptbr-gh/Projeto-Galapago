# Núcleo do jogo — o que vem no músculo

Estado: decidido-não-implementado

O que já se joga (barra, toque e marca, comer, dormir, caçadores, fases, relatório, save da vida) está nos guias da [criatura](../guias/criatura.md) e da [fauna](../guias/fauna.md). Aqui fica o que falta, com as [perguntas abertas](#perguntas-abertas) no fim. A ordem é do [roadmap](../ROADMAP.md); a história está na [narrativa](narrativa.md).

## Premissa (regra do operador)

- **O jogador é uma IA dentro de um corpo biológico artificial**, responsável pelo equilíbrio de um mundo vivo. **Não há drone.**
- **Aprende a forma dos animais** convivendo com eles e **absorve elementos** das plantas que come.
- **Com o que tem no momento, resolve os desequilíbrios** do ecossistema. Explorar e interagir são o jogo.
- **O corpo não tem necessidades nem idade:** não precisa comer, beber nem dormir e não envelhece, enquanto tudo em volta come, envelhece e morre. É indício da [simulação](narrativa.md#simulação).
- **Sem relatório da noite, fases nem evolução do corpo** (decidido pelo operador; o jogo de hoje ainda os tem): o progresso é conhecer animais, dominar os elementos e ver o mundo mudar.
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

- **Controle total:** o animal nunca anda sozinho, nem parado há muito tempo. Sem comando, fica onde está.
- **O começo do traço é um joystick:** enquanto é curto, não desenha caminho e move o animal direto, de bem lento até o passo normal, conforme a distância do dedo ao ponto em que tocou. Dedo parado ali mantém a velocidade; soltar para na hora, sem deslizar. O tempo corre normal.
- **Passando do limite, vira o caminho desenhado,** que começa limpo no animal, e com o mesmo dedo não volta a ser joystick. Traço rápido vai direto ao caminho, sem tranco. O caminho trota; segurar com caminho corre. O limite (cerca de um dedo de largura) se acerta no aparelho.
- **Interagir:** parado e perto de algo, um ícone mostra a ação (pegar, copiar, mexer), só o do item mais próximo; dois toques em qualquer lugar da tela interagem, sem tocar no item.
- **Andando, correndo ou em perigo** não há ícone, e dois toques são o pulo ou a técnica que o substitui.
- **Segurar parado** fica livre: com um animal só, não há forma a trocar. No jogo de hoje, abre a cratera.
- **Correr e pular são livres, sem cansaço.** O que limita é a carga do elemento, o terreno (lama, água funda, subida) e os animais, que se assustam com a corrida.
- **Segurar correndo** ativa a habilidade de movimento; a corrida é a básica.
- **Um toque** ativa a habilidade de alvo ou de percurso, como um tiro. O alvo é sempre o fim do caminho, sem trava em inimigo; parado, o tiro vai para a frente, sem alvo. Um toque depois dele pode reagir ao primeiro disparo.
- **Dois toques** são pulo, esquiva ou ataque (bote). O pulo automático basta em quase todo o jogo, então o gesto fica livre para técnicas especiais de movimento.

## Perigo e combate (decidido pelo operador)

- **A vida fica escondida** e aparece no perigo. Volta na hora ao comer, ou devagar, sozinha, fora de combate (decidido pelo operador).
- **O combate tem motivo:** proteger uma espécie de predadores, controlar um animal agressivo ou descontrolado.
- **Afastar ou acalmar basta, sem matar,** e o descontrolado tem sempre uma causa a achar: resolvida, ele se acalma.

## Formas

- **Um animal por vez, com um elemento** (decidido pelo operador). Ao aprender outro, o elemento continua: leva-se o fogo do bisão até a cobra para ver o que muda.
- **A fauna é abundante** e compensa a forma única; o animal já conhecido se copia depressa, sem repetir a convivência (decidido pelo operador).
- **A forma se merece** pela convivência (acompanhar, beber onde ele bebe, defender), não por um toque. O animal agressivo não deixa chegar perto para copiar (decidido pelo operador).
- **Cada animal pede um gesto próprio,** que combina com ele, em cerca de um dia do jogo (decidido pelo operador).
  - **Bisão:** andar no meio da manada, no passo dela; correr assusta e atrasa.
  - **Garça:** ficar imóvel na margem onde ela pesca, até ela chegar perto; quem se mexe a faz voar.
  - **Lobo:** seguir a caçada de longe; perto demais ele ataca, longe demais se perde.
  - **Cobra:** chegar aos poucos à pedra onde ela toma sol e parar quando ela levanta a cabeça, senão vem o bote.
- **Outro jeito, em todos: derrotar o animal e ficar perto dele debilitado** (decidido pelo operador). É simples de entender e extremamente difícil, como um chefe de nível acima do seu: ou ele é forte demais, ou não cai, ou escapa sempre. Aprendida a forma, ele se recupera.
- **O começo é a bola de pelo,** um slime peludo ([desenho](../estudos/bola-de-pelo/conceito-1-slime.jpg)): low poly, sem pernas. Com um elemento, muda de cor e o guarda, mas só o usa depois que vira um animal (decidido pelo operador).
- **Movimentos do slime** (decidido pelo operador): caminha pulando (parada, carga, salto, pouso) e corre rolando, com esbarrão em quem estiver na frente. Parado, um toque dá o esbarrão; dois toques o camuflam onde está, até ele se mexer.
  - Com o ícone de interagir na tela, dois toques interagem; sem ele, camuflam.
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
- **As formas ficam na memória** e são reaprendidas mais depressa.

## Em espera

Ficaram para depois (operador); o que se segue é ideia, não decisão.

### Filhote

Órfão encontrado no mundo ([cena](narrativa.md#o-filhote-órfão)) ou broto de vínculo com um parceiro da fauna, nunca de cruzamento; poucos genes legíveis, o corpo não se herda.

### A planta da metamorfose

Planta rara que devolve ao slime. Talvez fique sem função.

## Saúde completa

As barras de fome, sede e sono saem com as necessidades. **A rever com o operador** o que foi escrito com elas: as cores do modo foco e a barra em arcos. A afinidade e o instinto de hoje, que desobedecem ou andam sozinhos, saem com o controle total.

- **Linguagem corporal** para o que não está na barra: medo, vontades e personalidade (postura, orelhas, andar, som). O medo não entra na barra.

### Modo foco (decidido pelo operador)

- **Entrar:** desenhando a rota, o dedo para na tela por cerca de 1 segundo (o tremor não conta). Segurar parado sem ter desenhado não entra no foco, e segurar com rota é a habilidade de movimento.
- **Sair:** voltar a desenhar, e a rota segue de onde estava, ou soltar o dedo, e ela anda a rota desenhada. A cor volta na hora.
- **No foco:** a tela acinzenta aos poucos e o tempo quase para (~0,2×). Não custa nada à criatura.
- **A marca tem a cor da barra que ela enche**, lida da mesma fonte (`CORES_BARRA`, com o tom do bioma), nunca copiada:

| marca | cor | o que é |
|---|---|---|
| comida | amarelo da fome | fruto, pasto que ela come, presa e carcaça |
| água | azul da sede | água que se bebe |
| descanso | roxo do sono | abrigo que faz dormir melhor: hoje copa cheia e árvore caída; no futuro a toca, que recupera mais e se marca mais forte |
| perigo | vermelho da vida | o que a fere: caçador, fogo |
| rastro e ponto de interesse | branco | o que não enche barra nenhuma |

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
- **Descida:** as mesmas regras, com limite de queda.
- **Pedra é o que se vê:** o apoio é o topo desenhado, sem parede invisível.

### Barra em arcos (ideia em estudo, nada decidido)

A vida como corpo que aperta as necessidades vale, mas a leitura pesa: a faixa parece moldura e ocupa a tela toda.

- **Arcos no chão** em volta do animal: vida por fora, depois fome, sede e sono. O ângulo é a capacidade.
- **A vida que cai consome as necessidades** sem baixar o máximo delas, ao contrário de hoje.
- **Quando aparece:** escondida no jogo normal, inteira no foco e, no alerta, só o arco do alerta.
- **Risco:** quatro anéis finos podem embolar na câmera distante do celular.

## Cenário destrutível

- Hoje a cratera altera o solo, remove a flora e deixa escombro. Falta a resistência da árvore, a queda na direção do impacto, o tronco que vira obstáculo, a rebrota do que a cratera e a derrubada tiraram. Simulação determinística antes da animação.
- O fogo já queima, rebrota em dias e afeta a microfauna e os caçadores. Faltam fumaça, queimada que dure fora da janela, reação da fauna grande e combustível próprio de cada espécie de árvore.

## Perguntas abertas

1. **Desequilíbrios:** quais entram primeiro, como o jogador os percebe e o que se perde em cada um?
2. **Sem a sobrevivência:** o que o jogador sente como pressão, além dos desequilíbrios e das [pequenas interações](desafios.md#pequenas-interações-não-motivadas-decidido-pelo-operador)?
